/**
 * The petrol pumps as somebody uses them (finishing round, station 11): a nozzle at
 * hand height on every pump with its hose in a loop, the grade on a panel, and the
 * oil and tyre marks of the cars that stand there. All in the station's own metres.
 *
 * The pump nearest the road has its nozzle from `yardLife/PumpCustomer`, which hands
 * it to whoever stops for petrol; the other three hang the same one, always.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../constants/renderLayers';
import { GAS_STATION_SITE } from '../../constants/siteLayout';
import { PUMP_NOZZLE, PUMP_SWIVEL } from '../../simulation/pumpVisit';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { STATION_POSTER_PALETTE } from '../scenery/AuthoredPropTrim';
import { placeChance } from '../garden/plantMarks';
import { bendHose, cradleGeometry, hoseGeometry, nozzleGeometry } from '../yardLife/pumpHose';
import { createPumpLabels, pumpLabelMaterial, PUMPS_SPEAK } from './pumpLabels';
import { mergeQuads, sheetQuad, stationSheetMaterial } from './stationSheet';

/** Each pump's middle and the way its face looks, +1 for +z. The customer's own pump is first. */
export const PUMPS = [
  { x: 3, z: -0.9, faces: -1 },
  { x: 3, z: 0.9, faces: 1 },
  { x: -3, z: -0.9, faces: -1 },
  { x: -3, z: 0.9, faces: 1 },
] as const;

const [SITE_X, , SITE_Z] = GAS_STATION_SITE.position;
/** The customer's nozzle and swivel, from the middle of the pump they belong to. */
const fromPump = ({ x, y, z }: { x: number; y: number; z: number }) =>
  [x - SITE_X - PUMPS[0].x, y, z - SITE_Z - PUMPS[0].z] as const;
const NOZZLE = fromPump(PUMP_NOZZLE);
const SWIVEL = fromPump(PUMP_SWIVEL);

function plain(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.deleteAttribute('uv');
  if (!geometry.index) return geometry;
  const open = geometry.toNonIndexed();
  geometry.dispose();
  return open;
}

/** The arms that carry cradle and swivel, off the pump's corner. */
function brackets(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const steel = '#4a5052';
  for (const y of [SWIVEL[1], NOZZLE[1] + 0.03])
    g.box([0.15, 0.05, 0.05], [SWIVEL[0] - 0.045, y, SWIVEL[2] + 0.03], steel);
  return plain(g.finish());
}

/** One nozzle hung up, its cradle and its hose, about a pump that faces -z. */
function hungNozzle(): THREE.BufferGeometry[] {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.05, 0, 0));
  const tail = new THREE.Vector3(0, 0, -0.13).applyQuaternion(turn);
  const hose = hoseGeometry();
  bendHose(hose, SWIVEL, [NOZZLE[0] + tail.x, NOZZLE[1] + tail.y, NOZZLE[2] + tail.z], 0.2);
  const count = hose.getAttribute('position').count;
  const black = new THREE.Color('#1b1d1d');
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < colours.length; i += 3) black.toArray(colours, i);
  hose.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return [
    plain(hose),
    plain(
      nozzleGeometry()
        .applyQuaternion(turn)
        .translate(...NOZZLE)
    ),
    plain(cradleGeometry(SWIVEL, NOZZLE)),
  ];
}

/** Every hose, nozzle and cradle that nobody takes down, in one piece. */
export function createHungNozzles(): THREE.BufferGeometry {
  const parts = PUMPS.flatMap(({ x, z, faces }, i) =>
    (i === 0 ? [brackets()] : [brackets(), ...hungNozzle()]).map((part) =>
      part.rotateY(faces > 0 ? Math.PI : 0).translate(x, 0, z)
    )
  );
  const merged = mergeGeometries(parts)!;
  parts.forEach((part) => part.dispose());
  merged.name = 'pump-hung-nozzles';
  merged.computeBoundingSphere();
  return merged;
}

export const PUMP_KIT_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'pump-hung-nozzles',
  vertexColors: true,
  roughness: 0.55,
  metalness: 0.15,
});

const GRADE_Y = 0.63;
/** How far the panel stands from the middle of the pump: on its cheeks, and on its face. */
const CHEEK = 0.262;
const FACE = 0.318;

/** The frames the grades are painted in, about one pump whose face looks along +x. */
export function addGradeFrames(
  add: (
    size: readonly [number, number, number],
    at: readonly [number, number, number],
    hex: string
  ) => void
): void {
  const cream = STATION_POSTER_PALETTE.cream;
  for (const side of [-1, 1]) add([0.41, 0.32, 0.014], [0, GRADE_Y, side * (CHEEK - 0.009)], cream);
  add([0.026, 0.32, 0.41], [FACE - 0.015, GRADE_Y, 0], cream);
}

/** The grade on the face and both cheeks of every pump. Needs `gradePanelMaterial`. */
export function createGradePanels(): THREE.BufferGeometry {
  if (PUMPS_SPEAK) return createPumpLabels(PUMPS, CHEEK, FACE);
  return mergeQuads(
    PUMPS.flatMap(({ x, z, faces }) => {
      const grade = x > 0 ? 'unleaded' : 'diesel';
      return [
        sheetQuad(grade, [x, GRADE_Y, z + faces * FACE], faces > 0 ? 0 : Math.PI),
        ...[-1, 1].map((side) =>
          sheetQuad(grade, [x + side * CHEEK, GRADE_Y, z], (side * Math.PI) / 2)
        ),
      ];
    }),
    'pump-grades'
  );
}

export const gradePanelMaterial = PUMPS_SPEAK ? pumpLabelMaterial : stationSheetMaterial;

// ---------------------------------------------------------------------------
// Oil, drips and tyre curves

/** Pixels to the metre, and the two pieces of ground: the drive, and the island's top. */
const PX = 51;
interface Ground {
  readonly wide: number;
  readonly deep: number;
  readonly top: number;
  readonly y: number;
}
const DRIVE: Ground = { wide: 20, deep: 14, top: 0, y: EXTERIOR_LAYERS.groundOverlay };
const ISLAND: Ground = { wide: 9.7, deep: 2.7, top: 730, y: 0.203 };
const SHEET = 1024;

function groundQuad({ wide, deep, top, y }: Ground): THREE.BufferGeometry {
  const quad = new THREE.PlaneGeometry(wide, deep).rotateX(-Math.PI / 2).translate(0, y, 0);
  const uv = quad.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (uv.getX(i) * wide * PX) / SHEET, 1 - (top + (1 - uv.getY(i)) * deep * PX) / SHEET);
  return quad;
}

export function createForecourtStains(): THREE.BufferGeometry {
  return mergeQuads(
    [groundQuad(DRIVE), groundQuad(ISLAND), ...(PUMPS_SPEAK ? cheekGrime() : [])],
    'forecourt-stains'
  );
}

/** Use on a pump's cheeks: left and top on the sheet, for the one by the nozzle and the other. */
const GRIME = { nozzle: 520, other: 640, top: 734, wide: 0.52, high: 1.45, px: 196, y: 0.965 };

/** A sheet of dirt on each cheek, the nozzle's own side the worst. */
function cheekGrime(): THREE.BufferGeometry[] {
  const { wide, high, px, top, y } = GRIME;
  return PUMPS.flatMap(({ x, z, faces }) =>
    [-1, 1].map((side) => {
      const left = side === -faces ? GRIME.nozzle : GRIME.other;
      const quad = new THREE.PlaneGeometry(wide, high);
      const uv = quad.getAttribute('uv');
      for (let i = 0; i < uv.count; i++)
        uv.setXY(
          i,
          (left + uv.getX(i) * wide * px) / SHEET,
          1 - (top + (1 - uv.getY(i)) * high * px) / SHEET
        );
      return quad.rotateY((side * Math.PI) / 2).translate(x + side * 0.2525, y, z);
    })
  );
}

function paintStains(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SHEET;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // The colour of old oil everywhere, so that no pale rim comes of the soft edges.
  ctx.fillStyle = 'rgba(17,15,13,0.004)';
  ctx.fillRect(0, 0, SHEET, SHEET);
  const patch = ({ wide, deep, top }: Ground, draw: (m: typeof mark) => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, wide * PX, deep * PX);
    ctx.clip();
    ctx.translate((wide * PX) / 2, top + (deep * PX) / 2);
    ctx.scale(PX, PX);
    draw(mark);
    ctx.restore();
  };
  /** A soft-edged spot, `strong` in its middle. */
  const mark = (x: number, z: number, r: number, strong: number, long = 1, turn = 0) => {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(turn);
    ctx.scale(long, 1);
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    fade.addColorStop(0, `rgba(17,15,13,${strong})`);
    fade.addColorStop(0.62, `rgba(17,15,13,${strong * 0.82})`);
    fade.addColorStop(1, 'rgba(17,15,13,0)');
    ctx.fillStyle = fade;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  /**
   * One old stain, drawn out the way the cars roll: thin blots of every size laid over
   * each other, darker where several meet, so that its outline is ragged and its middle
   * never black. Small drops trail off along the lane.
   */
  const spill = (x: number, z: number, size: number, strong: number, drops: number) => {
    for (let i = 0; i < 16; i++) {
      const along = (placeChance(x, z, i) + placeChance(z, x, i + 5) - 1) * size * 1.9;
      const over = (placeChance(z, x, i) - 0.5) * size * 0.8;
      const r = size * (0.12 + 0.3 * placeChance(x, z, i + 9) ** 2);
      const turn = (placeChance(z, x, i + 13) - 0.5) * 0.5;
      mark(x + along, z + over, r, strong * 0.4, 1.5 + 0.9 * placeChance(x, z, i + 31), turn);
    }
    for (let i = 0; i < drops; i++) {
      const along = (placeChance(z, x, i + 20) - 0.5) * size * 6.4;
      const over = (placeChance(x, z, i + 40) - 0.5) * size * 1.5;
      mark(x + along, z + over, 0.012 + 0.026 * placeChance(x, z, i + 60) ** 2, 0.36, 1.3);
    }
  };
  patch(DRIVE, () => {
    for (const side of [-1, 1]) {
      // Where wheels run past the island, day after day.
      ctx.lineCap = 'round';
      for (const z of [2.55, 4.05])
        for (const [w, alpha] of [
          [0.36, 0.13],
          [0.2, 0.16],
        ]) {
          ctx.lineWidth = w;
          ctx.strokeStyle = `rgba(17,15,13,${alpha})`;
          ctx.beginPath();
          ctx.moveTo(-10, side * (z + 0.35));
          ctx.bezierCurveTo(-6, side * z, 5, side * z, 10, side * (z + 1.1));
          ctx.stroke();
        }
      // Somebody left in a hurry.
      for (const off of [0, 1.42]) {
        ctx.lineWidth = 0.17;
        ctx.strokeStyle = 'rgba(17,15,13,0.34)';
        ctx.beginPath();
        ctx.arc(
          side * -5.2,
          side * (8.1 + off * 0.1),
          4.6 - off,
          side > 0 ? -1.75 : 1.4,
          side > 0 ? -1.05 : 2.1
        );
        ctx.stroke();
      }
      for (const x of [-3, 3]) {
        // Under the engine of whoever stands there, and where the nozzle drips.
        spill(x + 1.35 + 0.3 * placeChance(x, side), side * 3.2, 0.36, 0.42, 14);
        spill(x - 0.5, side * (3.45 + 0.2 * placeChance(side, x)), 0.2, 0.36, 9);
        spill(x + 0.25, side * 1.95, 0.17, 0.44, 10);
      }
    }
    spill(7.6, 0.8, 0.24, 0.36, 7);
    spill(-7.1, -4.9, 0.28, 0.34, 8);
  });
  patch(ISLAND, () => {
    for (const { x, z, faces } of PUMPS) {
      // Under the nozzle, at the front corner the hose hangs from, and dirt round the plinth.
      const side = -faces;
      spill(x + side * 0.42, z + faces * 0.42, 0.1, 0.45, 8);
      for (let i = 0; i < 14; i++) {
        const t = (i / 14) * 6.283;
        mark(x + Math.cos(t) * 0.36, z + Math.sin(t) * 0.32, 0.14, 0.17);
      }
    }
  });
  if (PUMPS_SPEAK) {
    const { wide, high, px, top } = GRIME;
    for (const [left, wet] of [
      [GRIME.nozzle, true],
      [GRIME.other, false],
    ] as const) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, wide * px, high * px);
      ctx.clip();
      ctx.translate(left, top);
      ctx.scale(px, px);
      // Splashed from the ground up, and rubbed round the lock.
      for (let i = 0; i < 26; i++) {
        const low = placeChance(left, i) ** 2;
        mark(
          0.04 + 0.44 * placeChance(i, left),
          high - 0.02 - 0.3 * low,
          0.05 + 0.07 * placeChance(left, i, 3),
          0.16
        );
      }
      for (const lock of wet ? [0.07] : [0.45]) mark(lock, 0.76, 0.07, 0.3, 0.7);
      for (let i = 0; i < 7; i++) {
        // Boots and cans along the sill.
        const x = 0.08 + 0.36 * placeChance(i, 5, left);
        mark(x, high - 0.16 - 0.14 * placeChance(5, i, left), 0.014, 0.5, 3.4, i * 0.7);
      }
      const runs = wet ? [0.4, 0.43, 0.445, 0.47, 0.485] : [0.12, 0.31];
      runs.forEach((x, i) => {
        const from = wet ? 0.6 + 0.08 * placeChance(i, 2) : 0.42;
        const long = wet ? 0.45 + 0.35 * placeChance(2, i) : 0.16;
        const run = ctx.createLinearGradient(0, from, 0, from + long);
        run.addColorStop(0, `rgba(17,15,13,${wet ? 0.5 : 0.28})`);
        run.addColorStop(1, 'rgba(17,15,13,0)');
        ctx.fillStyle = run;
        ctx.fillRect(x, from, wet ? 0.012 : 0.007, long);
      });
      if (wet) mark(0.44, 0.62, 0.075, 0.42);
      ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

let stains: THREE.MeshStandardMaterial | null = null;
/**
 * Oil soaked into tarmac: dark and dull. Any gloss of its own turns it pale under the
 * canopy's lamps, seen low. Shared; never dispose.
 */
export function forecourtStainMaterial(): THREE.MeshStandardMaterial {
  return (stains ??= new THREE.MeshStandardMaterial({
    name: 'forecourt-stains',
    map: paintStains(),
    transparent: true,
    depthWrite: false,
    roughness: 0.95,
    envMapIntensity: 0.25,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
    polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
  }));
}
