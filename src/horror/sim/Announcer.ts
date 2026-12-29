import type { Rng } from '../../core/math';
import { HORROR } from '../tuning';
import type { HorrorEvents } from './events';
import type { Horde } from './Horde';
import type { Infected } from './Infected';
import { gatheringPlaces, type Place } from './station';

const N = HORROR.announcements;
const TO_TRACK = Math.PI / 2;
const PLACES = gatheringPlaces(HORROR.train.doors);

/** Habit pulls everybody who can hear to the middle carriage doors. */
export function gather(horde: Horde, rng: Rng): void {
  const free = PLACES.map((p) => p);
  const coming = horde.all.filter((i) => i.active && !i.deaf && !i.scripted && i.mood !== 'down');
  // Those nearest the doors get the front row, as they would.
  coming.sort((a, b) => Math.abs(a.z) - Math.abs(b.z) || a.id - b.id);
  const front = free.slice(0, coming.length);
  for (const i of coming) {
    let best = 0;
    front.forEach((p, k) => {
      if (reach(i, p) < reach(i, front[best]!)) best = k;
    });
    const [p] = front.splice(best, 1);
    if (p) i.send({ x: p.x, z: p.z, heading: TO_TRACK + rng.range(-0.25, 0.25) }, rng.range(0.4, N.stagger));
  }
}
const reach = (i: Infected, p: { x: number; z: number }): number => Math.hypot(i.x - p.x, i.z - p.z);

export function sendHome(horde: Horde, rng: Rng, over: number): void {
  for (const i of horde.all) if (i.active && !i.deaf && !i.scripted) i.send(i.home, rng.range(0.2, over));
}

/**
 * The automatic announcement: a train that never comes. Runs only while the speakers have
 * power. The crowd's rhythm is meant to be learnt by watching.
 */
export class Announcer {
  /** Seconds into the cycle; negative while waiting for the first one. Null: silent. */
  private clock: number | null = -N.first;
  private stage: 'quiet' | 'gather' | 'edge' | 'return' = 'quiet';

  constructor(private readonly horde: Horde, private readonly events: HorrorEvents, private rng: Rng) {}

  reset(rng: Rng): void {
    this.rng = rng;
    this.clock = -N.first;
    this.stage = 'quiet';
  }
  silence(): void {
    this.clock = null;
    this.stage = 'quiet';
  }
  /** Power is back: the recording starts again shortly. */
  restart(): void {
    this.clock = -N.afterPower;
    this.stage = 'quiet';
  }

  /** The chime and the voice. Whoever hears it drops what it was looking at and follows habit. */
  announce(): void {
    this.clock = 0;
    this.stage = 'gather';
    this.events.push({ type: 'announcement' });
    this.horde.hush();
    gather(this.horde, this.rng);
  }

  step(dt: number): void {
    if (this.clock === null) return;
    const before = this.clock;
    this.clock += dt;
    if ((before < 0 && this.clock >= 0) || this.clock >= N.every) return this.announce();
    if (this.stage === 'gather' && this.clock >= N.edgeAt) {
      this.stage = 'edge';
      for (const i of this.horde.all) {
        if (!i.active || i.deaf || i.scripted || i.destination === i.home) continue;
        const { x, z, heading } = i.destination;
        const closer: Place = { x: Math.min(4.62, x + 0.32), z, heading };
        i.send(closer, this.rng.range(0, 2.5));
      }
    } else if (this.stage === 'edge' && this.clock >= N.returnAt) {
      this.stage = 'return';
      // Slowly, in ones and twos.
      sendHome(this.horde, this.rng, 7);
    }
  }
}
