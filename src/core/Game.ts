import * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { CONFIG } from '../config';
import { CrowdView } from '../crowd/CrowdView';
import { Controls } from '../input/Controls';
import { DesktopInput } from '../input/DesktopInput';
import { TouchInput } from '../input/TouchInput';
import { CameraRig } from '../player/CameraRig';
import { TrainView } from '../train/TrainView';
import { I18n } from '../ui/i18n';
import { UI } from '../ui/UI';
import { THRESHOLD_X } from '../world/layout';
import { StationView } from '../world/StationView';
import { World } from '../world/World';
import type { SimEvent } from './events';
import { lerp } from './math';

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
  private spare = 0;
  private pixelRatio = 1;
  private frameMs = 16;
  private framesSinceResize = 0;
  private readonly v = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.LinearToneMapping;
    this.renderer.toneMappingExposure = 1;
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
    this.crowdView.assign(this.world.crowd.passengers);

    this.ui = new UI(uiRoot, new I18n(), {
      start: () => this.begin(),
      resume: () => this.resume(),
      restart: () => this.begin(),
      pause: () => this.pause(),
      toggleSound: () => this.audio.toggle(),
    });
    this.ui.setTouchMode(this.touch);
    this.touchInput = new TouchInput(this.ui.touch, this.controls);
    this.desktop = new DesktopInput(canvas, this.controls, {
      pause: () => this.pause(),
      restart: () => {
        if (this.mode === 'finished') this.begin();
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

  begin(): void {
    this.world.reset(newSeed());
    this.crowdView.assign(this.world.crowd.passengers);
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
    else if (this.mode === 'finished') this.ui.show(this.world.journey.outcome === 'boarded' ? 'won' : 'lost', this.spare);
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
    if (this.mode === 'playing') world.player.look(look.yaw, look.pitch);

    this.accumulator = Math.min(this.accumulator + dt, step * maxStepsPerFrame);
    while (this.accumulator >= step) {
      this.accumulator -= step;
      this.lastTrainOffset = world.train.offset;
      world.step(step, controls, this.mode !== 'menu');
      this.trainOffset = world.train.offset;
    }
    world.events.drain(this.onEvent);
    if (world.journey.outcome && !this.resultShown && world.journey.timeSinceOutcome > CONFIG.ui.resultDelay) this.finish();
    this.audio.update(world.train, Math.min(1, world.player.pressedBy / 3));
  }

  private onEvent = (e: SimEvent): void => {
    switch (e.type) {
      case 'shove':
        this.rig.onShove(e.hits);
        this.audio.shove(e.hits);
        if (e.hits > 0 && this.touch) navigator.vibrate?.(35);
        break;
      case 'shoveDenied':
        this.ui.flashStamina();
        this.audio.denied();
        break;
      case 'footstep':
        this.audio.footstep(e.sprint);
        break;
      case 'bark':
        this.ui.bark(e.agent, e.kind);
        break;
      case 'phase':
        if (e.phase === 'doorsOpening' || e.phase === 'doorsClosing') this.audio.doors();
        if (e.phase === 'closingWarning') this.audio.warning();
        break;
      case 'outcome':
        this.spare = this.world.train.secondsUntilSealed;
        this.audio.result(e.outcome === 'boarded');
        break;
    }
  };

  private draw(dt: number): void {
    const { world } = this;
    const alpha = this.accumulator / CONFIG.sim.step;
    const offset = lerp(this.lastTrainOffset, this.trainOffset, alpha);
    const list = world.crowd.passengers;
    this.trainView.update(world.train, this.mode === 'menu' ? world.train.offset : offset);
    this.crowdView.update(list, alpha, this.mode === 'menu' ? world.train.offset : offset, this.time);
    this.station.update(this.mode === 'paused' ? 0 : dt, world.train);
    if (this.mode === 'menu') this.rig.title(this.time);
    else this.rig.update(dt, world.player, alpha, world.player.x >= THRESHOLD_X ? offset : 0, this.time);
    if (this.mode === 'playing') {
      this.ui.update(dt, world, (id) => {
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
