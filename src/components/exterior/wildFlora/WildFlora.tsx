import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGraphicsStore } from '../../../stores/graphicsStore';
import { planView } from '../../scenery/valleyTrees/ValleyForest';
import { buildBankStone } from './bankStone';
import { DriftField, type DriftReach } from './DriftField';
import type { WildPlacement } from './drifts';
import { buildPlant, WILD_KINDS, type WildKind } from './plantShapes';
import { bankStoneMaterial, wildPlantMaterial } from './wildMaterials';

export type WildLayout = Record<WildKind | 'stone', readonly WildPlacement[]>;

const REACH: Record<string, DriftReach> = {
  low: { near: 5, far: 26 },
  medium: { near: 12, far: 50 },
  high: { near: 18, far: 64 },
  ultra: { near: 18, far: 64 },
};

/** Shapes outlive a remount: a change of quality builds nothing twice. */
const shapes = new Map<string, readonly [THREE.BufferGeometry, THREE.BufferGeometry]>();
function shapeOf(kind: WildKind | 'stone') {
  const made = shapes.get(kind);
  if (made) return made;
  const pair =
    kind === 'stone'
      ? ([buildBankStone(3), buildBankStone(1)] as const)
      : ([buildPlant(kind, false), buildPlant(kind, true)] as const);
  shapes.set(kind, pair);
  return pair;
}

const _look = new THREE.Vector3();

/** The wild plants of the banks and wood floors, and the stones between them (art entry E15). */
export const WildFlora: React.FC<{ layout: WildLayout }> = ({ layout }) => {
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const reach = REACH[quality] ?? REACH.medium;
  const group = useRef<THREE.Group>(null);
  const last = useRef(new Float32Array(8));
  const fields = useMemo(
    () =>
      ([...WILD_KINDS, 'stone'] as const).map(
        (kind) =>
          new DriftField(
            `wild-${kind}`,
            ...shapeOf(kind),
            kind === 'stone' ? bankStoneMaterial() : wildPlantMaterial(),
            layout[kind],
            kind === 'stone'
          )
      ),
    [layout]
  );
  useLayoutEffect(() => {
    last.current.fill(Infinity);
    for (const field of fields) group.current?.add(field.near, field.far);
  }, [fields]);
  useEffect(() => () => fields.forEach((field) => field.dispose()), [fields]);
  useLayoutEffect(() => {
    last.current.fill(Infinity);
  }, [reach]);

  useFrame(({ camera }) => {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements,
      lens = camera.projectionMatrix.elements,
      was = last.current;
    const moved = Math.hypot(e[12] - was[0], e[13] - was[1], e[14] - was[2]);
    const turned = e[8] * was[3] + e[9] * was[4] + e[10] * was[5];
    if (moved < 0.12 && turned > 0.9999 && was[6] === lens[0] && was[7] === lens[5]) return;
    was.set([e[12], e[13], e[14], e[8], e[9], e[10], lens[0], lens[5]]);
    _look.set(-e[8], -e[9], -e[10]);
    const view = planView(_look, 1 / lens[0], 1 / lens[5]);
    for (const field of fields) field.select(e[12], e[13], e[14], view, reach);
  });
  return <group ref={group} name="wild-flora" />;
};
WildFlora.displayName = 'WildFlora';
