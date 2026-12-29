import type { Controls } from './Controls';
import { PointerLook } from './PointerLook';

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
  private readonly pointer: PointerLook;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly controls: Controls,
    private readonly shell: ShellActions,
  ) {
    addEventListener('keydown', this.onKey);
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.sync();
    });
    this.pointer = new PointerLook(canvas, (yaw, pitch) => controls.addLook(yaw, pitch), () => shell.pause(), () => shell.isPlaying());
  }

  lock(): void {
    this.pointer.lock();
  }
  unlock(): void {
    this.pointer.unlock();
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
