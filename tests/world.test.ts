import { describe, expect, test } from 'vitest';
import { CONFIG } from '../src/config';
import { Rng } from '../src/core/math';
import { ARRANGEMENTS } from '../src/crowd/arrangements';
import { Controls } from '../src/input/Controls';
import { Navigator } from '../src/inspector/Navigator';
import { DOOR_Z, EDGE_X, FAR_X, INNER_X, THRESHOLD_X } from '../src/world/layout';
import { World } from '../src/world/World';
import { advance, clear, dt, put } from './helpers';

const P = CONFIG.player;
const each = ARRANGEMENTS.map((a, i) => [a.id, i] as const);

describe('collision', () => {
  test('nobody ends up inside walls, tracks, obstacles or the void', () => {
    const bad: string[] = [];
    for (const [, a] of each) for (let seed = 1; seed <= 2; seed++) {
      const w = new World(seed, a);
      w.player.escapesLeft = 0;
      const rng = new Rng(seed * 99);
      const c = new Controls();
      c.moveY = 1;
      c.sprint = true;
      for (let t = 0; t < 36; t += dt) {
        if (rng.next() < 0.03) w.player.yaw = rng.range(-Math.PI, Math.PI);
        if (rng.next() < 0.05) c.pressAction();
        w.step(dt, c);
        const check = (b: { x: number; z: number }, lifted = false): void => {
          const inWall = b.x > EDGE_X && b.x < INNER_X;
          const ok =
            Number.isFinite(b.x + b.z) &&
            b.x > -CONFIG.layout.platformHalfWidth && b.x < FAR_X &&
            (!inWall || DOOR_Z.some((d) => Math.abs(d - b.z) <= CONFIG.train.doorWidth / 2)) &&
            (lifted || !w.obstacles.some((o) => Math.abs(b.x - o.x) < o.hx && Math.abs(b.z - o.z) < o.hz));
          if (!ok) bad.push(`arr ${a} seed ${seed} t ${t.toFixed(2)} at ${b.x.toFixed(2)},${b.z.toFixed(2)}`);
        };
        check(w.player, w.player.lift > 0);
        check(w.inspector);
        for (const p of w.crowd.passengers) if (p.active) check(p);
      }
    }
    expect(bad).toEqual([]);
  });

  test('a passenger in the way slows the player down', () => {
    const w = clear(new World(1));
    const p = w.crowd.passengers[0]!;
    p.active = true;
    put(w.player, 0, 0);
    Object.assign(p, { x: 0, z: 0.8, homeX: 0, homeZ: 0.8, vx: 0, vz: 0, standStill: true });
    const c = new Controls();
    c.moveY = 1;
    for (let i = 0; i < 40; i++) w.step(dt, c);
    expect(w.player.z).toBeLessThan(40 * dt * P.walkSpeed * 0.85);
  });
});

describe('arrangements', () => {
  test('there are three, and they really differ', () => {
    expect(ARRANGEMENTS).toHaveLength(3);
    const count = each.map(([, a]) => new World(1, a).crowd.passengers.length);
    expect(count[1]).toBeGreaterThan(count[0]! * 1.6);
    expect(ARRANGEMENTS[2]!.obstacles.length).toBeGreaterThan(ARRANGEMENTS[0]!.obstacles.length);
    for (const a of ARRANGEMENTS) expect(a.obstacles.some((o) => o.vaultable)).toBe(true);
  });

  test.each(each)('%s: nobody starts on top of a character or an obstacle', (_, a) => {
    for (let seed = 1; seed <= 10; seed++) {
      const w = new World(seed, a);
      for (const p of w.crowd.passengers) {
        for (const r of [w.player, w.inspector]) expect(Math.hypot(p.x - r.x, p.z - r.z)).toBeGreaterThan(1);
        for (const o of w.obstacles) expect(Math.abs(p.x - o.x) < o.hx && Math.abs(p.z - o.z) < o.hz).toBe(false);
      }
    }
  });

  test.each(each)('%s: every door can be reached from the start without vaulting', (_, a) => {
    const w = new World(1, a);
    while (w.train.openness < 1) w.train.step(dt);
    const nav = new Navigator();
    nav.setObstacles(w.obstacles);
    nav.aimAt(w.player.x, w.player.z, w.train, []);
    for (const z of DOOR_Z) expect(nav.distance(INNER_X + 0.8, z)).toBeLessThan(90);
  });

  test('the same seed gives the same crowd; the layout does not depend on the seed', () => {
    const at = (seed: number): number[][] => new World(seed, 1).crowd.passengers.map((p) => [p.x, p.z]);
    expect(at(3)).toEqual(at(3));
    const a = at(3);
    const b = at(4);
    expect(a.length).toBe(b.length);
    a.forEach(([x, z], i) => expect(Math.hypot(x! - b[i]![0]!, z! - b[i]![1]!)).toBeLessThan(1));
  });
});

describe('Varketili is the terminus', () => {
  test('the train is empty until the doors open, then people board and stay aboard', () => {
    for (const [, a] of each) {
      const w = new World(2, a);
      w.inspector.active = false;
      const aboard = new Set<number>();
      let gotOff = 0;
      let early = 0;
      while (!w.train.sealed) {
        w.step(dt, new Controls());
        for (const p of w.crowd.passengers) {
          if (p.x >= THRESHOLD_X && !w.train.passable && !w.train.sealed) early++;
          if (p.x > INNER_X + 0.4) aboard.add(p.id);
          else if (p.x < EDGE_X - 0.3 && aboard.has(p.id)) gotOff++;
        }
      }
      expect({ early, gotOff }).toEqual({ early: 0, gotOff: 0 });
      expect(aboard.size).toBeGreaterThan(12);
    }
  });
});

test('sprinting works in every direction, is faster, and drains stamina', () => {
  const run = (sprint: boolean, x: number, y: number): World => {
    const w = clear(new World(1));
    put(w.player, 0, 0);
    const c = new Controls();
    c.moveX = x;
    c.moveY = y;
    c.sprint = sprint;
    advance(w, 1, c);
    return w;
  };
  for (const [x, y] of [[0, 1], [0, -1], [1, 0]] as const) {
    const a = run(false, x, y);
    const b = run(true, x, y);
    expect(Math.hypot(b.player.x, b.player.z)).toBeGreaterThan(Math.hypot(a.player.x, a.player.z) + 1.3);
    expect(b.player.stamina).toBeLessThan(85);
    expect(a.player.stamina).toBe(P.stamina.max);
  }
});

test('the body turns to where the player moves; the camera direction stays put', () => {
  const w = clear(new World(1));
  put(w.player, 0, 0);
  const yaw = w.player.yaw;
  const c = new Controls();
  c.moveX = 1;
  advance(w, 0.6, c);
  expect(w.player.yaw).toBe(yaw);
  expect(Math.sin(w.player.heading) * w.player.vx + Math.cos(w.player.heading) * w.player.vz).toBeGreaterThan(P.walkSpeed * 0.95);
});

test.each(each)('%s: restarting at any moment gives a clean, reproducible run', (_, a) => {
  const snap = (w: World): string => JSON.stringify([
    w.crowd.passengers.map((p) => [p.x, p.z, p.active, p.stagger]),
    [w.player.x, w.player.z, w.player.stamina, w.player.escapesLeft, w.player.lift, w.player.held],
    [w.inspector.x, w.inspector.z, w.inspector.state], w.train.time, w.journey.outcome, w.action,
  ]);
  const w = new World(7, a);
  const fresh = snap(w);
  const c = new Controls();
  c.moveY = 1;
  const after = (n: number): string => {
    advance(w, n, c);
    return snap(w);
  };
  const reference = after(4);
  // Mid-chase, mid-grab or caught, and after the doors shut.
  for (const t of [1, 5, 9, 36]) {
    w.reset(7, a);
    expect(snap(w)).toBe(fresh);
    advance(w, t, c);
  }
  w.reset(7, a);
  expect(after(4)).toBe(reference);
});

test('nothing moves in the chase until the clock runs', () => {
  const w = new World(1);
  const { x, z } = w.inspector;
  for (let i = 0; i < 120; i++) w.step(dt, new Controls(), false);
  expect([w.inspector.x, w.inspector.z]).toEqual([x, z]);
  expect(w.train.time).toBe(0);
});
