import { PointerLook } from '../../input/PointerLook';
import type { HorrorControls, Press } from '../sim/HorrorControls';

const PRESS: Record<string, Press> = { KeyF: 'light', KeyG: 'throw', Space: 'tear' };

/** Keyboard and mouse. Physical key codes, so it works on Georgian layouts too. */
export class HorrorInput {
  readonly pointer: PointerLook;
  private readonly keys = new Set<string>();
  private aiming = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly controls: HorrorControls,
    private readonly shell: { pause(): void; restart(): void; isPlaying(): boolean },
  ) {
    const playing = (): boolean => shell.isPlaying();
    this.pointer = new PointerLook(canvas, (yaw, pitch) => controls.addLook(yaw, pitch), () => shell.pause(), playing);
    addEventListener('keydown', this.onKey);
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.sync();
    });
    canvas.addEventListener('mousedown', (e) => {
      // The click that catches the pointer is not a shot.
      if (!playing() || !this.pointer.locked) return;
      if (e.button === 0) controls.press('fire');
      if (e.button === 2) this.aiming = true;
      this.sync();
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 2) this.aiming = false;
      this.sync();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  release(): void {
    this.keys.clear();
    this.aiming = false;
    this.controls.clear();
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyR' && !e.repeat) return this.shell.restart();
    if (!this.shell.isPlaying()) return;
    if (e.code === 'Escape') return this.shell.pause();
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    const press = PRESS[e.code];
    if (press && !e.repeat) this.controls.press(press);
    this.keys.add(e.code);
    this.sync();
  };

  private sync(): void {
    if (!this.shell.isPlaying()) return;
    const on = (...codes: string[]): number => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    const y = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
    const len = Math.max(1, Math.hypot(x, y));
    const c = this.controls;
    c.moveX = x / len;
    c.moveY = y / len;
    c.run = on('ShiftLeft', 'ShiftRight') === 1;
    c.interact = on('KeyE') === 1;
    c.aim = this.aiming;
  }
}
