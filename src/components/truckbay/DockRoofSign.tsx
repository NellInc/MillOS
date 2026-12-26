import { useCallback, useMemo } from 'react';
import { Painted, MillSign } from './MillSign';
import { DOCK_NUMBER, DOCK_ROOF_LAMPS, dockRoofSignGeometry } from './dockSignBoard';

/** Told to the lamp field (`ValleyLamps.tsx`): a small lamp a hand's length from its board. */
const BURNER = { lampBurner: 0.075 };

/** The dock's name on the edge of its truck canopy, and its number on the wall (`dockSignBoard.ts`). */
export function DockRoofSign({ dock }: { dock: 'shipping' | 'receiving' }) {
  const make = useCallback(() => dockRoofSignGeometry(dock), [dock]);
  const lamps = useMemo(
    () =>
      DOCK_ROOF_LAMPS.map((at) => <object3D key={at[0]} position={[...at]} userData={BURNER} />),
    []
  );
  return (
    <group name={`dock-facade-sign-${dock}`}>
      <Painted make={make} />
      <MillSign sign={DOCK_NUMBER[dock]} position={[0, 6.6, -1.43]} castShadow={false} />
      {lamps}
    </group>
  );
}
