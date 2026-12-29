import type { Inspector } from '../inspector/Inspector';
import type { Player } from '../player/Player';
import type { Train } from '../train/Train';
import { THRESHOLD_X } from '../world/layout';

export type Side = 'platform' | 'train';
export type Reason = 'boardedAlone' | 'baitedAboard' | 'neverBoarded' | 'bothOnTrain' | 'bothOnPlatform' | 'caught';
export interface Outcome {
  readonly won: boolean;
  readonly reason: Reason;
}

/** The door line decides: everyone is on exactly one side of it, even in the doorway. */
export const sideOf = (b: { x: number }): Side => (b.x >= THRESHOLD_X ? 'train' : 'platform');

/**
 * The central rule. When the doors shut, the player must be on the opposite side from the
 * inspector. Staying on the platform counts only if the player lured him aboard, i.e. had
 * boarded and got off again: simply missing the train is not an escape.
 */
export function decide(player: Side, inspector: Side, playerBoarded: boolean): Outcome {
  if (player === inspector) return { won: false, reason: player === 'train' ? 'bothOnTrain' : 'bothOnPlatform' };
  if (player === 'train') return { won: true, reason: 'boardedAlone' };
  return playerBoarded ? { won: true, reason: 'baitedAboard' } : { won: false, reason: 'neverBoarded' };
}

/** Decides the result from positions and the train clock only, never from visuals. */
export class Journey {
  outcome: Outcome | null = null;
  timeSinceOutcome = 0;
  /** The player has crossed the door line at some point, if only in a feint. */
  playerBoarded = false;

  reset(): void {
    this.outcome = null;
    this.timeSinceOutcome = 0;
    this.playerBoarded = false;
  }

  /** Returns the outcome on the step it is decided. */
  step(dt: number, player: Player, inspector: Inspector, train: Train): Outcome | null {
    if (this.outcome) {
      this.timeSinceOutcome += dt;
      return null;
    }
    if (sideOf(player) === 'train') this.playerBoarded = true;
    if (inspector.state === 'caught') this.outcome = { won: false, reason: 'caught' };
    else if (train.sealed) this.outcome = decide(sideOf(player), sideOf(inspector), this.playerBoarded);
    return this.outcome;
  }
}
