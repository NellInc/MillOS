import * as THREE from 'three';
import { createLinearDataTexture } from '../../../utils/textureGenerator';
import {
  BONE,
  CAT_BONES,
  EYE,
  HEAD_SCALE,
  JOINT,
  LID_SINK,
  LID_TURN,
  onHead,
  type CatBone,
} from './catRig';
import { catPainter, earColours, type CatCoat } from './catCoat';
import { atOnce, headDepth, wrapping, type Cut } from './catBody';

/** A small shape fixed to one bone: an ear, an eyelid, the nose. In standing metres. */
interface Part {
  bone: CatBone;
  position: number[];
  colour: number[];
  index: number[];
}
const part = (bone: CatBone): Part => ({ bone, position: [], colour: [], index: [] });

/** A grid of points joined into quads; `flip` turns its face round. */
function sheet(
  into: Part,
  columns: number,
  rows: number,
  at: (u: number, v: number) => readonly [number, number, number],
  colour: (u: number, v: number) => THREE.Color,
  flip = false
) {
  const first = into.position.length / 3;
  for (let r = 0; r <= rows; r += 1)
    for (let c = 0; c <= columns; c += 1) {
      into.position.push(...at(c / columns, r / rows));
      const paint = colour(c / columns, r / rows);
      into.colour.push(paint.r, paint.g, paint.b);
      if (r === rows || c === columns) continue;
      const a = first + r * (columns + 1) + c;
      const b = a + columns + 1;
      if (flip) into.index.push(a, b, a + 1, a + 1, b, b + 1);
      else into.index.push(a, a + 1, b, a + 1, b + 1, b);
    }
}

const _turn = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _colour = new THREE.Color();

/** A soft leaf of an ear: cupped, rounded at the tip, furred behind and at its edge. */
function ear(side: 1 | -1, coat: CatCoat, fine: boolean): Part {
  const out = part(side > 0 ? 'earL' : 'earR');
  const joint = JOINT[out.bone];
  const paint = earColours(coat);
  _turn.makeRotationFromEuler(new THREE.Euler(0.1, side * 0.5, side * -0.3, 'YXZ'));
  const place = _turn.clone();
  const half = 0.0212;
  const tall = 0.049;
  const leaf = (u: number, v: number, back: boolean): readonly [number, number, number] => {
    const s = u * 2 - 1;
    // The outer edge bows more than the inner one.
    const edge =
      half *
      Math.pow(Math.max(0, 1 - v), 0.6) *
      (0.8 + 0.2 * THREE.MathUtils.smoothstep(v, 0, 0.3));
    const cup = (1 - s * s) * (0.0125 * (1 - v * 0.75));
    const thick = back ? (1 - s ** 4) * 0.0026 * (1 - v * 0.6) + 0.0002 : 0;
    _v.set(
      (s * edge + 0.0035 * v * -side) * HEAD_SCALE,
      (v * tall * (1 - 0.06 * s * s) - 0.011) * HEAD_SCALE,
      (-cup - thick + 0.004 * v) * HEAD_SCALE
    ).applyMatrix4(place);
    return [_v.x + joint[0], _v.y + joint[1], _v.z + joint[2]];
  };
  const [columns, rows] = fine ? [10, 8] : [4, 3];
  sheet(
    out,
    columns,
    rows,
    (u, v) => leaf(u, v, false),
    (u, v) => {
      const s = Math.abs(u * 2 - 1);
      const rim = Math.max(
        THREE.MathUtils.smoothstep(s, 0.72, 0.95),
        THREE.MathUtils.smoothstep(v, 0.8, 0.97)
      );
      // Pale hairs cross the ear from its inner edge.
      const inward = side > 0 ? 1 - u : u;
      const tuft =
        THREE.MathUtils.smoothstep(inward, 0.42, 0.85) *
        (1 - THREE.MathUtils.smoothstep(v, 0.45, 0.8));
      return _colour
        .copy(paint.inner)
        .lerp(paint.tuft, tuft * 0.75)
        .lerp(paint.edge, rim * 0.85);
    }
  );
  sheet(
    out,
    columns,
    rows,
    (u, v) => leaf(u, v, true),
    (_u, v) =>
      _colour.copy(paint.back).lerp(paint.edge, THREE.MathUtils.smoothstep(v, 0.7, 1) * 0.7),
    true
  );
  return out;
}

const fromHead = (p: readonly [number, number, number]) => onHead(p[0], p[1], p[2]);

/** An upper lid that rolls down over the eye, and the lower one it meets. */
function lids(side: 1 | -1, coat: CatCoat, fine: boolean): Part[] {
  const upper = part(side > 0 ? 'lidL' : 'lidR');
  const lower = part('head');
  const skin = new THREE.Color(coat.base).lerp(new THREE.Color(coat.side), 0.6);
  const line = new THREE.Color(coat.rim);
  const radius = EYE.radius + 0.0009;
  // `rise` is the height of a point round the eyeball, `across` its way along the lid.
  const shell = (across: number, rise: number) =>
    fromHead([
      side * EYE.x + Math.sin(across) * radius,
      EYE.y + Math.cos(across) * Math.sin(rise) * radius,
      EYE.z + Math.cos(across) * Math.cos(rise) * radius,
    ]);
  const span = 1.35;
  const columns = fine ? 10 : 4;
  // The lid's edge dips to the inner corner of the eye.
  const edge = (u: number) => 0.7 + (u - 0.5) * side * 0.3;
  const paint = (_u: number, v: number) =>
    _colour.copy(line).lerp(skin, THREE.MathUtils.smoothstep(v, 0.1, 0.32));
  sheet(
    upper,
    columns,
    fine ? 8 : 4,
    (u, v) => shell((u * 2 - 1) * span, edge(u) + v * 1.75),
    paint
  );
  sheet(
    lower,
    columns,
    2,
    (u, v) => shell((u * 2 - 1) * span, edge(u) - LID_TURN + 0.05 - v * 0.55),
    paint,
    true
  );
  return [upper, lower];
}

/** The nose leather: a small rounded triangle set on the end of the bridge. */
function nose(coat: CatCoat): Part {
  const out = part('head');
  const skin = new THREE.Color(coat.nose);
  const tip = headDepth(0, -0.0065);
  sheet(
    out,
    8,
    5,
    (u, v) => {
      const a = u * Math.PI * 2;
      const r = Math.sin(v * Math.PI * 0.5);
      const wide = 0.0062 * (Math.sin(a) > 0 ? 1 : 1 - 0.55 * Math.abs(Math.sin(a)));
      return fromHead([
        Math.cos(a) * r * wide,
        -0.0066 + Math.sin(a) * r * 0.0042,
        tip - 0.0022 + Math.cos(v * Math.PI * 0.5) * 0.0036,
      ]);
    },
    (_u, v) => _colour.copy(skin).multiplyScalar(1 - v * 0.35),
    true
  );
  return out;
}

/** A hair or a drawn line: three-sided, thin, tapering. */
function hair(
  into: Part,
  points: readonly THREE.Vector3[],
  thick: number,
  tip: number,
  colour: THREE.Color,
  steps: number
) {
  const curve = new THREE.CatmullRomCurve3([...points]);
  const frames = curve.computeFrenetFrames(steps, false);
  const first = into.position.length / 3;
  for (let i = 0; i <= steps; i += 1) {
    const at = curve.getPointAt(i / steps);
    const r = thick + (tip - thick) * (i / steps);
    for (let s = 0; s < 3; s += 1) {
      const a = (s / 3) * Math.PI * 2;
      _v.copy(at)
        .addScaledVector(frames.normals[i], Math.cos(a) * r)
        .addScaledVector(frames.binormals[i], Math.sin(a) * r);
      into.position.push(..._v.toArray());
      into.colour.push(colour.r, colour.g, colour.b);
      if (i === steps) continue;
      const p = first + i * 3 + s;
      const q = first + i * 3 + ((s + 1) % 3);
      into.index.push(p, q, p + 3, q, q + 3, p + 3);
    }
  }
}
const headPoint = (x: number, y: number, z: number) => new THREE.Vector3(...onHead(x, y, z));

/** The line of the mouth, and whiskers as thin as whiskers are. */
function hairs(coat: CatCoat, asleep: boolean): Part {
  const out = part('head');
  const line = new THREE.Color(coat.rim).lerp(new THREE.Color(coat.nose), 0.25);
  const dark = new THREE.Color(coat.rim).multiplyScalar(0.55);
  // Not white: they catch the sky, and in the shade white ones shone like wire.
  const white = new THREE.Color('#a8a59b');
  const on = (x: number, y: number, out_ = 0.0002) => headPoint(x, y, headDepth(x, y) + out_);
  hair(out, [on(0, -0.0105), on(0, -0.0145), on(0, -0.0185)], 0.0006, 0.0006, line, 3);
  for (const side of [1, -1]) {
    // A shut eye is one dark line, curved like a smile and slanting up and out.
    if (asleep)
      hair(
        out,
        [-1, -0.5, 0, 0.5, 1].map((t) =>
          on(
            side * (EYE.x + t * 0.0112),
            EYE.y - 0.0022 + t * 0.0026 - (1 - t * t) * 0.0034,
            0.0016
          )
        ),
        0.0017,
        0.001,
        dark,
        10
      );
    hair(
      out,
      [
        on(0, -0.0185),
        on(side * 0.005, -0.0222),
        on(side * 0.0105, -0.0228),
        on(side * 0.0155, -0.0205),
      ],
      0.0006,
      0.0004,
      line,
      8
    );
    for (let i = 0; i < 6; i += 1) {
      const row = i % 2;
      const y = -0.0125 - i * 0.0016;
      const root = on(side * (0.0115 + row * 0.0026), y, -0.0006);
      const reach = (0.052 + 0.011 * Math.sin(i * 2.4 + 1)) * HEAD_SCALE;
      const fan = (2.2 - i) * 0.15;
      const mid = root
        .clone()
        .add(
          new THREE.Vector3(side * reach * 0.52, reach * fan * 0.5, reach * (0.14 - row * 0.12))
        );
      const end = root
        .clone()
        .add(
          new THREE.Vector3(side * reach, reach * (fan * 0.8 - 0.1), reach * (0.02 - row * 0.2))
        );
      hair(out, [root, mid, end], 0.00042, 0.00014, white, 6);
    }
    for (let i = 0; i < 3; i += 1) {
      const root = on(side * (0.0165 + i * 0.0028), 0.0245 + i * 0.0006, -0.0004);
      const reach = (0.027 + i * 0.003) * HEAD_SCALE;
      hair(
        out,
        [
          root,
          root.clone().add(new THREE.Vector3(side * reach * 0.3, reach * 0.55, reach * 0.18)),
          root.clone().add(new THREE.Vector3(side * reach * 0.75, reach * 0.85, reach * 0.02)),
        ],
        0.00036,
        0.00012,
        white,
        4
      );
    }
  }
  return out;
}

/** The eyes: a green-gold iris on a wet ball, and a pupil that opens in the dark. */
function eyes(): { part: Part; open: number[] } {
  const out = part('head');
  const open: number[] = [];
  const black = new THREE.Color('#0b0b0c');
  const inner = new THREE.Color('#9a9c3a');
  const outer = new THREE.Color('#5f6a22');
  const ring = new THREE.Color('#17181a');
  const glint = new THREE.Color('#f4f7fa');
  const around = 24;
  const R = EYE.radius;
  for (const side of [1, -1]) {
    // A cat's eyes look a little outward.
    const face = new THREE.Matrix4().makeRotationFromEuler(
      new THREE.Euler(-0.05, side * 0.2, 0, 'YXZ')
    );
    const put = (into: number[], x: number, y: number, proud = 0) => {
      const r = Math.min(0.999, Math.hypot(x, y) / R);
      _v.set(x, y, Math.sqrt(1 - r * r) * R + proud).applyMatrix4(face);
      into.push(..._v.set(...onHead(side * EYE.x + _v.x, EYE.y + _v.y, EYE.z + _v.z)).toArray());
    };
    // Rings from the middle out: [narrow x, y, wide x, y, colour].
    const iris = R * 0.885;
    const rings = [
      [0, 0, 0, 0, black],
      [R * 0.172, R * 0.68, R * 0.607, R * 0.689, black],
      [R * 0.189, R * 0.697, R * 0.623, R * 0.705, inner],
      [R * 0.541, R * 0.795, R * 0.754, R * 0.803, inner],
      [iris, iris, iris, iris, outer],
      [iris + 0.0004, iris + 0.0004, iris + 0.0004, iris + 0.0004, ring],
      [R * 0.995, R * 0.995, R * 0.995, R * 0.995, ring],
    ] as const;
    const first = out.position.length / 3;
    rings.forEach(([nx, ny, wx, wy, colour], r) => {
      for (let i = 0; i < around; i += 1) {
        const a = (i / around) * Math.PI * 2;
        put(out.position, Math.cos(a) * nx, Math.sin(a) * ny);
        put(open, Math.cos(a) * wx, Math.sin(a) * wy);
        out.colour.push(colour.r, colour.g, colour.b);
        if (!r) continue;
        const p = first + (r - 1) * around + i;
        const q = first + (r - 1) * around + ((i + 1) % around);
        if (r > 1) out.index.push(p, p + around, q);
        out.index.push(q, p + around, q + around);
      }
    });
    // One small light, high on the same side of both eyes.
    const dot = out.position.length / 3;
    for (let i = 0; i <= 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const r = i === 8 ? 0 : R * 0.106;
      for (const into of [out.position, open])
        put(into, R * 0.295 + Math.cos(a) * r, R * 0.377 + Math.sin(a) * r, 0.00025);
      out.colour.push(glint.r, glint.g, glint.b);
      if (i < 8) out.index.push(dot + 8, dot + i, dot + ((i + 1) % 8));
    }
  }
  return { part: out, open };
}

/** Fine strokes along the lie of the coat: a multiplier, so one picture serves every colour. */
let fur: THREE.DataTexture | null = null;
export function furTexture(): THREE.DataTexture {
  if (fur) return fur;
  const size = 256;
  const shade = new Float32Array(size * size).fill(0.9);
  let seed = 1234567;
  const chance = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let n = 0; n < 5200; n += 1) {
    const x0 = chance() * size;
    const y0 = chance() * size;
    const long = 16 + chance() * 26;
    const slope = (chance() - 0.5) * 0.34;
    const tone = (chance() - 0.52) * 0.24;
    for (let i = 0; i < long; i += 1) {
      const fade = Math.sin(((i + 0.5) / long) * Math.PI);
      const x = Math.floor(x0 + i) % size;
      const y = Math.floor(y0 + slope * i + size) % size;
      const at = y * size + x;
      shade[at] += tone * fade;
      const under = ((y + 1) % size) * size + x;
      shade[under] += tone * fade * 0.45;
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < shade.length; i += 1) {
    const v = Math.round(255 * THREE.MathUtils.clamp(shade[i], 0.62, 1));
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  fur = createLinearDataTexture(data, size, size);
  fur.name = 'cat-fur';
  return fur;
}
/** Metres of cat that one fur picture covers. */
const FUR_TILE = 0.085;

const coatMaterials = new Map<string, THREE.MeshStandardMaterial>();
/** One fur for both cats; their colours are painted on the skin. */
export function furMaterial(): THREE.MeshStandardMaterial {
  let material = coatMaterials.get('fur');
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      name: 'cat-fur',
      vertexColors: true,
      roughness: 0.86,
      map: furTexture(),
      bumpMap: furTexture(),
      bumpScale: 0.6,
    });
    coatMaterials.set('fur', material);
  }
  return material;
}
/** Eyes are wet. A sleeping face shows none, and its whiskers would only catch a low sun like wire. */
export function faceMaterial(asleep = false): THREE.MeshStandardMaterial {
  const name = asleep ? 'cat-face-asleep' : 'cat-face';
  let material = coatMaterials.get(name);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      name,
      vertexColors: true,
      roughness: asleep ? 1 : 0.2,
    });
    coatMaterials.set(name, material);
  }
  return material;
}

/**
 * The whole coat as one skinned geometry, painted, with ears, lids and nose.
 * `bones` poses it as it is made; standing, for a cat that will move.
 */
export function catGeometry(
  coat: CatCoat,
  cut: Cut,
  bones: readonly THREE.Matrix4[],
  curled = false
): THREE.BufferGeometry {
  return atOnce(makingCat(coat, cut, bones, curled));
}
/** The same work in small pieces, for a cat made while the game runs. */
export function* makingCat(
  coat: CatCoat,
  cut: Cut,
  bones: readonly THREE.Matrix4[],
  curled = false
): Generator<void, THREE.BufferGeometry> {
  const fine = cut.body < 0.012;
  const skin = yield* wrapping(bones, cut, curled);
  yield;
  const paint = catPainter(coat, curled);
  const parts = [
    ear(1, coat, fine),
    ear(-1, coat, fine),
    ...(curled ? [] : [...lids(1, coat, fine), ...lids(-1, coat, fine)]),
    nose(coat),
  ];
  const position = Array.from(skin.position);
  const rest = Array.from(skin.rest);
  const skinIndex = Array.from(skin.bones);
  const skinWeight = Array.from(skin.weights);
  const index = Array.from(skin.index);
  const colour: number[] = [];
  for (let v = 0; v < skin.position.length / 3; v += 1) {
    paint(_v.fromArray(skin.rest, v * 3), skin.bones[v * 4], _colour);
    colour.push(_colour.r, _colour.g, _colour.b);
  }
  for (const p of parts) {
    const first = position.length / 3;
    const bone = BONE[p.bone];
    const j = JOINT[p.bone];
    for (let i = 0; i < p.position.length; i += 3) {
      rest.push(p.position[i], p.position[i + 1], p.position[i + 2]);
      _v.set(p.position[i] - j[0], p.position[i + 1] - j[1], p.position[i + 2] - j[2]);
      position.push(..._v.applyMatrix4(bones[bone]).toArray());
      skinIndex.push(bone, 0, 0, 0);
      skinWeight.push(1, 0, 0, 0);
    }
    colour.push(...p.colour);
    for (const i of p.index) index.push(first + i);
  }

  yield;
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  whole.setIndex(index);
  whole.computeVertexNormals();
  const normal = whole.attributes.normal.array;

  // The fur picture lies flat on each side of the body, its strokes along the
  // coat. A point shared by two sides is doubled, so each side keeps its own.
  const sides = new Map<number, number>();
  const from: number[] = [];
  const uv: number[] = [];
  const out: number[] = [];
  const p = [0, 0, 0].map(() => new THREE.Vector3());
  const face = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    for (let e = 0; e < 3; e += 1) p[e].fromArray(rest, index[t + e] * 3);
    face.subVectors(p[1], p[0]).cross(_v.subVectors(p[2], p[0]));
    const [ax, ay, az] = [Math.abs(face.x), Math.abs(face.y), Math.abs(face.z)];
    const bone = CAT_BONES[skinIndex[index[t] * 4]];
    const limb = /^(fore|paw|shank|heel|toe)/.test(bone);
    const side = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
    for (let e = 0; e < 3; e += 1) {
      const v = index[t + e];
      const key = v * 8 + side + (limb ? 4 : 0);
      let copy = sides.get(key);
      if (copy === undefined) {
        copy = from.length;
        sides.set(key, copy);
        from.push(v);
        const [x, y, z] = [rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]];
        const [along, over] = side === 0 ? (limb ? [y, z] : [z, y]) : side === 1 ? [z, x] : [y, x];
        uv.push(along / FUR_TILE, over / FUR_TILE);
      }
      out.push(copy);
    }
  }
  whole.dispose();
  yield;
  const pick = (source: ArrayLike<number>, size: number) => {
    const picked = new Float32Array(from.length * size);
    from.forEach((v, i) => {
      for (let k = 0; k < size; k += 1) picked[i * size + k] = source[v * size + k];
    });
    return new THREE.BufferAttribute(picked, size);
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', pick(position, 3));
  geometry.setAttribute('normal', pick(normal, 3));
  geometry.setAttribute('color', pick(colour, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const joints = new Uint16Array(from.length * 4);
  from.forEach((v, i) => {
    for (let k = 0; k < 4; k += 1) joints[i * 4 + k] = skinIndex[v * 4 + k];
  });
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', pick(skinWeight, 4));
  geometry.setIndex(out);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Eyes, mouth and whiskers, about the head's own joint. Drawn only close up. */
export function faceGeometry(coat: CatCoat, withEyes = true): THREE.BufferGeometry {
  const fine = hairs(coat, !withEyes);
  const look = withEyes ? eyes() : { part: part('head'), open: [] };
  const first = look.part.position.length / 3;
  const position = [...look.part.position, ...fine.position];
  const open = [...look.open, ...fine.position];
  const geometry = new THREE.BufferGeometry();
  const about = (list: number[]) =>
    new THREE.Float32BufferAttribute(
      list.map((v, i) => v - JOINT.head[i % 3]),
      3
    );
  geometry.setAttribute('position', about(position));
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute([...look.part.colour, ...fine.colour], 3)
  );
  geometry.setIndex([...look.part.index, ...fine.index.map((i) => i + first)]);
  if (withEyes) {
    // Two changes: the pupils wide for the dark, and the eyes drawn back under shut lids.
    const shut = position.map((v, i) => (i % 3 === 2 && i < first * 3 ? v - LID_SINK : v));
    geometry.morphAttributes.position = [about(open), about(shut)];
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
