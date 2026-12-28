import { describe, expect, test } from 'vitest';
import { CONFIG } from '../src/config';
import { Rng } from '../src/core/math';
import { Controls } from '../src/input/Controls';
import { DOORS_SEALED_AT } from '../src/train/Train';
import { DOOR_Z, EDGE_X, FAR_X, INNER_X, THRESHOLD_X } from '../src/world/layout';
import { World } from '../src/world/World';
import { runBot } from './bots';

const dt = CONFIG.sim.step;
const P = CONFIG.player;

function advance(w: World, seconds: number, c = new Controls()): void {
  for (let t = 0; t < seconds; t += dt) w.step(dt, c);
}
function place(w: World, x: number, z: number): void {
  w.player.x = w.player.prevX = x;
  w.player.z = w.player.prevZ = z;
}
/** Remove the crowd to test geometry alone. */
function empty(w: World): void {
  for (const p of w.crowd.passengers) p.active = false;
  w.step(dt, new Controls());
}

describe('win and loss', () => {
  test('standing still loses exactly when the doors seal, once', () => {
    const w = new World(1);
    let outcomes = 0;
    let at = 0;
    for (let t = 0; t < 45; t += dt) {
      w.step(dt, new Controls());
      w.events.drain((e) => {
        if (e.type === 'outcome') {
          outcomes++;
          at = w.train.time;
        }
      });
    }
    expect(w.journey.outcome).toBe('missed');
    expect(outcomes).toBe(1);
    expect(at).toBeCloseTo(DOORS_SEALED_AT, 1);
  });

  test('walking in through an open door wins', () => {
    const { world } = runBot(3, { door: 1, shove: true, sprint: true, wait: 13 });
    expect(world.journey.outcome).toBe('boarded');
    expect(world.player.x).toBeGreaterThan(INNER_X);
  });

  test('there is no limbo when the doors shut around the player', () => {
    for (const depth of [-0.1, 0.1, 0.19, 0.21, 0.4, 0.6]) {
      const w = new World(1);
      empty(w);
      advance(w, DOORS_SEALED_AT - 0.05);
      place(w, EDGE_X + depth, DOOR_Z[2]!);
      advance(w, 0.3);
      expect(w.journey.outcome).toBe(depth > CONFIG.train.threshold ? 'boarded' : 'missed');
      const { x } = w.player;
      expect(x <= EDGE_X || x >= INNER_X).toBe(true);
    }
  });

  test('the train side and closed doors cannot be walked or shoved through', () => {
    for (const [z, when] of [[DOOR_Z[1]!, 8], [DOOR_Z[1]! + 2.5, 16], [DOOR_Z[8]! + 3, 20]] as const) {
      const w = new World(1);
      empty(w);
      advance(w, when);
      place(w, EDGE_X - 0.6, z);
      w.player.yaw = -Math.PI / 2;
      const c = new Controls();
      c.moveY = 1;
      for (let i = 0; i < 90; i++) {
        c.pressShove();
        w.step(dt, c);
      }
      expect(w.player.x).toBeLessThan(EDGE_X);
      expect(w.journey.outcome).toBeNull();
    }
  });
});

describe('collision', () => {
  test('nobody ends up inside walls, tracks or the void', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 4; seed++) {
      const w = new World(seed);
      const rng = new Rng(seed * 99);
      const c = new Controls();
      c.moveY = 1;
      c.sprint = true;
      for (let t = 0; t < 42; t += dt) {
        if (rng.next() < 0.03) w.player.yaw = rng.range(-Math.PI, Math.PI);
        if (rng.next() < 0.02) c.pressShove();
        w.step(dt, c);
        const check = (b: { x: number; z: number }): void => {
          const inWall = b.x > EDGE_X && b.x < INNER_X;
          const ok =
            Number.isFinite(b.x + b.z) &&
            b.x > -CONFIG.layout.platformHalfWidth && b.x < FAR_X &&
            (!inWall || DOOR_Z.some((d) => Math.abs(d - b.z) <= CONFIG.train.doorWidth / 2));
          if (!ok) bad.push(`seed ${seed} t ${t.toFixed(2)} at ${b.x.toFixed(2)},${b.z.toFixed(2)}`);
        };
        check(w.player);
        for (const p of w.crowd.passengers) if (p.active) check(p);
      }
    }
    expect(bad).toEqual([]);
  });

  test('a passenger in the way slows the player down', () => {
    const w = new World(1);
    const [p] = w.crowd.passengers;
    for (const q of w.crowd.passengers) q.active = q === p;
    place(w, 0, 0);
    Object.assign(p!, { x: 0, z: 0.8, vx: 0, vz: 0 });
    const c = new Controls();
    c.moveY = 1;
    for (let i = 0; i < 40; i++) w.step(dt, c);
    expect(w.player.z).toBeLessThan((40 * dt * P.walkSpeed) * 0.85);
  });
});

describe('shove', () => {
  function facingCrowd(): World {
    const w = new World(5);
    advance(w, 11);
    place(w, 2.9, DOOR_Z[0]!);
    w.player.yaw = -Math.PI / 2;
    return w;
  }

  test('pushes people aside and leaves a gap ahead', () => {
    const w = facingCrowd();
    const inFront = (): number => w.crowd.passengers.filter((p) => {
      const dx = p.x - w.player.x;
      return dx > 0 && dx < 1.3 && Math.abs(p.z - w.player.z) < 0.5;
    }).length;
    const before = w.crowd.passengers.map((p) => [p.x, p.z] as const);
    const c = new Controls();
    c.pressShove();
    w.step(dt, c);
    const hit = w.crowd.passengers.filter((p) => p.stagger > 0);
    expect(hit.length).toBeGreaterThan(1);
    advance(w, 0.4);
    const moved = hit.map((p) => Math.hypot(p.x - before[p.id]![0], p.z - before[p.id]![1]));
    expect(Math.max(...moved)).toBeGreaterThan(0.45);
    expect(inFront()).toBeLessThanOrEqual(1);
  });

  test('costs stamina, has a cooldown and is refused when exhausted', () => {
    const w = facingCrowd();
    const c = new Controls();
    c.pressShove();
    w.step(dt, c);
    expect(w.player.stamina).toBeCloseTo(P.stamina.max - P.shove.cost, 5);
    c.pressShove();
    w.step(dt, c);
    expect(w.player.stamina).toBeCloseTo(P.stamina.max - P.shove.cost, 5);
    advance(w, P.shove.cooldown);
    w.player.stamina = 5;
    w.events.drain(() => {});
    c.pressShove();
    w.step(dt, c);
    const seen: string[] = [];
    w.events.drain((e) => seen.push(e.type));
    expect(seen).toContain('shoveDenied');
    expect(w.player.lunge).toBe(0);
  });
});

describe('Varketili is the terminus', () => {
  test('the train is empty until the doors open, and nobody ever gets off', () => {
    for (let seed = 1; seed <= 3; seed++) {
      const w = new World(seed);
      const aboard = new Set<number>();
      let gotOff = 0;
      let early = 0;
      while (!w.train.sealed) {
        w.step(dt, new Controls());
        for (const p of w.crowd.passengers) {
          if (p.x >= THRESHOLD_X && !w.train.passable && !w.train.sealed) early++;
          // Properly inside, not just jostled on the sill.
          if (p.x > INNER_X + 0.4) aboard.add(p.id);
          else if (p.x < EDGE_X - 0.3 && aboard.has(p.id)) gotOff++;
        }
      }
      expect({ early, gotOff }).toEqual({ early: 0, gotOff: 0 });
      expect(aboard.size).toBeGreaterThan(40);
    }
  });

  test('people start boarding as soon as the doors open', () => {
    const w = new World(2);
    while (!w.train.passable) w.step(dt, new Controls());
    advance(w, 2.5);
    expect(w.crowd.passengers.filter((p) => p.x >= THRESHOLD_X).length).toBeGreaterThan(5);
  });

  test('latecomers ride down the escalator and reach the platform', () => {
    const w = new World(4);
    const late = w.crowd.passengers.filter((p) => p.z < -CONFIG.layout.platformHalfLength);
    expect(late).toHaveLength(CONFIG.crowd.latecomers);
    advance(w, 28);
    expect(late.every((p) => p.z > -CONFIG.layout.platformHalfLength)).toBe(true);
  });
});

test('pushing without shoving never leaves the player stuck', () => {
  for (const wait of [13, 21]) {
    for (let seed = 1; seed <= 6; seed++) {
      expect(runBot(seed, { door: seed % 3, wait }).longestStall).toBeLessThan(2.5);
    }
  }
});

test('sprinting is faster than walking and drains stamina', () => {
  const run = (sprint: boolean): World => {
    const w = new World(1);
    empty(w);
    const c = new Controls();
    c.moveY = 1;
    c.sprint = sprint;
    advance(w, 2, c);
    return w;
  };
  const a = run(false);
  const b = run(true);
  expect(b.player.z - a.player.z).toBeGreaterThan(3);
  expect(b.player.stamina).toBeLessThan(65);
  expect(a.player.stamina).toBe(P.stamina.max);
});

test('asking politely makes the person ahead give way without costing stamina', () => {
  const w = new World(5);
  advance(w, 11);
  place(w, 2.9, DOOR_Z[0]!);
  w.player.yaw = -Math.PI / 2;
  w.step(dt, new Controls());
  const target = w.crowd.blocker(w.player);
  expect(target).not.toBeNull();
  const c = new Controls();
  c.pressInteract();
  w.step(dt, c);
  expect(target!.yielding).toBeGreaterThan(0);
  expect(w.player.stamina).toBe(P.stamina.max);
});

test('restarting gives a clean, reproducible run without growing anything', () => {
  const w = new World(7);
  const count = w.crowd.passengers.length;
  const snapshot = JSON.stringify(w.crowd.passengers.map((p) => [p.x, p.z]));
  for (let i = 0; i < 5; i++) {
    advance(w, 3);
    w.reset(7);
    expect(w.crowd.passengers).toHaveLength(count);
    expect(w.train.time).toBe(0);
    expect(w.journey.outcome).toBeNull();
    expect(w.player.stamina).toBe(P.stamina.max);
  }
  expect(JSON.stringify(w.crowd.passengers.map((p) => [p.x, p.z]))).toBe(snapshot);
  expect(count).toBeGreaterThanOrEqual(55);
  expect(count).toBeLessThanOrEqual(75);
});
