import { CONFIG } from '../config';
import type { Rng } from '../core/math';
import type { Train } from '../train/Train';
import { DOOR_Z, EDGE_X, ESCALATOR_FOOT, INNER_X, THRESHOLD_X } from '../world/layout';
import type { Passenger } from './Passenger';
import type { TrainSpace } from './TrainSpace';

export interface CrowdContext {
  train: Train;
  space: TrainSpace;
  rng: Rng;
}

/** Decides where a passenger wants to be. Stateless: memory lives on the passenger. */
export interface Behaviour {
  update(p: Passenger, ctx: CrowdContext, dt: number): void;
}

const LANE = 3;
const END = CONFIG.layout.platformHalfLength;

/** Waits by a door and boards as soon as it opens. Tries another door if theirs is full. */
export const boarder: Behaviour = {
  update(p, ctx, dt) {
    p.surging = false;
    if (p.x >= THRESHOLD_X) {
      if (p.slot) p.goTo(p.slot.x, p.slot.z);
      return;
    }
    const doorZ = DOOR_Z[p.door]!;

    if (!ctx.train.boardingAllowed) {
      p.goTo(EDGE_X - p.waitBack, doorZ + p.waitSide);
      return;
    }
    if (p.delay > 0) {
      p.delay -= dt;
      return;
    }

    if (!p.slot) {
      p.slot = ctx.rng.next() < CONFIG.crowd.doorHuggers ? ctx.space.claimNearDoor(p.door) : ctx.space.claim(p.door);
      if (!p.slot) {
        // Full: crowd the doorway for a moment, then look for room further along.
        p.goTo(EDGE_X - 0.05, doorZ + (p.waitSide < 0 ? -0.33 : 0.33));
        p.patience -= dt;
        if (p.patience <= 0) {
          p.patience = ctx.rng.range(...CONFIG.crowd.retargetAfter);
          p.door = ctx.space.nearestWithRoom(p.door);
        }
        return;
      }
    }

    const lined = Math.abs(p.z - doorZ) < 0.4;
    p.surging = lined && p.x > EDGE_X - 1.1;
    if (p.surging) p.goTo(INNER_X + 0.5, doorZ);
    else p.goTo(EDGE_X - 0.55, doorZ + Math.sign(p.z - doorZ) * 0.2);
  },
};

/** Comes down the escalator, then behaves like anyone else waiting for the train. */
export const latecomer: Behaviour = {
  update(p, ctx, dt) {
    p.riding = p.z < ESCALATOR_FOOT;
    if (p.z < -END + 0.6) {
      // Keep to one step until the landing.
      p.goTo(p.riding ? p.laneX : p.laneX * 0.8, -END + 1.4, p.riding ? CONFIG.layout.escalator.speed : p.maxSpeed);
      return;
    }
    boarder.update(p, ctx, dt);
  },
};

/** Drifts along the platform, pausing now and then. */
export const wanderer: Behaviour = {
  update(p, ctx, dt) {
    if (p.distanceTo(p.goalX, p.goalZ) > 0.4) {
      p.delay = ctx.rng.range(1, 5);
      return;
    }
    p.delay -= dt;
    if (p.delay <= 0) {
      p.goTo(ctx.rng.range(-LANE, LANE), ctx.rng.range(-END + 6, END - 6), p.maxSpeed * 0.75);
    }
  },
};
