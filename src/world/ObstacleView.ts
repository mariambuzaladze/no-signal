import * as THREE from 'three';
import { PartBuilder } from './geometry';
import { crossing, type Obstacle } from './obstacles';

const EDGE = 0xf2c230;

/** Grey-box obstacles. Yellow edges mean "you can vault this"; tall ones turn glassy when in the way. */
export class ObstacleView {
  readonly group = new THREE.Group();
  private items: { o: Obstacle; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> }[] = [];

  assign(obstacles: readonly Obstacle[]): void {
    for (const { mesh } of this.items) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.group.clear();
    this.items = obstacles.map((o) => {
      const mesh = new THREE.Mesh(shape(o), new THREE.MeshLambertMaterial({ vertexColors: true }));
      mesh.position.set(o.x, 0, o.z);
      this.group.add(mesh);
      return { o, mesh };
    });
  }

  /** `camera` null: first person, nothing fades. */
  update(camera: THREE.Vector3 | null, target: THREE.Vector3): void {
    for (const { o, mesh } of this.items) {
      let blocks = false;
      if (camera && o.height > 1.2) {
        const dx = target.x - camera.x;
        const dz = target.z - camera.z;
        const d = Math.hypot(dx, dz) || 1;
        const c = crossing(o, camera.x, camera.z, dx / d, dz / d, 0.6);
        if (c && c.exit > 0 && c.enter < d - 0.2) {
          // Height of the line of sight to the player's feet where it leaves the box.
          const y = camera.y * (1 - Math.min(1, c.exit / d));
          blocks = y < o.height;
        }
        // Right beside the lens it fills the screen even when it is not in line.
        const beside = Math.hypot(Math.max(0, Math.abs(camera.x - o.x) - o.hx), Math.max(0, Math.abs(camera.z - o.z) - o.hz));
        if (beside < 2.4) blocks = true;
      }
      const { material } = mesh;
      material.opacity += ((blocks ? 0.22 : 1) - material.opacity) * 0.2;
      const see = material.opacity < 0.98;
      if (material.transparent !== see) {
        material.transparent = see;
        material.depthWrite = !see;
        material.needsUpdate = true;
      }
    }
  }
}

function shape(o: Obstacle): THREE.BufferGeometry {
  const b = new PartBuilder();
  const w = o.hx * 2;
  const d = o.hz * 2;
  const h = o.height;
  switch (o.kind) {
    case 'pillar':
      return b.box(0, 0, 0, w, h, d, 0x9a9ea2, 0.6).box(0, 0, 0, w + 0.1, 0.16, d + 0.1, 0x5b5f63).build();
    case 'kiosk':
      b.box(0, 0, 0, w, 1, d, 0x5d6b78, 0.7).box(0, 1, 0, w - 0.1, h - 0.3, d - 0.1, 0x9fb4c0).box(0, h - 0.3, 0, w, h, d, 0x3f4a55);
      return b.build();
    case 'barrier':
      for (const s of [-1, 1]) b.box(s * (o.hx - 0.05), 0, 0, 0.08, h, d, 0x4a4d50).box(s * (o.hx - 0.05), 0, 0, 0.12, 0.05, 0.5, 0x4a4d50);
      b.box(0, h * 0.35, 0, w, h * 0.6, 0.05, 0xe8e8e4).box(0, h - 0.16, 0, w, h, 0.09, EDGE);
      return b.build();
    case 'suitcases':
      b.box(-o.hx * 0.45, 0, 0, w * 0.5, h, d, 0x7a2f3a, 0.7).box(o.hx * 0.5, 0, 0.02, w * 0.46, h * 0.82, d * 0.9, 0x2f5a6e, 0.7);
      b.box(-o.hx * 0.45, h, 0, w * 0.5, h + 0.025, d, EDGE).box(o.hx * 0.5, h * 0.82, 0.02, w * 0.46, h * 0.82 + 0.025, d * 0.9, EDGE);
      return b.build();
    default:
      for (const s of [-1, 1]) b.box(s * (o.hx - 0.2), 0, 0, 0.1, h - 0.07, d - 0.08, 0x4a4d50);
      b.box(0, h - 0.07, 0, w, h, d, 0x8a6a48).box(0, h - 0.075, d / 2 - 0.01, w + 0.02, h + 0.012, 0.05, EDGE).box(0, h - 0.075, -d / 2 + 0.01, w + 0.02, h + 0.012, 0.05, EDGE);
      return b.build();
  }
}
