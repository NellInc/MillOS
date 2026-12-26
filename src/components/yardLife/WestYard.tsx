import { useEffect, useMemo } from 'react';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { DistanceLod } from '../performance/DistanceLod';
import { YARD_GOODS } from './valleyMaterials';
import { westYardGoods, type WestPart } from './westYardGoods';

/**
 * Where each half's distance is measured from, and where its plain shape takes over. The place is
 * out by the road, not the half's own middle: so everybody in the yard sees the full one, and the
 * hall's cameras, who look out at it through the glass from 15 m, do not pay for it.
 */
const HALVES: readonly {
  readonly part: WestPart;
  readonly x: number;
  readonly z: number;
  readonly far: number;
}[] = [
  { part: 'south', x: -75, z: 42, far: 37 },
  { part: 'north', x: -72, z: 1.6, far: 31 },
];

function Half({ part, x, z, far: from }: (typeof HALVES)[number]) {
  const { near, far } = useMemo(() => westYardGoods(part), [part]);
  useEffect(
    () => () => {
      near.dispose();
      far.dispose();
    },
    [near, far]
  );
  return (
    // Kept out of the static batches, which would merge both shapes and draw them together for good.
    <group
      name={`west-yard-${part}`}
      position={[x, EXTERIOR_LAYERS.ground, z]}
      userData={{ noStaticBatch: true }}
    >
      <DistanceLod distances={[0, from]} hysteresis={0.08}>
        <mesh
          position={[-x, 0, -z]}
          geometry={near}
          material={YARD_GOODS}
          castShadow
          receiveShadow
        />
        <mesh
          position={[-x, 0, -z]}
          geometry={far}
          material={YARD_GOODS}
          castShadow
          receiveShadow
        />
      </DistanceLod>
    </group>
  );
}

/** The containers, stacks and sheeted trailer west of the hall: a draw a half, plain ones far off. */
export function WestYard() {
  return HALVES.map((half) => <Half key={half.part} {...half} />);
}
