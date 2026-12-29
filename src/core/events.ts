import type { PhaseName } from '../config';
import type { Outcome } from '../journey/Journey';

/** Facts the simulation reports. Audio, UI and camera react; the simulation never calls them. */
export type SimEvent =
  | { type: 'phase'; phase: PhaseName }
  | { type: 'chaseStart' }
  | { type: 'barge'; hits: number }
  | { type: 'vault' }
  | { type: 'grab' }
  | { type: 'slip' }
  | { type: 'caught' }
  | { type: 'escape' }
  | { type: 'denied' }
  | { type: 'footstep'; sprint: boolean }
  | { type: 'bark'; agent: number }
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
