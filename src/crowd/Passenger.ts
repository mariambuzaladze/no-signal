import type { Body } from '../collision/Collision';
import type { Appearance, Archetype } from './archetypes';
import type { Behaviour } from './behaviours';

/** One member of the crowd. Behaviours set the goal; Crowd turns it into motion. */
export class Passenger implements Body {
  prevX: number;
  prevZ: number;
  vx = 0;
  vz = 0;
  invMass: number;
  usesEscalator = true;
  active = true;

  goalX: number;
  goalZ: number;
  goalSpeed = 0;
  /** Where a bystander stands. */
  homeX: number;
  homeZ: number;
  /** Stays at home whatever the usual behaviour is. */
  standStill = false;
  /** Heading to turn to when standing still. */
  restHeading = Math.PI / 2;
  heading = Math.PI / 2;

  door = 0;
  /** Place held inside the train, if any. */
  slot: { x: number; z: number } | null = null;
  /** Where a boarder waits: distance from the platform edge, offset from the door centre. */
  waitBack = 1;
  waitSide = 0;
  /** Seconds they will still push at a full door. */
  patience = 5;
  /** Standing on a moving escalator step. */
  riding = false;
  /** Escalator lane, for those who arrive that way. */
  laneX = 0;
  /** Pressing through a doorway with extra weight. */
  surging = false;
  /** Hesitation before acting. */
  delay = 0;

  /** Seconds left off balance after being barged. */
  stagger = 0;
  staggerX = 0;
  staggerZ = 0;
  /** Seconds left of stepping back into the path someone barged along, and where that is. */
  closing = 0;
  closeX = 0;
  closeZ = 0;

  stride = 0;
  pace = 0;
  steerX = 0;
  steerZ = 0;

  constructor(
    readonly id: number,
    readonly archetype: Archetype,
    readonly look: Appearance,
    readonly behaviour: Behaviour,
    public x: number,
    public z: number,
    public radius: number,
    readonly mass: number,
    readonly maxSpeed: number,
  ) {
    this.prevX = this.goalX = this.homeX = x;
    this.prevZ = this.goalZ = this.homeZ = z;
    this.invMass = 1 / mass;
  }

  goTo(x: number, z: number, speed = this.maxSpeed): void {
    this.goalX = x;
    this.goalZ = z;
    this.goalSpeed = speed;
  }

  distanceTo(x: number, z: number): number {
    return Math.hypot(this.x - x, this.z - z);
  }
}
