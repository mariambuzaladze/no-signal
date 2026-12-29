import { clearLine } from '../collision/Collision';
import { CONFIG } from '../config';
import { clamp, lerp } from '../core/math';
import type { Controls } from '../input/Controls';
import type { Train } from '../train/Train';
import { crossing, type Obstacle } from '../world/obstacles';
import { Runner } from './Runner';

const P = CONFIG.player;

interface Vault {
  over: Obstacle;
  fromX: number;
  fromZ: number;
  dirX: number;
  dirZ: number;
  length: number;
  done: number;
}

export class Player extends Runner {
  /** Camera direction: 0 looks along -z. Movement is relative to it; the body turns by itself. */
  yaw = 0;
  pitch = 0;

  stamina: number = P.stamina.max;
  escapesLeft: number = P.breakFree.uses;
  sprinting = false;
  bargeCooldown = 0;
  vaultCooldown = 0;
  /** In the inspector's grip. */
  held = false;
  /** Height above the floor, during a vault. */
  lift = 0;
  /** Seconds left of a barge. */
  lunge = 0;
  /** Direction of movement, or of the body when standing. Unit vector. */
  dirX = 0;
  dirZ = 1;
  /** 0..1, how far the stick is pushed. */
  private push = 0;
  private wantsSprint = false;
  private lungeX = 0;
  private lungeZ = 0;
  private sinceEffort = 0;
  private vault: Vault | null = null;

  constructor() {
    super(P.radius, P.mass);
    this.reset();
  }

  reset(): void {
    this.place(P.startX, P.startZ, 0);
    this.yaw = Math.PI;
    this.pitch = 0;
    this.stamina = P.stamina.max;
    this.escapesLeft = P.breakFree.uses;
    this.sprinting = this.held = this.wantsSprint = false;
    this.bargeCooldown = this.vaultCooldown = this.lift = this.lunge = this.push = this.sinceEffort = 0;
    this.dirX = 0;
    this.dirZ = 1;
    this.vault = null;
  }

  get forwardX(): number {
    return -Math.sin(this.yaw);
  }
  get forwardZ(): number {
    return -Math.cos(this.yaw);
  }
  get moving(): boolean {
    return this.push > 0.05;
  }
  /** The obstacle being hopped over: it does not block. */
  get vaulting(): Obstacle | null {
    return this.vault?.over ?? null;
  }

  look(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, -P.maxPitch, P.maxPitch);
  }

  /** Read intent and turn it into a direction in the world. */
  aim(c: Controls, enabled: boolean): void {
    const mx = enabled ? c.moveX : 0;
    const my = enabled ? c.moveY : 0;
    const len = Math.hypot(mx, my);
    this.push = Math.min(1, len);
    this.wantsSprint = enabled && c.sprint;
    if (this.moving) {
      this.dirX = (this.forwardX * my - this.forwardZ * mx) / len;
      this.dirZ = (this.forwardZ * my + this.forwardX * mx) / len;
    } else {
      this.dirX = Math.sin(this.heading);
      this.dirZ = Math.cos(this.heading);
    }
  }

  private spend(cost: number): void {
    this.stamina = Math.max(0, this.stamina - cost);
    this.sinceEffort = 0;
  }

  startBarge(): void {
    this.spend(P.barge.cost);
    this.bargeCooldown = P.barge.cooldown;
    this.lunge = P.barge.lungeTime;
    this.lungeX = this.dirX;
    this.lungeZ = this.dirZ;
  }

  breakFree(): void {
    this.escapesLeft--;
    this.spend(P.breakFree.cost);
    this.held = false;
    this.vx = this.dirX * P.breakFree.speed;
    this.vz = this.dirZ * P.breakFree.speed;
  }

  /** A low obstacle right ahead with a free place to land behind it. */
  findVault(obstacles: readonly Obstacle[], train: Train): Vault | null {
    if (this.vault || this.held || this.vaultCooldown > 0) return null;
    const V = P.vault;
    for (const o of obstacles) {
      if (!o.vaultable) continue;
      const c = crossing(o, this.x, this.z, this.dirX, this.dirZ, P.radius);
      if (!c || c.exit <= 0 || c.enter > V.reach || c.exit - Math.max(0, c.enter) > V.maxLength) continue;
      const length = c.exit + 0.05;
      const toX = this.x + this.dirX * length;
      const toZ = this.z + this.dirZ * length;
      const L = CONFIG.layout;
      if (Math.abs(toX) > L.platformHalfWidth - P.radius || Math.abs(toZ) > L.platformHalfLength - P.radius) continue;
      if (!clearLine(this.x, this.z, toX, toZ, P.radius, train, obstacles, o)) continue;
      return { over: o, fromX: this.x, fromZ: this.z, dirX: this.dirX, dirZ: this.dirZ, length, done: 0 };
    }
    return null;
  }

  startVault(v: Vault): void {
    this.spend(P.vault.cost);
    this.vaultCooldown = P.vault.cooldown;
    this.vault = v;
    this.lunge = 0;
  }

  /** Turn intent into velocity and a tentative position. */
  move(dt: number): void {
    this.remember();
    this.bargeCooldown = Math.max(0, this.bargeCooldown - dt);
    this.vaultCooldown = Math.max(0, this.vaultCooldown - dt);
    this.updateStamina(dt);

    const v = this.vault;
    if (v) {
      v.done = Math.min(v.length, v.done + P.vault.speed * dt);
      const k = v.done / v.length;
      this.x = v.fromX + v.dirX * v.done;
      this.z = v.fromZ + v.dirZ * v.done;
      this.vx = v.dirX * P.vault.speed;
      this.vz = v.dirZ * P.vault.speed;
      this.lift = k < 1 ? Math.sin(k * Math.PI) * P.vault.height : 0;
      this.turn(dt, v.dirX, v.dirZ, P.turnRate);
      if (k >= 1) this.vault = null;
      return;
    }

    const top = (this.sprinting ? P.sprintSpeed : P.walkSpeed) * (this.held ? CONFIG.inspector.heldSpeed : 1);
    if (this.lunge > 0) {
      const speed = lerp(P.walkSpeed, P.barge.lungeSpeed, Math.min(1, (this.lunge / P.barge.lungeTime) * 1.6));
      this.drive(dt, this.lungeX, this.lungeZ, top, 0);
      this.vx = this.lungeX * speed;
      this.vz = this.lungeZ * speed;
      this.advance(dt, P.barge.massBoost);
      this.lunge = Math.max(0, this.lunge - dt);
    } else {
      this.drive(dt, this.dirX * this.push, this.dirZ * this.push, top, this.moving ? P.acceleration : P.deceleration);
      this.advance(dt);
    }
    if (this.moving) this.turn(dt, this.dirX, this.dirZ, P.turnRate);
  }

  private updateStamina(dt: number): void {
    const S = P.stamina;
    this.sinceEffort += dt;
    this.sprinting =
      this.wantsSprint && this.moving && !this.held && this.stamina > (this.sprinting ? 0 : S.minToStartSprint);
    if (this.sprinting) this.spend(S.sprintDrain * dt);
    else if (this.sinceEffort > S.regenDelay) this.stamina = Math.min(S.max, this.stamina + S.regen * dt);
  }

  override settle(dt: number): void {
    super.settle(dt, this.lunge > 0 || this.vault !== null);
  }
}
