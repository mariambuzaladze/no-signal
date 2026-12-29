import { describe, expect, test } from 'vitest';
import { CONFIG } from '../src/config';
import { ARRANGEMENTS } from '../src/crowd/arrangements';
import { Controls } from '../src/input/Controls';
import { DOOR_Z, EDGE_X, FAR_X, INNER_X, THRESHOLD_X } from '../src/world/layout';
import { World } from '../src/world/World';
import { clear, dt, put, skipTo, yawTo } from './helpers';

const each = ARRANGEMENTS.map((a, i) => [a.id, i] as const);

test('crowds and obstacles cost the inspector time from one end of the platform to the other', () => {
  const crossing = (a: number, seed: number): number => {
    const w = new World(seed, a);
    put(w.player, 0, 30.5);
    let t = 0;
    for (; t < 60 && w.inspector.state !== 'grabbing'; t += dt) w.step(dt, new Controls());
    return t;
  };
  const mean = (a: number): number => [1, 2, 3, 4, 5].reduce((s, seed) => s + crossing(a, seed), 0) / 5;
  const [open, packed, uneven] = [mean(0), mean(1), mean(2)];
  expect(open).toBeLessThan(20);
  expect(packed).toBeGreaterThan(open * 1.1);
  expect(uneven).toBeGreaterThan(open * 1.07);
  expect(Math.max(packed, uneven)).toBeLessThan(open * 1.5);
});

/** In through one door with him `gap` metres behind, along the car, out through the next one. */
function bait(gap: number, enterAt: number): string {
  const w = clear(new World(1), true);
  skipTo(w, enterAt);
  w.player.escapesLeft = 0;
  const [a, b] = [DOOR_Z[3]!, DOOR_Z[4]!];
  put(w.player, EDGE_X - 0.4, a);
  put(w.inspector, EDGE_X - 0.4 - gap * 0.7, a - gap * 0.7);
  w.obstaclesChanged();
  const c = new Controls();
  c.sprint = true;
  const route = [[INNER_X + 0.9, a], [INNER_X + 0.9, b], [INNER_X + 0.35, b], [EDGE_X - 2, b]] as const;
  let leg = 0;
  while (!w.journey.outcome) {
    const [x, z] = route[leg]!;
    const d = Math.hypot(x - w.player.x, z - w.player.z);
    if (leg < 2 ? d < 0.3 : leg === 2 && w.train.secondsUntilSealed < 0.6) leg++;
    c.moveY = d < 0.12 ? 0 : 1;
    w.player.yaw = yawTo(x - w.player.x, z - w.player.z);
    w.step(dt, c);
  }
  return w.journey.outcome.reason;
}

test('the bait works in a live chase, and only with the right timing', () => {
  for (const gap of [2, 3, 4]) for (const enterAt of [2.5, 3]) expect(bait(gap, enterAt)).toBe('baitedAboard');
  // Too early and he catches up inside; too late and there is no time to get off again.
  expect(bait(3, 4.5)).toBe('caught');
  expect(bait(3, 1.6)).toBe('bothOnTrain');
});

describe('exploits', () => {
  test('there is no spot, on the platform or aboard, where he cannot reach the player', () => {
    const safe: string[] = [];
    for (const [, a] of each) for (const seed of [1, 2]) {
      const spots: [number, number][] = [];
      for (const x of [-4.73, -2, 1, 4.73]) for (const z of [-31.7, -15, 0.3, 13, 31.7]) spots.push([x, z]);
      for (const x of [INNER_X + 0.27, (INNER_X + FAR_X) / 2, FAR_X - 0.27]) for (const z of [-28.5, -22, -9.7, 0, 9.3, 28.5]) spots.push([x, z]);
      for (const z of DOOR_Z.slice(3, 6)) for (const x of [EDGE_X - 0.1, THRESHOLD_X, INNER_X]) spots.push([x, z + 0.4]);
      for (const [x, z] of spots) {
        const w = new World(seed, a);
        // The doors have just opened and stay open.
        while (w.train.openness < 1) w.train.step(dt);
        w.player.escapesLeft = 0;
        put(w.player, x, z);
        put(w.inspector, -1, z > 0 ? z - 9 : z + 9);
        w.obstaclesChanged();
        const c = new Controls();
        for (let t = 0; t < 13 && !w.journey.outcome; t += dt) w.step(dt, c);
        if (w.journey.outcome?.reason !== 'caught') safe.push(`${a}: ${x.toFixed(2)},${z}`);
      }
    }
    expect(safe).toEqual([]);
  });

  test('stepping in and out of one doorway does not shake him off', () => {
    let won = 0;
    for (const [, a] of each) for (let seed = 1; seed <= 5; seed++) {
      const w = new World(seed, a);
      while (w.train.openness < 1) w.train.step(dt);
      const door = DOOR_Z[4]!;
      put(w.player, EDGE_X - 0.6, door);
      put(w.inspector, 0, door - 4);
      w.obstaclesChanged();
      const c = new Controls();
      c.moveY = 1;
      c.sprint = true;
      let inward = true;
      while (!w.journey.outcome) {
        if (w.player.x > INNER_X + 0.8) inward = false;
        if (w.player.x < EDGE_X - 0.8) inward = true;
        w.player.yaw = yawTo(inward ? 1 : -1, (door - w.player.z) * 0.8);
        if (w.action) c.pressAction();
        w.step(dt, c);
      }
      if (w.journey.outcome.won) won++;
    }
    expect(won).toBe(0);
  });

  test('a grab in the last second is still settled by the doors', () => {
    const w = clear(new World(1), true);
    skipTo(w, CONFIG.inspector.grabTime * 0.5);
    put(w.player, INNER_X + 0.35, DOOR_Z[4]!);
    put(w.inspector, EDGE_X - 0.05, DOOR_Z[4]!);
    // He is reaching in from the platform and cannot finish the grab before the doors part them.
    while (!w.journey.outcome) w.step(dt, new Controls());
    expect(w.journey.outcome.reason === 'boardedAlone' || w.journey.outcome.reason === 'bothOnTrain').toBe(true);
    expect(w.journey.outcome.won).toBe(w.inspector.x < THRESHOLD_X);
  });
});
