import React from 'react';
import { useLineSackProduct } from '../../hooks/useSackProduct';
import {
  getMillPalletSacks,
  getMillSackGeometry,
  getMillSackMaterial,
  MILL_SACK,
  type MillSackProduct,
} from '../../utils/millSack';
import { FlourLoad, LOAD_SCALE } from '../props/LoadingProps';
import {
  EOL_INFEED,
  EOL_OUTFEED_LOADS,
  EOL_PALLETISER,
  EOL_WRAPPER,
  type CellRect,
} from './endOfLineLayout';

const middle = ({ minX, maxX, minZ, maxZ }: CellRect) =>
  [(minX + maxX) / 2, (minZ + maxZ) / 2] as const;

/** The gripper's plates end here (`endOfLineCraft.ts`). */
const GRIPPER_UNDERSIDE = 1.78;

/** Metres a full sack sinks between rollers, so it lies on them and does not hover. */
const SETTLED = 0.028;

/** The waiting loads that are not of the flour now running. */
const WAITING: readonly MillSackProduct[] = ['community', 'strong'];

/**
 * Every sack in the cell at the end of the packing line, in the mill's own
 * print (B2): two queued on the rollers and the table, one in the gripper,
 * three courses on the pallet under it, and the finished loads.
 */
export const EndOfLineSacks: React.FC<{ timber: React.ReactNode }> = ({ timber }) => {
  const product = useLineSackProduct();
  const [tableX, tableZ] = middle(EOL_INFEED);
  const [cellX, cellZ] = middle(EOL_PALLETISER);
  const lying = EOL_INFEED.top + MILL_SACK.height / 2 - SETTLED;
  const sack = {
    geometry: getMillSackGeometry(product, true, true),
    material: getMillSackMaterial(),
  };
  return (
    <group name="eol-sacks" dispose={null}>
      <mesh
        {...sack}
        position={[tableX - 0.32, lying, tableZ - 0.05]}
        rotation={[0, Math.PI / 2 - 0.04, 0]}
        receiveShadow
      />
      <mesh
        {...sack}
        position={[tableX + 0.76, lying, tableZ + 0.07]}
        rotation={[0, -Math.PI / 2 + 0.05, 0]}
        receiveShadow
      />
      <mesh
        geometry={getMillSackGeometry(product, false, true)}
        material={sack.material}
        position={[cellX + 0.15, GRIPPER_UNDERSIDE - MILL_SACK.height / 2, cellZ]}
        rotation={[0, Math.PI / 2, 0]}
      />
      <group position={[cellX - 0.1, 0.06 * LOAD_SCALE, cellZ]} scale={LOAD_SCALE}>
        {timber}
        <mesh
          geometry={getMillPalletSacks(product, EOL_PALLETISER.courses * 2)}
          material={sack.material}
          receiveShadow
        />
      </group>
      <FlourLoad
        position={[EOL_WRAPPER.table.x, EOL_WRAPPER.table.height, EOL_WRAPPER.table.z]}
        rotation={0.35}
        product={product}
      />
      {EOL_OUTFEED_LOADS.map((load, index) => (
        <FlourLoad
          key={load.z}
          position={[load.x, 0, load.z]}
          rotation={Math.PI / 2}
          product={index ? WAITING[product === WAITING[0] ? 1 : 0] : product}
        />
      ))}
    </group>
  );
};
