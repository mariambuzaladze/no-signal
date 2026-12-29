import * as THREE from 'three';
import { clamp, lerp } from '../core/math';
import { PartBuilder } from '../world/geometry';
import { floorY, THRESHOLD_X } from '../world/layout';
import { softSpot } from '../world/textures';
import type { Appearance } from './archetypes';

/** Anyone who can be drawn. Passengers fit as they are; runners through RunnerFigure. */
export interface Figure {
  readonly id: number;
  readonly look: Appearance;
  readonly active: boolean;
  readonly x: number;
  readonly z: number;
  readonly prevX: number;
  readonly prevZ: number;
  readonly heading: number;
  readonly stride: number;
  readonly pace: number;
  readonly stagger: number;
  readonly staggerX: number;
  readonly staggerZ: number;
  readonly pose?: Pose;
}
export interface Pose {
  /** Metres off the floor. */
  lift: number;
  /** Radians, forward. */
  lean: number;
  /** 0..1, both arms held out in front. */
  reach: number;
  /** 0..1, knees drawn up. */
  tuck: number;
  /** Head turned and tipped by hand, radians. Given: no idle glances or shifting of weight. */
  head?: { yaw: number; pitch: number; tilt: number };
}
const RELAXED: Pose = { lift: 0, lean: 0, reach: 0, tuck: 0 };

/** Room for growth; instanced buffers are allocated once and reused by every run. */
const MAX = 128;
const MODEL_HEIGHT = 1.75;
const HIP = 0.9;
const THIGH = 0.43;
const SHOULDER = 1.41;
const UPPER_ARM = 0.29;
const NECK = 1.5;

type Slot = 'body' | 'head' | 'thighL' | 'thighR' | 'shinL' | 'shinR' | 'armL' | 'armR' | 'foreL' | 'foreR';

interface Part {
  mesh: THREE.InstancedMesh;
  slots: Slot[];
  wears: (a: Appearance) => boolean;
  color: (a: Appearance) => number;
}

/** Mesh density: phones use fewer segments. Set before the geometry is built. */
let detail = 1;
const seg = (n: number, min: number): number => Math.max(min, Math.round(n * detail));

function lathe(profile: [number, number][], sx: number, sz: number, segments = 10): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg(segments, 5));
  g.scale(sx, 1, sz);
  return g;
}
function ball(r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, w = 10, h = 8): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, seg(w, 4), seg(h, 3));
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

/**
 * Draws all passengers with one instanced mesh per body part. White vertex colours take the
 * instance colour; darker ones (eyes, shoes, collars) stay dark whatever the clothing.
 */
export class CrowdView {
  readonly group = new THREE.Group();
  private readonly parts: Part[] = [];
  /** partIndex -> instance start index per passenger, or -1 when not worn. */
  private index: Int16Array[] = [];
  private readonly shadow: THREE.InstancedMesh;

  private readonly base = new THREE.Matrix4();
  private readonly tmp = new THREE.Matrix4();
  private readonly rot = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly qLean = new THREE.Quaternion();
  private readonly qPitch = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly slotM: Record<Slot, THREE.Matrix4> = {
    body: new THREE.Matrix4(), head: new THREE.Matrix4(),
    thighL: new THREE.Matrix4(), thighR: new THREE.Matrix4(), shinL: new THREE.Matrix4(), shinR: new THREE.Matrix4(),
    armL: new THREE.Matrix4(), armR: new THREE.Matrix4(), foreL: new THREE.Matrix4(), foreR: new THREE.Matrix4(),
  };

  constructor(quality: 'high' | 'low') {
    detail = quality === 'high' ? 0.9 : 0.6;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    const add = (
      geometry: THREE.BufferGeometry, slots: Slot[], color: Part['color'], wears: Part['wears'] = () => true,
    ): void => {
      const mesh = new THREE.InstancedMesh(geometry, material, MAX * slots.length);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color());
      this.parts.push({ mesh, slots, color, wears });
      this.group.add(mesh);
    };

    const W = 0xffffff;
    // Legs: thigh from the hip, shin and shoe from the knee.
    add(
      new PartBuilder().add(lathe([[0.001, -0.47], [0.058, -0.46], [0.068, -0.3], [0.088, -0.05], [0.08, 0.05], [0.001, 0.08]], 1, 1.08, 9), W).build(),
      ['thighL', 'thighR'], (a) => a.legs,
    );
    add(
      new PartBuilder().add(lathe([[0.001, -0.41], [0.056, -0.41], [0.05, -0.32], [0.062, -0.12], [0.057, 0.02], [0.001, 0.04]], 1, 1.1, 9), W).build(),
      ['shinL', 'shinR'], (a) => a.legs,
    );
    add(
      new PartBuilder()
        .add(ball(0.056, 0, -0.42, 0.065, 0.86, 0.66, 1.9, 9, 6), W)
        .box(0, -0.47, 0.055, 0.092, -0.445, 0.24, 0x555555)
        .build(),
      ['shinL', 'shinR'], (a) => a.shoes,
    );

    // Upper body, three outfits. Shoulders are separate ellipsoids so the outline is not a bottle.
    const shoulders = (b: PartBuilder): PartBuilder =>
      b.add(ball(0.076, -0.15, 1.382, -0.002, 1.12, 0.8, 0.86, 10, 7), W).add(ball(0.076, 0.15, 1.382, -0.002, 1.12, 0.8, 0.86, 10, 7), W);
    const jacket = shoulders(new PartBuilder())
      .add(lathe([[0.001, 0.83], [0.142, 0.83], [0.147, 0.86], [0.142, 0.9], [0.14, 1.02], [0.155, 1.2], [0.158, 1.33], [0.115, 1.44], [0.062, 1.49]], 1.24, 0.8, 14), W, 0.78)
      .add(lathe([[0.07, 1.44], [0.078, 1.5], [0.066, 1.52]], 1, 1, 12), 0xb8b8b8)
      .box(0, 0.86, 0.118, 0.01, 1.42, 0.022, 0x8a8a8a);
    for (const s of [-1, 1]) jacket.box(s * 0.105, 0.96, 0.098, 0.075, 0.972, 0.02, 0x777777);
    add(jacket.build(), ['body'], (a) => a.top, (a) => a.outfit === 'jacket');

    const rings: [number, number][] = [[0.001, 0.8], [0.13, 0.8]];
    for (let i = 0; i < 6; i++) {
      const y = 0.82 + i * 0.1;
      const r = 0.158 + Math.sin((i / 5) * Math.PI) * 0.012 + (i > 2 ? 0.008 : 0);
      rings.push([r, y + 0.018], [r + 0.007, y + 0.05], [r, y + 0.082], [r - 0.02, y + 0.1]);
    }
    rings.push([0.12, 1.45], [0.07, 1.5]);
    add(
      shoulders(new PartBuilder())
        .add(lathe(rings, 1.22, 0.9, 14), W, 0.72)
        .add(lathe([[0.07, 1.44], [0.095, 1.47], [0.092, 1.53], [0.07, 1.54]], 1, 1, 12), 0xd0d0d0)
        .box(0, 0.83, 0.15, 0.012, 1.44, 0.03, 0x6a6a6a)
        .build(),
      ['body'], (a) => a.top, (a) => a.outfit === 'puffer',
    );
    const coat = shoulders(new PartBuilder())
      .add(lathe([[0.001, 0.5], [0.188, 0.5], [0.178, 0.7], [0.152, 0.98], [0.146, 1.06], [0.158, 1.22], [0.16, 1.34], [0.115, 1.45], [0.065, 1.5]], 1.2, 0.84, 14), W, 0.7)
      .add(lathe([[0.066, 1.42], [0.09, 1.49], [0.074, 1.52]], 1, 1, 12), 0xc4c4c4)
      .box(0, 0.52, 0.14, 0.012, 1.2, 0.03, 0x707070)
      .add(lathe([[0.152, 1.02], [0.158, 1.03], [0.158, 1.06], [0.152, 1.07]], 1.2, 0.86, 14), 0x8c8c8c);
    for (const s of [-1, 1]) {
      const lapel = new THREE.BoxGeometry(0.05, 0.24, 0.012);
      lapel.rotateZ(-s * 0.28);
      lapel.rotateX(-0.1);
      lapel.translate(s * 0.05, 1.32, 0.125);
      coat.add(lapel, 0xb4b4b4);
    }
    add(coat.build(), ['body'], (a) => a.top, (a) => a.outfit === 'coat');

    // Arms bend at the elbow; the hand belongs to the forearm.
    add(
      new PartBuilder().add(lathe([[0.001, -0.31], [0.043, -0.3], [0.05, -0.12], [0.058, 0], [0.04, 0.05], [0.001, 0.06]], 1, 1.05, 9), W).build(),
      ['armL', 'armR'], (a) => a.top,
    );
    add(
      new PartBuilder().add(lathe([[0.001, -0.26], [0.036, -0.26], [0.04, -0.22], [0.045, -0.04], [0.04, 0.03], [0.001, 0.04]], 1, 1, 9), W).build(),
      ['foreL', 'foreR'], (a) => a.top,
    );
    add(
      new PartBuilder()
        .add(ball(0.04, 0, -0.305, 0.004, 0.62, 1.15, 0.95, 8, 6), W)
        .add(ball(0.03, 0, -0.355, 0.012, 0.65, 1.2, 0.95, 7, 5), W)
        .add(ball(0.014, 0, -0.31, 0.042, 0.8, 1.9, 0.9, 5, 4), W)
        .build(),
      ['foreL', 'foreR'], (a) => a.skin,
    );
    add(new PartBuilder().box(0.012, -0.4, 0.04, 0.012, -0.27, 0.075, 0x16181c).box(0.003, -0.392, 0.04, 0.004, -0.278, 0.066, 0xa8d4ff).build(),
      ['foreR'], () => 0xffffff, (a) => a.phone);

    // Head, measured from the base of the neck so it can turn and nod.
    const N = NECK;
    const face = new PartBuilder()
      .add(lathe([[0.056, -0.06], [0.05, 0.02], [0.05, 0.08]], 1, 1, 10), 0xd8d8d8)
      .add(ball(0.1, 0, 1.655 - N, -0.004, 0.86, 1.08, 1.02, 16, 12), W)
      .add(ball(0.074, 0, 1.592 - N, 0.018, 0.9, 0.98, 1, 14, 10), W)
      .add(ball(0.013, 0, 1.628 - N, 0.104, 0.9, 1.9, 0.9, 7, 6), 0xf0f0f0)
      .add(ball(0.0155, 0, 1.612 - N, 0.104, 1.15, 0.75, 0.9, 7, 5), 0xeaeaea);
    for (const s of [-1, 1]) {
      face.add(ball(0.019, s * 0.086, 1.635 - N, -0.004, 0.45, 1.35, 0.9, 7, 6), 0xe2e2e2);
      face.add(ball(0.0125, s * 0.033, 1.648 - N, 0.087, 1.3, 0.72, 0.6, 8, 6), 0xffffff);
      face.add(ball(0.0068, s * 0.033, 1.648 - N, 0.0945, 1, 1, 0.45, 7, 5), 0x1a120e);
      const brow = new THREE.BoxGeometry(0.034, 0.006, 0.01);
      brow.rotateZ(-s * 0.1);
      brow.translate(s * 0.034, 1.671 - N, 0.0915);
      face.add(brow, 0x3b2c24);
    }
    face.add(ball(0.021, 0, 1.578 - N, 0.083, 1, 0.24, 0.5, 9, 5), 0xb4655c);
    add(face.build(), ['head'], (a) => a.skin);

    /** Close-fitting shell over the skull, cut to a hairline and tipped back. */
    const cap = (r: number, theta: number, tilt: number, sy = 1.08): THREE.BufferGeometry => {
      const g = new THREE.SphereGeometry(r, seg(18, 8), seg(10, 5), 0, Math.PI * 2, 0, theta);
      g.scale(0.89, sy, 1.03);
      g.rotateX(tilt);
      g.translate(0, 1.659 - N, -0.008);
      return g;
    };
    const covered = (a: Appearance): boolean => a.headwear === 'headscarf';
    add(
      new PartBuilder().add(cap(0.108, 1.72, -0.62), W).add(ball(0.05, 0.012, 1.752 - N, 0.028, 1.4, 0.4, 1.05, 10, 6), W).build(),
      ['head'], (a) => a.hair, (a) => a.hairstyle === 'short' && !covered(a),
    );
    add(
      new PartBuilder().add(cap(0.105, 1.35, -1.15), W).build(),
      ['head'], (a) => a.hair, (a) => a.hairstyle === 'thin' && !covered(a),
    );
    add(
      new PartBuilder()
        .add(cap(0.111, 1.66, -0.52), W)
        .add(ball(0.088, 0, 1.56 - N, -0.05, 1.06, 1.5, 0.62, 12, 9), W)
        .add(ball(0.03, -0.083, 1.6 - N, 0.018, 0.6, 2.7, 1, 8, 7), W)
        .add(ball(0.03, 0.083, 1.6 - N, 0.018, 0.6, 2.7, 1, 8, 7), W)
        .build(),
      ['head'], (a) => a.hair, (a) => a.hairstyle === 'long' && !covered(a),
    );
    add(
      new PartBuilder().add(cap(0.109, 1.7, -0.6), W).add(ball(0.043, 0, 1.728 - N, -0.108, 1, 0.95, 0.9, 10, 8), W).build(),
      ['head'], (a) => a.hair, (a) => a.hairstyle === 'bun' && !covered(a),
    );
    add(
      new PartBuilder()
        .add(cap(0.116, 1.42, -0.24, 1.14), W)
        .add(lathe([[0.1, 1.655 - N], [0.107, 1.66 - N], [0.107, 1.695 - N], [0.1, 1.7 - N]], 0.93, 1.06, 18), 0xcfcfcf)
        .build(),
      ['head'], (a) => a.accent, (a) => a.headwear === 'beanie',
    );
    add(
      new PartBuilder()
        .add(ball(0.122, 0, 1.722 - N, 0.004, 0.94, 0.42, 1.08, 14, 7), W)
        .add(ball(0.075, 0, 1.703 - N, 0.092, 1.0, 0.16, 0.8, 12, 5), 0xc0c0c0)
        .build(),
      ['head'], (a) => a.accent, (a) => a.headwear === 'flatcap',
    );
    add(
      new PartBuilder()
        .add(cap(0.115, 1.62, -0.46, 1.1), W)
        .add(ball(0.09, 0, 1.57 - N, -0.03, 1.08, 1.1, 0.86, 12, 8), W)
        .add(ball(0.03, 0, 1.51 - N, 0.066, 1.3, 0.8, 0.8, 8, 6), 0xd8d8d8)
        .build(),
      ['head'], (a) => a.accent, covered,
    );
    // The inspector's peaked cap and waistcoat.
    add(
      new PartBuilder()
        .add(cap(0.113, 1.35, -0.18, 1.0), W)
        .add(ball(0.15, 0, 1.775 - N, -0.004, 0.96, 0.34, 1.0, 16, 7), W)
        .add(lathe([[0.108, 1.7 - N], [0.114, 1.705 - N], [0.114, 1.735 - N], [0.108, 1.74 - N]], 0.93, 1.04, 18), 0x222222)
        .add(ball(0.08, 0, 1.7 - N, 0.1, 1.05, 0.14, 0.85, 12, 5), 0x181818)
        .build(),
      ['head'], (a) => a.accent, (a) => a.headwear === 'cap',
    );
    add(
      new PartBuilder()
        .add(lathe([[0.15, 0.92], [0.154, 0.95], [0.153, 1.05], [0.168, 1.2], [0.171, 1.33], [0.135, 1.42]], 1.24, 0.84, 14), W)
        .add(lathe([[0.158, 1.04], [0.166, 1.05], [0.17, 1.1], [0.16, 1.11]], 1.245, 0.845, 14), 0x9a9a9a)
        .build(),
      ['body'], () => 0xd8f01c, (a) => a.vest,
    );
    // Accessories.
    add(
      new PartBuilder()
        .add(lathe([[0.07, 1.44], [0.1, 1.46], [0.104, 1.5], [0.092, 1.54], [0.068, 1.545]], 1.05, 1.02, 14), W)
        .box(0.045, 1.2, 0.137, 0.065, 1.47, 0.025, 0xdadada)
        .build(),
      ['body'], (a) => a.accent, (a) => a.scarf,
    );
    // Straps hug the front of the chest, from shoulder to waist.
    const strap = (x: number): THREE.BufferGeometry => {
      const g = new THREE.TorusGeometry(0.15, 0.014, 5, 12, Math.PI);
      g.rotateZ(-Math.PI / 2);
      g.rotateY(-Math.PI / 2);
      g.scale(1.4, 0.95, 0.85);
      g.translate(x, 1.27, 0);
      return g;
    };
    add(
      new PartBuilder()
        .add(ball(0.17, 0, 1.17, -0.2, 0.86, 1.22, 0.55, 12, 9), W)
        .add(ball(0.11, 0, 1.08, -0.27, 0.95, 0.85, 0.5, 10, 7), 0xcccccc)
        .add(strap(-0.12), 0x777777)
        .add(strap(0.12), 0x777777)
        .build(),
      ['body'], (a) => a.accent, (a) => a.bag === 'backpack',
    );
    add(
      new PartBuilder()
        .box(-0.27, 0.72, 0.0, 0.09, 1.0, 0.32, W)
        .box(-0.215, 0.99, 0.0, 0.018, 1.45, 0.024, 0x777777)
        .build(),
      ['body'], (a) => a.accent, (a) => a.bag === 'tote',
    );

    const disc = new THREE.PlaneGeometry(0.95, 0.95);
    disc.rotateX(-Math.PI / 2);
    this.shadow = new THREE.InstancedMesh(
      disc,
      new THREE.MeshBasicMaterial({
        map: softSpot('rgba(0,0,0,.62)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false,
      }),
      MAX,
    );
    this.shadow.frustumCulled = false;
    this.shadow.renderOrder = 2;
    this.group.add(this.shadow);
  }

  /** Called with every head as it is placed, for things that belong on faces. */
  onHead: ((index: number, head: THREE.Matrix4) => void) | null = null;

  /** Assign instances and clothing colours for a new run. Allocates no GPU objects. */
  assign(list: readonly Figure[]): void {
    const color = new THREE.Color();
    const n = Math.min(list.length, MAX);
    this.index = this.parts.map((part) => {
      const map = new Int16Array(n).fill(-1);
      let next = 0;
      for (let i = 0; i < n; i++) {
        const look = list[i]!.look;
        if (!part.wears(look)) continue;
        map[i] = next;
        for (let s = 0; s < part.slots.length; s++) part.mesh.setColorAt(next + s, color.set(part.color(look)));
        next += part.slots.length;
      }
      part.mesh.count = next;
      part.mesh.instanceColor!.needsUpdate = true;
      return map;
    });
    this.shadow.count = n;
  }

  /** Interpolated world position of a passenger; those aboard move with the train. */
  static place(p: Figure, alpha: number, trainOffset: number, out: THREE.Vector3): THREE.Vector3 {
    const z = lerp(p.prevZ, p.z, alpha);
    return out.set(lerp(p.prevX, p.x, alpha), floorY(z), p.x >= THRESHOLD_X ? z + trainOffset : z);
  }

  update(list: readonly Figure[], alpha: number, trainOffset: number, time: number): void {
    const n = Math.min(list.length, MAX);
    const { base, tmp, rot, slotM } = this;
    for (let i = 0; i < n; i++) {
      const p = list[i]!;
      const size = p.active ? p.look.height / MODEL_HEIGHT : 0;
      CrowdView.place(p, alpha, trainOffset, this.pos);

      const run = clamp(p.pace / 1.4, 0, 1.15);
      const phase = (p.stride / (p.look.height * 0.8)) * Math.PI + p.id;
      const { lift, lean, reach, tuck, head } = p.pose ?? RELAXED;
      // Longer steps at a sprint.
      const stride = Math.sin(phase) * (0.5 + 0.3 * clamp((p.pace - 2.2) / 2, 0, 1)) * run * (1 - tuck);
      const off = clamp(p.stagger * 2.2, 0, 1);
      const still = 1 - Math.min(1, run * 1.6);
      const breath = Math.sin(time * 1.5 + p.id * 1.7);
      const shift = p.pose?.head ? 0 : Math.sin(time * 0.37 + p.id * 2.3) * still;

      // Lean along the push when staggered; shift weight at rest.
      this.pos.y += Math.abs(Math.cos(phase)) * 0.022 * run - 0.012 * run + lift;
      this.axis.set(p.staggerZ, 0, -p.staggerX);
      this.qLean.setFromAxisAngle(this.axis, off * 0.36);
      this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, p.heading + shift * 0.09);
      this.q.multiply(this.qPitch.setFromAxisAngle(RIGHT, lean));
      this.qLean.multiply(this.q);
      this.scale.set(size * p.look.girth, size, size * p.look.girth);
      base.compose(this.pos, this.qLean, this.scale);

      slotM.body.copy(base);
      const joint = (slot: Slot, parent: Slot, x: number, y: number, rx: number, rz = 0, ry = 0): void => {
        rot.makeRotationFromEuler(euler.set(rx, ry, rz));
        rot.setPosition(x, y, 0);
        slotM[slot].multiplyMatrices(slotM[parent], rot);
      };
      // Knees bend on the forward swing of each leg.
      const bendL = Math.max(0, Math.cos(phase)) * 0.85 * run;
      const bendR = Math.max(0, -Math.cos(phase)) * 0.85 * run;
      joint('thighL', 'body', 0.088, HIP, -stride - off * 0.35 - bendL * 0.25 - tuck * 1.35, 0.02 + shift * 0.02);
      joint('thighR', 'body', -0.088, HIP, stride + off * 0.25 - bendR * 0.25 - tuck * 0.9, -0.02 + shift * 0.02);
      joint('shinL', 'thighL', 0, -THIGH, 0.04 + bendL + off * 0.3 + tuck * 1.5);
      joint('shinR', 'thighR', 0, -THIGH, 0.04 + bendR + off * 0.2 + tuck * 1.2);

      // Arms: counter-swing, phone in hand, or thrown up when shoved.
      const flail = off * (1.2 + Math.sin(time * 19 + p.id) * 0.3);
      const texting = p.look.phone ? still * (1 - off) : 0;
      joint('armL', 'body', 0.215, SHOULDER, stride * 0.75 * (1 - reach) - flail - reach * 1.35 + breath * 0.012, 0.13 + off * 0.45);
      joint('armR', 'body', -0.215, SHOULDER, -stride * 0.75 * (1 - reach) - reach * 1.35 - flail * 0.85 - texting * 0.42 - breath * 0.012, -0.13 - off * 0.45 + texting * 0.1);
      joint('foreL', 'armL', 0, -UPPER_ARM, -0.22 - run * 0.35 - off * 0.8);
      joint('foreR', 'armR', 0, -UPPER_ARM, -0.22 - run * 0.35 - off * 0.8 - texting * 1.55, texting * 0.45);
      // Look around now and then; phone users look down.
      const glance = Math.sin(time * 0.6 + p.id * 3.1) * Math.sin(time * 0.23 + p.id);
      if (head) joint('head', 'body', 0, NECK, head.pitch, head.tilt, head.yaw);
      else joint('head', 'body', 0, NECK, texting * 0.42 + 0.03 - off * 0.2, 0, glance * 0.7 * still * (1 - texting * 0.8));
      this.onHead?.(i, slotM.head);

      for (let k = 0; k < this.parts.length; k++) {
        const at = this.index[k]![i]!;
        if (at < 0) continue;
        const part = this.parts[k]!;
        for (let s = 0; s < part.slots.length; s++) part.mesh.setMatrixAt(at + s, slotM[part.slots[s]!]);
      }
      tmp.makeScale(size, 1, size);
      tmp.setPosition(this.pos.x, floorY(this.pos.z) + 0.02, this.pos.z);
      this.shadow.setMatrixAt(i, tmp);
    }
    for (const part of this.parts) part.mesh.instanceMatrix.needsUpdate = true;
    this.shadow.instanceMatrix.needsUpdate = true;
  }
}

const euler = new THREE.Euler();
const RIGHT = new THREE.Vector3(1, 0, 0);
