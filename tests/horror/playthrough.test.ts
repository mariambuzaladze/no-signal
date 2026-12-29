import { describe, expect, test } from 'vitest';
import { HORROR } from '../../src/horror/tuning';
import { play, type Plan } from './bot';

const APPROACHES: Record<string, Plan> = {
  'the strip, quietly': { out: 'strip', back: 'strip' },
  'the dark passage': { out: 'passage', back: 'passage' },
  'the train first, then a thinner strip': { lever: 'train', wait: (w) => w.railway.used && !w.railway.running, out: 'strip', back: 'passage' },
  'the lights on': { lever: 'lights', out: 'strip', back: 'strip' },
  'behind an announcement, while the halls are empty': {
    wait: (w) => w.time > HORROR.announcements.first + HORROR.announcements.edgeAt - 4, out: 'passage', back: 'passage',
  },
};
const SEEDS = [1, 2, 3, 4, 5, 6];

describe('whole runs through the real controls', () => {
  test.each(Object.entries(APPROACHES))('can be finished: %s', (_, plan) => {
    const runs = SEEDS.map((s) => play(s, plan));
    expect(runs.filter((r) => r.won).length).toBeGreaterThanOrEqual(5);
  });

  test('running through the crowd ends badly, for a stated reason', () => {
    const runs = SEEDS.map((s) => play(s, { out: 'strip', back: 'strip', run: true }));
    expect(runs.filter((r) => r.won).length).toBeLessThanOrEqual(1);
    expect(runs.every((r) => r.won || r.reason !== null)).toBe(true);
  });

  test('waving the torch about gets you noticed on either way', () => {
    for (const way of ['strip', 'passage'] as const) {
      const noticed = (torch: boolean): number =>
        SEEDS.reduce((n, s) => n + play(s, { out: way, back: way, torch, nervous: true }).noticed, 0);
      expect(noticed(true)).toBeGreaterThanOrEqual(SEEDS.length);
      expect(noticed(false)).toBeLessThanOrEqual(2);
    }
  });
});
