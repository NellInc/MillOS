import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VACUUM_AT } from '../../constants/packingVacuum';
import type { WorkerMotionState } from '../workers/workerTypes';
import { WAND, type VacuumCue } from '../workers/vacuumWork';
import { LIVERY } from '../machines/machineLivery';
import { dressLivery } from '../machines/liveryFinish';
import { createDrum, createFloorHead, createWand, DRUM_INLET, WAND_REST } from './vacuumCraft';

const RINGS = 72;
const SIDES = 7;
const HOSE = 0.021;
/** Metres of hose from the drum to the wand. */
const HOSE_LENGTH = 4.2;
const SEEN = 48;
const FLOOR = VACUUM_AT.y + HOSE;

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const way = new THREE.Vector3();
const across = new THREE.Vector3();
const over = new THREE.Vector3();
const turn = new THREE.Quaternion();
const flat = new THREE.Quaternion();

/** The drum's frame, where nothing of it moves. */
const DRUM = new THREE.Matrix4().compose(
  new THREE.Vector3(VACUUM_AT.x, VACUUM_AT.y, VACUUM_AT.z),
  new THREE.Quaternion().setFromAxisAngle(UP, VACUUM_AT.turn),
  new THREE.Vector3(1, 1, 1)
);
const INLET = new THREE.Vector3(DRUM_INLET.x, DRUM_INLET.y, DRUM_INLET.z).applyMatrix4(DRUM);
const REST = new THREE.Vector3(WAND_REST.x, WAND_REST.y, WAND_REST.z).applyMatrix4(DRUM);
const REST_END = REST.clone().addScaledVector(UP, WAND.length);

/** A piece that is moved whole: its own corners, and where they go in the shared mesh. */
interface Piece {
  readonly from: number;
  readonly position: Float32Array;
  readonly normal: Float32Array;
}

function assemble() {
  const drum = createDrum().applyMatrix4(DRUM);
  const wand = createWand();
  const head = createFloorHead();
  const parts = [drum, wand, head];
  const solid = parts.reduce((n, part) => n + part.getAttribute('position').count, 0);
  const corners = parts.reduce((n, part) => n + part.index!.count, 0);
  const total = solid + RINGS * SIDES;
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const colour = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const index = new Uint16Array(corners + (RINGS - 1) * SIDES * 6);
  let base = 0;
  let at = 0;
  const pieces = parts.map((part): Piece => {
    const from = base;
    const p = part.getAttribute('position').array as Float32Array;
    const n = part.getAttribute('normal').array as Float32Array;
    position.set(p, base * 3);
    normal.set(n, base * 3);
    colour.set(part.getAttribute('color').array, base * 3);
    for (let i = 0; i < part.index!.count; i++) index[at++] = base + part.index!.getX(i);
    base += p.length / 3;
    return { from, position: p.slice(), normal: n.slice() };
  });
  parts.forEach((part) => part.dispose());
  // The hose: ribbed by its shade, one band light and one dark.
  const pale = new THREE.Color('#59666b');
  const dark = new THREE.Color('#2b3336');
  for (let r = 0; r < RINGS; r++)
    for (let s = 0; s < SIDES; s++)
      (r % 2 ? pale : dark).toArray(colour, (base + r * SIDES + s) * 3);
  for (let r = 0; r < RINGS - 1; r++)
    for (let s = 0; s < SIDES; s++) {
      const i = base + r * SIDES + s;
      const j = base + r * SIDES + ((s + 1) % SIDES);
      index.set([i, i + SIDES, j, j, i + SIDES, j + SIDES], at);
      at += 6;
    }
  const g = new THREE.BufferGeometry();
  const moving = (array: Float32Array) =>
    new THREE.BufferAttribute(array, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', moving(position));
  g.setAttribute('normal', moving(normal));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(VACUUM_AT.x, 0.8, VACUUM_AT.z + 0.8), 3.4);
  return { geometry: dressLivery(g), wand: pieces[1], head: pieces[2], hose: base };
}

function move(
  g: THREE.BufferGeometry,
  piece: Piece,
  place: THREE.Vector3,
  turned: THREE.Quaternion
) {
  const position = g.getAttribute('position') as THREE.BufferAttribute;
  const normal = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < piece.position.length / 3; i++) {
    c.fromArray(piece.position, i * 3)
      .applyQuaternion(turned)
      .add(place);
    position.setXYZ(piece.from + i, c.x, c.y, c.z);
    c.fromArray(piece.normal, i * 3).applyQuaternion(turned);
    normal.setXYZ(piece.from + i, c.x, c.y, c.z);
  }
}

/** The hose's own line: eight points, moved every frame, never made again. */
const knots = Array.from({ length: 8 }, () => new THREE.Vector3());
const line = new THREE.CatmullRomCurve3(knots, false, 'catmullrom', 0.5);
const behind = new THREE.Vector3();
const right = new THREE.Vector3();
const INLET_WAY = new THREE.Vector3(-1, 0, 0).transformDirection(DRUM);
/** Out of the drum, down, round in one loose bend, and up behind whoever has the wand. */
function layHose(end: THREE.Vector3, way: THREE.Vector3): void {
  behind.set(way.x, 0, way.z).addScaledVector(INLET_WAY, 0.12).normalize();
  right.crossVectors(UP, behind);
  knots[0].copy(INLET);
  knots[1].copy(INLET).addScaledVector(INLET_WAY, 0.13);
  knots[1].y -= 0.03;
  knots[2].copy(INLET).addScaledVector(INLET_WAY, 0.3).setY(FLOOR);
  knots[7].copy(end);
  knots[6].copy(end).addScaledVector(way, 0.055).addScaledVector(right, -0.045);
  // Down between the forearms, clear of the apron, and round outside the right boot.
  knots[5].copy(end).addScaledVector(right, -0.02).addScaledVector(behind, -0.07);
  knots[5].y = FLOOR + (end.y - FLOOR) * 0.5;
  // What the way between them leaves over lies in the bend.
  c.copy(end).addScaledVector(behind, 0.02).addScaledVector(right, 0.44).setY(FLOOR);
  const straight = c.distanceTo(knots[2]);
  const left = HOSE_LENGTH - (INLET.y - FLOOR) - (end.y - FLOOR) - 0.5;
  const wide = Math.min(0.62, 0.45 * Math.sqrt(Math.max(0.05, left * left - straight * straight)));
  knots[3].lerpVectors(knots[2], c, 0.22).addScaledVector(INLET_WAY, wide);
  knots[4].lerpVectors(knots[2], c, 0.84).addScaledVector(behind, wide * 0.4);
  knots[3].y = knots[4].y = FLOOR;
}

/** Lay wand, floor head and hose: the nozzle at `a`, the wand towards `b`. */
function lay({ geometry, wand, head, hose }: ReturnType<typeof assemble>, facing: number): void {
  // The wand keeps its length on the way between the clip and the hands.
  way.subVectors(b, a).normalize();
  b.copy(a).addScaledVector(way, WAND.length);
  turn.setFromUnitVectors(UP, way);
  move(geometry, wand, a, turn);
  move(geometry, head, a, flat.setFromAxisAngle(UP, facing));

  layHose(b, way);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  for (let r = 0; r < RINGS; r++) {
    const u = r / (RINGS - 1);
    line.getPoint(u, a);
    line.getPoint(Math.min(1, u + 0.004), over);
    line.getPoint(Math.max(0, u - 0.004), across);
    // Across and over are the ring's own two directions.
    over.sub(across).normalize();
    c.copy(over);
    across.crossVectors(UP, c);
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
    across.normalize();
    over.crossVectors(c, across);
    for (let s = 0; s < SIDES; s++) {
      const t = (s / SIDES) * Math.PI * 2;
      c.copy(across).multiplyScalar(Math.cos(t)).addScaledVector(over, Math.sin(t));
      const i = hose + r * SIDES + s;
      normal.setXYZ(i, c.x, c.y, c.z);
      position.setXYZ(
        i,
        a.x + c.x * HOSE,
        Math.max(VACUUM_AT.y + 0.002, a.y + c.y * HOSE),
        a.z + c.z * HOSE
      );
    }
  }
  position.needsUpdate = normal.needsUpdate = true;
}

/** All of it as it hangs all day, so that nothing lies elsewhere until the first frame. */
function assembleAtRest() {
  const parts = assemble();
  a.copy(REST);
  b.copy(REST_END);
  lay(parts, VACUUM_AT.turn);
  return parts;
}

/**
 * THE VACUUM ON THE PACKING FLOOR (B4): one mesh, one draw. The drum stands in its bay
 * all day; while the packer has the wand, wand, floor head and hose follow his hands,
 * and nothing is worked out while it hangs there or is too far off to see.
 */
export function PackingVacuum({
  roots,
  user,
  motion,
}: {
  readonly roots: RefObject<(THREE.Group | null)[]>;
  /** Whose hands: their place among the roots, and what they are doing. */
  readonly user: number;
  readonly motion: WorkerMotionState;
}) {
  const parts = useMemo(assembleAtRest, []);
  useEffect(() => () => parts.geometry.dispose(), [parts]);
  const mesh = useRef<THREE.Mesh>(null);
  const shown = useRef('rest');
  useFrame(({ camera }) => {
    const target = mesh.current;
    if (!target) return;
    target.visible =
      Math.hypot(camera.position.x - VACUUM_AT.x, camera.position.z - VACUUM_AT.z) < SEEN;
    if (!target.visible) return;
    const root = roots.current?.[user];
    const cue = motion.labTest as VacuumCue | undefined;
    const held = root && cue && 'nozzle' in cue ? cue.weight : 0;
    const key =
      held > 0
        ? `${cue!.seconds}/${held}/${root!.position.x}/${root!.position.z}/${root!.rotation.y}`
        : 'rest';
    if (shown.current === key) return;
    shown.current = key;
    a.copy(REST);
    b.copy(REST_END);
    let facing = VACUUM_AT.turn;
    if (held > 0) {
      const w = held * held * (3 - 2 * held);
      turn.setFromAxisAngle(UP, root!.rotation.y);
      c.set(cue!.nozzle.x, cue!.nozzle.y, cue!.nozzle.z).applyQuaternion(turn).add(root!.position);
      a.lerp(c, w);
      a.y += 0.12 * Math.sin(Math.PI * w);
      c.set(cue!.end.x, cue!.end.y, cue!.end.z).applyQuaternion(turn).add(root!.position);
      b.lerp(c, w);
      facing += (root!.rotation.y - VACUUM_AT.turn) * w;
    }
    lay(parts, facing);
  });
  return (
    <mesh
      ref={mesh}
      name="packing-floor-vacuum"
      geometry={parts.geometry}
      material={LIVERY}
      receiveShadow
      raycast={() => null}
      dispose={null}
    />
  );
}
