import { CONFIG } from '../config';

/** Mouse look through pointer lock. Shared by both games. */
export class PointerLook {
  constructor(
    private readonly canvas: HTMLCanvasElement,
    look: (yaw: number, pitch: number) => void,
    /** Escape gives the pointer back without a key event reaching the page. */
    lost: () => void,
    private readonly isPlaying: () => boolean,
  ) {
    document.addEventListener('mousemove', (e) => {
      if (!this.locked || !isPlaying()) return;
      const k = CONFIG.input.mouseSensitivity;
      // Some browsers report a huge jump right after locking.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      look(-e.movementX * k, -e.movementY * k);
    });
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked && isPlaying()) lost();
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && this.isPlaying() && !this.locked) this.lock();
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
}
