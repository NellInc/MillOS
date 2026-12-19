import * as THREE from 'three';

type Cut = 'post' | 'reader' | 'merchant' | 'driver';

/** Cut a near-field garment directly on the three skinned shirt panels.
 * A sample is a ray through the torso at chest height, from inside out.
 * Transfer its barycentric skinning. A rigid chest badge would float over
 * the bent waist or detach at the shoulder when greeting a visitor.
 * Work in metres throughout. Unsupported fits leave the shirt as delivered. */
export function cutWaistcoat(
  panels: readonly THREE.SkinnedMesh[],
  small: boolean,
  cut: Cut
): THREE.BufferGeometry | null {
  if (
    panels.length !== 3 ||
    panels.some(
      ({ geometry: g, skeleton, bindMatrix }) =>
        skeleton !== panels[0].skeleton ||
        !bindMatrix.equals(panels[0].bindMatrix) ||
        !g.index ||
        !g.hasAttribute('skinIndex') ||
        !g.hasAttribute('skinWeight')
    )
  )
    return null;
  const inserts: {
    low: number;
    high: number;
    ids: number[];
    a: THREE.Vector3;
    b: THREE.Vector3;
    c: THREE.Vector3;
    skin: THREE.BufferGeometry['attributes'];
  }[] = [];
  const centre = small ? 0.076 : 0.056;
  const hem = small ? 1.17 : 1.047;
  const length = (small ? 1.491 : 1.52) - hem;
  for (const { geometry: g } of panels) {
    const { position } = g.attributes;
    const base = g.userData.workerTailoring?.baseIndices ?? g.index!.count;
    const point = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
    for (let j = 0; j < base; j += 3) {
      const ids = [g.index!.getX(j), g.index!.getX(j + 1), g.index!.getX(j + 2)];
      const [a, b, c] = ids.map(point);
      const low = Math.min(a.y, b.y, c.y),
        high = Math.max(a.y, b.y, c.y);
      if (
        high < hem - 0.01 ||
        low > 1.59 ||
        Math.min(Math.abs(a.x), Math.abs(b.x), Math.abs(c.x)) > 0.169
      )
        continue;
      inserts.push({ low, high, ids, a, b, c, skin: g.attributes });
    }
  }
  // Small horizontal buckets keep projection off the loading path's hot loop.
  const shoulders = inserts.filter(
    (t) => t.high > 1.38 && Math.min(Math.abs(t.a.x), Math.abs(t.b.x), Math.abs(t.c.x)) < 0.116
  );
  const rows = Array.from({ length: 40 }, (_, i) =>
    inserts.filter((t) => t.low <= hem + (i + 1) * 0.016 && t.high >= hem + i * 0.016)
  );
  const [ink, light, welt, shadow] = {
    driver: ['#18314a', '#325577', '#ffca69', '#101b2d'],
    reader: ['#1b584e', '#50927c', '#efb968', '#113336'],
    merchant: ['#722d32', '#b15b3d', '#d49653', '#3a1b23'],
    post: ['#852b45', '#c96459', '#ffd785', '#451a33'],
  }[cut];
  const p: number[] = [],
    rgb: number[] = [],
    uv: number[] = [],
    joints: number[] = [],
    weights: number[] = [],
    faces: number[] = [];
  const ray = new THREE.Ray(),
    v = new THREE.Vector3(),
    b = new THREE.Vector3(),
    candidate = new THREE.Vector3(),
    colour = new THREE.Color();
  const influences = new Map<number, number>();
  let missing = false;
  function sample(
    angle: number,
    course: number,
    raise: number,
    dye: string,
    shade = 1,
    shoulder = 0
  ) {
    const i = p.length / 3,
      x = Math.sin(angle),
      z = Math.cos(angle);
    const a = Math.abs(angle);
    // A pointed front, raised at the hips, with the armscye scooped well
    // below a reaching arm. Do not project trim onto a moving sleeve.
    const root = hem + Math.min(0.042, Math.abs(a - 0.31) * 0.072);
    const underarm =
      THREE.MathUtils.smoothstep(a, 0.63, 1.29) * (1 - THREE.MathUtils.smoothstep(a, 1.91, 2.72));
    const y = THREE.MathUtils.lerp(root, hem + length - length * 0.435 * underarm, course);
    if (shoulder) {
      ray.origin.set(shoulder, small ? 1.391 : 1.398, centre);
      ray.direction.set(0, x, z);
    } else {
      ray.origin.set(0, y, centre);
      ray.direction.set(x, 0, z);
    }
    let radius = 0.21,
      source: (typeof inserts)[number] | undefined;
    const pool = shoulder ? shoulders : rows[Math.floor((y - hem) / 0.016)];
    for (const t of pool) {
      if (
        (!shoulder && (y < t.low || y > t.high)) ||
        !ray.intersectTriangle(t.a, t.b, t.c, false, candidate)
      )
        continue;
      const reach = candidate.dot(ray.direction) - ray.origin.dot(ray.direction);
      if (reach < 0.027 || reach >= radius) continue;
      source = t;
      radius = reach;
      v.copy(candidate);
    }
    if (!source || !THREE.Triangle.getBarycoord(v, source.a, source.b, source.c, b)) {
      missing = true;
      return 0;
    }
    const { skin, ids } = source;
    influences.clear();
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 4; k++) {
        const w = skin.skinWeight.getComponent(ids[j], k) * b.getComponent(j);
        if (w <= 0) continue;
        const id = skin.skinIndex.getComponent(ids[j], k);
        influences.set(id, (influences.get(id) ?? 0) + w);
      }
    const top = [...influences].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((total, t) => total + t[1], 0);
    if (!sum) missing = true;
    for (let j = 0; j < 4; j++) {
      joints.push(top[j]?.[0] ?? 0);
      weights.push((top[j]?.[1] ?? 0) / sum);
    }
    v.addScaledVector(ray.direction, raise).toArray(p, p.length);
    colour.set(dye).multiplyScalar(shade).toArray(rgb, rgb.length);
    uv.push(0.115 * angle, y);
    return i;
  }
  function strip(a: number[], b: number[], reverse: boolean) {
    if (reverse) [a, b] = [b, a];
    for (let i = 1; i < a.length; i++) faces.push(a[i - 1], a[i], b[i], a[i - 1], b[i], b[i - 1]);
  }
  for (const side of [-1, 1]) {
    // Turn back the opening. A narrow cord runs up the lapel with a deep
    // shadow under its outer lip. The shoulder catches the window light.
    let previous: number[] = [];
    for (const t of [
      0, 0.014, 0.027, 0.065, 0.147, 0.225, 0.325, 0.418, 0.47, 0.52, 0.56, 0.625, 0.685, 0.74,
      0.794, 0.85, 0.918, 0.978, 1,
    ]) {
      const opening =
        Math.max(0, t - (cut === 'post' ? 0.66 : 0.52)) * (cut === 'post' ? 1.29 : 1.1);
      const loose = THREE.MathUtils.smoothstep(t, 0.44, 0.79);
      const edge = 0.088 + 0.084 * loose;
      const row = [
        sample(side * opening, t, 0.003, shadow),
        sample(side * (opening + 0.011), t, 0.014 + 0.003 * loose, light),
        sample(side * (opening + 0.032), t, 0.014 + 0.003 * loose, welt),
        sample(side * (opening + edge), t, 0.011 + 0.009 * loose, light),
        sample(side * (opening + edge + 0.013), t, 0.007, shadow),
      ];
      for (let i = 0; i <= 18; i++) {
        const a = THREE.MathUtils.lerp(opening + edge + 0.026, Math.PI, i / 18);
        // Fabric gathers over a seated hip and releases towards the chest.
        // Keep hem, pocket fronts and shoulder seams registered.
        const tension =
          Math.sin(a) ** 2 *
          THREE.MathUtils.smoothstep(t, 0.03, 0.19) *
          (1 - THREE.MathUtils.smoothstep(t, 0.42, 0.69));
        const drape =
          (cut === 'driver' ? 0.002 : cut === 'reader' ? 0.004 : 0.0032) *
          tension *
          Math.sin(27 * t + side * 2.3 * a + 0.8 * Math.sin(a * 3));
        const tuck = 0.0014 * Math.sin(a * 14 + t * 2) * Math.sin(a) + drape;
        // Bias-cut ripples fan from the armhole to the lowest button.
        // Keep the panel edge and the folded pocket clear of the ridges.
        const pull =
          THREE.MathUtils.smoothstep(a, 0.53, 1.18) *
          (1 - THREE.MathUtils.smoothstep(a, 1.42, 2.45)) *
          THREE.MathUtils.smoothstep(t, 0.23, 0.46) *
          (1 - THREE.MathUtils.smoothstep(t, 0.81, 0.98));
        const crease = Math.sin(31 * t - 5.2 * a + side * 0.87) * pull;
        const sideShade =
          (1 - 0.31 * Math.max(0, 1 - 6 * Math.abs(a - 1.58))) * (1 + 0.21 * crease);
        const motif = cut === 'reader' || cut === 'post';
        // The post carrier has a continuous border of narrow chevrons;
        // the reader has staggered lozenges with a coloured centre.
        const diamond =
          cut === 'post' ? i % 3 === (t === 0.794 ? 1 : 0) : (i + (t === 0.794 ? 1 : 0)) % 2 === 0;
        const dart = Math.max(0, 1 - Math.abs(a - 1.51 + 0.28 * t) * 9) * pull;
        const braid = motif && t === 0.74 && (cut === 'post' ? i % 3 === 2 : i % 4 === 1);
        const fold =
          motif && (t === 0.685 || t === 0.794)
            ? diamond
              ? welt
              : light
            : motif && t === 0.74
              ? shadow
              : cut === 'driver' && t === 0.85 && i < 4
                ? welt
                : t < 0.014 || t === 1
                  ? shadow
                  : t < 0.027
                    ? welt
                    : t > 0.975
                      ? light
                      : ink;
        row.push(
          sample(
            side * a,
            t,
            (t === 0 || t === 1 ? 0.007 : 0.0105) + tuck + 0.0034 * crease,
            braid ? light : fold,
            sideShade * (1 + 57 * tuck) * (1 - 0.36 * dart)
          )
        );
      }
      if (previous.length) strip(previous, row, side < 0);
      previous = row;
    }
    // The shoulder yoke is cut on the other grain, over the crown
    // from front to back. Bound edges overhang the lower facing.
    previous = [];
    for (let k = 0; k <= 11; k++) {
      const pitch = 0.32 + k * 0.222;
      const row = [-0.005, 0.001, 0.004, 0.017, 0.032, 0.049, 0.053, 0.055].map((x, j) => {
        const outer = j === 0 || j === 7;
        const neck =
          THREE.MathUtils.smoothstep(pitch, 0.47, 1.53) *
          (1 - THREE.MathUtils.smoothstep(pitch, 1.85, 2.47));
        const base = (small ? 0.03 : 0.043) + (small ? 0.032 : 0.024) * neck;
        return sample(
          pitch,
          0.95,
          k === 0 || k === 11 ? 0.002 : outer ? 0.003 : k < 4 ? 0.009 : 0.014,
          outer ? shadow : j === 2 ? light : ink,
          1,
          side * (base + x * (1.32 - 0.44 * neck))
        );
      });
      if (previous.length) strip(previous, row, side < 0);
      previous = row;
    }
    // Slanted watch pockets. The lower seam and the upper lip follow the
    // same cloth, with their own narrow shadow as the wearer moves.
    previous = [];
    for (const [t, r, c] of [
      [0.19, 0.009, shadow],
      [0.21, 0.015, ink],
      [0.22, 0.016, light],
      [0.234, 0.016, light],
      [0.239, 0.015, welt],
      [0.24, 0.008, shadow],
    ] as const) {
      const row = [0.27, 0.34, 0.48, 0.61, 0.74, 0.87, 0.91].map((a) =>
        sample(side * a, t + 0.071 * a, r, c)
      );
      if (previous.length) strip(previous, row, side < 0);
      previous = row;
    }
  }
  // A handkerchief folded into two points for the reader; a heavier
  // oxblood dispatch pocket with a turned flap on the postal uniform.
  // The rim covers the inserted edge. All layers use the coat's own skin.
  if (cut === 'reader' || cut === 'post') {
    const silk = cut === 'reader';
    let prev: number[] = [];
    for (let tier = 0; tier < 8; tier++) {
      const row: number[] = [];
      for (let i = 0; i <= 10; i++) {
        const f = i / 10;
        const ridge = 1 - Math.abs(2 * f - 1);
        const fold = 1 - Math.abs(4 * f - (i <= 5 ? 1 : 3));
        const top = silk ? 0.64 + 0.089 * fold - 0.036 * f : 0.69;
        const base = silk ? 0.562 : 0.585 - 0.072 * ridge;
        const y = [0.414, 0.431, base - 0.009, base, base + 0.017, base + 0.028, top - 0.012, top][
          tier
        ];
        const relief = [0.006, 0.012, 0.013, 0.021, 0.022, 0.019, 0.018, 0.016][tier];
        const tint =
          tier === 0 || tier === 2
            ? shadow
            : tier === 4
              ? welt
              : tier < 5
                ? ink
                : silk
                  ? tier === 7
                    ? '#ffe4a7'
                    : '#ede1c7'
                  : tier === 7 || (i === 5 && tier === 5)
                    ? welt
                    : light;
        row.push(
          sample(0.44 + 0.54 * f, y + 0.019 * f, relief + 0.004 * fold, tint, 0.77 + 0.23 * fold)
        );
      }
      if (prev.length) strip(prev, row, false);
      prev = row;
    }
  }
  // The shopkeeper's watch chain sags from the middle button into
  // the right pocket. Each link rests on the moving front, not on a
  // rigid torso plane. Turn both ends down into their fittings.
  if (cut === 'merchant') {
    let previous: number[] = [];
    for (let j = 0; j <= 18; j++) {
      const f = j / 18;
      const arc = 0.047 + 0.77 * f;
      const y = 0.344 - 0.05 * f - 0.077 * 4 * f * (1 - f);
      const row = [
        sample(arc, y - 0.007, 0.018, shadow),
        sample(arc, y, 0.02, j % 2 ? welt : '#fff3bf'),
        sample(arc, y + 0.007, 0.018, welt),
      ];
      if (previous.length) strip(previous, row, true);
      previous = row;
    }
  }
  for (const h of [0.086, 0.215, 0.344, 0.473]) {
    // Button boss and rim stay pinned to one sample of the placket.
    const stud = sample(0.04, h, 0.021, '#ffdf8e');
    for (let j = 0; j < 9; j++) {
      const angle = (j * 2 * Math.PI) / 9;
      p.push(
        p[3 * stud] + Math.cos(angle) * 0.008,
        p[3 * stud + 1] + Math.sin(angle) * 0.008,
        p[3 * stud + 2] - 0.003
      );
      colour.set(j < 4 ? '#f2b64d' : '#7d461c').toArray(rgb, rgb.length);
      for (let k = 0; k < 4; k++) {
        weights.push(weights[4 * stud + k]);
        joints.push(joints[4 * stud + k]);
      }
      uv.push(0, h);
      faces.push(stud, stud + j + 1, stud + ((j + 1) % 9) + 1);
    }
  }
  if (missing) return null;
  const g = new THREE.BufferGeometry().setIndex(faces);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  g.computeVertexNormals();
  return g;
}
