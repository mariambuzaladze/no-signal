import { CONFIG } from '../config';
import type { Controls } from './Controls';

export interface ShellActions {
  pause(): void;
  restart(): void;
  toggleView(): void;
  /** Number keys 1 to 3. */
  chooseArrangement(index: number): void;
  isPlaying(): boolean;
}

/** Keyboard and mouse. Uses physical key codes, so it works on Georgian layouts too. */
export class DesktopInput {
  private readonly keys = new Set<string>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly controls: Controls,
    private readonly shell: ShellActions,
  ) {
    addEventListener('keydown', this.onKey);
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.sync();
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked || !this.shell.isPlaying()) return;
      const k = CONFIG.input.mouseSensitivity;
      // Some browsers report a huge jump right after locking.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.controls.addLook(-e.movementX * k, -e.movementY * k);
    });
    document.addEventListener('pointerlockchange', () => {
      // Escape releases the lock without a key event reaching the page.
      if (!this.locked && this.shell.isPlaying()) this.shell.pause();
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && this.shell.isPlaying() && !this.locked) this.lock();
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** May be refused briefly after Escape; a click on the game tries again. */
  lock(): void {
    try {
      const result = this.canvas.requestPointerLock() as Promise<void> | undefined;
      result?.catch(() => {});
    } catch {
      /* Not supported: keyboard still works. */
    }
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  release(): void {
    this.keys.clear();
    this.sync();
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey) this.shell.restart();
    if (/^Digit[1-3]$/.test(e.code) && !e.repeat && !e.ctrlKey && !e.metaKey) this.shell.chooseArrangement(Number(e.code[5]) - 1);
    if (!this.shell.isPlaying()) return;
    if (e.code === 'Escape') {
      this.shell.pause();
      return;
    }
    if (e.ctrlKey || e.metaKey) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'Space') this.controls.pressAction();
      if (e.code === 'KeyV') this.shell.toggleView();
    }
    this.keys.add(e.code);
    this.sync();
  };

  private sync(): void {
    const on = (...codes: string[]): number => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    let x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    let y = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    this.controls.moveX = x;
    this.controls.moveY = y;
    this.controls.sprint = on('ShiftLeft', 'ShiftRight') === 1;
  }
}
