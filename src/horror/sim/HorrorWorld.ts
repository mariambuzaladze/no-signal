import { Rng } from '../../core/math';
import { Train } from '../../train/Train';
import { THRESHOLD_X } from '../../world/layout';
import { HORROR } from '../tuning';
import { Announcer, sendHome } from './Announcer';
import { Equipment } from './Equipment';
import { HorrorEvents, type HorrorOutcome, type LossReason } from './events';
import { Horde } from './Horde';
import type { HorrorControls } from './HorrorControls';
import type { Infected } from './Infected';
import { findTarget, secondsFor, type Interaction, type Target } from './Interactions';
import { Railway } from './Railway';
import { CABINETS, type Power } from './station';
import { Survivor } from './Survivor';

/** The whole run without picture, sound or DOM, so it can be played by scripts in tests. */
export class HorrorWorld {
  readonly player = new Survivor();
  readonly events = new HorrorEvents();
  readonly horde = new Horde(this.player, this.events);
  readonly train = new Train(HORROR.train.timetable, HORROR.train.doors);
  private rng = new Rng(1);
  readonly announcer = new Announcer(this.horde, this.events, this.rng);
  readonly railway = new Railway(this.train, this.horde, this.events, this.rng);
  readonly equipment = new Equipment(this.player, this.horde, this.events);
  power: Power = 'speakers';
  time = 0;
  outcome: HorrorOutcome | null = null;
  sinceOutcome = 0;
  /** Somebody has hold of the player. */
  grab: { by: Infected; time: number } | null = null;
  /** What E would do now, and what it is doing. */
  target: Target | null = null;
  interaction: Interaction | null = null;
  /** E must be let go before it starts something new. */
  private spent = false;
  medicine = 0;
  opened: boolean[] = [];
  private stepped = 0;

  constructor(seed: number) {
    this.reset(seed);
  }

  reset(seed: number): void {
    const rng = (this.rng = new Rng(seed));
    this.player.reset();
    this.horde.reset(rng);
    this.medicine = Math.floor(rng.next() * CABINETS.length);
    this.opened = CABINETS.map(() => false);
    this.announcer.reset(rng);
    this.railway.reset(rng);
    this.equipment.reset();
    this.target = this.interaction = null;
    this.spent = false;
    this.power = 'speakers';
    this.time = this.sinceOutcome = this.stepped = 0;
    this.outcome = null;
    this.grab = null;
    this.events.drain(() => {});
  }

  step(dt: number, c: HorrorControls): void {
    const { player, horde, train } = this;
    this.time += dt;
    if (this.outcome) this.sinceOutcome += dt;
    const alive = this.outcome === null;
    if (c.take('light') && alive) {
      player.light = !player.light;
      this.events.push({ type: 'light', on: player.light });
    }
    if (alive) this.interact(dt, c);
    const free = alive && !this.grab && !this.interaction;
    player.move(dt, c, free);
    this.equipment.step(dt, c, train, free);
    if (!this.railway.running) this.announcer.step(dt);
    this.railway.step(dt);
    if (alive && train.sealed && this.railway.running && player.x >= THRESHOLD_X) this.end(false, 'boarded');

    if (alive) horde.sense(dt, train, this.power === 'lights');
    horde.think(dt, train);
    horde.move(dt, train);
    horde.collide(train);
    player.settle(dt);
    horde.settle(dt);
    if (!this.outcome) this.resolveGrab(dt, c);
    this.footsteps();
  }

  /** The lever has gone over. Only one system has power at a time. */
  switchTo(power: Power): void {
    if (power === this.power) return;
    this.power = power;
    this.events.push({ type: 'power', to: power });
    if (power === 'speakers') return this.announcer.restart();
    this.announcer.silence();
    if (power === 'train') this.railway.start();
    // The train in the station matters more to them than the lamps.
    else if (!this.railway.running) sendHome(this.horde, this.rng, 5);
  }

  private interact(dt: number, c: HorrorControls): void {
    const { player } = this;
    if (!c.interact) this.spent = false;
    if (this.grab) {
      this.target = this.interaction = null;
      return;
    }
    const now = this.interaction;
    if (now) {
      if (!c.interact) {
        this.interaction = null;
        return;
      }
      now.time += dt;
      now.progress = Math.min(1, now.time / secondsFor(now.target));
      if (now.progress < 1) return;
      this.interaction = null;
      this.spent = true;
      this.complete(now.target);
      return;
    }
    this.target = findTarget(player, { power: this.power, trainUsed: this.railway.used, opened: this.opened });
    if (!c.interact || this.spent || !this.target) return;
    if (this.target.kind === 'gate' && this.target.locked) {
      this.spent = true;
      return this.events.push({ type: 'locked' });
    }
    this.interaction = { target: this.target, time: 0, progress: 0 };
    if (this.target.kind === 'lever') this.events.push({ type: 'leverStart' });
  }

  private complete(t: Target): void {
    const { player } = this;
    if (t.kind === 'lever') {
      this.switchTo(t.power);
      const L = HORROR.senses.lever;
      this.horde.noise(player.x, player.z, L.range, L.amount, 'lever');
    } else if (t.kind === 'cabinet') {
      const at = CABINETS[t.index]!;
      this.opened[t.index] = true;
      const found = t.index === this.medicine;
      if (found) player.hasMedicine = true;
      this.events.push({ type: 'cabinet', index: t.index, found, x: at.x, z: at.z });
    } else this.end(true, null);
    this.target = null;
  }

  private resolveGrab(dt: number, c: HorrorControls): void {
    const { player } = this;
    const pressed = c.take('tear');
    const g = this.grab;
    if (g) {
      g.time += dt;
      if (pressed && player.escapes > 0) {
        player.escapes--;
        player.immunity = HORROR.grab.immunity;
        player.breath = Math.min(HORROR.player.breath.seconds, player.breath + HORROR.grab.breathBack);
        g.by.reel();
        this.grab = null;
        this.events.push({ type: 'tornLoose' });
      } else if (g.time >= HORROR.grab.window) this.end(false, g.by.attackCause);
      return;
    }
    if (player.immunity > 0) return;
    const by = this.horde.all.find(
      (i) => i.active && i.act === 'chase' && this.horde.distance(i) < HORROR.grab.reach && this.horde.sees(i, this.train),
    );
    if (!by) return;
    by.hold();
    const last = player.escapes === 0;
    this.events.push({ type: 'grab', who: by.id, last, x: by.x, z: by.z });
    if (last) this.end(false, by.attackCause);
    else this.grab = { by, time: 0 };
  }

  private end(won: boolean, reason: LossReason | null): void {
    if (this.outcome) return;
    this.outcome = { won, reason };
    this.events.push({ type: 'outcome', outcome: this.outcome });
  }

  private footsteps(): void {
    const { player } = this;
    if (player.walked - this.stepped < (player.running ? 1.15 : 0.72)) return;
    this.stepped = player.walked;
    if (player.moving) this.events.push({ type: 'step', running: player.running });
  }
}
