import { findPairs, resolveStatic, separate, type Pair } from '../collision/Collision';
import { CONFIG } from '../config';
import { EventQueue } from '../core/events';
import { Rng } from '../core/math';
import { Crowd } from '../crowd/Crowd';
import type { Passenger } from '../crowd/Passenger';
import type { Controls } from '../input/Controls';
import { Journey } from '../journey/Journey';
import { Player } from '../player/Player';
import { Train } from '../train/Train';

type Mover = Passenger | Player;

/** The whole simulation. No rendering, DOM or audio, so it also runs headless in tests. */
export class World {
  readonly player = new Player();
  readonly train = new Train();
  readonly crowd = new Crowd();
  readonly journey = new Journey();
  readonly events = new EventQueue();
  private movers: Mover[] = [];
  private pairs: Pair<Mover>[] = [];
  private pairCount = 0;
  private excuseCooldown = 0;
  private stepDistance = 0;

  constructor(seed: number) {
    this.reset(seed);
  }

  reset(seed: number): void {
    this.player.reset();
    this.train.reset();
    this.journey.reset();
    this.crowd.reset(new Rng(seed));
    this.events.drain(() => {});
    this.movers = [this.player, ...this.crowd.passengers];
    this.pairs = [];
    this.pairCount = 0;
    this.excuseCooldown = 0;
    this.stepDistance = 0;
  }

  /** `clockRunning` is false behind the title screen: people move, the train does not. */
  step(dt: number, controls: Controls, clockRunning = true): void {
    const { player, crowd, train, journey, events } = this;
    if (clockRunning && train.step(dt)) events.push({ type: 'phase', phase: train.phase });

    const inControl = clockRunning && journey.outcome === null;
    const shovePressed = controls.takeShove();
    const interactPressed = controls.takeInteract();
    if (inControl && shovePressed) this.shove();
    this.excuseCooldown = Math.max(0, this.excuseCooldown - dt);
    if (inControl && interactPressed) this.excuse();

    player.move(dt, controls, inControl);
    crowd.move(dt, train, player, this.pairs, this.pairCount);

    this.pairCount = findPairs(this.movers, CONFIG.crowd.avoidRange, this.pairs);
    player.pressedBy = 0;
    for (let k = 0; k < CONFIG.crowd.solverIterations; k++) {
      for (let i = 0; i < this.pairCount; i++) {
        const { a, b } = this.pairs[i]!;
        const r = CONFIG.crowd.resistance;
        const playerInvolved = a === player || b === player;
        const touched = separate(
          a, b, CONFIG.crowd.maxCorrection,
          playerInvolved && a !== player ? a.invMass / r : a.invMass,
          playerInvolved && b !== player ? b.invMass / r : b.invMass,
        );
        if (k === 0 && touched && playerInvolved) {
          const other = a === player ? b : a;
          if (player.isAhead(other.x, other.z)) player.pressedBy++;
        }
      }
      for (const m of this.movers) resolveStatic(m, train);
    }

    player.settle(dt);
    crowd.settle(dt);
    if (crowd.passengers.some((p) => !p.active)) this.dropDeparted();

    if (clockRunning) {
      const outcome = journey.step(dt, player, train);
      if (outcome) events.push({ type: 'outcome', outcome });
    }
    this.footsteps();
  }

  /** What the contextual button would do right now. */
  get canExcuse(): boolean {
    return (
      this.excuseCooldown <= 0 && this.journey.outcome === null && this.crowd.blocker(this.player) !== null
    );
  }

  private shove(): void {
    const result = this.player.tryShove();
    if (result === 'denied') this.events.push({ type: 'shoveDenied' });
    if (result !== 'done') return;
    const hit = this.crowd.shove(this.player);
    this.events.push({ type: 'shove', hits: hit.length });
    if (hit[0]) this.events.push({ type: 'bark', agent: hit[0].id, kind: 'shoved' });
  }

  /** Politely ask the person ahead to step aside: free, but slower than a shove. */
  private excuse(): void {
    if (this.excuseCooldown > 0) return;
    const p = this.crowd.blocker(this.player);
    if (!p) return;
    p.yielding = CONFIG.player.excuse.yieldTime;
    this.excuseCooldown = CONFIG.player.excuse.cooldown;
    this.events.push({ type: 'bark', agent: p.id, kind: 'excused' });
  }

  private dropDeparted(): void {
    const gone = (m: Mover): boolean => m !== this.player && !(m as Passenger).active;
    if (this.movers.some(gone)) {
      this.movers = this.movers.filter((m) => !gone(m));
      this.pairCount = 0;
    }
  }

  private footsteps(): void {
    const stride = this.player.sprinting ? 1.05 : 0.78;
    if (this.player.walked - this.stepDistance > stride) {
      this.stepDistance = this.player.walked;
      this.events.push({ type: 'footstep', sprint: this.player.sprinting });
    }
  }
}
