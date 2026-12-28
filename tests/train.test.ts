import { expect, test } from 'vitest';
import { CONFIG } from '../src/config';
import { DOORS_SEALED_AT, RUN_LENGTH, Train } from '../src/train/Train';

const dt = CONFIG.sim.step;

test('a run lasts about 40 seconds and visits every phase in order', () => {
  expect(RUN_LENGTH).toBeGreaterThanOrEqual(37);
  expect(RUN_LENGTH).toBeLessThanOrEqual(43);
  const t = new Train();
  const seen: string[] = [t.phase];
  while (t.time < RUN_LENGTH) if (t.step(dt)) seen.push(t.phase);
  expect(seen).toEqual(Object.keys(CONFIG.train.phases));
});

test('the train moves smoothly and is stationary whenever doors are open', () => {
  const t = new Train();
  let last = t.offset;
  while (t.time < RUN_LENGTH + 20) {
    t.step(dt);
    expect(Math.abs(t.offset - last)).toBeLessThanOrEqual(CONFIG.train.cruiseSpeed * dt * 1.5 + 0.3);
    if (t.openness > 0 || t.passable) expect(t.offset).toBeCloseTo(0, 6);
    last = t.offset;
  }
});

test('the countdown reaches zero exactly when the doorway seals', () => {
  const t = new Train();
  while (!t.sealed) {
    expect(t.secondsUntilSealed).toBeGreaterThan(0);
    t.step(dt);
  }
  expect(t.secondsUntilSealed).toBe(0);
  expect(t.time).toBeCloseTo(DOORS_SEALED_AT, 1);
  expect(t.passable).toBe(false);
});
