/**
 * THE MARKET SHUT FOR THE NIGHT (art entry C10): a canvas sheet over the goods on
 * each counter, corded down, drawn off by the seller in the morning and over
 * again before they go. One mesh for all four, not drawn while the market is open.
 */
import * as THREE from 'three';
import { MARKET_STALLS, VILLAGE_X, type StallId } from '../../constants/marketLayout';
import { instanceScale, instanceYaw } from '../models/GeneratedModel';
import { MARKET_MATERIAL } from './marketThings';

/** A sheet in its stall's own frame: how far it reaches, its hem, and the goods it lies on. */
interface Sheet {
  readonly stall: StallId;
  readonly x: readonly [number, number];
  readonly z: readonly [number, number];
  readonly hem: number;
  readonly colour: string;
  readonly over: (x: number, z: number) => number;
}
const hill = (x: number, z: number, cx: number, cz: number, wide: number) =>
  Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / wide ** 2);
/** The three crates show through: the canvas hangs a little between them. */
const crates = (z: number) => -0.028 * (0.5 + 0.5 * Math.cos((z / 0.36) * Math.PI));
const ACROSS: Sheet['x'] = [-0.765, 0.75];
const ALONG: Sheet['z'] = [-1.17, 1.17];
const SHEETS: readonly Sheet[] = [
  {
    stall: 'greens',
    x: ACROSS,
    z: ALONG,
    hem: 0.76,
    colour: '#6f7a5c',
    over: (_, z) => 1.265 + crates(z),
  },
  {
    stall: 'cheese',
    x: ACROSS,
    z: ALONG,
    hem: 0.77,
    colour: '#b3a27c',
    over: (_, z) => 1.205 - 0.02 * z + 0.6 * crates(z),
  },
  // The cheesemonger's low board has its own.
  {
    stall: 'cheese',
    x: [-1.12, -0.775],
    z: [0, 1.24],
    hem: 0.66,
    colour: '#a8966f',
    over: (x, z) => 0.93 + 0.21 * hill(x, z, -0.86, 0.19, 0.32),
  },
  // Over the neck of the flour sack at one end.
  {
    stall: 'bread',
    x: ACROSS,
    z: ALONG,
    hem: 0.75,
    colour: '#aa9670',
    over: (x, z) => 1.235 + crates(z) + 0.2 * hill(x, z, 0.15, 0.82, 0.3),
  },
  {
    stall: 'harvest',
    x: ACROSS,
    z: ALONG,
    hem: 0.76,
    colour: '#8f7a58',
    over: (x, z) => 1.3 + 0.8 * crates(z) + 0.04 * hill(x, z, 0.1, -0.7, 0.5),
  },
];
const COLUMNS = 18;
const ROWS = 26;
const CORDS = [0.2, 0.52, 0.83] as const;
const ROPE = '#cbb78a';

/** Across a sheet, `u` 0 to 1: down one side, over the top, down the other. */
function lie({ x: [left, right], z: [from, to], hem, over }: Sheet, u: number, v: number) {
  const side = 0.2;
  const top = Math.min(1, Math.max(0, (u - side) / (1 - 2 * side)));
  // Between the posts it reaches past the last crate.
  const between = top > 0.13 && top < 0.87 ? 0.1 : 0;
  const z = from + (to - from) * v + (v < 0.05 ? -between : v > 0.95 ? between : 0);
  const x = left + (right - left) * (0.035 + 0.93 * top);
  // At the two ends it comes down on to the boards.
  const end = Math.min(1, Math.min(v, 1 - v) / 0.055);
  const low = hem + 0.2;
  const crown = low + (over(x, z) - low) * (0.12 + 0.88 * Math.sqrt(end));
  // Rounded where it goes over the edge.
  const edge = Math.min(top, 1 - top);
  const shoulder = crown - 0.05 * Math.max(0, 1 - edge / 0.09) ** 2;
  const down = u < side ? 1 - u / side : u > 1 - side ? (u - 1 + side) / side : 0;
  const fold = Math.sin(z * 17 + (u < 0.5 ? 0 : 2)) + 0.6 * Math.sin(z * 41 + 1.3);
  return new THREE.Vector3(
    x + (u < 0.5 ? -1 : 1) * down * (0.018 + 0.012 * fold),
    shoulder + (hem + 0.012 * fold - shoulder) * down,
    z
  );
}

/** Every sheet as one geometry, with where each vertex lies when its sheet is spread. */
export class MarketCovers {
  readonly mesh: THREE.Mesh;
  /** Of each stall's sheet, how much is drawn over: 0 open, 1 shut. */
  private readonly shut = new Map<StallId, number>();
  private readonly parts: {
    stall: StallId;
    first: number;
    rows: number;
    columns: number;
    /** Along its sheet, 0 to 1, for each row. */
    along: Float32Array;
    spread: Float32Array;
  }[] = [];

  constructor() {
    const position: number[] = [];
    const colour: number[] = [];
    const index: number[] = [];
    const paint = new THREE.Color();
    const at = new THREE.Vector3();
    const turn = new THREE.Matrix4();
    const strip = (
      stall: StallId,
      rows: number,
      columns: number,
      along: (row: number) => number,
      point: (row: number, column: number) => THREE.Vector3,
      shade: (row: number, column: number) => THREE.Color
    ) => {
      const { x, z } = MARKET_STALLS.find((one) => one.id === stall)!;
      const place = [x, 0, z] as const;
      turn
        .makeRotationY(instanceYaw(place))
        .scale(at.setScalar(instanceScale(place)))
        .setPosition(VILLAGE_X + x, 0, z);
      const first = position.length / 3;
      const lengths = new Float32Array(rows);
      for (let r = 0; r < rows; r++) {
        lengths[r] = along(r);
        for (let c = 0; c < columns; c++) {
          position.push(...point(r, c).applyMatrix4(turn).toArray());
          colour.push(...shade(r, c).toArray());
          if (r + 1 < rows && c + 1 < columns) {
            const i = first + r * columns + c;
            index.push(i, i + columns, i + 1, i + 1, i + columns, i + columns + 1);
          }
        }
      }
      this.parts.push({
        stall,
        first,
        rows,
        columns,
        along: lengths,
        spread: new Float32Array(position.slice(first * 3)),
      });
    };
    for (const sheet of SHEETS) {
      strip(
        sheet.stall,
        ROWS + 1,
        COLUMNS + 1,
        (r) => r / ROWS,
        (r, c) => lie(sheet, c / COLUMNS, r / ROWS),
        (r, c) => {
          // Weathered along the hem, a little uneven everywhere.
          const hem = Math.max(0, Math.abs(c / COLUMNS - 0.5) * 2 - 0.62) / 0.38;
          const patch = 0.05 * Math.sin(r * 1.7 + c * 0.9) + 0.04 * Math.sin(r * 0.6 - c * 1.3);
          return paint.set(sheet.colour).multiplyScalar(1 + patch - 0.26 * hem);
        }
      );
      // Cord over the top and down either side, a finger thick.
      const long = sheet.z[1] - sheet.z[0];
      for (const v of long > 2 ? CORDS : [0.5]) {
        const [thick, sides, steps] = [0.009, 5, 30];
        strip(
          sheet.stall,
          sides + 1,
          steps + 1,
          () => v + 0.02,
          (r, c) => {
            const angle = (r / sides) * 2 * Math.PI;
            const u = 0.012 + (0.976 * c) / steps;
            const p = lie(sheet, u, v);
            const out = u < 0.2 ? -1 : u > 0.8 ? 1 : 0;
            const reach = thick * Math.cos(angle) + 0.006;
            p.x += out * reach;
            p.y += (out ? 0.3 : 1) * reach;
            p.z += thick * Math.sin(angle);
            return p;
          },
          () => paint.set(ROPE)
        );
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.name = 'market-covers';
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    this.mesh = new THREE.Mesh(geometry, MARKET_MATERIAL);
    this.mesh.name = geometry.name;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    for (const { id } of MARKET_STALLS) this.shut.set(id, 1);
  }

  /** Draws a stall's sheet as far over as `shut` says; does nothing while that stands. */
  draw(stall: StallId, shut: number) {
    if (this.shut.get(stall) === shut) return;
    this.shut.set(stall, shut);
    const { geometry } = this.mesh;
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const to = position.array as Float32Array;
    for (const { stall: of, first, rows, columns, along, spread } of this.parts) {
      if (of !== stall) continue;
      for (let r = 0; r < rows; r++) {
        // What is not yet over lies gathered at the edge that is being drawn.
        const gathered = rows > 10 && along[r] > shut;
        const row = gathered ? shut * (rows - 1) : r;
        const low = Math.min(rows - 2, Math.floor(row));
        const part = row - low;
        const gone = rows <= 10 && along[0] > shut;
        for (let k = 0; k < columns * 3; k++) {
          const a = spread[(low * columns + (gone ? 0 : Math.floor(k / 3))) * 3 + (k % 3)];
          const b = spread[((low + 1) * columns + (gone ? 0 : Math.floor(k / 3))) * 3 + (k % 3)];
          to[(first + r * columns) * 3 + k] =
            gone && r > 0 ? to[first * 3 + (k % 3)] : a + (b - a) * part;
        }
      }
    }
    position.needsUpdate = true;
    if (shut > 0) geometry.computeVertexNormals();
    this.mesh.visible = false;
    for (const one of this.shut.values()) if (one > 0) this.mesh.visible = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}
