import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { EXTERIOR_LAYERS } from '../../constants/renderLayers';
import { artOn, artTerm } from '../../runtime/artSwitches';
import { onVisualTerm } from '../../runtime/visualTerms';
import { keepInsideTheEdge } from '../../shaders/insideTheEdge';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { MEND_CELLS, groundMendMap } from '../../textures/groundMends';
import { GROUND_GRAIN_STRENGTH } from '../../utils/groundGrain';
import { SLAB_JOINT_PITCH } from '../../utils/concreteSlab';
import { applyWorldSurface } from '../../utils/worldSurface';
import { treeSeed } from '../scenery/treeForms';
import {
  groundMends,
  looseGroundHere,
  readLooseGround,
  type GroundMend,
  type LooseGround,
} from './groundFineLayout';
import { YARD_WEAR_DEPTH } from './yardSurfaces';

/** Quads for every mend: one geometry, one draw for both sides of the hall. */
export function buildMendGeometry(mends: readonly GroundMend[]): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  for (const { kind, x, z, yaw, length, width, tone, opacity, along: line } of mends) {
    const [u0, v0, u1, v1] = MEND_CELLS[kind];
    if (line) {
      // A ribbon along the crack's own line, wound like the quads below.
      const base = position.length / 3;
      const last = line.length - 1;
      line.forEach(([px, pz], i) => {
        const [ax, az] = line[Math.max(0, i - 1)];
        const [bx, bz] = line[Math.min(last, i + 1)];
        const span = Math.hypot(bx - ax, bz - az);
        const [nx, nz] = [(bz - az) / span, (ax - bx) / span];
        for (const b of [0, 1]) {
          const across = (b - 0.5) * width;
          position.push(px + nx * across, 0, pz + nz * across);
          uv.push(u0 + ((u1 - u0) * i) / last, v0 + (v1 - v0) * b);
          color.push(tone, tone, tone, opacity);
        }
        const o = base + i * 2;
        if (i < last) index.push(o, o + 2, o + 3, o, o + 3, o + 1);
      });
      continue;
    }
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const base = position.length / 3;
    // Length runs along local z at yaw 0, up the road.
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const along = (a - 0.5) * length;
      const across = (b - 0.5) * width;
      position.push(x + across * cos + along * sin, 0, z - across * sin + along * cos);
      uv.push(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b);
      color.push(tone, tone, tone, opacity);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  const normal = new Float32Array(position.length);
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

function Mends() {
  const { geometry, material } = useMemo(() => {
    const material = applyWorldSurface(
      new THREE.MeshStandardMaterial({
        map: groundMendMap(),
        vertexColors: true,
        roughness: 0.86,
        metalness: 0,
        ...YARD_WEAR_DEPTH,
      }),
      'paving',
      { weatherWet: true, wetPools: 0.62 }
    );
    // endGround: a thin crack a long way off is a line, not black and white dots.
    if (artOn('endGround')) keepInsideTheEdge(material);
    return { geometry: buildMendGeometry(groundMends()), material };
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );
  return (
    <mesh
      name="ground-mends"
      position={[0, EXTERIOR_LAYERS.groundOverlay, 0]}
      geometry={geometry}
      material={material}
      renderOrder={-1}
      receiveShadow
    />
  );
}

// ---------------------------------------------------------------------------
// LOOSE GRIT, GRAIN AND LEAVES
// ---------------------------------------------------------------------------

const GRIT_MOST = 1400;
export const LEAF_MOST = 700;
/** Metres round the eye that are strewn, and the size they are strewn in at a time. */
const REACH = 5;
const CELL = 0.5;
/** Above this eye height nothing this small can be seen, and nothing is drawn. */
const EYE_MOST = 3.2;

/** A chipped stone: an octahedron knocked out of true, darker underneath. */
function stoneGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.OctahedronGeometry(1, 0);
  const position = geometry.getAttribute('position');
  const color = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const k = 0.78 + 0.34 * treeSeed([Math.round(x) * 2, 0, Math.round(z + y * 3) * 3], 5);
    position.setXYZ(i, x * k + y * 0.18, y * k, z * k - y * 0.12);
    color.fill(y < -0.5 ? 0.45 : 1, i * 3, i * 3 + 3);
  }
  geometry.computeVertexNormals();
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geometry;
}

/** A fallen leaf: pointed, folded along its rib and curled at the tip. */
function leafGeometry(): THREE.BufferGeometry {
  const rib = [
    [0, 0.02, -1],
    [0, 0.0, -0.1],
    [0, 0.2, 1],
  ];
  const sides = [-1, 1].map((s) => [
    [s * 0.5, 0.16, -0.42],
    [s * 0.44, 0.24, 0.36],
  ]);
  const position: number[] = [];
  const tri = (...points: number[][]) => points.forEach((p) => position.push(...p));
  for (const [low, high] of sides) {
    tri(rib[0], low, rib[1]);
    tri(rib[1], low, high);
    tri(rib[1], high, rib[2]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute(
    'color',
    new THREE.BufferAttribute(new Float32Array(position.length).fill(1), 3)
  );
  geometry.computeVertexNormals();
  return geometry;
}

const GRIT_TONES = ['#7d7973', '#625f5b', '#8f8575', '#4c4b4e', '#9a9285'].map(
  (hex) => new THREE.Color(hex)
);
const GRAIN_TONES = ['#c79a4e', '#b5853c', '#d3ab63'].map((hex) => new THREE.Color(hex));
const LEAF_TONES = ['#8a6a35', '#6f4d2a', '#8f7538', '#6b6a35', '#5d4326'].map(
  (hex) => new THREE.Color(hex)
);

/**
 * What lies in each half metre round the eye, kept as the eye moves: a ring of
 * cells that wraps, so a step works out one new row and the rest is read back.
 * Every piece belongs to its own spot on the ground, so walking away and back
 * finds the same stone.
 */
const RING = 2 * Math.ceil(REACH / CELL) + 2;
const CELL_MOST = 28;
/** Per piece: x, z, size, tone, yaw, and what it is (0 grit, 1 grain, 2 leaf). */
const FIELDS = 6;
const cellKeyI = new Int32Array(RING * RING).fill(0x7fffffff);
const cellKeyJ = new Int32Array(RING * RING).fill(0x7fffffff);
const cellCount = new Uint8Array(RING * RING);
const pieces = new Float32Array(RING * RING * CELL_MOST * FIELDS);

const _seed: [number, number, number] = [0, 0, 0];
const _here: LooseGround = { amount: 0, leaves: 0, grain: 0, edge: 0 };

const wrap = (value: number, by: number): number => ((value % by) + by) % by;

const onJoint = (at: number, pitch: number): boolean => (wrap(at, pitch) + 1) % pitch < 2;

/** The ring's slot for a cell, filled if another cell had it. */
function cellAt(i: number, j: number): number {
  const slot = wrap(j, RING) * RING + wrap(i, RING);
  if (cellKeyI[slot] === i && cellKeyJ[slot] === j) return slot;
  cellKeyI[slot] = i;
  cellKeyJ[slot] = j;
  cellCount[slot] = 0;
  const x = (i + 0.5) * CELL;
  const z = (j + 0.5) * CELL;
  if (!looseGroundHere(x, z)) return slot;
  readLooseGround(x, z, _here);
  if (_here.amount === 0 && _here.edge === 0) return slot;
  // Look harder where something gathers: by an edge, or on a slab joint.
  const pitch = SLAB_JOINT_PITCH / CELL;
  const joint = onJoint(i, pitch) || onJoint(j, pitch);
  const tries = _here.edge < 0.7 ? 48 : joint ? 22 : _here.grain > 0.1 ? 14 : 4;
  _seed[0] = i * 0.731;
  _seed[2] = j * 0.917;
  let found = 0;
  for (let k = 0; k < tries && found < CELL_MOST; k += 1) {
    const px = (i + treeSeed(_seed, 100 + k)) * CELL;
    const pz = (j + treeSeed(_seed, 150 + k)) * CELL;
    if (treeSeed(_seed, 200 + k) > readLooseGround(px, pz, _here).amount) continue;
    const what = treeSeed(_seed, 250 + k);
    const at = (slot * CELL_MOST + found) * FIELDS;
    pieces[at] = px;
    pieces[at + 1] = pz;
    pieces[at + 2] = treeSeed(_seed, 300 + k);
    pieces[at + 3] = treeSeed(_seed, 350 + k);
    pieces[at + 4] = treeSeed(_seed, 400 + k) * Math.PI * 2;
    pieces[at + 5] = what < _here.leaves ? 2 : what < _here.leaves + _here.grain ? 1 : 0;
    found += 1;
  }
  cellCount[slot] = found;
  return slot;
}

const _matrix = new THREE.Matrix4();
const _place = new THREE.Vector3();
const _size = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _euler = new THREE.Euler();

const aim = (mesh: THREE.InstancedMesh, count: number, x: number, z: number): void => {
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.boundingSphere ??= new THREE.Sphere();
  mesh.boundingSphere.center.set(x, 0, z);
  mesh.boundingSphere.radius = REACH + CELL;
};

/**
 * Strew the ground round (x, z). Pieces shrink to nothing toward `REACH`, so
 * none pops in.
 */
export function strewGround(
  x: number,
  z: number,
  grit: THREE.InstancedMesh,
  leaves: THREE.InstancedMesh
): void {
  let stones = 0;
  let fallen = 0;
  const steps = Math.ceil(REACH / CELL);
  const ci = Math.floor(x / CELL);
  const cj = Math.floor(z / CELL);
  for (let j = cj - steps; j <= cj + steps; j += 1)
    for (let i = ci - steps; i <= ci + steps; i += 1) {
      if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) > REACH) continue;
      const slot = cellAt(i, j);
      for (let k = 0; k < cellCount[slot]; k += 1) {
        const at = (slot * CELL_MOST + k) * FIELDS;
        const px = pieces[at];
        const pz = pieces[at + 1];
        const near = Math.min(1, (1 - Math.hypot(px - x, pz - z) / REACH) * 2.6);
        if (near <= 0) continue;
        const size = pieces[at + 2];
        const tone = pieces[at + 3];
        const yaw = pieces[at + 4];
        const kind = pieces[at + 5];
        if (kind === 2 ? fallen >= LEAF_MOST : stones >= GRIT_MOST) continue;
        let tones = GRIT_TONES;
        if (kind === 2) {
          const s = (0.02 + size * 0.018) * near;
          tones = LEAF_TONES;
          _size.set(s, s * (0.6 + tone), s);
          _euler.set((tone - 0.5) * 0.3, yaw, (size - 0.5) * 0.3);
          _place.set(px, EXTERIOR_LAYERS.ground + 0.004, pz);
        } else if (kind === 1) {
          tones = GRAIN_TONES;
          _size.set(0.0017 * near, 0.0016 * near, 0.0036 * near);
          _euler.set(0, yaw, 0);
          _place.set(px, EXTERIOR_LAYERS.ground + 0.0015, pz);
        } else {
          // Mostly crumbs, now and then a real stone.
          const s = (0.003 + 0.011 * size ** 4 + 0.003 * size) * near;
          _size.set(s, s * 0.72, s * (0.8 + tone * 0.5));
          _euler.set(size * 2, yaw, tone * 2);
          _place.set(px, EXTERIOR_LAYERS.ground + s * 0.45, pz);
        }
        _matrix.compose(_place, _turn.setFromEuler(_euler), _size);
        const mesh = kind === 2 ? leaves : grit;
        const to = kind === 2 ? fallen++ : stones++;
        mesh.setMatrixAt(to, _matrix);
        mesh.setColorAt(to, tones[Math.min(tones.length - 1, Math.floor(tone * tones.length))]);
      }
    }
  aim(grit, stones, x, z);
  aim(leaves, fallen, x, z);
}

/** Two small draws while an eye is near the ground outdoors, none otherwise. */
function LooseMatter() {
  const grit = useRef<THREE.InstancedMesh>(null);
  const leaves = useRef<THREE.InstancedMesh>(null);
  const strewn = useRef({ x: Infinity, z: Infinity });
  const { stone, leaf, material } = useMemo(
    () => ({
      stone: stoneGeometry(),
      leaf: leafGeometry(),
      material: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
    }),
    []
  );
  useEffect(
    () => () => {
      stone.dispose();
      leaf.dispose();
      material.dispose();
    },
    [stone, leaf, material]
  );
  useLayoutEffect(() => {
    // Made now, with the buffers: colour added later would need a new program.
    for (const mesh of [grit.current, leaves.current]) {
      if (!mesh) continue;
      mesh.setColorAt(0, GRIT_TONES[0]);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
    }
  }, []);
  useFrame(({ camera }) => {
    if (!grit.current || !leaves.current) return;
    const eye = camera.matrixWorld.elements;
    const x = eye[12];
    const z = eye[14];
    const near = eye[13] < EYE_MOST && eye[13] > EXTERIOR_LAYERS.ground && looseGroundHere(x, z);
    grit.current.visible = near;
    leaves.current.visible = near;
    if (!near || Math.hypot(x - strewn.current.x, z - strewn.current.z) < 0.4) return;
    strewn.current.x = x;
    strewn.current.z = z;
    strewGround(x, z, grit.current, leaves.current);
  });
  return (
    <group name="ground-loose-matter">
      <instancedMesh
        name="ground-grit"
        ref={grit}
        args={[stone, material, GRIT_MOST]}
        receiveShadow
      />
      <instancedMesh
        name="ground-leaves"
        ref={leaves}
        args={[leaf, material, LEAF_MOST]}
        receiveShadow
      />
    </group>
  );
}

/**
 * THE GROUND BY YOUR FEET (art entry D13), all of it off on Low: the fine grain
 * in every outdoor tarmac and concrete (`groundGrain.ts`, set here), cracks and
 * mends in the lanes and the valley road, and what lies loose along the edges.
 */
export function GroundFine() {
  const low = useGraphicsStore((state) => state.graphics.quality === 'low');
  useEffect(() => {
    const term = artTerm('D13');
    const set = () => {
      GROUND_GRAIN_STRENGTH.value = low ? 0 : Math.max(0, Math.min(1, term.value));
    };
    set();
    const stop = onVisualTerm('artD13', set);
    return () => {
      stop();
      GROUND_GRAIN_STRENGTH.value = 0;
    };
  }, [low]);
  if (low) return null;
  return (
    <>
      <Mends />
      <LooseMatter />
    </>
  );
}
