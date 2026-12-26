/**
 * Somebody who has tea at the round table (C4): the body that wears a hard hat and gloves,
 * and, once a visitor is near enough to see it, the bareheaded one and the hat itself.
 * `teaBreakHands.ts` says which of the two shows; only that one is posed and drawn.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { STAFF_TEA_TABLE } from '../../constants/flourLab';
import { TEA_PARTY, TEA_SEATS } from '../../constants/teaBreak';
import { WorkerModel, type WorkerMotionState } from '../models/WorkerModel';
import type { WorkerAppearance } from '../workers/workerTypes';
import { teaThings, type TeaBreak } from './teaBreakHands';
import { bareArms, bareheaded, hatOf } from './teaHats';

/** The second body is made when somebody first comes this near, one every ten frames. */
const MADE_WITHIN = 34;
const EVERY_FRAMES = 10;

interface Props {
  readonly id: string;
  readonly tea: TeaBreak;
  readonly appearance: WorkerAppearance;
  readonly motion: WorkerMotionState;
  readonly children: React.ReactNode;
}
export const TeaGuest: React.FC<Props> = ({ id, tea, appearance, motion, children }) => {
  const dressed = useRef<THREE.Group>(null);
  const bare = useRef<THREE.Group>(null);
  const place = useRef<THREE.Group>(null);
  const [made, setMade] = useState(false);
  const look = useMemo(() => bareheaded(appearance), [appearance]);
  const bareMotion = useMemo<WorkerMotionState>(
    () => ({ ...motion, saloonHidden: true }),
    [motion]
  );
  const frame = useRef(TEA_SEATS.findIndex((seat) => TEA_PARTY[seat] === id) * EVERY_FRAMES);
  const guest = tea.stays.get(id);

  useEffect(
    () => () => {
      const outfit = guest?.outfit;
      if (!guest || !outfit) return;
      guest.outfit = guest.rig = null;
      outfit.dispose();
      motion.saloonHidden = undefined;
      if (outfit.gloves) {
        outfit.gloves.mesh.geometry = outfit.gloves.on;
        outfit.gloves.off.dispose();
      }
    },
    [guest, motion, appearance]
  );

  useFrame(({ camera }) => {
    if (!guest || guest.outfit) return;
    frame.current = (frame.current + 1) % (EVERY_FRAMES * TEA_SEATS.length);
    if (!made) {
      if (frame.current !== 0) return;
      const [x, , z] = STAFF_TEA_TABLE.centre;
      if (Math.hypot(camera.position.x - x, camera.position.z - z) < MADE_WITHIN) setMade(true);
      return;
    }
    const { mugs } = teaThings;
    if (!mugs || !dressed.current || !bare.current || !place.current) return;
    if (!bare.current.getObjectByName('Head')) return;
    const kit = hatOf(dressed.current, mugs.geometry, mugs.material as THREE.Material);
    if (!kit) return;
    place.current.add(kit.hat);
    guest.outfit = {
      ...kit,
      dressed: dressed.current,
      bare: bare.current,
      bareMotion,
      gloves: bareArms(dressed.current),
    };
  });

  return (
    <group ref={place}>
      <group ref={dressed}>{children}</group>
      {made && (
        <group ref={bare} visible={false}>
          <WorkerModel appearance={look} motion={bareMotion} />
        </group>
      )}
    </group>
  );
};

/** Their one body, or for a guest at the tea table both. */
export const atTea = (
  tea: TeaBreak | null,
  who: Pick<Props, 'id' | 'appearance' | 'motion'>,
  body: React.ReactElement
) =>
  tea?.stays.has(who.id) ? (
    <TeaGuest tea={tea} {...who}>
      {body}
    </TeaGuest>
  ) : (
    body
  );
