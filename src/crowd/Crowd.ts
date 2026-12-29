import type { Pair } from '../collision/Collision';
import { CONFIG } from '../config';
import { clamp, damp, lerpAngle, type Rng } from '../core/math';
import type { Player } from '../player/Player';
import type { Runner } from '../player/Runner';
import type { Train } from '../train/Train';
import { DOOR_COUNT, DOOR_Z, EDGE_X, ESCALATOR_FOOT, THRESHOLD_X } from '../world/layout';
import { crossing, type Obstacle } from '../world/obstacles';
import { dress, pickArchetype } from './archetypes';
import type { Arrangement } from './arrangements';
import { boarder, bystander, latecomer, type Behaviour, type CrowdContext } from './behaviours';
import { Passenger } from './Passenger';
import { TrainSpace } from './TrainSpace';

const C = CONFIG.crowd;

/** Waiting places around a door: [distance from the edge, offset from the door centre]. */
const WAIT_SPOTS: readonly (readonly [number, number])[] = [
  [0.48, -0.3], [0.5, 0.32], [0.85, 1.15], [0.85, -1.1], [1.35, 0.1], [1.4, -0.8], [1.45, 0.85],
  [1.95, -0.3], [2.0, 0.45], [2.05, 1.25], [2.1, -1.2],
];

export class Crowd {
  passengers: Passenger[] = [];
  private readonly space = new TrainSpace();
  private rng!: Rng;

  reset(rng: Rng, layout: Arrangement): void {
    this.rng = rng;
    this.space.reset(rng);
    this.passengers = [];

    for (let door = 0; door < DOOR_COUNT; door++) {
      const doorZ = DOOR_Z[door]!;
      for (let i = 0; i < layout.boardersPerDoor[door]!; i++) {
        const [back, side] = WAIT_SPOTS[i % WAIT_SPOTS.length]!;
        const waitBack = back + rng.range(-0.08, 0.12);
        const waitSide = side + rng.range(-0.12, 0.12);
        // Start loosely scattered, so the crowd visibly gathers as the train comes in.
        const p = this.spawn(
          boarder,
          EDGE_X - waitBack - rng.range(0, 0.5),
          doorZ + waitSide + rng.range(-0.5, 0.5),
          door,
        );
        p.waitBack = waitBack;
        p.waitSide = waitSide;
        // The front row moves the moment the doors open; those behind follow in turn.
        p.delay = i < 2 ? 0 : (i - 1) * C.boardDelayPerRank + rng.range(...C.boardDelay);
        p.patience = rng.range(...C.retargetAfter);
      }
    }
    // Spaced out along the two escalators that run down.
    const E = CONFIG.layout.escalator;
    for (let i = 0; i < layout.latecomers; i++) {
      const laneX = E.lanes[i % 2]!;
      const z = ESCALATOR_FOOT - 1 - (i / layout.latecomers) * (E.run - 2.5) - rng.range(0, 0.4);
      const p = this.spawn(latecomer, laneX, z, Math.floor(rng.range(0, C.latecomerDoors)));
      p.laneX = laneX;
      p.riding = true;
      p.heading = p.restHeading = 0;
      p.waitBack = rng.range(1.6, 2.6);
      p.waitSide = rng.range(-1.3, 1.3);
      p.patience = rng.range(...C.retargetAfter);
    }
    for (const [x, z] of layout.bystanders) {
      const p = this.spawn(bystander, x + rng.range(-0.08, 0.08), z + rng.range(-0.08, 0.08), 0);
      p.restHeading = p.heading = rng.range(-Math.PI, Math.PI);
    }
  }

  private spawn(behaviour: Behaviour, x: number, z: number, door: number): Passenger {
    const rng = this.rng;
    const type = pickArchetype(rng);
    const radius = rng.range(...type.radius);
    const p = new Passenger(
      this.passengers.length, type, dress(type, radius, rng), behaviour,
      x, z, radius, rng.range(...type.mass), rng.range(...type.speed),
    );
    p.door = door;
    p.restHeading = p.heading = Math.PI / 2 + rng.range(-0.5, 0.5);
    this.passengers.push(p);
    return p;
  }

  /** Behaviours, steering and tentative movement. `pairs` are neighbours from the last step. */
  move(
    dt: number, train: Train, runners: readonly Runner[], obstacles: readonly Obstacle[],
    pairs: readonly Pair<Passenger | Runner>[], pairCount: number,
  ): void {
    const ctx: CrowdContext = { train, space: this.space, rng: this.rng };
    for (const p of this.passengers) {
      p.steerX = p.steerZ = 0;
      if (!p.active) continue;
      if (p.standStill) bystander.update(p, ctx, dt);
      else p.behaviour.update(p, ctx, dt);
      if (p.x < THRESHOLD_X) this.walkAround(p, obstacles);
    }
    for (let i = 0; i < pairCount; i++) {
      const { a, b } = pairs[i]!;
      if (a instanceof Passenger) this.avoid(a, b);
      if (b instanceof Passenger) this.avoid(b, a);
    }
    for (const p of this.passengers) if (p.active) this.integrate(p, dt, runners);
  }

  /** Bend the path of someone walking towards an obstacle, so they do not press against it. */
  private walkAround(p: Passenger, obstacles: readonly Obstacle[]): void {
    const gx = p.goalX - p.x;
    const gz = p.goalZ - p.z;
    const far = Math.hypot(gx, gz);
    if (far < 0.4) return;
    for (const o of obstacles) {
      const c = crossing(o, p.x, p.z, gx / far, gz / far, p.radius + 0.05);
      if (!c || c.exit < 0 || c.enter > 1.2 || c.enter > far) continue;
      const side = (gx * (o.z - p.z) - gz * (o.x - p.x)) > 0 ? 1 : -1;
      p.steerX += (gz / far) * side * 1.4;
      p.steerZ -= (gx / far) * side * 1.4;
    }
  }

  /** Sidestep someone in the way, before touching them. */
  private avoid(p: Passenger, other: { x: number; z: number }): void {
    const dx = other.x - p.x;
    const dz = other.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > C.avoidRange || d < 1e-4) return;
    const speed = Math.hypot(p.vx, p.vz);
    if (speed < 0.25) return;
    const hx = p.vx / speed;
    const hz = p.vz / speed;
    if ((dx * hx + dz * hz) / d < 0.5) return;
    // Side the other person is on; step the opposite way, or right when dead ahead.
    const cross = hx * dz - hz * dx;
    const side = cross > 0.02 ? 1 : -1;
    const k = (1 - d / C.avoidRange) * C.avoidStrength * side;
    p.steerX += hz * k;
    p.steerZ -= hx * k;
  }

  private integrate(p: Passenger, dt: number, runners: readonly Runner[]): void {
    p.prevX = p.x;
    p.prevZ = p.z;

    if (p.stagger > 0) {
      p.stagger -= dt;
      const f = Math.exp(-C.staggerFriction * dt);
      p.vx *= f;
      p.vz *= f;
      p.invMass = 1 / p.mass;
    } else {
      // After being barged: back into the path first, then home.
      const closing = p.closing > 0;
      if (closing) p.closing -= dt;
      let wx = (closing ? p.closeX : p.goalX) - p.x;
      let wz = (closing ? p.closeZ : p.goalZ) - p.z;
      const dist = Math.hypot(wx, wz);
      const speed = dist < 0.1 ? 0 : Math.min(closing ? CONFIG.player.barge.closeSpeed : p.goalSpeed, dist * 2.5);
      const k = dist > 1e-4 ? speed / dist : 0;
      wx = wx * k + p.steerX * speed;
      wz = wz * k + p.steerZ * speed;
      const dodge = closing ? 0 : this.flinch(p, runners);
      if (dodge !== 0) {
        wx += this.dodgeX * dodge;
        wz += this.dodgeZ * dodge;
      }

      const top = Math.max(p.maxSpeed, closing ? CONFIG.player.barge.closeSpeed : 1.2);
      const len = Math.hypot(wx, wz);
      if (len > top) {
        wx *= top / len;
        wz *= top / len;
      }
      const a = damp(C.acceleration, dt);
      p.vx += (wx - p.vx) * a;
      p.vz += (wz - p.vz) * a;
      const standing = speed < 0.3 && dodge === 0;
      p.invMass = 1 / (p.mass * (p.surging ? C.surge : 1) * (standing ? C.bracedMassFactor : 1));
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
  }

  private dodgeX = 0;
  private dodgeZ = 0;
  /**
   * Quick people step out of the line of anyone running at them, and everybody gives way once
   * someone has been squeezing against them for a while, so nobody is trapped for good.
   * Returns the speed, 0 if they stay.
   */
  private flinch(p: Passenger, runners: readonly Runner[]): number {
    const F = C.flinch;
    for (const r of runners) {
      if (!r.active) continue;
      const rx = p.x - r.x;
      const rz = p.z - r.z;
      const d = Math.hypot(rx, rz);
      if (r.squeeze > F.pressedAt && d < p.radius + r.radius + 0.15 && r.isAhead(p.x, p.z)) {
        this.dodgeX = rx / (d || 1);
        this.dodgeZ = rz / (d || 1);
        return F.pressedSpeed;
      }
      if (p.maxSpeed < F.minMaxSpeed || r.speed < F.runnerSpeed) continue;
      const fx = r.vx / r.speed;
      const fz = r.vz / r.speed;
      if (d > F.range || rx * fx + rz * fz < d * 0.7) continue;
      const side = fx * rz - fz * rx > 0 ? 1 : -1;
      this.dodgeX = -fz * side;
      this.dodgeZ = fx * side;
      return F.speed;
    }
    return 0;
  }

  /** After collisions: derive real velocity and animation state. */
  settle(dt: number): void {
    for (const p of this.passengers) {
      if (!p.active) continue;
      const ax = (p.x - p.prevX) / dt;
      const az = (p.z - p.prevZ) / dt;
      p.vx = p.vx * 0.5 + ax * 0.5;
      p.vz = p.vz * 0.5 + az * 0.5;
      const v = Math.hypot(p.vx, p.vz);
      p.pace += ((p.riding ? 0 : v) - p.pace) * damp(10, dt);
      if (!p.riding) p.stride += v * dt;
      if (p.riding) p.restHeading = 0;
      else if (p.z > -CONFIG.layout.platformHalfLength + 1) p.restHeading ||= Math.PI / 2;
      let target = p.restHeading;
      if (p.stagger > 0) target = p.heading;
      else if (v > 0.45) target = Math.atan2(p.vx, p.vz);
      p.heading = lerpAngle(p.heading, target, damp(7, dt));
    }
  }

  /**
   * Knock people sideways out of the player's path. Once they regain balance they step back into
   * it, so whoever follows finds the gap closing.
   */
  barge(player: Player): Passenger[] {
    const B = CONFIG.player.barge;
    const fx = player.dirX;
    const fz = player.dirZ;
    const hit: Passenger[] = [];
    for (const p of this.passengers) {
      if (!p.active) continue;
      const rx = p.x - player.x;
      const rz = p.z - player.z;
      const d = Math.hypot(rx, rz);
      if (d > B.reach) continue;
      const along = rx * fx + rz * fz;
      if (d > 1e-4 && along / d < B.coneCos) continue;
      if (this.shielded(p, player)) continue;

      const lateral = fx * rz - fz * rx;
      const side = lateral >= 0 ? 1 : -1;
      let kx = -fz * side * 0.9 + fx * 0.35;
      let kz = fx * side * 0.9 + fz * 0.35;
      const n = Math.hypot(kx, kz);
      kx /= n;
      kz /= n;
      const power = B.impulse * (1 - 0.35 * (d / B.reach)) * clamp(72 / p.mass, 0.65, 1.3);
      p.vx += kx * power;
      p.vz += kz * power;
      p.stagger = B.stagger;
      p.staggerX = kx;
      p.staggerZ = kz;
      p.closing = B.closeTime;
      // A little to their own side of the line, so two people do not fight for one spot.
      p.closeX = player.x + fx * along - fz * side * 0.2;
      p.closeZ = player.z + fz * along + fx * side * 0.2;
      p.heading = Math.atan2(-rx, -rz);
      hit.push(p);
    }
    return hit;
  }

  /** The train's side shields people unless both are on the same side or in line with a door. */
  private shielded(p: Passenger, player: Player): boolean {
    if (p.x >= THRESHOLD_X === player.x >= THRESHOLD_X) return false;
    return !DOOR_Z.some((d) => Math.abs(d - player.z) < CONFIG.train.doorWidth / 2 + 0.3);
  }

  /** Is someone close enough, and enough in the way, to be worth barging? */
  inTheWay(player: Player): boolean {
    const B = CONFIG.player.barge;
    return this.passengers.some((p) => {
      if (!p.active || p.stagger > 0) return false;
      const rx = p.x - player.x;
      const rz = p.z - player.z;
      const along = rx * player.dirX + rz * player.dirZ;
      const aside = Math.abs(rx * player.dirZ - rz * player.dirX);
      return along > 0 && Math.hypot(rx, rz) < B.range && aside < p.radius + player.radius && !this.shielded(p, player);
    });
  }
}
