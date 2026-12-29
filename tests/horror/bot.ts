import { HorrorControls } from '../../src/horror/sim/HorrorControls';
import { HorrorWorld } from '../../src/horror/sim/HorrorWorld';
import { CABINETS, GATE, HOARDING, NOTCHES, OBSTACLES, type Power } from '../../src/horror/sim/station';
import { HORROR } from '../../src/horror/tuning';

const CELL = 0.2;
const NX = 51;
const NZ = 321;
const dt = HORROR.sim.step;
type Route = 'strip' | 'passage';

export interface Plan {
  lever?: Power;
  /** Waits by the booth until this holds. */
  wait?: (w: HorrorWorld) => boolean;
  out: Route;
  back: Route;
  run?: boolean;
  /** Keeps the torch on, pointed where it is going. */
  torch?: boolean;
  /** Looks left and right all the time, as somebody scared would. */
  nervous?: boolean;
}
export interface Result {
  won: boolean;
  reason: string | null;
  seconds: number;
  grabs: number;
  inspections: number;
  /** Times somebody stopped and turned to look. */
  noticed: number;
}

/**
 * Plays a whole run through the same controls a person has. It sees everybody, which a person
 * in the dark does not, so its results are an upper bound and not a difficulty rating.
 */
export function play(seed: number, plan: Plan, limit = 420): Result {
  const w = new HorrorWorld(seed);
  const c = new HorrorControls();
  const { player: p } = w;
  let seconds = 0;
  let grabs = 0;
  let inspections = 0;
  let noticed = 0;
  let path: { x: number; z: number }[] = [];
  let replan = 0;
  let closed: Route | null = null;

  const tick = (): void => {
    if (w.grab && w.grab.time > 0.35) c.press('tear');
    w.step(dt, c);
    seconds += dt;
    w.events.drain((e) => {
      if (e.type === 'grab') grabs++;
      if (e.type === 'inspect') inspections++;
      if (e.type === 'mood' && e.mood === 'suspicious') noticed++;
    });
  };
  const over = (): boolean => w.outcome !== null || seconds > limit;
  const face = (x: number, z: number, y: number = HORROR.player.eyeHeight): void => {
    p.yaw = Math.atan2(-(x - p.x), -(z - p.z));
    p.pitch = Math.atan2(y - HORROR.player.eyeHeight, Math.hypot(x - p.x, z - p.z));
  };
  const goTo = (x: number, z: number, near: number): void => {
    while (!over() && Math.hypot(x - p.x, z - p.z) > near) {
      const hunted = w.horde.all.some((i) => i.active && i.mood === 'aggressive' && w.horde.distance(i) < 9);
      // Freeze for whoever comes to look.
      const watched = !hunted && w.horde.all.some((i) => i.active && i.mood === 'alerted' && w.horde.distance(i) < 2);
      if ((replan -= dt) <= 0) {
        replan = 0.4;
        path = route(w, x, z, closed);
      }
      while (path.length > 1 && Math.hypot(path[0]!.x - p.x, path[0]!.z - p.z) < 0.35) path.shift();
      const next = path[0] ?? { x, z };
      face(next.x, next.z);
      const glance = plan.nervous && !hunted && !watched ? Math.sin(seconds * 1.1) * 1.1 : 0;
      p.yaw += glance;
      c.moveX = watched ? 0 : Math.sin(glance);
      c.moveY = watched ? 0 : Math.cos(glance);
      c.run = hunted || plan.run === true;
      p.light = plan.torch === true && !watched;
      tick();
    }
    c.moveX = c.moveY = 0;
    c.run = false;
  };
  const use = (x: number, z: number, y: number, done: () => boolean): void => {
    c.interact = false;
    if (!over()) tick();
    while (!over() && !done()) {
      if (!w.interaction) face(x, z, y);
      c.interact = true;
      tick();
    }
    c.interact = false;
  };

  if (plan.lever) {
    const n = NOTCHES.find((k) => k.power === plan.lever)!;
    goTo(n.x + 1, n.z, 0.25);
    use(n.x, n.z, n.y, () => w.power === plan.lever);
    goTo(0, -28.5, 0.4);
  }
  while (plan.wait && !over() && !plan.wait(w)) tick();
  closed = plan.out === 'strip' ? 'passage' : 'strip';
  for (const [k, cab] of CABINETS.entries()) {
    if (p.hasMedicine) break;
    goTo(cab.x + Math.sin(cab.heading) * 0.85, cab.z + Math.cos(cab.heading) * 0.85, 0.3);
    use(cab.x, cab.z, cab.y, () => w.opened[k]!);
  }
  closed = plan.back === 'strip' ? 'passage' : 'strip';
  goTo(GATE.x, GATE.z + 1, 0.6);
  use(GATE.x, GATE.z, GATE.y, () => false);
  return { won: w.outcome?.won ?? false, reason: w.outcome ? w.outcome.reason : 'timeout', seconds, grabs, inspections, noticed };
}

const cost = new Float32Array(NX * NZ);
const dist = new Float32Array(NX * NZ);
const walls = new Uint8Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const x = i * CELL - 5;
  const z = j * CELL - 32;
  const r = HORROR.player.radius + 0.03;
  const hit = Math.abs(x) > 4.7 || Math.abs(z) > 31.7
    || OBSTACLES.some((o) => Math.hypot(Math.max(0, Math.abs(x - o.x) - o.hx), Math.max(0, Math.abs(z - o.z) - o.hz)) < r);
  walls[j * NX + i] = hit ? 1 : 0;
}

/** Cheapest way that keeps a distance from everybody. */
export function route(w: HorrorWorld, tx: number, tz: number, closed: Route | null): { x: number; z: number }[] {
  cost.fill(1);
  for (let k = 0; k < walls.length; k++) if (walls[k]) cost[k] = 1e6;
  if (closed) for (let j = 0; j < NZ; j++) {
    const z = j * CELL - 32;
    if (Math.abs(z) >= 11.5) continue;
    for (let i = 0; i < NX; i++) {
      const x = i * CELL - 5;
      if (closed === 'strip' ? x > HOARDING.x1 : x < HOARDING.x0) cost[j * NX + i] = 1e6;
    }
  }
  for (const p of w.horde.all) {
    if (!p.active || p.mood === 'down') continue;
    const reach = p.mood === 'routine' ? 1 : 1.8;
    for (let j = Math.ceil((p.z - reach + 32) / CELL); j <= (p.z + reach + 32) / CELL; j++) for (let i = Math.ceil((p.x - reach + 5) / CELL); i <= (p.x + reach + 5) / CELL; i++) {
      if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
      const d = Math.hypot(i * CELL - 5 - p.x, j * CELL - 32 - p.z);
      if (d < 0.6) cost[j * NX + i]! += 60;
      else if (d < reach) cost[j * NX + i]! += (reach - d) * 6;
    }
  }
  const at = (x: number, z: number): number => Math.max(0, Math.min(NZ - 1, Math.round((z + 32) / CELL))) * NX + Math.max(0, Math.min(NX - 1, Math.round((x + 5) / CELL)));
  dist.fill(Infinity);
  const goal = at(tx, tz);
  const start = at(w.player.x, w.player.z);
  dist[goal] = 0;
  // Bucket queue: costs are small enough for coarse buckets.
  const buckets: number[][] = [[goal]];
  for (let b = 0; b < buckets.length && b < 60000; b++) {
    const list = buckets[b];
    if (!list) continue;
    for (const k of list) {
      if (Math.floor(dist[k]! * 2) !== b) continue;
      const i = k % NX;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || i + di >= NX) continue;
        const n = k + dj * NX + di;
        if (n < 0 || n >= dist.length || cost[n]! >= 1e6) continue;
        const d = dist[k]! + cost[n]! * (di && dj ? 1.42 : 1);
        if (d >= dist[n]! - 1e-4) continue;
        dist[n] = d;
        (buckets[Math.floor(d * 2)] ??= []).push(n);
      }
    }
    if (dist[start]! < b / 2) break;
  }
  const out: { x: number; z: number }[] = [];
  let k = start;
  for (let n = 0; n < 400 && k !== goal; n++) {
    let best = k;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const m = k + dj * NX + di;
      if ((k % NX) + di >= 0 && (k % NX) + di < NX && m >= 0 && m < dist.length && dist[m]! < dist[best]!) best = m;
    }
    if (best === k) break;
    k = best;
    out.push({ x: (k % NX) * CELL - 5, z: Math.floor(k / NX) * CELL - 32 });
  }
  return out;
}
