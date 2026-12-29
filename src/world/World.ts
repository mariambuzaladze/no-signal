import { findPairs, resolveStatic, separate, type Pair } from '../collision/Collision';
import { CONFIG } from '../config';
import { EventQueue } from '../core/events';
import { Rng } from '../core/math';
import { ARRANGEMENTS } from '../crowd/arrangements';
import { Crowd } from '../crowd/Crowd';
import type { Passenger } from '../crowd/Passenger';
import type { Controls } from '../input/Controls';
import { Inspector } from '../inspector/Inspector';
import { Journey } from '../journey/Journey';
import { Player } from '../player/Player';
import { Runner } from '../player/Runner';
import { Train } from '../train/Train';
import type { Obstacle } from './obstacles';

type Mover = Passenger | Runner;
/** What the contextual button would do right now. */
export type Action = 'breakFree' | 'vault' | 'barge';

/** The whole simulation. No rendering, DOM or audio, so it also runs headless in tests. */
export class World {
  readonly player = new Player();
  readonly inspector = new Inspector();
  readonly train = new Train();
  readonly crowd = new Crowd();
  readonly journey = new Journey();
  readonly events = new EventQueue();
  readonly obstacles: Obstacle[] = [];
  arrangement = 0;
  action: Action | null = null;

  private readonly runners: Runner[] = [this.player, this.inspector];
  private movers: Mover[] = [];
  private pairs: Pair<Mover>[] = [];
  private pairCount = 0;
  /** Seconds a press of the button stays valid. */
  private pressed = 0;
  private stepDistance = 0;
  private started = false;

  constructor(seed: number, arrangement = 0) {
    this.reset(seed, arrangement);
  }

  reset(seed: number, arrangement = this.arrangement): void {
    this.arrangement = arrangement;
    const layout = ARRANGEMENTS[arrangement]!;
    this.obstacles.length = 0;
    this.obstacles.push(...layout.obstacles);
    this.player.reset();
    this.inspector.reset(this.player, this.obstacles);
    this.train.reset();
    this.journey.reset();
    this.crowd.reset(new Rng(seed), layout);
    this.events.drain(() => {});
    this.movers = [];
    this.pairs = [];
    this.pairCount = 0;
    this.pressed = this.stepDistance = 0;
    this.action = null;
    this.started = false;
  }

  /** Call after editing `obstacles`. */
  obstaclesChanged(): void {
    this.inspector.obstaclesChanged(this.obstacles);
  }

  /** `clockRunning` is false behind the title screen: people move, the chase and the train wait. */
  step(dt: number, controls: Controls, clockRunning = true): void {
    const { player, inspector, crowd, train, journey, events, obstacles } = this;
    if (clockRunning && !this.started) {
      this.started = true;
      events.push({ type: 'chaseStart' });
    }
    if (clockRunning && train.step(dt)) events.push({ type: 'phase', phase: train.phase });

    const inControl = clockRunning && journey.outcome === null;
    player.aim(controls, inControl);
    this.pressed = controls.takeAction() && inControl ? CONFIG.player.actionBuffer : Math.max(0, this.pressed - dt);
    this.action = inControl ? this.findAction() : null;
    if (this.pressed > 0 && this.action) this.act(this.action);

    player.move(dt);
    const seen = inspector.move(dt, { player, train, obstacles, people: crowd.passengers }, inControl);
    if (seen) events.push({ type: seen });
    crowd.move(dt, train, this.runners, obstacles, this.pairs, this.pairCount);

    this.collide();
    player.settle(dt);
    inspector.settle(dt);
    crowd.settle(dt);

    if (clockRunning) {
      const outcome = journey.step(dt, player, inspector, train);
      if (outcome) events.push({ type: 'outcome', outcome });
    }
    this.footsteps();
  }

  private collide(): void {
    const { train, player, obstacles } = this;
    this.gatherMovers();
    this.pairCount = findPairs(this.movers, CONFIG.crowd.avoidRange, this.pairs);
    for (const r of this.runners) r.pressedBy = 0;
    const resistance = CONFIG.crowd.resistance;
    for (let k = 0; k < CONFIG.crowd.solverIterations; k++) {
      for (let i = 0; i < this.pairCount; i++) {
        const { a, b } = this.pairs[i]!;
        const runner = a instanceof Runner ? a : b instanceof Runner ? b : null;
        // The same extra weight against both the player and the inspector.
        const touched = separate(
          a, b, CONFIG.crowd.maxCorrection,
          runner && !(a instanceof Runner) ? a.invMass / resistance : a.invMass,
          runner && !(b instanceof Runner) ? b.invMass / resistance : b.invMass,
        );
        if (k > 0 || !touched || !runner) continue;
        const other = runner === a ? b : a;
        if (!(other instanceof Runner) && runner.isAhead(other.x, other.z)) runner.pressedBy++;
      }
      for (const m of this.movers) resolveStatic(m, train, obstacles, m === player ? player.vaulting : null);
    }
  }

  /** Rebuilt only when someone comes or goes, so the list stays sorted between steps. */
  private gatherMovers(): void {
    const all: Mover[] = [...this.runners, ...this.crowd.passengers].filter((m) => m.active);
    if (all.length !== this.movers.length || this.movers.some((m) => !m.active)) this.movers = all;
  }

  private findAction(): Action | null {
    const { player, inspector } = this;
    if (inspector.state === 'grabbing') return player.escapesLeft > 0 ? 'breakFree' : null;
    if (player.findVault(this.obstacles, this.train)) return 'vault';
    if (player.moving && !player.vaulting && player.bargeCooldown <= 0 && this.crowd.inTheWay(player)) return 'barge';
    return null;
  }

  private act(action: Action): void {
    const { player, inspector, events } = this;
    const P = CONFIG.player;
    this.pressed = 0;
    // Tearing loose always works; the other moves need breath.
    if (action !== 'breakFree' && player.stamina < P[action].cost) {
      events.push({ type: 'denied' });
      return;
    }
    this.action = null;
    if (action === 'breakFree') {
      player.breakFree();
      inspector.shakeOff();
      events.push({ type: 'escape' });
    } else if (action === 'vault') {
      player.startVault(player.findVault(this.obstacles, this.train)!);
      events.push({ type: 'vault' });
    } else {
      player.startBarge();
      const hit = this.crowd.barge(player);
      events.push({ type: 'barge', hits: hit.length });
      if (hit[0]) events.push({ type: 'bark', agent: hit[0].id });
    }
  }

  private footsteps(): void {
    const stride = this.player.sprinting ? 1.05 : 0.78;
    if (this.player.walked - this.stepDistance > stride) {
      this.stepDistance = this.player.walked;
      if (this.player.lift === 0) this.events.push({ type: 'footstep', sprint: this.player.sprinting });
    }
  }
}
