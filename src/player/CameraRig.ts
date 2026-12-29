import * as THREE from 'three';
import { CONFIG } from '../config';
import { clamp, damp, lerp } from '../core/math';
import { PartBuilder } from '../world/geometry';
import { ESCALATOR_HEAD, vaultY, VESTIBULE_Y } from '../world/layout';
import type { Inspector } from '../inspector/Inspector';
import type { Player } from './Player';

const C = CONFIG.camera;

export type View = 'third' | 'first';

/**
 * Two cameras in one. Third person: a raised boom behind the player. First person: bob, lunge
 * kick, crowd jostle, and the arms used for barging.
 */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(C.fov, 1, C.near, C.far);
  private readonly arms = new THREE.Group();
  view: View = 'third';
  private readonly focus = new THREE.Vector3();
  private zoom = 1;
  /** Jump straight to the player on the next frame. */
  private fresh = true;
  private baseFov: number = C.fov;
  private kick = 0;
  private reach = 0;
  private shake = 0;
  private bobAmount = 0;
  private readonly motion: number;

  constructor() {
    this.motion = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.15 : 1;
    this.camera.rotation.order = 'YXZ';
    this.camera.layers.enable(1);
    // Transparent so they draw last; the depth clear keeps them from sinking into people.
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true });
    for (const s of [-1, 1]) {
      const sleeve = new THREE.CylinderGeometry(0.043, 0.062, 0.46, 10);
      sleeve.rotateX(-Math.PI / 2);
      sleeve.translate(0, 0, 0.27);
      const cuff = new THREE.CylinderGeometry(0.047, 0.047, 0.05, 10);
      cuff.rotateX(-Math.PI / 2);
      cuff.translate(0, 0, 0.05);
      const b = new PartBuilder().add(sleeve, 0x2b3038).add(cuff, 0x1d2026);
      // Open palm facing forward.
      b.box(0, -0.03, 0, 0.085, 0.065, 0.03, 0xd3a07e);
      for (let f = 0; f < 4; f++) b.box(-0.032 + f * 0.0215, 0.06, -0.004, 0.018, f === 0 || f === 3 ? 0.118 : 0.135, 0.022, 0xcb9774);
      b.box(-s * 0.056, 0.0, -0.002, 0.03, 0.05, 0.024, 0xcb9774);
      const arm = new THREE.Mesh(b.build(), material);
      arm.position.x = s * 0.17;
      arm.rotation.set(0.12, s * 0.14, 0);
      arm.frustumCulled = false;
      arm.renderOrder = 999;
      arm.layers.set(1); // Seen by this camera only, not by the floor reflection.
      if (s === -1) arm.onBeforeRender = (renderer) => renderer.clearDepth();
      this.arms.add(arm);
    }
    this.arms.visible = false;
    this.camera.add(this.arms);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    const needed = THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(C.minHorizontalFov) / 2) / aspect),
    );
    this.baseFov = clamp(needed, C.fov, C.maxVerticalFov);
    this.camera.fov = this.baseFov;
    // Keep both hands in view on narrow screens.
    this.arms.scale.x = this.arms.scale.y = clamp(0.45 + aspect * 0.55, 0.65, 1);
    this.camera.updateProjectionMatrix();
  }

  reset(): void {
    this.kick = this.reach = this.shake = this.bobAmount = 0;
    this.fresh = true;
  }

  toggleView(): void {
    this.view = this.view === 'third' ? 'first' : 'third';
    this.reset();
  }

  onBarge(hits: number): void {
    this.kick = 1;
    this.reach = 1;
    this.shake = Math.min(1, 0.25 + hits * 0.22);
  }

  /** Fixed shots behind the title: the way in, then the platform. */
  title(time: number): void {
    this.arms.visible = false;
    const shot = this.motion < 1 ? 0 : Math.floor(time / 9) % 2;
    const t = ((time % 9) / 9) * this.motion;
    const cam = this.camera;
    this.setFov(this.baseFov, 1);
    if (shot === 0) {
      cam.position.set(1.2 - t * 0.5, VESTIBULE_Y + 1.75, ESCALATOR_HEAD - 10.2 + t * 1.1);
      cam.rotation.set(-0.09, Math.PI + 0.1, 0);
      if (cam.aspect < 1) {
        // The menu covers the lower half in portrait: centre the gates in the upper half.
        cam.position.x = 0;
        cam.rotation.set(-0.5, Math.PI, 0);
      }
    } else {
      cam.position.set(-3.4, 1.9, -29 + t * 1.6);
      cam.rotation.set(-0.02, Math.PI + 0.3, 0);
    }
  }

  /** What the camera looks at in third person; also used to clear the view towards it. */
  readonly target = new THREE.Vector3();

  update(dt: number, player: Player, inspector: Inspector, alpha: number, offsetZ: number, time: number): void {
    this.kick *= Math.exp(-7 * dt);
    this.reach = Math.max(0, this.reach - dt / 0.42);
    this.shake = Math.max(Math.min(1, player.pressedBy / 3) * 0.22, this.shake * Math.exp(-8 * dt));
    const x = lerp(player.prevX, player.x, alpha);
    const z = lerp(player.prevZ, player.z, alpha) + offsetZ;
    if (this.view === 'third') this.follow(dt, player, inspector, x, z);
    else this.firstPerson(dt, player, x, z, time);
  }

  private setFov(fov: number, dt: number): void {
    const cam = this.camera;
    if (Math.abs(fov - cam.fov) < 0.02) return;
    cam.fov += (fov - cam.fov) * damp(18, dt);
    cam.updateProjectionMatrix();
  }

  /** Raised and behind. No bob or shake: only the followed point and the boom are eased. */
  private follow(dt: number, player: Player, inspector: Inspector, x: number, z: number): void {
    this.arms.visible = false;
    const T = C.third;
    const cam = this.camera;
    const portrait = clamp((1.2 - cam.aspect) / 0.6, 0, 1);
    const height = lerp(T.landscape.height, T.portrait.height, portrait);
    const behind = lerp(T.landscape.behind, T.portrait.behind, portrait);

    const k = this.fresh ? 1 : damp(T.followRate, dt);
    this.focus.x += (x - this.focus.x) * k;
    this.focus.z += (z - this.focus.z) * k;

    // Pull back while he is close behind, so both fit.
    const gap = Math.hypot(inspector.x - player.x, inspector.z - player.z);
    const wanted = lerp(T.chaseZoom, 1, clamp((gap - 2) / (T.chaseZoomRange - 2), 0, 1));
    this.zoom += (wanted - this.zoom) * (this.fresh ? 1 : damp(T.zoomRate, dt));
    this.fresh = false;

    const elevation = clamp(Math.atan2(height, behind) - player.pitch * T.pitchScale, T.minElevation, T.maxElevation);
    const boom = Math.hypot(height, behind) * this.zoom;
    const back = Math.cos(elevation) * boom;
    const L = CONFIG.layout;
    const wall = L.platformHalfWidth + L.trackWidth - T.margin;
    const end = L.platformHalfLength - T.margin;
    // Slide along walls and under the vault instead of passing through them.
    const cx = clamp(this.focus.x - player.forwardX * back, -wall, wall);
    const cz = clamp(this.focus.z - player.forwardZ * back, -end, end);
    const cy = Math.min(Math.sin(elevation) * boom, vaultY(cx) - T.margin);
    cam.position.set(cx, cy, cz);

    const ahead = lerp(T.landscape.ahead, T.portrait.ahead, portrait);
    this.target.set(this.focus.x, 1, this.focus.z);
    cam.lookAt(this.focus.x + player.forwardX * ahead, 0.9, this.focus.z + player.forwardZ * ahead);
    this.setFov(lerp(T.landscape.fov, T.portrait.fov, portrait), dt);
  }

  private firstPerson(dt: number, player: Player, x: number, z: number, time: number): void {
    const cam = this.camera;
    const m = this.motion;
    this.bobAmount += (clamp(player.speed / CONFIG.player.walkSpeed, 0, 1.4) - this.bobAmount) * damp(8, dt);
    const phase = player.walked * 3.9;
    const bob = player.lift > 0 ? 0 : C.bob * this.bobAmount * m;
    const sway = Math.cos(phase / 2) * bob * 0.6;
    const jx = Math.sin(time * 41) * 0.012 * this.shake * m;
    const jy = Math.sin(time * 53 + 1) * 0.012 * this.shake * m;
    cam.position.set(
      x + Math.cos(player.yaw) * (sway + jx),
      CONFIG.player.eyeHeight + player.lift + Math.sin(phase) * bob + jy,
      z - Math.sin(player.yaw) * (sway + jx),
    );
    this.target.copy(cam.position);
    cam.rotation.set(player.pitch - this.kick * 0.035 * m, player.yaw, jx * 0.9 + sway * 0.25);
    this.setFov(this.baseFov + ((player.sprinting ? C.sprintFovKick * this.bobAmount * 0.7 : 0) + C.shoveFovKick * this.kick) * m, dt);

    // Arms: snap out, hold for a beat, drop away.
    const t = 1 - this.reach;
    const out = t < 0.22 ? Math.sin((t / 0.22) * Math.PI * 0.5) : Math.max(0, 1 - ((t - 0.35) / 0.65) ** 2 * (t > 0.35 ? 1 : 0));
    this.arms.visible = this.reach > 0;
    this.arms.position.set(0, -0.44 + out * 0.24, -0.2 - out * 0.36);
  }
}
