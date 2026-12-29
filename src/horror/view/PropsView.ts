import * as THREE from 'three';
import { damp, Rng } from '../../core/math';
import { PartBuilder, planeUV } from '../../world/geometry';
import { canvasTexture, sign } from '../../world/textures';
import { BOOTH, BROKEN_SPEAKER, CABINETS, HOARDING, NOTCHES, OBSTACLES, SPEAKERS, type Power } from '../sim/station';

/** What the props need to know about the run. */
export interface PropState {
  power: Power;
  /** 0..1 while the lever is being pulled, and where to. */
  lever: { to: Power; progress: number } | null;
  opened: readonly boolean[];
  medicine: number;
  hasMedicine: boolean;
  gateOpen: boolean;
}

const lambert = (o: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial(o);

/** Ribbed site sheeting, stained along the bottom. */
function sheeting(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g) => {
    const rng = new Rng(5);
    for (let i = 0; i < 32; i++) {
      const s = g.createLinearGradient(i * 16, 0, i * 16 + 16, 0);
      s.addColorStop(0, '#4d5d66');
      s.addColorStop(0.45, '#7b8d95');
      s.addColorStop(1, '#4a5860');
      g.fillStyle = s;
      g.fillRect(i * 16, 0, 16, 512);
    }
    g.fillStyle = 'rgba(20,24,26,.75)';
    g.fillRect(0, 0, 5, 512);
    for (let i = 0; i < 260; i++) {
      const h = rng.range(8, 130);
      g.fillStyle = `rgba(${rng.next() > 0.5 ? '70,44,28' : '18,20,20'},${rng.range(0.03, 0.2)})`;
      g.fillRect(rng.range(0, 512), 512 - h, rng.range(2, 22), h);
    }
  }, true);
}

const NOTCH_TEXT: Record<Power, [string, string]> = {
  speakers: ['ხმა', 'SPEAKERS'], lights: ['განათება', 'LIGHTS'], train: ['მატარებელი', 'TRAIN'],
};

/** Everything the catastrophe added to the platform: hoarding, booth, cabinets, gate, speakers. */
export class PropsView {
  readonly group = new THREE.Group();
  private readonly handle = new THREE.Group();
  private readonly pilots = new Map<Power, THREE.MeshBasicMaterial>();
  private readonly cabinetDoors: THREE.Object3D[] = [];
  private readonly boxes: THREE.Object3D[] = [];
  private readonly wings: THREE.Object3D[] = [];
  private readonly padlock: THREE.Object3D;

  constructor() {
    this.hoarding();
    this.booth();
    CABINETS.forEach((_, i) => this.cabinet(i));
    this.padlock = this.gate();
    this.smallThings();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
  }

  private hoarding(): void {
    const map = sheeting();
    const sheets = new PartBuilder();
    const frame = new PartBuilder();
    const wall = (w: number, x: number, z: number, ry: number, h: number): void => {
      const g = planeUV(new THREE.PlaneGeometry(w, h), w / 2.4, 1);
      g.rotateY(ry);
      g.translate(x, h / 2, z);
      sheets.add(g, 0xffffff);
    };
    const { x0, x1, z0, z1, height } = HOARDING;
    const mx = (x0 + x1) / 2;
    const len = z1 - z0;
    wall(len, x1, 0, Math.PI / 2, height);
    wall(len, x0, 0, -Math.PI / 2, height);
    wall(x1 - x0, mx, z1, 0, height);
    wall(x1 - x0, mx, z0, Math.PI, height);
    wall(len, -4.94, 0, Math.PI / 2, height);
    for (let z = z0; z <= z1 + 0.01; z += 2.4) for (const x of [x0, x1]) frame.box(x, 0, z, 0.09, height + 0.12, 0.09, 0x4a4238);
    for (const x of [x0, x1]) frame.box(x, height - 0.02, 0, 0.12, height + 0.06, len, 0x4a4238);
    for (const z of [z0, z1]) frame.box(mx, height - 0.02, z, x1 - x0, height + 0.06, 0.12, 0x4a4238);
    // Two boards across the passage mouths, high enough to walk under.
    for (const z of [z0, z1]) frame.box(-4.02, 2.25, z, 1.86, 2.42, 0.05, 0x6b5a3e);
    frame.box(0, height, 0, 0.001, height + 0.001, 0.001, 0);
    this.group.add(new THREE.Mesh(sheets.build(), lambert({ map })), new THREE.Mesh(frame.build(), lambert({ vertexColors: true })));

    const notice = sign({ w: 512, h: 256, bg: '#c9a227', fg: '#17140c', main: 'რემონტი', sub: 'WORKS', mainSize: 96, subSize: 54 });
    for (const [x, z, ry] of [[mx, z0 - 0.02, Math.PI], [mx, z1 + 0.02, 0], [x1 + 0.02, -9.5, Math.PI / 2]] as const) {
      this.board(notice, 1.2, 0.6, x, 1.65, z, ry);
    }
  }

  private board(map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number): void {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lambert({ map }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    this.group.add(m);
  }

  private booth(): void {
    const { x0, x1, z0, z1, height } = BOOTH;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const b = new PartBuilder();
    b.box(mx, 0, mz, x1 - x0, 1.05, z1 - z0, 0x596268).box(mx, 2.2, mz, x1 - x0 + 0.1, height, z1 - z0 + 0.1, 0x3a4045);
    b.box(mx - 0.2, 1.05, mz, 0.6, 2.2, z1 - z0 - 0.2, 0x15181a);
    for (const z of [z0 + 0.05, z1 - 0.05]) for (const x of [x0 + 0.05, x1 - 0.05]) b.box(x, 1.05, z, 0.1, 2.2, 0.1, 0x3a4045);
    // Switch panel with three notches cut into a steel plate.
    b.box(x1 + 0.01, 0.95, mz, 0.05, 1.85, 2.05, 0x2b3033);
    b.box(x1 + 0.04, 1.32, mz, 0.02, 1.38, 1.5, 0x0c0d0e);
    this.group.add(new THREE.Mesh(b.build(), lambert({ vertexColors: true })));
    for (const n of NOTCHES) {
      const [ka, en] = NOTCH_TEXT[n.power];
      this.board(sign({ w: 384, h: 160, bg: '#d5d2c4', fg: '#17181a', main: ka, sub: en, mainSize: 50, subSize: 40 }), 0.56, 0.23, x1 + 0.045, 1.68, n.z, Math.PI / 2);
      const pilot = new THREE.MeshBasicMaterial({ toneMapped: false });
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), pilot);
      lamp.position.set(x1 + 0.05, 1.5, n.z);
      this.pilots.set(n.power, pilot);
      this.group.add(lamp);
    }
    const lever = new PartBuilder().box(0.09, -0.03, 0, 0.18, 0.03, 0.05, 0x8d9296).box(0.2, -0.17, 0, 0.06, 0.13, 0.06, 0xa9281f);
    this.handle.add(new THREE.Mesh(lever.build(), lambert({ vertexColors: true })));
    this.handle.position.set(x1 + 0.03, 1.35, NOTCHES[0]!.z);
    this.group.add(this.handle);
  }

  private cabinet(i: number): void {
    const c = CABINETS[i]!;
    const g = new THREE.Group();
    g.position.set(c.x, 0, c.z);
    g.rotation.y = c.heading;
    const W = 0xb9bfba;
    const b = new PartBuilder();
    b.box(0, 0, -0.17, 0.8, 1.9, 0.04, W).box(0, 0, 0, 0.8, 0.75, 0.38, W).box(0, 1.84, 0, 0.8, 1.9, 0.38, W);
    for (const s of [-1, 1]) b.box(s * 0.38, 0.75, 0, 0.04, 1.84, 0.38, W);
    for (const y of [1.1, 1.45]) b.box(0, y, -0.02, 0.72, y + 0.02, 0.3, 0x8b918d);
    // Torn packets and empty bottles.
    const rng = new Rng(70 + i);
    for (const y of [0.75, 1.12, 1.47]) for (let k = 0; k < 4; k++) {
      b.box(-0.28 + k * 0.17, y, rng.range(-0.1, 0.04), 0.07, y + rng.range(0.05, 0.15), 0.06, rng.pick([0x6d7f86, 0x8a6a4c, 0xa7a79d, 0x4c5f55]));
    }
    g.add(new THREE.Mesh(b.build(), lambert({ vertexColors: true })));

    const door = new THREE.Group();
    door.position.set(-0.38, 0, 0.2);
    const cross = canvasTexture(256, 384, (k) => {
      k.fillStyle = '#c6ccc7';
      k.fillRect(0, 0, 256, 384);
      k.fillStyle = '#1f8a4c';
      k.fillRect(104, 100, 48, 168);
      k.fillRect(44, 160, 168, 48);
    });
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.08, 0.025), lambert({ map: cross, emissive: 0x1a5c35, emissiveMap: cross, emissiveIntensity: 0.22 }));
    face.position.set(0.38, 1.3, 0);
    door.add(face);
    g.add(door);
    this.cabinetDoors.push(door);

    const box = new THREE.Mesh(
      new PartBuilder().box(0, 1.12, 0.05, 0.24, 1.27, 0.12, 0xe9ece8).box(0, 1.17, 0.112, 0.1, 1.2, 0.004, 0xc22a2a).box(0, 1.14, 0.112, 0.03, 1.23, 0.004, 0xc22a2a).build(),
      lambert({ vertexColors: true, emissive: 0x333333 }),
    );
    g.add(box);
    this.boxes.push(box);
    this.group.add(g);
  }

  /** Folding steel gate across the escalator landing. */
  private gate(): THREE.Object3D {
    for (const s of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(s * 2.2, 0, -31.92);
      const b = new PartBuilder();
      for (let i = 0; i <= 10; i++) b.box(-s * i * 0.22, 0.05, 0, 0.035, 2.2, 0.035, 0x6a7074);
      for (const y of [0.05, 1.05, 2.16]) b.box(-s * 1.1, y, 0, 2.2, y + 0.05, 0.045, 0x7c8286);
      wing.add(new THREE.Mesh(b.build(), lambert({ vertexColors: true })));
      this.wings.push(wing);
      this.group.add(wing);
    }
    const lock = new THREE.Mesh(new PartBuilder().box(0, 0.98, -31.86, 0.14, 1.16, 0.06, 0xb99b3c).box(0, 1.16, -31.86, 0.09, 1.23, 0.03, 0x9ba0a3).build(), lambert({ vertexColors: true }));
    this.group.add(lock);
    return lock;
  }

  private smallThings(): void {
    const b = new PartBuilder();
    for (const o of OBSTACLES) {
      if (o.kind !== 'crate') continue;
      b.box(o.x, 0, o.z, o.hx * 2, o.height, o.hz * 2, 0x6e5a3d, 0.7);
      for (const y of [0.05, o.height - 0.12]) b.box(o.x, y, o.z, o.hx * 2 + 0.03, y + 0.08, o.hz * 2 + 0.03, 0x54432c);
    }
    const speaker = (x: number, y: number, z: number, tilt: number): void => {
      const g = new THREE.BoxGeometry(0.34, 0.24, 0.24);
      g.rotateZ(tilt);
      g.translate(x, y, z);
      b.add(g, 0xa7aaa6);
      const cone = new THREE.BoxGeometry(0.02, 0.18, 0.18);
      cone.translate(0.175, 0, 0);
      cone.rotateZ(tilt);
      cone.translate(x, y, z);
      b.add(cone, 0x141516);
    };
    for (const s of SPEAKERS) speaker(s.x, s.y, s.z, 0);
    // Hangs from its cable.
    speaker(BROKEN_SPEAKER.x, BROKEN_SPEAKER.y, BROKEN_SPEAKER.z, -1.1);
    b.box(BROKEN_SPEAKER.x, BROKEN_SPEAKER.y, BROKEN_SPEAKER.z, 0.015, 2.6, 0.015, 0x101112);
    this.group.add(new THREE.Mesh(b.build(), lambert({ vertexColors: true })));
  }

  update(dt: number, s: PropState, time: number): void {
    const at = (p: Power): number => NOTCHES.find((n) => n.power === p)!.z;
    const from = at(s.power);
    // Heavy: it hangs for a moment, then goes over.
    const k = s.lever ? Math.max(0, (s.lever.progress - 0.55) / 0.45) ** 2 : 0;
    this.handle.position.z = s.lever ? from + (at(s.lever.to) - from) * k : from;
    this.handle.rotation.z = s.lever ? -0.25 - Math.sin(s.lever.progress * 34) * 0.04 : 0;
    for (const [power, lamp] of this.pilots) {
      const on = power === s.power && (!s.lever || Math.sin(time * 40) > 0);
      lamp.color.set(on ? 0xffb03a : 0x1d1206);
    }
    this.cabinetDoors.forEach((d, i) => (d.rotation.y += ((s.opened[i] ? -1.95 : 0) - d.rotation.y) * damp(5, dt)));
    this.boxes.forEach((b, i) => (b.visible = i === s.medicine && !s.hasMedicine));
    this.wings.forEach((w, i) => (w.rotation.y += ((s.gateOpen ? (i ? 1 : -1) * 1.35 : 0) - w.rotation.y) * damp(2.6, dt)));
    this.padlock.visible = !s.gateOpen;
  }
}
