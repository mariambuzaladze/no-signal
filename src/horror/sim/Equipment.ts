import { clearLine } from '../../collision/Collision';
import { CONFIG } from '../../config';
import type { Train } from '../../train/Train';
import { EDGE_X } from '../../world/layout';
import { HORROR } from '../tuning';
import type { HorrorEvents } from './events';
import type { Horde } from './Horde';
import type { HorrorControls } from './HorrorControls';
import type { Infected } from './Infected';
import { TALL } from './station';
import type { Survivor } from './Survivor';

const G = HORROR.pistol;
const B = HORROR.bottles;

export interface FlyingBottle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** Bottles and pistol. */
export class Equipment {
  flying: FlyingBottle[] = [];

  constructor(private readonly player: Survivor, private readonly horde: Horde, private readonly events: HorrorEvents) {}

  reset(): void {
    this.flying = [];
  }

  /** `free`: hands are free to throw and shoot. Presses at other times are dropped. */
  step(dt: number, c: HorrorControls, train: Train, free: boolean): void {
    const throwing = c.take('throw');
    const firing = c.take('fire');
    if (free && throwing && this.player.bottles > 0) this.throwBottle();
    if (free && firing) this.fire(train);
    this.flying = this.flying.filter((b) => !this.fly(b, dt));
  }

  private throwBottle(): void {
    const p = this.player;
    const g = p.gaze;
    p.bottles--;
    this.flying.push({
      x: p.x + g.x * 0.3, y: HORROR.player.eyeHeight, z: p.z + g.z * 0.3,
      vx: g.x * B.speed, vy: g.y * B.speed + B.lift, vz: g.z * B.speed,
    });
    this.events.push({ type: 'thrown' });
  }

  /** True once it has landed. */
  private fly(b: FlyingBottle, dt: number): boolean {
    b.vy -= B.gravity * dt;
    const x = b.x + b.vx * dt;
    const z = b.z + b.vz * dt;
    const wall = Math.abs(x) > EDGE_X + 2.6 || Math.abs(z) > CONFIG.layout.platformHalfLength - 0.1
      || TALL.some((o) => b.y < o.height && Math.abs(x - o.x) < o.hx && Math.abs(z - o.z) < o.hz);
    if (wall) b.vx = b.vz = 0;
    else {
      b.x = x;
      b.z = z;
    }
    b.y += b.vy * dt;
    if (b.y > (Math.abs(b.x) < EDGE_X ? 0.04 : -CONFIG.layout.trackDepth + 0.04)) return false;
    this.events.push({ type: 'bottle', x: b.x, z: b.z });
    this.horde.distract(b.x, b.z);
    return true;
  }

  private fire(train: Train): void {
    const p = this.player;
    if (p.raised < 0.8 || p.sinceShot < G.cooldown) return;
    p.sinceShot = 0;
    if (p.bullets === 0) return this.events.push({ type: 'empty' });
    p.bullets--;
    const hit = this.aimedAt(train);
    hit?.fall();
    this.events.push({ type: 'shot', hit: hit !== null });
    this.horde.hearShot(p.x, p.z);
  }

  /** The nearest infected on the line of fire. */
  private aimedAt(train: Train): Infected | null {
    const p = this.player;
    const g = p.gaze;
    const flat = Math.hypot(g.x, g.z) || 1e-6;
    let best: Infected | null = null;
    let nearest: number = G.range;
    for (const i of this.horde.all) {
      if (!i.active || i.mood === 'down') continue;
      const dx = i.x - p.x;
      const dz = i.z - p.z;
      const along = (dx * g.x + dz * g.z) / flat;
      const aside = Math.abs(dx * g.z - dz * g.x) / flat;
      const height = HORROR.player.eyeHeight + (g.y / flat) * along;
      if (along <= 0 || along >= nearest || aside > G.bodyRadius || height < 0 || height > 1.85) continue;
      if (!clearLine(p.x, p.z, i.x, i.z, 0.02, train, TALL)) continue;
      nearest = along;
      best = i;
    }
    return best;
  }
}
