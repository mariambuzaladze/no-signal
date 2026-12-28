import type { Player } from '../player/Player';
import type { Train } from '../train/Train';
import { BOARDED_X, THRESHOLD_X } from '../world/layout';

export type Outcome = 'boarded' | 'missed';

/** Decides the result from positions and the train clock only, never from visuals. */
export class Journey {
  outcome: Outcome | null = null;
  timeSinceOutcome = 0;

  reset(): void {
    this.outcome = null;
    this.timeSinceOutcome = 0;
  }

  /** Returns the outcome on the step it is decided. */
  step(dt: number, player: Player, train: Train): Outcome | null {
    if (this.outcome) {
      this.timeSinceOutcome += dt;
      return null;
    }
    if (player.x >= BOARDED_X) this.outcome = 'boarded';
    // Doors shut: whichever side of the door line the player is on decides it.
    else if (train.sealed) this.outcome = player.x >= THRESHOLD_X ? 'boarded' : 'missed';
    return this.outcome;
  }
}
