import { useEffect, useMemo, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { useMillMemory } from '../../runtime/millMemoryNow';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { valleySeason } from '../../runtime/valleyYear';
import { onVisualTerm } from '../../runtime/visualTerms';
import { SEASONS } from '../../shaders/seasonShade';
import { sampleTreeLook } from '../../simulation/seasonLook';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { applyWorldSurface } from '../../utils/worldSurface';
import { DistanceLod } from '../performance/DistanceLod';
import { TreeStand } from '../scenery/valleyTrees/TreeStand';
import { buildTreeCare, buildWhip, rowanScale, WHIP_DAYS } from './youngTree';
import { GATE_TREE } from './gateTreePlace';

const noPick = () => {};
/** Metres beyond which the bed, the stake and a whip are left out. */
const SEEN = 85;
const AT: [number, number, number] = [GATE_TREE.x, 0, GATE_TREE.z];

let made: { care: THREE.Material; leaf: THREE.Material } | null = null;
const materials = () =>
  (made ??= {
    care: applyWorldSurface(
      new THREE.MeshStandardMaterial({ name: 'gate-tree-bed', vertexColors: true, roughness: 0.9 }),
      'masonry'
    ),
    leaf: new THREE.MeshStandardMaterial({
      name: 'gate-tree-whip',
      vertexColors: true,
      roughness: 0.72,
      side: THREE.DoubleSide,
    }),
  });

const look = { turn: 0, density: 1, fresh: 0, bloom: 0 };
/** When a rowan turns, as for the valley's own (`KIND_YEARS.rowan`). */
const LATE = 0.12;
/** The whip's leaves by the season, in twentieths: "density turn". */
function leavesNow(): string {
  if (!SEASONS) return '20 0';
  sampleTreeLook(valleySeason().position, LATE, 0, look);
  return `${Math.round(look.density * 20)} ${Math.round(look.turn * 20)}`;
}
function followYear(changed: () => void) {
  const stops = [
    onVisualTerm('valleyYear', changed),
    useChronicleStore.subscribe(changed),
    useOperationsCampaignStore.subscribe(changed),
  ];
  return () => stops.forEach((stop) => stop());
}

/** The rowan planted by the gate after the first programme (art entry B25). */
export function GateTree() {
  const { treeDays } = useMillMemory();
  const grown = useArtSwitch('E2');
  // A quarter of a day at a time: finer than the eye, and no work between.
  const days = treeDays === null ? null : Math.floor(treeDays * 4) / 4;
  const whip = days !== null && (days < WHIP_DAYS || !grown);
  const care = useMemo(() => (days === null ? null : buildTreeCare(days)), [days]);
  const leaves = useSyncExternalStore(followYear, leavesNow, leavesNow);
  const young = useMemo(() => {
    if (!whip) return null;
    const [density, turn] = leaves.split(' ').map((n) => Number(n) / 20);
    return buildWhip(days, { density, turn });
  }, [days, whip, leaves]);
  const trees = useMemo(() => {
    if (days === null || whip) return null;
    const { up, out } = rowanScale(days);
    return [{ kind: 'rowan' as const, position: AT, scale: [out, up, out] as const, yaw: 1.1 }];
  }, [days, whip]);
  useEffect(() => () => care?.dispose(), [care]);
  useEffect(() => () => young?.dispose(), [young]);
  if (!care) return null;
  const { care: bed, leaf } = materials();
  return (
    <group name="gate-tree">
      <DistanceLod distances={[0, SEEN]} hysteresis={0.06} position={AT}>
        <group>
          <mesh
            name="gate-tree-bed"
            geometry={care}
            material={bed}
            castShadow
            receiveShadow
            raycast={noPick}
            dispose={null}
          />
          {young && (
            <mesh
              name="gate-tree-whip"
              geometry={young}
              material={leaf}
              castShadow
              receiveShadow
              raycast={noPick}
              dispose={null}
            />
          )}
        </group>
        <group />
      </DistanceLod>
      {trees && <TreeStand trees={trees} />}
    </group>
  );
}
