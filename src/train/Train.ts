import { CONFIG, type PhaseName } from '../config';
import { clamp } from '../core/math';

const T = CONFIG.train;
const ORDER = Object.keys(T.phases) as PhaseName[];
const START: Record<string, number> = {};
let acc = 0;
for (const p of ORDER) {
  START[p] = acc;
  acc += T.phases[p];
}

/** The moment the doorway stops being passable, measured from the start of the run. */
export const DOORS_SEALED_AT =
  START['doorsClosing']! + T.phases.doorsClosing * (1 - T.minPassableOpenness);
export const RUN_LENGTH = acc;
const DOORS_PASSABLE_AT = START['doorsOpening']! + T.phases.doorsOpening * T.minPassableOpenness;

/** Train timeline. Everything is a pure function of elapsed time, so it cannot drift. */
export class Train {
  time = 0;
  phase: PhaseName = 'approaching';

  reset(): void {
    this.time = 0;
    this.phase = 'approaching';
  }

  /** Returns true when the phase changed on this step. */
  step(dt: number): boolean {
    this.time += dt;
    const before = this.phase;
    for (const p of ORDER) if (this.time >= START[p]!) this.phase = p;
    return this.phase !== before;
  }

  get phaseTime(): number {
    return this.time - START[this.phase]!;
  }

  /** Distance along z from the stopping position. Arrives from +z, leaves towards -z. */
  get offset(): number {
    const v = T.cruiseSpeed;
    const brake = T.phases.arriving;
    if (this.phase === 'approaching') return (v * brake) / 2 + v * (T.phases.approaching - this.phaseTime);
    if (this.phase === 'arriving') return (v * (brake - this.phaseTime) ** 2) / (2 * brake);
    if (this.phase === 'departure') {
      const t = Math.max(0, this.phaseTime - 0.8);
      return -Math.min(150, 0.5 * T.departAcceleration * t * t);
    }
    return 0;
  }

  get speed(): number {
    if (this.phase === 'approaching') return T.cruiseSpeed;
    if (this.phase === 'arriving') return T.cruiseSpeed * (1 - this.phaseTime / T.phases.arriving);
    if (this.phase === 'departure') {
      return this.offset <= -150 ? 0 : T.departAcceleration * Math.max(0, this.phaseTime - 0.8);
    }
    return 0;
  }

  /** 0 = shut, 1 = fully open. */
  get openness(): number {
    switch (this.phase) {
      case 'doorsOpening':
        return clamp(this.phaseTime / T.phases.doorsOpening, 0, 1);
      case 'boarding':
      case 'closingWarning':
        return 1;
      case 'doorsClosing':
        return clamp(1 - this.phaseTime / T.phases.doorsClosing, 0, 1);
      default:
        return 0;
    }
  }

  get sealed(): boolean {
    return this.time >= DOORS_SEALED_AT;
  }

  get passable(): boolean {
    return !this.sealed && this.openness >= T.minPassableOpenness;
  }

  /** Varketili is the terminus: the train comes in empty, so boarding starts with the doors. */
  get boardingAllowed(): boolean {
    return this.passable;
  }

  /** Until people can walk in. */
  get secondsUntilOpen(): number {
    return Math.max(0, DOORS_PASSABLE_AT - this.time);
  }

  get secondsUntilSealed(): number {
    return Math.max(0, DOORS_SEALED_AT - this.time);
  }
}
