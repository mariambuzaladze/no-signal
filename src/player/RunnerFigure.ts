import type { Appearance } from '../crowd/archetypes';
import type { Figure, Pose } from '../crowd/CrowdView';
import type { Runner } from './Runner';

/** Lets the player and the inspector be drawn by the crowd's renderer. */
export class RunnerFigure implements Figure {
  /** Set to hide the body, as in first person. */
  hidden = false;
  readonly pose: Pose = { lift: 0, lean: 0, reach: 0, tuck: 0 };
  stagger = 0;

  constructor(readonly id: number, private readonly runner: Runner, readonly look: Appearance) {}

  get active(): boolean {
    return this.runner.active && !this.hidden;
  }
  get x(): number {
    return this.runner.x;
  }
  get z(): number {
    return this.runner.z;
  }
  get prevX(): number {
    return this.runner.prevX;
  }
  get prevZ(): number {
    return this.runner.prevZ;
  }
  get heading(): number {
    return this.runner.heading;
  }
  get stride(): number {
    return this.runner.walked;
  }
  get pace(): number {
    return this.pose.tuck > 0 ? 0 : this.runner.pace;
  }
  /** Staggering always goes backwards. */
  get staggerX(): number {
    return -Math.sin(this.runner.heading);
  }
  get staggerZ(): number {
    return -Math.cos(this.runner.heading);
  }
}
