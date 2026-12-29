import { describe, expect, test } from 'vitest';
import { ARRANGEMENTS } from '../src/crowd/arrangements';
import { runBot, STRATEGIES, type Strategy } from './bots';

const wins = (s: Strategy, a: number, n: number): number =>
  Array.from({ length: n }, (_, k) => runBot(s, k + 1, a)).filter((r) => r.world.journey.outcome!.won).length;

/** Each arrangement is called from its own file, so they run in parallel. */
export function testStrategies(a: number): void {
  describe(`${ARRANGEMENTS[a]!.id}: scripted players`, () => {
    test('going to a door and staying aboard never works', () => {
      for (const s of ['idle', 'camper'] as const) expect(wins(s, a, 4)).toBe(0);
      // Now and then the crowd holds him up long enough for luck to do the job.
      expect(wins('far', a, 8)).toBeLessThanOrEqual(1);
      expect(wins('early', a, 6)).toBeLessThanOrEqual(1);
    });
    test('timing the doors works sometimes, but not always', () => {
      const n = 12;
      const won = wins('hop', a, n) + wins('bait', a, n);
      expect(won).toBeGreaterThanOrEqual(2);
      expect(won).toBeLessThan(n * 2 * 0.85);
    });
  });
}

/** One arrangement's part of `npm run balance`. BALANCE_RUNS sets the sample. */
export function reportStrategies(a: number): void {
  const RUNS = Number(process.env['BALANCE_RUNS'] ?? 40);
  const { id } = ARRANGEMENTS[a]!;
  test(id, () => {
    const rows = STRATEGIES.map((strategy) => {
      const runs = Array.from({ length: RUNS }, (_, seed) => runBot(strategy, seed + 1, a));
      const mean = (f: (r: (typeof runs)[number]) => number): string => (runs.reduce((s, r) => s + f(r), 0) / RUNS).toFixed(1);
      const why: Record<string, number> = {};
      for (const r of runs) why[r.world.journey.outcome!.reason] = (why[r.world.journey.outcome!.reason] ?? 0) + 1;
      const wins = runs.filter((r) => r.world.journey.outcome!.won).length;
      return [
        id.padEnd(7), strategy.padEnd(7), `win ${String(Math.round((wins / RUNS) * 100)).padStart(3)}%`,
        `time ${mean((r) => r.time).padStart(4)}s`, `gap ${mean((r) => r.meanGap).padStart(4)}m`,
        `grabs ${mean((r) => r.grabs)}`, `barges ${mean((r) => r.barges)}`, `vaults ${mean((r) => r.vaults)}`,
        `inspector ${mean((r) => r.inspectorPace)} m/s, worst stall ${Math.max(...runs.map((r) => r.inspectorStall)).toFixed(1)}s`,
        JSON.stringify(why),
      ].join('  ');
    });
    console.log(rows.join('\n'));
  }, 600000);
}
