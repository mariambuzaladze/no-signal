import { CONFIG } from '../config';
import { clamp } from '../core/math';
import type { Train } from '../train/Train';
import {
  carCentre, DOOR_Z, EDGE_X, FAR_X, INNER_X, nearestDoor, THRESHOLD_X,
} from '../world/layout';

/** A circle on the floor plane. Players and passengers are both bodies. */
export interface Body {
  x: number;
  z: number;
  radius: number;
  invMass: number;
  /** Only passengers may be on the escalators behind the player's end. */
  usesEscalator: boolean;
}

export interface Pair<B extends Body> {
  a: B;
  b: B;
}

const L = CONFIG.layout;
const T = CONFIG.train;
const HALF_DOOR = T.doorWidth / 2;

/**
 * Broad phase: the platform is long and narrow, so sorting along z and sweeping
 * finds all close pairs cheaply. `list` stays nearly sorted between steps.
 */
export function findPairs<B extends Body>(list: B[], range: number, out: Pair<B>[]): number {
  for (let i = 1; i < list.length; i++) {
    const item = list[i]!;
    let j = i - 1;
    while (j >= 0 && list[j]!.z > item.z) {
      list[j + 1] = list[j]!;
      j--;
    }
    list[j + 1] = item;
  }
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]!;
      if (b.z - a.z > range) break;
      if (Math.abs(b.x - a.x) > range) continue;
      const p = out[n];
      if (p) {
        p.a = a;
        p.b = b;
      } else out[n] = { a, b };
      n++;
    }
  }
  return n;
}

/** Push two overlapping circles apart, the lighter one moving more. */
export function separate(
  a: Body, b: Body, maxCorrection: number, aInv = a.invMass, bInv = b.invMass,
): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const min = a.radius + b.radius;
  const d2 = dx * dx + dz * dz;
  if (d2 >= min * min) return false;
  const d = Math.sqrt(d2);
  const nx = d > 1e-5 ? dx / d : 1;
  const nz = d > 1e-5 ? dz / d : 0;
  const push = Math.min(min - d, maxCorrection) / (aInv + bInv);
  a.x -= nx * push * aInv;
  a.z -= nz * push * aInv;
  b.x += nx * push * bInv;
  b.z += nz * push * bInv;
  return true;
}

/** Keep a body out of walls, the tracks and the train's side. */
export function resolveStatic(b: Body, train: Train): void {
  const r = b.radius;

  if (b.x > EDGE_X - r) {
    const doorZ = DOOR_Z[nearestDoor(b.z)]!;
    const off = b.z - doorZ;
    if (train.passable && Math.abs(off) < HALF_DOOR) {
      // In a doorway: slide between the leaves, which narrow while closing.
      if (b.x < INNER_X + r) {
        const room = Math.max(0, HALF_DOOR * train.openness - r);
        // Ease round the jamb corners rather than snapping.
        const depth = Math.min(b.x - (EDGE_X - r), INNER_X + r - b.x) / r;
        const limit = depth >= 1 ? room : room + (1 - depth) * r;
        b.z = doorZ + clamp(off, -limit, limit);
      }
    } else if (b.x < THRESHOLD_X) {
      b.x = EDGE_X - r;
    } else {
      b.x = Math.max(b.x, INNER_X + r);
    }
  }

  if (b.x >= THRESHOLD_X) {
    b.x = Math.min(b.x, FAR_X - r);
    const c = carCentre(b.z);
    const half = T.carLength / 2 - 0.25 - r;
    b.z = clamp(b.z, c - half, c + half);
    return;
  }

  b.x = Math.max(b.x, -L.platformHalfWidth + r);

  const end = L.platformHalfLength;
  const E = L.escalator;
  if (b.usesEscalator && b.z < -end + r && Math.abs(b.x) < E.halfWidth) {
    b.x = clamp(b.x, -E.halfWidth + r, E.halfWidth - r);
    b.z = Math.max(b.z, -end - E.landing - E.run);
  } else {
    b.z = clamp(b.z, -end + r, end - r);
  }
}
