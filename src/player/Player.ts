import type { Body } from '../collision/Collision';
import { CONFIG } from '../config';
import { clamp, lerp } from '../core/math';
import type { Controls } from '../input/Controls';

const P = CONFIG.player;

export type ShoveResult = 'none' | 'done' | 'denied';

export class Player implements Body {
  x = 0;
  z = 0;
  prevX = 0;
  prevZ = 0;
  vx = 0;
  vz = 0;
  /** yaw 0 looks along -z. */
  yaw = 0;
  pitch = 0;
  radius: number = P.radius;
  invMass = 1 / P.mass;
  readonly usesEscalator = false;

  stamina: number = P.stamina.max;
  shoveCooldown = 0;
  lunge = 0;
  sprinting = false;
  /** 0..1, how hard the player is squeezing through a jam. */
  squeeze = 0;
  walked = 0;
  /** People pressing against the player from ahead, set by the collision step. */
  pressedBy = 0;
  private lungeX = 0;
  private lungeZ = 0;
  private wishX = 0;
  private wishZ = 0;
  private sinceEffort = 0;
  private blockedTime = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.x = this.prevX = P.startX;
    this.z = this.prevZ = P.startZ;
    this.vx = this.vz = 0;
    this.yaw = Math.PI;
    this.pitch = 0;
    this.radius = P.radius;
    this.invMass = 1 / P.mass;
    this.stamina = P.stamina.max;
    this.shoveCooldown = this.lunge = this.squeeze = this.walked = this.pressedBy = 0;
    this.sinceEffort = this.blockedTime = 0;
    this.sprinting = false;
  }

  get forwardX(): number {
    return -Math.sin(this.yaw);
  }
  get forwardZ(): number {
    return -Math.cos(this.yaw);
  }
  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  look(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, -P.maxPitch, P.maxPitch);
  }

  tryShove(): ShoveResult {
    const S = P.shove;
    if (this.shoveCooldown > 0) return 'none';
    if (this.stamina < S.cost) return 'denied';
    this.stamina -= S.cost;
    this.sinceEffort = 0;
    this.shoveCooldown = S.cooldown;
    this.lunge = S.lungeTime;
    this.lungeX = this.forwardX;
    this.lungeZ = this.forwardZ;
    return 'done';
  }

  /** Turn intent into velocity and a tentative position. Collisions follow. */
  move(dt: number, c: Controls, enabled: boolean): void {
    this.prevX = this.x;
    this.prevZ = this.z;
    this.shoveCooldown = Math.max(0, this.shoveCooldown - dt);
    this.sinceEffort += dt;

    let mx = enabled ? c.moveX : 0;
    let my = enabled ? c.moveY : 0;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    const moving = len > 0.05;

    const S = P.stamina;
    const wantsSprint = enabled && c.sprint && moving && my > 0.1;
    this.sprinting = wantsSprint && this.stamina > (this.sprinting ? 0 : S.minToStartSprint);
    if (this.sprinting) {
      this.stamina = Math.max(0, this.stamina - S.sprintDrain * dt);
      this.sinceEffort = 0;
    } else if (this.sinceEffort > S.regenDelay) {
      this.stamina = Math.min(S.max, this.stamina + S.regen * dt);
    }

    const fx = this.forwardX;
    const fz = this.forwardZ;
    const D = P.crowdDrag;
    const wade = lerp(Math.max(D.floor, D.perPerson ** this.pressedBy), Math.max(D.whenSqueezing, D.perPerson ** this.pressedBy), this.squeeze);
    const top = (this.sprinting ? P.sprintSpeed : P.walkSpeed) * wade;
    this.wishX = (fx * my - fz * mx) * top;
    this.wishZ = (fz * my + fx * mx) * top;

    if (this.lunge > 0) {
      const k = this.lunge / P.shove.lungeTime;
      const v = lerp(P.walkSpeed, P.shove.lungeSpeed, k);
      this.vx = this.lungeX * v;
      this.vz = this.lungeZ * v;
      this.lunge = Math.max(0, this.lunge - dt);
    } else {
      const ax = this.wishX - this.vx;
      const az = this.wishZ - this.vz;
      const gap = Math.hypot(ax, az);
      const maxDv = (moving ? P.acceleration : P.deceleration) * dt;
      const k = gap > maxDv ? maxDv / gap : 1;
      this.vx += ax * k;
      this.vz += az * k;
    }
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    const boost =
      (1 + this.squeeze * (P.squeeze.massBoost - 1)) * (this.lunge > 0 ? P.shove.massBoost : 1);
    this.invMass = 1 / (P.mass * boost);
    this.radius = lerp(P.radius, P.squeeze.minRadius, this.squeeze);
  }

  /** Is this point on the side the player is trying to move towards? */
  isAhead(x: number, z: number): boolean {
    return (x - this.x) * this.wishX + (z - this.z) * this.wishZ > 0;
  }

  /** After collisions: measure real progress, feed it back into speed and squeeze. */
  settle(dt: number): void {
    const ax = (this.x - this.prevX) / dt;
    const az = (this.z - this.prevZ) / dt;
    const actual = Math.hypot(ax, az);
    this.walked += actual * dt;
    if (this.lunge <= 0) {
      this.vx = lerp(this.vx, ax, 0.3);
      this.vz = lerp(this.vz, az, 0.3);
    }
    const wish = Math.hypot(this.wishX, this.wishZ);
    const progress = wish > 0.3 ? (ax * this.wishX + az * this.wishZ) / (wish * wish) : 1;
    const Q = P.squeeze;
    this.blockedTime = progress < 0.35 ? this.blockedTime + dt : Math.max(0, this.blockedTime - dt * 2);
    const rate = this.blockedTime > Q.delay ? dt / Q.buildTime : -dt / Q.releaseTime;
    this.squeeze = clamp(this.squeeze + rate, 0, 1);
  }
}
