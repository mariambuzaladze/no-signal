import * as THREE from 'three';
import { CONFIG } from '../config';
import { damp } from '../core/math';
import { PartBuilder } from '../world/geometry';
import { DOOR_COUNT, DOOR_Z, EDGE_X, FAR_X, INNER_X, TRAIN_HALF } from '../world/layout';
import { sign, softSpot } from '../world/textures';
import type { Train } from './Train';

const T = CONFIG.train;
const OUT = EDGE_X + T.wallOuter;
const BACK = FAR_X + 0.12;
const MID = (OUT + BACK) / 2;
const WIDTH = BACK - OUT;
const DOOR_H = 2.0;
const EAVES = 2.42;
const HALF_DOOR = T.doorWidth / 2;

/** Tbilisi's refurbished 81-717 livery: grey above, ribbed white below, red band, red eaves. */
const GREY = 0x85898b;
const WHITE = 0xe3e3df;
const RED = 0xb4242c;
const TRIM = 0x1b1c1f;
const LINING = 0xd6d4cd;
const UNCUT = 3.2;
const CAR_NUMBERS = ['0147', '0312', '0148'];

/** Three metro cars. Static parts are merged; only the door leaves move on their own. */
export class TrainView {
  readonly group = new THREE.Group();
  private readonly leaves: THREE.InstancedMesh;
  private readonly leafGlass: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private lastOpen = -1;
  /** Hides everything above it, so the third-person camera can look into the cars. */
  private readonly cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), UNCUT);
  private readonly signal = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });

  /** `doors`: the ones in use. The rest stay shut and carry no signal lamps. */
  constructor(doorsInUse: readonly number[] = DOOR_Z.map((_, i) => i)) {
    const body = new PartBuilder();
    const inside = new PartBuilder();
    const glass = new PartBuilder();
    const light = new PartBuilder();

    /** One stretch of side wall, painted in bands, with an optional window. */
    const wall = (x: number, z0: number, z1: number, window: boolean): void => {
      const d = z1 - z0;
      const z = (z0 + z1) / 2;
      const t = 0.14;
      const side = x < MID ? -1 : 1;
      body.box(x, -0.16, z, t, 0.62, d, WHITE);
      body.box(x, 0.62, z, t + 0.012, 0.84, d, RED);
      // Pressed ribs on the lower panels and two above the windows.
      for (const y of [0.02, 0.17, 0.32, 0.47]) body.box(x + side * 0.075, y, z, 0.022, y + 0.035, d, 0xf2f2ee);
      // White lining on the saloon side.
      const ix = x - side * 0.078;
      if (!window) {
        inside.box(ix, 0, z, 0.015, EAVES - 0.04, d, LINING);
        body.box(x, 0.84, z, t, EAVES, d, GREY);
        return;
      }
      const w = Math.min(1.7, d - 0.5);
      const lo = 0.98;
      const hi = 1.86;
      body.box(x, 0.84, z, t, lo, d, GREY).box(x, hi, z, t, EAVES, d, GREY);
      const post = (d - w) / 2;
      inside.box(ix, 0, z, 0.015, lo, d, LINING).box(ix, hi, z, 0.015, EAVES - 0.04, d, LINING);
      for (const s of [-1, 1]) inside.box(ix, lo, z + s * (w / 2 + post / 2), 0.015, hi, post, LINING);
      body.box(x, lo, z0 + post / 2, t, hi, post, GREY).box(x, lo, z1 - post / 2, t, hi, post, GREY);
      for (const y of [1.12, 1.4, 1.68]) for (const s of [-1, 1]) {
        body.box(x + side * 0.075, y, z + s * (w / 2 + post / 2), 0.018, y + 0.025, post - 0.12, 0x9a9ea0);
      }
      glass.box(x, lo, z, 0.02, hi, w, 0x8fa3aa);
      const f = t + 0.03;
      body.box(x, lo - 0.02, z, f, lo + 0.035, w + 0.08, TRIM).box(x, hi - 0.035, z, f, hi + 0.02, w + 0.08, TRIM);
      for (const s of [-1, 1]) body.box(x, lo, z + s * w / 2, f, hi, 0.055, TRIM);
      // Opening quarter-light along the top of the window.
      body.box(x, hi - 0.25, z, f - 0.01, hi - 0.215, w, 0x3a3d40);
      body.box(x, hi - 0.23, z, f - 0.01, hi, 0.03, 0x3a3d40);
    };

    const numbers: { map: THREE.Texture; z: number }[] = [];
    for (let car = 0; car < T.cars; car++) {
      const c = -TRAIN_HALF + (car + 0.5) * T.carLength;
      const half = T.carLength / 2 - 0.22;
      const z0 = c - half;
      const z1 = c + half;
      const doors = DOOR_Z.slice(car * T.doorsPerCar, (car + 1) * T.doorsPerCar);

      for (const side of [0, 1]) {
        const x = side === 0 ? OUT + 0.07 : BACK - 0.07;
        let from = z0;
        const stretch = (a: number, b: number): void => {
          if (b - a < 3) return wall(x, a, b, b - a > 1.4);
          const m = (a + b) / 2;
          wall(x, a, m, true);
          wall(x, m, b, true);
        };
        for (const d of doors) {
          stretch(from, d - HALF_DOOR);
          from = d + HALF_DOOR;
          body.box(x, DOOR_H, d, 0.14, EAVES, T.doorWidth, GREY);
          inside.box(x + (side === 0 ? 0.078 : -0.078), DOOR_H, d, 0.015, EAVES - 0.04, T.doorWidth, LINING);
          body.box(x, -0.16, d, 0.18, -0.01, T.doorWidth, 0x5b5e60);
          for (const e of [-1, 1]) body.box(x, 0, d + e * (HALF_DOOR + 0.015), 0.21, DOOR_H + 0.04, 0.045, TRIM);
          body.box(x, DOOR_H, d, 0.17, DOOR_H + 0.04, T.doorWidth, TRIM);
          if (side === 1) {
            inside.box(x, 0, d, 0.07, 0.95, T.doorWidth, 0xa9aaa7).box(x, 1.8, d, 0.07, DOOR_H, T.doorWidth, 0xa9aaa7);
            inside.box(x, 0.95, d, 0.07, 1.8, 0.16, 0xa9aaa7);
            glass.box(x, 0.95, d, 0.02, 1.8, T.doorWidth, 0x8fa3aa);
          }
        }
        stretch(from, z1);
        // Red eaves with a lamp-dashed gutter shadow under them.
        body.box(x, EAVES, c, 0.2, EAVES + 0.17, half * 2, RED);
        body.box(x, EAVES - 0.03, c, 0.17, EAVES, half * 2, 0x54575a);
      }
      // Rounded roof with ventilator humps.
      const roof = new THREE.CylinderGeometry(WIDTH / 2, WIDTH / 2, half * 2, 14, 1, false, -Math.PI / 2, Math.PI);
      roof.rotateX(-Math.PI / 2);
      roof.scale(1, 0.24, 1);
      roof.translate(MID, EAVES + 0.16, c);
      body.add(roof, 0x5f6366);
      for (let i = 0; i < 7; i++) body.box(MID, EAVES + 0.38, c - half + 1.6 + i * 2.6, 0.9, EAVES + 0.56, 1.2, 0x54585b);
      for (const [z, s] of [[z0 + 0.05, 1], [z1 - 0.05, -1]] as const) {
        inside.box(MID, 0, z + s * 0.06, WIDTH - 0.3, EAVES - 0.04, 0.015, LINING);
        inside.box(MID, 0, z + s * 0.07, 0.7, 1.95, 0.02, 0x9a9b98);
      }
      for (const z of [z0 + 0.05, z1 - 0.05]) body.box(MID, -0.16, z, WIDTH - 0.02, EAVES + 0.16, 0.1, GREY);
      // Running gear and couplings.
      body.box(MID, -0.6, c, WIDTH - 0.5, -0.16, half * 2 - 1, 0x202225);
      for (const w of [-6.3, 6.3]) for (const a of [-1.05, 1.05]) {
        const wheel = new THREE.CylinderGeometry(0.4, 0.4, 1.7, 14);
        wheel.rotateZ(Math.PI / 2);
        wheel.translate(MID, -0.62, c + w + a);
        body.add(wheel, 0x2b2c2e);
      }
      body.box(MID, -0.42, z1 + 0.22, 0.4, -0.12, 0.5, TRIM);
      body.box(MID, 0.1, z1 + 0.22, 1.1, 2.0, 0.36, 0x1a1b1d);

      this.interior(inside, light, c, half, doors);
      numbers.push({
        map: sign({ w: 256, h: 96, fg: '#b4242c', main: CAR_NUMBERS[car] ?? '0100', mainSize: 82 }),
        z: doors[0]! + HALF_DOOR + 0.32,
      });
    }

    this.cab(body, light);

    const clippingPlanes = [this.cut];
    const lambert = new THREE.MeshLambertMaterial({ vertexColors: true });
    const shell = new THREE.MeshLambertMaterial({ vertexColors: true, clippingPlanes });
    // The saloon has its own lamps, so it stays bright against the darker platform.
    const saloon = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xf4e9d8, clippingPlanes });
    const panesMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false, clippingPlanes });
    const glassMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false });
    this.group.add(
      new THREE.Mesh(body.build(), shell),
      new THREE.Mesh(inside.build(), saloon),
      new THREE.Mesh(light.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false, clippingPlanes })),
    );
    const panes = new THREE.Mesh(glass.build(), panesMat);
    panes.renderOrder = 3;
    this.group.add(panes);

    for (const { map, z } of numbers) {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.165), new THREE.MeshBasicMaterial({ map, alphaTest: 0.4, clippingPlanes }));
      plate.position.set(OUT - 0.022, 1.98, z);
      plate.rotation.y = -Math.PI / 2;
      this.group.add(plate);
    }

    const halo = new THREE.SpriteMaterial({
      map: softSpot('rgba(255,246,225,.8)', 'rgba(255,240,205,0)'),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    for (const x of [-0.92, 0.92]) {
      const s = new THREE.Sprite(halo);
      s.position.set(MID + x, 0.4, -TRAIN_HALF - 0.16);
      s.scale.setScalar(1.6);
      this.group.add(s);
    }

    // Door leaves: grey with red edging, two per door, instanced.
    const w = HALF_DOOR;
    const leaf = new PartBuilder()
      .box(0, 0, 0, 0.05, 0.62, w, WHITE).box(0, 0.62, 0, 0.052, 0.84, w, RED).box(0, 0.84, 0, 0.05, 0.95, w, GREY)
      .box(0, 1.8, 0, 0.05, DOOR_H, w, GREY)
      .box(0, 0.95, w / 2 - 0.07, 0.05, 1.8, 0.14, GREY).box(0, 0.95, -w / 2 + 0.07, 0.05, 1.8, 0.14, GREY)
      .box(0, 0, w / 2 - 0.012, 0.062, DOOR_H, 0.024, TRIM).box(0, 0, -w / 2 + 0.012, 0.062, DOOR_H, 0.024, TRIM)
      .build();
    this.leaves = new THREE.InstancedMesh(leaf, lambert, DOOR_COUNT * 2);
    this.leafGlass = new THREE.InstancedMesh(
      new PartBuilder().box(0, 0.95, 0, 0.016, 1.8, w - 0.28, 0x8fa3aa).build(), glassMat, DOOR_COUNT * 2,
    );
    this.leafGlass.renderOrder = 3;
    for (const mesh of [this.leaves, this.leafGlass]) mesh.frustumCulled = false;
    this.group.add(this.leaves, this.leafGlass);

    // Over and under each door: green when open, flashing before they shut, red when shut.
    const signals = new PartBuilder();
    for (const z of doorsInUse.map((i) => DOOR_Z[i]!)) {
      signals.box(OUT - 0.02, DOOR_H + 0.07, z, 0.06, DOOR_H + 0.17, 0.7, 0xffffff);
      signals.box(OUT - 0.16, 0.008, z, 0.12, 0.02, T.doorWidth, 0xffffff);
    }
    this.group.add(new THREE.Mesh(signals.build(), this.signal));
  }

  private showSignal(train: Train): void {
    const flashing = train.phase === 'closingWarning' || (train.phase === 'doorsClosing' && !train.sealed);
    if (flashing) this.signal.color.set(Math.floor(train.phaseTime * 5) % 2 ? 0x3a2205 : 0xffa51e);
    else this.signal.color.set(train.passable ? 0x35e07c : 0xd3262c);
  }

  /** `open`: cut the cars open at waist height. Eased, so it reads as a cutaway and not a glitch. */
  setCutaway(open: boolean, dt: number): void {
    const to = open ? CONFIG.camera.third.cutaway : UNCUT;
    this.cut.constant += (to - this.cut.constant) * damp(9, dt);
  }

  /** White shells, red seats, dark red poles and a central lamp strip, as in the refurbished cars. */
  private interior(b: PartBuilder, light: PartBuilder, c: number, half: number, doors: readonly number[]): void {
    const ceiling = EAVES - 0.04;
    b.box(MID, -0.05, c, WIDTH - 0.28, 0.004, half * 2 - 0.2, 0x5a5856);
    b.box(MID, ceiling, c, WIDTH - 0.28, ceiling + 0.04, half * 2 - 0.2, 0xc6c4bd);
    for (const s of [-1, 1]) b.box(MID + s * 0.42, ceiling - 0.07, c, 0.1, ceiling, half * 2 - 0.4, 0xb9bab8);
    for (let i = 0; i < 8; i++) light.box(MID, ceiling - 0.035, c - half + 1.4 + i * 2.33, 0.3, ceiling - 0.005, 2.05, 0xfff8ea);

    const POLE = 0x7a2228;
    const bench = (x: number, z: number, len: number): void => {
      const s = x < MID ? 1 : -1;
      b.box(x, 0.0, z, 0.36, 0.34, len - 0.06, 0x2a2b2d);
      b.box(x + s * 0.03, 0.34, z, 0.46, 0.42, len, 0xc9c3b6);
      b.box(x + s * 0.04, 0.42, z, 0.4, 0.465, len - 0.1, 0xa8242d);
      b.box(x - s * 0.17, 0.46, z, 0.07, 0.94, len - 0.1, 0x8c1c25);
      for (const e of [-1, 1]) {
        b.box(x + s * 0.02, 0.3, z + (e * len) / 2, 0.46, 1.02, 0.05, 0xe9e6de);
        b.box(x + s * 0.23, 0.42, z + (e * len) / 2, 0.034, ceiling, 0.034, POLE);
      }
      b.box(x + s * 0.23, 1.84, z, 0.034, 1.874, len, POLE);
    };
    for (const x of [INNER_X + 0.1, FAR_X - 0.1]) {
      for (let i = 0; i < doors.length - 1; i++) bench(x, (doors[i]! + doors[i + 1]!) / 2, T.doorSpacing - T.doorWidth - 0.7);
      for (const [d, s] of [[doors[0]!, -1], [doors[doors.length - 1]!, 1]] as const) {
        const len = half - Math.abs(d - c) - HALF_DOOR - 0.5;
        if (len > 0.8) bench(x, d + s * (HALF_DOOR + 0.35 + len / 2), len);
      }
      // Wall lining between seat back and window.
      b.box(x + (x < MID ? -0.13 : 0.13), 0.94, c, 0.01, 0.97, half * 2 - 0.4, 0xdedbd3);
    }
  }

  /** Cab end: black windscreen mask in a red surround, white apron, twin lamps. */
  private cab(b: PartBuilder, light: PartBuilder): void {
    const f = -TRAIN_HALF + 0.2;
    b.box(MID, -0.16, f, WIDTH, 0.56, 0.16, WHITE);
    b.box(MID, 0.56, f, WIDTH, EAVES + 0.17, 0.12, RED);
    b.box(MID, 0.66, f - 0.03, WIDTH - 0.3, EAVES + 0.1, 0.12, 0x141518);
    b.box(MID, 0.98, f - 0.06, WIDTH - 0.5, 1.92, 0.08, 0x252c32);
    b.box(MID + 0.28, 0.98, f - 0.07, 0.05, 1.92, 0.08, 0x141518);
    b.box(MID, 0.2, f - 0.06, WIDTH - 0.24, 0.52, 0.1, 0x8b8f92);
    for (const s of [-1, 1]) {
      light.box(MID + s * 0.92, 0.32, f - 0.1, 0.3, 0.46, 0.05, 0xfffaf0);
      light.box(MID + s * 0.6, 0.34, f - 0.1, 0.14, 0.44, 0.05, 0x8c1c1c);
      b.box(MID + s * (WIDTH / 2 + 0.02), 1.3, f - 0.12, 0.07, 1.95, 0.12, 0x141518);
    }
    b.box(MID, -0.45, f - 0.1, 0.5, -0.12, 0.4, TRIM);
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.3),
      new THREE.MeshBasicMaterial({
        map: sign({ w: 832, h: 128, bg: '#101113', fg: '#ffd84a', main: 'ახმეტელის თეატრი', mainSize: 70 }), toneMapped: false,
      }),
    );
    plate.position.set(MID, 2.22, f - 0.1);
    plate.rotation.y = Math.PI;
    this.group.add(plate);
  }

  update(train: Train, offset: number): void {
    this.group.position.z = offset;
    this.group.visible = Math.abs(offset) < 148;
    this.showSignal(train);
    if (train.openness === this.lastOpen) return;
    this.lastOpen = train.openness;
    // Ease the leaves; the simulation uses the raw openness.
    const open = train.openness;
    const slide = open * open * (3 - 2 * open) * (HALF_DOOR - 0.04);
    for (let i = 0; i < DOOR_COUNT; i++) {
      const moved = train.opens(i) ? slide : 0;
      for (const s of [0, 1]) {
        const dir = s === 0 ? -1 : 1;
        this.m.makeTranslation(OUT + 0.07, 0, DOOR_Z[i]! + dir * (HALF_DOOR / 2 + moved));
        this.leaves.setMatrixAt(i * 2 + s, this.m);
        this.leafGlass.setMatrixAt(i * 2 + s, this.m);
      }
    }
    this.leaves.instanceMatrix.needsUpdate = true;
    this.leafGlass.instanceMatrix.needsUpdate = true;
  }
}
