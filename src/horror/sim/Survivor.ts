import { clamp, lerp } from '../../core/math';
import { Runner } from '../../player/Runner';
import { HORROR } from '../tuning';
import type { HorrorControls } from './HorrorControls';
import { START } from './station';

const P = HORROR.player;

/** The player: an ordinary person with a torch, two bottles and three bullets. */
export class Survivor extends Runner {
  /** Camera direction: 0 looks along -z, as in the chase. */
  yaw = Math.PI;
  pitch = 0;
  light = false;
  /** Seconds of running left. */
  breath: number = P.breath.seconds;
  running = false;
  /** Wants to walk or run right now. Being pushed does not count. */
  moving = false;
  bottles: number = HORROR.bottles.count;
  bullets: number = HORROR.pistol.bullets;
  /** 0..1, how far the pistol is raised. */
  raised = 0;
  sinceShot = Infinity;
  escapes: number = HORROR.grab.escapes;
  /** Seconds during which nobody can take hold. */
  immunity = 0;
  hasMedicine = false;
  private sinceRun = Infinity;

  constructor() {
    super(P.radius, P.mass);
    this.reset();
  }

  reset(): void {
    this.place(START.x, START.z, START.heading);
    this.yaw = Math.PI + START.heading;
    this.pitch = 0;
    this.light = this.running = this.moving = this.hasMedicine = false;
    this.breath = P.breath.seconds;
    this.bottles = HORROR.bottles.count;
    this.bullets = HORROR.pistol.bullets;
    this.raised = this.immunity = 0;
    this.escapes = HORROR.grab.escapes;
    this.sinceShot = this.sinceRun = Infinity;
  }

  /** Unit vector of the camera and the torch beam. */
  get gaze(): { x: number; y: number; z: number } {
    const c = Math.cos(this.pitch);
    return { x: -Math.sin(this.yaw) * c, y: Math.sin(this.pitch), z: -Math.cos(this.yaw) * c };
  }

  look(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, -P.maxPitch, P.maxPitch);
  }

  move(dt: number, c: HorrorControls, canMove: boolean): void {
    this.remember();
    this.sinceShot += dt;
    this.immunity = Math.max(0, this.immunity - dt);
    const wantsAim = c.aim && canMove;
    this.raised = clamp(this.raised + (wantsAim ? dt : -dt) / HORROR.pistol.raiseTime, 0, 1);

    const len = Math.min(1, Math.hypot(c.moveX, c.moveY));
    this.moving = canMove && len > 0.05;
    const B = P.breath;
    this.running = this.moving && c.run && !wantsAim && this.breath > (this.running ? 0 : B.toStart);
    if (this.running) {
      this.breath = Math.max(0, this.breath - dt);
      this.sinceRun = 0;
    } else {
      this.sinceRun += dt;
      if (this.sinceRun > B.regenDelay) this.breath = Math.min(B.seconds, this.breath + B.regen * dt);
    }

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const mx = this.moving ? c.moveX : 0;
    const my = this.moving ? c.moveY : 0;
    const top = this.running ? P.runSpeed : lerp(P.walkSpeed, P.aimSpeed, this.raised);
    this.drive(dt, fx * my - fz * mx, fz * my + fx * mx, top, P.acceleration);
    this.advance(dt);
    this.heading = Math.atan2(fx, fz);
  }

  /** Speed at which the player is choosing to go towards a point. */
  approaching(x: number, z: number): number {
    const dx = x - this.x;
    const dz = z - this.z;
    const d = Math.hypot(dx, dz) || 1;
    return this.moving ? (this.wishX * dx + this.wishZ * dz) / d : 0;
  }
}
