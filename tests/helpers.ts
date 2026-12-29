import { CONFIG } from '../src/config';
import { Controls } from '../src/input/Controls';
import type { Runner } from '../src/player/Runner';
import { DOORS_SEALED_AT } from '../src/train/Train';
import { World } from '../src/world/World';

export const dt = CONFIG.sim.step;

export function advance(w: World, seconds: number, c = new Controls()): void {
  for (let t = 0; t < seconds; t += dt) w.step(dt, c);
}
export function put(r: Runner, x: number, z: number): void {
  r.x = r.prevX = x;
  r.z = r.prevZ = z;
  r.vx = r.vz = 0;
}
/** Remove the crowd, and optionally the inspector, to test one thing alone. */
export function clear(w: World, inspector = false): World {
  for (const p of w.crowd.passengers) p.active = false;
  w.inspector.active = inspector;
  w.obstacles.length = 0;
  w.obstaclesChanged();
  w.step(dt, new Controls());
  // Let him finish whistling, so tests start with the chase on.
  if (inspector) while (w.inspector.state === 'waiting') w.step(dt, new Controls());
  return w;
}
/** Skip to a number of seconds before the doorway seals, without simulating the chase. */
export function skipTo(w: World, beforeSeal: number): void {
  while (w.train.time < DOORS_SEALED_AT - beforeSeal) w.train.step(dt);
}
/** Camera yaw that looks along a direction. */
export const yawTo = (dx: number, dz: number): number => Math.atan2(-dx, -dz);
export function eventsOf(w: World): string[] {
  const seen: string[] = [];
  w.events.drain((e) => seen.push(e.type));
  return seen;
}
