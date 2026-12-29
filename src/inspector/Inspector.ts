import { clearLine } from '../collision/Collision';
import { CONFIG } from '../config';
import { clamp } from '../core/math';
import type { Passenger } from '../crowd/Passenger';
import type { Player } from '../player/Player';
import { Runner } from '../player/Runner';
import type { Train } from '../train/Train';
import type { Obstacle } from '../world/obstacles';
import { Navigator } from './Navigator';

const I = CONFIG.inspector;

/** `caught` is final. `recovering` covers both a missed grab and a player who tore loose. */
export type InspectorState = 'waiting' | 'chasing' | 'grabbing' | 'recovering' | 'caught';

export interface Surroundings {
  player: Player;
  train: Train;
  obstacles: readonly Obstacle[];
  people: readonly Passenger[];
}

/** Always knows where the player is, but has to walk there like anyone else. */
export class Inspector extends Runner {
  state: InspectorState = 'waiting';
  /** Seconds spent in the current state. */
  stateTime = 0;
  private stateLength = 0;
  private sincePath = 0;
  private readonly nav = new Navigator();
  private target: { x: number; z: number } | null = null;

  constructor() {
    super(I.radius, I.mass);
  }

  reset(player: Player, obstacles: readonly Obstacle[]): void {
    this.place(player.x, player.z - I.startGap, 0);
    this.nav.setObstacles(obstacles);
    this.target = null;
    this.sincePath = Infinity;
    this.enter('waiting', I.startDelay);
  }

  obstaclesChanged(obstacles: readonly Obstacle[]): void {
    this.nav.setObstacles(obstacles);
    this.sincePath = Infinity;
  }

  private enter(state: InspectorState, length = 0): void {
    this.state = state;
    this.stateTime = 0;
    this.stateLength = length;
  }

  /** The player tore loose. */
  shakeOff(): void {
    this.enter('recovering', I.recoverTime);
    this.vx = -Math.sin(this.heading) * 1.6;
    this.vz = -Math.cos(this.heading) * 1.6;
  }

  /** 0..1 while he is reaching for or holding the player. */
  get grip(): number {
    return this.state === 'caught' ? 1 : this.state === 'grabbing' ? clamp(this.stateTime / I.grabTime, 0, 1) : 0;
  }

  private reaches(s: Surroundings, distance: number): boolean {
    const { player } = s;
    return (
      Math.hypot(player.x - this.x, player.z - this.z) < distance &&
      !player.vaulting &&
      clearLine(this.x, this.z, player.x, player.z, 0.05, s.train, s.obstacles)
    );
  }

  /** Decide and move. Returns what happened, if anything. */
  move(dt: number, s: Surroundings, enabled: boolean): 'grab' | 'slip' | 'caught' | null {
    this.remember();
    if (!this.active) return null;
    const { player } = s;
    let event: 'grab' | 'slip' | 'caught' | null = null;
    if (enabled) {
      this.stateTime += dt;
      if (this.state === 'waiting' || this.state === 'recovering') {
        if (this.stateTime >= this.stateLength) {
          this.enter('chasing');
          this.sincePath = Infinity;
        }
      } else if (this.state === 'chasing' && this.reaches(s, I.grabReach)) {
        this.enter('grabbing');
        event = 'grab';
      } else if (this.state === 'grabbing') {
        if (!this.reaches(s, I.holdReach)) {
          this.enter('recovering', I.slipTime);
          event = 'slip';
        } else if (this.stateTime >= I.grabTime) {
          this.enter('caught');
          event = 'caught';
        }
      }
    }
    player.held = this.state === 'grabbing' || this.state === 'caught';

    let dirX = 0;
    let dirZ = 0;
    let top: number = I.speed;
    if (enabled && this.state === 'chasing') [dirX, dirZ] = this.route(dt, s);
    else if (this.state === 'grabbing') {
      // Stay on the player's heels without walking into them.
      const dx = player.x - this.x;
      const dz = player.z - this.z;
      const d = Math.hypot(dx, dz) || 1;
      const urge = clamp((d - 0.6) * 4, 0, 1);
      dirX = (dx / d) * urge;
      dirZ = (dz / d) * urge;
      top = CONFIG.player.walkSpeed;
      this.turn(dt, dx, dz, 14);
    }
    this.drive(dt, dirX, dirZ, top, I.acceleration);
    this.advance(dt);
    if (this.state === 'chasing') this.turn(dt, this.vx, this.vz, 10);
    return event;
  }

  /** Direction to run in: straight at a player in plain reach, otherwise along the route. */
  private route(dt: number, s: Surroundings): [number, number] {
    const { player, train, obstacles, people } = s;
    const near = Math.hypot(player.x - this.x, player.z - this.z);
    this.sincePath += dt;
    if (this.sincePath >= I.repath) {
      this.sincePath = 0;
      this.nav.aimAt(player.x, player.z, train, people);
      this.target = null;
      if (near < I.lookAhead) {
        const ax = player.x + player.vx * I.anticipation;
        const az = player.z + player.vz * I.anticipation;
        if (clearLine(this.x, this.z, ax, az, this.radius, train, obstacles)) this.target = { x: ax, z: az };
        else if (clearLine(this.x, this.z, player.x, player.z, this.radius, train, obstacles)) {
          this.target = { x: player.x, z: player.z };
        }
      }
    }
    const direct = this.target !== null;
    const to = this.target ?? this.nav.waypoint(this.x, this.z, train);
    if (!to) return [0, 0];
    let dx = to.x - this.x;
    let dz = to.z - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return [0, 0];
    dx /= d;
    dz /= d;
    if (direct && d < 1) return [dx, dz];

    // Shoulder past the person right in front rather than into their back.
    for (const p of people) {
      if (!p.active) continue;
      const px = p.x - this.x;
      const pz = p.z - this.z;
      const pd = Math.hypot(px, pz);
      if (pd > 1.1 || pd < 1e-3 || (px * dx + pz * dz) / pd < 0.6) continue;
      const side = dx * pz - dz * px > 0 ? 1 : -1;
      const k = (1 - pd / 1.1) * 0.9 * side;
      dx += dz * k;
      dz -= dx * k;
    }
    const n = Math.hypot(dx, dz) || 1;
    return [dx / n, dz / n];
  }
}
