/**
 * A cabbage (art entry E3): five broad leaves lying open, three folded over a
 * tight heart, each with a pale rib and a frilled rim. Modelled, not drawn on
 * cards: a cabbage is mostly one large leaf at a time.
 */
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { finishAllotmentSurface } from '../scenery/allotmentSurface';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

type Point = readonly [number, number, number];

const RIB = new THREE.Color('#d3dfb4');
const ACROSS = 6;

interface Leaf {
  readonly turn: number;
  /** Radius and height at the stalk, the shoulder and the tip. */
  readonly radius: Point;
  readonly height: Point;
  /** How far round the heart it reaches, in radians to each side. */
  readonly wrap: number;
  readonly frill: number;
  readonly colour: string;
  /** Lying open it is seen from above and below; folded over, from outside only. */
  readonly open: boolean;
}

const curve = ([a, b, c]: Point, t: number) =>
  a * (1 - t) * (1 - t) + 2 * b * t * (1 - t) + c * t * t;

function leaf(b: PlotGeometry, at: Point, seed: number, o: Leaf, scale = 1, rib = 0.75) {
  // An open leaf is drawn twice, so it makes do with a row less.
  const along = o.open ? 3 : 4;
  const position: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  for (let j = 0; j <= along; j++)
    for (let i = 0; i <= ACROSS; i++) {
      const u = (i / ACROSS) * 2 - 1,
        t = j / along;
      // Narrow at the stalk, broad at the shoulder, round at the tip.
      const wide = o.wrap * Math.pow(Math.sin(Math.PI * (0.1 + 0.68 * t)), 0.8);
      const rim = Math.max(Math.abs(u), t * t);
      const long = t * (1 - (o.open ? 0.34 : 0.08) * u * u * t);
      const wave = Math.sin(u * 7.5 + t * 5 + seed * 3 + o.turn) * o.frill * rim * rim;
      const a = o.turn + u * wide;
      const r = curve(o.radius, long) + (o.open ? 0 : wave * 0.6);
      const y = curve(o.height, long) + (o.open ? 0.075 * u * u * Math.sqrt(t) + wave : wave * 0.3);
      position.push(Math.sin(a) * r, y, Math.cos(a) * r);
      uv.push(u * 0.5 + 0.5, t);
      if (i < ACROSS && j < along) {
        const k = j * (ACROSS + 1) + i,
          up = k + ACROSS + 1;
        index.push(k, k + 1, up + 1, k, up + 1, up);
      }
    }
  const one = new THREE.BufferGeometry();
  one.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  one.setIndex(index);
  one.computeVertexNormals();
  const n = [...one.getAttribute('normal').array];
  const skin = position.length / 3;
  // Wound to face outward and up; an open leaf has an underside a hair below.
  const geometry = new THREE.BufferGeometry();
  const under = (values: number[], k: number) => values.map((v, i) => v - n[i] * 0.004 * k);
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(o.open ? [...position, ...under(position, 1)] : position, 3)
  );
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(o.open ? [...n, ...n.map((v) => -v)] : n, 3)
  );
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(o.open ? [...uv, ...uv] : uv, 2));
  const back: number[] = [];
  for (let i = 0; o.open && i < index.length; i += 3)
    back.push(index[i] + skin, index[i + 2] + skin, index[i + 1] + skin);
  geometry.setIndex([...index, ...back]);
  one.dispose();
  if (scale !== 1) geometry.scale(scale, scale, scale);
  geometry.translate(...at);
  b.add(geometry, o.colour);
  const colours = geometry.getAttribute('color'),
    base = new THREE.Color(o.colour),
    shade = new THREE.Color();
  for (let k = 0; k < colours.count; k++) {
    const i = k % (ACROSS + 1),
      t = Math.floor((k % skin) / (ACROSS + 1)) / along,
      u = Math.abs((i / ACROSS) * 2 - 1);
    shade.copy(base);
    if (u < 0.01) shade.lerp(RIB, rib - 0.45 * t);
    // Dark low down between the leaves, fresh at the rim; the underside is paler and in shade.
    shade.multiplyScalar(0.62 + 0.5 * t + 0.1 * u);
    if (k >= skin) shade.multiplyScalar(0.8);
    colours.setXYZ(k, shade.r, shade.g, shade.b);
  }
  finishAllotmentSurface(geometry, 'leaf');
}

/**
 * A cabbage as it grows in a row: some half grown, some ready, the heart pressed flat
 * under its folded leaves, the whole of it sea green with pale ribs.
 */
export function addRowCabbage(b: PlotGeometry, at: Point, seed: number) {
  const chance = (k: number) => {
    const n = Math.sin(seed * 12.99 + k * 78.23) * 43758.55;
    return n - Math.floor(n);
  };
  // From just over half grown to a good one; most of them near the top of that.
  const scale = 0.84 * (1.1 - 0.55 * chance(1) ** 2.4);
  for (let i = 0; i < 5; i++) {
    const own = Math.sin(seed * 2.3 + i * 4.1);
    leaf(
      b,
      at,
      seed + i,
      {
        turn: seed + (i * Math.PI * 2) / 5 + own * 0.3,
        radius: [0.04, 0.27, 0.4 + own * 0.05],
        height: [0.02, 0.1 + 0.03 * chance(i + 5), 0.13 + own * 0.06],
        wrap: 0.8,
        frill: 0.024,
        colour: i % 2 ? '#4a7770' : '#5c897c',
        open: true,
      },
      scale,
      1
    );
  }
  for (let i = 0; i < 3; i++)
    leaf(
      b,
      at,
      seed * 1.3 + i,
      {
        turn: seed + 0.6 + (i * Math.PI * 2) / 3,
        radius: [0.12, 0.33, 0.07 + 0.05 * chance(i + 9)],
        height: [0.05, 0.16, 0.25 + 0.02 * i],
        wrap: 1.05,
        frill: 0.012,
        colour: i ? '#7ba287' : '#8bae8c',
        open: false,
      },
      scale,
      1
    );
  const heart = new THREE.SphereGeometry(1, 8, 4)
    .scale(0.2 * scale, 0.13 * scale, 0.2 * scale)
    .translate(at[0], at[1] + 0.12 * scale, at[2]);
  b.add(heart, '#a5c29b');
  finishAllotmentSurface(heart, 'crown');
}

/** One cabbage standing on the soil at `at`, about 0.75 m across. */
export function addCabbage(b: PlotGeometry, at: Point, seed: number) {
  if (artOn('finShops')) return addRowCabbage(b, at, seed);
  // ART finShops: the rest goes when finShops is on for good.
  const size = 1 + Math.sin(seed * 1.7) * 0.08;
  for (let i = 0; i < 5; i++) {
    const own = Math.sin(seed * 2.3 + i * 4.1);
    leaf(b, at, seed + i, {
      turn: seed + (i * Math.PI * 2) / 5 + own * 0.16,
      radius: [0.04, 0.24 * size, (0.365 + own * 0.015) * size],
      height: [0.02, 0.13, (0.19 + own * 0.05) * size],
      wrap: 0.74,
      frill: 0.026,
      colour: i % 2 ? '#5c8a5b' : '#6b9764',
      open: true,
    });
  }
  for (let i = 0; i < 3; i++)
    leaf(b, at, seed * 1.3 + i, {
      turn: seed + 0.6 + (i * Math.PI * 2) / 3,
      radius: [0.1, 0.27 * size, 0.085 + 0.02 * Math.sin(seed + i)],
      height: [0.06, 0.19, (0.375 + 0.02 * i) * size],
      wrap: 1.05,
      frill: 0.006,
      colour: '#8fb679',
      open: false,
    });
  const heart = new THREE.SphereGeometry(1, 8, 4)
    .scale(0.165 * size, 0.165 * size, 0.165 * size)
    .translate(at[0], at[1] + 0.2 * size, at[2]);
  b.add(heart, '#b7cf93');
  finishAllotmentSurface(heart, 'crown');
}
