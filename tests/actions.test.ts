import { describe, expect, test } from 'vitest';
import { CONFIG } from '../src/config';
import { Controls } from '../src/input/Controls';
import type { Obstacle } from '../src/world/obstacles';
import { World } from '../src/world/World';
import { advance, clear, dt, eventsOf, put } from './helpers';

const P = CONFIG.player;
/** Yaw that looks along +z. */
const AHEAD = Math.PI;

function forward(sprint = false): Controls {
  const c = new Controls();
  c.moveY = 1;
  c.sprint = sprint;
  return c;
}

/** Player running along +z into a small knot of people at z = 0. */
function knot(): World {
  const w = new World(5);
  w.obstacles.length = 0;
  w.obstaclesChanged();
  w.inspector.active = false;
  w.crowd.passengers.forEach((p, i) => {
    p.active = i < 5;
    p.homeX = p.x = p.prevX = (i - 2) * 0.62;
    p.homeZ = p.z = p.prevZ = 0;
    p.standStill = true;
  });
  put(w.player, 0, -2);
  w.player.yaw = AHEAD;
  return w;
}
function untilAction(w: World, c: Controls): void {
  for (let i = 0; i < 180 && w.action === null; i++) w.step(dt, c);
}
/** Widest free space across the knot's line near where the player went through. */
function gapAt(w: World): number {
  const xs = w.crowd.passengers.filter((p) => p.active && Math.abs(p.z) < 0.6).map((p) => p.x).sort((a, b) => a - b);
  const left = Math.max(-2, ...xs.filter((x) => x <= 0));
  const right = Math.min(2, ...xs.filter((x) => x > 0));
  return right - left;
}

describe('barge', () => {
  test('is offered only when moving into someone', () => {
    const w = knot();
    put(w.player, 0, -0.9);
    advance(w, 0.1);
    expect(w.action).toBeNull();
    untilAction(w, forward());
    expect(w.action).toBe('barge');
  });

  test('gets through a row faster than pushing, and keeps momentum', () => {
    const time = (barge: boolean): number => {
      const w = knot();
      const c = forward(true);
      let slowest = 9;
      for (let t = 0; t < 6; t += dt) {
        if (barge && w.action === 'barge') c.pressAction();
        w.step(dt, c);
        if (w.player.z > -0.8) slowest = Math.min(slowest, w.player.speed);
        if (w.player.z > 1) {
          if (barge) expect(slowest).toBeGreaterThan(P.walkSpeed * 0.5);
          return t;
        }
      }
      return 6;
    };
    expect(time(true)).toBeLessThan(time(false) - 0.2);
  });

  test('costs stamina and has a cooldown; refused when exhausted', () => {
    const w = knot();
    const c = forward();
    untilAction(w, c);
    const before = w.player.stamina;
    c.pressAction();
    w.step(dt, c);
    expect(eventsOf(w)).toContain('barge');
    expect(w.player.stamina).toBeCloseTo(before - P.barge.cost, 0);
    c.pressAction();
    w.step(dt, c);
    expect(eventsOf(w)).not.toContain('barge');

    const tired = knot();
    tired.player.stamina = 5;
    untilAction(tired, c);
    eventsOf(tired);
    tired.player.stamina = 5;
    c.pressAction();
    tired.step(dt, c);
    expect(eventsOf(tired)).toContain('denied');
  });

  test('with nobody in the way the button does nothing and costs nothing', () => {
    const w = clear(new World(1));
    const c = forward();
    c.pressAction();
    advance(w, 0.3, c);
    expect(w.player.stamina).toBe(P.stamina.max);
    expect(eventsOf(w)).not.toContain('barge');
  });

  test('the gap opens for the player and closes again behind them', () => {
    const w = knot();
    const c = forward(true);
    const start = gapAt(w);
    untilAction(w, c);
    c.pressAction();
    let widest = 0;
    for (let t = 0; t < 0.6; t += dt) {
      w.step(dt, c);
      widest = Math.max(widest, gapAt(w));
    }
    expect(widest).toBeGreaterThan(start + 0.4);
    put(w.player, 0, 20);
    advance(w, 1.3);
    expect(gapAt(w)).toBeLessThan(widest - 0.4);
  });

  test('following through the same gap is slower for the inspector than for the player', () => {
    const w = knot();
    w.inspector.active = true;
    put(w.inspector, 0, -6.5);
    const c = forward(true);
    let player = 0;
    let inspector = 0;
    for (let t = 0; t < 8 && !inspector; t += dt) {
      if (w.action === 'barge') c.pressAction();
      w.step(dt, c);
      if (w.player.z > -1 && w.player.z < 1) player += dt;
      if (w.inspector.z > -1 && w.inspector.z < 1) inspector = t;
      if (w.inspector.z > 1) break;
    }
    let his = 0;
    for (let t = 0; t < 6 && w.inspector.z < 1; t += dt) {
      w.step(dt, c);
      his += dt;
    }
    expect(his).toBeGreaterThan(player);
  });
});

describe('vault', () => {
  const bench: Obstacle = { kind: 'bench', x: 0, z: 0, hx: 1, hz: 0.25, height: 0.5, vaultable: true };
  function withBench(o: Obstacle = bench): World {
    const w = clear(new World(1));
    w.obstacles.push(o);
    w.obstaclesChanged();
    put(w.player, 0, -1.6);
    w.player.yaw = AHEAD;
    return w;
  }

  test('an obstacle stops anyone who does not vault', () => {
    const w = withBench();
    advance(w, 2, forward(true));
    expect(w.player.z).toBeLessThan(-bench.hz - 0.15);
  });

  test('the action button carries the player over, still running', () => {
    const w = withBench();
    const c = forward(true);
    untilAction(w, c);
    expect(w.action).toBe('vault');
    c.pressAction();
    let peak = 0;
    for (let t = 0; t < 0.8; t += dt) {
      w.step(dt, c);
      peak = Math.max(peak, w.player.lift);
    }
    expect(eventsOf(w)).toContain('vault');
    expect(peak).toBeGreaterThan(0.4);
    expect(w.player.lift).toBe(0);
    expect(w.player.z).toBeGreaterThan(0.6);
    expect(w.player.speed).toBeGreaterThan(P.walkSpeed);
    expect(w.player.stamina).toBeLessThan(P.stamina.max);
  });

  test('is not offered for tall obstacles, lengthways, or when there is nowhere to land', () => {
    const tall = withBench({ ...bench, height: 2.2, vaultable: false });
    advance(tall, 0.6, forward());
    expect(tall.action).toBeNull();

    const long = withBench({ ...bench, hx: 0.25, hz: 1.4 });
    put(long.player, 0, -2.4);
    advance(long, 0.4, forward());
    expect(long.action).toBeNull();

    const walled = withBench();
    walled.obstacles.push({ kind: 'pillar', x: 0, z: 0.8, hx: 0.5, hz: 0.5, height: 3, vaultable: false });
    walled.obstaclesChanged();
    advance(walled, 0.5, forward());
    expect(walled.action).toBeNull();
  });
});
