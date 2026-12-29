import { CONFIG } from '../src/config';
import { clearLine } from '../src/collision/Collision';
import { Rng } from '../src/core/math';
import { Controls } from '../src/input/Controls';
import { Navigator } from '../src/inspector/Navigator';
import { DOOR_Z, EDGE_X, INNER_X, THRESHOLD_X } from '../src/world/layout';
import { World } from '../src/world/World';

/**
 * Scripted players, from thoughtless to cunning.
 * - idle: stands still.
 * - camper: walks to the nearest door, boards when it opens, stays aboard.
 * - far: runs to a distant door, boards when it opens, stays aboard.
 * - early: dodges, then boards well before the doors shut and stays.
 * - hop: dodges, then times a dash through a door for the last moment.
 * - bait: dodges, runs through a car with the inspector behind, and steps off at the last moment
 *   if he followed, or stays aboard if he did not.
 */
export const STRATEGIES = ['idle', 'camper', 'far', 'early', 'hop', 'bait'] as const;
export type Strategy = (typeof STRATEGIES)[number];

export interface BotRun {
  world: World;
  /** Seconds survived. */
  time: number;
  grabs: number;
  barges: number;
  vaults: number;
  /** The inspector's mean speed while chasing, m/s. */
  inspectorPace: number;
  /** Longest time the inspector made no headway while chasing. */
  inspectorStall: number;
  meanGap: number;
}

const dt = CONFIG.sim.step;
const INSIDE = INNER_X + 0.75;
const OUTSIDE = EDGE_X - 0.9;

export function runBot(strategy: Strategy, seed: number, arrangement: number, skill = 1): BotRun {
  const w = new World(seed, arrangement);
  const c = new Controls();
  const rng = new Rng(seed * 7919 + 13);
  const nav = new Navigator();
  nav.setObstacles(w.obstacles);
  const { player: p, inspector: i, train } = w;
  const r: BotRun = { world: w, time: 0, grabs: 0, barges: 0, vaults: 0, inspectorPace: 0, inspectorStall: 0, meanGap: 0 };

  let goal = { x: p.x, z: p.z };
  let sprint = false;
  let think = 0;
  let react = 0;
  let still = 0;
  let steps = 0;
  let chased = 0;
  /** Doors chosen for the final trick: in through one, and for bait out through another. */
  let inDoor = -1;
  let outDoor = -1;
  /** People misjudge the clock; less so with skill. */
  const timing = rng.range(-0.25, 0.25) / skill;

  const gap = (): number => Math.hypot(p.x - i.x, p.z - i.z);
  const pace = (): number => (p.stamina > 35 ? 4.1 : 3);

  /** Look two seconds ahead: run one way, perhaps turn, with him cutting straight across. */
  const dodge = (): void => {
    const L = CONFIG.layout;
    const crowdAt = (x: number, z: number): number =>
      w.crowd.passengers.reduce((n, q) => n + (q.active && Math.hypot(q.x - x, q.z - z) < 0.75 ? 1 : 0), 0);
    let best = -Infinity;
    const heading = Math.atan2(p.vx, p.vz);
    for (let k = 0; k < 16; k++) {
      const first = (k / 16) * Math.PI * 2;
      const dx = Math.sin(first);
      const dz = Math.cos(first);
      const ax = Math.max(-4.6, Math.min(4.4, p.x + dx * 2.4));
      const az = Math.max(-31, Math.min(31, p.z + dz * 2.4));
      if (!clearLine(p.x, p.z, ax, az, 0.2, train, w.obstacles)) continue;
      const crowd = crowdAt(p.x + dx * 1.2, p.z + dz * 1.2) + crowdAt(ax, az);
      for (const turn of [-1.2, -0.5, 0, 0.5, 1.2]) {
        let px = p.x, pz = p.z, ix = i.x, iz = i.z;
        let closest = gap();
        for (let t = 0; t < 2.4; t += 0.15) {
          const h = first + (t > 0.7 ? turn : 0);
          px = Math.max(-L.platformHalfWidth + 0.3, Math.min(L.platformHalfWidth - 0.4, px + Math.sin(h) * 0.54));
          pz = Math.max(-L.platformHalfLength + 0.3, Math.min(L.platformHalfLength - 0.3, pz + Math.cos(h) * 0.54));
          const d = Math.hypot(px - ix, pz - iz) || 1;
          ix += ((px - ix) / d) * 0.51;
          iz += ((pz - iz) / d) * 0.51;
          closest = Math.min(closest, d);
        }
        const room = Math.min(31 - Math.abs(pz), 12) * 0.06;
        const score = closest * 2 + Math.hypot(px - ix, pz - iz) + room - crowd * 0.5 + Math.cos(first - heading) * 0.5;
        if (score > best) {
          best = score;
          goal = { x: ax, z: az };
        }
      }
    }
    sprint = gap() < 4;
  };

  const plan = (): void => {
    const left = train.secondsUntilSealed;
    if (strategy === 'idle') return;
    if (strategy === 'camper' || strategy === 'far') {
      const door = DOOR_Z[strategy === 'camper' ? 1 : 7]!;
      goal = { x: train.passable ? INSIDE : OUTSIDE, z: door };
      sprint = strategy === 'far';
      return;
    }
    if (strategy === 'early') {
      if (inDoor < 0 && train.passable && left < 12) inDoor = nearest(p.z);
      if (inDoor < 0) return dodge();
      goal = { x: INSIDE, z: DOOR_Z[inDoor]! + (p.x > THRESHOLD_X ? 2.5 : 0) };
      sprint = true;
      return;
    }
    // hop and bait: commit to a door when running there now gets the player in at the right time.
    if (inDoor < 0) {
      dodge();
      if (!train.passable) return;
      const target = strategy === 'hop' ? 0.45 : 2.9;
      DOOR_Z.forEach((z, d) => {
        const mine = Math.hypot(p.x - INSIDE, p.z - z);
        const his = Math.hypot(i.x - INSIDE, i.z - z);
        if (his < mine + 1.2 || Math.abs(mine / pace() - (left - target + timing)) > 0.3) return;
        inDoor = d;
        const first = d - (d % 3);
        // Leave by the next door along the car, away from him.
        outDoor = i.z < p.z ? (d < first + 2 ? d + 1 : d - 1) : d > first ? d - 1 : d + 1;
      });
      if (inDoor < 0) return;
    }
    sprint = true;
    goal = { x: INSIDE, z: DOOR_Z[inDoor]! };
    if (strategy === 'hop' || p.x < THRESHOLD_X && !w.journey.playerBoarded) return;
    // Aboard: watch which side he is on, and be on the other one when it matters.
    const heAboard = i.x > THRESHOLD_X;
    const wait = { x: INNER_X + 0.3, z: DOOR_Z[outDoor]! };
    if (p.x < THRESHOLD_X) goal = heAboard || left > 0.8 ? { x: OUTSIDE - 1, z: DOOR_Z[outDoor]! } : wait;
    else if (heAboard && (left < 0.6 + timing || gap() < 1.6)) goal = { x: OUTSIDE, z: DOOR_Z[outDoor]! };
    else goal = wait;
  };

  while (!w.journey.outcome && train.time < 60) {
    think -= dt;
    if (think <= 0) {
      think = p.x > EDGE_X - 1 ? 0.1 : 0.2;
      plan();
      nav.aimAt(goal.x, goal.z, train, w.crowd.passengers);
    }
    const to = Math.hypot(goal.x - p.x, goal.z - p.z) < 0.35 ? null : nav.waypoint(p.x, p.z, train);
    c.moveY = to && strategy !== 'idle' ? 1 : 0;
    if (to) p.yaw = Math.atan2(-(to.x - p.x), -(to.z - p.z));
    // Keep some breath for the finish.
    c.sprint = sprint && (inDoor >= 0 || p.stamina > 30);
    // Around a quarter of a second to notice the button.
    react = w.action ? react + dt : 0;
    if (strategy !== 'idle' && react > 0.24 && (w.action !== 'barge' || p.stamina > 45 || inDoor >= 0)) c.pressAction();
    w.step(dt, c);
    w.events.drain((e) => {
      if (e.type === 'grab') r.grabs++;
      if (e.type === 'barge') r.barges++;
      if (e.type === 'vault') r.vaults++;
    });
    const speed = Math.hypot(i.x - i.prevX, i.z - i.prevZ) / dt;
    const chasing = i.state === 'chasing' && i.stateTime > 0.5;
    if (chasing) {
      r.inspectorPace += speed;
      chased++;
    }
    still = chasing && speed < 0.25 ? still + dt : 0;
    r.inspectorStall = Math.max(r.inspectorStall, still);
    r.meanGap += gap();
    steps++;
  }
  r.time = train.time;
  r.meanGap /= steps;
  r.inspectorPace /= Math.max(1, chased);
  return r;
}

function nearest(z: number): number {
  return DOOR_Z.reduce((best, d, k) => (Math.abs(d - z) < Math.abs(DOOR_Z[best]! - z) ? k : best), 0);
}
