import * as THREE from 'three';
import { CONFIG } from '../config';
import { PartBuilder, planeUV } from './geometry';
import { ESCALATOR_FOOT, ESCALATOR_HEAD, VESTIBULE_Y } from './layout';
import { sign } from './textures';
import { arch, panelMesh } from './StationView';

const L = CONFIG.layout;
const E = L.escalator;
const HALF = L.platformHalfLength;
const STEP = 0.4;
const Y = VESTIBULE_Y;

export interface Access {
  group: THREE.Group;
  update(dt: number): void;
}

/**
 * The way in, as scenery: ticket hall with gates, three escalators in a sloping tunnel, and
 * the landing. The escalator tunnel follows photographs; the ticket hall is an approximation.
 */
export function buildAccess(floorMap: THREE.Texture): Access {
  const group = new THREE.Group();
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const glowing = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const solid = new PartBuilder();
  const lamps = new PartBuilder();

  // White tunnel lining swept from the end wall, along the landing, up the incline.
  const w = E.halfWidth + 0.15;
  const profile: [number, number][] = [[-w, 0], [-w, 2.3]];
  for (let i = 1; i < 16; i++) {
    const a = Math.PI * (1 - i / 16);
    profile.push([Math.cos(a) * w, 2.3 + Math.sin(a) * 1.6]);
  }
  profile.push([w, 2.3], [w, 0]);
  const path: [number, number][] = [[-HALF + 0.01, 0], [ESCALATOR_FOOT, 0]];
  for (let i = 1; i <= 8; i++) path.push([ESCALATOR_FOOT - (E.run * i) / 8, (Y * i) / 8]);
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => void pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let s = 0; s < path.length - 1; s++) for (let i = 0; i < profile.length - 1; i++) {
    const [z0, y0] = path[s]!;
    const [z1, y1] = path[s + 1]!;
    const [xa, ya] = profile[i]!;
    const [xb, yb] = profile[i + 1]!;
    quad([xa, ya + y0, z0], [xb, yb + y0, z0], [xb, yb + y1, z1], [xa, ya + y1, z1]);
  }
  const lining = new THREE.BufferGeometry();
  lining.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  lining.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  lining.computeVertexNormals();
  solid.add(lining, 0xd3d6d9);

  /** A box laid along the incline, `lift` metres above the step line. */
  const angle = Math.atan(E.slope);
  const length = Math.hypot(E.run, Y);
  const slanted = (x: number, lift: number, width: number, height: number, color: number, to = solid): void => {
    const g = new THREE.BoxGeometry(width, height, length + 0.5);
    g.rotateX(angle);
    g.translate(x, Y / 2 + lift, (ESCALATOR_FOOT + ESCALATOR_HEAD) / 2);
    to.add(g, color);
  };
  for (const x of [-2.02, -0.675, 0.675, 2.02]) {
    slanted(x, 0.42, 0.2, 0.95, 0x9da2a7);
    slanted(x, 0.93, 0.26, 0.04, 0xc5c9cc);
    for (const s of Math.abs(x) > 1 ? [-Math.sign(x)] : [-1, 1]) slanted(x + s * 0.09, 1.0, 0.07, 0.07, 0x141516);
    // Newels at the foot and head.
    for (const [z, y] of [[ESCALATOR_FOOT + 0.45, 0], [ESCALATOR_HEAD - 0.45, Y]] as const) {
      solid.box(x, y, z, 0.24, y + 1.0, 1.1, 0x9da2a7).box(x, y + 1.0, z, 0.27, y + 1.05, 1.16, 0x141516);
    }
  }
  slanted(0, -0.35, w * 2, 0.1, 0x2a2c2e);
  solid.box(0, -0.12, (-HALF + ESCALATOR_FOOT) / 2, w * 2, 0.004, E.landing + 0.02, 0x6f726e);
  for (const x of E.lanes) solid.box(x, 0, ESCALATOR_FOOT + 0.35, 1.0, 0.012, 0.75, 0x9ea3a6);
  for (let i = 0; i < 7; i++) {
    const z = ESCALATOR_FOOT - 0.6 - i * 2.4;
    lamps.box(0, floorAt(z) + 3.78, z, 0.95, floorAt(z) + 3.84, 0.16, 0xf6f9ff);
  }

  // Ticket hall above.
  const back = ESCALATOR_HEAD - 14;
  const mid = (ESCALATOR_HEAD + back) / 2;
  const top = Y + 3.7;
  const wide = 11;
  solid.box(0, Y - 0.2, (ESCALATOR_HEAD - 0.02 + back) / 2, wide, Y, 14, 0x85888a);
  solid.box(0, top, mid - 0.5, wide, top + 0.2, 15, 0xe8ebee);
  for (const s of [-1, 1]) {
    solid.box(s * (wide / 2), Y, mid, 0.2, top, 14, 0xc3c1ba, 0.8);
    solid.box(s * (wide / 2 - 0.12), Y, mid, 0.06, Y + 1.1, 14, 0x74797d);
  }
  const front = new THREE.Shape([[-wide / 2, 0], [wide / 2, 0], [wide / 2, 3.7], [-wide / 2, 3.7]].map(([x, y]) => new THREE.Vector2(x, y)));
  front.holes.push(arch(0, w, 0, 2.3, 3.55));
  const wall = new THREE.ShapeGeometry(front, 8);
  wall.translate(0, Y, ESCALATOR_HEAD);
  solid.add(wall, 0xc3c1ba, 0.85);
  // Glazed street doors at the back, showing grey daylight.
  solid.box(0, Y, back, wide, top, 0.2, 0xb5b3ac);
  for (const x of [-2.7, -0.9, 0.9, 2.7]) {
    lamps.box(x, Y + 0.1, back + 0.12, 1.5, Y + 2.3, 0.05, 0x9fb4c6);
    solid.box(x, Y + 1.0, back + 0.17, 1.5, Y + 1.06, 0.05, 0x44494e);
    for (const e of [-0.78, 0, 0.78]) solid.box(x + e, Y, back + 0.16, 0.06, Y + 2.4, 0.08, 0x44494e);
  }
  for (const x of [-2.6, 2.6]) for (let i = 0; i < 4; i++) lamps.box(x, top - 0.06, back + 2 + i * 3.3, 1.5, top - 0.02, 0.2, 0xf6f9ff);

  const tiles = planeUV(new THREE.PlaneGeometry(wide, 14), wide / 4.8, 14 / 4.8);
  tiles.rotateX(-Math.PI / 2);
  tiles.translate(0, Y + 0.004, mid);
  group.add(new THREE.Mesh(tiles, new THREE.MeshLambertMaterial({ map: floorMap })));

  // Gate line: steel cabinets, glass flaps, card readers, green arrows and red crosses.
  const gate = ESCALATOR_HEAD - 5.2;
  for (let i = 0; i <= 5; i++) {
    const x = -2.5 + i;
    solid.box(x, Y, gate, 0.24, Y + 1.0, 1.5, 0xa9aeb2).box(x, Y + 1.0, gate, 0.27, Y + 1.04, 1.54, 0x2a2d30);
    if (i === 5) break;
    const open = i < 3;
    lamps.box(x, Y + 0.72, gate - 0.76, 0.12, Y + 0.86, 0.02, open ? 0x35e07c : 0xff4030);
    lamps.box(x, Y + 1.045, gate - 0.45, 0.14, Y + 1.055, 0.2, 0x3f8fd0);
    for (const s of [0.24, 0.76]) solid.box(x + s, Y + 0.35, gate, open ? 0.05 : 0.46, Y + 1.35, open ? 0.4 : 0.03, 0x9cc3cf);
  }
  for (const s of [-1, 1]) {
    solid.box(s * 4.1, Y, gate, 2.7, Y + 1.0, 0.06, 0x8b9094);
    solid.box(s * 4.1, Y + 1.0, gate, 2.7, Y + 1.05, 0.08, 0x2a2d30);
  }
  // Card machines and the attendant's booth.
  for (const z of [gate - 3, gate - 4.3]) {
    solid.box(-wide / 2 + 0.42, Y, z, 0.6, Y + 1.85, 0.85, 0xb3262e);
    lamps.box(-wide / 2 + 0.74, Y + 1.05, z, 0.02, Y + 1.5, 0.55, 0xa8cfe6);
  }
  solid.box(3.9, Y, gate + 1.6, 1.5, Y + 1.05, 1.5, 0x74797d);
  solid.box(3.9, Y + 2.2, gate + 1.6, 1.6, Y + 2.35, 1.6, 0x74797d);
  for (const x of [3.2, 4.6]) for (const z of [0.9, 2.3]) solid.box(x, Y + 1, gate + z, 0.07, Y + 2.2, 0.07, 0x74797d);

  group.add(new THREE.Mesh(solid.build(), lit), new THREE.Mesh(lamps.build(), glowing));
  group.add(
    panelMesh(
      sign({ w: 1024, h: 176, bg: '#1d1f22', fg: '#f4f5f6', main: 'მატარებლებისკენ', sub: 'To trains', mainSize: 74, subSize: 42, arrow: 'up', band: '#c4242e' }),
      3.0, 0.516, [[0, Y + 3.0, gate + 0.6, Math.PI]],
    ),
    panelMesh(
      sign({ w: 1024, h: 256, fg: '#8f1b23', main: 'ვარკეთილი', sub: 'VARKETILI', mainSize: 138, subSize: 48 }),
      2.1, 0.525, [[-3.95, Y + 2.5, ESCALATOR_HEAD - 0.02, Math.PI], [3.95, Y + 2.5, ESCALATOR_HEAD - 0.02, Math.PI]], true,
    ),
    panelMesh(
      sign({ w: 512, h: 160, bg: '#b3262e', fg: '#ffffff', main: 'ბარათის შევსება', sub: 'Card top-up', mainSize: 50, subSize: 34 }),
      1.5, 0.47, [[-wide / 2 + 0.13, Y + 2.3, gate - 3.65, Math.PI / 2]],
    ),
  );

  // Moving steps: slide one step's length along the slope, then jump back unseen.
  const steps = new PartBuilder();
  for (let z = 0.3; z > -E.run - 0.3; z -= STEP) {
    const y = Math.max(0, Math.min(E.run, -z)) * E.slope;
    steps.box(0, y - 0.26, z, 1.0, y - 0.012, STEP, 0x54585c);
    steps.box(0, y - 0.014, z + STEP / 2 - 0.02, 1.0, y - 0.006, 0.035, 0xd8b93c);
  }
  const geometry = steps.build();
  const flights = E.lanes.map((x) => {
    const mesh = new THREE.Mesh(geometry, lit);
    mesh.position.set(x, 0, ESCALATOR_FOOT);
    group.add(mesh);
    return mesh;
  });
  let travelled = 0;

  return {
    group,
    update(dt) {
      travelled = (travelled + dt * E.speed) % STEP;
      flights.forEach((mesh, i) => {
        // The right-hand flight (seen from the platform) runs up.
        const k = i === 2 ? -travelled : travelled;
        mesh.position.set(E.lanes[i]!, -k * E.slope, ESCALATOR_FOOT + k);
      });
    },
  };
}

function floorAt(z: number): number {
  return Math.max(0, Math.min(E.run, ESCALATOR_FOOT - z)) * E.slope;
}
