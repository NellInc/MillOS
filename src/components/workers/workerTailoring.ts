import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { artOn } from '../../runtime/artSwitches';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { journeyCollar, journeyHat } from './workerJourney';
import { cutWaistcoat } from './workerWaistcoat';
import { applyWorldSurface, weaveOnlyBelow } from '../../utils/worldSurface';
import { WORKER_EYE_CENTRES } from './SharedWorkerGeometries';
import type { WorkerAppearance } from './workerTypes';

/** A 28 cm fitting is below one row in Meadow's medium buffer. A small
 * hysteresis band keeps its silhouette stable while moving or zooming.
 * Only opt-in accessory mounts are owned here. Their children (in particular
 * a held tool's task visibility) and the animated body are untouched. */
export function createAccessoryDetail() {
  const groups = new Set<THREE.Group>();
  let visible = true;
  return {
    attach(group: THREE.Group | null) {
      if (!group) return;
      groups.add(group);
      group.visible = visible;
      return () => {
        groups.delete(group);
        group.visible = true;
      };
    },
    update(camera: THREE.Camera, centre: THREE.Vector3, rows: number, enabled: boolean) {
      if (!groups.size) return;
      let next = true;
      if (enabled && rows > 0 && (camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
        const v = camera.matrixWorldInverse.elements;
        // Use optical depth, allowing two metres for body, reach and lean.
        const depth = -(v[2] * centre.x + v[6] * centre.y + v[10] * centre.z + v[14]) - 2;
        const pixels = (0.14 * rows * camera.projectionMatrix.elements[5]) / depth;
        next = !(depth > 0 && pixels > 0 && pixels < (visible ? 1 : 1.25));
      }
      if (next === visible) return;
      visible = next;
      for (const group of groups) group.visible = visible;
    },
  };
}

export type Course = [radius: number, height: number, dye: string];

// Turn a section from the underside, over the welt and back inside. The seam
// wraps to column zero, including its normals. Work in millimetres throughout.
function turn(
  plot: PlotGeometry,
  section: Course[],
  place: (r: number, y: number, a: number) => THREE.Vector3Tuple,
  steps = 24
) {
  const p: number[] = [],
    indices: number[] = [],
    rgb: number[] = [],
    uv: number[] = [];
  for (const [row, [radius, height, hex]] of section.entries()) {
    const dye = new THREE.Color(hex);
    for (let j = 0; j < steps; j++) {
      const a = (j * Math.PI * 2) / steps;
      p.push(...place(radius, height, a));
      const light = 1 + 0.055 * Math.cos(5 * a + 0.23 * row) + 0.034 * Math.sin(9 * a);
      rgb.push(dye.r * light, dye.g * light, dye.b * light);
      uv.push(j / steps, row / (section.length - 1));
      const i = row * steps + j,
        next = row * steps + ((j + 1) % steps);
      if (row) indices.push(i - steps, next - steps, i, i, next - steps, next);
    }
  }
  if (section.at(-1)![0] === 1) {
    const first = (section.length - 1) * steps;
    for (let j = 1; j < steps - 1; j++) indices.push(first, first + j, first + j + 1);
  }
  const g = new THREE.BufferGeometry().setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  plot.add(g, '#ffffff');
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
}

export type TurnSection = typeof turn;

// A shallow, bound straw brim. The curly cut underneath is 260 mm high,
// so the crown needs room at the sides as well as over the parting.
function fieldHat(plot: PlotGeometry) {
  turn(
    plot,
    [
      [79, 173, '#613a20'],
      [152, 167, '#955d2c'],
      [203, 161, '#a16937'],
      [208, 161, '#523e2b'],
      [209, 166, '#89603d'],
      [203, 168, '#e9c183'],
      [157, 176, '#deb06b'],
      [151, 178, '#775329'],
      [149, 185, '#1b352e'],
      [147, 207, '#365748'],
      [146, 210, '#af572d'],
      [144, 212, '#f6cd87'],
      [122, 252, '#d5a461'],
      [112, 270, '#e9bd77'],
      [96, 276, '#efc886'],
      [58, 268, '#ca9450'],
      [1, 268, '#bd8346'],
    ],
    (r, y, a) => [
      r * Math.sin(a),
      y + Math.max(0, r - 150) * (0.14 * Math.sin(2 * a) - 0.17 * Math.cos(a)),
      11 + r * Math.cos(a) * 1.04,
    ],
    32
  );
}

// The turned rib lifts at the back so the ponytail leaves underneath it.
// Its ochre stripe and slouch are still visible above the seat backs.
function watchCap(plot: PlotGeometry, artist: boolean) {
  turn(
    plot,
    [
      [85, 157, '#432823'],
      [134, 153, '#633220'],
      [143, 157, '#a95525'],
      [144, 165, '#cd7134'],
      [145, 171, '#fcd587'],
      [144, 178, '#b65926'],
      [142, 192, '#d27a34'],
      [132, 193, '#783520'],
      [131, 210, '#b66027'],
      [114, 249, '#bb6127'],
      [82, 273, '#d57a37'],
      [1, 277, '#b25a2a'],
    ],
    (r, h, t) => {
      const rear = Math.max(0, -Math.cos(t)),
        top = THREE.MathUtils.smoothstep(h, 205, 277);
      const radius = r * (1 + 0.018 * Math.cos(14 * t));
      return [
        radius * Math.sin(t) * (artist ? 1 + 0.31 * Math.sin(Math.PI * top) : 1) -
          (artist ? 43 : 16) * top,
        h +
          (artist ? 24 * Math.sin(t) * top : 0) +
          33 * rear ** 4 * (1 - top) +
          4 * Math.sin(t) * (1 - top),
        13 + radius * Math.cos(t) - 24 * top,
      ];
    },
    28
  );
}

// Keep the peak and the rosette in the head's skinned draw. The front
// edge falls away towards the ears, clear of both spectacle hinges.
function coachHat(plot: PlotGeometry, driver: boolean) {
  const gold = '#ffcb70';
  const navy = '#15273e';
  const wool = driver ? '#264765' : '#992e49';
  const ribbon = driver ? '#101b2d' : '#532139';
  const courses: Course[] = driver
    ? [
        [86, 153, navy],
        [125, 153, ribbon],
        [127, 159, gold],
        [126, 162, ribbon],
        [127, 188, ribbon],
        [139, 202, wool],
        [149, 223, wool],
        [150, 228, gold],
        [144, 232, navy],
        [115, 242, wool],
        [1, 252, wool],
      ]
    : [
        [96, 155, ribbon],
        [158, 153, wool],
        [161, 160, '#e26c67'],
        [139, 175, wool],
        [135, 181, ribbon],
        [134, 202, ribbon],
        [135, 205, gold],
        [134, 209, wool],
        [119, 247, '#b83e50'],
        [84, 275, wool],
        [1, 283, '#ab384e'],
      ];
  turn(
    plot,
    courses,
    (r, h, t) => {
      const x = Math.sin(t),
        z = Math.cos(t);
      const lift = THREE.MathUtils.smoothstep(h, 180, 245);
      return [
        r * x + (driver ? 0 : 19 * lift),
        h +
          (driver ? 16 * z * lift : 12 * x + 10 * Math.max(0, z)) +
          18 * Math.max(0, -z) * (1 - lift),
        9 + r * z + (driver ? 15 : -23) * lift,
      ];
    },
    driver ? 24 : 16
  );
  if (driver) {
    // Curved leather bill and the winged wheel of the coach company.
    plot.add(
      new THREE.SphereGeometry(1, 16, 6).scale(106, 7, 66).rotateX(0.12).translate(0, 155, 109),
      navy
    );
    for (const side of [-1, 1]) {
      plot.beam([side * 12, 201, 145], [side * 41, 211, 140], 5, gold);
      plot.beam([side * 12, 195, 144], [side * 33, 201, 141], 3, gold);
    }
    plot.add(new THREE.TorusGeometry(12, 3, 4, 12).translate(0, 202, 147), gold);
    plot.add(new THREE.SphereGeometry(6, 8, 4).translate(0, 202, 146), gold);
  } else {
    // Silk poppy tucked into the aisle side of the grosgrain band.
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      plot.add(
        new THREE.SphereGeometry(1, 5, 3)
          .scale(12, 19, 6)
          .translate(0, 15, 0)
          .rotateZ(a)
          .rotateY(-1.07)
          .translate(-121, 191, 75),
        i % 2 ? '#ffc393' : '#e7876b'
      );
    }
    plot.add(new THREE.SphereGeometry(11, 6, 3).translate(-128, 191, 79), gold);
  }
}

// Open rims: no glass over the real blink, lash or moving corneal reflection.
function spectacles(plot: PlotGeometry, small: boolean, brass: boolean, poppy: boolean) {
  const ink = brass ? '#88532e' : '#24232b';
  for (const side of [-1, 1]) {
    const rim = new THREE.TorusGeometry(29, 2.85, poppy ? 4 : 5, poppy ? 14 : 20);
    rim
      .scale(1, brass ? 0.89 : 0.79, 1)
      .rotateY(side * 0.14)
      .translate(side * 42, 0, 15);
    plot.add(rim, ink);
    const x = small ? 95 : 104;
    plot.rolled([11, 7, 6], [side * 73, 4, 11], '#c28748', 1.6);
    plot.beam([side * 76, 4, 11], [side * x, 4, -42], 4.9, ink);
    plot.beam([side * x, 4, -42], [side * x, -5, -101], 4.5, ink);
    plot.beam([side * x, -5, -101], [side * (x - 4), -20, -115], 4.5, ink);
    plot.beam([side * 14, 2, 19], [0, 8, 22], 4.4, '#c28748');
    plot.beam([side * 13, -3, 19], [side * 10, -8, 5], 3.4, ink);
  }
}

// A folded kerchief descends into a point over the front of the shirt.
// Its high edge sits under the jaw. The other cut is a short turned rib.
function neckwear(plot: PlotGeometry, a: WorkerAppearance) {
  const small = a.bodyType === 'feminine';
  const point = a.hairStyle === 'medium' || a.workAction === 'bake' || a.hairStyle === 'short';
  const dye =
    a.kerchief ??
    (a.coachRole === 'reader'
      ? '#2a8077'
      : a.coachRole === 'post'
        ? '#d58a32'
        : a.workAction === 'bake'
          ? '#a73333'
          : point
            ? a.hairStyle === 'medium'
              ? '#175857'
              : '#8e3425'
            : a.hairStyle === 'ponytail'
              ? '#b9602a'
              : '#354856');
  const dark = '#282a32',
    light = '#f2cd89';
  turn(
    plot,
    [
      [47, -10, dark],
      [90, -4, dark],
      [96, 0, dye],
      [97, 6, light],
      [96, 10, dye],
      [89, 22, dye],
      [79, 24, dark],
      [88, 28, dye],
      [85, 36, dye],
      [79, 39, light],
      [77, 42, dye],
      [67, 45, dye],
      [34, 34, dark],
    ],
    (r, h, t) => {
      const f = Math.max(0, Math.cos(t)),
        s = Math.sin(t);
      const drop = (1 - h / 46) * (point ? 111 * Math.pow(f, 5) : 34 * f * f);
      const fold = 3.6 * Math.sin(4 * t + h * 0.065) + 2 * Math.cos(7 * t);
      return [
        (r + fold) * s,
        (small ? 1503 : 1523) + h - drop + 7 * s + fold,
        49 + (r + fold) * Math.cos(t) + drop * (small ? 0.53 : 0.44) - (small ? 23 : 17) * f ** 2,
      ];
    },
    a.coachRole === 'post' ? 15 : 24
  );
}

export function civilianSpectacles(a: WorkerAppearance) {
  return a.workAction === 'stocktake' || a.hairStyle === 'medium' || a.hairStyle === 'bald';
}

/** One close fitting on the existing palette. Headwear uses Head coordinates,
 * the collar is worn on Chest. No new animation writes, shell or eye shaders.
 * The two known exports share neck, chest and head rest pivots. */
export function journeyFitting(
  source: THREE.SkinnedMesh,
  a: WorkerAppearance,
  shirt?: readonly THREE.SkinnedMesh[],
  consoleDuty = false
) {
  if (
    a.hasHardHat ||
    a.hatOff ||
    // C16: a coat takes one too, but only where a look asks for it by its dye.
    (a.hasLabCoat && !a.kerchief && !a.hat && !a.bag) ||
    a.hasVest ||
    (a.hasSafetyGlasses && !consoleDuty) ||
    a.hasHearingProtection
  )
    return null;
  const bones = source.skeleton.bones;
  const head = bones.findIndex((b) => b.name === 'Head'),
    chest = bones.findIndex((b) => b.name === 'Chest');
  if (head < 0 || chest < 0 || source.bindMode !== THREE.AttachedBindMode) return null;
  const headRest = source.skeleton.boneInverses[head].clone().invert();
  if (Math.abs(headRest.elements[13] - 1.587) > 0.002) return null;
  const plot = new PlotGeometry();
  if (a.hat) journeyHat(plot, a.hat, turn);
  else if (a.workAction === 'garden') fieldHat(plot);
  else if (a.workAction === 'none' && a.hairStyle === 'ponytail' && a.bodyType === 'masculine')
    watchCap(plot, a.coachRole === 'reader');
  // ART C6: these rims go when C6 is on for good; workerFace.ts fits a pair to each head.
  else if (civilianSpectacles(a) && !a.hasSafetyGlasses && !artOn('C6')) {
    spectacles(
      plot,
      a.bodyType === 'feminine',
      a.hairStyle === 'bald' || a.workAction === 'stocktake',
      a.coachRole === 'post'
    );
    const [x, y, z] = WORKER_EYE_CENTRES[a.bodyType];
    for (const part of plot.parts) part.translate(x * 1000, y * 1000, z * 1000);
  }
  if (a.coachRole === 'driver' || a.coachRole === 'post') coachHat(plot, a.coachRole === 'driver');
  let headCount = 0;
  for (const part of plot.parts) {
    headCount += part.attributes.position.count;
    part.scale(0.001, 0.001, 0.001).applyMatrix4(headRest);
  }
  const start = plot.parts.length;
  if (
    a.workAction !== 'garden' &&
    a.workAction !== 'stocktake' &&
    a.kerchief !== null &&
    (a.kerchief || !a.hasLabCoat)
  )
    neckwear(plot, a);
  // ART C7: this collar goes when C7 is on for good; the one-piece coat has its own.
  if (a.hasLabCoat && a.bag && !artOn('C7')) journeyCollar(plot, a, turn);
  for (let i = start; i < plot.parts.length; i++) plot.parts[i].scale(0.001, 0.001, 0.001);
  // C6: without the old rims, a shopkeeper's waistcoat is all there is.
  const bare = plot.parts.length === 0;
  if (bare && !shirt) return null;
  if (bare) plot.add(new THREE.PlaneGeometry(0.01, 0.01, 1, 1), '#24232b');
  let geometry = plot.finish({ keepIndices: true });
  geometry.applyMatrix4(source.bindMatrix.clone().invert());
  const total = geometry.attributes.position.count;
  const ids = new Uint16Array(total * 4),
    weights = new Float32Array(total * 4);
  for (let i = 0; i < total; i++) {
    ids[4 * i] = i < headCount ? head : chest;
    weights[4 * i] = 1;
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ids, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  // The shirt already lives in rig space. Keep its weights independent of
  // the scarf while sharing the one near fitting, material and palette.
  if (
    shirt &&
    shirt.every((m) => m.skeleton === source.skeleton && m.bindMatrix.equals(source.bindMatrix))
  ) {
    const style =
      (consoleDuty ? (a.bodyType === 'feminine' ? 'reader' : 'driver') : a.coachRole) ??
      (a.workAction === 'stocktake' ? 'merchant' : a.hairStyle === 'medium' ? 'post' : 'reader');
    const jacket = cutWaistcoat(shirt, a.bodyType === 'feminine', style);
    if (jacket) {
      const dressed = mergeGeometries([geometry, jacket]);
      jacket.dispose();
      if (dressed) {
        geometry.dispose();
        geometry = dressed;
        // Cut on the shirt as worn, so the wearer's figure is in it already.
        geometry.userData.cutAsWorn = total;
      }
    }
  }
  const material = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.79,
      metalness: 0,
    }),
    'fabric'
  );
  // Scarf and waistcoat are woven. The hat and spectacles in the same draw are not:
  // they start 80 mm above the head joint, and the collar stops below it.
  weaveOnlyBelow(
    material,
    new THREE.Vector3(0, 1.62, 0).applyMatrix4(source.bindMatrix.clone().invert()).y
  );
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'journey-clothes';
  mesh.bind(source.skeleton, source.bindMatrix);
  mesh.boundingSphere = source.boundingSphere?.clone() ?? null;
  mesh.receiveShadow = true;
  mesh.castShadow = a.workAction === 'garden';
  return mesh;
}

// The hand mesh is continuous with the forearm. Give an industrial glove a
// dipped palm and contrasting knitted cuff without duplicating any fingers.
// Bare palms return a little more light; fingertips and knuckles are warmer.
export function journeyHands(mesh: THREE.SkinnedMesh, a: WorkerAppearance) {
  const g = mesh.geometry;
  const p = g.attributes.position;
  if (p.count !== (a.bodyType === 'masculine' ? 4156 : 4164)) return null;
  const material = mesh.material as THREE.MeshStandardMaterial;
  if (!material.color || material.color.toArray().some((c) => !Number.isFinite(c) || c <= 0))
    return null;
  const colour =
    g.attributes.color ?? new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3);
  if (!g.attributes.color) g.setAttribute('color', colour);
  material.vertexColors = true;
  const original = colour.array.slice();
  const small = a.bodyType === 'feminine';
  const ink = new THREE.Color('#26313c'),
    hide = new THREE.Color('#98603e');
  const binding = new THREE.Color(a.accentColor);
  const skin = material.color,
    dye = new THREE.Color();
  const step = THREE.MathUtils.smoothstep;
  const controlRoughness = material.roughness;
  return (on: boolean) => {
    colour.array.set(original);
    material.roughness = on && a.hasGloves ? 0.76 : controlRoughness;
    if (on)
      for (let i = 0; i < p.count; i++) {
        const x = Math.abs(p.getX(i));
        if (x < 0.46) continue;
        const y = p.getY(i) - (small ? 1.444 : 1.432);
        const z = p.getZ(i) - (small ? 0.092 : 0.086);
        const hand = step(x, 0.54, 0.645);
        const palm = 1 - step(y, -0.016, 0.012);
        const tip = step(x + Math.max(0, z - 0.038) * 1.33, 0.731, 0.813);
        const joint = 1 - step(Math.abs(x - 0.713 + 0.17 * Math.abs(z)), 0, 0.029);
        if (a.hasGloves && !a.hasLabCoat) {
          const cuff = step(x, 0.502, 0.53) * (1 - step(x, 0.561, 0.596));
          const grip = Math.max(palm, tip, step(z, 0.039, 0.078));
          dye
            .copy(ink)
            .lerp(hide, (1 - grip) * hand * (0.69 + 0.31 * joint))
            .lerp(binding, 0.74 * cuff);
          dye.lerp(skin, 1 - step(x, 0.464, 0.51));
          colour.setXYZ(i, dye.r / skin.r, dye.g / skin.g, dye.b / skin.b);
        } else {
          const heat = a.hasGloves ? 0 : hand * (0.64 * joint + 0.85 * tip);
          const light = 1 + hand * (0.13 * palm - 0.17 * joint + 0.12 * tip);
          colour.setXYZ(
            i,
            original[i * 3] * (light + 0.22 * heat),
            original[i * 3 + 1] * (light - 0.115 * heat),
            original[i * 3 + 2] * (light - 0.085 * heat)
          );
        }
      }
    colour.needsUpdate = true;
  };
}

// Head-space portrait studies in mm. Keep the neck seam, eye beds,
// brow rail and scalp untouched, so the same cap or helmet still fits.
// This runs once, *before* fitting whiskers, expressions and the far skin.
export function shapeWorkerLikeness(
  g: THREE.BufferGeometry,
  frame: THREE.Matrix4,
  a: WorkerAppearance
) {
  const { position, normal } = g.attributes;
  const man = a.bodyType === 'masculine';
  if (
    !a.likeness ||
    position?.count !== (man ? 714 : 622) ||
    g.index?.count !== (man ? 1668 : 1506) ||
    normal?.count !== position.count ||
    !(Math.abs(frame.determinant()) >= 1e-10)
  )
    return;
  const [jaw, chin, cheek, tip] = a.likeness;
  if (!a.likeness.every(Number.isFinite)) return;
  const optics = a.hasSafetyGlasses || civilianSpectacles(a);
  const step = THREE.MathUtils.smoothstep;
  function form(x: number, y: number, z: number, q: THREE.Vector3) {
    const s = Math.abs(x);
    const front = step(z, 54, 84) * (1 - step(s, 70, 81));
    const jowl = step(y, -35, -9) * (1 - step(y, 17, 48)) * front;
    const arch = step(y, 8, 48) * (1 - step(y, 54, 79)) * front;
    const nose = optics
      ? 0
      : step(z, 110, 124) * (1 - step(s, 6, 19)) * step(y, 42, 58) * (1 - step(y, 70, 84));
    return q.set(
      x + Math.sign(x) * step(s, 18, 47) * (jowl * jaw + arch * cheek),
      y - chin * jowl * (1 - step(y, -3, 20)) * (1 - step(s, 14, 56)),
      z +
        tip * nose +
        0.28 * cheek * arch * step(s, 34, 59) +
        0.29 * chin * jowl * (1 - step(s, 14, 39))
    );
  }
  const p = new THREE.Vector3(),
    q = new THREE.Vector3(),
    n = new THREE.Vector3();
  const u = new THREE.Vector3(),
    v = new THREE.Vector3(),
    w = new THREE.Vector3();
  const back = frame.clone().invert(),
    normalIn = new THREE.Matrix3().getNormalMatrix(frame),
    normalOut = new THREE.Matrix3().getNormalMatrix(back),
    basis = new THREE.Matrix3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(frame).multiplyScalar(1000);
    const { x, y, z } = p;
    form(x, y, z, q);
    if (p.equals(q)) continue;
    // Inverse transpose of the local deformation, so UV splits retain
    // their original smooth or creased normals even at the jaw corners.
    form(x + 0.05, y, z, u).sub(q);
    form(x, y + 0.05, z, v).sub(q);
    form(x, y, z + 0.05, w).sub(q);
    basis.set(u.x, v.x, w.x, u.y, v.y, w.y, u.z, v.z, w.z).invert().transpose();
    n.fromBufferAttribute(normal, i)
      .applyMatrix3(normalIn)
      .applyMatrix3(basis)
      .applyNormalMatrix(normalOut);
    q.multiplyScalar(0.001).applyMatrix4(back);
    position.setXYZ(i, q.x, q.y, q.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
}

// An individual beard shadow along the jaw, the brow's underside, the
// upper cheek catching the window. All gradients live in the neutral face.
export function journeyFace(g: THREE.BufferGeometry, frame: THREE.Matrix4, a: WorkerAppearance) {
  const { position, color } = g.attributes;
  if (!color) return null;
  const original = color.array.slice(),
    p = new THREE.Vector3();
  const eye = WORKER_EYE_CENTRES[a.bodyType][1];
  const beard =
    a.bodyType === 'feminine' || a.moustache === 'clean' ? 0 : a.moustache === 'neat' ? 0.48 : 0.28;
  const step = THREE.MathUtils.smoothstep;
  return (on: boolean) => {
    color.array.set(original);
    if (on)
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(frame);
        const x = Math.abs(p.x),
          y = p.y;
        const front = step(p.z, 0.008, 0.084);
        const cheek = step(x, 0.014, 0.052) * (1 - step(x, 0.066, 0.096));
        const orbit =
          (1 - step(Math.abs(x - 0.041), 0.013, 0.046)) *
          (1 - step(Math.abs(y - eye - 0.008), 0.001, 0.027));
        const bounce = cheek * (1 - step(Math.abs(y - eye + 0.032), 0.002, 0.032));
        const jaw = (1 - step(y, -0.019 + 0.44 * x, 0.013 + 0.6 * x)) * step(y, -0.068, -0.03);
        const shade = front * (beard * jaw + 0.31 * orbit);
        const light = 1 + front * 0.23 * bounce;
        color.setXYZ(
          i,
          original[i * 3] * (light - 1.09 * shade),
          original[i * 3 + 1] * (light - shade),
          original[i * 3 + 2] * (light - 0.8 * shade)
        );
      }
    color.needsUpdate = true;
  };
}
