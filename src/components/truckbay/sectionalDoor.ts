import * as THREE from 'three';
import { applyWorldSurface } from '../../utils/worldSurface';
import { createColorDataTexture } from '../../utils/textureGenerator';
import { artOn } from '../../runtime/artSwitches';
import { latticeHash } from '../../utils/surfaceClose';
import { SECTIONAL_DOOR } from './sectionalDoorSize';

export { SECTIONAL_DOOR };

/**
 * The dock door leaf (`RollUpDoor` in TruckBay.tsx), as a sectional door.
 *
 * final3 med-12 milling, far right: "a flat, untextured pale-blue panel". It
 * was a 9 x 4 x 0.15 box - the authored `dockDoorPanel` GLB is a box too, its
 * only detail a normal map at 0.2 scale - in a 0.6-metalness slate that
 * mirrored the sky. A sectional door is horizontal panels, each joined to the
 * next by a recessed hinge line, with pressed bands across each.
 *
 * PAINTED, NOT MODELLED. The first build modelled the joints and bands as
 * geometry. From the milling camera (34 m) their sunlit up-facing ledges -
 * 6 to 30 mm deep - were sub-pixel, and broke into rows of dots across the
 * leaf, whatever their height. The leaf is the box it always was, and the
 * panels are a mipmapped map down its face, which filters instead of
 * aliasing. Same envelope, so the roll-up animation is unchanged.
 */
/** Map rows: 64 px a metre down the leaf, so a joint is ~4 px at full size. */
const MAP_ROWS = 256;
/** Map byte values (sRGB, multiplying the material colour). */
const TONE = { panel: 228, band: 250, joint: 96, lip: 240 } as const;

/** The map's tone (0-1) at height `v` (0 bottom, 1 top) up the leaf. */
export function sectionalDoorTone(v: number): number {
  const { height, sections, jointHeight, ribHeight } = SECTIONAL_DOOR;
  const y = THREE.MathUtils.clamp(v, 0, 1) * height;
  const pitch = height / sections;
  const local = y - Math.floor(y / pitch) * pitch;
  const toJoint = Math.min(local, pitch - local);
  const index = Math.floor(y / pitch);
  // No joint line at the leaf's own bottom and top edges.
  const atEdge =
    (index === 0 && local < pitch / 2) || (index >= sections - 1 && local >= pitch / 2);
  if (!atEdge && toJoint < jointHeight / 2) return TONE.joint / 255;
  // The panel's top edge just under a joint catches the light (the hinge lip).
  if (!atEdge && pitch - local < jointHeight) return TONE.lip / 255;
  for (const centre of [pitch / 4, (3 * pitch) / 4]) {
    if (Math.abs(local - centre) < ribHeight / 2) return TONE.band / 255;
  }
  return TONE.panel / 255;
}

function buildPanelMap(): THREE.DataTexture {
  const data = new Uint8Array(4 * MAP_ROWS * 4);
  for (let row = 0; row < MAP_ROWS; row++) {
    const byte = Math.round(sectionalDoorTone((row + 0.5) / MAP_ROWS) * 255);
    for (let column = 0; column < 4; column++) {
      const i = (row * 4 + column) * 4;
      data[i] = byte;
      data[i + 1] = byte;
      data[i + 2] = byte;
      data[i + 3] = 255;
    }
  }
  const texture = createColorDataTexture(data, 4, MAP_ROWS);
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  return texture;
}

export function buildSectionalDoorGeometry(): THREE.BufferGeometry {
  const { width, height, depth } = SECTIONAL_DOOR;
  return new THREE.BoxGeometry(width, height, depth);
}

/** Rain runs down one leaf: how many, and the darkest of them (A12). */
export const DOOR_RUNS = { count: 34, columns: 1024, darkest: 0.3 } as const;

/**
 * The panel map with rain runs in it. Water lies in a hinge line and lets go at
 * the same weak places each time, so a run starts under a joint, falls straight,
 * and thins to nothing. Close ones share a start, and most of them are short.
 */
function buildRunMap(): THREE.DataTexture {
  const { width, height, sections } = SECTIONAL_DOOR;
  const { count, columns, darkest } = DOOR_RUNS;
  const dirt = new Float32Array(columns * MAP_ROWS);
  for (let i = 0; i < count; i++) {
    const h = (n: number) => latticeHash(i, n, 12);
    const group = Math.floor(i / 3);
    const x = (latticeHash(group, 0, 5) + 0.05 * (h(0) - 0.5)) * columns;
    const joint = 3 + Math.floor(latticeHash(group, 1, 5) * (sections - 3));
    const top = (joint / sections) * MAP_ROWS - 2;
    const fall = ((0.25 + 2 * h(1) * h(1)) / height) * MAP_ROWS;
    const half = ((0.006 + 0.01 * h(2)) / width) * columns;
    for (let row = Math.max(0, Math.ceil(top - fall)); row < top; row++) {
      const left = 1 - (top - row) / fall;
      const depth = darkest * (0.55 + 0.45 * h(3)) * left ** 1.2;
      for (let column = Math.floor(x - 4); column <= x + 4; column++) {
        if (column < 0 || column >= columns) continue;
        const across = (column - x) / (half * (0.5 + 0.5 * left));
        const at = row * columns + column;
        dirt[at] = Math.max(dirt[at], depth * Math.exp(-across * across));
      }
    }
  }
  const data = new Uint8Array(columns * MAP_ROWS * 4);
  for (let row = 0; row < MAP_ROWS; row++) {
    const byte = sectionalDoorTone((row + 0.5) / MAP_ROWS) * 255;
    for (let column = 0; column < columns; column++) {
      const at = row * columns + column;
      // Yard dirt: it takes a little more blue than red out of the paint.
      data.set(
        [byte * (1 - dirt[at]), byte * (1 - 1.06 * dirt[at]), byte * (1 - 1.18 * dirt[at]), 255],
        at * 4
      );
    }
  }
  const texture = createColorDataTexture(data, columns, MAP_ROWS);
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Painted steel, dielectric, panels in its map. The leaf rolls up, so its
 * surface field is in object rest space and rides with it instead of swimming.
 *
 * With A12 on (or the dock's rolling door, B14) its plane is as flat as pressed sheet. The 18 mm of relief that
 * suits a wall bent the reflection of the hall's far piers, in this glossy coat,
 * into the dark loops that read as stains.
 */
const doorSteel = (map: THREE.DataTexture) =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'dock-door-sectional-leaf',
      color: '#788a96',
      map,
      roughness: 0.44,
      metalness: 0,
    }),
    'painted',
    // ART A12, B14: the plain overrides go when either is on for good.
    {
      objectSpace: 1,
      weatherWet: true,
      ...(artOn('A12') || artOn('B14') ? { reliefMetres: 0.0012 } : null),
    }
  );
export const SECTIONAL_DOOR_MATERIAL = doorSteel(buildPanelMap());
/** The one-piece leaf: the same steel, with its runs. The shutter's panels share one shape. */
// ART A12: goes to plain doorSteel(buildRunMap()) when A12 is on for good.
export const SECTIONAL_LEAF_MATERIAL = artOn('A12')
  ? doorSteel(buildRunMap())
  : SECTIONAL_DOOR_MATERIAL;
