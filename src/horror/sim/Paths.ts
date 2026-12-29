import { Navigator } from '../../inspector/Navigator';
import { Train } from '../../train/Train';
import type { Obstacle } from '../../world/obstacles';

const CELL = 0.4;
const KEEP = 90;
/** Measuring a route floods the whole platform, so only a few are done per step. */
const PER_STEP = 4;

/** Walking directions to anywhere on the platform. Routes to the same place are shared and kept. */
export class Paths {
  private readonly map = new Navigator();
  private readonly known = new Map<string, Navigator>();
  /** On the platform the train's doors are never a way anywhere. */
  private readonly noTrain = new Train();
  private left = PER_STEP;

  constructor(obstacles: readonly Obstacle[]) {
    this.map.setObstacles(obstacles);
  }

  newStep(): void {
    this.left = PER_STEP;
  }

  /** Where to head next on the way from (x, z) to a destination. Null: ask again next step. */
  next(x: number, z: number, toX: number, toZ: number): { x: number; z: number } | null {
    const key = `${Math.round(toX / CELL)},${Math.round(toZ / CELL)}`;
    let route = this.known.get(key);
    if (route) {
      // Most recently used last.
      this.known.delete(key);
    } else {
      if (this.left <= 0) return null;
      this.left--;
      if (this.known.size >= KEEP) {
        const oldest = this.known.keys().next().value!;
        route = this.known.get(oldest)!;
        this.known.delete(oldest);
      } else {
        route = new Navigator();
        route.shareMap(this.map);
      }
      route.aimAt(toX, toZ, this.noTrain, []);
    }
    this.known.set(key, route);
    return route.waypoint(x, z, this.noTrain);
  }
}
