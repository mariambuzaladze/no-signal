import { describe, expect, test } from 'vitest';
import { CONFIG } from '../src/config';
import { ARRANGEMENTS } from '../src/crowd/arrangements';
import { Controls } from '../src/input/Controls';
import { DOOR_Z, EDGE_X, FAR_X, INNER_X } from '../src/world/layout';
import { World } from '../src/world/World';
import { advance, clear, dt, eventsOf, put, skipTo } from './helpers';

const I = CONFIG.inspector;
const gap = (w: World): number => Math.hypot(w.player.x - w.inspector.x, w.player.z - w.inspector.z);

describe('pursuit', () => {
  test('he starts about 4 metres behind the player', () => {
    for (let a = 0; a < ARRANGEMENTS.length; a++) {
      const w = new World(1, a);
      expect(gap(w)).toBeCloseTo(4, 0);
      expect(w.inspector.z).toBeLessThan(w.player.z);
    }
  });

  test('he runs at the configured speed: faster than walking, slower than sprinting', () => {
    const w = clear(new World(1), true);
    put(w.player, 0, 28);
    put(w.inspector, 0, -20);
    advance(w, 2);
    const from = w.inspector.z;
    advance(w, 2);
    expect((w.inspector.z - from) / 2).toBeCloseTo(I.speed, 1);
    expect(I.speed).toBeGreaterThan(CONFIG.player.walkSpeed);
    expect(I.speed).toBeLessThan(CONFIG.player.sprintSpeed);
  });

  test('a player who stands still is caught and loses at once', () => {
    for (let a = 0; a < ARRANGEMENTS.length; a++) {
      const w = new World(3, a);
      advance(w, 6);
      expect(w.journey.outcome).toEqual({ won: false, reason: 'caught' });
      expect(w.train.time).toBeLessThan(6.1);
    }
  });

  test('he goes round obstacles instead of through them', () => {
    const w = clear(new World(1), true);
    const wall = { kind: 'kiosk', x: 0, z: 0, hx: 2, hz: 0.6, height: 2.2, vaultable: false } as const;
    w.obstacles.push(wall);
    w.obstaclesChanged();
    put(w.player, 0, 4);
    put(w.inspector, 0, -4);
    let widest = 0;
    for (let t = 0; t < 6 && w.inspector.state === 'chasing'; t += dt) {
      w.step(dt, new Controls());
      const inside = Math.abs(w.inspector.x - wall.x) < wall.hx + 0.2 && Math.abs(w.inspector.z - wall.z) < wall.hz + 0.2;
      expect(inside).toBe(false);
      widest = Math.max(widest, Math.abs(w.inspector.x));
    }
    expect(w.inspector.state).not.toBe('chasing');
    expect(widest).toBeGreaterThan(2);
  });

  test('he boards through a door and leaves through another to follow the player', () => {
    const w = clear(new World(1), true);
    skipTo(w, 15);
    put(w.player, INNER_X + 1, DOOR_Z[4]!);
    put(w.inspector, 0, DOOR_Z[3]!);
    w.obstaclesChanged(); // Forget the route from where he was.
    advance(w, 3);
    expect(w.inspector.x).toBeGreaterThan(EDGE_X);
    put(w.player, 0, DOOR_Z[5]!);
    advance(w, 3.5);
    expect(w.inspector.x).toBeLessThan(EDGE_X);
  });

  test('he never teleports, leaves the floor plan or enters a wall, in any arrangement', () => {
    const bad: string[] = [];
    for (let a = 0; a < ARRANGEMENTS.length; a++) for (let seed = 1; seed <= 3; seed++) {
      const w = new World(seed, a);
      const c = new Controls();
      c.moveY = 1;
      for (let t = 0; t < 34 && !w.journey.outcome; t += dt) {
        // Weave along the platform so he has to travel; ignore grabs.
        if (Math.floor(t * 60) % 40 === 0) w.player.yaw = Math.PI + Math.sin(t * 1.3 + seed) * 1.6 + (Math.floor(t / 11) % 2) * Math.PI;
        c.sprint = true;
        w.player.stamina = 100;
        const { x, z } = w.inspector;
        w.step(dt, c);
        const i = w.inspector;
        const step = Math.hypot(i.x - x, i.z - z);
        const inWall = i.x > EDGE_X && i.x < INNER_X && !DOOR_Z.some((d) => Math.abs(d - i.z) < CONFIG.train.doorWidth / 2);
        const inSolid = w.obstacles.some((o) => Math.abs(i.x - o.x) < o.hx && Math.abs(i.z - o.z) < o.hz);
        if (step > 0.25 || inWall || inSolid || !Number.isFinite(i.x + i.z) || i.x > FAR_X || Math.abs(i.z) > 32) {
          bad.push(`arr ${a} seed ${seed} t ${t.toFixed(2)}: step ${step.toFixed(2)} wall ${inWall} solid ${inSolid}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('the crowd slows him by the same rules as the player', () => {
  /** Distance covered in 2.5 s through a block of people, at a forced equal speed. */
  function wade(who: 'player' | 'inspector' | 'open'): number {
    const w = clear(new World(5, 1), true);
    const block = w.crowd.passengers.slice(0, 34);
    if (who !== 'open') block.forEach((p, i) => {
      p.active = true;
      p.homeX = p.x = p.prevX = -4.7 + (i % 17) * 0.58;
      p.homeZ = p.z = p.prevZ = Math.floor(i / 17) * 0.6;
      p.standStill = true;
    });
    const c = new Controls();
    if (who === 'player') {
      w.inspector.active = false;
      put(w.player, 0.4, -2);
      c.moveY = 1;
      // Match his speed so only the crowd differs.
      for (let t = 0; t < 2.5; t += dt) w.step(dt, c);
      return (w.player.z + 2) / (2.5 * CONFIG.player.walkSpeed);
    }
    put(w.inspector, 0.4, -2);
    put(w.player, 0.4, 25);
    w.obstaclesChanged();
    for (let t = 0; t < 2.5; t += dt) w.step(dt, c);
    return (w.inspector.z + 2) / (2.5 * I.speed);
  }
  test('a packed row costs him a real share of his speed, like it does the player', () => {
    const open = wade('open');
    const him = wade('inspector');
    const player = wade('player');
    expect(him).toBeLessThan(open * 0.85);
    expect(player).toBeLessThan(0.85);
    expect(Math.abs(him - player)).toBeLessThan(0.3);
  });

  test('he is never stuck for long, in any arrangement', () => {
    for (let a = 0; a < ARRANGEMENTS.length; a++) for (let seed = 1; seed <= 4; seed++) {
      const w = new World(seed, a);
      let still = 0;
      let worst = 0;
      for (let t = 0; t < 30; t += dt) {
        // A target that keeps moving away: the far end, then back.
        put(w.player, -3 + 6 * (seed % 2), t < 15 ? 30 : -30);
        w.step(dt, new Controls());
        const moved = Math.hypot(w.inspector.x - w.inspector.prevX, w.inspector.z - w.inspector.prevZ) / dt;
        still = moved < 0.25 && w.inspector.state === 'chasing' && gap(w) > 2 && t > 1 ? still + dt : 0;
        worst = Math.max(worst, still);
      }
      expect(worst).toBeLessThan(1.5);
    }
  });
});

describe('grabbing', () => {
  function grabbed(): World {
    const w = clear(new World(1), true);
    put(w.player, 0, 0);
    put(w.inspector, 0, -0.8);
    for (let i = 0; i < 30 && w.inspector.state !== 'grabbing'; i++) w.step(dt, new Controls());
    expect(w.inspector.state).toBe('grabbing');
    w.step(dt, new Controls());
    return w;
  }

  test('a grab takes time, slows the player, then ends the run', () => {
    const w = grabbed();
    const c = new Controls();
    c.moveY = 1;
    advance(w, I.grabTime * 0.6, c);
    expect(w.journey.outcome).toBeNull();
    expect(w.player.speed).toBeLessThan(CONFIG.player.walkSpeed * 0.6);
    advance(w, I.grabTime, c);
    expect(w.journey.outcome).toEqual({ won: false, reason: 'caught' });
  });

  test('the action button breaks free: he recovers, then resumes the chase', () => {
    const w = grabbed();
    expect(w.action).toBe('breakFree');
    const c = new Controls();
    c.pressAction();
    w.step(dt, c);
    expect(eventsOf(w)).toContain('escape');
    expect(w.inspector.state).toBe('recovering');
    expect(w.player.stamina).toBeLessThan(CONFIG.player.stamina.max);
    c.moveY = 1;
    advance(w, I.recoverTime - 0.2, c);
    expect(w.inspector.state).toBe('recovering');
    advance(w, 0.4, c);
    expect(w.inspector.state).toBe('chasing');
    expect(w.journey.outcome).toBeNull();
  });

  test('breaking free works only the configured number of times', () => {
    const w = grabbed();
    w.player.escapesLeft = 0;
    w.step(dt, new Controls());
    expect(w.action).not.toBe('breakFree');
    const c = new Controls();
    for (let t = 0; t < I.grabTime + 0.1; t += dt) {
      c.pressAction();
      w.step(dt, c);
    }
    expect(w.journey.outcome).toEqual({ won: false, reason: 'caught' });
  });

  test('he cannot grab through the side of the train', () => {
    const w = clear(new World(1), true);
    skipTo(w, 10);
    put(w.player, INNER_X + 0.3, DOOR_Z[4]! + 2.6);
    put(w.inspector, EDGE_X - 0.3, DOOR_Z[4]! + 2.6);
    w.step(dt, new Controls());
    w.step(dt, new Controls());
    expect(w.inspector.state).toBe('chasing');
  });
});
