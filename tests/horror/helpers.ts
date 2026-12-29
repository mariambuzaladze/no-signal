import type { Infected } from '../../src/horror/sim/Infected';
import { HorrorControls } from '../../src/horror/sim/HorrorControls';
import { HorrorWorld } from '../../src/horror/sim/HorrorWorld';
import type { HorrorEvent } from '../../src/horror/sim/events';
import { HORROR } from '../../src/horror/tuning';

export const dt = HORROR.sim.step;

export interface Stage {
  w: HorrorWorld;
  c: HorrorControls;
  /** The infected taking part; everyone else has been removed. */
  who: Infected[];
  log: HorrorEvent[];
  run(seconds: number, each?: () => boolean | void): number;
}

/** An empty, silent platform with the player and a few infected placed by hand. */
export function stage(player: [number, number], infected: [x: number, z: number, heading: number][], seed = 1): Stage {
  const w = new HorrorWorld(seed);
  const who = w.horde.all.filter((i) => !i.deaf && i.active).slice(0, infected.length);
  for (const i of w.horde.all) if (!who.includes(i)) i.active = false;
  infected.forEach(([x, z, heading], k) => who[k]!.settleAt({ x, z, heading }));
  w.player.x = w.player.prevX = player[0];
  w.player.z = w.player.prevZ = player[1];
  w.announcer.silence();
  const c = new HorrorControls();
  const log: HorrorEvent[] = [];
  return {
    w, c, who, log,
    run(seconds, each) {
      let t = 0;
      for (; t < seconds; t += dt) {
        w.step(dt, c);
        w.events.drain((e) => log.push(e));
        if (each?.()) break;
      }
      return t;
    },
  };
}
/** Turn the player's view towards a point at head height. */
export function lookAt(s: Stage, x: number, z: number, y = 1.6): void {
  const p = s.w.player;
  p.yaw = Math.atan2(-(x - p.x), -(z - p.z));
  p.pitch = Math.atan2(y - HORROR.player.eyeHeight, Math.hypot(x - p.x, z - p.z));
}
export const gap = (s: Stage, k = 0): number => Math.hypot(s.who[k]!.x - s.w.player.x, s.who[k]!.z - s.w.player.z);
export const FACE_NEAR = Math.PI;
export const FACE_FAR = 0;
export const TRACK = Math.PI / 2;
