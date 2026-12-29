import * as THREE from 'three';
import { CONFIG } from '../../config';
import { damp, lerp, Rng } from '../../core/math';
import { CrowdView } from '../../crowd/CrowdView';
import { TrainView } from '../../train/TrainView';
import { I18n } from '../../ui/i18n';
import { HorrorAudio } from '../audio/HorrorAudio';
import { Soundscape } from '../audio/Soundscape';
import type { HorrorEvent } from '../sim/events';
import { HorrorControls } from '../sim/HorrorControls';
import { HorrorWorld } from '../sim/HorrorWorld';
import { BOOTH } from '../sim/station';
import { HORROR } from '../tuning';
import { HorrorUI } from '../ui/HorrorUI';
import { HORROR_TEXT, type HorrorKey } from '../ui/text';
import { BottlesView } from './BottlesView';
import { DarkStation } from './DarkStation';
import { HandsView } from './HandsView';
import { HorrorInput } from './HorrorInput';
import { EyesView, InfectedFigure } from './InfectedFigure';
import { PropsView, type PropState } from './PropsView';

type Mode = 'menu' | 'playing' | 'paused' | 'finished';

/** Connects the horror simulation to the screen, the speakers and the keyboard. */
export class HorrorGame {
  readonly world = new HorrorWorld(newSeed());
  readonly renderer: THREE.WebGLRenderer;
  mode: Mode = 'menu';
  readonly controls = new HorrorControls();
  readonly camera = new THREE.PerspectiveCamera(72, 1, 0.05, 160);

  private readonly scene = new THREE.Scene();
  private readonly station: DarkStation;
  private readonly props = new PropsView();
  private readonly crowd = new CrowdView('high');
  private readonly eyes = new EyesView(64);
  private readonly train = new TrainView(HORROR.train.doors);
  private readonly hands: HandsView;
  private readonly bottles = new BottlesView();
  /** The train's headlamps and the light from its saloon. */
  private readonly headlamp = new THREE.SpotLight(0xffe9c4, 0, 60, 0.5, 0.7, 1.1);
  private readonly saloon = new THREE.PointLight(0xffe2b8, 0, 14, 1.3);
  private readonly input: HorrorInput;
  private readonly ui: HorrorUI;
  private readonly audio = new HorrorAudio();
  private readonly sound = new Soundscape(this.audio, this.world);
  private trainOffset = 0;
  private lastTrainOffset = 0;
  private figures: InfectedFigure[] = [];
  private last = 0;
  private accumulator = 0;
  private time = 0;
  private bob = 0;
  private pixelRatio = 1;
  private frameMs = 16;
  private framesSinceResize = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.pixelRatio = Math.min(devicePixelRatio, CONFIG.render.maxPixelRatioDesktop);

    const fog = new THREE.Fog(0x030405, 6, 62);
    this.scene.background = fog.color;
    this.scene.fog = fog;
    this.station = new DarkStation(fog);
    this.camera.rotation.order = 'YXZ';
    this.hands = new HandsView(this.camera);
    for (const mesh of this.crowd.group.children) mesh.castShadow = mesh.receiveShadow = mesh.renderOrder === 0;
    this.crowd.onHead = (i, head) => this.eyes.place(i, head, this.figures[i]!.eyes);
    this.scene.add(this.station.group, this.props.group, this.crowd.group, this.eyes.mesh, this.train.group, this.bottles.group, this.camera, this.headlamp, this.headlamp.target, this.saloon);
    this.emergencyLights();
    this.assign();

    this.ui = new HorrorUI(uiRoot, new I18n<HorrorKey>(HORROR_TEXT), {
      start: () => this.begin(),
      resume: () => this.resume(),
      toggleSound: () => this.audio.toggle(),
    });
    this.input = new HorrorInput(canvas, this.controls, {
      pause: () => this.pause(),
      restart: () => {
        if (this.mode !== 'menu') this.begin();
      },
      isPlaying: () => this.mode === 'playing',
    });
    addEventListener('resize', () => this.resize());
    addEventListener('blur', () => this.pause());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    this.resize();
    requestAnimationFrame(this.frame);
  }

  /** On their own battery: beside the booth, over the gate, and two dying ones further on. */
  private emergencyLights(): void {
    const lamp = (color: number, intensity: number, range: number, x: number, y: number, z: number): void => {
      const light = new THREE.PointLight(color, intensity, range, 1.5);
      light.position.set(x, y, z);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.12), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      bulb.position.set(x, y + 0.08, z);
      this.scene.add(light, bulb);
    };
    lamp(0x58d68a, 7, 13, 0, 3.6, -31.6);
    lamp(0xff8b38, 7, 11, BOOTH.x1 + 0.35, 2.55, -24.4);
    lamp(0xff3322, 4, 12, 1.5, 3.1, 0);
    lamp(0xff3322, 5, 16, 0, 3.8, 22);
  }

  private assign(): void {
    const rng = new Rng(newSeed());
    this.figures = this.world.horde.all.map((i) => new InfectedFigure(i, rng));
    this.crowd.assign(this.figures);
  }

  begin(): void {
    this.world.reset(newSeed());
    this.assign();
    this.accumulator = this.bob = 0;
    this.sound.reset();
    this.bottles.reset();
    this.enterPlay();
  }
  private enterPlay(): void {
    this.controls.clear();
    this.mode = 'playing';
    this.audio.resume();
    this.ui.show('playing');
    this.input.pointer.lock();
  }
  resume(): void {
    if (this.mode === 'paused') this.enterPlay();
  }
  pause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.input.release();
    this.input.pointer.unlock();
    this.audio.suspend();
    this.ui.show('paused');
  }
  private finish(): void {
    this.mode = 'finished';
    this.input.release();
    this.input.pointer.unlock();
    this.ui.show(this.world.outcome!.won ? 'won' : 'lost', this.world.outcome);
  }

  private resize(): void {
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.framesSinceResize = 0;
  }

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const elapsed = now - this.last;
    this.last = now;
    const dt = Math.min(elapsed / 1000, 0.1);
    if (this.mode === 'playing' || this.mode === 'finished') this.advance(dt);
    this.draw(this.mode === 'paused' ? 0 : dt);
    this.adaptResolution(elapsed);
  };

  private advance(dt: number): void {
    const { world, controls } = this;
    const { step, maxStepsPerFrame } = HORROR.sim;
    const look = controls.takeLook();
    const freedom = world.interaction?.target.kind === 'lever' ? HORROR.interact.look : 1;
    if (!world.outcome) world.player.look(look.yaw * freedom, look.pitch * freedom);
    this.accumulator = Math.min(this.accumulator + dt, step * maxStepsPerFrame);
    while (this.accumulator >= step) {
      this.accumulator -= step;
      this.lastTrainOffset = world.train.offset;
      world.step(step, controls);
      this.trainOffset = world.train.offset;
    }
    world.events.drain(this.onEvent);
    this.sound.update(dt);
    this.ui.update(dt, world);
    if (this.mode === 'playing' && world.outcome && world.sinceOutcome > HORROR.ui.resultDelay) this.finish();
  }

  private onEvent = (e: HorrorEvent): void => {
    this.sound.onEvent(e);
    if (e.type === 'announcement') this.ui.note('announcement', 6);
    if (e.type === 'cabinet') this.ui.note(e.found ? 'found' : 'nothing', 2.2);
    if (e.type === 'bottle') this.bottles.shatter(e.x, e.z);
  };

  private get propState(): PropState {
    const w = this.world;
    const now = w.interaction;
    return {
      power: w.power, opened: w.opened, medicine: w.medicine, hasMedicine: w.player.hasMedicine, gateOpen: w.outcome?.won === true,
      lever: now?.target.kind === 'lever' ? { to: now.target.power, progress: now.progress } : null,
    };
  }

  private draw(dt: number): void {
    const { world, camera } = this;
    this.time += dt;
    const alpha = this.accumulator / HORROR.sim.step;
    for (const f of this.figures) f.update(dt, this.time);
    // Jumps when a train is put on the line.
    const offset = Math.abs(this.trainOffset - this.lastTrainOffset) > 5 ? this.trainOffset : lerp(this.lastTrainOffset, this.trainOffset, alpha);
    const { running } = world.railway;
    this.crowd.update(this.figures, alpha, running ? offset : 0, this.time);
    this.eyes.flush(this.figures.length);
    this.station.update(dt, world.power === 'lights', this.time);
    this.props.update(dt, this.propState, this.time);
    this.train.update(world.train, offset);
    this.train.group.visible &&= running;
    this.trainLights(running ? offset : null);
    this.bottles.update(world.equipment.flying, this.time);

    if (this.mode === 'menu') {
      camera.position.set(1.3, 1.62, -30.2);
      camera.rotation.set(-0.02, Math.PI + 0.16 + Math.sin(this.time * 0.13) * 0.09, 0);
      this.hands.hide();
      this.renderer.render(this.scene, camera);
      return;
    }
    const p = world.player;
    const pace = Math.min(1.6, p.pace / HORROR.player.walkSpeed);
    this.bob += (pace - this.bob) * damp(8, dt);
    const phase = p.walked * (p.running ? 5.4 : 8.6);
    camera.position.set(
      lerp(p.prevX, p.x, alpha) + Math.cos(p.yaw) * Math.cos(phase / 2) * 0.012 * this.bob,
      HORROR.player.eyeHeight + Math.sin(phase) * 0.018 * this.bob + Math.sin(this.time * 1.3) * 0.004,
      lerp(p.prevZ, p.z, alpha) + (world.outcome?.reason === 'boarded' ? offset : 0) - Math.sin(p.yaw) * Math.cos(phase / 2) * 0.012 * this.bob,
    );
    const held = world.grab !== null;
    const shake = held ? 0.03 : 0;
    camera.rotation.set(p.pitch + Math.sin(this.time * 51) * shake, p.yaw + Math.sin(this.time * 43) * shake, Math.cos(phase / 2) * 0.004 * this.bob);
    this.hands.update(dt, p, phase, this.bob, held);
    this.renderer.render(this.scene, camera);
  }

  private trainLights(offset: number | null): void {
    const near = offset !== null && Math.abs(offset) < 120;
    this.headlamp.intensity = near && offset > -20 ? 60 : 0;
    this.saloon.intensity = near ? 7 : 0;
    if (offset === null) return;
    this.headlamp.position.set(6.5, 0.9, offset - 29.5);
    this.headlamp.target.position.set(6.1, 0.3, offset - 45);
    this.saloon.position.set(5.9, 2, offset);
  }

  /** Lower the quality when frames run long: first shadows, then resolution. */
  private adaptResolution(elapsed: number): void {
    if (elapsed > 250) return;
    this.frameMs += (elapsed - this.frameMs) * 0.04;
    const R = CONFIG.render;
    if (++this.framesSinceResize < 90 || this.frameMs < R.slowFrameMs || this.pixelRatio <= R.minPixelRatio) return;
    this.framesSinceResize = 0;
    if (this.hands.beam.castShadow) {
      this.hands.beam.castShadow = false;
      return;
    }
    this.pixelRatio = Math.max(R.minPixelRatio, this.pixelRatio * 0.82);
    this.resize();
  }
}

function newSeed(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}
