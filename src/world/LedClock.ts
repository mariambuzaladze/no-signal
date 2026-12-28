import * as THREE from 'three';
import type { Train } from '../train/Train';
import { canvasTexture } from './textures';

/** Which of the seven segments are lit for each digit: top, upper right, lower right, bottom, lower left, upper left, middle. */
const SEGMENTS = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
const RED = '#ff3a22';
const GREEN = '#25f07c';
const START_OF_DAY = 8 * 3600 + 47 * 60;

/**
 * The three-part clock that hangs over Tbilisi platforms: time of day, time since the last
 * train left, and a third counter. Here the third counts down to the doors closing.
 */
export class LedClock {
  readonly texture = canvasTexture(1024, 160, () => {});
  private readonly g: CanvasRenderingContext2D;
  private shown = '';

  constructor() {
    this.g = (this.texture.image as HTMLCanvasElement).getContext('2d')!;
    this.texture.anisotropy = 4;
  }

  update(train: Train): void {
    const now = START_OF_DAY + 12 + Math.floor(train.time);
    const two = (n: number): string => String(Math.floor(n)).padStart(2, '0');
    const time = `${two(now / 3600)}:${two((now / 60) % 60)}:${two(now % 60)}`;
    const departed = train.phase === 'departure';
    const since = departed ? train.phaseTime : 214 + train.time;
    const last = `${two(since / 60)}:${two(since % 60)}`;
    const left = Math.ceil(train.secondsUntilSealed);
    const next = `${two(left / 60)}:${two(left % 60)}`;
    const key = time + last + next;
    if (key === this.shown) return;
    this.shown = key;
    const { g } = this;
    g.fillStyle = '#0b0b0d';
    g.fillRect(0, 0, 1024, 160);
    g.fillStyle = '#26272b';
    for (const x of [472, 744]) g.fillRect(x, 0, 8, 160);
    this.write(time, 24, RED);
    this.write(last, 500, GREEN);
    this.write(next, 772, RED);
    this.texture.needsUpdate = true;
  }

  private write(text: string, x: number, color: string): void {
    const { g } = this;
    const w = 40;
    const h = 52;
    const y = 28;
    g.fillStyle = color;
    g.shadowColor = color;
    g.shadowBlur = 14;
    for (const ch of text) {
      if (ch === ':') {
        g.fillRect(x + 2, y + 28, 9, 9);
        g.fillRect(x + 2, y + 68, 9, 9);
        x += 22;
        continue;
      }
      const s = SEGMENTS[Number(ch)]!;
      const t = 9;
      const bars: [number, number, number, number][] = [
        [t, 0, w - t * 2, t], [w - t, t, t, h - t], [w - t, h + t / 2, t, h - t], [t, h * 2 - t / 2, w - t * 2, t],
        [0, h + t / 2, t, h - t], [0, t, t, h - t], [t, h - t / 4, w - t * 2, t],
      ];
      bars.forEach(([bx, by, bw, bh], i) => {
        if (s[i] === '1') g.fillRect(x + bx, y + by, bw, bh);
      });
      x += w + 14;
    }
    g.shadowBlur = 0;
  }

  /** Two-sided clock panels at the given places. */
  mesh(geometry: THREE.BufferGeometry): THREE.Mesh {
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false }));
  }
}
