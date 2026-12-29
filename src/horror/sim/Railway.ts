import type { Rng } from '../../core/math';
import type { Train } from '../../train/Train';
import { DOOR_Z, EDGE_X, FAR_X, THRESHOLD_X } from '../../world/layout';
import { HORROR } from '../tuning';
import { gather, sendHome } from './Announcer';
import type { HorrorEvents } from './events';
import type { Horde } from './Horde';
import type { Infected } from './Infected';

const T = HORROR.train;

interface Errand {
  who: Infected;
  /** Still to walk through, nearest first. */
  way: { x: number; z: number }[];
  /** Train time at which it sets off. */
  at: number;
  boarding: boolean;
}

/** The one train of the night: who gets off, who gets on, and when it is gone. */
export class Railway {
  running = false;
  used = false;
  private errands: Errand[] = [];
  private called = false;

  constructor(private readonly train: Train, private readonly horde: Horde, private readonly events: HorrorEvents, private rng: Rng) {}

  reset(rng: Rng): void {
    this.rng = rng;
    this.running = this.used = this.called = false;
    this.errands = [];
    this.train.reset();
  }

  start(): void {
    if (this.used) return;
    this.running = this.used = true;
    this.train.reset();
    this.events.push({ type: 'chime' });
    this.horde.hush();
    gather(this.horde, this.rng);
    this.fill();
  }

  /** The eight on board, each behind one of the middle doors. */
  private fill(): void {
    this.horde.all.slice(-T.arrivals).forEach((who, k) => {
      const z = DOOR_Z[T.doors[k % T.doors.length]!]!;
      const row = Math.floor(k / T.doors.length);
      who.x = who.prevX = who.goalX = 6.1 + row * 0.6;
      who.z = who.prevZ = who.goalZ = z + (row % 2 ? 0.2 : -0.1);
      who.heading = -Math.PI / 2;
      who.scripted = who.active = true;
      const after = 0.6 + row * T.doorInterval + this.rng.range(0, 0.3);
      this.errands.push({ who, at: after, boarding: false, way: [{ x: EDGE_X + 0.3, z }, { x: 3.4, z }, { x: 2.1, z: z - 0.6 }] });
    });
  }

  /** Up to capacity, nearest the doors first; the angry and the distracted miss it. */
  private callAboard(): void {
    const waiting = this.horde.all.filter((i) => i.active && !i.deaf && !i.scripted && i.mood === 'routine' && i.errand === null && i.z > -11 && i.z < 11 && i.x > 1.3);
    const queues = T.doors.map((d) => ({ z: DOOR_Z[d]!, n: 0 }));
    const near = (i: Infected): number => Math.min(...queues.map((q) => Math.hypot(EDGE_X - i.x, q.z - i.z)));
    waiting.sort((a, b) => near(a) - near(b));
    waiting.slice(0, T.capacity).forEach((who) => {
      const q = queues.reduce((a, b) => (Math.abs(who.z - a.z) + a.n * 0.9 <= Math.abs(who.z - b.z) + b.n * 0.9 ? a : b));
      const seat = { x: 6 + (q.n % 3) * 0.62, z: q.z + (Math.floor(q.n / 3) + 0.5) * 0.62 * (q.n % 2 ? 1 : -1) };
      who.scripted = true;
      this.errands.push({ who, at: q.n * T.doorInterval, boarding: true, way: [{ x: 4.55, z: q.z }, { x: EDGE_X + 0.75, z: q.z }, { x: Math.min(seat.x, FAR_X - 0.4), z: seat.z }] });
      q.n++;
    });
  }

  step(dt: number): void {
    if (!this.running) return;
    const { train } = this;
    if (train.step(dt)) {
      if (train.phase === 'doorsOpening') {
        this.events.push({ type: 'doors', opening: true });
        this.horde.hush();
      } else if (train.phase === 'closingWarning') this.horde.hush();
      else if (train.phase === 'doorsClosing') this.events.push({ type: 'doors', opening: false });
      else if (train.phase === 'departure') this.sealed();
    }
    const open = train.phase === 'boarding' ? train.phaseTime : train.phase === 'closingWarning' ? T.timetable.boarding + train.phaseTime : -1;
    if (!this.called && open >= T.boardAfter) {
      this.called = true;
      this.callAboard();
    }
    for (const e of this.errands) this.walk(e, open - (e.boarding ? T.boardAfter : 0));
    this.errands = this.errands.filter((e) => e.who.scripted);
    if (train.finished) this.gone();
  }

  private walk(e: Errand, clock: number): void {
    const { who, way } = e;
    who.goalSpeed = 0;
    if (who.mood === 'down') return void (who.scripted = false);
    const next = way[0];
    if (!next) {
      if (!e.boarding) this.release(who);
      return;
    }
    if (clock < e.at) return;
    const far = Math.hypot(next.x - who.x, next.z - who.z);
    if (far < 0.3 || (way.length === 1 && e.boarding && who.stuck > 1)) {
      way.shift();
      return;
    }
    who.goalX = next.x;
    who.goalZ = next.z;
    who.goalSpeed = who.walkSpeed;
    who.heading += turnTo(who, dtTurn);
  }

  /** Off the train: from here on it is an ordinary passenger looking for the way out. */
  private release(who: Infected): void {
    who.scripted = false;
    who.send(who.home);
  }

  private sealed(): void {
    for (const { who, boarding } of this.errands) if (boarding && who.x < THRESHOLD_X) this.release(who);
    // Anyone inside travels, whatever it came in for.
    for (const i of this.horde.all) if (i.active && i.x >= THRESHOLD_X) {
      i.scripted = true;
      i.goalSpeed = 0;
    }
    sendHome(this.horde, this.rng, 8);
  }

  private gone(): void {
    this.running = false;
    for (const i of this.horde.all) if (i.x >= THRESHOLD_X) i.active = i.scripted = false;
    this.errands = [];
  }
}

const dtTurn = 0.08;
function turnTo(i: Infected, k: number): number {
  const a = Math.atan2(i.goalX - i.x, i.goalZ - i.z) - i.heading;
  return Math.atan2(Math.sin(a), Math.cos(a)) * k;
}
