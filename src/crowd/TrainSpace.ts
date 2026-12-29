import { CONFIG } from '../config';
import type { Rng } from '../core/math';
import { DOOR_Z, FAR_X, INNER_X } from '../world/layout';

export interface Slot {
  x: number;
  z: number;
}

/** Standing room around each door. The train arrives empty; doors fill up as people board. */
export class TrainSpace {
  private free: Slot[][] = [];

  reset(rng: Rng): void {
    this.free = DOOR_Z.map((doorZ, i) => {
      const slots: Slot[] = [];
      for (let ix = 0; ix < 4; ix++) {
        for (let iz = -4; iz <= 4; iz++) {
          // Beside the doors people can stand by the walls; further along, they stand against the
          // seats and leave the middle of the aisle passable.
          const byDoor = Math.abs(iz) < 2;
          if (!byDoor && (ix === 1 || ix === 2)) continue;
          const margin = byDoor ? 0.36 : 0.66;
          slots.push({
            x: INNER_X + margin + (ix / 3) * (FAR_X - INNER_X - margin * 2) + rng.range(-0.05, 0.05),
            z: doorZ + iz * 0.62 + rng.range(-0.06, 0.06),
          });
        }
      }
      // People bunch up near the doors, so the places that exist are mostly the near ones.
      // Boarders claim the deepest first (from the end of the list).
      const depth = new Map(slots.map((s) => [s, s.x - INNER_X + Math.abs(s.z - doorZ) + rng.range(0, 0.7)]));
      slots.sort((a, b) => depth.get(a)! - depth.get(b)!);
      return slots.slice(0, CONFIG.crowd.capacityPerDoor[i] ?? 10);
    });
  }

  claim(door: number): Slot | null {
    return this.free[door]?.pop() ?? null;
  }

  /** The free place closest to the door, where people tend to stop. */
  claimNearDoor(door: number): Slot | null {
    return this.free[door]?.shift() ?? null;
  }

  hasRoom(door: number): boolean {
    return (this.free[door]?.length ?? 0) > 0;
  }

  nearestWithRoom(door: number): number {
    for (let d = 1; d < this.free.length; d++) {
      if (this.hasRoom(door + d)) return door + d;
      if (this.hasRoom(door - d)) return door - d;
    }
    return door;
  }
}
