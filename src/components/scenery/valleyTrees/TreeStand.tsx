import React, { useLayoutEffect, useRef } from 'react';
import type * as THREE from 'three';
import type { StandTree } from './placing';
import { addStand } from './treeStands';

/**
 * A stand of branching trees (art entry E2). It draws nothing itself: it says
 * where its trees are, and `ValleyTrees` draws every stand in the valley.
 * Positions are in this component's own frame, at the height given. Give each
 * tree a `kind`, or a `reach` and `height` and let the place choose.
 */
export const TreeStand: React.FC<{ trees: readonly StandTree[] }> = React.memo(({ trees }) => {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    if (ref.current && trees.length > 0) return addStand({ anchor: ref.current, trees });
  }, [trees]);
  return <group ref={ref} name="tree-stand" />;
});
TreeStand.displayName = 'TreeStand';
