import type { Body } from '../../collision/Collision';
import { clamp } from '../../core/math';
import { HORROR } from '../tuning';
import type { Place, Resident } from './station';

const A = HORROR.attention;
const I = HORROR.infected;

export type Mood = 'routine' | 'suspicious' | 'alerted' | 'aggressive' | 'down';
/** What the body is doing within a mood. */
export type Act =
  | 'wait' | 'walk' | 'listen'
  | 'stare' | 'react' | 'approach' | 'inspect' | 'search'
  | 'warn' | 'chase' | 'hold' | 'reel' | 'fallen';
/** Everything that can draw attention. Also the reason shown when it ends the run. */
export type Cause = 'light' | 'running' | 'bump' | 'stare' | 'lever' | 'shot' | 'moved';

/** What one infected can perceive and use. Provided by the horde. */
export interface Situation {
  player: { x: number; z: number };
  sees(i: Infected): boolean;
  /** Somebody is already inspecting the player from closer by. */
  othersInspect(i: Infected): boolean;
  report(i: Infected, what: 'mood' | 'warn' | 'inspect' | 'lostInterest'): void;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * One infected passenger. It keeps its commuter's habits until something catches its attention:
 * attention (0..100) decides the mood, the mood decides what it does. Every point has a cause.
 */
export class Infected implements Body {
  x = 0;
  z = 0;
  prevX = 0;
  prevZ = 0;
  vx = 0;
  vz = 0;
  readonly radius = I.radius;
  invMass: number;
  readonly usesEscalator = false;
  active = true;

  /** 0 is +z. The head turns further by `headYaw`. */
  heading = 0;
  headYaw = 0;
  stride = 0;
  pace = 0;

  mood: Mood = 'routine';
  act: Act = 'wait';
  attention = 0;
  /** What set off the attack, once there is one. */
  attackCause: Cause = 'light';
  /** Seconds in the present mood, and in the present act. */
  moodTime = 0;
  actTime = 0;
  /** Gunshots heard close by since it was last calm. */
  shotsHeard = 0;
  /** Seconds spent with the player right in front of its face. */
  faced = 0;
  bumpRest = 0;

  /** Its usual place, and where habit sends it now. */
  home: Place;
  destination: Place;
  /** Seconds before it follows a change of destination, so a crowd does not move as one. */
  hesitation = 0;
  /** A sound it was drawn to. */
  errand: { x: number; z: number; walk: boolean; left: number } | null = null;

  /** Where it last noticed or saw the player. */
  noticedX = 0;
  noticedZ = 0;
  /** Set by thinking, used by the horde to move. */
  goalX = 0;
  goalZ = 0;
  goalSpeed = 0;
  /** Seconds without getting closer to the goal. */
  stuck = 0;
  settled = false;
  /** The horde moves this one by hand (boarding or leaving the train). */
  scripted = false;

  private quiet = 0;
  private unseen = 0;
  private reaction = 0;
  private warning = 0;
  private faceTo: number | null = null;
  private lookAtX: number | null = null;
  private lookAtZ = 0;
  private causes = new Map<Cause, number>();

  constructor(readonly id: number, resident: Resident, readonly mass: number, readonly walkSpeed: number) {
    this.deaf = resident.deaf;
    this.home = this.destination = resident.place;
    this.invMass = 1 / mass;
    this.settleAt(resident.place);
  }
  readonly deaf: boolean;

  /** Put it somewhere as its usual place, calm. */
  settleAt(place: Place): void {
    this.home = this.destination = place;
    this.x = this.prevX = this.goalX = place.x;
    this.z = this.prevZ = this.goalZ = place.z;
    this.heading = place.heading;
    this.vx = this.vz = this.headYaw = this.pace = this.stuck = 0;
    this.calm();
  }

  /** Habit calls it elsewhere. */
  send(place: Place, hesitation = 0): void {
    this.destination = place;
    this.hesitation = hesitation;
    this.settled = false;
    this.stuck = 0;
  }

  get excitable(): boolean {
    return this.active && !this.scripted && this.mood !== 'aggressive' && this.mood !== 'down';
  }
  /** Direction the face points in. */
  get facing(): number {
    return this.heading + this.headYaw;
  }
  /** Cosine between the face and the direction to a point. */
  facesTowards(x: number, z: number): number {
    return Math.cos(wrap(Math.atan2(x - this.x, z - this.z) - this.facing));
  }

  /**
   * Something caught its attention. It never climbs more than one mood at a time, and waits at
   * the top of the present one until that has lasted long enough to be seen.
   */
  notice(amount: number, cause: Cause, x: number, z: number): void {
    if (!this.excitable || this.act === 'inspect') return;
    this.quiet = 0;
    this.noticedX = x;
    this.noticedZ = z;
    this.causes.set(cause, (this.causes.get(cause) ?? 0) + amount);
    const cap =
      this.mood === 'routine' ? A.alerted - 0.01
      : this.mood === 'suspicious' ? (this.moodTime < A.minSuspicious ? A.alerted - 0.01 : A.aggressive - 0.01)
      : this.moodTime < A.minAlerted ? A.aggressive - 0.01 : A.aggressive;
    this.attention = Math.max(this.attention, Math.min(cap, this.attention + amount));
  }

  /** A gunshot close by: straight to alerted, after a visible start. */
  alarm(cause: Cause, x: number, z: number, reaction: number = I.shotReaction): void {
    if (!this.excitable) return;
    this.notice(0, cause, x, z);
    this.causes.set(cause, (this.causes.get(cause) ?? 0) + A.alerted);
    this.noticedX = x;
    this.noticedZ = z;
    this.attention = Math.max(this.attention, A.alerted);
    this.reaction = reaction;
    this.errand = null;
    this.become('alerted', 'react');
  }

  /** Attack, whatever the attention was. `warning`: seconds of screaming before it moves. */
  provoke(cause: Cause | null, warning: number): void {
    if (!this.active || this.mood === 'aggressive' || this.mood === 'down') return;
    this.attackCause = cause ?? this.mainCause;
    this.attention = A.aggressive;
    this.warning = warning;
    this.unseen = 0;
    this.errand = null;
    this.become('aggressive', 'warn');
  }

  /** Forget everything and go back to waiting. */
  calm(): void {
    this.attention = this.shotsHeard = this.faced = this.quiet = this.unseen = 0;
    this.causes.clear();
    this.errand = null;
    this.settled = false;
    this.stuck = 0;
    this.become('routine', 'wait');
  }

  hearNoise(x: number, z: number, walk: boolean): void {
    if (!this.excitable || this.act === 'inspect') return;
    this.calm();
    this.errand = { x, z, walk, left: walk ? HORROR.bottles.stayTime : HORROR.bottles.lookTime };
  }

  fall(): void {
    this.become('down', 'fallen');
    this.goalSpeed = 0;
  }

  /** Shaken off by the player. */
  reel(): void {
    this.setAct('reel');
  }
  hold(): void {
    this.setAct('hold');
  }

  private get mainCause(): Cause {
    let best: Cause = 'running';
    let most = -1;
    for (const [cause, amount] of this.causes) if (amount > most) [best, most] = [cause, amount];
    return best;
  }

  private changed = false;
  private become(mood: Mood, act: Act): void {
    if (mood !== this.mood) {
      this.changed = true;
      this.moodTime = 0;
    }
    this.mood = mood;
    this.setAct(act);
  }
  private setAct(act: Act): void {
    this.act = act;
    this.actTime = 0;
  }

  think(dt: number, s: Situation): void {
    this.moodTime += dt;
    this.actTime += dt;
    this.quiet += dt;
    this.bumpRest = Math.max(0, this.bumpRest - dt);
    this.faceTo = null;
    this.lookAtX = null;
    this.goalSpeed = 0;
    const before = this.act;
    if (this.changed) {
      this.changed = false;
      s.report(this, 'mood');
      if (this.mood === 'aggressive') s.report(this, 'warn');
    }

    switch (this.mood) {
      case 'routine':
        this.fade(dt);
        if (this.attention >= A.suspicious) this.become('suspicious', 'stare');
        else this.followHabit(dt);
        break;
      case 'suspicious':
        this.fade(dt);
        this.lookTowards(this.noticedX, this.noticedZ, this.moodTime > I.bodyDelay);
        if (this.attention >= A.alerted) {
          this.reaction = I.reaction;
          this.become('alerted', 'react');
        } else if (this.attention < A.suspicious && this.moodTime > A.minSuspicious) this.become('routine', 'wait');
        break;
      case 'alerted':
        if (this.attention >= A.aggressive) this.provoke(null, A.attackWarning);
        else this.investigate(s);
        break;
      case 'aggressive':
        this.attack(dt, s);
        break;
      case 'down':
        break;
    }
    if (this.act === 'inspect' && before !== 'inspect') s.report(this, 'inspect');
    this.turn(dt);
  }

  private fade(dt: number): void {
    if (this.quiet > A.calmAfter) this.attention = Math.max(0, this.attention - A.fade * dt);
    if (this.attention === 0) this.causes.clear();
  }

  private followHabit(dt: number): void {
    const e = this.errand;
    if (e) {
      e.left -= dt;
      if (e.left <= 0) this.errand = null;
      const far = Math.hypot(e.x - this.x, e.z - this.z);
      if (e.walk && far > 0.9) {
        // The clock starts once it gets there.
        e.left = Math.max(e.left, HORROR.bottles.stayTime * 0.6);
        if (this.stuck > 3) this.errand = null;
        this.go(e.x, e.z, I.alertedSpeed);
        this.act = 'walk';
      } else {
        this.act = 'listen';
        this.lookTowards(e.x, e.z, this.actTime > I.bodyDelay);
      }
      return;
    }
    if (this.hesitation > 0) {
      this.hesitation -= dt;
      this.faceTo = this.heading;
      return;
    }
    const d = this.destination;
    const far = Math.hypot(d.x - this.x, d.z - this.z);
    // Close enough, or somebody is standing there already.
    if (far < 0.12 || (this.stuck > 1.5 && far < 1.4)) this.settled = true;
    else if (far > 1.6 || (this.settled && far > 0.35 && this.stuck === 0)) this.settled = false;
    this.act = this.settled ? 'wait' : 'walk';
    if (this.settled) this.faceTo = d.heading;
    else this.go(d.x, d.z, this.walkSpeed);
  }

  private investigate(s: Situation): void {
    const { player } = s;
    const toPlayer = Math.hypot(player.x - this.x, player.z - this.z);
    const N = HORROR.inspection;
    switch (this.act) {
      case 'react':
        this.lookTowards(this.noticedX, this.noticedZ, this.actTime > 0.25);
        if (this.actTime >= this.reaction) this.setAct('approach');
        return;
      case 'approach': {
        if (toPlayer < N.distance + 0.05 || (toPlayer < N.crowdDistance && s.othersInspect(this))) {
          if (s.sees(this)) return this.setAct('inspect');
        }
        const far = Math.hypot(this.noticedX - this.x, this.noticedZ - this.z);
        if (far < 0.5 || this.stuck > 3) return this.setAct('search');
        this.go(this.noticedX, this.noticedZ, I.alertedSpeed);
        this.lookAt(this.noticedX, this.noticedZ);
        return;
      }
      case 'inspect':
        this.lookTowards(player.x, player.z, true);
        if (this.actTime >= N.seconds) {
          s.report(this, 'lostInterest');
          this.calm();
        }
        return;
      default:
        // Nobody here: look around, then forget it.
        this.lookAround();
        if (toPlayer < N.distance + 0.6 && s.sees(this)) {
          this.noticedX = player.x;
          this.noticedZ = player.z;
          this.setAct('approach');
        } else if (this.actTime > I.search) this.calm();
    }
  }

  private attack(dt: number, s: Situation): void {
    const { player } = s;
    const seen = s.sees(this);
    if (this.act === 'warn') {
      this.noticedX = player.x;
      this.noticedZ = player.z;
      this.lookTowards(player.x, player.z, true);
      if (this.actTime >= this.warning) this.setAct('chase');
    } else if (this.act === 'chase') {
      if (seen) {
        this.unseen = 0;
        this.noticedX = player.x;
        this.noticedZ = player.z;
      } else if ((this.unseen += dt) > I.loseSight) return this.setAct('search');
      if (Math.hypot(this.noticedX - this.x, this.noticedZ - this.z) > 0.3) this.go(this.noticedX, this.noticedZ, I.runSpeed);
      else this.lookAround();
      if (seen) this.lookAt(player.x, player.z);
    } else if (this.act === 'search') {
      const far = Math.hypot(this.noticedX - this.x, this.noticedZ - this.z);
      if (seen && Math.hypot(player.x - this.x, player.z - this.z) < I.searchSight) {
        this.unseen = 0;
        this.setAct('chase');
      } else if (far > 0.6 && this.stuck < 2) {
        this.go(this.noticedX, this.noticedZ, I.alertedSpeed);
        this.actTime = 0;
      } else {
        this.lookAround();
        if (this.actTime > I.search) this.calm();
      }
    } else if (this.act === 'hold') this.lookTowards(player.x, player.z, true);
    else if (this.act === 'reel' && this.actTime > HORROR.grab.reel) this.setAct('chase');
  }

  private go(x: number, z: number, speed: number): void {
    this.goalX = x;
    this.goalZ = z;
    this.goalSpeed = speed;
  }
  private lookAt(x: number, z: number): void {
    this.lookAtX = x;
    this.lookAtZ = z;
  }
  private lookTowards(x: number, z: number, withBody: boolean): void {
    this.lookAt(x, z);
    this.faceTo = withBody ? Math.atan2(x - this.x, z - this.z) : this.heading;
  }
  private lookAround(): void {
    const a = this.heading + Math.sin(this.actTime * 1.6) * 1.1;
    this.lookAt(this.x + Math.sin(a), this.z + Math.cos(a));
    this.faceTo = this.heading;
  }

  /** Head first, body slower. A walking body faces where it goes. */
  private turn(dt: number): void {
    const v = Math.hypot(this.vx, this.vz);
    const to = this.faceTo ?? (v > 0.2 ? Math.atan2(this.vx, this.vz) : this.heading);
    const bodyRate = I.bodyTurn * (this.mood === 'aggressive' ? 2.5 : 1) * dt;
    this.heading += clamp(wrap(to - this.heading), -bodyRate, bodyRate);
    const want =
      this.lookAtX === null ? 0
      : clamp(wrap(Math.atan2(this.lookAtX - this.x, this.lookAtZ - this.z) - this.heading), -I.maxHeadYaw, I.maxHeadYaw);
    this.headYaw += clamp(want - this.headYaw, -I.headTurn * dt, I.headTurn * dt);
  }
}
