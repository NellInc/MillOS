import * as T from 'three';
import { artOn } from '../../runtime/artSwitches';
import { facePart, skinDepth } from './workerPortrait';
import type { WorkerEyeSurface } from './workerPose';

/** Two margins, rolled edges and orbital folds in one head-space draw.
 * The outside is attached to the actual skin. Only the inside follows
 * the eye, so a blink travels over the globe instead of scaling the face. */
export function portraitLids(
  skin: T.SkinnedMesh,
  head: T.Object3D,
  eyes: readonly WorkerEyeSurface[],
  pigment: string,
  saloon = false
) {
  if (eyes.length !== 2 || eyes.some((e) => e.halfWidth < 0.013)) return;
  const project = skinDepth(skin, head, 0.072, 0.137);
  const columns = 19,
    rows = 5,
    count = 4 * columns * rows;
  const position = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(
    T.DynamicDrawUsage
  );
  const colour = new T.BufferAttribute(new Float32Array(count * 3), 3);
  const indices: number[] = [];
  const skinTone = new T.Color(pigment);
  const point = new T.Vector3(),
    right = new T.Vector3();
  const arcs: {
    start: number;
    upper: boolean;
    bow: number;
    sweep: number;
    rim: number;
    outer: number;
    seam: number;
  }[] = [];
  for (const eye of eyes) {
    right.fromArray(eye.right);
    for (const sign of [1, -1]) {
      const upper = sign > 0;
      const tones = [
        skinTone.clone().multiplyScalar(upper ? 0.115 : 0.5),
        skinTone.clone().multiplyScalar(upper ? 0.34 : 0.85),
        skinTone
          .clone()
          .lerp(new T.Color('#dc9882'), 0.15)
          .multiplyScalar(upper ? 0.94 : 1.17),
        skinTone.clone().multiplyScalar(upper ? 0.67 : 0.84),
        skinTone.clone(),
      ];
      for (let j = 0; j < columns; j++) {
        const u = (2 * j) / (columns - 1) - 1;
        const bow = Math.sqrt(1 - u * u);
        const start = arcs.length * rows;
        point.fromArray(eye.centre).addScaledVector(right, u * eye.halfWidth);
        // The outer canthus sits higher. Shift the apex towards the nose
        // on the upper lid and towards the temple on the lower one.
        const sweep = u * Math.sign(point.x);
        const corner = 0.00146 * sweep - 0.0012;
        const rim =
          point.y +
          corner +
          sign * (0.00015 + bow * (upper ? 0.0071 - 0.00135 * sweep : 0.0057 + 0.00091 * sweep));
        const outer = point.y + corner + sign * (0.002 + bow * (upper ? 0.014 : 0.012));
        const z = project(point.x, outer);
        if (!Number.isFinite(z)) return;
        const seam = point.y + corner - 0.0017 * bow;
        const cap = point.z + 0.00385 * bow + 0.00036;
        arcs.push({ start, upper, bow, rim, outer, seam, sweep });
        for (let r = 0; r < rows; r++) {
          const i = start + r;
          const depth =
            r === 4
              ? z - 0.00025
              : r === 3
                ? T.MathUtils.lerp(cap, z, 0.72)
                : cap + (r === 2 ? 0.0005 : 0);
          position.setXYZ(i, point.x, outer, depth);
          // Darken the outer lash line; leave a narrow moist rose rim
          // where the lower lid turns into the tear duct.
          const warmth = r === 1 && !upper ? T.MathUtils.smoothstep(-sweep, 0.51, 0.96) : 0;
          // A recessed orbital fold shades the outer third. The rounded
          // edge beneath the iris catches the light at conversational range.
          const fold = upper && r === 3 ? 1 - 0.32 * bow * (0.83 + 0.17 * sweep) : 1;
          const roll = !upper && r === 2 ? 1 + 0.14 * bow : 1;
          const tone =
            upper && r < 2 ? 1 - 0.41 * T.MathUtils.smoothstep(sweep, 0, 0.93) : fold * roll;
          colour.setXYZ(
            i,
            tones[r].r * tone * (1 + warmth * 0.26),
            tones[r].g * tone * (1 - warmth * 0.26),
            tones[r].b * tone * (1 - warmth * 0.14)
          );
          if (j + 1 < columns && r + 1 < rows) {
            const k = i + rows;
            if (upper) indices.push(i, k, i + 1, k, k + 1, i + 1);
            else indices.push(i, i + 1, k, k, i + 1, k + 1);
          }
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', colour);
  geometry.setIndex(indices);
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 0.105, 0.112), 0.069);
  const mesh = new T.Mesh(
    geometry,
    // ART A3: the plain paint goes when A3 is on for good. It missed the lift the skin
    // finish gives shade, and read as brown rings round the eyes.
    artOn('A3')
      ? facePart(saloon)
      : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.67 })
  );
  mesh.name = 'worker-orbital-folds';
  mesh.receiveShadow = true;
  let last = -1;
  function pose(blink: number, vertical: number, smile: number) {
    const b = Math.round(T.MathUtils.clamp(blink, 0, 1) * 64);
    const g = Math.round(T.MathUtils.clamp(vertical, -1, 1) * 16);
    const s = Math.round(T.MathUtils.clamp(smile, 0, 1) * 16);
    const key = (b * 33 + g + 16) * 17 + s;
    if (key === last) return;
    last = key;
    for (const a of arcs) {
      const lift =
        ((a.upper ? 0.00182 : 0.00064) * g) / 16 + ((a.upper ? -0.0004 : 0.0021) * s) / 16;
      // The advancing margin sweeps outwards. Both lids still meet
      // exactly on the same seam at full closure.
      const closure = b / 64;
      const y = T.MathUtils.lerp(
        a.rim + a.bow * lift,
        a.seam,
        closure - a.sweep * 0.24 * closure * (1 - closure)
      );
      const d = a.outer - y;
      position.setY(a.start, y);
      position.setY(a.start + 1, y + 0.14 * d);
      position.setY(a.start + 2, y + 0.37 * d);
      position.setY(a.start + 3, y + 0.76 * d);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  pose(0, 0, 0);
  return { mesh, pose };
}
