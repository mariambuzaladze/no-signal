import { describe, expect, test } from 'vitest';
import { HORROR } from '../../src/horror/tuning';
import { FACE_FAR, FACE_NEAR, gap, lookAt, stage, TRACK } from './helpers';

const A = HORROR.attention;

describe('what draws attention', () => {
  test('nothing happens around a player who stands or walks, however close', () => {
    const s = stage([0, -20], [[0.75, -17, TRACK], [-0.75, -16, TRACK]]);
    s.c.moveY = 1;
    s.run(5);
    expect(s.w.player.z).toBeGreaterThan(-13);
    expect(s.who.map((i) => i.attention)).toEqual([0, 0]);
    expect(s.who.every((i) => i.mood === 'routine')).toBe(true);
  });

  test('the torch counts only in a face, only within 5 m, at 40 points a second', () => {
    const lit = (z: number, heading: number, aim: 'face' | 'floor' | 'off'): number => {
      const s = stage([0, -20], [[0, z, heading]]);
      s.w.player.light = aim !== 'off';
      lookAt(s, 0, z, aim === 'floor' ? -2 : 1.6);
      s.run(0.5);
      return s.who[0]!.attention;
    };
    expect(lit(-16, FACE_NEAR, 'face')).toBeCloseTo(20, -0.5);
    expect(lit(-14.5, FACE_NEAR, 'face')).toBe(0);
    expect(lit(-16, FACE_FAR, 'face')).toBe(0);
    expect(lit(-16, FACE_NEAR, 'floor')).toBe(0);
    expect(lit(-16, FACE_NEAR, 'off')).toBe(0);
  });

  test('the platform lights double the reach of light and running', () => {
    for (const lights of [false, true]) {
      const s = stage([0, -22], [[0, -14, FACE_NEAR]]);
      if (lights) s.w.power = 'lights';
      s.w.player.light = true;
      lookAt(s, 0, -14);
      s.run(0.5);
      expect(s.who[0]!.attention > 0).toBe(lights);
    }
  });

  test('running is heard within 6 m, and hardly through a wall', () => {
    const heard = (player: [number, number], other: [number, number]): number => {
      const s = stage(player, [[...other, TRACK]]);
      s.c.moveY = 1;
      s.c.run = true;
      s.run(0.5);
      return s.who[0]!.attention;
    };
    expect(heard([0, -22], [2, -18])).toBeGreaterThan(14);
    expect(heard([0, -30], [2, -18])).toBe(0);
    // The hoarding stands between the passage and the strip.
    expect(heard([-4, -2], [1.6, 0])).toBe(0);
  });

  test('one bump is 30 points and starts nothing; being walked into is not the player\'s fault', () => {
    const s = stage([0, -20], [[0, -18.8, TRACK]]);
    s.c.moveY = 1;
    s.run(1.2);
    expect(s.who[0]!.attention).toBeCloseTo(HORROR.senses.bump.amount, 0);
    expect(s.who[0]!.mood).toBe('routine');

    const passive = stage([0, -20], [[0, -22, FACE_FAR]]);
    passive.who[0]!.send({ x: 0, z: -16, heading: 0 });
    passive.run(6);
    expect(passive.who[0]!.attention).toBe(0);
  });

  test('standing in front of a face within 0.8 m is noticed after two seconds', () => {
    const s = stage([0, -20], [[0, -19.3, FACE_NEAR]]);
    s.run(1.9);
    expect(s.who[0]!.attention).toBe(0);
    s.run(1.1);
    expect(s.who[0]!.attention).toBeGreaterThan(12);
    const behind = stage([0, -20], [[0, -19.3, FACE_FAR]]);
    behind.run(4);
    expect(behind.who[0]!.attention).toBe(0);
  });

  test('it fades after two calm seconds at ten points a second', () => {
    const s = stage([0, -20], [[0, -10, TRACK]]);
    s.who[0]!.notice(30, 'bump', 0, -20);
    s.run(1.9);
    expect(s.who[0]!.attention).toBe(30);
    s.run(1.1);
    expect(s.who[0]!.attention).toBeCloseTo(20, -0.5);
  });
});

describe('from calm to attack', () => {
  test('constant light goes through every state, each long enough to read', () => {
    const s = stage([0, -20], [[0, -16, FACE_NEAR]]);
    s.w.player.light = true;
    const at: Record<string, number> = {};
    let t = 0;
    s.run(9, () => {
      lookAt(s, s.who[0]!.x, s.who[0]!.z);
      t += HORROR.sim.step;
      at[s.who[0]!.act === 'chase' ? 'chase' : s.who[0]!.mood] ??= t;
      return s.who[0]!.act === 'chase';
    });
    expect(at['suspicious']).toBeCloseTo(35 / 40, 1);
    expect(at['alerted']! - at['suspicious']!).toBeGreaterThanOrEqual(A.minSuspicious - 0.02);
    expect(at['aggressive']! - at['alerted']!).toBeGreaterThanOrEqual(A.minAlerted - 0.02);
    expect(at['chase']! - at['aggressive']!).toBeGreaterThanOrEqual(A.attackWarning - 0.02);
  });

  test('suspicious: it stops, the head turns first and the body follows', () => {
    const s = stage([0, -20], [[0, -14, TRACK]]);
    const [i] = s.who;
    i!.notice(45, 'lever', 0, -20);
    s.run(0.45);
    expect(i!.mood).toBe('suspicious');
    expect(Math.abs(i!.headYaw)).toBeGreaterThan(0.6);
    expect(Math.abs(i!.heading - TRACK)).toBeLessThan(0.15);
    s.run(1.6);
    expect(Math.cos(i!.heading - Math.PI)).toBeGreaterThan(0.8);
    expect(Math.hypot(i!.x, i!.z + 14)).toBeLessThan(0.1);
  });

  test('alerted: it goes to where it noticed the player, not to where they are now', () => {
    const s = stage([0, -20], [[0, -14, FACE_NEAR]]);
    s.who[0]!.notice(69, 'lever', 0, -20);
    s.run(1.1);
    s.who[0]!.notice(20, 'lever', 0, -20);
    s.run(0.1);
    expect(s.who[0]!.mood).toBe('alerted');
    s.w.player.x = s.w.player.prevX = 4;
    s.w.player.z = s.w.player.prevZ = -29;
    s.run(6);
    expect(Math.hypot(s.who[0]!.x, s.who[0]!.z + 20)).toBeLessThan(1);
    s.run(16);
    expect(s.who[0]!.mood).toBe('routine');
    expect(Math.hypot(s.who[0]!.x, s.who[0]!.z + 14)).toBeLessThan(0.4);
  });

  test('an attack makes only its close neighbours look up', () => {
    const s = stage([0, -28], [[0, -14, TRACK], [1.5, -14, TRACK], [4.4, -9, TRACK]]);
    s.who[0]!.provoke('light', A.attackWarning);
    s.run(0.3);
    expect(s.who.map((i) => i.mood)).toEqual(['aggressive', 'suspicious', 'routine']);
  });
});

describe('inspection', () => {
  function inspected() {
    const s = stage([0, -20], [[0, -17, FACE_NEAR]]);
    s.who[0]!.alarm('shot', 0, -20, 0.2);
    s.run(8, () => s.who[0]!.act === 'inspect');
    expect(s.who[0]!.act).toBe('inspect');
    return s;
  }

  test('it stops at arm\'s length, stares for three seconds and leaves a player who does nothing', () => {
    const s = inspected();
    expect(gap(s)).toBeGreaterThan(0.75);
    expect(gap(s)).toBeLessThan(1.25);
    const t = s.run(5, () => s.who[0]!.mood === 'routine');
    expect(t).toBeCloseTo(HORROR.inspection.seconds, 0);
    s.run(8);
    expect(gap(s)).toBeGreaterThan(2.5);
    expect(s.w.outcome).toBeNull();
  });

  test('looking around with the light off is allowed', () => {
    const s = inspected();
    s.run(3.2, () => void s.w.player.look(0.05, 0));
    expect(s.who[0]!.mood).toBe('routine');
  });

  test.each([
    ['moving', 'moved'], ['the light', 'light'],
  ] as const)('%s breaks it, but not within the first moments', (what, cause) => {
    const s = inspected();
    const act = (): void => {
      if (what === 'moving') s.c.moveX = 1;
      else {
        s.w.player.light = true;
        lookAt(s, s.who[0]!.x, s.who[0]!.z);
      }
    };
    act();
    s.run(HORROR.inspection.grace * 0.6);
    expect(s.who[0]!.act).toBe('inspect');
    s.run(1);
    expect(s.who[0]!.mood).toBe('aggressive');
    expect(s.who[0]!.attackCause).toBe(cause);
  });

  test('a torch that is on but pointed at the floor is lowered', () => {
    const s = inspected();
    s.w.player.light = true;
    s.w.player.pitch = -1.2;
    s.run(3.2);
    expect(s.who[0]!.mood).toBe('routine');
  });
});

describe('attack', () => {
  test('pursuit ends in a grab; Space tears loose once, the second grab ends the run', () => {
    const s = stage([0, -20], [[0, -15, FACE_NEAR]]);
    s.who[0]!.provoke('running', A.attackWarning);
    s.run(8, () => s.w.grab !== null);
    expect(s.w.grab).not.toBeNull();
    s.run(0.4);
    s.c.press('tear');
    s.run(0.1);
    expect(s.w.grab).toBeNull();
    expect(s.w.outcome).toBeNull();
    expect(s.w.player.escapes).toBe(0);
    s.run(12, () => s.w.outcome !== null);
    expect(s.w.outcome).toEqual({ won: false, reason: 'running' });
    expect(s.log.filter((e) => e.type === 'grab')).toHaveLength(2);
  });

  test('not tearing loose for 0.9 s loses', () => {
    const s = stage([0, -20], [[0, -18, FACE_NEAR]]);
    s.who[0]!.provoke('light', 0.1);
    s.run(5, () => s.w.grab !== null);
    const t = s.run(3, () => s.w.outcome !== null);
    expect(t).toBeCloseTo(HORROR.grab.window, 1);
    expect(s.w.outcome).toEqual({ won: false, reason: 'light' });
  });

  test('a press just before the grab still counts, a second attacker cannot follow at once', () => {
    const s = stage([0, -20], [[0, -17, FACE_NEAR], [0.7, -17, FACE_NEAR]]);
    s.who.forEach((i) => i.provoke('light', 0.1));
    s.run(5, () => s.w.grab !== null);
    s.c.press('tear');
    s.run(HORROR.grab.immunity - 0.2);
    expect(s.w.grab).toBeNull();
    expect(s.w.outcome).toBeNull();
  });

  test('a running player gets away; five seconds out of sight and it searches, then gives up', () => {
    const s = stage([0, -13], [[0.5, -20, FACE_FAR]]);
    s.who[0]!.provoke('light', 0.1);
    s.run(0.3);
    // Behind the hoarding, down the strip.
    s.w.player.x = s.w.player.prevX = 3;
    s.w.player.z = s.w.player.prevZ = 11;
    s.who[0]!.x = -4;
    s.who[0]!.z = -14;
    let searched = false;
    const t = s.run(25, () => {
      searched ||= s.who[0]!.act === 'search';
      return s.who[0]!.mood === 'routine';
    });
    expect(searched).toBe(true);
    expect(t).toBeGreaterThan(HORROR.infected.loseSight);
    expect(s.w.outcome).toBeNull();
  });
});
