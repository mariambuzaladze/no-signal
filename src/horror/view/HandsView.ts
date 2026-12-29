import * as THREE from 'three';
import { damp } from '../../core/math';
import { PartBuilder } from '../../world/geometry';
import type { Survivor } from '../sim/Survivor';

/** The torch and the pistol, held in front of the camera, and the light the torch throws. */
export class HandsView {
  readonly beam = new THREE.SpotLight(0xfff0d2, 0, 34, 0.44, 0.65, 1.2);
  /** One light for muzzle flashes; always present, so nothing recompiles when a shot is fired. */
  readonly flash = new THREE.PointLight(0xffc27a, 0, 14, 1.6);
  private readonly torch = new THREE.Group();
  private readonly pistol = new THREE.Group();
  private readonly lens = new THREE.MeshBasicMaterial({ toneMapped: false });
  private readonly burst: THREE.Mesh;
  private raised = 0;

  constructor(camera: THREE.Camera) {
    const metal = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x555a5e, shininess: 40 });
    const tube = (r0: number, r1: number, len: number, z: number, y = 0): THREE.BufferGeometry => {
      const g = new THREE.CylinderGeometry(r0, r1, len, 14);
      g.rotateX(-Math.PI / 2);
      g.translate(0, y, z);
      return g;
    };
    const body = new PartBuilder().add(tube(0.021, 0.021, 0.17, 0.03), 0x24272a).add(tube(0.036, 0.023, 0.06, -0.085), 0x33373a);
    body.box(0, 0.018, 0.0, 0.012, 0.027, 0.03, 0x9b2b22);
    this.torch.add(new THREE.Mesh(body.build(), metal));
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.031, 18), this.lens);
    glass.rotation.y = Math.PI;
    glass.position.z = -0.116;
    this.torch.add(glass, this.fist(-1));
    this.torch.position.set(-0.23, -0.2, -0.42);

    const gun = new PartBuilder()
      .box(0, 0.018, -0.06, 0.028, 0.056, 0.2, 0x3b3f43)
      .box(0, 0.0, -0.045, 0.024, 0.02, 0.16, 0x23262a)
      .box(0, 0.056, -0.15, 0.005, 0.066, 0.008, 0xc9ccce)
      .box(0, 0.056, 0.03, 0.016, 0.064, 0.008, 0x111214)
      .box(0, -0.032, -0.025, 0.008, -0.026, 0.05, 0x23262a)
      .add(tube(0.008, 0.008, 0.02, -0.165, 0.037), 0x0b0c0d);
    const grip = new THREE.BoxGeometry(0.027, 0.11, 0.042);
    grip.rotateX(0.24);
    grip.translate(0, -0.05, 0.03);
    gun.add(grip, 0x17191b);
    this.pistol.add(new THREE.Mesh(gun.build(), metal), this.fist(1));
    this.burst = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 7), new THREE.MeshBasicMaterial({ color: 0xffd48a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.burst.rotation.x = -Math.PI / 2;
    this.burst.position.set(0, 0.037, -0.25);
    this.pistol.add(this.burst);

    // Just ahead of the torch, so that it does not light itself.
    this.beam.position.set(-0.17, -0.13, -0.37);
    this.beam.target.position.set(0.02, 0.02, -8);
    this.beam.castShadow = true;
    this.beam.shadow.mapSize.set(1024, 1024);
    this.beam.shadow.camera.near = 0.15;
    this.beam.shadow.bias = -0.002;
    this.beam.shadow.normalBias = 0.02;
    this.flash.position.set(0.15, -0.05, -0.8);
    // Whatever is in hand is lit a little by the light scattered back from it.
    const near = new THREE.PointLight(0xbfcad2, 0.11, 1.1, 1);
    near.position.set(0, 0.25, -0.1);
    camera.add(this.torch, this.pistol, this.beam, this.beam.target, this.flash, near);
  }

  /** A gloved fist: enough to show who is holding it. */
  private fist(side: number): THREE.Mesh {
    const b = new PartBuilder();
    b.box(0, -0.048, 0.03, 0.062, 0.012, 0.075, 0x2c2f33);
    for (let i = 0; i < 4; i++) b.box(side * 0.004, -0.044 + i * 0.013, -0.012, 0.058, -0.034 + i * 0.013, 0.022, 0x363a3f);
    const sleeve = new THREE.CylinderGeometry(0.036, 0.055, 0.34, 10);
    sleeve.rotateX(-Math.PI / 2 + 0.5);
    sleeve.translate(side * 0.02, -0.11, 0.2);
    b.add(sleeve, 0x23303a);
    return new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  }

  /** Behind the menu nobody holds anything. */
  hide(): void {
    this.torch.visible = this.pistol.visible = false;
    this.beam.intensity = this.flash.intensity = 0;
  }

  /** `bob` is the walking phase, `sway` how much of it to show (0..1). */
  update(dt: number, p: Survivor, bob: number, sway: number, held: boolean): void {
    this.torch.visible = this.pistol.visible = true;
    const beam = p.light ? 52 : 0;
    this.beam.intensity += (beam - this.beam.intensity) * damp(p.light ? 30 : 60, dt);
    // Nothing to shadow while it is off.
    this.beam.shadow.autoUpdate = p.light;
    this.lens.color.set(p.light ? 0xfff6df : 0x15171a);

    const dx = Math.cos(bob / 2) * 0.008 * sway;
    const dy = Math.abs(Math.sin(bob / 2)) * 0.01 * sway;
    this.torch.position.set(-0.23 + dx, -0.2 - dy + (held ? -0.2 : 0), -0.42);
    this.torch.rotation.set(0.03, -0.1, 0);

    this.raised += (p.raised - this.raised) * damp(16, dt);
    const r = this.raised;
    const kick = Math.exp(-p.sinceShot * 9) * (p.sinceShot < 1 ? 1 : 0);
    this.pistol.position.set(0.2 * (1 - r) + 0.012 * r - dx, -0.235 + 0.125 * r - dy * (1 - r) + kick * 0.02 + (held ? -0.2 : 0), -0.46 - 0.06 * r + kick * 0.06);
    this.pistol.rotation.set(-0.42 * (1 - r) + kick * 0.35, 0.12 * (1 - r), 0.06 * (1 - r));
    const lit = p.sinceShot < 0.06;
    this.burst.visible = lit;
    this.flash.intensity = lit ? 60 : 0;
  }
}
