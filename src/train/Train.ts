import { CONFIG, type PhaseName } from '../config';
import { clamp } from '../core/math';

const T = CONFIG.train;
const ORDER = Object.keys(T.phases) as PhaseName[];
/** Seconds spent in each phase, in order. */
export type Timetable = Readonly<Record<PhaseName, number>>;

function starts(phases: Timetable): Record<PhaseName, number> & { end: number } {
  const out = { end: 0 } as Record<PhaseName, number> & { end: number };
  for (const p of ORDER) {
    out[p] = out.end;
    out.end += phases[p];
  }
  return out;
}
const START = starts(T.phases);

/** The moment the doorway stops being passable, measured from the start of the run. */
export const DOORS_SEALED_AT = START.doorsClosing + T.phases.doorsClosing * (1 - T.minPassableOpenness);
export const RUN_LENGTH = START.end;

/** Train timeline. Everything is a pure function of elapsed time, so it cannot drift. */
export class Train {
  time = 0;
  phase: PhaseName = 'approaching';
  private readonly start: Record<PhaseName, number> & { end: number };
  private readonly sealedAt: number;
  private readonly passableAt: number;

  /** `opening`: the doors that open at all; by default every one. */
  constructor(private readonly phases: Timetable = T.phases, private readonly opening: readonly number[] | null = null) {
    this.start = starts(phases);
    this.sealedAt = this.start.doorsClosing + phases.doorsClosing * (1 - T.minPassableOpenness);
    this.passableAt = this.start.doorsOpening + phases.doorsOpening * T.minPassableOpenness;
  }

  opens(door: number): boolean {
    return this.opening === null || this.opening.includes(door);
  }

  /** The timetable has run out. */
  get finished(): boolean {
    return this.time >= this.start.end;
  }

  reset(): void {
    this.time = 0;
    this.phase = 'approaching';
  }

  /** Returns true when the phase changed on this step. */
  step(dt: number): boolean {
    this.time += dt;
    const before = this.phase;
    for (const p of ORDER) if (this.time >= this.start[p]) this.phase = p;
    return this.phase !== before;
  }

  get phaseTime(): number {
    return this.time - this.start[this.phase];
  }

  /** Distance along z from the stopping position. Arrives from +z, leaves towards -z. */
  get offset(): number {
    const v = T.cruiseSpeed;
    const brake = this.phases.arriving;
    if (this.phase === 'approaching') return (v * brake) / 2 + v * (this.phases.approaching - this.phaseTime);
    if (this.phase === 'arriving') return (v * (brake - this.phaseTime) ** 2) / (2 * brake);
    if (this.phase === 'departure') {
      const t = Math.max(0, this.phaseTime - 0.8);
      return -Math.min(150, 0.5 * T.departAcceleration * t * t);
    }
    return 0;
  }

  get speed(): number {
    if (this.phase === 'approaching') return T.cruiseSpeed;
    if (this.phase === 'arriving') return T.cruiseSpeed * (1 - this.phaseTime / this.phases.arriving);
    if (this.phase === 'departure') {
      return this.offset <= -150 ? 0 : T.departAcceleration * Math.max(0, this.phaseTime - 0.8);
    }
    return 0;
  }

  /** 0 = shut, 1 = fully open. */
  get openness(): number {
    switch (this.phase) {
      case 'doorsOpening':
        return clamp(this.phaseTime / this.phases.doorsOpening, 0, 1);
      case 'boarding':
      case 'closingWarning':
        return 1;
      case 'doorsClosing':
        return clamp(1 - this.phaseTime / this.phases.doorsClosing, 0, 1);
      default:
        return 0;
    }
  }

  get sealed(): boolean {
    return this.time >= this.sealedAt;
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
    return Math.max(0, this.passableAt - this.time);
  }

  get secondsUntilSealed(): number {
    return Math.max(0, this.sealedAt - this.time);
  }
}
