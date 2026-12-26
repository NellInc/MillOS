import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { createMillFeedColumnsGeometry } from '../machines/millBankGeometry';
import { useMachinePlates } from '../machines/lowMachineParts';
import { LIVERY } from '../machines/machineLivery';
import { dressLivery } from '../machines/liveryFinish';
import { artOn } from '../../runtime/artSwitches';

const _matrix = new THREE.Matrix4();
/** The fan brings the wheat in at the duct's back (B9), so no pipe stands on its crown. */
const RISER = !artOn('B9');

/** Three bold feed columns and their level duct over each mill bank (B11). */
export function MillFeedColumns({
  mills,
  glass,
}: {
  readonly mills: readonly (readonly [number, number, number])[];
  /** False where the sight glasses are not drawn: the columns run down to the machines. */
  readonly glass: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  // The placards themselves are machine detail; without them the board would be blank.
  const numbered = useMachinePlates();
  const geometry = useMemo(
    () => dressLivery(createMillFeedColumnsGeometry(glass, numbered, RISER)),
    [glass, numbered]
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mills.forEach((at, index) => mesh.setMatrixAt(index, _matrix.makeTranslation(...at)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [mills, geometry]);
  if (mills.length === 0) return null;
  return (
    <instancedMesh
      key={mills.length}
      name="mill-feed-columns"
      ref={ref}
      args={[geometry, LIVERY, mills.length]}
      castShadow
      receiveShadow
    />
  );
}
