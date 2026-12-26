/**
 * LAMPS ALONG THE MILL'S WEST WALL (E11). Sixty metres of brick faced the canal and the village
 * with no light on it after dark. Swan-necked enamel lamps hang under the stones that carry the
 * upper frame, a pair either side of every pier, and wash the brick between the windows. No lights
 * of their own: the lamp field (`ValleyLamps.tsx`) finds them as it does every other lamp.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface } from '../../utils/worldSurface';
import { HALL_SIDES, HALL_WALL } from '../infrastructure/hallMasonry';
import { EXTERIOR_LAMP_LENS_MATERIAL, NO_LAMP_GLOW } from './ExteriorLighting';

const WEST = HALL_SIDES.find((side) => side.id === 'west')!;
/** The outer face of the brick. */
const FACE = -(WEST.reach + HALL_WALL.half);
/** How far the lamp hangs out from it, and how high its glass is. */
const OUT = 0.62;
const GLASS_Y = 3.02;
/** Either side of the middle of each 20 m bay, under the posts of the frame above. */
export const WEST_WALL_LAMPS: readonly (readonly [x: number, y: number, z: number])[] = [
  -40, -20, 0, 20, 40,
].flatMap((bay) => [-7, 7].map((aside) => [FACE - OUT, GLASS_Y, bay + aside] as const));

const IRON = '#26332f';
const ENAMEL = '#23483f';
const WHITE = '#e9e3d2';

/** All ten lamps' ironwork, and all ten glasses. Built facing -x, about the glass. */
export function buildWestWallLamps() {
  const iron = new PlotGeometry();
  const glass = new PlotGeometry();
  for (const [x, y, z] of WEST_WALL_LAMPS) {
    const at = (g: THREE.BufferGeometry, dx: number, dy: number) => g.translate(x + dx, y + dy, z);
    // Wall plate, and a neck that leaves it upward and comes over to the shade.
    iron.add(
      at(new THREE.CylinderGeometry(0.1, 0.115, 0.045, 10).rotateZ(Math.PI / 2), OUT - 0.022, 0.3),
      IRON
    );
    const neck = new THREE.CubicBezierCurve3(
      new THREE.Vector3(OUT - 0.03, 0.3, 0),
      new THREE.Vector3(OUT - 0.24, 0.34, 0),
      new THREE.Vector3(OUT - 0.2, 0.74, 0),
      new THREE.Vector3(0.18, 0.72, 0)
    );
    const over = new THREE.CubicBezierCurve3(
      new THREE.Vector3(0.18, 0.72, 0),
      new THREE.Vector3(0.05, 0.71, 0),
      new THREE.Vector3(0, 0.6, 0),
      new THREE.Vector3(0, 0.27, 0)
    );
    iron.add(at(new THREE.TubeGeometry(neck, 7, 0.019, 5), 0, 0), IRON);
    iron.add(at(new THREE.TubeGeometry(over, 6, 0.019, 5), 0, 0), IRON);
    iron.add(at(new THREE.CylinderGeometry(0.045, 0.062, 0.1, 9), 0, 0.25), IRON);
    // The dish: enamel outside, white inside, with a rolled lip.
    const dish = [
      [0.05, 0.21],
      [0.1, 0.19],
      [0.2, 0.115],
      [0.275, 0.03],
    ].map(([r, h]) => new THREE.Vector2(r, h));
    iron.add(at(new THREE.LatheGeometry([...dish].reverse(), 18), 0, 0), ENAMEL);
    iron.add(
      at(
        new THREE.LatheGeometry(
          dish.map((p) => new THREE.Vector2(p.x - 0.006, p.y - 0.008)),
          18
        ),
        0,
        0
      ),
      WHITE
    );
    iron.add(at(new THREE.TorusGeometry(0.274, 0.011, 4, 18).rotateX(Math.PI / 2), 0, 0.028), IRON);
    glass.add(at(new THREE.SphereGeometry(0.085, 10, 7).scale(1, 1.25, 1), 0, 0.045), WHITE);
  }
  return { iron: iron.finish({ keepIndices: true }), glass: glass.finish({ keepIndices: true }) };
}

const PAINTED = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'west-wall-lamp-iron',
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.1,
  }),
  'painted'
);

/**
 * What the field is told of each burner, ahead of its glass: a wall lamp's strength. A street
 * lamp's, this close to brick, burnt it pink. The halo is the glass's own.
 */
export const WEST_WALL_BURNER = { lampBurner: 0.17 } as const;

export function WestWallLamps() {
  const { iron, glass } = useMemo(buildWestWallLamps, []);
  const burner = useMemo(() => ({ ...WEST_WALL_BURNER, [NO_LAMP_GLOW]: true }), []);
  useEffect(
    () => () => {
      iron.dispose();
      glass.dispose();
    },
    [iron, glass]
  );
  return (
    <group name="west-wall-lamps">
      {WEST_WALL_LAMPS.map((at) => (
        <object3D key={at[2]} position={[...at]} userData={burner} />
      ))}
      <mesh geometry={iron} material={PAINTED} castShadow receiveShadow />
      <mesh geometry={glass} material={EXTERIOR_LAMP_LENS_MATERIAL} />
    </group>
  );
}
