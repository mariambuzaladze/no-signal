import * as THREE from 'three';
import { INSPECTOR_LOOK } from '../crowd/archetypes';

/** Rings under the two characters, and an arrow over the inspector that shows through the crowd. */
export class Markers {
  readonly group = new THREE.Group();
  private readonly you = ring(0.36, 0.44, 0xffffff, 0.75);
  private readonly him = ring(0.42, 0.58, 0xff2f2a, 0.9);
  private readonly arrow: THREE.Mesh;

  constructor() {
    const cone = new THREE.ConeGeometry(0.17, 0.34, 4);
    cone.rotateX(Math.PI);
    this.arrow = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xff2f2a, depthTest: false, transparent: true, fog: false, toneMapped: false }));
    this.arrow.renderOrder = 20;
    this.group.add(this.you, this.him, this.arrow);
  }

  update(you: THREE.Vector3 | null, him: THREE.Vector3, danger: number, time: number): void {
    this.you.visible = you !== null;
    if (you) this.you.position.set(you.x, 0.03, you.z);
    this.him.position.set(him.x, 0.035, him.z);
    this.him.scale.setScalar(1 + Math.sin(time * (5 + danger * 9)) * 0.08 * (0.4 + danger));
    this.arrow.position.set(him.x, INSPECTOR_LOOK.height + 0.42 + Math.sin(time * 5) * 0.04, him.z);
    this.arrow.rotation.y = time * 2;
  }
}

function ring(inner: number, outer: number, color: number, opacity: number): THREE.Mesh {
  const g = new THREE.RingGeometry(inner, outer, 28);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, toneMapped: false }));
  m.renderOrder = 3;
  return m;
}
