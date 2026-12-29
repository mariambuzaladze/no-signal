import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Train } from '../train/Train';
import { buildAccess, type Access } from './AccessView';
import { PartBuilder, planeUV } from './geometry';
import { vaultY } from './layout';
import { LedClock } from './LedClock';
import { PolishedFloor } from './PolishedFloor';
import { graniteWall, lineMap, platformFloor, sign, vaultPanels } from './textures';

const L = CONFIG.layout;
const HALF = L.platformHalfLength;
const W = L.platformHalfWidth;
const OUT = W + L.trackWidth;
const TUNNEL = 165;
const LAMP_GAP = 4;
const LAMP_Y = L.vaultCrown - 0.32;

const CONCRETE = 0x4a4c4e;
const STEEL = 0x8b9094;

export type Place = [x: number, y: number, z: number, ry: number];

/**
 * Varketili as rebuilt in 2023-26, from photographs: one wide column-free vault clad in dark
 * metal panels, a lamp line along the crown, grey granite track walls and a polished floor.
 */
export class StationView {
  readonly group = new THREE.Group();
  readonly floor: PolishedFloor;
  private readonly clock = new LedClock();
  private readonly access: Access;
  private readonly hanging: { x: number; z: number; half: number; group: THREE.Group }[] = [];

  constructor(fog: THREE.Fog) {
    const stone = platformFloor();
    this.floor = new PolishedFloor(stone, fog);
    this.group.add(this.floor.group);
    this.vault();
    this.walls();
    this.structure();
    this.signs();
    this.access = buildAccess(stone);
    this.group.add(this.access.group);
  }

  update(dt: number, train: Train): void {
    this.clock.update(train);
    this.access.update(dt);
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m);
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    return mesh;
  }

  /** The arch, with lamp light baked into vertex colours. */
  private vault(): void {
    const across = 36;
    const along = 96;
    const pos: number[] = [];
    const uv: number[] = [];
    const color: number[] = [];
    const index: number[] = [];
    let arc = 0;
    let px = -OUT;
    let py: number = L.vaultSpring;
    for (let i = 0; i <= across; i++) {
      const a = Math.PI * (1 - i / across);
      const x = Math.cos(a) * OUT;
      const y = L.vaultSpring + Math.sin(a) * (L.vaultCrown - L.vaultSpring);
      arc += Math.hypot(x - px, y - py);
      px = x;
      py = y;
      for (let j = 0; j <= along; j++) {
        const z = -HALF + (j / along) * HALF * 2;
        pos.push(x, y, z);
        uv.push(z / 5, arc / 3.6);
        const nearLamp = Math.abs(((((z + LAMP_GAP / 2) % LAMP_GAP) + LAMP_GAP) % LAMP_GAP) - LAMP_GAP / 2);
        const d2 = x * x + (y - LAMP_Y) ** 2 + (nearLamp * 0.7) ** 2;
        // Lamp falloff, plus the cove strip washing up from the spring line.
        const light = 0.12 + 0.62 / (1 + d2 * 0.16) + 0.16 * Math.exp(-(y - L.vaultSpring) * 1.5);
        color.push(light * 0.97, light * 0.985, light * 1.02);
      }
    }
    const row = along + 1;
    for (let i = 0; i < across; i++) for (let j = 0; j < along; j++) {
      const a = i * row + j;
      index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setIndex(index);
    this.add(g, new THREE.MeshBasicMaterial({ map: vaultPanels(), vertexColors: true, side: THREE.DoubleSide }));

    // Lamps on the crown, and the dashed cove light above each track wall.
    const lamps = new PartBuilder();
    const mounts = new PartBuilder();
    for (let z = -HALF + LAMP_GAP / 2; z < HALF; z += LAMP_GAP) {
      lamps.box(0, LAMP_Y - 0.05, z, 0.17, LAMP_Y, 2.5, 0xf2f7ff);
      mounts.box(0, LAMP_Y, z, 0.26, LAMP_Y + 0.07, 2.64, 0x33363a);
      for (const e of [-1, 1]) mounts.box(0, LAMP_Y, z + e, 0.03, L.vaultCrown, 0.03, 0x33363a);
    }
    for (const s of [-1, 1]) for (let z = -HALF + 0.4; z < HALF; z += 0.8) {
      lamps.box(s * (OUT - 0.17), L.vaultSpring + 0.12, z, 0.05, L.vaultSpring + 0.24, 0.52, 0xc9d3de);
    }
    this.add(lamps.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.add(mounts.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  }

  private walls(): void {
    const b = new PartBuilder();
    const slab = (w: number, h: number, place: (g: THREE.BufferGeometry) => void, tint = 0xffffff): void => {
      const g = planeUV(new THREE.PlaneGeometry(w, h), w / 4.4, h / 1.9);
      place(g);
      b.add(g, tint, 0.6);
    };
    for (const s of [-1, 1]) {
      slab(HALF * 2, L.vaultSpring + L.trackDepth, (g) => {
        g.rotateY((-s * Math.PI) / 2);
        g.translate(s * OUT, (L.vaultSpring - L.trackDepth) / 2, 0);
      });
    }
    // End walls fill the arch around the tunnel mouths and, at the player's end, the escalators.
    for (const e of [-1, 1]) {
      const shape = new THREE.Shape();
      shape.moveTo(-OUT, -L.trackDepth);
      for (let i = 0; i <= 32; i++) {
        const x = -OUT + (i / 32) * OUT * 2;
        shape.lineTo(x, vaultY(x));
      }
      shape.lineTo(OUT, -L.trackDepth);
      for (const s of [-1, 1]) {
        const mid = s * (W + L.trackWidth / 2);
        shape.holes.push(arch(mid, L.trackWidth / 2 - 0.1, -L.trackDepth, 1.9, 3.3));
      }
      if (e < 0) shape.holes.push(arch(0, L.escalator.halfWidth + 0.15, 0, 2.3, 3.9));
      const g = new THREE.ShapeGeometry(shape, 8);
      const p = g.getAttribute('position');
      const uv = g.getAttribute('uv');
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 4.4, p.getY(i) / 1.9);
      if (e > 0) g.rotateY(Math.PI);
      g.translate(0, 0, e * HALF);
      b.add(g, 0xc4c8cc);
    }
    this.add(b.build(), new THREE.MeshLambertMaterial({ map: graniteWall(), vertexColors: true }));
  }

  private structure(): void {
    const b = new PartBuilder();
    const len = (HALF + TUNNEL) * 2;
    for (const s of [-1, 1]) {
      const mid = s * (W + L.trackWidth / 2);
      b.box(s * (W - 0.1), -L.trackDepth, 0, 0.18, -0.03, HALF * 2, CONCRETE);
      b.box(mid, -L.trackDepth - 0.2, 0, L.trackWidth, -L.trackDepth, len, 0x232425);
      for (const r of [-0.76, 0.76]) b.box(mid + r, -L.trackDepth, 0, 0.07, -L.trackDepth + 0.16, len, STEEL);
      // Covered third rail along the outer wall, as on all Soviet-built lines.
      b.box(s * (OUT - 0.42), -L.trackDepth + 0.18, 0, 0.2, -L.trackDepth + 0.36, len, 0x8a7f6a);
      for (let z = -HALF - 14; z < HALF + 14; z += 0.75) {
        b.box(mid, -L.trackDepth, z, 2.6, -L.trackDepth + 0.07, 0.24, 0x352f29);
      }
      // Coping and cable ledge where granite meets the vault.
      b.box(s * (OUT - 0.1), L.vaultSpring - 0.05, 0, 0.26, L.vaultSpring + 0.06, HALF * 2, 0x9a9fa3);
      for (const e of [-1, 1]) {
        const tz = e * (HALF + TUNNEL / 2 + 0.06);
        b.box(s * (OUT + 0.02), -L.trackDepth, tz, 0.2, 3.4, TUNNEL, 0x35373a);
        b.box(s * (W - 0.02), -L.trackDepth, tz, 0.2, 3.4, TUNNEL, 0x35373a);
        b.box(mid, 3.3, tz, L.trackWidth, 3.5, TUNNEL, 0x26282a);
        for (let i = 0; i < 13; i++) {
          const z = e * (HALF + 5.2 + i * 11);
          b.box(s * (OUT - 0.12), 0.95, z, 0.09, 1.06, 9.4, 0x101112);
          b.box(s * (OUT - 0.12), 1.25, z, 0.09, 1.33, 9.4, 0x101112);
          // Lining rings.
          b.box(mid, 3.2, z, L.trackWidth, 3.3, 0.3, 0x45484b);
          b.box(s * (OUT - 0.12), -L.trackDepth, z, 0.14, 3.3, 0.3, 0x45484b);
        }
        // Service gate onto the tunnel walkway.
        b.box(s * (W - 0.55), 0, e * (HALF - 0.1), 0.95, 1.1, 0.05, 0x6e7276);
      }
    }
    // Edge stones and the pale safety line of the real platform.
    for (const s of [-1, 1]) {
      b.box(s * (W - 0.17), -0.03, 0, 0.34, 0.006, HALF * 2, 0x7f827e);
      b.box(s * (W - 0.72), -0.02, 0, 0.11, 0.008, HALF * 2, 0xe9e4d3);
    }
    // Far end: a closed service door in the granite, and a fire cabinet.
    b.box(-0.9, 0, HALF - 0.04, 1.1, 2.15, 0.08, 0x5b6167);
    b.box(-0.45, 1.0, HALF - 0.1, 0.05, 1.16, 0.06, 0xc8ccd0);
    b.box(1.4, 0.7, HALF - 0.12, 0.62, 1.55, 0.24, 0xa8262d);
    this.add(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));

    const lamps = new PartBuilder();
    for (const s of [-1, 1]) for (const e of [-1, 1]) for (let i = 1; i < 10; i++) {
      lamps.box(s * (OUT - 0.1), 2.2, e * (HALF + i * 13), 0.06, 2.32, 0.5, 0xffd9a0);
    }
    this.add(lamps.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
  }

  private signs(): void {
    const wall = (x: number): number => (x > 0 ? -Math.PI / 2 : Math.PI / 2);
    // Station name in metal letters on the granite, repeated along both tracks.
    const names: Place[] = [];
    for (const z of [-25.6, -12.8, 0, 12.8, 25.6]) for (const x of [-OUT + 0.03, OUT - 0.03]) names.push([x, 1.32, z, wall(x)]);
    this.panel(
      sign({ w: 1024, h: 256, fg: '#f1f3f5', main: 'ვარკეთილი', sub: 'VARKETILI', mainSize: 138, subSize: 48 }),
      3.6, 0.9, names, true,
    );
    const maps: Place[] = [];
    for (const z of [-19.2, 6.4]) for (const x of [-OUT + 0.03, OUT - 0.03]) maps.push([x, 1.3, z, wall(x)]);
    this.panel(lineMap(), 5.4, 0.68, maps);

    this.hangSigns();
    // Exit is behind the player: a green lamp box over the escalators.
    this.panel(
      sign({ w: 768, h: 176, bg: '#0f6b3c', fg: '#ffffff', main: 'გასასვლელი', sub: 'Exit', mainSize: 74, subSize: 42, arrow: 'up' }),
      1.9, 0.435, [[0, 3.55 + 0.75, -HALF + 0.04, 0]],
    );
  }

  /** Name boards and clocks, each separate so the camera can hide the ones in its way. */
  private hangSigns(): void {
    const casing = new THREE.MeshLambertMaterial({ vertexColors: true });
    const both = (z: number, x: number, y: number): Place[] => [[x, y, z - 0.055, Math.PI], [x, y, z + 0.055, 0]];
    const hang = (x: number, z: number, half: number, box: PartBuilder, face: THREE.Object3D): void => {
      for (const d of [-half + 0.4, half - 0.4]) box.box(x + d, 3.4, z, 0.025, vaultY(x + d), 0.025, 0x3a3d41);
      const group = new THREE.Group();
      group.add(new THREE.Mesh(box.build(), casing), face);
      this.group.add(group);
      this.hanging.push({ x, z, half, group });
    };
    const name = sign({ w: 1024, h: 176, bg: '#1d1f22', fg: '#f4f5f6', main: 'ვარკეთილი', sub: 'Varketili', mainSize: 78, subSize: 40, band: '#c4242e' });
    for (const z of [-20.8, 4.8, 24]) {
      hang(0, z, 1.37, new PartBuilder().box(0, 3.06, z, 2.74, 3.54, 0.07, 0x1d1f22), panelMesh(name, 2.7, 0.464, both(z, 0, 3.3)));
    }
    for (const z of [-26, 12.8]) for (const s of [-1, 1]) {
      const faces = new PartBuilder();
      for (const [x, y, cz, ry] of both(z, s * 3.7, 3.15)) {
        const g = new THREE.PlaneGeometry(2.1, 0.328);
        g.rotateY(ry);
        g.translate(x, y, cz);
        faces.add(g, 0xffffff);
      }
      hang(s * 3.7, z, 1.08, new PartBuilder().box(s * 3.7, 2.96, z, 2.16, 3.34, 0.1, 0x17181a), this.clock.mesh(faces.build()));
    }
  }

  /** Hide hanging signs between a raised camera and what it looks at. Null shows them all. */
  clearView(camera: THREE.Vector3 | null, target: THREE.Vector3): void {
    for (const h of this.hanging) {
      if (!camera) {
        h.group.visible = true;
        continue;
      }
      const alongZ = h.z > Math.min(camera.z, target.z) - 1.5 && h.z < Math.max(camera.z, target.z) + 1;
      const alongX = h.x + h.half > Math.min(camera.x, target.x) - 1 && h.x - h.half < Math.max(camera.x, target.x) + 1;
      h.group.visible = !(alongZ && alongX);
    }
  }

  private panel(map: THREE.Texture, w: number, h: number, places: Place[], cutout = false): void {
    this.group.add(panelMesh(map, w, h, places, cutout));
  }
}

/** Many copies of one sign, merged into a single mesh. */
export function panelMesh(map: THREE.Texture, w: number, h: number, places: Place[], cutout = false): THREE.Mesh {
  const b = new PartBuilder();
  for (const [x, y, z, ry] of places) {
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY(ry);
    g.translate(x, y, z);
    b.add(g, 0xffffff);
  }
  return new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial({ map, color: 0xe2e4e6, alphaTest: cutout ? 0.4 : 0 }));
}

/** An arched opening for a wall shape. */
export function arch(cx: number, half: number, bottom: number, spring: number, crown: number): THREE.Path {
  const p = new THREE.Path();
  p.moveTo(cx - half, bottom);
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI * (1 - i / 14);
    p.lineTo(cx + Math.cos(a) * half, spring + Math.sin(a) * (crown - spring));
  }
  p.lineTo(cx + half, bottom);
  p.closePath();
  return p;
}
