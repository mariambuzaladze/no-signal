import * as THREE from 'three';
import { clamp, damp, Rng } from '../../core/math';
import { dress, pickArchetype, type Appearance } from '../../crowd/archetypes';
import type { Figure, Pose } from '../../crowd/CrowdView';
import type { Infected } from '../sim/Infected';

/** Passengers' clothes, drained of colour. */
function pallid(rng: Rng): Appearance {
  const look = dress(pickArchetype(rng), 0.235, rng);
  const c = new THREE.Color();
  const mix = (hex: number, to: number, k: number): number => c.set(hex).lerp(new THREE.Color(to), k).getHex();
  return {
    ...look, phone: false,
    skin: mix(look.skin, 0x8f9d94, 0.72),
    top: mix(look.top, 0x2a2d2c, 0.4),
    accent: mix(look.accent, 0x2a2d2c, 0.35),
  };
}

/** Body language: how each mood looks. The simulation knows nothing about it. */
export class InfectedFigure implements Figure {
  readonly look: Appearance;
  readonly pose: Required<Pose> = { lift: 0, lean: 0, reach: 0, tuck: 0, head: { yaw: 0, pitch: 0, tilt: 0 } };
  stagger = 0;
  private readonly droop: number;
  private readonly tilt: number;

  constructor(readonly body: Infected, rng: Rng) {
    this.look = pallid(rng);
    this.droop = rng.range(0.05, 0.24);
    this.tilt = rng.range(-0.14, 0.14);
  }

  get id(): number { return this.body.id; }
  get active(): boolean { return this.body.active; }
  get x(): number { return this.body.x; }
  get z(): number { return this.body.z; }
  get prevX(): number { return this.body.prevX; }
  get prevZ(): number { return this.body.prevZ; }
  get heading(): number { return this.body.heading; }
  get stride(): number { return this.body.stride; }
  get pace(): number { return this.body.mood === 'down' ? 0 : this.body.pace; }
  /** Staggers and falls backwards. */
  get staggerX(): number { return -Math.sin(this.body.heading); }
  get staggerZ(): number { return -Math.cos(this.body.heading); }

  /** 0..1 brightness of the eyes, and how red they are. */
  get eyes(): [glow: number, red: number] {
    switch (this.body.mood) {
      case 'suspicious': return [0.3, 0];
      case 'alerted': return [this.body.act === 'inspect' ? 1 : 0.7, 0.1];
      case 'aggressive': return [1, 1];
      default: return [0, 0];
    }
  }

  update(dt: number, time: number): void {
    const { act, actTime, mood } = this.body;
    const p = this.pose;
    let lean = 0;
    let reach = 0;
    let pitch = this.droop;
    let tilt = this.tilt;
    let rate = 7;
    let shake = 0;
    if (mood === 'suspicious') [pitch, tilt] = [-0.04, 0];
    else if (mood === 'alerted') {
      [lean, pitch, tilt] = [0.06, -0.06, 0.1];
      // Leans in and slowly tips its head: too close, and in no hurry.
      if (act === 'inspect') {
        lean = 0.1 + 0.07 * Math.min(1, actTime / 2);
        tilt = Math.sin(actTime * 1.15) * 0.42;
        pitch = 0.02;
      }
    } else if (mood === 'aggressive') {
      rate = 14;
      [lean, reach, pitch, tilt] = [0.24, 0.72, -0.2, 0];
      if (act === 'warn') [lean, reach, shake] = [-0.12, 0.35, 1];
      if (act === 'hold') [lean, reach, shake] = [0.16, 1, 0.6];
      if (act === 'reel') [lean, reach] = [-0.1, 0.1];
      if (act === 'search') [lean, reach] = [0.12, 0.15];
    } else if (mood === 'down') [lean, reach, pitch, tilt, rate] = [-1.5, 0.1, 0, 0.3, 5];
    const k = damp(rate, dt);
    p.lean += (lean - p.lean) * k;
    p.reach += (reach - p.reach) * k;
    p.lift += ((mood === 'down' ? 0.13 : 0) - p.lift) * k;
    p.head.pitch += (pitch - p.head.pitch) * k;
    p.head.tilt += (tilt - p.head.tilt) * k;
    p.head.yaw = this.body.headYaw + Math.sin(time * 43 + this.id) * 0.09 * shake;
    this.stagger = act === 'reel' ? clamp(0.9 - actTime, 0, 0.45) : 0;
  }
}

/** Eyes that catch the light: dark while they wait, pale when they look, red when they attack. */
export class EyesView {
  readonly mesh: THREE.InstancedMesh;
  private readonly color = new THREE.Color();

  constructor(max: number) {
    const one = new THREE.SphereGeometry(0.0095, 14, 9);
    const g = new THREE.BufferGeometry();
    const pos: number[] = [];
    const src = one.toNonIndexed().getAttribute('position');
    for (const s of [-1, 1]) for (let i = 0; i < src.count; i++) pos.push(src.getX(i) + s * 0.033, src.getY(i) + 0.148, src.getZ(i) + 0.093);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ toneMapped: false }), max);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, this.color);
  }

  place(i: number, head: THREE.Matrix4, [glow, red]: [number, number]): void {
    if (glow === 0) this.mesh.setMatrixAt(i, NOWHERE);
    else this.mesh.setMatrixAt(i, head);
    this.mesh.setColorAt(i, this.color.setRGB(glow, glow * (0.95 - red * 0.85), glow * (0.82 - red * 0.76)));
  }
  flush(count: number): void {
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);
