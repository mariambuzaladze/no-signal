import * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { CONFIG } from '../config';
import { INSPECTOR_LOOK, PLAYER_LOOK } from '../crowd/archetypes';
import { CrowdView, type Figure } from '../crowd/CrowdView';
import { Controls } from '../input/Controls';
import { DesktopInput } from '../input/DesktopInput';
import { TouchInput } from '../input/TouchInput';
import { CameraRig } from '../player/CameraRig';
import { Markers } from '../player/Markers';
import { RunnerFigure } from '../player/RunnerFigure';
import { TrainView } from '../train/TrainView';
import { I18n } from '../ui/i18n';
import { UI, type Threat } from '../ui/UI';
import { EDGE_X, THRESHOLD_X } from '../world/layout';
import { ObstacleView } from '../world/ObstacleView';
import { StationView } from '../world/StationView';
import { World } from '../world/World';
import type { SimEvent } from './events';
import { clamp, lerp } from './math';

type Mode = 'menu' | 'playing' | 'paused' | 'finished';

/** Connects the simulation to the screen, speakers and input devices. */
export class Game {
  readonly world = new World(newSeed());
  readonly renderer: THREE.WebGLRenderer;
  mode: Mode = 'menu';

  private readonly controls = new Controls();
  private readonly scene = new THREE.Scene();
  private readonly rig = new CameraRig();
  private readonly crowdView: CrowdView;
  private readonly trainView = new TrainView();
  private readonly station: StationView;
  private readonly obstacleView = new ObstacleView();
  private readonly markers = new Markers();
  /** Drawn after the passengers, with ids beyond theirs. */
  private readonly you = new RunnerFigure(1000, this.world.player, PLAYER_LOOK);
  private readonly him = new RunnerFigure(1001, this.world.inspector, INSPECTOR_LOOK);
  private figures: Figure[] = [];
  private arrangement = 0;
  /** Seconds since the player last turned the camera by hand. */
  private sinceLook = 0;
  private readonly audio = new AudioEngine();
  private readonly ui: UI;
  private readonly desktop: DesktopInput;
  private readonly touchInput: TouchInput;

  private touch = matchMedia('(pointer: coarse)').matches;
  private last = 0;
  private accumulator = 0;
  private time = 0;
  private trainOffset = 0;
  private lastTrainOffset = 0;
  private resultShown = false;
  private pixelRatio = 1;
  private frameMs = 16;
  private framesSinceResize = 0;
  private readonly v = new THREE.Vector3();
  private readonly youAt = new THREE.Vector3();
  private readonly himAt = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.LinearToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.localClippingEnabled = true;
    this.pixelRatio = this.maxPixelRatio;

    this.crowdView = new CrowdView(this.touch ? 'low' : 'high');
    this.scene.background = new THREE.Color(0x08090a);
    const fog = new THREE.Fog(0x14171a, 22, 130);
    this.scene.fog = fog;
    this.station = new StationView(fog);
    // One cool lamp line overhead and grey bounce from the floor; no shadow maps.
    this.scene.add(new THREE.HemisphereLight(0xf3f5fa, 0x84857f, 2.0));
    const key = new THREE.DirectionalLight(0xf6f7fb, 1.2);
    key.position.set(-0.35, 1, -0.55);
    this.scene.add(key, this.station.group, this.trainView.group, this.crowdView.group, this.rig.camera);
    this.scene.add(this.obstacleView.group, this.markers.group);
    this.assign();

    this.ui = new UI(uiRoot, new I18n(), {
      start: () => this.begin(),
      resume: () => this.resume(),
      restart: () => this.begin(),
      pause: () => this.pause(),
      toggleSound: () => this.audio.toggle(),
      chooseArrangement: (i) => this.chooseArrangement(i),
    });
    this.ui.setTouchMode(this.touch);
    this.ui.setArrangement(this.arrangement);
    this.touchInput = new TouchInput(this.ui.touch, this.controls);
    this.desktop = new DesktopInput(canvas, this.controls, {
      pause: () => this.pause(),
      restart: () => {
        if (this.mode !== 'menu') this.begin();
      },
      toggleView: () => {
        this.rig.toggleView();
        this.ui.setFirstPerson(this.rig.view === 'first');
      },
      chooseArrangement: (i) => {
        if (this.mode !== 'playing') this.chooseArrangement(i);
      },
      isPlaying: () => this.mode === 'playing',
    });

    // Hybrid laptops: follow whichever pointer is actually used.
    addEventListener('pointerdown', (e) => {
      const touch = e.pointerType === 'touch';
      if (touch === this.touch) return;
      this.touch = touch;
      this.ui.setTouchMode(touch);
      this.resize();
    }, { capture: true });
    addEventListener('resize', () => this.resize());
    addEventListener('blur', () => this.pause());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    this.resize();
    requestAnimationFrame(this.frame);
  }

  private get maxPixelRatio(): number {
    const R = CONFIG.render;
    return Math.min(devicePixelRatio, this.touch ? R.maxPixelRatioMobile : R.maxPixelRatioDesktop);
  }

  private get landscapePhone(): boolean {
    return this.touch && innerWidth > innerHeight;
  }

  private assign(): void {
    this.figures = [...this.world.crowd.passengers, this.you, this.him];
    this.crowdView.assign(this.figures);
    this.obstacleView.assign(this.world.obstacles);
  }

  /** From the menu this only sets the scene; after a run it starts the next one at once. */
  private chooseArrangement(index: number): void {
    this.arrangement = index;
    this.ui.setArrangement(index);
    if (this.mode === 'finished') return this.begin();
    if (this.mode !== 'menu') return;
    this.world.reset(newSeed(), index);
    this.assign();
  }

  begin(): void {
    this.world.reset(newSeed(), this.arrangement);
    this.assign();
    this.ui.clearBanner();
    this.rig.reset();
    this.accumulator = 0;
    this.resultShown = false;
    this.trainOffset = this.lastTrainOffset = this.world.train.offset;
    this.enterPlay();
  }

  private resume(): void {
    if (this.mode === 'paused') this.enterPlay();
  }

  private enterPlay(): void {
    this.controls.clear();
    this.mode = 'playing';
    this.audio.resume();
    if (this.landscapePhone) {
      this.pause();
      return;
    }
    this.ui.show('playing');
    if (!this.touch) this.desktop.lock();
  }

  pause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.desktop.release();
    this.touchInput.release();
    this.controls.clear();
    this.desktop.unlock();
    this.audio.suspend();
    this.ui.show(this.landscapePhone ? 'rotate' : 'paused');
  }

  private finish(): void {
    this.resultShown = true;
    this.mode = 'finished';
    this.desktop.release();
    this.touchInput.release();
    this.controls.clear();
    this.desktop.unlock();
    this.showCurrentScreen();
  }

  private showCurrentScreen(): void {
    if (this.landscapePhone) this.ui.show('rotate');
    else if (this.mode === 'finished') {
      const { outcome } = this.world.journey;
      this.ui.show(outcome?.won ? 'won' : 'lost', outcome);
    }
    else this.ui.show(this.mode);
  }

  private resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.pixelRatio = Math.min(this.pixelRatio, this.maxPixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    // Phones get the baked glare instead of a second render.
    if (this.touch) this.station.floor.reflections = false;
    this.station.floor.resize(w * this.pixelRatio, h * this.pixelRatio);
    this.rig.resize(w / h);
    this.framesSinceResize = 0;
    if (this.landscapePhone && this.mode === 'playing') this.pause();
    else if (this.mode !== 'playing') this.showCurrentScreen();
  }

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const elapsed = now - this.last;
    this.last = now;
    const dt = Math.min(elapsed / 1000, 0.1);
    if (this.mode !== 'paused') this.advance(dt);
    this.draw(dt);
    this.adaptResolution(elapsed);
  };

  private advance(dt: number): void {
    const { world, controls } = this;
    const { step, maxStepsPerFrame } = CONFIG.sim;
    this.time += dt;
    const look = controls.takeLook();
    if (this.mode === 'playing') {
      world.player.look(look.yaw, look.pitch);
      this.autoTurn(dt, look.yaw !== 0 || look.pitch !== 0);
    }

    this.accumulator = Math.min(this.accumulator + dt, step * maxStepsPerFrame);
    while (this.accumulator >= step) {
      this.accumulator -= step;
      this.lastTrainOffset = world.train.offset;
      world.step(step, controls, this.mode !== 'menu');
      this.trainOffset = world.train.offset;
    }
    world.events.drain(this.onEvent);
    if (world.journey.outcome && !this.resultShown && world.journey.timeSinceOutcome > CONFIG.ui.resultDelay) this.finish();
    this.audio.update(world.train, Math.min(1, world.player.pressedBy / 3), this.mode === 'playing' ? this.danger : 0);
  }

  /** On touch screens the third-person camera swings behind the player by itself. */
  private autoTurn(dt: number, looked: boolean): void {
    this.sinceLook = looked ? 0 : this.sinceLook + dt;
    const T = CONFIG.camera.third;
    const { player } = this.world;
    if (!this.touch || this.rig.view !== 'third' || !player.moving || this.sinceLook < T.autoTurnRest) return;
    // Proportional to the sine: strongest when moving sideways, still when moving straight on or back.
    const off = Math.atan2(-player.dirX, -player.dirZ) - player.yaw;
    player.look(Math.sin(off) * T.autoTurn * dt, 0);
  }

  private get gap(): number {
    const { player, inspector } = this.world;
    return Math.hypot(player.x - inspector.x, player.z - inspector.z);
  }
  /** 0..1: how close he is. Zero once the run is decided. */
  private get danger(): number {
    if (this.world.journey.outcome) return 0;
    return clamp(1 - (this.gap - 1) / (CONFIG.ui.dangerRange - 1), 0, 1);
  }

  private onEvent = (e: SimEvent): void => {
    switch (e.type) {
      case 'chaseStart':
        this.audio.whistle();
        this.ui.banner('run', 'alarm');
        break;
      case 'barge':
        this.rig.onBarge(e.hits);
        this.audio.barge(e.hits);
        if (e.hits > 0) this.buzz(35);
        break;
      case 'vault':
        this.audio.vault();
        break;
      case 'grab':
        this.audio.grab();
        this.ui.banner('grabbed', 'alarm', 0.9);
        this.buzz(120);
        break;
      case 'slip':
        this.ui.banner('slipped', 'good', 0.8);
        break;
      case 'escape':
        this.audio.escape();
        this.ui.banner('escaped', 'good', 1.8);
        break;
      case 'caught':
        this.audio.grab();
        break;
      case 'denied':
        this.ui.flashStamina();
        this.audio.denied();
        break;
      case 'footstep':
        this.audio.footstep(e.sprint);
        break;
      case 'bark':
        this.ui.bark(e.agent);
        break;
      case 'phase':
        if (e.phase === 'doorsOpening' || e.phase === 'doorsClosing') this.audio.doors();
        if (e.phase === 'closingWarning') this.audio.warning();
        break;
      case 'outcome':
        this.audio.result(e.outcome.won);
        break;
    }
  };

  private buzz(ms: number): void {
    if (this.touch) navigator.vibrate?.(ms);
  }

  /** Body language that the simulation does not need to know about. */
  private animate(): void {
    const { player, inspector } = this.world;
    const third = this.rig.view === 'third';
    const inPlay = this.mode !== 'menu';
    this.you.hidden = !inPlay || !third;
    this.him.hidden = !inPlay;
    const you = this.you.pose;
    you.lift = player.lift;
    you.tuck = player.vaulting ? 1 : 0;
    you.reach = player.lunge > 0 ? 1 : player.vaulting ? 0.6 : 0;
    you.lean = player.vaulting ? 0.3 : clamp((player.pace - 2.6) * 0.11, 0, 0.22) + (player.lunge > 0 ? 0.2 : 0) - (player.held ? 0.12 : 0);
    const him = this.him.pose;
    // He starts reaching out before he is close enough to grab.
    const near = inspector.state === 'chasing' ? clamp((2 - this.gap) / 0.9, 0, 0.8) : 0;
    him.reach = inspector.grip > 0 ? 1 : near;
    him.lean = inspector.grip > 0 ? 0.16 : clamp((inspector.pace - 1.5) * 0.09, 0, 0.17);
    this.him.stagger = inspector.state === 'recovering' ? clamp(0.6 - inspector.stateTime, 0, 0.45) : 0;
  }

  /** Where the inspector is on screen, and the arrow at its edge when he is not. */
  private threat(): Threat {
    const cam = this.rig.camera;
    const { v } = this;
    v.copy(this.himAt).setY(1.2).applyMatrix4(cam.matrixWorldInverse);
    const behind = v.z > 0;
    let { x, y } = v;
    v.applyMatrix4(cam.projectionMatrix);
    const seen = !behind && Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.95;
    let edge: Threat['edge'] = null;
    if (!seen) {
      if (!behind) ({ x, y } = v);
      // Directly behind a level camera: point down.
      else y = Math.min(y, -Math.abs(v.z) * 0.02 - 0.5) - this.gap * 0.4;
      const w = innerWidth / 2 - 44;
      // Clear of the board at the top and the thumb controls at the bottom.
      const up = innerHeight / 2 - 150;
      const down = innerHeight / 2 - (this.touch ? 235 : 135);
      const k = Math.min(w / Math.max(1e-3, Math.abs(x)), (y > 0 ? up : down) / Math.max(1e-3, Math.abs(y)));
      edge = { x: innerWidth / 2 + x * k, y: innerHeight / 2 - y * k, angle: Math.atan2(-y, x) };
    }
    return { distance: this.gap, danger: this.danger, edge };
  }

  private draw(dt: number): void {
    const { world } = this;
    const alpha = this.accumulator / CONFIG.sim.step;
    const offset = lerp(this.lastTrainOffset, this.trainOffset, alpha);
    const list = world.crowd.passengers;
    this.animate();
    this.trainView.update(world.train, this.mode === 'menu' ? world.train.offset : offset);
    this.crowdView.update(this.figures, alpha, this.mode === 'menu' ? world.train.offset : offset, this.time);
    this.station.update(this.mode === 'paused' ? 0 : dt, world.train);
    if (this.mode === 'menu') this.rig.title(this.time);
    // Stay with the platform when the train pulls out, instead of following it into the tunnel.
    else this.rig.update(dt, world.player, world.inspector, alpha, world.player.x >= THRESHOLD_X ? (this.rig.view === 'third' ? Math.max(offset, -3) : offset) : 0, this.time);
    this.clearView(dt);
    CrowdView.place(this.you, alpha, offset, this.youAt);
    CrowdView.place(this.him, alpha, offset, this.himAt);
    this.markers.group.visible = this.mode !== 'menu';
    this.markers.update(this.rig.view === 'third' ? this.youAt : null, this.himAt, this.danger, this.time);
    this.rig.camera.updateMatrixWorld();
    if (this.mode === 'playing') {
      this.ui.update(dt, world, this.threat(), (id) => {
        const p = list[id];
        if (!p?.active) return null;
        CrowdView.place(p, alpha, offset, this.v);
        this.v.y += p.look.height + 0.12;
        this.v.project(this.rig.camera);
        if (this.v.z > 1) return null;
        const margin = 80 / innerWidth;
        return {
          x: ((Math.max(-1 + margin * 2, Math.min(1 - margin * 2, this.v.x)) + 1) / 2) * innerWidth,
          y: ((1 - Math.min(0.55, this.v.y)) / 2) * innerHeight,
        };
      });
    }
    this.renderer.render(this.scene, this.rig.camera);
  }

  /** Third person only: keep signs, pillars and the train's roof out of the way. */
  private clearView(dt: number): void {
    const { rig, world } = this;
    const third = this.mode !== 'menu' && rig.view === 'third';
    const from = third ? rig.camera.position : null;
    this.obstacleView.update(from, rig.target);
    this.station.clearView(from, rig.target);
    this.trainView.setCutaway(third && (world.player.x >= THRESHOLD_X - 0.6 || rig.camera.position.x > EDGE_X - 0.4), dt);
  }

  /** Lower the render resolution when frames run long; never raise it mid-run. */
  private adaptResolution(elapsed: number): void {
    if (elapsed > 250) return;
    this.frameMs += (elapsed - this.frameMs) * 0.04;
    const R = CONFIG.render;
    if (++this.framesSinceResize < 90 || this.frameMs < R.slowFrameMs || this.pixelRatio <= R.minPixelRatio) return;
    this.framesSinceResize = 0;
    // The mirror is the most expensive luxury, so it goes first.
    if (this.station.floor.reflections) {
      this.station.floor.reflections = false;
      return;
    }
    this.pixelRatio = Math.max(R.minPixelRatio, this.pixelRatio * 0.82);
    this.resize();
  }
}

function newSeed(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}
