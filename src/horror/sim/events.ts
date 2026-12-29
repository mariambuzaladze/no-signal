import type { Cause, Mood } from './Infected';
import type { Power } from './station';

export type LossReason = Cause | 'boarded';
export interface HorrorOutcome {
  readonly won: boolean;
  /** Why the player lost: what set off the infected that caught them. */
  readonly reason: LossReason | null;
}
type At = { x: number; z: number };

/** Facts the simulation reports. Sound, picture and interface react; the simulation never calls them. */
export type HorrorEvent =
  | ({ type: 'mood'; who: number; mood: Mood } & At)
  | ({ type: 'warn'; who: number } & At)
  | ({ type: 'inspect'; who: number } & At)
  | ({ type: 'lostInterest'; who: number } & At)
  | ({ type: 'grab'; who: number; last: boolean } & At)
  | { type: 'tornLoose' }
  | { type: 'step'; running: boolean }
  | { type: 'light'; on: boolean }
  | { type: 'announcement' }
  | { type: 'chime' }
  | { type: 'power'; to: Power }
  | { type: 'leverStart' }
  | { type: 'doors'; opening: boolean }
  | { type: 'thrown' }
  | ({ type: 'bottle' } & At)
  | { type: 'shot'; hit: boolean }
  | { type: 'empty' }
  | ({ type: 'cabinet'; index: number; found: boolean } & At)
  | { type: 'locked' }
  | { type: 'outcome'; outcome: HorrorOutcome };

export class HorrorEvents {
  private items: HorrorEvent[] = [];
  push(e: HorrorEvent): void {
    this.items.push(e);
  }
  drain(handler: (e: HorrorEvent) => void): void {
    if (this.items.length === 0) return;
    const batch = this.items;
    this.items = [];
    batch.forEach(handler);
  }
}
