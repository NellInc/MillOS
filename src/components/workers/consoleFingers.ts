import * as T from 'three';
import type { WorkerGesture } from './workerPose';

// The palm follows the existing reach and the last two joints retain their
// authored curl. Rotate the proximal phalanx to place its own terminal pad,
// in the desk's vertical plane, without borrowing the next finger's length.
export function consoleFingers(model: T.Object3D, height: number) {
  const joints: {
    base: T.Object3D;
    tip: T.Object3D;
    parent: T.Object3D;
    left: boolean;
    order: number;
    saved: T.Quaternion;
  }[] = [];
  for (const side of ['L', 'R'])
    for (const [order, name] of ['Index', 'Middle', 'Ring', 'Pinky'].entries()) {
      const base = model.getObjectByName(name + '1' + side),
        tip = model.getObjectByName(name + '4' + side);
      if (!base?.parent || !tip) return null;
      joints.push({
        base,
        tip,
        parent: base.parent,
        left: side === 'L',
        order,
        saved: base.quaternion.clone(),
      });
    }
  const local = new T.Matrix4(),
    parent = new T.Matrix4(),
    up = new T.Vector3(),
    span = new T.Vector3(),
    origin = new T.Vector3(),
    axis = new T.Vector3(),
    turn = new T.Quaternion();
  let applied = false;
  return {
    restore() {
      if (!applied) return;
      for (const j of joints) j.base.quaternion.copy(j.saved);
      applied = false;
    },
    apply(seconds: number, stroke: WorkerGesture) {
      if (stroke.workStroke <= 0 || applied) return;
      local.copy(model.matrixWorld).invert();
      for (const j of joints) {
        j.saved.copy(j.base.quaternion);
        // The seated controller has just placed the wrists. Refresh only the
        // affected chains. The worker group already applies heightScale.
        j.tip.updateWorldMatrix(true, false);
        parent.multiplyMatrices(local, j.parent.matrixWorld);
        up.set(parent.elements[1], parent.elements[5], parent.elements[9]).normalize();
        origin.setFromMatrixPosition(j.base.matrixWorld).applyMatrix4(local);
        span.setFromMatrixPosition(j.tip.matrixWorld).applyMatrix4(local).sub(origin);
        const length = span.length();
        if (length < 0.01) continue;
        const elevation = Math.asin(T.MathUtils.clamp(span.y / length, -1, 1));
        span.transformDirection(parent.invert());
        axis.crossVectors(span, up);
        if (axis.lengthSq() < 0.0001) continue;
        // Roll across the fingers while the independent hands travel. The
        // pressure channels already include the approach and release ramps.
        const across = 1.24 + 1.24 * Math.sin(seconds * 3.4 + (j.left ? 0 : 2.2));
        const d = across - j.order;
        const weight = Math.exp(-2.8 * d * d);
        const pressure = j.left ? stroke.toolX : stroke.toolY;
        const y = 0.917 + 0.005 * j.order - 0.024 * weight * pressure;
        const target = Math.asin(T.MathUtils.clamp((y / height - origin.y) / length, -1, 1));
        const delta = T.MathUtils.clamp(target - elevation, -0.36, 0.52) * stroke.workStroke;
        j.base.quaternion.premultiply(turn.setFromAxisAngle(axis.normalize(), delta));
      }
      applied = true;
    },
  };
}
