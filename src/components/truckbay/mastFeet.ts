import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { MILL_LIVERY } from '../../constants/millLivery';
import { WEST_MASTS } from './frontMasts';
import { SHIPPING_TASK_LIGHT } from './stagingTaskLighting';

/**
 * WHAT THE YARD MASTS STAND ON (endYard): a drum of concrete cast proud of the yard, a bolted
 * plate and four fins. The masts are 14 m tall and ran straight into the ground. All eight
 * feet are parts of the yard's steel furniture (`DockYardDressing.tsx`), so no draw more.
 */
const DRUM = { top: 0.4, foot: 0.44, height: 0.3 } as const;
const CONCRETE = '#a39d90';

/** Where the masts stand, world x and z, as `TruckBay.tsx` sets them out in its two yards. */
export const YARD_MASTS: readonly (readonly [x: number, z: number])[] = [
  ...WEST_MASTS.map(([x, z]) => [x, z + 50] as const),
  [SHIPPING_TASK_LIGHT.mast[0], SHIPPING_TASK_LIGHT.mast[2] + 50],
  [30, 105],
  ...(artOn('D18')
    ? ([
        [-30, -81.2],
        [31.1, -85],
      ] as const)
    : ([
        [-30, -85],
        [30, -85],
      ] as const)),
  [-30, -105],
  [30, -105],
];

const drum = () =>
  new THREE.LatheGeometry(
    [
      [DRUM.foot, -0.05],
      [DRUM.top, DRUM.height - 0.035],
      [DRUM.top - 0.035, DRUM.height],
      [0, DRUM.height],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    14
  );

const fin = () => {
  const shape = new THREE.Shape();
  shape.moveTo(0.1, 0);
  shape.lineTo(0.25, 0);
  shape.lineTo(0.25, 0.03);
  shape.lineTo(0.13, 0.3);
  shape.lineTo(0.1, 0.3);
  return new THREE.ExtrudeGeometry(shape, { depth: 0.016, bevelEnabled: false }).translate(
    0,
    DRUM.height + 0.024,
    -0.008
  );
};

const plate = () => [
  new THREE.BoxGeometry(0.54, 0.028, 0.54).translate(0, DRUM.height + 0.012, 0),
  ...[0, 1, 2, 3].flatMap((i) => {
    const a = (i * Math.PI) / 2;
    const [x, z] = [Math.cos(a + Math.PI / 4) * 0.29, Math.sin(a + Math.PI / 4) * 0.29];
    return [
      fin().rotateY(a),
      new THREE.CylinderGeometry(0.026, 0.026, 0.07, 5).translate(x, DRUM.height + 0.055, z),
    ];
  }),
];

/** Every foot in world metres, each part coloured by `tint`. */
export function mastFeet(
  tint: (g: THREE.BufferGeometry, hex: string) => THREE.BufferGeometry
): THREE.BufferGeometry[] {
  const steel = artOn('D14') ? MILL_LIVERY.greenDeep : '#64748b';
  return YARD_MASTS.flatMap(([x, z]) =>
    [tint(drum(), CONCRETE), ...plate().map((g) => tint(g, steel))].map((g) => g.translate(x, 0, z))
  );
}
