import * as T from 'three';
import { WORKER_HAIR_FIT } from './workerHeadClosure';
import type { WorkerAppearance } from './workerTypes';

// Soften the angular cheek-to-chin transition on the private face before
// expression capture. Weld in Head space for the stencil only: UV islands,
// seam duplicates, joint weights and the animated mouth keep their indices.
export function roundConsoleJaw(
  geometry: T.BufferGeometry,
  frame: T.Matrix4,
  small: boolean,
  role?: WorkerAppearance['coachRole']
) {
  const p = geometry.attributes.position,
    index = geometry.index;
  if (!index || p.count !== (small ? 622 : 714)) return;
  const vertices = new Map<string, number>();
  const points: T.Vector3[] = [],
    neighbours: Set<number>[] = [];
  const ids = Array.from({ length: p.count }, (_, i) => {
    const v = new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(frame);
    const key = v
      .toArray()
      .map((x) => Math.round(x * 100000))
      .join('/');
    let id = vertices.get(key);
    if (id === undefined) {
      id = points.length;
      vertices.set(key, id);
      points.push(v);
      neighbours.push(new Set());
    }
    return id;
  });
  for (let i = 0; i < index.count; i++) {
    const a = ids[index.getX(i)],
      b = ids[index.getX(i % 3 === 2 ? i - 2 : i + 1)];
    neighbours[a].add(b);
    neighbours[b].add(a);
  }
  const back = frame.clone().invert(),
    step = T.MathUtils.smoothstep;
  const influence = new Float32Array(points.length);
  const sculpt = points.map((v, i) => {
    const x = Math.abs(v.x);
    const mask =
      step(v.z, 0.068, 0.083) *
      step(v.y, -0.046, -0.016) *
      (1 - step(v.y, 0.046, 0.084)) *
      Math.max(step(x, 0.029, 0.056), 1 - step(v.y, -0.012, 0.009));
    // The zygomatic arch carries the volume above the corner of the
    // mouth. Roll back under it, keeping the lower eyelid and lip free.
    const arch =
      step(v.z, 0.066, 0.089) *
      step(x, 0.028, 0.052) *
      (1 - step(x, 0.072, 0.088)) *
      step(v.y, 0.018, 0.059) *
      (1 - step(v.y, 0.062, 0.085));
    if ((!mask && !arch) || neighbours[i].size < 3) return v;
    influence[i] = Math.max(arch, mask);
    const delta = new T.Vector3();
    for (const n of neighbours[i]) delta.add(points[n]);
    delta
      .multiplyScalar(1 / neighbours[i].size)
      .sub(v)
      .clampLength(0, 0.012);
    const q = v.clone().addScaledVector(delta, mask * (small ? 0.68 : 0.49));
    const chin = mask * (1 - step(x, 0.009, 0.041)) * (1 - step(v.y, -0.01, 0.006));
    // Broaden the malar plane, taper underneath it towards the jaw.
    // Keep the raised lid, mouth anchors and ear seams at rest.
    const hollow = mask * step(x, 0.033, 0.062) * (1 - step(v.y, 0.014, 0.047));
    q.x -= Math.sign(v.x) * 0.0018 * hollow;
    q.y += arch * (v.x > 0 ? 0.0014 : 0.0009);
    // Round the supporting pad below the lips and draw the jaw back
    // towards the ears without relocating the animated vermilion.
    const pad = mask * (1 - step(x, 0.011, 0.038)) * step(v.y, -0.041, -0.02);
    // Profile the lower face independently from the glasses, lashes and
    // fitted mouth. A square masseter, a long chin and high cheekbones.
    if (role === 'driver') {
      q.x += Math.sign(v.x) * 0.0058 * hollow;
      q.z += 0.0032 * pad - 0.0023 * arch;
      q.y -= 0.0022 * hollow;
    } else if (role === 'reader') {
      q.y -= 0.004 * chin;
      q.z += 0.003 * chin - 0.002 * hollow;
      q.x -= Math.sign(v.x) * 0.0016 * hollow;
    } else if (role === 'post') {
      q.x += Math.sign(v.x) * 0.0026 * arch;
      q.y += 0.0021 * arch;
      q.z += 0.0019 * hollow;
    } else if (!role && small) {
      // The packing and levels operators have different profiles even
      // in silhouette. Keep the eyelid and lip attachments untouched.
      q.x += Math.sign(v.x) * (0.0038 * arch - 0.0025 * hollow);
      q.y += 0.0024 * arch + 0.0012 * chin;
      q.z += 0.0019 * arch - 0.0018 * hollow;
    } else if (!role) {
      q.x += Math.sign(v.x) * (0.0042 * hollow + 0.0015 * pad);
      q.z += 0.0034 * pad - 0.0015 * arch;
      q.y -= 0.0031 * chin + 0.0014 * hollow;
    }
    q.z += 0.00125 * pad;
    q.x -= Math.sign(v.x) * 0.0011 * hollow;
    q.z += 0.0009 * arch - 0.0012 * hollow;
    q.z += 0.0026 * mask + (small ? 0.0049 : 0.0036) * arch + 0.003 * chin;
    q.x += Math.sign(v.x) * (0.0027 * arch + step(x, 0, 0.014) * chin * 0.004);
    // Profile and smoothing can add in the same direction. Limit their
    // combined travel in head space before rebuilding the welded normals.
    const travel = q.distanceTo(v);
    if (travel > 0.00995) q.lerp(v, 1 - 0.00995 / travel);
    return q;
  });
  // Rebuild just the turned planes across welded UV islands. Recomputing
  // on the export's split indices hardens every cut through the cheeks.
  const sum = points.map(() => new T.Vector3());
  const cross = new T.Vector3(),
    edge = new T.Vector3();
  for (let k = 0; k < index.count; k += 3) {
    const a = ids[index.getX(k)],
      b = ids[index.getX(k + 1)],
      c = ids[index.getX(k + 2)];
    cross.subVectors(sculpt[b], sculpt[a]).cross(edge.subVectors(sculpt[c], sculpt[a]));
    sum[a].add(cross);
    sum[b].add(cross);
    sum[c].add(cross);
  }
  const transform = new T.Matrix3().getNormalMatrix(back);
  const normal = geometry.attributes.normal;
  const vertex = new T.Vector3();
  ids.forEach((id, i) => {
    if (!influence[id]) return;
    vertex.copy(sculpt[id]).applyMatrix4(back);
    p.setXYZ(i, vertex.x, vertex.y, vertex.z);
    const n = edge.copy(sum[id]).applyNormalMatrix(transform);
    vertex.fromBufferAttribute(normal, i);
    if (vertex.dot(n) <= 0) return;
    vertex.lerp(n, 0.59 * influence[id]).normalize();
    normal.setXYZ(i, vertex.x, vertex.y, vertex.z);
  });
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
}

// Lift a sweep off the existing scalp. Each path starts INSIDE the fitted
// shell. Its oval section rolls into a crease down the side, then turns in
// towards the temple. The intercom's crown strap stays behind the sweep.
export function consoleForelock(
  hair: T.BufferGeometry,
  appearance: WorkerAppearance,
  material: T.MeshStandardMaterial
) {
  const { bodyType, hairStyle } = appearance;
  if (hairStyle === 'bald') return null;
  const small = bodyType === 'feminine';
  const scale = WORKER_HAIR_FIT[bodyType][hairStyle];
  const cap = new T.Mesh(hair, material);
  cap.scale.set(scale * (small ? 0.92 : 1), scale, scale);
  cap.position.y = WORKER_HAIR_FIT.offsetY;
  cap.updateMatrixWorld();
  const ray = new T.Raycaster();
  ray.ray.direction.set(0, 0, -1);
  const p: number[] = [],
    rgb: number[] = [],
    uv: number[] = [],
    tri: number[] = [];
  // Part, crest, brow turn and terminal point, all in Head millimetres.
  type Path = [number, number, number, number, number, number, number, number, number, number];
  let paths: Path[] = small
    ? [
        [33, 205, 12, 194, -28, 164, -80, 149, 17, 10],
        [37, 213, 7, 208, -52, 178, -95, 144, 18, 11],
        [32, 221, -9, 220, -69, 188, -99, 131, 17, 10],
        [28, 202, 17, 180, -16, 152, -48, 142, 10, 6],
        [41, 208, 59, 191, 84, 162, 96, 126, 16, 9],
        [47, 216, 69, 198, 91, 174, 97, 146, 13, 8],
        [-78, 168, -93, 143, -85, 107, -92, 79, 9, 6],
        [-73, 161, -80, 132, -75, 112, -80, 96, 4, 3],
        [79, 165, 89, 144, 82, 120, 91, 92, 8, 5],
      ]
    : [
        [-42, 207, -3, 203, 52, 171, 89, 155, 19, 12],
        [-47, 215, -4, 227, 61, 193, 98, 148, 19, 13],
        [-39, 225, 12, 244, 80, 207, 102, 165, 16, 12],
        [-37, 200, -6, 177, 31, 157, 54, 154, 13, 9],
        [-44, 209, -62, 195, -91, 170, -97, 144, 17, 9],
        [-47, 218, -76, 206, -89, 182, -99, 159, 14, 8],
        [-82, 166, -93, 147, -91, 128, -91, 112, 8, 5],
        [85, 166, 95, 152, 93, 126, 92, 111, 8, 5],
      ];
  // Shorter sweeps below the travelling hats. Keep the tips clear of the
  // postie's lenses, and let the reader's longer curl break the brow line.
  if (appearance.coachRole === 'post')
    paths = [
      [39, 187, 8, 145, -39, 151, -71, 133, 12, 7],
      [41, 198, 12, 162, -56, 161, -86, 135, 14, 8],
      [32, 182, 21, 155, -7, 145, -34, 138, 8, 5],
      [43, 184, 66, 147, 84, 163, 92, 105, 13, 8],
      [-74, 172, -88, 150, -96, 135, -89, 90, 10, 6],
      [77, 170, 95, 142, 81, 113, 96, 79, 7, 5],
    ];
  if (appearance.coachRole === 'reader')
    paths = [
      [-52, 186, -29, 144, 22, 165, 47, 127, 13, 7],
      [-54, 195, -23, 140, 49, 156, 76, 123, 16, 8],
      [-47, 203, 8, 154, 71, 177, 92, 128, 14, 7],
      [-60, 182, -79, 156, -96, 142, -91, 94, 10, 6],
      [75, 175, 88, 158, 94, 137, 93, 106, 11, 6],
    ];
  // A few larger hooked locks frame the face. Redistribute the old
  // circumference budget rather than putting another cap over the hair.
  if (appearance.coachRole === 'post') {
    paths.push(
      [-71, 171, -108, 155, -116, 76, -91, 62, 8, 6],
      [71, 167, 114, 117, 85, 72, 108, 49, 10, 6],
      [29, 181, 3, 141, -39, 158, -60, 124, 6, 4],
      [-68, 178, -130, 129, -93, 66, -105, 37, 17, 9],
      [69, 173, 116, 148, 115, 71, 92, 49, 19, 10]
    );
  } else if (appearance.coachRole === 'reader') {
    paths.push(
      [-61, 175, -91, 162, -114, 128, -89, 73, 8, 5],
      [66, 181, 108, 164, 83, 107, 102, 98, 8, 5],
      [-36, 177, 16, 162, 41, 154, 57, 137, 6, 4],
      [-74, 179, -113, 139, -96, 115, -98, 80, 15, 8],
      [68, 187, 98, 161, 107, 130, 92, 94, 14, 8]
    );
  } else if (small) {
    paths.push(
      [29, 208, -21, 208, -63, 132, -95, 144, 9, 9],
      [65, 187, 115, 160, 78, 108, 97, 82, 12, 7]
    );
  } else {
    paths.push(
      [-35, 210, 16, 158, 58, 186, 85, 133, 13, 8],
      [-64, 193, -93, 165, -105, 149, -96, 111, 11, 7]
    );
  }
  for (const [j, [ax, ay, bx, by, cx, cy, dx, dy, w, h]] of paths.entries()) {
    // Spend the circumference on the broad locks. Thin wisps get a
    // diamond section and still share the same root and tip anchors.
    const fine = appearance.coachRole && w <= 10;
    const rings = fine ? 5 : appearance.coachRole ? 8 : 13;
    const sides = fine ? 4 : appearance.coachRole ? 6 : 8;
    const curve = new T.CubicBezierCurve(
      new T.Vector2(ax, ay),
      new T.Vector2(bx, by),
      new T.Vector2(cx, cy),
      new T.Vector2(dx, dy)
    );
    const start = p.length / 3;
    const centres: T.Vector3[] = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const path = curve.getPoint(t);
      // Vary the silhouette, not the root or the ends that meet PPE.
      // The carrier has a loose wave; the driver's cut stays close.
      const lift = Math.sin(Math.PI * t);
      const curl =
        appearance.coachRole === 'post' ? 6.2 : appearance.coachRole === 'driver' ? 1.4 : 3.6;
      const x = path.x + curl * lift * Math.sin(7 * t + j * 1.74);
      const y = path.y + lift * (2.6 + 1.9 * Math.cos(j * 2.3));
      ray.ray.origin.set(x / 1000, y / 1000, 0.32);
      const hit = ray.intersectObject(cap, false)[0];
      if (!i && (!hit || hit.point.z < 0.05)) break;
      const anchor = 125 - 0.0059 * x * x;
      const floor = (hit?.point.z ?? 0) * 1000;
      const z = i === 0 ? floor : Math.max(floor, anchor - Math.max(0, y - 164) * 0.56);
      centres.push(
        new T.Vector3(
          x,
          y,
          z + 5 * Math.sin(Math.PI * t) - 6 * (1 - T.MathUtils.smoothstep(t, 0, 0.21))
        )
      );
    }
    if (!centres.length) continue;
    // Ease across the cut edge where the ray leaves the fringe for the temple.
    for (let pass = 0; pass < 6; pass++) {
      const z = centres.map((v) => v.z);
      for (let i = 1; i < rings; i++) centres[i].z = (z[i - 1] + 2 * z[i] + z[i + 1]) * 0.25;
    }
    for (let i = 0; i <= rings; i++) {
      const t = i / rings,
        c = centres[i];
      const tangent = centres[Math.min(i + 1, rings)]
        .clone()
        .sub(centres[Math.max(0, i - 1)])
        .normalize();
      const out = new T.Vector3(c.x / 110, (c.y - 130) / 160, 1).normalize();
      const lateral = out.clone().cross(tangent).normalize();
      out.crossVectors(tangent, lateral);
      const size = Math.pow(Math.sin(Math.PI * t), 0.64) * (1.28 - 0.54 * t);
      // Turn each lock towards the temple, breaking the parallel fringe.
      const roll =
        Math.sin(t * Math.PI) *
        (appearance.coachRole
          ? Math.sin(j * 2.3) * 0.56
          : (small ? 0.51 : -0.39) * Math.sin(j * 2.3 + 2.2 * t));
      lateral.applyAxisAngle(tangent, roll);
      out.applyAxisAngle(tangent, roll);
      for (let k = 0; k < (i === 0 || i === rings ? 1 : sides); k++) {
        const phi = (k * 2 * Math.PI) / sides;
        const u = Math.cos(phi),
          v = Math.sin(phi);
        const point = c
          .clone()
          .addScaledVector(lateral, w * size * u)
          .addScaledVector(out, h * size * v);
        p.push(point.x / 1000, point.y / 1000, point.z / 1000);
        const crest = Math.sin(t * Math.PI);
        const shine = Math.max(0, v) * crest;
        // Stagger fine highlights so the clumps read as bundles of fibres.
        // Temper the underside and leave a warm, broken rim along the part.
        const roots = 0.72 + 0.28 * T.MathUtils.smoothstep(t, 0.03, 0.35);
        const streak = Math.pow(Math.max(0, Math.cos(3 * phi + 1.8 * t + j)), 4) * shine;
        const fibre =
          0.91 + 0.11 * Math.sin(17 * phi + 1.7 * t + 0.4 * j) + 0.065 * Math.sin(9 * phi - 2 * t);
        const silver =
          appearance.coachRole === 'reader'
            ? 0.31 * Math.max(0, u) * Math.min(1, Math.abs(c.x) / 90)
            : 0;
        const shade =
          silver +
          (roots * fibre + 0.19 * streak) *
            (0.85 + 0.24 * Math.cos(j * 2.1)) *
            (0.79 + 0.48 * v + 0.13 * Math.cos(3 * phi));
        rgb.push(
          shade * (1.06 + 0.65 * shine),
          shade * (1 + 0.48 * shine),
          shade * (0.95 + 0.38 * shine)
        );
        uv.push(2 + t, 0.5 + u * 0.5);
      }
      if (!i) continue;
      const a = start + 1 + (i - 1) * sides;
      for (let k = 0; k < sides; k++) {
        const next = (k + 1) % sides;
        if (i === 1) tri.push(start, a + next, a + k);
        else if (i === rings) tri.push(a - sides + k, a - sides + next, a);
        else tri.push(a - sides + k, a - sides + next, a + k, a + k, a - sides + next, a + next);
      }
    }
  }
  if (!p.length) return null;
  const g = new T.BufferGeometry().setIndex(tri);
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, material);
  mesh.name = appearance.coachRole ? 'passenger-swept-locks' : 'console-swept-locks';
  mesh.receiveShadow = true;
  return mesh;
}

// Shape the hand around its bind axes rather than thinning it about the
// world origin. Never move a fingertip, thumb pad or index contact.
export function tailorHands(mesh: T.SkinnedMesh) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  if (!skinIndex || !skinWeight) return;
  const skeleton = mesh.skeleton;
  // Attached skinning refreshes bindMatrixInverse from the current world
  // transform. Rest vertices need the original bind frame even after posing.
  const fromBind = mesh.bindMatrix.clone().invert();
  const segments = skeleton.bones.map((bone, index) => {
    const part = /^(Wrist|Middle[12]|Ring[12]|Pinky[12])([LR])$/.exec(bone.name);
    if (!part) return;
    const wrist = part[1] === 'Wrist';
    const child = wrist ? 'Middle1' : part[1].slice(0, -1) + (Number(part[1].slice(-1)) + 1);
    const next = skeleton.bones.findIndex((b) => b.name === child + part[2]);
    if (next < 0) return;
    const rest = (j: number) =>
      new T.Vector3()
        .setFromMatrixPosition(skeleton.boneInverses[j].clone().invert())
        .applyMatrix4(fromBind);
    const start = rest(index),
      axis = rest(next).sub(start);
    const length = axis.length();
    if (length < 0.001) return;
    return { start, axis: axis.normalize(), length, wrist };
  });
  // Use the skinning lobes to paint the dorsal part of each terminal
  // joint. Colour and knuckle definition follow the original finger weights.
  const tips = skeleton.bones.map((bone, index) => {
    const m = /^(Index|Middle|Ring|Pinky|Thumb)([23])([LR])$/.exec(bone.name);
    if (!m) return;
    const end = skeleton.bones.findIndex(
      (other) => other.name === m[1] + (Number(m[2]) + 1) + m[3]
    );
    if (end < 0) return;
    const local = (j: number) =>
      new T.Vector3()
        .setFromMatrixPosition(skeleton.boneInverses[j].clone().invert())
        .applyMatrix4(fromBind);
    const origin = local(index),
      tangent = local(end).sub(origin);
    const len = tangent.length();
    if (len < 0.001) return;
    return {
      origin,
      len,
      tangent: tangent.normalize(),
      tip: m[1] === 'Thumb' ? m[2] === '2' : m[2] === '3',
    };
  });
  const paint = new T.BufferAttribute(new Float32Array(position.count * 3), 3);
  const p = new T.Vector3(),
    radial = new T.Vector3(),
    delta = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    delta.setScalar(0);
    let nail = 0,
      pad = 0,
      joint = 0;
    for (let k = 0; k < 4; k++) {
      const part = skinIndex.getComponent(i, k);
      const end = tips[part];
      if (end) {
        radial.subVectors(p, end.origin);
        const t = radial.dot(end.tangent) / end.len;
        radial.addScaledVector(end.tangent, -t * end.len);
        const back =
          T.MathUtils.smoothstep(radial.normalize().y, 0.2, 0.76) * skinWeight.getComponent(i, k);
        if (end.tip)
          pad +=
            T.MathUtils.smoothstep(-radial.y, 0.08, 0.7) *
            T.MathUtils.smoothstep(t, 0.12, 0.63) *
            skinWeight.getComponent(i, k);
        if (end.tip)
          nail +=
            back *
            T.MathUtils.smoothstep(t, 0.16, 0.44) *
            (1 - T.MathUtils.smoothstep(t, 0.86, 1.12));
        joint += back * (1 - T.MathUtils.smoothstep(Math.abs(t), 0.02, 0.38));
      }
      const segment = segments[part];
      if (!segment) continue;
      const { start, axis, length, wrist } = segment;
      radial.subVectors(p, start);
      const u = radial.dot(axis) / length;
      radial.addScaledVector(axis, -u * length);
      const taper = wrist
        ? 0.092 * (1 - T.MathUtils.smoothstep(Math.abs(u), 0.1, 0.92))
        : 0.115 * T.MathUtils.smoothstep(u, 0, 0.85) -
          0.052 * (1 - T.MathUtils.smoothstep(Math.abs(u), 0, 0.26));
      delta.addScaledVector(radial, -taper * skinWeight.getComponent(i, k));
    }
    paint.setXYZ(
      i,
      1 + 0.23 * nail + 0.025 * joint + 0.13 * pad,
      1 + 0.31 * nail - 0.125 * joint - 0.075 * pad,
      1 + 0.42 * nail - 0.11 * joint - 0.056 * pad
    );
    if (delta.lengthSq() > 0) {
      p.add(delta.clampLength(0, 0.003));
      position.setXYZ(i, p.x, p.y, p.z);
    }
  }
  mesh.geometry.setAttribute('color', paint);
}
