import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const tint = new THREE.Color();

/** Bake a flat colour into a geometry, optionally darkening towards the bottom (cheap occlusion). */
export function paint(g: THREE.BufferGeometry, color: number, floorShade = 1): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  const pos = out.getAttribute('position');
  out.computeBoundingBox();
  const { min, max } = out.boundingBox!;
  const h = Math.max(1e-4, max.y - min.y);
  const data = new Float32Array(pos.count * 3);
  tint.set(color);
  for (let i = 0; i < pos.count; i++) {
    const k = floorShade + (1 - floorShade) * Math.min(1, ((pos.getY(i) - min.y) / h) * 2.5);
    data[i * 3] = tint.r * k;
    data[i * 3 + 1] = tint.g * k;
    data[i * 3 + 2] = tint.b * k;
  }
  out.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return out;
}

/** Collects static parts and merges them, so a whole structure costs one draw call. */
export class PartBuilder {
  private parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, color: number, floorShade = 1): this {
    this.parts.push(paint(g, color, floorShade));
    return this;
  }

  /** Box centred on x and z, sitting between y0 and y1. */
  box(
    x: number, y0: number, z: number, w: number, y1: number, d: number, color: number, floorShade = 1,
  ): this {
    const g = new THREE.BoxGeometry(w, y1 - y0, d);
    g.translate(x, (y0 + y1) / 2, z);
    return this.add(g, color, floorShade);
  }

  build(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts);
    this.parts.forEach((g) => g.dispose());
    this.parts = [];
    return merged;
  }
}

/** Rescale UVs of a box or plane so textures tile by real size instead of stretching. */
export function planeUV(g: THREE.BufferGeometry, metresU: number, metresV: number): THREE.BufferGeometry {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * metresU, uv.getY(i) * metresV);
  return g;
}
