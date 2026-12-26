import React, { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { useProductionStore } from '../../stores/productionStore';
import type { MachineData } from '../../types';
import { PAGE_PANE } from '../trouble/troubleScreens';
import { BARS, counterCell, SEGMENTS } from './PackerCounters';

/**
 * WHAT THE MACHINES' OWN SCREENS READ (`endHall`). Mills and sifters showed four
 * empty boxes in every picture and in play. Each shows how hard it is working:
 * its load in per cent, the figure the bank's dial and the near instrument
 * read, over a bar of the same length. The packers keep the day's sacks. One
 * draw for all of them, in place of `PackerCounters`.
 */
export const MACHINE_FIGURES = artOn('endHall');

/** The rounded plate a screen is printed on, its page in front alone: round the edges the page came
 * again, squashed. The other five sides take the dark of the page's corner. */
export function pageInFront(plate: THREE.BufferGeometry): THREE.BufferGeometry {
  const own = plate.clone();
  const uv = own.getAttribute('uv');
  const FRONT = 4;
  for (let i = 0; i < uv.count; i++)
    if (Math.floor((i * 6) / uv.count) !== FRONT) uv.setXY(i, 0.02, 0.02);
  return own;
}

const CELL = { wide: 42, high: 70 } as const;
const BLANK = 10;
/** After the ten digits and the unlit place: per cent, the page, and the bar's two colours. */
export const FIGURE_CELLS = { percent: 11, page: 12, lit: 13, ghost: 14, count: 15 } as const;
const INK = [9, 20, 28];
const LIT = [150, 240, 214];
const GHOST = [17, 38, 46];
const SACK_PLACES = 5;
const LOAD_PLACES = 3;

type Mount = RefObject<THREE.InstancedMesh | null>;

/** The cells, digits as `PackerCounters` draws them. */
export function createFigureSheet(): THREE.DataTexture {
  const { count, percent, lit, ghost } = FIGURE_CELLS;
  const { wide, high } = CELL;
  const data = new Uint8Array(count * wide * high * 4);
  for (let cell = 0; cell < count; cell++)
    for (let py = 0; py < high; py++)
      for (let px = 0; px < wide; px++) {
        const y = (py + 0.5) / high - 0.5;
        const x = ((px + 0.5) / wide - 0.5) * (wide / high) * 1.35 - y * 0.08;
        let rgb = cell === lit ? LIT : cell === ghost ? GHOST : INK;
        if (cell <= BLANK)
          BARS.forEach(([bx, by, flat], s) => {
            const along = Math.abs(flat ? x - bx : y - by);
            const off = Math.abs(flat ? y - by : x - bx);
            if (off < 0.05 && along + off < (flat ? 0.215 : 0.165))
              rgb = cell < BLANK && SEGMENTS[cell][s] === '1' ? LIT : GHOST;
          });
        else if (cell === percent) {
          const ring = (cx: number, cy: number) =>
            Math.abs(Math.hypot(x - cx, y - cy) - 0.085) < 0.036;
          const slash = Math.abs(x * 0.86 - y * 0.5) < 0.036 && Math.abs(y) < 0.3;
          if (ring(-0.17, 0.2) || ring(0.17, -0.2) || slash) rgb = LIT;
        }
        data.set([...rgb, 255], (py * count * wide + cell * wide + px) * 4);
      }
  const sheet = new THREE.DataTexture(data, count * wide, high, THREE.RGBAFormat);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.magFilter = THREE.LinearFilter;
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = 8;
  sheet.needsUpdate = true;
  return sheet;
}

let glass: THREE.MeshStandardMaterial | null = null;
function figureMaterial() {
  if (glass) return glass;
  const sheet = createFigureSheet();
  return (glass = new THREE.MeshStandardMaterial({
    name: 'machine-figures',
    map: sheet,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: sheet,
    emissiveIntensity: 1,
    roughness: 0.14,
    metalness: 0,
  }));
}

/** One piece of a screen, in the screen's own unit box: middle, half size, cell. */
export type Piece = readonly [
  x: number,
  y: number,
  halfW: number,
  halfH: number,
  cell: number,
  up: number,
];

const W = PAGE_PANE.halfW;
const H = PAGE_PANE.halfH;

/** The pieces a screen is made of: always the same number for one kind, whatever it reads. */
export function sackPieces(count: number): Piece[] {
  return [
    [0, 0, W, H, FIGURE_CELLS.page, 0],
    ...Array.from(
      { length: SACK_PLACES },
      (_, i): Piece => [
        ((i + 0.5) / SACK_PLACES - 0.5) * W * 1.86,
        0,
        (W * 0.93) / SACK_PLACES,
        H * 0.62,
        counterCell(count, i),
        1,
      ]
    ),
  ];
}
export function loadPieces(load: number): Piece[] {
  const shown = Math.min(100, Math.max(0, Math.round(load)));
  const half = W * 0.9;
  const full = (half * 2 * shown) / 100;
  // Three places and the sign, the sign a little apart.
  const each = (W * 0.86) / (LOAD_PLACES + 1);
  return [
    [0, 0, W, H, FIGURE_CELLS.page, 0],
    ...Array.from(
      { length: LOAD_PLACES + 1 },
      (_, i): Piece => [
        (i - LOAD_PLACES / 2) * each * 2.1 + (i === LOAD_PLACES ? each * 0.12 : 0),
        H * 0.24,
        each,
        H * 0.6,
        i === LOAD_PLACES ? FIGURE_CELLS.percent : counterCell(shown, i + 2),
        1,
      ]
    ),
    [-half + full / 2, -H * 0.68, full / 2, H * 0.13, FIGURE_CELLS.lit, 1],
    [full / 2, -H * 0.68, half - full / 2, H * 0.13, FIGURE_CELLS.ghost, 1],
  ];
}

const SACK_QUADS = sackPieces(0).length;
const LOAD_QUADS = loadPieces(0).length;
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

interface Screen {
  readonly id: string;
  readonly mount: Mount;
  readonly index: number;
  readonly packs: boolean;
  /** Its first quad. */
  readonly from: number;
}

export const MachineFigures: React.FC<{
  readonly packers: readonly MachineData[];
  readonly mills: readonly MachineData[];
  readonly sifters: readonly MachineData[];
  readonly packerScreens: Mount;
  readonly millScreens: Mount;
  readonly sifterScreens: Mount;
}> = ({ packers, mills, sifters, packerScreens, millScreens, sifterScreens }) => {
  const mesh = useRef<THREE.Mesh>(null);
  const roster = [packers, mills, sifters].map((list) => list.map(({ id }) => id).join()).join('|');
  const { screens, geometry } = useMemo(() => {
    let from = 0;
    const list: Screen[] = [];
    for (const [machines, mount, packs] of [
      [packers, packerScreens, true],
      [mills, millScreens, false],
      [sifters, sifterScreens, false],
    ] as const)
      machines.forEach(({ id }, index) => {
        list.push({ id, mount, index, packs, from });
        from += packs ? SACK_QUADS : LOAD_QUADS;
      });
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
    ] as const)
      g.setAttribute(
        name,
        new THREE.BufferAttribute(new Float32Array(from * 4 * size), size).setUsage(
          THREE.DynamicDrawUsage
        )
      );
    const index: number[] = [];
    for (let q = 0; q < from; q++)
      index.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3);
    g.setIndex(index);
    return { screens: list, geometry: g };
    // The roster decides the shape; a change of status does not.
  }, [roster, packerScreens, millScreens, sifterScreens]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const kept = useRef<{ geometry: THREE.BufferGeometry | null; read: number[]; pieces: Piece[][] }>(
    {
      geometry: null,
      read: [],
      pieces: [],
    }
  );
  const scratch = useMemo(
    () => ({ at: new THREE.Matrix4(), corner: new THREE.Vector3(), normal: new THREE.Vector3() }),
    []
  );

  // After the machines have moved (-1): a sifter's screen swings with it.
  useFrame(() => {
    const state = kept.current;
    if (state.geometry !== geometry) {
      state.geometry = geometry;
      state.read.length = state.pieces.length = 0;
    }
    const { dailyBagsProduced, machines } = useProductionStore.getState();
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normals = geometry.getAttribute('normal') as THREE.BufferAttribute;
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    const { at, corner, normal } = scratch;
    let turned = false;
    for (let s = 0; s < screens.length; s++) {
      const { id, mount, index, packs, from } = screens[s];
      let value = packs ? dailyBagsProduced : 0;
      if (!packs)
        for (let i = 0; i < machines.length; i++)
          if (machines[i].id === id) {
            value = machines[i].metrics.load;
            break;
          }
      const whole = Math.round(value);
      if (state.read[s] !== whole) {
        state.read[s] = whole;
        state.pieces[s] = packs ? sackPieces(value) : loadPieces(value);
        turned = true;
        state.pieces[s].forEach(([, , , , cell], q) =>
          CORNERS.forEach(([sx, sy], k) =>
            uv.setXY(
              (from + q) * 4 + k,
              (cell + 0.5 + sx * 0.49) / FIGURE_CELLS.count,
              0.5 + sy * 0.49
            )
          )
        );
      }
      const batch = mount.current;
      if (batch && index < batch.count) batch.getMatrixAt(index, at);
      else at.makeScale(0, 0, 0);
      normal.setFromMatrixColumn(at, 2).normalize();
      const pieces = state.pieces[s];
      for (let q = 0; q < pieces.length; q++) {
        const [x, y, halfW, halfH, , up] = pieces[q];
        for (let k = 0; k < 4; k++) {
          // Over the drawn page, and under the pages a stopped or failing machine puts up.
          corner
            .set(x + CORNERS[k][0] * halfW, y + CORNERS[k][1] * halfH, 0.508 + 0.006 * up)
            .applyMatrix4(at);
          const n = (from + q) * 4 + k;
          position.setXYZ(n, corner.x, corner.y, corner.z);
          normals.setXYZ(n, normal.x, normal.y, normal.z);
        }
      }
    }
    position.needsUpdate = normals.needsUpdate = true;
    if (turned) uv.needsUpdate = true;
    // Once is enough: a sifter swings by centimetres, and the ball has that much to spare.
    if (!geometry.boundingSphere?.radius) {
      geometry.computeBoundingSphere();
      if (geometry.boundingSphere?.radius) geometry.boundingSphere.radius += 0.5;
    }
  }, -0.6);

  return (
    <mesh
      ref={mesh}
      name="machine-figures"
      geometry={geometry}
      material={figureMaterial()}
      userData={{ noStaticBatch: true }}
      raycast={() => null}
    />
  );
};
