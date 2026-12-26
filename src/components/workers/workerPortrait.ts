import * as THREE from 'three';
import { endPeople } from './endPeople';
import { artTerm } from '../../runtime/artSwitches';
import { applyWorldSurface, composeWorldSurface, weaveOnlyBelow } from '../../utils/worldSurface';
import type { WorkerAppearance, WorkerBodyType } from './workerTypes';

/** The two draco meshes use different rest origins. Match the skinning
 * expression used by the articulated eye and mouth, even on a turned rig. */
export function headFrame(mesh: THREE.Mesh, head?: THREE.Object3D) {
  if (!head) return null;
  const frame = head.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const skin = mesh as THREE.SkinnedMesh;
  if (!skin.isSkinnedMesh) return frame;
  const joint = skin.skeleton.bones.indexOf(head as THREE.Bone);
  if (joint < 0) return null;
  return frame
    .multiply(skin.bindMatrixInverse)
    .multiply(head.matrixWorld)
    .multiply(skin.skeleton.boneInverses[joint])
    .multiply(skin.bindMatrix);
}

/** Project a small fitting onto the finished head, including the fitted
 * cheeks. All parts use the same head joint. */
export function skinDepth(
  skin: THREE.SkinnedMesh,
  head: THREE.Object3D,
  low: number,
  high: number
) {
  const faceIndex = skin.geometry.index!;
  const toHead = head.matrixWorld.clone().invert().multiply(skin.matrixWorld);
  const pts: THREE.Vector3[] = [];
  const vertex = (i: number) =>
    (pts[i] ??= skin.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(toHead));
  const faces: THREE.Triangle[] = [];
  for (let i = 0; i < faceIndex.count; i += 3) {
    const a = vertex(faceIndex.getX(i)),
      b = vertex(faceIndex.getX(i + 1)),
      c = vertex(faceIndex.getX(i + 2));
    if (
      Math.max(a.z, b.z, c.z) > 0.09 &&
      Math.max(a.y, b.y, c.y) > low &&
      Math.min(a.y, b.y, c.y) < high
    )
      faces.push(new THREE.Triangle(a, b, c));
  }
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
  const hit = new THREE.Vector3();
  return (x: number, y: number) => {
    ray.origin.set(x, y, 0.3);
    let z = -Infinity;
    for (const tri of faces)
      if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, hit)) z = Math.max(z, hit.z);
    return z;
  };
}

/** The source is a separate, single-joint solid shared by the masculine rigs. Two
 * tapered lobes in that same draw keep its 120 triangles. Outer fibres meet
 * the cheeks and stay above the corners of the full smile. */
export function fitMoustache(
  mesh: THREE.SkinnedMesh,
  head: THREE.Object3D,
  skin: THREE.SkinnedMesh,
  cut: WorkerAppearance['moustache'] = 'natural'
) {
  const g = mesh.geometry,
    joint = mesh.skeleton.bones.indexOf(head as THREE.Bone);
  const { position, skinIndex, skinWeight } = g.attributes;
  if (
    mesh.skeleton !== skin.skeleton ||
    !skin.geometry.index ||
    joint < 0 ||
    joint > 255 ||
    g.index?.count !== 360 ||
    position?.count !== 248 ||
    !skinIndex ||
    !skinWeight ||
    Object.keys(g.morphAttributes).length
  )
    return null;
  const frame = headFrame(mesh, head);
  if (!frame || Math.abs(frame.determinant()) < 1e-10) return null;
  const pt = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    pt.fromBufferAttribute(position, i).applyMatrix4(frame);
    if (
      skinIndex.getX(i) !== joint ||
      skinWeight.getX(i) !== 1 ||
      !(Math.abs(pt.x) < 0.041 && pt.y > 0.026 && pt.y < 0.055 && pt.z > 0.1 && pt.z < 0.124)
    )
      return null;
  }
  if (cut === 'clean') return 'clean';
  const depth = skinDepth(skin, head, 0.026, 0.054);
  // Half-section from the part to the tip: horizontal travel, low and high
  // edge, in mm. The short sweep turns up just beyond the mouth corner.
  const stations =
    cut === 'swept'
      ? [
          [0.2, 41, 41],
          [1.8, 35, 47],
          [7, 31, 50],
          [15, 28, 48],
          [25, 29, 41],
          [33, 30, 38],
          [38, 36, 40],
          [41, 43, 43],
        ]
      : cut === 'neat'
        ? [
            [0.4, 41, 41],
            [1.5, 37, 44],
            [5, 35, 47],
            [12, 34, 47],
            [18, 33, 45],
            [25, 32, 41],
            [30, 33, 37],
            [33, 34, 34],
          ]
        : [
            [0.2, 41, 41],
            [1.6, 33, 49],
            [6.5, 30, 52],
            [14, 29, 52],
            [22, 29, 49],
            [30, 29, 43],
            [35, 29, 36],
            [39, 29, 29],
          ];
  const pos: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    joints: number[] = [],
    weights: number[] = [];
  const section = [
    [-1, -0.15],
    [-0.7, 0.77],
    [0.045, 1],
    [0.79, 0.7],
    [1, -0.15],
  ];
  for (const sign of [-1, 1]) {
    const start = pos.length / 3;
    const tri = (a: number, b: number, c: number) =>
      sign > 0 ? indices.push(a, b, c) : indices.push(a, c, b);
    for (const [i, [x, low, high]] of stations.entries()) {
      const end = i === 0 || i === stations.length - 1;
      const base = pos.length / 3;
      for (const [rise, full] of end ? [[0, -1]] : section) {
        const u = x / stations[7][0],
          height = high - low;
        const xx = 0.001 * (0.4 + sign * x),
          yy = 0.0005 * (high + low + rise * height) + 0.00065 * sign * u * u;
        const z = depth(xx, yy);
        if (!(z > 0.09 && z < 0.119)) return null;
        const reach = full < 0 ? -0.00155 : full * (0.001 + height * 0.00031);
        pos.push(xx, yy, z + reach);
        uv.push(2 + u, rise * 0.44 + 0.5);
        joints.push(joint, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
      if (!i) continue;
      for (let j = 0; j < 5; j++) {
        const k = (j + 1) % 5;
        if (i === 1) tri(start, base + j, base + k);
        else if (end) tri(base - 5 + j, base, base - 5 + k);
        else {
          tri(base - 5 + j, base + j, base - 5 + k);
          tri(base - 5 + k, base + j, base + k);
        }
      }
    }
  }
  const result = new THREE.BufferGeometry().setIndex(indices);
  result.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  result.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  result.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(joints, 4));
  result.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  result.computeVertexNormals();
  result.applyMatrix4(frame.invert());
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

/** Use the two existing private brow islands as swept, tapered strokes. The
 * original blocks stand up to 16 mm off the face and read as sharp chevrons.
 * Project onto the actual skin before expression capture. Same joint, index
 * count, material and draw; never move the scalp on a helmeted head. */
export function taperBrows(
  mesh: THREE.SkinnedMesh,
  head: THREE.Object3D,
  body: WorkerBodyType,
  skin: THREE.SkinnedMesh
) {
  const frame = headFrame(mesh, head),
    g = mesh.geometry;
  const islands = g.userData.workerBrowIslands as number[][] | undefined;
  const feminine = body === 'feminine';
  const spans = feminine ? 10 : 6;
  const faceIndex = skin.geometry.index;
  if (
    !frame ||
    !g.index ||
    !faceIndex ||
    islands?.length !== 2 ||
    !islands.every((ids) => ids.length === spans * 4)
  )
    return;
  const back = frame.clone().invert(),
    toNormal = new THREE.Matrix3().getNormalMatrix(back);
  const p = g.getAttribute('position');
  const depth = skinDepth(skin, head, 0.11, 0.135);
  const hit = new THREE.Vector3();
  const positions: THREE.Vector3[] = [],
    normals: THREE.Vector3[] = [];
  const index = g.index.array.slice();
  for (const ids of islands) {
    const side = Math.sign(hit.fromBufferAttribute(p, ids[0]).applyMatrix4(frame).x);
    const offsets = [];
    for (let i = 0; i < index.length; i += 3) if (ids.includes(index[i])) offsets.push(i);
    if (!side || offsets.length !== 2 * spans) return;
    for (let j = 0; j <= spans; j++) {
      const t = j / spans;
      const x = side * (0.0185 + 0.043 * t);
      const arch = Math.sin(Math.PI * t);
      const y =
        (feminine ? 0.1187 : 0.1238) +
        (feminine ? 0.00385 : 0.00255) * arch -
        0.0034 * t ** 4 +
        side * 0.00073 * arch;
      const width =
        (feminine ? 0.00235 : 0.0032) *
        (1 - 0.94 * t * t) *
        (0.72 + 0.28 * THREE.MathUtils.smoothstep(t, 0, 0.24));
      for (const k of [0, 1]) {
        const id = ids[2 * j + k];
        const yy = y + (k ? width : -width);
        const z = depth(x, yy);
        if (z < 0.09 || z > 0.135) return;
        positions[id] = new THREE.Vector3(x, yy, z + 0.00128).applyMatrix4(back);
        normals[id] = new THREE.Vector3(side * (0.13 + 0.22 * t), k ? 0.09 : -0.53, 1)
          .applyMatrix3(toNormal)
          .normalize();
      }
      if (j === spans) continue;
      const [a, b, c, d] = ids.slice(2 * j, 2 * j + 4);
      index.set(side > 0 ? [a, c, b] : [a, b, c], offsets[j * 2]);
      index.set(side > 0 ? [c, d, b] : [c, b, d], offsets[j * 2 + 1]);
    }
  }
  // The GLB interleaves the scalp's skin bindings with these two streams.
  // Split only the attributes we edit, leaving the binding buffers byte-exact.
  const writable = (name: 'position' | 'normal') => {
    const source = g.getAttribute(name);
    if (!(source instanceof THREE.InterleavedBufferAttribute)) return source;
    const data = new Float32Array(source.count * 3);
    for (let i = 0; i < source.count; i++) hit.fromBufferAttribute(source, i).toArray(data, i * 3);
    const attribute = new THREE.BufferAttribute(data, 3).setUsage(source.data.usage);
    g.setAttribute(name, attribute);
    return attribute;
  };
  const position = writable('position'),
    normal = writable('normal');
  positions.forEach((v, i) => {
    const n = normals[i];
    position.setXYZ(i, v.x, v.y, v.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  });
  g.index.array.set(index);
}

/** Complete the silhouette of the two validated, bare civilian heads. The
 * helmet and ear defenders still fit the exact delivered ears. Work on the
 * private, already closed skin, so both LODs use the same joint and draw. */
export function fitEars(mesh: THREE.SkinnedMesh, head: THREE.Object3D, body: WorkerBodyType) {
  const frame = headFrame(mesh, head),
    g = mesh.geometry,
    index = g.index;
  if (!frame || !index || !g.userData.workerScalpClosure || !g.hasAttribute('color')) return;
  const joint = mesh.skeleton.bones.indexOf(head as THREE.Bone);
  const wide = body === 'masculine';
  const p: number[] = [],
    tint: number[] = [],
    faces: number[] = [];
  // Radius, outward reach in mm and reflected light in the concha. Follow
  // the temple inwards below the cheekbone. The larger export has its own
  // projecting ear tip: keep that inside the fold, including at the lobe.
  const profile = [
    [0.68, 71, 0.62],
    [1, 97, 0.87],
    [0.91, 108.5, 1.03],
    [0.77, 110.5, 1.12],
    [0.55, 109.4, 0.81],
    [0.38, 110, 1.0],
  ];
  const segments = 12;
  const y = wide ? 96 : 90;
  const z = wide ? 38 : 36;
  const seat = wide ? 1.9 : 8;
  for (const side of [-1, 1]) {
    const triangle = (a: number, b: number, c: number) =>
      faces.push(a, side > 0 ? b : c, side > 0 ? c : b);
    for (const [row, [radius, reach, light]] of profile.entries()) {
      const first = p.length / 3;
      for (let k = 0; k < segments; k++) {
        const angle = (k * 2 * Math.PI) / segments;
        const height = radius * Math.cos(angle);
        const front = radius * Math.sin(angle) * (1 + height * 0.24);
        const lobe = Math.min(0, height);
        const turn = 4 * height - 6.25 * front - 9 * lobe * lobe;
        p.push(
          side * (reach - seat + turn) * 0.001,
          (y + (wide ? 32 : 29) * height) * 0.001,
          (z + 16 * front - 4 * height) * 0.001
        );
        // The skin shader already adds reflected warmth across both ears.
        tint.push(light, light * 0.98, light * 0.97);
        if (!row) continue;
        const a = first + k,
          b = first + ((k + 1) % segments);
        triangle(a - segments, b - segments, a);
        triangle(a, b - segments, b);
      }
    }
    const center = p.length / 3,
      first = center - segments;
    p.push(side * (104 - seat) * 0.001, (y - 1) * 0.001, (z + 1) * 0.001);
    tint.push(0.58, 0.38, 0.34);
    for (let k = 0; k < segments; k++) triangle(first + k, first + ((k + 1) % segments), center);
  }
  const ears = new THREE.BufferGeometry().setIndex(faces);
  ears.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  ears.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  ears.computeVertexNormals();
  ears.applyMatrix4(frame.invert());
  const count = g.attributes.position.count,
    extra = p.length / 3;
  for (const [name, source] of Object.entries(g.attributes)) {
    const attr = source as THREE.BufferAttribute;
    const ArrayType = attr.array.constructor as { new (n: number): THREE.TypedArray };
    const array = new ArrayType((count + extra) * attr.itemSize);
    array.set(attr.array);
    const extended = new THREE.BufferAttribute(array, attr.itemSize, attr.normalized).setUsage(
      attr.usage
    );
    extended.name = attr.name;
    extended.gpuType = attr.gpuType;
    const add = ears.getAttribute(name);
    for (let i = 0; i < extra; i++) {
      if (add) extended.setXYZ(count + i, add.getX(i), add.getY(i), add.getZ(i));
      else if (name === 'skinIndex') extended.setX(count + i, joint);
      else if (name === 'skinWeight') extended.setX(count + i, 1);
    }
    g.setAttribute(name, extended);
  }
  g.setIndex([...index.array, ...faces.map((i) => count + i)]);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  ears.dispose();
}

// Work on the actor's private soft skin before fitting the expression.
// The same continuous warp applies at both sides of every split. Preserve
// the entire hairline, neck seam, pupil beds, ears and their PPE clearances.
export function shapeCheeks(g: THREE.BufferGeometry, frame: THREE.Matrix4) {
  const pos = g.getAttribute('position'),
    nor = g.getAttribute('normal');
  const point = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    field = new THREE.Vector3(),
    bridge = new THREE.Vector3();
  const back = frame.clone().invert(),
    nIn = new THREE.Matrix3().getNormalMatrix(frame),
    nOut = new THREE.Matrix3().getNormalMatrix(back);
  for (let i = 0; i < pos.count; i++) {
    point.fromBufferAttribute(pos, i).applyMatrix4(frame);
    const { x, y, z } = point;
    const face =
      THREE.MathUtils.smoothstep(z, 0.018, 0.082) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.075, 0.091)) *
      THREE.MathUtils.smoothstep(y, -0.039, -0.007) *
      (1 - THREE.MathUtils.smoothstep(y, 0.123, 0.162));
    if (face === 0) continue;
    const cheek =
      face *
      // The temple joins the separate hair mesh as far forward as z=.06432.
      THREE.MathUtils.smoothstep(z, 0.068, 0.096) *
      THREE.MathUtils.smoothstep(Math.abs(x), 0.019, 0.046) *
      (1 - THREE.MathUtils.smoothstep(y, 0.053, 0.086));
    const jaw =
      THREE.MathUtils.smoothstep(z, 0.068, 0.093) *
      (1 - THREE.MathUtils.smoothstep(y, -0.006, 0.024)) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.021, 0.041));
    const tip =
      THREE.MathUtils.smoothstep(z, 0.111, 0.129) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.014, 0.019)) *
      THREE.MathUtils.smoothstep(y, 0.028, 0.045) *
      (1 - THREE.MathUtils.smoothstep(y, 0.074, 0.109));
    if (cheek + jaw + tip > 0) {
      // A little width either side of the chin; round off its lowest point.
      point.x += cheek * 0.0064 * Math.sign(x) + x * (0.2 * jaw - 0.16 * tip);
      point.y += 0.005 * jaw + 0.0059 * tip;
      // Raise the cheekbone with a softer hollow below the apple.
      const apple = THREE.MathUtils.smoothstep(y, 0.025, 0.059);
      const hollow = 1 - THREE.MathUtils.smoothstep(Math.abs(y - 0.014), 0.002, 0.028);
      point.z += cheek * (0.0037 + 0.0031 * apple - 0.0022 * hollow) - 0.0061 * tip;
      point.x += Math.sign(x) * cheek * (0.0018 * apple - 0.0026 * hollow);
      point.applyMatrix4(back);
      pos.setXYZ(i, point.x, point.y, point.z);
    }
    // Form a continuous cheek plane under the eye. Preserve the small,
    // directional facets at the bridge and under the tip of the nose.
    normal.fromBufferAttribute(nor, i).applyMatrix3(nIn).normalize();
    field.set(x / 0.086, (y - 0.084) / 0.114, (z - 0.016) / 0.108).normalize();
    const nose =
      THREE.MathUtils.smoothstep(z, 0.112, 0.129) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.011, 0.022));
    const keepRim = THREE.MathUtils.smoothstep(normal.dot(field), -0.36, 0.52);
    // Bind splits on the nose can carry two normals over 75 degrees apart.
    // Give the whole ridge one rounded cross-section and turn the tip under.
    bridge.set(x / 0.012, Math.max(-1, Math.min(0.13, (y - 0.061) / 0.013)), 0.81).normalize();
    const ridge =
      THREE.MathUtils.smoothstep(z, 0.106, 0.121) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.013, 0.024)) *
      THREE.MathUtils.smoothstep(y, 0.03, 0.047) *
      (1 - THREE.MathUtils.smoothstep(y, 0.105, 0.13));
    normal
      .lerp(field, face * (0.88 - 0.54 * nose) * keepRim)
      .lerp(bridge, ridge * 0.8)
      .normalize()
      .applyMatrix3(nOut)
      .normalize();
    nor.setXYZ(i, normal.x, normal.y, normal.z);
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
}

/** Fit the exported paired cuboids to the cheek plane, before collecting
 * blink targets. Measure the whole eye first: partial/unknown rigs stay as
 * authored. Four front corners remain planar and orthogonal for pupil travel.
 */
export function fitEyes(mesh: THREE.Mesh, head: THREE.Object3D | undefined, body: WorkerBodyType) {
  const g = mesh.geometry,
    pos = g.getAttribute('position');
  const frame = headFrame(mesh, head);
  if (!frame || !pos || pos.count !== 48) return null;
  const back = frame.clone().invert(),
    p = new THREE.Vector3();
  const eyeY = body === 'masculine' ? 0.108 : 0.103;
  const eyeZ = body === 'masculine' ? 0.1117 : 0.1142;
  const target = new Float32Array(pos.count * 3);
  const corners = new Set<number>();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(frame);
    const x = Math.abs(p.x),
      s = Math.sign(p.x);
    if (!(x > 0.029 && x < 0.062 && p.z > 0.084 && p.z < 0.12 && Math.abs(p.y - eyeY) < 0.016))
      return null;
    const outside = x > 0.0475,
      high = p.y > eyeY,
      front = p.z > 0.101;
    corners.add((s > 0 ? 8 : 0) + (high ? 4 : 0) + (outside ? 2 : 0) + (front ? 1 : 0));
    const right = (outside ? 1 : -1) * 0.01404,
      rise = (high ? 1 : -1) * 0.01078;
    const depth = front ? 0 : -0.0105;
    p.set(
      s * (0.0398 + right + 0.056 * rise + 0.28 * depth),
      eyeY + rise - 0.2 * depth,
      eyeZ - 0.28 * right + 0.2 * rise + depth
    )
      .applyMatrix4(back)
      .toArray(target, i * 3);
  }
  if (corners.size !== 16) return null;
  const result = g.clone();
  result.setAttribute('position', new THREE.BufferAttribute(target, 3));
  result.computeVertexNormals();
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

/** Rest-space pigment and occlusion on the face alone. The skin finish,
 * direct shadows and wet/dry collection keep their ordinary lighting path. */
export function portraitSkin(
  material: THREE.MeshPhysicalMaterial,
  frame: THREE.Matrix4,
  body: WorkerBodyType,
  saloon = false,
  /** Bald with nothing on top (A11): no hat or fringe shades the brow. */
  bare = false
) {
  // The coach already solves its own window transmission and the three
  // opal shades. The open-sky return would multiply that same light a
  // second time on the head, but not on the neck, hands or eyelids.
  const key =
    (saloon ? 'millos-portrait-saloon-v1_relief2' : 'millos-portrait-v5_relief2') +
    (bare ? '_bare' : '');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.portraitFrame = { value: frame };
    shader.uniforms.portraitEye = { value: body === 'masculine' ? 0.108 : 0.103 };
    shader.uniforms.uArtA3 = artTerm('A3');
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mat4 portraitFrame;
varying vec3 vPortrait;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vPortrait=(portraitFrame*vec4(position,1.)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
#define MILLOS_PORTRAIT
varying vec3 vPortrait;
uniform float portraitEye;
uniform float uArtA3;
float portraitSoft(vec2 d) {
  float t=saturate(1.-dot(d,d));
  return t*t;
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// A cool soft shadow under the fringe and jaw, a rose return at the
// cheeks, ear tips and nose. All extents here are measured in Head metres.
vec3 faceP=vec3(abs(vPortrait.x),vPortrait.yz);
float maskP=smoothstep(.016,.082,faceP.z);
float cheekP=portraitSoft((faceP.xy-vec2(.055,.069))/vec2(.044,.034));
float orbitP=portraitSoft((faceP.xy-vec2(.048,portraitEye+.005))/vec2(.036,.03));
float noseP=smoothstep(.107,.126,faceP.z)*portraitSoft((faceP.xy-vec2(0.,.061))/vec2(.024,.029));
float earP=smoothstep(.078,.1,faceP.x)*(1.-smoothstep(.07,.13,faceP.y));
float blushP=maskP*(.585*cheekP+.69*noseP)+.68*earP;
float templeP=smoothstep(.062,.093,faceP.x)*(1.-earP);
float underP=1.-smoothstep(-.028,.019,faceP.y);
float mouthY=portraitEye > .105 ? .018 : .024;
// Two soft lobes above a turned lower lip. The dark mouth itself is a
// moving mesh; these are broad planes either side of its neutral line.
float lipX=faceP.x/.027;
float lipY=faceP.y-mouthY-.002*lipX*lipX;
float cupidP=portraitSoft(vec2((faceP.x-.006)/.021,(lipY-.0024)/.006));
float lowerP=portraitSoft(vec2(lipX,(lipY+.0036)/.0056));
float lipP=maskP*max(cupidP,lowerP);
float chinP=maskP*portraitSoft(vec2(faceP.x/.020,(lipY+.010)/.005));
float brimP=${bare ? '0.' : 'smoothstep(.11,.171,faceP.y)'};
float shadeP=max(max(.23*templeP,.41*brimP), max(.42*underP,.46*orbitP*maskP))+.18*chinP;
diffuseColor.rgb *= (1.-shadeP*vec3(1.,.97,.86)) *
 (1.+blushP*vec3(.072,-.103,-.034)+lipP*vec3(.038,-.48,-.23));
diffuseColor.rgb *= 1.+maskP*(.11*lowerP-.18*cupidP);
float socketX=(faceP.x-.0398)/.019;
float lidY=faceP.y-portraitEye;
float rimP=portraitSoft(vec2(socketX,(lidY+.011-.004*socketX*socketX)/.0048));
float lowP=portraitSoft(vec2(socketX,(lidY+.015-.004*socketX*socketX)/.003));
float creaseP=portraitSoft(vec2(socketX,(lidY-.012+.003*socketX*socketX)/.0028));
float smallP=1.-smoothstep(.0015,.0045,fwidth(faceP.x));
diffuseColor.rgb *= 1.+(vec3(.127,.105,.087)*lowP-vec3(.16,.205,.21)*(rimP+.85*creaseP))*maskP*smallP;
float tipY=portraitEye > .105 ? .063 : .055;
float tipP=portraitSoft((faceP.xy-vec2(.0064,tipY))/vec2(.0046,.0024));
float flankP=portraitSoft((faceP.xy-vec2(.011,tipY+.011))/vec2(.0095,.025));
diffuseColor.rgb *= 1.-(.46*tipP+.155*flankP)*smoothstep(.107,.121,faceP.z);
float bridgeP=portraitSoft((faceP.xy-vec2(.001,tipY+.009))/vec2(.0068,.028));
// The side wall of the nose turns into the cheek above a narrow
// philtrum. Keep the value changes restrained on darker pigments.
float grooveP=portraitSoft((faceP.xy-vec2(.0,mouthY+.012))/vec2(.004,.011));
float wingP=portraitSoft((faceP.xy-vec2(.013,tipY+.001))/vec2(.004,.005));
float cheekboneP=portraitSoft((faceP.xy-vec2(.058,portraitEye-.025))/vec2(.031,.015));
float hollowP=portraitSoft((faceP.xy-vec2(.063,portraitEye-.055))/vec2(.027,.022));
float smileFold=portraitSoft(vec2((faceP.x-.023+.38*(faceP.y-mouthY-.012))/.005,
                                  (faceP.y-mouthY-.016)/.022));
diffuseColor.rgb *= 1.+maskP*(.17*bridgeP+.18*cheekboneP-.24*hollowP
  -smallP*(.16*grooveP+.24*wingP+.13*smileFold));
${
  saloon
    ? `// Warm cartilage, the arch of the cheek and the lower lip.
// All are pigment, shaded by the same light as the rider's hands.
float rimHeat=maskP*(.46*cheekP+.28*noseP+.36*lipP)+.34*earP;
diffuseColor.rgb *= 1.+vec3(.06,-.09,-.02)*rimHeat;
float hatShade=smoothstep(portraitEye-.033,portraitEye+.059,faceP.y);
diffuseColor.rgb *= 1.-${bare ? '0.' : '.14'}*hatShade*(.47+.53*maskP);`
    : `// Soft tissue picks up cool bounced light in the shadow of the brow.
// ART A3: goes when A3 is on for good. A face keeps the pigment of its neck.
diffuseColor.rgb *= mix(vec3(1.),vec3(.95,1.075,1.13),maskP*(1.-uArtA3));`
}`
      )
      .replace(
        '#include <lights_fragment_end>',
        saloon
          ? `#include <lights_fragment_end>
// A soft reflection on the raised planes only. Sample the incident
// field, never the already tinted face. Zero incident light stays black.
vec3 portraitN=normal * mat3(viewMatrix);
float cheekTurnP=saturate(.48+.61*portraitN.y+.22*portraitN.x);
vec3 glassP=min(irradiance+.23*iblIrradiance,vec3(2.2));
float dewP=maskP*(.39*cheekboneP+.52*bridgeP+.33*lowerP+.36*noseP);
reflectedLight.indirectSpecular+=glassP*vec3(.017,.021,.024)*
  (.16+.84*cheekTurnP)*(.29*maskP+dewP)*(1.-underP);`
          : `#include <lights_fragment_end>
// Broad soft return from the sky, with a little light through thin edges.
// It scales incident light; a dark room cannot acquire luminous faces.
vec3 portraitN=normal * mat3(viewMatrix);
float planeP=smoothstep(-.67,.67,portraitN.y+.42*portraitN.x-.25*portraitN.z);
float profileP=1.-saturate(dot(normal,geometryViewDir));
float dimP=1.-smoothstep(.025,.41,dot(reflectedLight.directDiffuse,vec3(.23,.67,.1)));
// The shared skin finish already scatters warm light at the rim.
// Keep the second, wider return sky-coloured rather than doubling red.
vec3 returnP=mix(vec3(.12,.36,.49),vec3(.79,1.38,1.75),planeP)
 +profileP*profileP*vec3(.35,.74,.96);
// ART A3: a face in shade is the colour of its owner's hands. The return above
// multiplied green and blue by up to 3.1 and 3.7 and red by 2.1, on the head
// alone. Its red share stays, for every channel alike.
returnP=mix(returnP,vec3(returnP.r),uArtA3);
reflectedLight.indirectDiffuse*=1.+returnP*dimP*(1.-.6*underP);
// The soft highlight under the eye and at the nose is incident light,
// separate from the worker's pigment. It disappears with the room light.
vec3 bounceP=min(irradiance+.23*iblIrradiance,vec3(2.4));
float catchP=planeP*planeP*(1.-underP)*(.49-.48*shadeP+
  maskP*(.49*cheekboneP+.36*lowerP+.38*bridgeP)+.74*noseP);
reflectedLight.indirectSpecular+=bounceP*mix(vec3(.015,.018,.021),vec3(.018),uArtA3)*catchP*dimP;`
      );
    // Taut skin over a bare crown is smoother than a cheek, and catches a soft light.
    if (bare)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor=mix(roughnessFactor,.43,smoothstep(.15,.215,vPortrait.y));`
      );
  };
  material.customProgramCacheKey = () => key;
  return composeWorldSurface(material, 'skin', { cacheKey: key });
}

/** The light a face returns to itself in shade (A3): the red share of the portrait's
 * sky return, for every channel alike, so it lifts the pigment and never tints it. */
const FACE_RETURN = `
vec3 partN=normal * mat3(viewMatrix);
float partUp=smoothstep(-.67,.67,partN.y+.42*partN.x-.25*partN.z);
float partShade=1.-smoothstep(.025,.41,dot(reflectedLight.directDiffuse,vec3(.23,.67,.1)));
reflectedLight.indirectDiffuse*=1.+mix(.12,.79,partUp)*partShade;`;

/** Lids and lips, which are meshes of their own, in the finish and light of the
 * face they grow from. A saloon has no such return (see `portraitSkin`). */
export function facePart(saloon = false): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.62,
    envMapIntensity: 0.85,
    sheen: 0.18,
    sheenColor: '#ff9d7d',
    sheenRoughness: 0.72,
  });
  if (saloon) return applyWorldSurface(material, 'skin');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uArtA3 = artTerm('A3');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
#define MILLOS_PORTRAIT
uniform float uArtA3;`
      )
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${FACE_RETURN}`);
  };
  material.customProgramCacheKey = () => 'millos-face-part-v1';
  return composeWorldSurface(material, 'skin', { cacheKey: 'millos-face-part-v1' });
}

/** The strands of hair that has roots (endPeople): four widths, 20 to 1.8 mm, each gone
 * before it can shimmer. `vComb.y` counts 43 mm across the locks and `vComb.x` is 12 at the root. */
const STRANDS = `
vec4 strandPhase(){
  float along=vComb.x-12.;
  return vec4(13.5,31.,67.,150.)*vComb.y+vec4(.9,1.3,1.7,2.1)*sin(along*vec4(1.9,2.6,3.4,4.1)+vComb.y*vec4(1.7,2.9,4.3,3.1));
}
vec4 strandSeen(){
  return 1.-smoothstep(vec4(.12,.05,.024,.011),vec4(.3,.13,.065,.028),vec4(fwidth(vComb.y)));
}`;
/** The strands' pigment. No strand is cut away: the depth of the whole shell is drawn
 * first, so a discarded pixel leaves a black hole and not the skin behind it. */
const PIGMENT = `
if(vComb.x>11.) diffuseColor.rgb*=1.+dot(sin(strandPhase())*strandSeen(),vec4(.09,.09,.08,.06));`;
/** Each lock is round, so the light breaks from one to the next. */
const ROUND_LOCKS = `
if(vComb.x>11.){
  vec4 slope=cos(strandPhase())*strandSeen()*vec4(.0081,.0093,.0080,.0052);
  float rise=dot(slope,vec4(1.));
  vec3 alongX=dFdx(-vViewPosition),alongY=dFdy(-vViewPosition);
  vec3 r1=cross(alongY,normal),r2=cross(normal,alongX);
  float area=dot(alongX,r1);
  vec3 bent=abs(area)*normal-sign(area)*rise*(dFdx(vComb.y)*r1+dFdy(vComb.y)*r2);
  if(abs(area)>.05*length(alongX)*length(alongY)) normal=normalize(bent);
}`;

/** A broad satin band across curved locks. The finer breakup is anchored to
 * the head, fades before it can shimmer, and borrows the incident irradiance
 * so dark hair can catch the window without glowing on a night shift. */
export function groomHair(material: THREE.MeshStandardMaterial, frame?: THREE.Matrix4) {
  const rest = frame ?? new THREE.Matrix4();
  // ART endPeople: one bright band ran unbroken over the crown and as good as doubled the
  // light on white hair. It is a third as strong now, and breaks from lock to lock. The old
  // band goes when endPeople is on for good.
  const soft = endPeople('hair');
  const key = soft ? 'millos-locks-v5' : 'millos-locks-v4';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.groomFrame = { value: rest };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mat4 groomFrame;
varying vec3 vLock;
varying vec2 vComb;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vLock = (groomFrame*vec4(position,1.)).xyz;
vComb = uv;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vLock;
varying vec2 vComb;${soft ? STRANDS : ''}`
      )
      .replace('#include <color_fragment>', `#include <color_fragment>${soft ? PIGMENT : ''}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>${soft ? ROUND_LOCKS : ''}`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{
vec3 groomN = normal * mat3(viewMatrix);
// The swept ribbons carry their grain along the curve, including at the
// hooked tips. The cap and original unwrapped PPE hair follow the crown.
// Keep a continuous angular phase across the nape with integer harmonics.
vec2 pole = vLock.xz - vec2(0.,.01);
float angle = dot(pole,pole) > .000001 ? atan(pole.x,pole.y) : 0.;
float drift = angle + vLock.y*(.47 + 1.43*sin(angle)) + .036*sin(vLock.y*23.+angle);
float alongLock = vComb.x-2.;
float strand = vComb.x>1.5 ?
    .043*(vComb.y+.055*sin(alongLock*5.+vComb.y*2.2)) :
    .1*drift;
float spread = fwidth(strand);
float chunk = .12*sin(strand*280.)+.07*sin(strand*470.+.7);
float curve = 1.-smoothstep(.0017,.008,spread);
float fine = 1.-smoothstep(.00045,.0026,spread);
float fibre = .16*sin(strand*1680.+.65*sin(strand*690.))+.13*sin(strand*920.+1.3);
float ridge = sin(strand*183.+.53*sin(strand*71.));
float silk = 1.+curve*(chunk+.145*ridge)+fine*fibre;
float atSide=smoothstep(.05,.084,abs(vLock.x));
float edge = 1.-saturate(dot(normal,geometryViewDir));
float crest = 1.-smoothstep(.05,.56,abs(groomN.y-.39+.36*groomN.x));
float skySide = smoothstep(-.71,.52,groomN.y-.34*groomN.x+.25*groomN.z);
float band = (.12+.88*crest+.78*edge*edge)*(.27+.73*skySide)*silk;
reflectedLight.indirectSpecular += min(irradiance+.28*iblIrradiance,vec3(3.))
  * ${soft ? 'mix(vec3(.012,.0115,.011),diffuseColor.rgb,.055)' : 'mix(vec3(.017,.016,.015),diffuseColor.rgb,.19)'}*band;
// A second, broken satin highlight across the larger locks.
float ribbon = 1.-smoothstep(.035,.26,abs(groomN.y-.12*groomN.z+.14*ridge*curve-.56));
reflectedLight.indirectSpecular += min(irradiance+.21*iblIrradiance,vec3(2.))
  * ${soft ? 'vec3(.012,.011,.009)' : 'vec3(.035,.029,.022)'}*ribbon*skySide*(.66+.34*ridge*curve);
float fall=smoothstep(-.009,.093,vLock.y);
float comb=mix(.62,1.13,fall)*(.59+.41*silk);
reflectedLight.indirectDiffuse *= (1.06+.49*skySide)*comb;
reflectedLight.directDiffuse *= mix(1.,comb,atSide*.67);
}`
      );
  };
  material.customProgramCacheKey = () => key;
  // Hair has its own strands above; the shop's cloth is not woven over them.
  return weaveOnlyBelow(composeWorldSurface(material, 'fabric', { cacheKey: key }));
}

/** Paint both halves of the reflective harness in the same bind coordinates.
 * In the two exports a shoulder strip crosses between the jersey and the sewn
 * webbing at different heights. Three rigid bars could pierce both on a bend.
 * The filtered edge resolves to the plain dyed cloth before the far-body swap. */
export function finishWorkerVest(material: THREE.MeshPhysicalMaterial, bodyType: WorkerBodyType) {
  const cut =
    bodyType === 'feminine' ? new THREE.Vector2(1.245, 1.27) : new THREE.Vector2(1.141, 1);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.vestCut = { value: cut };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec2 vestCut;
varying vec3 vVest;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vVest=(position-vec3(0.,vestCut.x,.063))*vestCut.y;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
#define MILLOS_WEAVE_KEEP (1.-vestSilver)
varying vec3 vVest;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float vestSilver;
{
  float side=abs(vVest.x);
  float across=smoothstep(-.07,.078,vVest.z);
  float rail=mix(.099,.089,across)-.008*smoothstep(.17,.38,vVest.y);
  // Two waist bands. Shoulder tape is continuous from front to back.
  float shoulder=max(abs(side-rail)-.019,-vVest.y);
  float belt=abs(abs(vVest.y-.034)-.034)-.015;
  float tape=min(shoulder,belt);
  float pixel=max(.00045,max(fwidth(vVest.x),fwidth(vVest.y)));
  float coverage=1.-smoothstep(.014,.077,pixel);
  float aa=.58*pixel;
  float bound=1.-smoothstep(.004-aa,.004+aa,tape);
  vestSilver=(1.-smoothstep(-aa,aa,tape))*coverage;
  vec3 cloth=diffuseColor.rgb;
  float turn=1.-smoothstep(-.053-aa,-.053+aa,vVest.y);
  float piping=1.-smoothstep(.001-aa,.001+aa,abs(vVest.y+.05));
  cloth=mix(cloth,vec3(.023,.041,.058),.87*turn);
  cloth=mix(cloth,vec3(.85,.64,.29),piping*(1.-smoothstep(.002,.008,pixel)));
  cloth=mix(cloth,vec3(.043,.065,.074),.87*bound);
  vec3 tapeColour=mix(vec3(.47,.58,.65),vec3(.85,.876,.83),smoothstep(-.015,.003,tape));
  // Reflective tape is film, not cloth (A12): a fine diamond press, which goes
  // before it can shimmer, in place of the weave.
  if(uArtA12.y>.5){
    vec2 press=vec2(vVest.x+vVest.z+vVest.y,vVest.x+vVest.z-vVest.y)/.0058;
    vec2 facet=abs(fract(press)-.5);
    float seen=1.-smoothstep(.1,.3,max(fwidth(press.x),fwidth(press.y)));
    float line=smoothstep(.4,.47,max(facet.x,facet.y));
    float tip=.5-facet.x-facet.y;
    tapeColour*=1.+seen*(.16*tip-.2*line);
  }
  diffuseColor.rgb=mix(mix(diffuseColor.rgb,cloth,coverage),tapeColour,vestSilver);
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor=mix(roughnessFactor,.32,vestSilver);`
      );
  };
  material.customProgramCacheKey = () => 'millos-bound-webbing-v1';
  return composeWorldSurface(material, 'fabric', { cacheKey: 'millos-bound-webbing-v1' });
}

/** Tailored to each rig in garment rest space. Keep work shirts distinct from
 * weekend checks and knitted yokes. These dyes never touch the lab whites,
 * high-visibility fabric, safety stripes or a moving arm's skin. */
export function finishShirt(material: THREE.MeshStandardMaterial, appearance: WorkerAppearance) {
  const smaller = appearance.bodyType === 'feminine';
  const variant =
    appearance.hasHardHat || appearance.hatOff
      ? appearance.hasVest
        ? 0
        : -1
      : material.color.g > material.color.r
        ? 1
        : 2;
  // ART endPeople: the check was laid on from the front, so along the top of a sleeve, the
  // side everybody sees of a hanging arm, its lines smeared into scrawls. A sleeve now has
  // its own, along the arm and round it, and the two run into each other over the shoulder. The scrawl goes when endPeople is on
  // for good.
  const sleeved = endPeople('check');
  const key = sleeved ? 'millos-cut-cloth-v3' : 'millos-cut-cloth-v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.shirtFit = {
      value: new THREE.Vector3(smaller ? 1.521 : 1.55, smaller ? 1.09 : 0.95, variant),
    };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 shirtFit;
varying vec3 vShirt;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vShirt=vec3(position.x,shirtFit.x-position.y,position.z-.084)*shirtFit.y;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 shirtFit;
varying vec3 vShirt;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float side=abs(vShirt.x);
  float down=vShirt.y;
  float front=smoothstep(.003,.041,vShirt.z);
  float pixel=clamp(length(fwidth(vShirt)),.0007,.05);
  float detail=1.-smoothstep(.005,.019,pixel);
  float edge=max(pixel*.48,.0007);
  vec3 dye=diffuseColor.rgb;
  vec3 flax=vec3(.86,.683,.391);
  vec3 yarn=mix(dye,vec3(.91,.872,.77),.59);
  float drop=down-.051+.128*side;
  float collar=1.-smoothstep(.004-edge,.004+edge,abs(length(vec2(side,down*1.35))-.073));
  if(shirtFit.z<-.5){
    // The drill shirt is a single garment. The back yoke crosses all
    // three material islands; keep the patch pocket on the free chest.
    vec3 marine=vec3(.022,.046,.061);
    float yoke=down-.083+.24*min(side,.18);
    float line=1.-smoothstep(.002-edge,.002+edge,abs(yoke));
    dye=mix(dye,mix(marine,dye,.24),1.-smoothstep(-edge,edge,yoke));
    dye=mix(dye,flax*.84,line*detail);
    vec2 pocket=vec2(abs(vShirt.x+.063),down-.106);
    float width=pocket.x-.034;
    float flapY=pocket.y-.032+.26*pocket.x;
    float topEdge=max(width,-pocket.y);
    float panel=max(topEdge,pocket.y-.107+.35*pocket.x);
    float cover=front*(1.-smoothstep(-edge,edge,panel));
    float rim=1.-smoothstep(.0009-edge,.0009+edge,abs(panel+.004));
    float shadow=1.-smoothstep(-edge,.009+edge,flapY);
    float fold=1.-smoothstep(-edge,edge,flapY);
    float press=length(vec2(pocket.x,pocket.y-.018));
    float snap=1.-smoothstep(.0044-edge,.0044+edge,press);
    vec3 cloth=dye*(1.13-.46*shadow-.27*rim*detail);
    cloth=mix(cloth,mix(marine,flax,snap*detail),fold);
    dye=mix(dye,cloth,cover);
    collar=0.;
  } else if(shirtFit.z<.5){
    // A darker drill yoke with a narrow contrasting welt, buttoned through.
    float top=1.-smoothstep(-edge,edge,drop);
    dye*=mix(vec3(1.),vec3(.36,.45,.61),top);
    float piping=1.-smoothstep(.0018-edge,.0018+edge,abs(drop));
    dye=mix(dye,flax,piping*.82*detail);
  } else if(shirtFit.z<1.5){
    vec2 woven=vShirt.xy;${
      sleeved
        ? `
    // The arm's own axis at rest, in the shirt's measure.
    float armY=mix(.1045,.081,step(1.,shirtFit.y));
    float round=armY+.0517*atan(down-armY,abs(vShirt.z+.029)+.003);
    woven.y=mix(woven.y,round,smoothstep(.095,.165,side)*(1.-smoothstep(.15,.185,down)));`
        : ''
    }
    vec2 check=abs(fract((woven+vec2(.26,.011))/.065)-.5);
    vec2 bar=1.-smoothstep(vec2(.085),vec2(.174),check);
    vec2 pin=1.-smoothstep(vec2(.013),vec2(.039),abs(check-.323));
    dye*=1.+(.19-.51*(bar.x+bar.y))*detail;
    dye=mix(dye,yarn,.42*max(pin.x,pin.y)*detail);
  } else {
    // Cream chevrons in a broad rust and charcoal Fair Isle band.
    float z=down-.066+.013*cos(17.*side);
    float diamonds=abs(fract(vShirt.x/.039)-.5);
    float band=1.-smoothstep(.028-edge,.028+edge,abs(z));
    float row=abs(abs(z)-.014*diamonds-.004);
    float stitch=1.-smoothstep(.0027-edge,.0027+edge,min(row,abs(abs(z)-.022)));
    dye=mix(dye,mix(vec3(.055,.093,.10),yarn,stitch*detail),band*.88);
  }
  float cutWidth=shirtFit.z < -.5 ? .012:.008;
  float line=abs(side-cutWidth);
  float hem=1.-smoothstep(.0006-edge,.0006+edge,line);
  float stud=length(vec2(side,(fract((down+.008)/.059)-.5)*.059));
  float radius=shirtFit.z < -.5 ? .0044:.0027;
  float buttons=1.-smoothstep(radius-edge,radius+edge,stud);
  float placket=(1.-smoothstep(cutWidth+.001-edge,cutWidth+.001+edge,side))*front*smoothstep(.021,.052,down);
  dye=mix(dye,diffuseColor.rgb*(.77-.33*hem),placket*.94);
  dye=mix(dye,flax,placket*buttons*detail);
  float seamShade=smoothstep(.115,.165,side)*(1.-smoothstep(.161,.206,side));
  diffuseColor.rgb=mix(dye,yarn,collar*.55*detail)*(1.-.31*seamShade);
}`
      );
  };
  material.customProgramCacheKey = () => key;
  return composeWorldSurface(material, 'fabric', { cacheKey: key });
}
