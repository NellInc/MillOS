/**
 * SMALL THINGS BY THE WAY (art entry E16): the slatted litter bin, the name
 * board on two posts, the lanterns on the canal bridge's stone abutments, and
 * the tint that turns a new bench or a new hen house into an old one.
 */
import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { strokedLetters } from '../yardLife/plateLetters';

const SLAT = '#5f9468';
const SLAT_WORN = '#6fa277';
const HOOP = '#2f5240';
const LINER = '#141b17';
const BRASS = '#b8924a';
const CREAM = '#e6dcc0';

/** A tapered drum of flat bars with daylight between them, over a dark sack. */
export function litterBin(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const BARS = 20;
  const foot = 0.235;
  const lip = 0.275;
  const low = 0.07;
  const high = 0.76;
  const lean = Math.atan2(lip - foot, high - low);
  for (let i = 0; i < BARS; i++) {
    const turn = (i / BARS) * Math.PI * 2;
    g.add(
      new THREE.BoxGeometry(0.05, Math.hypot(high - low, lip - foot), 0.013)
        .rotateX(lean)
        .translate(0, (low + high) / 2, (foot + lip) / 2)
        .rotateY(turn),
      i % 5 === 2 ? SLAT_WORN : SLAT
    );
  }
  // The sack holder, well inside, so that each gap is a dark line.
  g.add(new THREE.CylinderGeometry(0.236, 0.2, 0.66, 20, 1, true).translate(0, 0.41, 0), LINER);
  g.add(new THREE.CircleGeometry(0.232, 20).rotateX(-Math.PI / 2).translate(0, 0.6, 0), LINER);
  for (const [y, r, half] of [
    [0.1, 0.246, 0.022],
    [0.47, 0.268, 0.016],
    [0.72, 0.282, 0.02],
  ])
    g.add(
      new THREE.CylinderGeometry(r + 0.003, r - 0.001, half * 2, 24, 1, true).translate(0, y, 0),
      HOOP
    );
  g.add(
    new THREE.TorusGeometry(0.262, 0.026, 7, 24).rotateX(Math.PI / 2).translate(0, 0.785, 0),
    HOOP
  );
  g.add(new THREE.CylinderGeometry(0.2, 0.225, 0.05, 20).translate(0, 0.025, 0), HOOP);
  // A cast plate on the front hoop, and one on the back.
  for (const side of [0, Math.PI]) {
    g.add(new THREE.BoxGeometry(0.17, 0.085, 0.01).translate(0, 0.585, 0.286).rotateY(side), HOOP);
    g.add(strokedLetters('LITTER', 0.034, 0.8).translate(0, 0.585, 0.2925).rotateY(side), CREAM);
  }
  const made = g.finish({ keepIndices: true });
  made.name = 'litter-bin';
  return made;
}

const POST = '#6d7568';
const POST_CAP = '#59614f';
const BOARD = '#2b5646';
const RULE = '#d9ccaa';

/** Board face at z 0.112; the lettering stands on it at 0.12. The words are set by the sign itself. */
export function waysideSign(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const [w, h, y, z] = [0.8, 0.44, 1.3, 0.085];
  for (const side of [-1, 1]) {
    const x = side * (w / 2 + 0.045);
    // Set a little into the ground, so no post hangs over a dip.
    g.rolled([0.09, 1.66, 0.09], [x, 0.77, z - 0.01], POST, 0.012);
    g.add(
      new THREE.ConeGeometry(0.076, 0.07, 4).rotateY(Math.PI / 4).translate(x, 1.63, z - 0.01),
      POST_CAP
    );
    g.box([0.108, 0.022, 0.108], [x, 1.592, z - 0.01], POST_CAP);
    // Splash board at the foot.
    g.box([0.104, 0.05, 0.104], [x, 0.045, z - 0.01], POST_CAP);
  }
  // The board, its raised frame, and a cream line inside the frame.
  g.box([w, h, 0.03], [0, y, z], BOARD);
  for (const side of [-1, 1]) {
    g.box([w, 0.032, 0.052], [0, y + side * (h / 2 + 0.006), z], BOARD);
    g.box([w - 0.09, 0.009, 0.004], [0, y + side * (h / 2 - 0.05), z + 0.017], RULE);
    g.box([0.009, h - 0.1, 0.004], [side * (w / 2 - 0.05), y, z + 0.017], RULE);
  }
  // Rails that tie the posts, above and below.
  g.box([w, 0.045, 0.034], [0, y + h / 2 + 0.05, z - 0.012], POST);
  g.box([w, 0.045, 0.034], [0, y - h / 2 - 0.05, z - 0.012], POST);
  // The back: upright boards with an open joint between them, two ledges, and coach bolts.
  const boards = 6;
  for (let i = 0; i < boards; i++) {
    const wide = w / boards;
    g.box(
      [wide - 0.009, h - 0.03, 0.014],
      [(i + 0.5) * wide - w / 2, y, z - 0.02],
      ['#6f7567', '#7a7e6e', '#686f62'][(i * 2) % 3]
    );
  }
  for (const side of [-1, 1]) {
    g.box([w + 0.17, 0.062, 0.022], [0, y + side * 0.125, z - 0.067], POST_CAP);
    for (const x of [-0.445, -0.2, 0.2, 0.445])
      g.add(
        new THREE.CylinderGeometry(0.012, 0.014, 0.012, 8)
          .rotateX(Math.PI / 2)
          .translate(x, y + side * 0.125, z - 0.084),
        '#3b413a'
      );
  }
  const made = g.finish({ keepIndices: true });
  made.name = 'wayside-sign';
  return made;
}

export const COPING_LANTERN = { low: -0.155, high: 0.165, foot: 0.1, head: 0.152 } as const;

/** Six panes that lean out as they rise, about the middle of the light. */
export function copingLanternPanes(): THREE.BufferGeometry {
  const { low, high, foot, head } = COPING_LANTERN;
  return new THREE.CylinderGeometry(head - 0.012, foot - 0.012, high - low, 6).translate(
    0,
    (low + high) / 2,
    0
  );
}

/**
 * Back of the lifebuoy's board by the bridge, which was a bare post against a
 * bare sheet: battens, the warning for whoever comes over the bridge, and the
 * throwing line hung over the post. The board's middle is at `x`, `z`.
 */
export function addLifebuoyBack(g: PlotGeometry, x: number, wall: number, z: number) {
  for (const y of [0.76, 1.46]) g.box([0.03, 0.06, 0.84], [x + 0.02, wall + y, z], '#5b6a72');
  g.add(
    strokedLetters('DEEP WATER', 0.075, 0.9)
      .rotateY(-Math.PI / 2)
      .translate(x + 0.017, wall + 1.62, z),
    '#8a2f1c'
  );
  g.add(
    new THREE.CylinderGeometry(0.018, 0.018, 0.16, 7)
      .rotateZ(Math.PI / 2)
      .translate(x - 0.09, wall + 1.36, z),
    '#949ea6'
  );
  for (const [out, reach, drop] of [
    [0.066, 0.2, 0],
    [0.096, 0.185, 0.012],
    [0.126, 0.207, 0.004],
  ] as const)
    g.add(
      new THREE.TorusGeometry(reach, 0.0155, 6, 26)
        .scale(0.86, 1.12, 1)
        .rotateY(Math.PI / 2)
        .translate(x - out, wall + 1.36 - reach * 1.12 - drop, z),
      '#c3ab78'
    );
}

/**
 * A lantern on a turned iron post, standing on the coping at `ground` with its
 * light at `y`. All of it goes into the wall's own iron.
 */
export function addCopingLantern(g: PlotGeometry, x: number, y: number, z: number, ground: number) {
  const iron = '#27352f';
  const light = '#3a4c44';
  const { low, high, foot, head } = COPING_LANTERN;
  const at = (shape: THREE.BufferGeometry, colour: string) =>
    g.add(shape.translate(x, 0, z), colour);
  const base = y + low;
  // Plinth, swelling, slim shaft, neck: one turned outline.
  at(
    new THREE.CylinderGeometry(0.17, 0.185, 0.07, 8)
      .rotateY(Math.PI / 8)
      .translate(0, ground + 0.035, 0),
    iron
  );
  const tall = base - ground;
  at(
    new THREE.LatheGeometry(
      [
        [0.142, 0.07],
        [0.142, 0.11],
        [0.108, 0.135],
        [0.1, 0.23],
        [0.12, 0.255],
        [0.12, 0.28],
        [0.066, 0.315],
        [0.05, tall - 0.27],
        [0.075, tall - 0.255],
        [0.075, tall - 0.225],
        [0.046, tall - 0.2],
        [0.05, tall - 0.07],
        [0.098, tall - 0.03],
        [0.098, tall],
      ].map(([r, h]) => new THREE.Vector2(r, ground + h)),
      14
    ),
    iron
  );
  at(
    new THREE.TorusGeometry(0.077, 0.011, 5, 16).rotateX(Math.PI / 2).translate(0, base - 0.24, 0),
    BRASS
  );
  // The lamplighter's rest, with a scroll under each arm.
  at(
    new THREE.CylinderGeometry(0.012, 0.012, 0.46, 7)
      .rotateX(Math.PI / 2)
      .translate(0, base - 0.135, 0),
    iron
  );
  for (const side of [-1, 1]) {
    at(new THREE.SphereGeometry(0.021, 8, 6).translate(0, base - 0.135, side * 0.235), BRASS);
    at(
      new THREE.TorusGeometry(0.052, 0.0095, 5, 14, Math.PI * 1.45)
        .rotateZ(-0.35)
        .rotateY((side * Math.PI) / 2)
        .translate(0, base - 0.18, side * 0.108),
      iron
    );
  }
  // Cage: a bar on every corner, a sill, a head band.
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * Math.PI * 2;
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    g.beam(
      [x + s * foot, y + low, z + c * foot],
      [x + s * head, y + high, z + c * head],
      0.017,
      light
    );
  }
  at(new THREE.CylinderGeometry(foot + 0.012, foot - 0.006, 0.024, 6).translate(0, base, 0), light);
  at(
    new THREE.CylinderGeometry(head + 0.022, head + 0.012, 0.026, 6).translate(0, y + high, 0),
    light
  );
  // Cap in two slopes, vent, ball and spike.
  at(
    new THREE.CylinderGeometry(0.075, head + 0.034, 0.085, 6).translate(0, y + high + 0.054, 0),
    iron
  );
  at(new THREE.CylinderGeometry(0.052, 0.052, 0.045, 8).translate(0, y + high + 0.115, 0), light);
  at(new THREE.CylinderGeometry(0.018, 0.084, 0.05, 6).translate(0, y + high + 0.158, 0), iron);
  at(new THREE.SphereGeometry(0.026, 9, 7).translate(0, y + high + 0.2, 0), BRASS);
  at(new THREE.ConeGeometry(0.009, 0.05, 6).translate(0, y + high + 0.245, 0), BRASS);
}

/** Where the wood of `park-bench.glb` lies in its picture, six swatches wide, and where the grey wood lies. */
const WOOD_ROW = 5;
const GREY_COLUMN = 3;
/** The sawn ends of its slats have a swatch of their own. */
const END = { column: 4, row: 1 } as const;

/** The same bench after thirty winters: its slats take the grey swatch, its iron is left alone. */
export function oldBench(bench: THREE.BufferGeometry): THREE.BufferGeometry {
  const old = bench.clone();
  const uv = bench.getAttribute('uv');
  const moved = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = [uv.getX(i), uv.getY(i)];
    const column = Math.floor(u * 6);
    const row = Math.floor(v * 6);
    const end = column === END.column && row === END.row;
    const wood = end || (row === WOOD_ROW && column < GREY_COLUMN);
    moved[i * 2] = wood ? u + (GREY_COLUMN - column) / 6 : u;
    moved[i * 2 + 1] = wood ? v + (WOOD_ROW - row) / 6 : v;
  }
  old.setAttribute('uv', new THREE.BufferAttribute(moved, 2));
  old.name = 'park-bench-old';
  return old;
}

/** The boards of the hen house in its own picture: the left strip, from half way down to seven eighths. */
export const HEN_BOARDS = { right: 0.297, top: 0.499, bottom: 0.874 } as const;
const OLD_BOARD = [136, 104, 74] as const;

/** Weathers orange boards to brown in place: the grain and joints stay, the varnish goes. `rgba` is sRGB. */
export function weatherBoards(rgba: Uint8ClampedArray, wide: number): void {
  let sum = 0;
  const lightness = (i: number) => rgba[i] * 0.3 + rgba[i + 1] * 0.59 + rgba[i + 2] * 0.11;
  for (let i = 0; i < rgba.length; i += 4) sum += lightness(i);
  const mean = Math.max(1, sum / (rgba.length / 4));
  for (let i = 0; i < rgba.length; i += 4) {
    const px = i / 4;
    const [x, y] = [px % wide, Math.floor(px / wide)];
    // Long pale streaks where rain has run along the grain.
    const streak = Math.sin(y * 0.71 + Math.sin(x * 0.021) * 2.4) * Math.sin(y * 0.193 + 1.7);
    const gain = 1 + (lightness(i) / mean - 1) * 1.25 + streak * 0.06;
    for (let c = 0; c < 3; c++) rgba[i + c] = OLD_BOARD[c] * gain + rgba[i + c] * 0.06;
  }
}

const weathered = new WeakSet<object>();
/** Paints the hen house's own picture once, so the whole house and its cutaway both change. */
export function weatherHenhouse(scene: THREE.Object3D): void {
  if (typeof document === 'undefined') return;
  scene.traverse((object) => {
    const material = (object as THREE.Mesh).material;
    if (!(material instanceof THREE.MeshStandardMaterial) || !material.map) return;
    const { map } = material;
    const image = map.image as CanvasImageSource & { width: number; height: number };
    if (weathered.has(map.source) || !image?.width) return;
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    if (!pen) return;
    pen.drawImage(image, 0, 0);
    const top = Math.round(HEN_BOARDS.top * image.height);
    const wide = Math.round(HEN_BOARDS.right * image.width);
    const area = pen.getImageData(0, top, wide, Math.round(HEN_BOARDS.bottom * image.height) - top);
    weatherBoards(area.data, wide);
    pen.putImageData(area, 0, top);
    map.image = canvas;
    map.needsUpdate = true;
    weathered.add(map.source);
  });
}
