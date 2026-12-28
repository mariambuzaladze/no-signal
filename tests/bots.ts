import { CONFIG } from '../src/config';
import { Controls } from '../src/input/Controls';
import { World } from '../src/world/World';
import { DOOR_Z, EDGE_X } from '../src/world/layout';

export interface BotOptions {
  door: number;
  shove?: boolean;
  sprint?: boolean;
  /** Seconds to stand still before setting off. */
  wait?: number;
}

/** Walks the middle lane to a door, waits in front of it, then pushes in. */
export function runBot(seed: number, o: BotOptions): { world: World; longestStall: number; fight: number } {
  const world = new World(seed);
  const c = new Controls();
  const dt = CONFIG.sim.step;
  const p = world.player;
  const doorZ = DOOR_Z[o.door]!;
  let stall = 0;
  let longestStall = 0;
  /** Seconds from reaching the waiting crowd to getting aboard. */
  let fight = 0;
  for (let t = 0; t < 45 && !world.journey.outcome; t += dt) {
    let tx = 0.6;
    const tz = doorZ;
    if (Math.abs(p.z - doorZ) < 0.5 || p.x > 1.6) tx = EDGE_X + 1.4;
    const dx = tx - p.x;
    const dz = tz - p.z;
    p.yaw = Math.atan2(-dx, -dz);
    const go = t > (o.wait ?? 0);
    c.moveY = go ? 1 : 0;
    // Sprint in the open only, keeping enough stamina to shove.
    c.sprint = go && !!o.sprint && p.x < 1.6 && p.stamina > 55;
    if (o.shove && world.train.passable && p.x > 2.8) c.pressShove();
    world.step(dt, c);
    const blocked = go && world.train.passable && Math.hypot(p.x - p.prevX, p.z - p.prevZ) / dt < 0.1;
    if (p.x > 2.8 && world.train.passable) fight += dt;
    stall = blocked ? stall + dt : 0;
    longestStall = Math.max(longestStall, stall);
  }
  return { world, longestStall, fight };
}
