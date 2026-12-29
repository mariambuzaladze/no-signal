import { expect, test } from 'vitest';
import { Rng } from '../../src/core/math';
import { HorrorControls } from '../../src/horror/sim/HorrorControls';
import { HorrorWorld } from '../../src/horror/sim/HorrorWorld';
import { HORROR } from '../../src/horror/tuning';

test('random input never breaks the station, and every loss has a cause', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const rng = new Rng(seed);
    const w = new HorrorWorld(seed);
    const c = new HorrorControls();
    if (seed % 3 === 0) w.switchTo('train');
    for (let n = 0; n < 60 * 80; n++) {
      if (n % 40 === 0) {
        c.moveX = rng.range(-1, 1) * 0.7;
        c.moveY = rng.range(-0.3, 1) * 0.7;
        c.run = rng.next() < 0.2;
        c.interact = rng.next() < 0.3;
        c.aim = rng.next() < 0.2;
        for (const k of ['light', 'throw', 'fire', 'tear'] as const) if (rng.next() < 0.1) c.press(k);
      }
      w.player.look(rng.range(-0.04, 0.05), rng.range(-0.02, 0.02));
      w.step(HORROR.sim.step, c);
    }
    for (const b of [w.player, ...w.horde.all.filter((i) => i.active && i.mood !== 'down')]) {
      expect(Number.isFinite(b.x + b.z + b.vx + b.vz)).toBe(true);
      expect(Math.abs(b.z)).toBeLessThanOrEqual(32);
      expect(b.x).toBeGreaterThanOrEqual(-5);
    }
    if (w.outcome) expect(w.outcome.won || w.outcome.reason !== null).toBe(true);
    // A new run starts clean.
    w.reset(seed + 100);
    expect([w.outcome, w.grab, w.power, w.time, w.player.bullets, w.railway.running]).toEqual([null, null, 'speakers', 0, 3, false]);
  }
});
