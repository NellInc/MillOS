/**
 * The turf of the canal's banks (finWater): the sheets of `constants/canalBanks.ts`
 * as one mesh in the terrain's own grass picture (the lockside's material), painted the
 * lawn's green of the place, so that the toe is the lawn it lies in.
 */
import * as THREE from 'three';
import { canalBanks } from '../../constants/canalBanks';
import { GRASS_PALETTE, groundCharacterAt } from '../terrain/groundCharacter';
import { lawnDrawnAt } from '../terrain/meadowColour';

/** Metres to one tile of the grass picture. */
const TILE = 5.2;
/** Mean linear colour of that picture; a vertex colour is a ratio to it. */
const PICTURE = [0.09, 0.139, 0.0387] as const;

const EARTH = new THREE.Color(GRASS_PALETTE.earth);

/** Slow swells of long and short grass, 0 to 1. */
const patch = (x: number, z: number) =>
  0.5 +
  0.22 * Math.sin(x * 0.9 + z * 0.53) +
  0.17 * Math.sin(z * 1.31 - x * 0.77 + 1.4) +
  0.11 * Math.sin(x * 2.9 + z * 2.3 + 0.6);

/**
 * The banks' green at a place. The towpath's worn earth runs on under them; the grass
 * they carry is hardly trodden.
 */
export function canalBankGreen(x: number, z: number, green: THREE.Color): THREE.Color {
  lawnDrawnAt(x, z, green);
  const { wear } = groundCharacterAt(x, z);
  return wear < 0.97 ? green.lerp(EARTH, -wear / (1 - wear)).lerp(EARTH, wear * 0.25) : green;
}

/** `repeat` is the picture's own tiling, which the terrain does not use. */
export function createCanalBankTurf(repeat = 1): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const green = new THREE.Color();
  /** `steep` 0 on the flat to 1 at the wall: drier, longer, a little darker than the lawn. */
  const paint = (x: number, z: number, steep: number) => {
    canalBankGreen(x, z, green);
    const grown = patch(x, z);
    const tone = 1 + steep * (0.1 * grown - 0.12);
    const dry = steep * 0.14 * (1 - grown);
    colours.push(
      (green.r / PICTURE[0]) * tone * (1 + dry),
      (green.g / PICTURE[1]) * tone,
      (green.b / PICTURE[2]) * tone * (1 - dry)
    );
    uvs.push(x / TILE / repeat, z / TILE / repeat);
  };
  const triangle = (a: number, b: number, c: number) => {
    // Seen from above, x right and z down, this way round looks up.
    const at = (i: number) => [positions[i * 3], positions[i * 3 + 2]] as const;
    const [[ax, az], [bx, bz], [cx, cz]] = [at(a), at(b), at(c)];
    const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (Math.abs(up) < 1e-7) return;
    if (up > 0) indices.push(a, b, c);
    else indices.push(a, c, b);
  };

  for (const { line, sheet } of canalBanks()) {
    const { rows, columns, points } = sheet;
    const base = positions.length / 3;
    const corner = (r: number, i: number, k: number) => points[(r * columns + i) * 3 + k];
    const along = new THREE.Vector3();
    const out = new THREE.Vector3();
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < columns; i++) {
        const [r0, r1] = [Math.max(0, r - 1), Math.min(rows - 1, r + 1)];
        const [i0, i1] = [Math.max(0, i - 1), Math.min(columns - 1, i + 1)];
        out.set(
          corner(r1, i, 0) - corner(r0, i, 0),
          corner(r1, i, 1) - corner(r0, i, 1),
          corner(r1, i, 2) - corner(r0, i, 2)
        );
        along.set(
          corner(r, i1, 0) - corner(r, i0, 0),
          corner(r, i1, 1) - corner(r, i0, 1),
          corner(r, i1, 2) - corner(r, i0, 2)
        );
        // Round a corner the crest is one point: the way along it is square to the way out.
        if (along.lengthSq() < 1e-6) along.set(-line[i].nz, 0, line[i].nx);
        const n = along.cross(out).normalize();
        if (n.y < 0) n.negate();
        // The toe lies in the lawn, and is lit as the lawn is.
        const t = r / (rows - 1);
        n.lerp(UP, t * t * t).normalize();
        const [x, y, z] = [corner(r, i, 0), corner(r, i, 1), corner(r, i, 2)];
        positions.push(x, y, z);
        normals.push(n.x, n.y, n.z);
        const height = Math.max(0, Math.min(1, (line[i].top - line[i].toe) / 0.9));
        paint(x, z, (1 - t) * height);
      }
    for (let r = 0; r < rows - 1; r++)
      for (let i = 0; i < columns - 1; i++) {
        const a = base + r * columns + i;
        triangle(a, a + 1, a + columns);
        triangle(a + 1, a + columns + 1, a + columns);
      }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'canal-bank-turf';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
const UP = new THREE.Vector3(0, 1, 0);
