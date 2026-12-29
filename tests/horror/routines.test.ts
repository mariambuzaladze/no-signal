import { describe, expect, test } from 'vitest';
import { EDGE_X } from '../../src/world/layout';
import { HorrorControls } from '../../src/horror/sim/HorrorControls';
import { HorrorWorld } from '../../src/horror/sim/HorrorWorld';
import { HORROR } from '../../src/horror/tuning';
import { dt, FACE_NEAR, stage, TRACK } from './helpers';

const N = HORROR.announcements;
function run(w: HorrorWorld, seconds: number, each?: () => void): void {
  const c = new HorrorControls();
  for (let t = 0; t < seconds; t += dt) {
    w.step(dt, c);
    each?.();
  }
}
const waiting = (w: HorrorWorld) => w.horde.all.filter((i) => i.active && !i.deaf);
const byDoors = (w: HorrorWorld): number => waiting(w).filter((i) => Math.abs(i.z) < 9.5 && i.x > 2).length;
const atHome = (w: HorrorWorld): number => waiting(w).filter((i) => Math.hypot(i.x - i.home.x, i.z - i.home.z) < 0.8).length;

describe('announcements', () => {
  test('they gather by the middle doors, press to the edge, and drift back', () => {
    for (const seed of [3, 11]) {
      const w = new HorrorWorld(seed);
      let heard = 0;
      const drain = (): void => w.events.drain((e) => { if (e.type === 'announcement') heard++; });
      run(w, N.first - 0.5, drain);
      expect(heard).toBe(0);
      expect(atHome(w)).toBe(38);
      run(w, 1 + N.edgeAt, drain);
      expect(heard).toBe(1);
      expect(byDoors(w)).toBeGreaterThanOrEqual(33);
      // The halls are nearly empty meanwhile.
      expect(waiting(w).filter((i) => Math.abs(i.z) > 12).length).toBeLessThanOrEqual(5);
      const meanX = (): number => waiting(w).reduce((s, i) => s + i.x, 0) / 38;
      const before = meanX();
      run(w, N.returnAt - N.edgeAt - 1, drain);
      expect(meanX()).toBeGreaterThan(before + 0.1);
      run(w, N.every - N.returnAt - 2, drain);
      expect(heard).toBe(1);
      expect(atHome(w)).toBeGreaterThanOrEqual(35);
      run(w, 3, drain);
      expect(heard).toBe(2);
      expect(w.horde.all.every((i) => i.attention === 0)).toBe(true);
    }
  });

  test('not robotic: they set off one after another', () => {
    const w = new HorrorWorld(5);
    run(w, N.first + 1);
    const started = waiting(w).filter((i) => i.pace > 0.2).length;
    expect(started).toBeGreaterThan(2);
    expect(started).toBeLessThan(30);
  });

  test('nobody gets stuck: three cycles later everybody still comes home', () => {
    const w = new HorrorWorld(8);
    run(w, N.first + N.every * 3 - 1);
    expect(atHome(w)).toBeGreaterThanOrEqual(35);
  });

  test('the two in the passage never react, but they are no different otherwise', () => {
    const w = new HorrorWorld(4);
    const deaf = w.horde.all.filter((i) => i.deaf);
    run(w, N.first + N.edgeAt, () => {
      for (const i of deaf) expect(Math.hypot(i.x - i.home.x, i.z - i.home.z)).toBeLessThan(0.05);
    });
    deaf[0]!.notice(50, 'light', deaf[0]!.x, deaf[0]!.z - 3);
    run(w, 0.2);
    expect(deaf[0]!.mood).toBe('suspicious');
  });

  test('an announcement calms the suspicious and the alerted, not the aggressive or the deaf', () => {
    const s = stage([0, -28], [[0, -16, TRACK], [2, -14, TRACK], [3, -2, TRACK]]);
    s.who[0]!.notice(50, 'lever', 0, -28);
    s.who[1]!.alarm('shot', 0, -28);
    s.who[2]!.provoke('light', 1);
    s.run(0.2);
    s.w.announcer.announce();
    s.run(0.1);
    expect(s.who.map((i) => i.mood)).toEqual(['routine', 'routine', 'aggressive']);
  });
});

describe('the train', () => {
  test('never comes by itself', () => {
    const w = new HorrorWorld(2);
    run(w, 100);
    expect(w.railway.running).toBe(false);
  });

  test('chime, gathering, arrival after 25 s, eight off, about twenty on, departure', () => {
    for (const seed of [1, 6]) {
      const w = new HorrorWorld(seed);
      w.announcer.silence();
      const doors: boolean[] = [];
      let chimes = 0;
      const each = (): void => w.events.drain((e) => {
        if (e.type === 'doors') doors.push(e.opening);
        if (e.type === 'chime') chimes++;
      });
      w.switchTo('train');
      run(w, 0.1, each);
      expect(chimes).toBe(1);
      run(w, 24.7, each);
      expect(byDoors(w)).toBeGreaterThanOrEqual(33);
      expect(Math.abs(w.train.offset)).toBeLessThan(0.3);
      expect(doors).toEqual([]);
      const before = waiting(w).length;
      run(w, 30.5, each);
      expect(doors).toEqual([true, false]);
      const aboard = w.horde.all.filter((i) => i.active && i.x > EDGE_X);
      expect(aboard.length).toBeGreaterThanOrEqual(17);
      expect(aboard.length).toBeLessThanOrEqual(HORROR.train.capacity);
      // Only the middle carriage opened.
      expect(aboard.every((i) => Math.abs(i.z) < 9.6)).toBe(true);
      run(w, 45, each);
      expect(w.railway.running).toBe(false);
      expect(waiting(w).length).toBe(before - aboard.length);
      // The eight wait before the dead escalator; the rest are back in their places.
      const arrivals = w.horde.all.slice(-HORROR.train.arrivals);
      expect(arrivals.every((i) => i.active && i.z < -25.5)).toBe(true);
      expect(waiting(w).filter((i) => i.x > EDGE_X)).toHaveLength(0);
      expect(atHome(w)).toBeGreaterThanOrEqual(waiting(w).length - 2);
      expect(w.horde.all.every((i) => i.attention === 0)).toBe(true);
    }
  });

  test('a player aboard when the doors close has lost; one who stepped off has not', () => {
    for (const stay of [true, false]) {
      const s = stage([4.4, 0], []);
      s.w.switchTo('train');
      s.run(28);
      s.w.player.yaw = -Math.PI / 2;
      s.c.moveY = 1;
      s.run(3);
      expect(s.w.player.x).toBeGreaterThan(EDGE_X + 0.4);
      s.c.moveY = stay ? 0 : -1;
      s.run(3);
      s.c.moveY = 0;
      s.run(35);
      expect(s.w.outcome).toEqual(stay ? { won: false, reason: 'boarded' } : null);
      if (!stay) expect(s.w.player.x).toBeLessThan(EDGE_X);
    }
  });

  test('an open carriage is no hiding place', () => {
    const s = stage([4.4, 0], [[2, -3, FACE_NEAR]]);
    s.w.switchTo('train');
    s.run(28);
    s.w.player.x = s.w.player.prevX = 6.6;
    s.w.player.z = s.w.player.prevZ = 2;
    s.who[0]!.provoke('running', 0.1);
    s.run(8, () => s.w.grab !== null);
    expect(s.w.grab).not.toBeNull();
  });
});
