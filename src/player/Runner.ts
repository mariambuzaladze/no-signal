import type { Body } from '../collision/Collision';
import { CONFIG } from '../config';
import { clamp, damp, lerp, lerpAngle } from '../core/math';

const R = CONFIG.runner;

/**
 * What the player and the inspector have in common: a body that wants to go somewhere and is
 * slowed by people in the way. Sharing it keeps the crowd equally hard on both.
 */
export class Runner implements Body {
  x = 0;
  z = 0;
  prevX = 0;
  prevZ = 0;
  vx = 0;
  vz = 0;
  radius: number;
  invMass: number;
  readonly usesEscalator = false;
  active = true;

  /** Where the body faces: 0 is +z, matching passengers. */
  heading = 0;
  /** People pressing from ahead, set by the collision step. */
  pressedBy = 0;
  /** 0..1, how hard they are squeezing through a jam. */
  squeeze = 0;
  /** Metres covered on foot. */
  walked = 0;
  /** Smoothed speed, for animation. */
  pace = 0;
  protected wishX = 0;
  protected wishZ = 0;
  private blockedTime = 0;

  constructor(private readonly baseRadius: number, private readonly mass: number) {
    this.radius = baseRadius;
    this.invMass = 1 / mass;
  }

  protected place(x: number, z: number, heading: number): void {
    this.x = this.prevX = x;
    this.z = this.prevZ = z;
    this.vx = this.vz = this.wishX = this.wishZ = 0;
    this.heading = heading;
    this.pressedBy = this.squeeze = this.walked = this.pace = this.blockedTime = 0;
    this.radius = this.baseRadius;
    this.invMass = 1 / this.mass;
    this.active = true;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  protected remember(): void {
    this.prevX = this.x;
    this.prevZ = this.z;
  }

  /** Accelerate towards a direction (a unit vector or shorter), at most at `top` before the crowd's drag. */
  protected drive(dt: number, dirX: number, dirZ: number, top: number, acceleration: number): void {
    const D = R.crowdDrag;
    const drag = D.perPerson ** this.pressedBy;
    const wade = lerp(Math.max(D.floor, drag), Math.max(D.whenSqueezing, drag), this.squeeze);
    this.wishX = dirX * top * wade;
    this.wishZ = dirZ * top * wade;
    const ax = this.wishX - this.vx;
    const az = this.wishZ - this.vz;
    const gap = Math.hypot(ax, az);
    const maxDv = acceleration * dt;
    const k = gap > maxDv ? maxDv / gap : 1;
    this.vx += ax * k;
    this.vz += az * k;
  }

  /** Tentative position. Collisions follow. */
  protected advance(dt: number, massBoost = 1): void {
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.invMass = 1 / (this.mass * massBoost * (1 + this.squeeze * (R.squeeze.massBoost - 1)));
    this.radius = lerp(this.baseRadius, R.squeeze.minRadius, this.squeeze);
  }

  protected turn(dt: number, dirX: number, dirZ: number, rate: number): void {
    if (Math.hypot(dirX, dirZ) > 0.05) this.heading = lerpAngle(this.heading, Math.atan2(dirX, dirZ), damp(rate, dt));
  }

  /** Is this point on the side they are trying to move towards? */
  isAhead(x: number, z: number): boolean {
    return (x - this.x) * this.wishX + (z - this.z) * this.wishZ > 0;
  }

  /** After collisions: measure real progress, feed it back into speed and squeeze. */
  settle(dt: number, keepVelocity = false): void {
    const ax = (this.x - this.prevX) / dt;
    const az = (this.z - this.prevZ) / dt;
    const actual = Math.hypot(ax, az);
    this.walked += actual * dt;
    this.pace += (actual - this.pace) * damp(10, dt);
    if (!keepVelocity) {
      this.vx = lerp(this.vx, ax, 0.3);
      this.vz = lerp(this.vz, az, 0.3);
    }
    const wish = Math.hypot(this.wishX, this.wishZ);
    const progress = wish > 0.3 ? (ax * this.wishX + az * this.wishZ) / (wish * wish) : 1;
    const Q = R.squeeze;
    this.blockedTime = progress < 0.35 ? this.blockedTime + dt : Math.max(0, this.blockedTime - dt * 2);
    const rate = this.blockedTime > Q.delay ? dt / Q.buildTime : -dt / Q.releaseTime;
    this.squeeze = clamp(this.squeeze + rate, 0, 1);
  }
}
