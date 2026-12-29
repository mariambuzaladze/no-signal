import { clearLine, findPairs, resolveStatic, separate, type Pair } from '../../collision/Collision';
import { clamp, damp, type Rng } from '../../core/math';
import { Runner } from '../../player/Runner';
import type { Train } from '../../train/Train';
import { DOOR_Z, EDGE_X } from '../../world/layout';
import { HORROR } from '../tuning';
import type { HorrorEvents } from './events';
import { Infected, type Cause, type Situation } from './Infected';
import { Paths } from './Paths';
import { ARRIVAL_PLACES, OBSTACLES, populate, TALL } from './station';
import type { Survivor } from './Survivor';

const S = HORROR.senses;
const I = HORROR.infected;
type Mover = Infected | Survivor;

/** All the infected: what they perceive, and how they move among each other. */
export class Horde {
  all: Infected[] = [];
  private readonly paths = new Paths(OBSTACLES);
  private movers: Mover[] = [];
  private pairs: Pair<Mover>[] = [];
  private pairCount = 0;

  constructor(private readonly player: Survivor, private readonly events: HorrorEvents) {}

  /** The last few are those who arrive by train; they wait out of sight until then. */
  reset(rng: Rng): void {
    const make = (id: number, resident: Parameters<typeof Infected.prototype.settleAt>[0], deaf: boolean): Infected =>
      new Infected(id, { place: resident, deaf }, rng.range(62, 88), rng.range(...I.walkSpeed));
    const residents = populate(rng);
    this.all = residents.map((r, id) => make(id, r.place, r.deaf));
    for (const place of ARRIVAL_PLACES) {
      const i = make(this.all.length, place, false);
      i.active = false;
      this.all.push(i);
    }
    this.movers = [];
    this.pairs = [];
    this.pairCount = 0;
  }

  distance(i: Infected): number {
    return Math.hypot(i.x - this.player.x, i.z - this.player.z);
  }
  /** Nothing tall stands between them. Darkness does not hide the player: they listen and smell. */
  sees(i: Infected, train: Train): boolean {
    const p = this.player;
    return this.distance(i) < I.sightRange && clearLine(i.x, i.z, p.x, p.z, 0.05, train, TALL);
  }

  /** Continuous causes: light, running, and standing in someone's face. */
  sense(dt: number, train: Train, lightsOn: boolean): void {
    const p = this.player;
    const far = lightsOn ? S.lightsFactor : 1;
    for (const i of this.all) {
      if (!i.excitable) continue;
      const d = this.distance(i);
      const clear = d < Math.max(S.flashlight.range, S.running.range) * far && this.sees(i, train);
      const inFront = i.facesTowards(p.x, p.z);

      if (i.act === 'inspect') {
        this.judge(i, clear);
        continue;
      }
      if (p.light && clear && d < S.flashlight.range * far && inFront > S.flashlight.facing && this.beamOff(i) < S.flashlight.cone) {
        i.notice(S.flashlight.rate * dt, 'light', p.x, p.z);
      }
      if (p.running && d < S.running.range * far * (clear ? 1 : S.muffled)) i.notice(S.running.rate * dt, 'running', p.x, p.z);

      if (d < S.stare.range && inFront > S.stare.facing && clear) i.faced += dt;
      else i.faced = 0;
      if (i.faced > S.stare.after) i.notice(S.stare.rate * dt, 'stare', p.x, p.z);
    }
  }

  /** Angle between the torch beam and a face. */
  private beamOff(i: Infected): number {
    const g = this.player.gaze;
    const dx = i.x - this.player.x;
    const dz = i.z - this.player.z;
    const dy = 1.6 - HORROR.player.eyeHeight;
    const cos = (g.x * dx + g.y * dy + g.z * dz) / (Math.hypot(dx, dy, dz) || 1);
    return Math.acos(clamp(cos, -1, 1));
  }

  private movedFor = 0;
  /** During an inspection only stillness and darkness help. The first moments are forgiven. */
  private judge(i: Infected, clear: boolean): void {
    const N = HORROR.inspection;
    if (i.actTime < N.grace) return;
    if (this.movedFor > N.moveTolerance) i.provoke('moved', HORROR.attention.inspectionWarning);
    else if (this.player.light && clear && this.beamOff(i) < N.lowered) i.provoke('light', HORROR.attention.inspectionWarning);
  }

  /** A sudden noise that everybody within range notices. */
  noise(x: number, z: number, range: number, amount: number, cause: Cause): void {
    for (const i of this.all) if (Math.hypot(i.x - x, i.z - z) < range) i.notice(amount, cause, x, z);
  }

  /** An announcement or a door chime: attention drops, habit takes over. Not for the enraged. */
  hush(): void {
    for (const i of this.all) if (i.active && !i.deaf && (i.mood === 'suspicious' || i.mood === 'alerted' || i.mood === 'routine')) i.calm();
  }

  /** A gunshot. Close by, the first brings them over and the second enrages them. */
  hearShot(x: number, z: number): void {
    for (const i of this.all) {
      if (!i.excitable) continue;
      const d = Math.hypot(i.x - x, i.z - z);
      if (d < S.shot.range) {
        i.shotsHeard++;
        if (i.shotsHeard > 1 || i.act === 'inspect') i.provoke('shot', HORROR.attention.attackWarning);
        else i.alarm('shot', x, z);
      } else if (d < S.shot.farRange) i.notice(Math.max(0, S.shot.far - i.attention), 'shot', x, z);
    }
  }

  /** Breaking glass: everybody close looks, the nearest few go and see. */
  distract(x: number, z: number): void {
    const B = HORROR.bottles;
    this.all
      .map((i) => ({ i, d: Math.hypot(i.x - x, i.z - z) }))
      .filter(({ i, d }) => i.excitable && d < B.range)
      .sort((a, b) => a.d - b.d)
      .forEach(({ i }, k) => i.hearNoise(x, z, k < B.walkers));
  }

  think(dt: number, train: Train): void {
    this.movedFor = this.player.moving ? this.movedFor + dt : 0;
    const inspecting = this.all.filter((i) => i.active && i.act === 'inspect');
    const situation: Situation = {
      player: this.player,
      sees: (i) => this.sees(i, train),
      othersInspect: (i) => inspecting.some((o) => o !== i && this.distance(o) < this.distance(i)),
      report: (i, what) => {
        const at = { who: i.id, x: i.x, z: i.z };
        if (what === 'mood') this.events.push({ type: 'mood', mood: i.mood, ...at });
        else this.events.push({ type: what, ...at });
        if (what === 'warn') this.startle(i);
      },
    };
    for (const i of this.all) if (i.active && !i.scripted) i.think(dt, situation);
  }

  /** An attack makes those standing right beside it look up. It never spreads further by itself. */
  private startle(from: Infected): void {
    for (const i of this.all) {
      if (i !== from && Math.hypot(i.x - from.x, i.z - from.z) < S.spread.range && i.attention < S.spread.amount) {
        i.notice(S.spread.amount - i.attention, from.attackCause, this.player.x, this.player.z);
      }
    }
  }

  /** Steering and tentative movement. */
  move(dt: number, train: Train): void {
    this.paths.newStep();
    for (const i of this.all) {
      if (!i.active) continue;
      i.prevX = i.x;
      i.prevZ = i.z;
      let wx = 0;
      let wz = 0;
      if (i.goalSpeed > 0) {
        const to = i.scripted ? { x: i.goalX, z: i.goalZ } : this.towards(i, train);
        const dx = to.x - i.x;
        const dz = to.z - i.z;
        const d = Math.hypot(dx, dz) || 1;
        // Slow down only at the very end, not at corners.
        const last = Math.hypot(i.goalX - i.x, i.goalZ - i.z);
        const speed = Math.min(i.goalSpeed, last * 2.5 + 0.05);
        [wx, wz] = this.around(i, (dx / d) * speed, (dz / d) * speed);
      }
      const k = damp(I.acceleration, dt);
      i.vx += (wx - i.vx) * k;
      i.vz += (wz - i.vz) * k;
      i.x += i.vx * dt;
      i.z += i.vz * dt;
      i.invMass = 1 / (i.mass * (i.goalSpeed > 0 ? 1 : I.standingMass));
    }
  }

  private towards(i: Infected, train: Train): { x: number; z: number } {
    // Hunting through the train's doors: by way of the nearest open one.
    const inside = i.x > EDGE_X;
    if (inside !== i.goalX > EDGE_X && train.passable) {
      const doors = HORROR.train.doors.map((d) => DOOR_Z[d]!);
      const z = doors.reduce((a, b) => (Math.abs(b - i.goalZ) < Math.abs(a - i.goalZ) ? b : a));
      const lined = Math.abs(i.z - z) < 0.3;
      if (lined) return { x: inside ? 4.4 : EDGE_X + 0.9, z };
      const front = { x: inside ? EDGE_X + 0.8 : 4.45, z };
      if (inside || clearLine(i.x, i.z, front.x, z, i.radius, this.noTrain, OBSTACLES)) return front;
      return this.paths.next(i.x, i.z, front.x, z) ?? front;
    }
    if (inside) return { x: i.goalX, z: i.goalZ };
    const near = Math.hypot(i.goalX - i.x, i.goalZ - i.z) < 5;
    if (near && clearLine(i.x, i.z, i.goalX, i.goalZ, i.radius, this.noTrain, OBSTACLES)) return { x: i.goalX, z: i.goalZ };
    return this.paths.next(i.x, i.z, i.goalX, i.goalZ) ?? { x: i.x + i.vx, z: i.z + i.vz };
  }
  private readonly noTrain = { passable: false, openness: 0, opens: () => false } as unknown as Train;

  /** Step round whoever is in the way. A hunter does not step round the player. */
  private around(i: Infected, vx: number, vz: number): [number, number] {
    const v = Math.hypot(vx, vz);
    if (v < 0.1) return [vx, vz];
    const hx = vx / v;
    const hz = vz / v;
    let side = 0;
    const consider = (x: number, z: number): void => {
      const dx = x - i.x;
      const dz = z - i.z;
      const d = Math.hypot(dx, dz);
      if (d > I.avoidRange || d < 1e-3 || (dx * hx + dz * hz) / d < 0.4) return;
      const cross = hx * dz - hz * dx;
      side += (cross > 0.02 ? 1 : -1) * (1 - d / I.avoidRange) * 1.7;
    };
    for (const o of this.all) if (o !== i && o.active && Math.abs(o.z - i.z) < I.avoidRange) consider(o.x, o.z);
    if (i.mood === 'routine') consider(this.player.x, this.player.z);
    if (i.stuck > 0.7) side += (i.id % 2 ? 1 : -1) * 1.2;
    side = clamp(side, -1.6, 1.6);
    const nx = hx + hz * side;
    const nz = hz - hx * side;
    const n = Math.hypot(nx, nz) || 1;
    return [(nx / n) * v, (nz / n) * v];
  }

  /** Keep everybody out of each other and the walls. Reports whom the player walked into. */
  collide(train: Train, iterations = 3): void {
    const all: Mover[] = [this.player, ...this.all].filter((m) => m.active && !(m instanceof Infected && m.mood === 'down'));
    if (all.length !== this.movers.length || this.movers.some((m) => !all.includes(m))) this.movers = all;
    this.pairCount = findPairs(this.movers, 0.8, this.pairs);
    this.player.pressedBy = 0;
    for (let k = 0; k < iterations; k++) {
      for (let n = 0; n < this.pairCount; n++) {
        const { a, b } = this.pairs[n]!;
        if (!separate(a, b, 0.05) || k > 0) continue;
        const other = a instanceof Runner ? b : b instanceof Runner ? a : null;
        if (other instanceof Infected) this.touch(other);
      }
      for (const m of this.movers) resolveStatic(m, train, OBSTACLES);
    }
  }

  private touch(i: Infected): void {
    const p = this.player;
    if (p.isAhead(i.x, i.z)) p.pressedBy++;
    const mine = p.approaching(i.x, i.z);
    const d = this.distance(i) || 1;
    const theirs = (i.vx * (p.x - i.x) + i.vz * (p.z - i.z)) / d;
    // Whoever does the walking is the one who bumps.
    if (i.bumpRest > 0 || mine < S.bump.minSpeed || theirs > mine) return;
    i.bumpRest = S.bump.cooldown;
    if (i.act === 'inspect') {
      if (i.actTime > HORROR.inspection.grace) i.provoke('bump', HORROR.attention.inspectionWarning);
    } else i.notice(S.bump.amount, 'bump', p.x, p.z);
  }

  /** After collisions: real speed, for animation and for noticing when someone is stuck. */
  settle(dt: number): void {
    for (const i of this.all) {
      if (!i.active) continue;
      const ax = (i.x - i.prevX) / dt;
      const az = (i.z - i.prevZ) / dt;
      i.vx = i.vx * 0.5 + ax * 0.5;
      i.vz = i.vz * 0.5 + az * 0.5;
      const v = Math.hypot(ax, az);
      i.pace += ((i.goalSpeed > 0 ? v : 0) - i.pace) * damp(8, dt);
      i.stride += i.goalSpeed > 0 ? v * dt : 0;
      const wanted = Math.min(i.goalSpeed, Math.hypot(i.goalX - i.x, i.goalZ - i.z));
      const gained = i.goalSpeed > 0 && v > wanted * 0.25;
      i.stuck = i.goalSpeed > 0 && !gained ? i.stuck + dt : Math.max(0, i.stuck - dt * 0.7);
    }
  }
}
