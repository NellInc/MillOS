/**
 * Lamplight inside the Meadow shops, worked out once for every corner (F7, F10): no light in the
 * scene. A corner keeps how much it gets as its place on a picture two dots wide, dark to lit,
 * which the material reads as a light map. The counter's own lamps have been done so from the start.
 */
import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { applyWorldSurface } from '../../utils/worldSurface';

export type V3 = readonly [number, number, number];
export interface Lamp {
  readonly at: V3;
  /** 1 is a pendant of the shop. */
  readonly power: number;
  /** A corner this near is part of the bulb. */
  readonly bulb?: number;
}

/** What falls on a corner, 0 to 1. */
export function lampsOn(p: V3, n: V3, lamps: readonly Lamp[], everywhere: number) {
  let light = everywhere;
  for (const { at, power, bulb = 0 } of lamps) {
    const dx = at[0] - p[0],
      dy = at[1] - p[1],
      dz = at[2] - p[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bulb * bulb && Math.abs(dy) < 0.024) return 1;
    const facing = Math.max(0, (dx * n[0] + dy * n[1] + dz * n[2]) / Math.sqrt(d2 + 0.001));
    light += (power * (0.084 + 0.54 * facing)) / (0.6 + d2);
  }
  return Math.min(1, light);
}

/** Give a finished shape its lamplight; `also` may change what one corner gets. */
export function lightShop(
  g: THREE.BufferGeometry,
  lamps: readonly Lamp[],
  everywhere: number,
  also?: (light: number, p: V3, n: V3) => number
) {
  const { position, normal } = g.attributes;
  const uv = new Float32Array(position.count * 2).fill(0.5);
  for (let i = 0; i < position.count; i++) {
    const p = [position.getX(i), position.getY(i), position.getZ(i)] as const;
    const n = [normal.getX(i), normal.getY(i), normal.getZ(i)] as const;
    const light = lampsOn(p, n, lamps, everywhere);
    uv[2 * i] = 0.25 + 0.5 * Math.max(0, Math.min(1, also ? also(light, p, n) : light));
  }
  g.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function lampLitMaterial(colour: V3, intensity: number) {
  const map = createLinearDataTexture(new Uint8Array([0, 0, 0, 255, ...colour, 255]), 2, 1);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  map.channel = 1;
  return applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.76,
      lightMap: map,
      lightMapIntensity: intensity,
    }),
    'painted'
  );
}

const _a = new THREE.Vector3(),
  _b = new THREE.Vector3(),
  _c = new THREE.Color();
/** Flat four-cornered pieces by the hundred: tiles, plaster, panes. */
export class Faces {
  private readonly at: number[] = [];
  private readonly out: number[] = [];
  private readonly rgb: number[] = [];
  private readonly corners: number[] = [];

  /** Corners run anticlockwise as you look at the face. */
  quad(a: V3, b: V3, c: V3, d: V3, colour: string, gain: number | ((p: V3) => number) = 1) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    _b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    _a.cross(_b).normalize();
    const first = this.at.length / 3;
    _c.set(colour);
    for (const p of [a, b, c, d]) {
      const k = typeof gain === 'number' ? gain : gain(p);
      this.at.push(...p);
      this.out.push(_a.x, _a.y, _a.z);
      this.rgb.push(_c.r * k, _c.g * k, _c.b * k);
    }
    this.corners.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  into(b: PlotGeometry) {
    if (!this.corners.length) return;
    const g = new THREE.BufferGeometry().setIndex(this.corners);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.out, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((this.at.length / 3) * 2), 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    b.parts.push(g);
  }
}

/** A lamp under an enamelled shade, its bulb at the lamp's own place. */
export function pendant(b: PlotGeometry, [x, y, z]: V3, ceiling: number, shade: string, size = 1) {
  const turn = (top: number, foot: number, h: number, up: number, colour: string) =>
    b.add(
      new THREE.CylinderGeometry(top * size, foot * size, h * size, 14).translate(
        x,
        y + up * size,
        z
      ),
      colour
    );
  b.box(
    [0.014, ceiling - y - 0.17 * size, 0.014],
    [x, (ceiling + y + 0.17 * size) / 2, z],
    '#2c2622'
  );
  turn(0.07, 0.24, 0.16, 0.1, shade);
  turn(0.242, 0.242, 0.018, 0.018, '#e7ad53');
  turn(0.15, 0.14, 0.026, -0.004, '#fff5d6');
}
