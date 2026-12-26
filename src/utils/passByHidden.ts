import type { Object3D } from 'three';

/**
 * Makes a group pass by its hidden children when three brings positions up to date.
 *
 * three does that for every object once a frame, drawn or not (`Object3D.updateMatrixWorld`). A
 * person is about a hundred objects, most of them bones, and at the opening view 7,000 of the
 * world's 18,500 belonged to people who were somewhere else: 3 ms of a slow Mac's frame, while the
 * first start waits for 41 of 45 frames within 34 ms.
 *
 * For a group whose direct children come and go by their own `visible`, given as its `ref`. A child
 * that is shown again is brought up to date whole, as three does under any group that places itself.
 * Whoever reads a hidden child's position asks for it with `updateWorldMatrix(true, …)`, as the
 * hands do (`market/holds.ts`): that way is unchanged. It never looks further down than the direct
 * children: `MarketCompany` draws from the bones of bodies that are hidden inside a shown person.
 *
 * Working if the picture is the same and nothing below a hidden child is worked out.
 */
export function passByHidden(group: Object3D | null): (() => void) | undefined {
  if (!group) return undefined;
  group.updateMatrixWorld = function updateMatrixWorld(this: Object3D) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldAutoUpdate) {
      if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      else this.matrixWorld.copy(this.matrix);
    }
    this.matrixWorldNeedsUpdate = false;
    for (const child of this.children) if (child.visible) child.updateMatrixWorld(true);
  };
  return () => {
    Reflect.deleteProperty(group, 'updateMatrixWorld');
  };
}
