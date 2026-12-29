import { describe, expect, test } from 'vitest';
import { HorrorWorld } from '../../src/horror/sim/HorrorWorld';
import { CABINETS, GATE, NOTCHES } from '../../src/horror/sim/station';
import { FACE_FAR, FACE_NEAR, lookAt, stage, TRACK, type Stage } from './helpers';

function atNotch(k: number, infected: [number, number, number][] = []): Stage {
  const n = NOTCHES[k]!;
  const s = stage([n.x + 0.9, n.z], infected);
  lookAt(s, n.x, n.z, n.y);
  return s;
}
function atCabinet(s: Stage, i: number): void {
  const c = CABINETS[i]!;
  s.w.player.x = s.w.player.prevX = c.x + Math.sin(c.heading) * 0.9;
  s.w.player.z = s.w.player.prevZ = c.z + Math.cos(c.heading) * 0.9;
  lookAt(s, c.x, c.z, c.y);
}

describe('the lever', () => {
  test('four seconds of holding E, unable to walk away, then a noise people notice', () => {
    const s = atNotch(1, [[0.5, -22, TRACK], [3, -12, TRACK]]);
    s.run(0.1);
    expect(s.w.target).toMatchObject({ kind: 'lever', power: 'lights' });
    s.c.interact = true;
    s.c.moveY = -1;
    s.run(3.8);
    expect(s.w.power).toBe('speakers');
    expect(Math.abs(s.w.player.x - (NOTCHES[1]!.x + 0.9))).toBeLessThan(0.05);
    s.run(0.4);
    expect(s.w.power).toBe('lights');
    expect(s.who[0]!.attention).toBeGreaterThan(35);
    expect(s.who[1]!.attention).toBe(0);
  });
  test('letting go early changes nothing', () => {
    const s = atNotch(2);
    s.c.interact = true;
    s.run(3);
    s.c.interact = false;
    s.run(2);
    expect(s.w.power).toBe('speakers');
    expect(s.w.interaction).toBeNull();
  });
  test('it can be moved back; the train answers only once', () => {
    const s = atNotch(2);
    s.c.interact = true;
    s.run(4.3);
    expect(s.w.power).toBe('train');
    s.c.interact = false;
    s.run(75);
    lookAt(s, NOTCHES[0]!.x, NOTCHES[0]!.z, NOTCHES[0]!.y);
    s.c.interact = true;
    s.run(4.3);
    expect(s.w.power).toBe('speakers');
    s.c.interact = false;
    lookAt(s, NOTCHES[2]!.x, NOTCHES[2]!.z, NOTCHES[2]!.y);
    s.run(0.1);
    expect(s.w.target).not.toMatchObject({ kind: 'lever', power: 'train' });
  });
});

describe('medicine and gate', () => {
  test('one cabinet of three holds it, and every cabinet gets its turn', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed < 40; seed++) seen.add(new HorrorWorld(seed).medicine);
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });
  test('two seconds per cabinet; the gate needs the medicine', () => {
    const s = stage([GATE.x, GATE.z + 1.2], []);
    lookAt(s, GATE.x, GATE.z, GATE.y);
    s.c.interact = true;
    s.run(2);
    expect(s.w.outcome).toBeNull();
    expect(s.log.filter((e) => e.type === 'locked')).toHaveLength(1);

    const wrong = (s.w.medicine + 1) % 3;
    for (const i of [wrong, s.w.medicine]) {
      s.c.interact = false;
      atCabinet(s, i);
      s.run(0.1);
      s.c.interact = true;
      s.run(1.8);
      expect(s.w.opened[i]).toBe(false);
      s.run(0.4);
      expect(s.w.opened[i]).toBe(true);
      expect(s.w.player.hasMedicine).toBe(i === s.w.medicine);
    }
    s.c.interact = false;
    s.w.player.x = s.w.player.prevX = GATE.x;
    s.w.player.z = s.w.player.prevZ = GATE.z + 1.2;
    lookAt(s, GATE.x, GATE.z, GATE.y);
    s.run(0.1);
    s.c.interact = true;
    s.run(1.2);
    expect(s.w.outcome).toEqual({ won: true, reason: null });
  });
  test('cabinets do not open from behind or through the hoarding', () => {
    const s = stage([-0.9, -12.9], []);
    lookAt(s, CABINETS[0]!.x, CABINETS[0]!.z);
    s.run(0.1);
    expect(s.w.target).toBeNull();
  });
});

describe('bottles', () => {
  test('those within 8 m look, the nearest two walk over, then all go back', () => {
    const s = stage([0, -28], [[0, -17, TRACK], [2, -17, TRACK], [-2, -13.5, TRACK], [3.5, -13, TRACK], [3, 0, TRACK]]);
    s.w.player.yaw = Math.PI;
    s.w.player.pitch = 0.25;
    s.c.press('throw');
    let at = { x: 0, z: 0 };
    s.run(3, () => {
      const e = s.log.find((x) => x.type === 'bottle');
      if (e?.type === 'bottle') at = { x: e.x, z: e.z };
      return e !== undefined;
    });
    expect(at.z).toBeGreaterThan(-23);
    expect(at.z).toBeLessThan(-14);
    expect(s.w.player.bottles).toBe(1);
    s.run(3);
    const walked = s.who.filter((i) => Math.hypot(i.x - i.home.x, i.z - i.home.z) > 0.5);
    expect(walked.length).toBeLessThanOrEqual(2);
    expect(walked.length).toBeGreaterThanOrEqual(1);
    for (const i of s.who.slice(0, 4)) expect(i.facesTowards(at.x, at.z)).toBeGreaterThan(0.6);
    expect(s.who[4]!.act).toBe('wait');
    expect(s.who.every((i) => i.attention === 0)).toBe(true);
    s.run(18);
    expect(s.who.every((i) => Math.hypot(i.x - i.home.x, i.z - i.home.z) < 0.5)).toBe(true);
  });
  test('there are two', () => {
    const s = stage([0, -28], []);
    for (let k = 0; k < 4; k++) {
      s.c.press('throw');
      s.run(3);
    }
    expect(s.log.filter((e) => e.type === 'bottle')).toHaveLength(2);
  });
});

describe('the pistol', () => {
  const fire = (s: Stage): void => {
    s.c.aim = true;
    s.run(0.35);
    s.c.press('fire');
    s.run(0.02);
  };
  test('fires only when raised; one hit stops one infected; three bullets', () => {
    const s = stage([0, -28], [[0, -20, FACE_NEAR], [0, -18, FACE_NEAR]]);
    lookAt(s, 0, -20, 1.3);
    s.c.press('fire');
    s.run(0.1);
    expect(s.w.player.bullets).toBe(3);
    fire(s);
    expect(s.who.map((i) => i.mood)).toEqual(['down', 'alerted']);
    for (let k = 0; k < 4; k++) {
      s.w.player.pitch = 1;
      s.run(0.8);
      fire(s);
    }
    expect(s.w.player.bullets).toBe(0);
    expect(s.log.filter((e) => e.type === 'shot')).toHaveLength(3);
    expect(s.log.some((e) => e.type === 'empty')).toBe(true);
  });
  test('walls stop bullets', () => {
    const s = stage([-4, -15], [[3, 0, TRACK]]);
    lookAt(s, 3, 0, 1.3);
    fire(s);
    expect(s.who[0]!.mood).not.toBe('down');
  });
  test('first shot alerts those near, second enrages them; far ones only look up', () => {
    const s = stage([0, -28], [[1, -18, FACE_FAR], [1, 0, TRACK]]);
    s.w.player.yaw = 0;
    fire(s);
    expect(s.who[0]!.mood).toBe('alerted');
    s.run(0.1);
    expect(s.who[1]!.mood).toBe('suspicious');
    s.run(0.8);
    s.w.player.yaw = 0;
    fire(s);
    expect(s.who[0]!.mood).toBe('aggressive');
    // At least a second of warning before it moves.
    const [x, z] = [s.who[0]!.x, s.who[0]!.z];
    s.run(0.9);
    expect(s.who[0]!.act).toBe('warn');
    expect(Math.hypot(s.who[0]!.x - x, s.who[0]!.z - z)).toBeLessThan(0.35);
    expect(s.who[1]!.mood).not.toBe('aggressive');
  });
});
