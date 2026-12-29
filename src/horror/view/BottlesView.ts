import * as THREE from 'three';
import { Rng } from '../../core/math';
import type { FlyingBottle } from '../sim/Equipment';

/** Bottles in the air and what is left of them. */
export class BottlesView {
  readonly group = new THREE.Group();
  private readonly whole: THREE.Mesh[] = [];
  private readonly shards: THREE.InstancedMesh;
  private readonly rng = new Rng(9);
  private next = 0;

  constructor() {
    const glass = new THREE.MeshPhongMaterial({ color: 0x3f6b4a, specular: 0xaaccbb, shininess: 80, emissive: 0x0c1a10 });
    const shape = new THREE.LatheGeometry([[0.001, -0.11], [0.034, -0.11], [0.034, 0.03], [0.012, 0.08], [0.013, 0.13]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(shape, glass);
      m.visible = false;
      this.whole.push(m);
      this.group.add(m);
    }
    this.shards = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.03), glass, 40);
    this.shards.count = 0;
    this.shards.frustumCulled = false;
    this.group.add(this.shards);
  }

  shatter(x: number, z: number): void {
    const o = new THREE.Object3D();
    const floor = Math.abs(x) < 5 ? 0.012 : -1.08;
    for (let k = 0; k < 14; k++) {
      const a = this.rng.range(0, 7);
      const r = this.rng.range(0.02, 0.45);
      o.position.set(x + Math.cos(a) * r, floor, z + Math.sin(a) * r);
      o.rotation.set(a, r * 9, a * 2);
      o.updateMatrix();
      this.shards.setMatrixAt(this.next, o.matrix);
      this.next = (this.next + 1) % 40;
      this.shards.count = Math.max(this.shards.count, this.next);
    }
    this.shards.instanceMatrix.needsUpdate = true;
  }

  reset(): void {
    this.shards.count = this.next = 0;
  }

  update(flying: readonly FlyingBottle[], time: number): void {
    this.whole.forEach((m, i) => {
      const b = flying[i];
      m.visible = b !== undefined;
      if (!b) return;
      m.position.set(b.x, b.y, b.z);
      m.rotation.set(time * 9, 0, time * 5);
    });
  }
}
