import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FORKLIFT_SEAT_VIEW } from '../../constants/forkliftSeatView';
import { artOn } from '../../runtime/artSwitches';

/**
 * The dash's two dials and their lamps (art entry D2), drawn only for the
 * player who sits behind them. On the panel's own plane: x to the driver's
 * right, y up it, z out toward them. Ticks and needles, no words.
 */
const { radius: R, x: DIAL_X } = FORKLIFT_SEAT_VIEW.dash.dials;
/** Needle's sweep, from the zero at lower left round to the right. */
export const DIAL_SWEEP = { from: 2.25, to: -2.25 } as const;

const BACKLIT = artOn('endCars');
/** What the marks shine with by day, and what the dash lamp adds after dark. */
const MARKS = { day: 0.62, lamp: 1.5 } as const;

const tinted = (geometry: THREE.BufferGeometry, hex: string): THREE.BufferGeometry => {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  plain.deleteAttribute('uv');
  const colour = new THREE.Color(hex);
  const count = plain.getAttribute('position').count;
  const values = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colour.toArray(values, i * 3);
  plain.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return plain;
};
const join = (parts: THREE.BufferGeometry[], name: string) => {
  const joined = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!joined) throw new Error(`Could not build ${name}`);
  joined.name = name;
  return joined;
};

/** Faces, rims and the bosses the needles turn on. */
function buildFurniture(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-DIAL_X, DIAL_X]) {
    parts.push(tinted(new THREE.CircleGeometry(R, 36).translate(x, 0, 0.0015), '#0c0e10'));
    parts.push(tinted(new THREE.TorusGeometry(R, 0.0038, 8, 36).translate(x, 0, 0.002), '#9aa3a8'));
    parts.push(
      tinted(
        new THREE.CylinderGeometry(0.0062, 0.0062, 0.006, 14)
          .rotateX(Math.PI / 2)
          .translate(x, 0, 0.0055),
        '#1c2023'
      )
    );
  }
  return join(parts, 'forklift-dials');
}

/** Ticks round both dials: amber from a third in on the speed, red at the fuel's low end. */
function buildMarks(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // endCars: the lamp behind the faces, out by day and seen as a dim green by night.
  if (BACKLIT)
    for (const x of [-DIAL_X, DIAL_X])
      parts.push(tinted(new THREE.CircleGeometry(R * 0.95, 36).translate(x, 0, 0.0018), '#0b2421'));
  const span = DIAL_SWEEP.to - DIAL_SWEEP.from;
  const ticks = (x: number, count: number, every: number, hex: (t: number) => string) => {
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const long = i % every === 0;
      const length = long ? 0.0095 : 0.0055;
      parts.push(
        tinted(
          new THREE.PlaneGeometry(long ? 0.0023 : 0.0013, length)
            .translate(0, R * 0.86 - length / 2, 0)
            .rotateZ(DIAL_SWEEP.from + span * t)
            .translate(x, 0, 0.0024),
          hex(t)
        )
      );
    }
  };
  ticks(-DIAL_X, 20, 4, (t) => (t > 0.79 ? '#ff6a3a' : '#dfe6dc'));
  ticks(DIAL_X, 8, 4, (t) => (t < 0.2 ? '#ff4a30' : '#dfe6dc'));
  // A pump on the fuel dial: a shape, small and dim.
  const pump = (dx: number, dy: number, w: number, h: number) =>
    parts.push(
      tinted(new THREE.PlaneGeometry(w, h).translate(DIAL_X + dx, -0.021 + dy, 0.0024), '#8f9a94')
    );
  pump(0, 0, 0.0075, 0.0125);
  pump(0.0062, 0.0015, 0.0012, 0.009);
  pump(0.005, -0.0042, 0.003, 0.0012);
  return join(parts, 'forklift-dial-marks');
}

let dials: {
  furniture: THREE.BufferGeometry;
  marks: THREE.BufferGeometry;
  needle: THREE.BufferGeometry;
  arrow: THREE.BufferGeometry;
  furnitureMaterial: THREE.Material;
  marksMaterial: THREE.Material;
  needleMaterial: THREE.Material;
  arrowMaterial: THREE.Material;
  leverMaterial: THREE.Material;
} | null = null;
export const getForkliftDials = () => {
  if (dials) return dials;
  const needle = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.0017, -0.009, 0),
    new THREE.Vector3(0.0017, -0.009, 0),
    new THREE.Vector3(0.0005, R * 0.8, 0),
    new THREE.Vector3(-0.0017, -0.009, 0),
    new THREE.Vector3(0.0005, R * 0.8, 0),
    new THREE.Vector3(-0.0005, R * 0.8, 0),
  ]);
  const arrow = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.0075, -0.005, 0),
    new THREE.Vector3(0.0075, -0.005, 0),
    new THREE.Vector3(0, 0.0085, 0),
  ]);
  const marksMaterial = new THREE.MeshBasicMaterial({
    name: 'forklift-dial-marks',
    vertexColors: true,
    color: new THREE.Color().setScalar(MARKS.day),
  });
  dials = {
    furniture: buildFurniture(),
    marks: buildMarks(),
    needle,
    arrow,
    furnitureMaterial: new THREE.MeshStandardMaterial({
      name: 'forklift-dials',
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.1,
    }),
    marksMaterial,
    needleMaterial: new THREE.MeshBasicMaterial({ name: 'forklift-needle', color: '#ff7a2a' }),
    arrowMaterial: new THREE.MeshBasicMaterial({ name: 'forklift-way', color: '#58d27a' }),
    leverMaterial: new THREE.MeshStandardMaterial({
      name: 'forklift-lever',
      color: '#23272a',
      roughness: 0.38,
      metalness: 0.1,
    }),
  };
  return dials;
};

/** Turns the dash lamp up with the street's own, `level` 0 to 1. */
export function lightForkliftDials(level: number): void {
  if (BACKLIT)
    (dials?.marksMaterial as THREE.MeshBasicMaterial | undefined)?.color.setScalar(
      MARKS.day + MARKS.lamp * Math.min(1, level)
    );
}
