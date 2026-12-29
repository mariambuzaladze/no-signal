import { describe, expect, test } from 'vitest';
import { CONFIG } from '../src/config';
import { Controls } from '../src/input/Controls';
import { decide } from '../src/journey/Journey';
import { DOOR_Z, EDGE_X, INNER_X } from '../src/world/layout';
import { World } from '../src/world/World';
import { advance, clear, dt, put, skipTo } from './helpers';

describe('the door rule', () => {
  test.each([
    // player, inspector, player was aboard at some point, won, reason
    ['train', 'platform', true, true, 'boardedAlone'],
    ['platform', 'train', true, true, 'baitedAboard'],
    ['platform', 'train', false, false, 'neverBoarded'],
    ['train', 'train', true, false, 'bothOnTrain'],
    ['platform', 'platform', true, false, 'bothOnPlatform'],
    ['platform', 'platform', false, false, 'bothOnPlatform'],
  ] as const)('player on %s, inspector on %s, had boarded %s', (p, i, had, won, reason) => {
    expect(decide(p, i, had)).toEqual({ won, reason });
  });
});

/** Doors about to shut, both characters placed by hand, nobody else around. */
function finale(player: [number, number], inspector: [number, number]): World {
  const w = clear(new World(1), true);
  skipTo(w, 0.05);
  put(w.player, ...player);
  put(w.inspector, ...inspector);
  advance(w, 0.2);
  return w;
}
const ABOARD = INNER_X + 1;
const PLATFORM = 2;

describe('the doors in the running world', () => {
  test('player aboard, inspector left on the platform: win', () => {
    expect(finale([ABOARD, DOOR_Z[2]!], [PLATFORM, 5]).journey.outcome).toEqual({ won: true, reason: 'boardedAlone' });
  });
  test('both aboard is a loss, even in different cars', () => {
    expect(finale([ABOARD, DOOR_Z[0]!], [ABOARD, DOOR_Z[8]!]).journey.outcome).toEqual({ won: false, reason: 'bothOnTrain' });
  });
  test('both on the platform is a loss', () => {
    expect(finale([PLATFORM, -5], [PLATFORM, 10]).journey.outcome).toEqual({ won: false, reason: 'bothOnPlatform' });
  });
  test('leading him aboard and stepping off again wins; never boarding does not', () => {
    for (const boarded of [true, false]) {
      const w = clear(new World(1), true);
      skipTo(w, 1);
      put(w.inspector, ABOARD, DOOR_Z[4]!);
      if (boarded) {
        put(w.player, ABOARD, DOOR_Z[5]!);
        w.step(dt, new Controls());
      }
      skipTo(w, 0.05);
      put(w.inspector, ABOARD, DOOR_Z[4]!);
      put(w.player, PLATFORM, DOOR_Z[8]!);
      advance(w, 0.2);
      expect(w.journey.outcome).toEqual(boarded ? { won: true, reason: 'baitedAboard' } : { won: false, reason: 'neverBoarded' });
    }
  });

  test('a feint counts: crossing the door line at all means the player had been aboard', () => {
    const w = clear(new World(1), true);
    skipTo(w, 1);
    put(w.inspector, ABOARD, DOOR_Z[4]!);
    put(w.player, EDGE_X + CONFIG.train.threshold + 0.05, DOOR_Z[7]!);
    w.step(dt, new Controls());
    put(w.player, PLATFORM, DOOR_Z[7]!);
    skipTo(w, 0.05);
    put(w.inspector, ABOARD, DOOR_Z[4]!);
    advance(w, 0.2);
    expect(w.journey.outcome).toEqual({ won: true, reason: 'baitedAboard' });
  });

  test('boarding early decides nothing until the doors shut', () => {
    const w = clear(new World(1));
    skipTo(w, 10);
    put(w.player, ABOARD, DOOR_Z[4]!);
    advance(w, 2);
    expect(w.journey.outcome).toBeNull();
  });

  test('no limbo: a body in the doorway ends up on the side that was judged', () => {
    for (const depth of [-0.1, 0.1, 0.19, 0.21, 0.4, 0.6]) {
      for (const who of ['player', 'inspector'] as const) {
        const w = clear(new World(1), true);
        skipTo(w, 0.02);
        put(w.player, PLATFORM, 20);
        put(w.inspector, PLATFORM, -20);
        put(w[who], EDGE_X + depth, DOOR_Z[2]!);
        advance(w, 0.3);
        const { x } = w[who];
        expect(x <= EDGE_X || x >= INNER_X).toBe(true);
        const opposite = w.player.x > EDGE_X !== w.inspector.x > EDGE_X;
        expect(depth > CONFIG.train.threshold).toBe(opposite);
        if (who === 'player') expect(w.journey.outcome!.won).toBe(opposite);
      }
    }
  });

  test('the result is reported once and never changes', () => {
    const w = finale([ABOARD, DOOR_Z[2]!], [PLATFORM, 5]);
    const first = w.journey.outcome;
    w.events.drain(() => {});
    advance(w, 6);
    expect(w.journey.outcome).toBe(first);
    let again = 0;
    w.events.drain((e) => { if (e.type === 'outcome') again++; });
    expect(again).toBe(0);
  });

  test('closed doors and the train side stop both characters, sprinting or not', () => {
    for (const [z, before] of [[DOOR_Z[1]!, 25], [DOOR_Z[1]! + 2.5, 15]] as const) {
      const w = clear(new World(1));
      skipTo(w, before);
      put(w.player, EDGE_X - 0.6, z);
      w.player.yaw = -Math.PI / 2;
      const c = new Controls();
      c.moveY = 1;
      c.sprint = true;
      for (let i = 0; i < 90; i++) {
        c.pressAction();
        w.step(dt, c);
      }
      expect(w.player.x).toBeLessThan(EDGE_X);
    }
  });
});
