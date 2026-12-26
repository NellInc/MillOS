import * as THREE from 'three';
import { QUADRUPED_FRAMES, type QuadrupedFrame } from '../livelyQuadruped';
import type { LyingShape } from '../lyingShape';
import type { Skin } from './bodyShape';

/**
 * How a young animal differs from a grown one (art entry G7). A calf is not a
 * small cow: long legs under a short light barrel, a big head with a short
 * face, big eyes. Everything is measured on the delivered animal, in its
 * metres, and the same change is made to the skin and to the frame its small
 * skeleton is fitted from.
 */
export type YoungId = 'cow' | 'sheep' | 'pig';
interface Build {
  /** Legs longer; barrel shallower, narrower and shorter; head larger and its face shorter. */
  leg: number;
  deep: number;
  wide: number;
  long: number;
  head: number;
  face: number;
  /** Where the face begins, ahead of the poll. */
  brow: number;
  /** How far the wool or the hide is smoothed. */
  smooth: number;
  eye: number;
}
const BUILDS: Record<YoungId, Build> = {
  cow: {
    leg: 1.24,
    deep: 0.74,
    wide: 0.74,
    long: 0.76,
    head: 1.12,
    face: 0.66,
    brow: 0.12,
    smooth: 0.15,
    eye: 1.25,
  },
  sheep: {
    leg: 1.45,
    deep: 0.72,
    wide: 0.66,
    long: 0.74,
    head: 1.12,
    face: 0.62,
    brow: 0.05,
    smooth: 0.62,
    eye: 1.25,
  },
  pig: {
    leg: 1.12,
    deep: 0.8,
    wide: 0.72,
    long: 0.84,
    head: 1.08,
    face: 0.8,
    brow: 0.1,
    smooth: 0.1,
    eye: 1.2,
  },
};

const smooth = THREE.MathUtils.smoothstep;

/** The change of build as a map of the animal's own space. */
export function youngSpace(kind: YoungId) {
  const build = BUILDS[kind];
  const frame = QUADRUPED_FRAMES[kind];
  const [py, pz] = frame.neck[2].at;
  const [dy, dz] = frame.neck[2].along;
  const height = (y: number) =>
    y < frame.belly ? y * build.leg : frame.belly * build.leg + (y - frame.belly) * build.deep;
  const pivot = new THREE.Vector3(0, height(py), pz * build.long);
  const at = (p: THREE.Vector3, out = new THREE.Vector3()) => {
    const { x, y, z } = p;
    const past = (y - py) * dy + (z - pz) * dz;
    const head = smooth(past, -0.1, 0.06) * smooth(y, py - 0.3, py - 0.18);
    // A leg keeps its thickness; the barrel over it gives.
    const wide = THREE.MathUtils.lerp(
      1 - (1 - build.wide) * 0.75,
      build.wide,
      smooth(y, 0, frame.belly * 1.3)
    );
    const face = Math.max(0, past - build.brow) * (1 - build.face);
    out.set(x * wide + (x * build.head - x * wide) * head, height(y), z * build.long);
    out.y += (pivot.y + (y - py - face * dy) * build.head - out.y) * head;
    out.z += (pivot.z + (z - pz - face * dz) * build.head - out.z) * head;
    return out;
  };
  return { build, height, at };
}

/** The grown animal's frame for the young one's skin. */
export function youngFrame(kind: YoungId): QuadrupedFrame {
  const frame = QUADRUPED_FRAMES[kind];
  const { build, height } = youngSpace(kind);
  const { leg, deep, wide, long } = build;
  const rest = frame.rest!;
  const legWay = (way: LyingShape['fore']) =>
    way.map(([out, up, ahead]) => [out * wide, up, ahead * leg * 0.9] as const);
  const on = ([x, y, z]: readonly number[]) => [x * wide, height(y), z * long] as const;
  return {
    ...frame,
    neck: frame.neck.map(({ at: [y, z], along, soft }) => ({
      at: [height(y), z * long] as const,
      along,
      soft: soft * 0.85,
    })),
    hip: height(frame.hip),
    knee: height(frame.knee),
    hoof: height(frame.hoof),
    bend: frame.bend * leg,
    reach: [frame.reach[0] * leg, frame.reach[1] * leg],
    rise: [height(frame.rise[0]), height(frame.rise[1])],
    belly: height(frame.belly),
    gait: { ...frame.gait, lift: frame.gait.lift * 1.25 },
    graze: {
      ...frame.graze,
      drop: frame.graze.drop + frame.belly * (leg - 1) * 0.7,
      stretch: frame.graze.stretch * 1.1,
      step: frame.graze.step * 1.2,
    },
    rest: {
      ...rest,
      press: rest.press * 0.8,
      spread: rest.spread * 0.8,
      thigh: rest.thigh * wide,
      sag: rest.sag * deep,
      round: rest.round * deep,
      leg: [height(rest.leg[0]), height(rest.leg[1])],
      fore: legWay(rest.fore),
      foreFree: legWay(rest.foreFree),
      hind: legWay(rest.hind),
      under: legWay(rest.under),
      tail: rest.tail && {
        tip: height(rest.tail.tip),
        root: height(rest.tail.root),
        way: rest.tail.way.map(([x, y, z]) => [x * wide, y * deep, z * long] as const),
      },
    },
    tail: frame.tail && {
      on: on(frame.tail.on),
      root: on(frame.tail.root),
      tip: height(frame.tail.tip),
      within: {
        x: [frame.tail.within.x[0] * wide, frame.tail.within.x[1] * wide],
        y: height(frame.tail.within.y),
        z: frame.tail.within.z * long,
      },
    },
  };
}

/** Evens a skin out: every place goes part of the way to the middle of its neighbours, twice over. */
export function smoothSkin(
  skin: Skin,
  share: number,
  rounds: number,
  on: (p: THREE.Vector3) => number
) {
  const heads = [...skin.near.keys()];
  for (let r = 0; r < rounds; r += 1) {
    const next = heads.map((v) => {
      const own = skin.points[v].clone();
      const much = share * on(own);
      const mean = new THREE.Vector3();
      const ring = skin.near.get(v)!;
      for (const w of ring) mean.addScaledVector(skin.points[w], 1 / ring.size);
      return own.lerp(mean, much);
    });
    heads.forEach((v, i) => skin.points[v].copy(next[i]));
  }
  skin.at.forEach((head, v) => skin.points[v].copy(skin.points[head]));
}

/** A calf has no bag of milk under it: the skin there goes up into the belly. */
export function dryUdder(skin: Skin) {
  for (const p of skin.points)
    if (Math.abs(p.x) < 0.13 && p.y < 0.47 && p.y > 0.29 && p.z > -0.66 && p.z < -0.2)
      p.y = 0.45 + (p.y - 0.45) * 0.12;
}
