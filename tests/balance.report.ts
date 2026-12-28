import { test } from 'vitest';
import { DOOR_COUNT } from '../src/world/layout';
import { runBot } from './bots';

/** One shard of the balance table; scripts/balance.sh runs them all in parallel. */
const wait = Number(process.env['BALANCE_WAIT'] ?? 0);
const shove = process.env['BALANCE_SHOVE'] === '1';
const RUNS = Number(process.env['BALANCE_RUNS'] ?? 5);

test('balance', () => {
  const row: string[] = [];
  for (let door = 0; door < DOOR_COUNT; door++) {
    let win = 0;
    let fight = 0;
    let stall = 0;
    for (let seed = 1; seed <= RUNS; seed++) {
      const r = runBot(seed, { door, shove, sprint: true, wait });
      if (r.world.journey.outcome === 'boarded') win++;
      fight += r.fight;
      stall = Math.max(stall, r.longestStall);
    }
    row.push(`${Math.round((win / RUNS) * 100)}% ${(fight / RUNS).toFixed(1)}s ${stall.toFixed(1)}`);
  }
  console.log(`start ${String(wait).padStart(2)}s ${shove ? 'shove' : 'walk '}: ${row.join(' | ')}`);
}, 120000);
