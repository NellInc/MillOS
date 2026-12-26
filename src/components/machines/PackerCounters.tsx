import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useProductionStore } from '../../stores/productionStore';
import type { MachineData } from '../../types';
import { PAGE_PANE } from '../trouble/troubleScreens';

/**
 * THE SACKS PACKED TODAY, ON THE PACKERS' OWN SCREENS (B1). The one count the
 * plant keeps is the whole line's (`dailyBagsProduced`, the figure the reports
 * read), so every packer shows that; it holds still when the packing does.
 * One draw, rewritten only when the count moves. Segment digits, no words.
 */
const DIGITS = 5;
/** Ten digits, an unlit place, and the page they lie on. */
const CELLS = 12;
const BLANK = 10;
const PAGE = 11;
const WIDE = 42;
const HIGH = 70;
const INK = [9, 20, 28];
const LIT = [150, 240, 214];
const GHOST = [17, 38, 46];
/** The screen's box: `packerScreenRef` in `CompactMachines.tsx`, at the packers' installed size. */
const SCREEN = {
  y: 4.05 * 0.6,
  z: 1.78 * 0.6,
  wide: 0.72 * 0.6,
  high: 0.5 * 0.6,
  deep: 0.08 * 0.6,
};

/** Segments: top, upper left, upper right, middle, lower left, lower right, foot. */
export const SEGMENTS = [
  '1110111',
  '0010010',
  '1011101',
  '1011011',
  '0111010',
  '1101011',
  '1101111',
  '1010010',
  '1111111',
  '1111011',
];
export const BARS = [
  [0, 0.36, 1],
  [-0.24, 0.18, 0],
  [0.24, 0.18, 0],
  [0, 0, 1],
  [-0.24, -0.18, 0],
  [0.24, -0.18, 0],
  [0, -0.36, 1],
] as const;

function createSheet(): THREE.DataTexture {
  const data = new Uint8Array(CELLS * WIDE * HIGH * 4);
  for (let cell = 0; cell < CELLS; cell++)
    for (let py = 0; py < HIGH; py++)
      for (let px = 0; px < WIDE; px++) {
        const y = (py + 0.5) / HIGH - 0.5;
        const x = ((px + 0.5) / WIDE - 0.5) * (WIDE / HIGH) * 1.35 - y * 0.08;
        let rgb = INK;
        if (cell !== PAGE)
          BARS.forEach(([bx, by, flat], s) => {
            const along = Math.abs(flat ? x - bx : y - by);
            const off = Math.abs(flat ? y - by : x - bx);
            // Pointed ends, with a sliver of dark between neighbours.
            if (off < 0.05 && along + off < (flat ? 0.215 : 0.165))
              rgb = cell < BLANK && SEGMENTS[cell][s] === '1' ? LIT : GHOST;
          });
        data.set([...rgb, 255], (py * CELLS * WIDE + cell * WIDE + px) * 4);
      }
  const sheet = new THREE.DataTexture(data, CELLS * WIDE, HIGH, THREE.RGBAFormat);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.magFilter = THREE.LinearFilter;
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = 8;
  sheet.needsUpdate = true;
  return sheet;
}

let glass: THREE.MeshStandardMaterial | null = null;
/** As the screens it lies on. */
function counterMaterial() {
  if (glass) return glass;
  const sheet = createSheet();
  return (glass = new THREE.MeshStandardMaterial({
    name: 'packer-counters',
    map: sheet,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: sheet,
    emissiveIntensity: 1,
    roughness: 0.14,
    metalness: 0,
  }));
}

function createCounters(packers: readonly MachineData[]): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const quad = (x: number, y: number, z: number, halfW: number, halfH: number, cell: number) => {
    const at = position.length / 3;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      position.push(x + sx * halfW, y + sy * halfH, z);
      normal.push(0, 0, 1);
      uv.push((cell + 0.5 + sx * 0.49) / CELLS, 0.5 + sy * 0.49);
    }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  const wide = SCREEN.wide * PAGE_PANE.halfW;
  const high = SCREEN.high * PAGE_PANE.halfH;
  for (const { position: at } of packers) {
    const x = at[0];
    const y = at[1] + SCREEN.y;
    // Over the drawn page and under the pages a stopped or failing machine puts up.
    const z = at[2] + SCREEN.z + SCREEN.deep * 0.508;
    quad(x, y, z, wide, high, PAGE);
    for (let i = 0; i < DIGITS; i++)
      quad(
        x + ((i + 0.5) / DIGITS - 0.5) * wide * 1.86,
        y,
        z + 0.0004,
        (wide * 0.93) / DIGITS,
        high * 0.62,
        BLANK
      );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  const cells = new THREE.Float32BufferAttribute(uv, 2);
  cells.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('uv', cells);
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** Which cell a place shows: its digit, or nothing before the first. */
export function counterCell(count: number, place: number): number {
  const shown = Math.min(10 ** DIGITS - 1, Math.max(0, Math.floor(count)));
  const unit = 10 ** (DIGITS - 1 - place);
  return shown < unit && unit > 1 ? BLANK : Math.floor(shown / unit) % 10;
}

export const PackerCounters: React.FC<{ packers: readonly MachineData[] }> = ({ packers }) => {
  const spots = packers.map(({ position }) => position.join()).join('|');
  // The places decide the shape; a change of status does not.
  const geometry = useMemo(() => createCounters(packers), [spots]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const shown = useRef({ count: -1, geometry });

  useFrame(() => {
    const count = useProductionStore.getState().dailyBagsProduced;
    if (shown.current.count === count && shown.current.geometry === geometry) return;
    shown.current.count = count;
    shown.current.geometry = geometry;
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let quad = 0; quad < uv.count / 4; quad++) {
      const place = (quad % (DIGITS + 1)) - 1;
      if (place < 0) continue;
      const cell = counterCell(count, place);
      for (let k = 0; k < 4; k++) {
        const right = k === 1 || k === 2 ? 0.49 : -0.49;
        uv.setX(quad * 4 + k, (cell + 0.5 + right) / CELLS);
      }
    }
    uv.needsUpdate = true;
  });

  return (
    <mesh
      name="packer-counters"
      geometry={geometry}
      material={counterMaterial()}
      userData={{ noStaticBatch: true }}
    />
  );
};
