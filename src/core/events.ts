import type { PhaseName } from '../config';
import type { Outcome } from '../journey/Journey';

/** Facts the simulation reports. Audio, UI and camera react; the simulation never calls them. */
export type SimEvent =
  | { type: 'phase'; phase: PhaseName }
  | { type: 'shove'; hits: number }
  | { type: 'shoveDenied' }
  | { type: 'footstep'; sprint: boolean }
  | { type: 'bark'; agent: number; kind: 'shoved' | 'excused' }
  | { type: 'outcome'; outcome: Outcome };

export class EventQueue {
  private items: SimEvent[] = [];
  push(e: SimEvent): void {
    this.items.push(e);
  }
  drain(handler: (e: SimEvent) => void): void {
    if (this.items.length === 0) return;
    const batch = this.items;
    this.items = [];
    batch.forEach(handler);
  }
}
