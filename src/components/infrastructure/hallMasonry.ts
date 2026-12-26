import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import { millFrontageMaps } from '../../textures/brick';
import { hallBrickMap, hallPaintedBrickMap } from '../../textures/hallBrick';
import { MILL_BRICK_SHEET, millBrickMaps } from '../../textures/millBrick';
import { applyWorldSurface } from '../../utils/worldSurface';

export { hallBrickMap };

/**
 * ONE MASONRY FOR THE WHOLE HALL.
 *
 * The frontage's gables and piers, the solid walls along the back and the west
 * side, the base under the front glazing, the dock walls and the door canopies
 * are all laid in the brick described here, so a joint runs on from one part to
 * the next. All sizes are metres.
 *
 * Heights of brickwork are whole courses above the hall floor (`courses`).
 * Bricks are placed by world position along the wall and height above the floor
 * (`layBrick`), so two parts that meet need no lining up by hand.
 */

/** The brick as the picture draws it: eight bricks and sixteen courses to a tile. */
export const HALL_BRICK = { tile: 2.56, length: 0.32, course: 0.16 } as const;

/**
 * How much wall one brick picture covers, across and up, in metres. The old one
 * drew every brick at twice its size.
 * ART finBrick: `HALL_BRICK.tile` goes when finBrick is on for good.
 */
export const hallBrickTile = (): readonly [number, number] =>
  artOn('finBrick')
    ? [MILL_BRICK_SHEET.width, MILL_BRICK_SHEET.height]
    : [HALL_BRICK.tile, HALL_BRICK.tile];

/** The height of `n` courses. */
export const courses = (n: number): number => n * HALL_BRICK.course;

/** Tints over the brick picture. They only darken or warm it. */
export const HALL_BRICK_TINT = {
  /** Gable faces, in full light. */
  gable: '#f6e5d1',
  /** Piers between the bays. */
  pier: '#f4e5dc',
  /** The two piers at each corner. */
  corner: '#fff4ec',
  /** Plain walling between the piers, a shade back so the piers lead. */
  wall: '#e6d5cb',
  /** Arches and bands of a harder, redder brick. */
  arch: '#ffd9c6',
} as const;

/** Stone, iron and paint that go with it. */
export const HALL_TRIM = {
  stone: '#decba9',
  ashlar: '#a69a86',
  coal: '#182e35',
  steel: '#31505a',
  copper: '#39776f',
  brass: '#d29648',
  slate: '#354957',
} as const;

/** Paint on the hall side: a green gloss dado, a dark line, and limewash above. */
export const HALL_INSIDE_PAINT = {
  dado: '#5f7f6c',
  line: '#2b3a34',
  limewash: '#e2dccb',
  /** Limewash that has been splashed, leaned on and washed: reveals and ledges. */
  reveal: '#d8d1bf',
} as const;

const { bounds } = SITE_LAYOUT.factory;

/**
 * The walls stand on the line of the shell's concrete plinth (x ±40, z ±50) and
 * keep its thickness, so what stops a walker does not move.
 */
export const HALL_WALL = {
  thickness: 0.55,
  /** Half the thickness: the faces are this far either side of the wall line. */
  half: 0.275,
  /** Top of the solid walls' brickwork (25 courses). The stone course sits on it. */
  top: courses(25),
  /** Top of the stone course, where the upper glazing starts. */
  copingTop: courses(25) + 0.24,
  /** Top of the waist-high base's brickwork (6 courses). */
  base: courses(6),
  /** Top of the base's stone sill. */
  baseSill: courses(6) + 0.1,
  /** The stone foot of every wall: height, and how far it stands proud outside. */
  foot: { height: 0.48, proud: 0.05 },
  /**
   * The green dado and the dark line on it end at the sills, so one line runs
   * round the whole hall at waist height, over the base and the solid walls.
   */
  dadoTop: courses(6),
  dadoLine: 0.06,
} as const;

/** A wall seen from outside: `u` runs to the right along it, `v` points out of the hall. */
export interface HallSide {
  readonly id: 'front' | 'back' | 'west' | 'east';
  /** Turn about +Y that takes (u, y, v) to the world. */
  readonly yaw: number;
  /** Distance of the wall line from the hall's centre, and half the wall's length. */
  readonly reach: number;
  readonly half: number;
  /** Solid to `HALL_WALL.top`, or a waist-high base under the glazing. */
  readonly solid: boolean;
}

/**
 * The solid walls are the back (receiving) and the WEST side. The trains pass
 * to the east and are seen low, so that side keeps its glass; the sun sets in
 * the west and is seen high, over a 4 m wall, and the west is also the side the
 * towpath and the village look at.
 */
export const HALL_SIDES: readonly HallSide[] = [
  { id: 'front', yaw: 0, reach: bounds.maxZ, half: bounds.maxX, solid: false },
  { id: 'back', yaw: Math.PI, reach: bounds.maxZ, half: bounds.maxX, solid: true },
  { id: 'west', yaw: -Math.PI / 2, reach: bounds.maxX, half: bounds.maxZ, solid: true },
  { id: 'east', yaw: Math.PI / 2, reach: bounds.maxX, half: bounds.maxZ, solid: false },
];

/**
 * Where the walls stop at the docks, in world x: a dock wall that starts here
 * meets them. The solid back wall ends at ±9 and the front's base at ±15; the
 * portal frames' jambs stand just inside the hall at both.
 */
export const HALL_DOCK_ENDS = {
  back: SITE_LAYOUT.portals.receiving.halfWidth,
  front: SITE_LAYOUT.portals.shipping.halfWidth,
} as const;

/**
 * Lay brick on a part that is still in the wall's own frame (x or z along the
 * wall, y up from the hall floor, facing along +z or ±x). Also gives the part an
 * empty second UV set: the frontage's brick mesh carries its night wash there.
 */
export function layBrick(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal'),
    uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  const [across, up] = hallBrickTile();
  for (let i = 0; i < p.count; i++) {
    const side = Math.abs(n.getX(i)) > 0.7,
      flat = Math.abs(n.getY(i)) > 0.7;
    uv.setXY(i, (side ? p.getZ(i) : p.getX(i)) / across, (flat ? p.getZ(i) : p.getY(i)) / up);
  }
  g.setAttribute('uv', uv);
  g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  return g;
}

/**
 * Life-size brick: old soot and splash by the ground come from the shared masonry
 * finish, whose slow drift of tone also hides where the picture starts again.
 */
export const lifeSizeBrick = (name: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name,
      ...millBrickMaps(),
      vertexColors: true,
      roughness: 0.9,
      ...extra,
    }),
    'masonry',
    { lichen: 0.06, grime: 0.26, grimeHeight: 0.9 }
  );

let lifeSize: THREE.MeshStandardMaterial | undefined;
let brick: THREE.MeshStandardMaterial | undefined;
/**
 * The brick, for a mesh of its own outside the frontage: vertex colours carry
 * the tint (`HALL_BRICK_TINT`). Shared; don't dispose of it.
 */
export function hallBrickMaterial(): THREE.MeshStandardMaterial {
  if (artOn('finBrick')) return (lifeSize ??= lifeSizeBrick('hall-brick'));
  // ART finBrick: goes when finBrick is on for good.
  brick ??= new THREE.MeshStandardMaterial({
    name: 'hall-brick',
    ...millFrontageMaps(),
    ...(artOn('B15') && { map: hallBrickMap() }), // as the frontage's
    normalScale: new THREE.Vector2(0.79, 0.79),
    vertexColors: true,
    roughness: 0.856,
  });
  return brick;
}

/** The middle of one painted brick: a smooth part's one UV, so no joint crosses it. */
export const HALL_SMOOTH_UV = [0.0625, 0.03125] as const;

let inside: THREE.MeshStandardMaterial | undefined;
/**
 * Painted brick on the hall side: the same joints under limewash and gloss, the
 * paint in the vertex colours. A part with no brick under its paint (a board)
 * sets every UV to `HALL_SMOOTH_UV`. Shared; don't dispose of it.
 */
export function hallInsideMaterial(): THREE.MeshStandardMaterial {
  inside ??= applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'hall-inside-paint',
      map: hallPaintedBrickMap(),
      normalMap: millFrontageMaps().normalMap,
      // Coats of limewash fill the joints.
      normalScale: new THREE.Vector2(0.42, 0.42),
      vertexColors: true,
      roughness: 0.82,
    }),
    'masonry',
    {
      indoorBounce: 0.85,
      grime: 0.2,
      grimeHeight: 0.7,
      lichen: 0,
      damp: 0.15,
      streak: 0.12,
      dust: 0.1,
    }
  );
  return inside;
}
