import * as THREE from 'three';
import { CONFIG } from '../../config';
import { damp } from '../../core/math';
import { Train } from '../../train/Train';
import { TrainView } from '../../train/TrainView';
import { planeUV } from '../../world/geometry';
import { StationView } from '../../world/StationView';
import { platformFloor } from '../../world/textures';

const L = CONFIG.layout;

/**
 * Turn painted-in light into surfaces that need real light. Textured parts become ordinary
 * walls; plain glowing parts are lamps, returned so they can be switched on and off.
 */
export function relight(root: THREE.Object3D): THREE.MeshBasicMaterial[] {
  const lamps = new Set<THREE.MeshBasicMaterial>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshBasicMaterial)) return;
    const old = o.material;
    if (!old.map) return void lamps.add(old);
    if (!o.geometry.getAttribute('normal')) o.geometry.computeVertexNormals();
    // Vertex colours on textured parts held the old lighting.
    o.material = new THREE.MeshLambertMaterial({ map: old.map, side: old.side, alphaTest: old.alphaTest, color: 0xb9bdbd });
  });
  return [...lamps];
}

/** Varketili without power: the old station, relit, with a dead train on the other track. */
export class DarkStation {
  readonly group = new THREE.Group();
  private readonly lamps: THREE.MeshBasicMaterial[];
  private readonly sky = new THREE.HemisphereLight(0x9fb4c8, 0x3a3d3c, 0);
  private readonly overhead = new THREE.DirectionalLight(0xdfe8f2, 0);
  /** 0..1, how far the platform lights have come on. */
  private glow = 0;

  constructor(fog: THREE.Fog) {
    const station = new StationView(fog);
    this.lamps = relight(station.group);
    station.floor.group.visible = false;
    station.floor.reflections = false;
    this.group.add(station.group);

    const slabs = planeUV(new THREE.PlaneGeometry(L.platformHalfWidth * 2, L.platformHalfLength * 2), (L.platformHalfWidth * 2) / 4.8, (L.platformHalfLength * 2) / 4.8);
    slabs.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(slabs, new THREE.MeshPhongMaterial({ map: platformFloor(), color: 0xa5a7a5, specular: 0x31363a, shininess: 38 }));
    this.group.add(floor);

    const dead = new TrainView();
    dead.update(new Train(), 0);
    dead.group.scale.x = -1;
    for (const lamp of relight(dead.group)) lamp.color.multiplyScalar(0.05);
    // Lettering would read backwards in the mirror image.
    for (const o of dead.group.children) {
      if (o instanceof THREE.Sprite || (o instanceof THREE.Mesh && o.geometry.type === 'PlaneGeometry')) o.visible = false;
    }
    this.group.add(dead.group);

    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.receiveShadow = true;
    });
    this.overhead.position.set(0.2, 1, 0.3);
    this.group.add(this.sky, this.overhead);
  }

  update(dt: number, lightsOn: boolean, time: number): void {
    this.glow += ((lightsOn ? 1 : 0) - this.glow) * damp(lightsOn ? 1.6 : 6, dt);
    // Old tubes catch unevenly.
    const flicker = this.glow > 0.03 && this.glow < 0.9 ? (Math.sin(time * 47) + Math.sin(time * 31) > 0.2 ? 1 : 0.35) : 1;
    const k = this.glow * flicker;
    this.sky.intensity = 0.42 + 3 * k;
    this.overhead.intensity = 1.5 * k;
    for (const m of this.lamps) m.color.setScalar(0.03 + 0.97 * k);
  }
}
