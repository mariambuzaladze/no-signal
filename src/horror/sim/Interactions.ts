import { HORROR } from '../tuning';
import { CABINETS, GATE, NOTCHES, type Power } from './station';
import type { Survivor } from './Survivor';

const I = HORROR.interact;

export type Target =
  | { kind: 'lever'; power: Power }
  | { kind: 'cabinet'; index: number }
  | { kind: 'gate'; locked: boolean };

export interface Interaction {
  target: Target;
  time: number;
  /** 0..1 */
  progress: number;
}
export const secondsFor = (t: Target): number =>
  t.kind === 'lever' ? HORROR.power.seconds : t.kind === 'cabinet' ? I.cabinet : I.gate;

export interface Usable {
  power: Power;
  trainUsed: boolean;
  opened: readonly boolean[];
}

/** What the player is close to and looking at, if it can be used. */
export function findTarget(p: Survivor, s: Usable): Target | null {
  let best: Target | null = null;
  let least: number = I.cone;
  const g = p.gaze;
  const consider = (x: number, y: number, z: number, target: Target, wide = 0): void => {
    // A wide thing may be used anywhere along its width.
    const nx = x + Math.max(-wide, Math.min(wide, p.x - x));
    const dx = nx - p.x;
    const dy = y - HORROR.player.eyeHeight;
    const dz = z - p.z;
    if (Math.hypot(dx, dz) > I.range) return;
    const angle = Math.acos(Math.min(1, (dx * g.x + dy * g.y + dz * g.z) / Math.hypot(dx, dy, dz)));
    if (angle >= least) return;
    least = angle;
    best = target;
  };
  for (const n of NOTCHES) {
    if (n.power === s.power || (n.power === 'train' && s.trainUsed)) continue;
    consider(n.x, n.y, n.z, { kind: 'lever', power: n.power });
  }
  CABINETS.forEach((c, index) => {
    const inFront = (p.x - c.x) * Math.sin(c.heading) + (p.z - c.z) * Math.cos(c.heading);
    if (!s.opened[index] && inFront > 0.2) consider(c.x, c.y, c.z, { kind: 'cabinet', index });
  });
  consider(GATE.x, GATE.y, GATE.z, { kind: 'gate', locked: !p.hasMedicine }, 1.6);
  return best;
}
