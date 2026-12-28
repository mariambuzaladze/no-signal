import { CONFIG } from '../config';
import type { Controls } from './Controls';

export interface TouchElements {
  layer: HTMLElement;
  stick: HTMLElement;
  knob: HTMLElement;
  shove: HTMLElement;
  interact: HTMLElement;
}

/** Joystick, swipe look and buttons. Each finger is followed by its own pointer id. */
export class TouchInput {
  private stickId: number | null = null;
  private lookId: number | null = null;
  private lastX = 0;
  private lastY = 0;

  constructor(private readonly el: TouchElements, private readonly controls: Controls) {
    el.layer.addEventListener('pointerdown', this.down);
    addEventListener('pointermove', this.move);
    addEventListener('pointerup', this.up);
    addEventListener('pointercancel', this.up);

    // Stop scrolling, pinch and double-tap zoom, and long-press menus over the game.
    const block = (e: Event): void => e.preventDefault();
    el.layer.addEventListener('touchstart', block, { passive: false });
    document.addEventListener('touchmove', block, { passive: false });
    document.addEventListener('gesturestart', block);
    document.addEventListener('dblclick', block);
    el.layer.addEventListener('contextmenu', block);
  }

  release(): void {
    this.stickId = this.lookId = null;
    this.setStick(0, 0);
    this.el.shove.classList.remove('down');
  }

  private down = (e: PointerEvent): void => {
    e.preventDefault();
    const target = e.target as Element;
    if (this.el.shove.contains(target)) {
      this.controls.pressShove();
      this.el.shove.classList.add('down');
    } else if (this.el.interact.contains(target)) {
      this.controls.pressInteract();
    } else if (this.stickId === null && this.inStickZone(e)) {
      this.stickId = e.pointerId;
      this.track(e);
      return;
    }
    // Any other finger, including one resting on a button, can steer the camera.
    if (this.lookId === null) {
      this.lookId = e.pointerId;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    }
  };

  private move = (e: PointerEvent): void => {
    if (e.pointerId === this.stickId) this.track(e);
    else if (e.pointerId === this.lookId) {
      const k = CONFIG.input.touchSensitivity;
      this.controls.addLook(-(e.clientX - this.lastX) * k, -(e.clientY - this.lastY) * k * 0.8);
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    }
  };

  private up = (e: PointerEvent): void => {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.setStick(0, 0);
    }
    if (e.pointerId === this.lookId) this.lookId = null;
    this.el.shove.classList.remove('down');
  };

  /** A generous area around the drawn stick, so thumbs need not land exactly on it. */
  private inStickZone(e: PointerEvent): boolean {
    const r = this.el.stick.getBoundingClientRect();
    const reach = r.width * 0.95;
    return Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) < reach;
  }

  private track(e: PointerEvent): void {
    const r = this.el.stick.getBoundingClientRect();
    // The inner ring is full walking speed; the outer ring is the sprint band.
    const inner = r.width * 0.36;
    this.setStick(
      (e.clientX - (r.left + r.width / 2)) / inner,
      -(e.clientY - (r.top + r.height / 2)) / inner,
    );
  }

  private setStick(x: number, y: number): void {
    const len = Math.hypot(x, y);
    const I = CONFIG.input;
    const walk = len < I.joystickDeadzone ? 0 : Math.min(1, (len - I.joystickDeadzone) / (0.85 - I.joystickDeadzone));
    this.controls.moveX = len > 0 ? (x / len) * walk : 0;
    this.controls.moveY = len > 0 ? (y / len) * walk : 0;
    this.controls.sprint = len > I.joystickSprintAt;
    const shown = Math.min(len, 1.3) / (len || 1);
    this.el.knob.style.transform = `translate(${x * shown * 36}cqw, ${-y * shown * 36}cqw)`;
    this.el.stick.classList.toggle('sprint', this.controls.sprint);
  }
}
