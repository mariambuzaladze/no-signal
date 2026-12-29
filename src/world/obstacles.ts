import { CONFIG } from '../config';
import { DOOR_COUNT, DOOR_Z, FAR_X, INNER_X } from './layout';

export type ObstacleKind = 'pillar' | 'kiosk' | 'barrier' | 'bench' | 'suitcases' | 'seat' | 'hoarding' | 'crate' | 'booth' | 'cabinet' | 'gate';

/** A solid box standing on the floor. Vaultable ones are low enough for the player to hop over. */
export interface Obstacle {
  readonly kind: ObstacleKind;
  readonly x: number;
  readonly z: number;
  /** Half sizes. */
  readonly hx: number;
  readonly hz: number;
  readonly height: number;
  readonly vaultable: boolean;
}

/** Seats along both walls of the cars, matching TrainView. They leave an aisle down the middle. */
export const TRAIN_SEATS: readonly Obstacle[] = trainSeats();

function trainSeats(): Obstacle[] {
  const T = CONFIG.train;
  const out: Obstacle[] = [];
  const add = (z: number, length: number): void => {
    for (const x of [INNER_X + 0.18, FAR_X - 0.18]) {
      out.push({ kind: 'seat', x, z, hx: 0.18, hz: length / 2, height: 1, vaultable: false });
    }
  };
  const half = T.carLength / 2 - 0.22;
  for (let first = 0; first < DOOR_COUNT; first += T.doorsPerCar) {
    const last = first + T.doorsPerCar - 1;
    const centre = (DOOR_Z[first]! + DOOR_Z[last]!) / 2;
    for (let d = first; d < last; d++) add((DOOR_Z[d]! + DOOR_Z[d + 1]!) / 2, T.doorSpacing - T.doorWidth - 0.7);
    const end = half - (DOOR_Z[last]! - centre) - T.doorWidth / 2 - 0.5;
    add(DOOR_Z[first]! - (T.doorWidth / 2 + 0.35 + end / 2), end);
    add(DOOR_Z[last]! + T.doorWidth / 2 + 0.35 + end / 2, end);
  }
  return out;
}

/**
 * Where a straight line from (x, z) along the unit vector (dx, dz) enters and leaves the box
 * grown by `r`, in metres along the line. Null when it misses.
 */
export function crossing(
  o: Obstacle, x: number, z: number, dx: number, dz: number, r: number,
): { enter: number; exit: number } | null {
  let enter = -Infinity;
  let exit = Infinity;
  for (const [p, d, c, h] of [[x, dx, o.x, o.hx + r], [z, dz, o.z, o.hz + r]] as const) {
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(p - c) >= h) return null;
      continue;
    }
    const a = (c - h - p) / d;
    const b = (c + h - p) / d;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
  }
  return enter < exit ? { enter, exit } : null;
}
