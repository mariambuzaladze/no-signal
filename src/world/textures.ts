import * as THREE from 'three';
import { Rng } from '../core/math';

export const SIGN_FONT = '"Noto Sans Georgian", "BPG Arial", "Segoe UI", "Helvetica Neue", Sylfaen, "DejaVu Sans", sans-serif';

type Ctx = CanvasRenderingContext2D;

export function canvasTexture(w: number, h: number, draw: (g: Ctx) => void, tile = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function speckle(g: Ctx, rng: Rng, w: number, h: number, count: number, alpha: number, size = 2): void {
  for (let i = 0; i < count; i++) {
    const v = rng.next() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${alpha * rng.next()})`;
    const r = rng.range(0.5, size);
    g.fillRect(rng.range(0, w), rng.range(0, h), r, r);
  }
}

/** Varketili's floor: polished slabs laid lengthways in mixed grey-green and grey-brown granite. */
export function platformFloor(): THREE.CanvasTexture {
  const W = 1024;
  return canvasTexture(W, W, (g) => {
    const rng = new Rng(41);
    const tones = ['#7f817b', '#777973', '#868780', '#6f716c', '#7c7c74', '#898a84', '#747569', '#686a65'];
    const cols = 9;
    const cw = W / cols;
    for (let c = 0; c < cols; c++) {
      // Rows are offset per column, and slab lengths vary, as in the real floor.
      let y = -rng.range(0, 120);
      const first = y;
      while (y < W + first) {
        let len = rng.range(90, 200);
        if (y + len > W + first - 90) len = W + first - y;
        g.fillStyle = rng.pick(tones);
        for (const wrap of [0, W]) {
          g.fillRect(c * cw, y + wrap, cw, len);
          g.strokeStyle = 'rgba(28,30,28,.6)';
          g.lineWidth = 1.6;
          g.strokeRect(c * cw, y + wrap, cw, len);
        }
        y += len;
      }
    }
    speckle(g, rng, W, W, 42000, 0.2, 2.4);
    for (let i = 0; i < 90; i++) {
      const x = rng.range(0, W);
      const y = rng.range(0, W);
      const r = rng.range(20, 90);
      const s = g.createRadialGradient(x, y, 0, x, y, r);
      s.addColorStop(0, `rgba(30,32,28,${rng.range(0.03, 0.12)})`);
      s.addColorStop(1, 'rgba(30,32,28,0)');
      g.fillStyle = s;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, true);
}

/** Curved metal cladding: large panels with dark joints and slightly uneven sheen. */
export function vaultPanels(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g) => {
    const rng = new Rng(7);
    for (let x = 0; x < 2; x++) for (let y = 0; y < 4; y++) {
      const v = Math.round(rng.range(196, 236));
      const px = x * 256;
      const py = y * 128;
      const s = g.createLinearGradient(px, py, px, py + 128);
      s.addColorStop(0, `rgb(${v},${v},${v + 1})`);
      s.addColorStop(1, `rgb(${v - 16},${v - 16},${v - 14})`);
      g.fillStyle = s;
      g.fillRect(px, py, 256, 128);
      g.strokeStyle = 'rgba(30,32,36,.8)';
      g.lineWidth = 2;
      g.strokeRect(px, py, 256, 128);
      g.strokeStyle = 'rgba(255,255,255,.22)';
      g.lineWidth = 1;
      g.strokeRect(px + 3, py + 3, 250, 122);
    }
    speckle(g, rng, 512, 512, 2500, 0.05);
  }, true);
}

/** Grey granite cladding of the track walls. */
export function graniteWall(): THREE.CanvasTexture {
  return canvasTexture(512, 256, (g) => {
    const rng = new Rng(19);
    for (let i = 0; i < 4; i++) {
      const v = Math.round(rng.range(120, 142));
      g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      g.fillRect(i * 128, 0, 128, 256);
    }
    speckle(g, rng, 512, 256, 16000, 0.28, 2.2);
    g.strokeStyle = 'rgba(24,26,30,.75)';
    g.lineWidth = 2.5;
    for (let i = 0; i <= 4; i++) {
      g.beginPath();
      g.moveTo(i * 128, 0);
      g.lineTo(i * 128, 256);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(0, 150);
    g.lineTo(512, 150);
    g.stroke();
  }, true);
}

export interface SignSpec {
  w: number;
  h: number;
  /** Omit for cut-out lettering on a transparent ground. */
  bg?: string;
  fg: string;
  main: string;
  sub?: string;
  mainSize: number;
  subSize?: number;
  arrow?: 'left' | 'right' | 'up';
  band?: string;
}

export function sign(s: SignSpec): THREE.CanvasTexture {
  return canvasTexture(s.w, s.h, (g) => {
    if (s.bg) {
      g.fillStyle = s.bg;
      g.fillRect(0, 0, s.w, s.h);
    }
    if (s.band) {
      g.fillStyle = s.band;
      g.fillRect(0, 0, s.h * 0.16, s.h);
    }
    g.fillStyle = s.fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const shift = s.arrow === 'left' || s.arrow === 'up' ? 0.42 : s.arrow === 'right' ? -0.42 : s.band ? 0.08 : 0;
    const cx = s.w / 2 + s.h * shift;
    g.font = `600 ${s.mainSize}px ${SIGN_FONT}`;
    g.fillText(s.main, cx, s.h * (s.sub ? 0.38 : 0.52));
    if (s.sub) {
      g.font = `400 ${s.subSize ?? s.mainSize / 2}px ${SIGN_FONT}`;
      g.fillText(s.sub, cx, s.h * 0.75);
    }
    if (s.arrow) {
      const r = s.h * 0.24;
      g.save();
      g.translate(s.arrow === 'right' ? s.w - s.h * 0.5 : s.h * 0.55, s.h / 2);
      g.rotate(s.arrow === 'right' ? 0 : s.arrow === 'left' ? Math.PI : -Math.PI / 2);
      g.strokeStyle = s.fg;
      g.lineWidth = s.h * 0.075;
      g.beginPath();
      g.moveTo(-r, 0);
      g.lineTo(r, 0);
      g.moveTo(r * 0.1, -r * 0.8);
      g.lineTo(r, 0);
      g.lineTo(r * 0.1, r * 0.8);
      g.stroke();
      g.restore();
    }
  });
}

const LINE_1 = [
  'ვარკეთილი', 'სამგორი', 'ისანი', '300 არაგველი', 'ავლაბარი', 'თავისუფლების მოედანი', 'რუსთაველი',
  'მარჯანიშვილი', 'სადგურის მოედანი', 'ნაძალადევი', 'გოცირიძე', 'დიდუბე', 'ღრმაღელე', 'გურამიშვილი',
  'სარაჯიშვილი', 'ახმეტელის თეატრი',
];

/** Line 1 diagram. Varketili is the first stop because it is the terminus. */
export function lineMap(): THREE.CanvasTexture {
  return canvasTexture(2048, 256, (g) => {
    g.fillStyle = '#eceae5';
    g.fillRect(0, 0, 2048, 256);
    g.fillStyle = '#c4242e';
    g.fillRect(70, 194, 1900, 12);
    LINE_1.forEach((name, i) => {
      const x = 80 + (i * 1850) / (LINE_1.length - 1);
      g.fillStyle = '#c4242e';
      g.beginPath();
      g.arc(x, 200, i === 0 ? 22 : 13, 0, 7);
      g.fill();
      g.fillStyle = '#eceae5';
      g.beginPath();
      g.arc(x, 200, i === 0 ? 11 : 6, 0, 7);
      g.fill();
      g.save();
      g.translate(x - 4, 166);
      g.rotate(-0.5);
      g.fillStyle = '#22242a';
      g.font = `${i === 0 ? 700 : 500} 25px ${SIGN_FONT}`;
      g.fillText(name, 0, 0);
      g.restore();
    });
  });
}

/** Soft radial falloff, used for contact shadows and lamp glow. */
export function softSpot(inner: string, outer: string): THREE.CanvasTexture {
  return canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, inner);
    r.addColorStop(1, outer);
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
}
