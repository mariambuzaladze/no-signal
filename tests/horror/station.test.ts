import { describe, expect, test } from 'vitest';
import { Rng } from '../../src/core/math';
import { resolveStatic } from '../../src/collision/Collision';
import { ARRIVAL_PLACES, CABINETS, GATE, gatheringPlaces, HOARDING, NOTCHES, OBSTACLES, populate, START } from '../../src/horror/sim/station';
import { HorrorControls } from '../../src/horror/sim/HorrorControls';
import { Survivor } from '../../src/horror/sim/Survivor';
import { HORROR } from '../../src/horror/tuning';
import { Train } from '../../src/train/Train';

const STEP = 0.1;
/** Can a walking body get from a to b without touching a wall or a person? `block` closes areas. */
function walkable(people: { x: number; z: number }[], a: { x: number; z: number }, b: { x: number; z: number }, block: (x: number, z: number) => boolean): boolean {
  const NX = 101;
  const key = (i: number, j: number): number => j * NX + i;
  const free = (x: number, z: number): boolean => {
    const r = HORROR.player.radius;
    if (Math.abs(x) > 5 - r || Math.abs(z) > 32 - r || block(x, z)) return false;
    if (OBSTACLES.some((o) => Math.hypot(Math.max(0, Math.abs(x - o.x) - o.hx), Math.max(0, Math.abs(z - o.z) - o.hz)) < r)) return false;
    return !people.some((p) => Math.hypot(p.x - x, p.z - z) < r + HORROR.infected.radius + 0.03);
  };
  const from: [number, number] = [Math.round((a.x + 5) / STEP), Math.round((a.z + 32) / STEP)];
  const seen = new Set([key(...from)]);
  const queue = [from];
  while (queue.length) {
    const [i, j] = queue.pop()!;
    const x = i * STEP - 5;
    const z = j * STEP - 32;
    if (Math.hypot(x - b.x, z - b.z) < HORROR.interact.range - 0.5) return true;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const k = key(i + di, j + dj);
      if (seen.has(k) || !free((i + di) * STEP - 5, (j + dj) * STEP - 32)) continue;
      seen.add(k);
      queue.push([i + di, j + dj]);
    }
  }
  return false;
}
const strip = (x: number, z: number): boolean => Math.abs(z) < 12 && x > HOARDING.x1;
const passage = (x: number, z: number): boolean => Math.abs(z) < 12 && x < HOARDING.x0;

describe('the station', () => {
  test('forty infected, two of them deaf in the passage, none near the start', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const all = populate(new Rng(seed));
      expect(all).toHaveLength(40);
      const deaf = all.filter((r) => r.deaf);
      expect(deaf).toHaveLength(2);
      expect(deaf.every((r) => passage(r.place.x, r.place.z))).toBe(true);
      expect(all.every((r) => Math.hypot(r.place.x - START.x, r.place.z - START.z) > 4)).toBe(true);
      // They wait for a train: nearly all face the live track.
      expect(all.filter((r) => Math.sin(r.place.heading) > 0.75).length).toBe(38);
    }
  });

  test('both routes can be walked without touching anyone, in every selection', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const people = populate(new Rng(seed)).map((r) => r.place);
      for (const cabinet of CABINETS) {
        expect(walkable(people, START, cabinet, passage)).toBe(true);
        expect(walkable(people, START, cabinet, strip)).toBe(true);
      }
      expect(walkable(people, START, cabinetsClosed(), (x, z) => passage(x, z) || strip(x, z))).toBe(false);
      for (const n of NOTCHES) expect(walkable(people, START, n, () => false)).toBe(true);
    }
  });

  test('the gate stays reachable with the arrivals standing before it', () => {
    expect(walkable([...ARRIVAL_PLACES], { x: 0, z: -22 }, GATE, () => false)).toBe(true);
  });

  test('there is a gathering place for everyone who hears the announcement', () => {
    expect(gatheringPlaces(HORROR.train.doors).length).toBeGreaterThanOrEqual(38);
  });
});
const cabinetsClosed = (): { x: number; z: number } => CABINETS[1]!;

describe('the player', () => {
  const run = (seconds: number, set: (c: HorrorControls) => void): Survivor => {
    const p = new Survivor();
    const c = new HorrorControls();
    const train = new Train();
    p.x = p.prevX = 0;
    p.z = p.prevZ = -31;
    c.moveY = 1;
    set(c);
    for (let t = 0; t < seconds; t += 1 / 60) {
      p.move(1 / 60, c, true);
      resolveStatic(p, train, []);
      p.settle(1 / 60);
    }
    return p;
  };
  test('walks at 1.5 m/s and runs at 4.5 m/s for about five seconds', () => {
    expect(run(4, () => {}).speed).toBeCloseTo(1.5, 1);
    const early = run(4.5, (c) => (c.run = true));
    expect(early.speed).toBeCloseTo(4.5, 1);
    expect(early.running).toBe(true);
    const late = run(6, (c) => (c.run = true));
    expect(late.running).toBe(false);
    expect(late.speed).toBeCloseTo(1.5, 1);
  });
  test('breath must recover before running again', () => {
    const p = run(5.5, (c) => (c.run = true));
    const c = new HorrorControls();
    c.moveY = 1;
    c.run = true;
    p.move(1 / 60, c, true);
    expect(p.running).toBe(false);
    c.run = false;
    for (let t = 0; t < 4.5; t += 1 / 60) p.move(1 / 60, c, true);
    c.run = true;
    p.move(1 / 60, c, true);
    expect(p.running).toBe(true);
  });
});
