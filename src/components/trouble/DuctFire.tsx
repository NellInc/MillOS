import { useCallback, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { plantTimeScale } from '../../simulation/pace';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { applyWorldSurface } from '../../utils/worldSurface';
import {
  createFireRun,
  createFireSources,
  createScorch,
  feedFire,
  FIRE_PUFFS,
  fireShows,
  fireStage,
  settleFire,
  stepFire,
  type FireStage,
} from './smoulder';
import { Plumes } from './Plumes';

const stageNow = () =>
  fireStage(
    useChronicleStore.getState().chronicle.fire,
    useGameSimulationStore.getState().crisisState
  );

/** Made at the first fire, and kept. */
let kit: ReturnType<typeof makeKit> | null = null;
const makeKit = () => ({
  scorch: createScorch(),
  // The finish the gallery's castings wear, and the duct with them.
  paint: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'scorched-duct',
      vertexColors: true,
      roughness: 0.515,
      metalness: 0.112,
    }),
    'painted'
  ),
});

function Burning({
  found,
  sparse,
  onGone,
}: {
  readonly found: FireStage;
  readonly sparse: boolean;
  readonly onGone: () => void;
}) {
  const run = useRef(createFireRun(found));
  const mesh = useRef<THREE.Mesh>(null);
  const sources = useMemo(createFireSources, []);
  const list = useMemo(() => [sources.haze, sources.seat, sources.damp], [sources]);
  const { scorch, paint } = (kit ??= makeKit());
  useFrame((_, delta) => {
    const now = run.current;
    const stage = stageNow();
    const held = plantTimeScale(useGameSimulationStore.getState().gameSpeed) <= 0;
    // While the plant is held nothing can grow, so a change is shown whole.
    if (held && stage !== now.stage) settleFire(now, stage);
    else stepFire(now, stage, held ? 0 : delta);
    feedFire(sources, now);
    scorch.set(now.scorch);
    if (mesh.current) mesh.current.visible = now.scorch > 0;
    if (!fireShows(now) && !useChronicleStore.getState().chronicle.fire.active) onGone();
  }, -2);
  return (
    <group name="duct-fire" dispose={null}>
      <mesh
        ref={mesh}
        name="duct-fire-scorch"
        geometry={scorch.geometry}
        material={paint}
        receiveShadow
        raycast={() => null}
      />
      <Plumes name="duct-fire-smoke" sources={list} capacity={FIRE_PUFFS} sparse={sparse} roofed />
    </group>
  );
}

/**
 * SMOULDERING DUST IN THE EXTRACTION DUCT (B7): what the hall shows of the
 * Chronicle's fire. Mounted only while there is one, or something left of it.
 */
export function DuctFire() {
  const on = useArtSwitch('B7');
  const low = useGraphicsStore((state) => state.graphics.quality === 'low');
  const lit = useChronicleStore((state) => state.chronicle.fire.active);
  // Found burning, it is already well into it: nothing starts because somebody looked.
  const [found, setFound] = useState<FireStage>(stageNow);
  const [lingers, setLingers] = useState(lit);
  if (lit && !lingers) setLingers(true);
  const onGone = useCallback(() => {
    setLingers(false);
    setFound('none');
  }, []);
  // The duct itself is B21's.
  if (!on || !artOn('B21') || !(lit || lingers)) return null;
  return <Burning found={found} sparse={low} onGone={onGone} />;
}

export default DuctFire;
