import { clearLine } from '../collision/Collision';
import { CONFIG } from '../config';
import type { Train } from '../train/Train';
import { DOOR_Z, EDGE_X, FAR_X, INNER_X, nearestDoor } from '../world/layout';
import { TRAIN_SEATS, type Obstacle } from '../world/obstacles';

const CELL = 0.4;
const X0 = -4.6;
const NX = Math.round((FAR_X - X0) / CELL);
const HALF_Z = Math.floor((CONFIG.layout.platformHalfLength - 0.3) / CELL);
const NZ = HALF_Z * 2 + 1;
const R = CONFIG.inspector.radius;
const HALF_DOOR = CONFIG.train.doorWidth / 2;

const enum Cell { Free, Blocked, Doorway }

const NEIGHBOURS: readonly (readonly [number, number, number])[] = [
  [1, 0, CELL], [-1, 0, CELL], [0, 1, CELL], [0, -1, CELL],
  [1, 1, CELL * Math.SQRT2], [1, -1, CELL * Math.SQRT2], [-1, 1, CELL * Math.SQRT2], [-1, -1, CELL * Math.SQRT2],
];

const cellX = (i: number): number => X0 + (i % NX) * CELL;
const cellZ = (i: number): number => (Math.floor(i / NX) - HALF_Z) * CELL;

/**
 * Route finding on a grid over the platform and the cars. `aimAt` measures the walking distance
 * from a target to every cell; `waypoint` then leads from anywhere towards it.
 */
export class Navigator {
  private readonly kind = new Uint8Array(NX * NZ);
  private readonly cost = new Float64Array(NX * NZ);
  private readonly dist = new Float64Array(NX * NZ).fill(Infinity);
  private obstacles: readonly Obstacle[] = [];
  /** Binary heap of cells ordered by `key`. */
  private readonly heap: number[] = [];
  private readonly key: number[] = [];

  setObstacles(obstacles: readonly Obstacle[]): void {
    this.obstacles = obstacles;
    this.dist.fill(Infinity);
    for (let i = 0; i < this.kind.length; i++) {
      const x = cellX(i);
      const z = cellZ(i);
      const solid = (o: Obstacle): boolean => {
        const dx = Math.max(0, Math.abs(x - o.x) - o.hx);
        const dz = Math.max(0, Math.abs(z - o.z) - o.hz);
        return Math.hypot(dx, dz) < R - 0.01;
      };
      if (x > EDGE_X - R && x < INNER_X + R) {
        this.kind[i] = Math.abs(z - DOOR_Z[nearestDoor(z)]!) <= HALF_DOOR - R + 0.01 ? Cell.Doorway : Cell.Blocked;
      } else if (x >= INNER_X + R) {
        const halfCar = CONFIG.train.carLength / 2;
        const toEnd = halfCar - Math.abs((((z + halfCar * CONFIG.train.cars) % (halfCar * 2)) + halfCar * 2) % (halfCar * 2) - halfCar);
        const beyond = Math.abs(z) > halfCar * CONFIG.train.cars - 0.25 - R;
        this.kind[i] = beyond || toEnd < 0.25 + R || TRAIN_SEATS.some(solid) ? Cell.Blocked : Cell.Free;
      } else this.kind[i] = obstacles.some(solid) ? Cell.Blocked : Cell.Free;
    }
  }

  /** Take over another navigator's map instead of measuring it again. */
  shareMap(from: Navigator): void {
    this.obstacles = from.obstacles;
    this.kind.set(from.kind);
    this.dist.fill(Infinity);
  }

  /** People standing about make a cell more expensive, so routes bend towards the gaps. */
  aimAt(x: number, z: number, train: Train, people: readonly { x: number; z: number; active: boolean }[]): void {
    const { cost, dist, kind } = this;
    cost.fill(0);
    for (const p of people) {
      if (!p.active) continue;
      const cx = Math.round((p.x - X0) / CELL);
      const cz = Math.round(p.z / CELL) + HALF_Z;
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
        if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
        const c = j * NX + i;
        if (Math.hypot(cellX(c) - p.x, cellZ(c) - p.z) < 0.5) cost[c]! += CONFIG.inspector.crowdCost;
      }
    }

    dist.fill(Infinity);
    this.heap.length = this.key.length = 0;
    const start = this.nearestCell(x, z);
    if (start < 0) return;
    dist[start] = 0;
    this.push(start, 0);
    const doorway = train.passable ? HALF_DOOR * train.openness - R + 0.02 : -1;
    while (this.heap.length > 0) {
      const at = this.pop();
      if (at.key > dist[at.cell]!) continue;
      const cx = at.cell % NX;
      const cz = Math.floor(at.cell / NX);
      for (const [dx, dz, step] of NEIGHBOURS) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= NX || nz >= NZ) continue;
        const n = nz * NX + nx;
        const k = kind[n];
        if (k === Cell.Blocked) continue;
        if (k === Cell.Doorway) {
          const zz = cellZ(n);
          if (!train.opens(nearestDoor(zz)) || Math.abs(zz - DOOR_Z[nearestDoor(zz)]!) > doorway) continue;
        }
        // No squeezing diagonally past a corner.
        if (dx !== 0 && dz !== 0 && (kind[cz * NX + nx] === Cell.Blocked || kind[nz * NX + cx] === Cell.Blocked)) continue;
        const d = at.key + step + cost[n]!;
        if (d < dist[n]!) {
          dist[n] = d;
          this.push(n, d);
        }
      }
    }
  }

  /** Walking distance to the target, counting the crowd. Infinity when there is no way. */
  distance(x: number, z: number): number {
    const c = this.nearestCell(x, z, true);
    return c < 0 ? Infinity : this.dist[c]!;
  }

  /** The furthest point along the route that can be reached in a straight line. Null: no way. */
  waypoint(x: number, z: number, train: Train): { x: number; z: number } | null {
    let cell = this.nearestCell(x, z, true);
    if (cell < 0 || this.dist[cell] === Infinity) return null;
    let best = { x: cellX(cell), z: cellZ(cell) };
    const steps = Math.ceil(CONFIG.inspector.lookAhead / CELL);
    for (let s = 0; s < steps && this.dist[cell]! > 0; s++) {
      let next = cell;
      const cx = cell % NX;
      const cz = Math.floor(cell / NX);
      for (const [dx, dz] of NEIGHBOURS) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= NX || nz >= NZ) continue;
        if (dx !== 0 && dz !== 0 && (this.dist[cz * NX + nx] === Infinity || this.dist[nz * NX + cx] === Infinity)) continue;
        if (this.dist[nz * NX + nx]! < this.dist[next]!) next = nz * NX + nx;
      }
      if (next === cell) break;
      cell = next;
      const p = { x: cellX(cell), z: cellZ(cell) };
      if (clearLine(x, z, p.x, p.z, R, train, this.obstacles)) best = p;
      else if (s > 1) break;
    }
    return best;
  }

  /** Closest usable cell; bodies pressed against a wall can be nearest to a blocked one. */
  private nearestCell(x: number, z: number, reached = false): number {
    const cx = Math.round((x - X0) / CELL);
    const cz = Math.round(z / CELL) + HALF_Z;
    let best = -1;
    let bestD = Infinity;
    for (let j = Math.max(0, cz - 2); j <= Math.min(NZ - 1, cz + 2); j++) {
      for (let i = Math.max(0, cx - 2); i <= Math.min(NX - 1, cx + 2); i++) {
        const c = j * NX + i;
        if (this.kind[c] === Cell.Blocked || (reached && this.dist[c] === Infinity)) continue;
        // Never pick a cell on the other side of the train's wall.
        const aboard = x > (EDGE_X + INNER_X) / 2;
        if (this.kind[c] === Cell.Free && aboard !== cellX(c) > (EDGE_X + INNER_X) / 2) continue;
        const d = (cellX(c) - x) ** 2 + (cellZ(c) - z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
    }
    return best;
  }

  private push(cell: number, key: number): void {
    const { heap, key: keys } = this;
    let i = heap.length;
    heap.push(cell);
    keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p]! <= key) break;
      heap[i] = heap[p]!;
      keys[i] = keys[p]!;
      i = p;
    }
    heap[i] = cell;
    keys[i] = key;
  }

  private pop(): { cell: number; key: number } {
    const { heap, key: keys } = this;
    const out = { cell: heap[0]!, key: keys[0]! };
    const cell = heap.pop()!;
    const key = keys.pop()!;
    const n = heap.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1]! < keys[c]!) c++;
        if (keys[c]! >= key) break;
        heap[i] = heap[c]!;
        keys[i] = keys[c]!;
        i = c;
      }
      heap[i] = cell;
      keys[i] = key;
    }
    return out;
  }
}
