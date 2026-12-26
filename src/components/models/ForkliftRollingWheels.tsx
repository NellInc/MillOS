import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ForkliftHandling } from './forkliftHandling';

/**
 * The authored forklift's wheels, one at a time (art entry D3). The file has
 * each axle as one piece, so both its wheels turned together and the back
 * pair steered about the middle of the truck. Here each axle is cut in two:
 * tyre and steel for each wheel, turning on its own hub and its own kingpin.
 * The same four draws an axle, and the same triangles, as the pieces it hides.
 *
 * The group they stand in is held level by `rockForklift` while the body dips
 * and leans above it, so the tyres stay on the floor.
 */

type WheelPart = 'rubber' | 'steel';
interface RollingWheel {
  /** Hub centre in vehicle metres. */
  centre: THREE.Vector3;
  radius: number;
  rubber: THREE.BufferGeometry;
  steel: THREE.BufferGeometry;
}

/** Triangles of one mesh on one side, in vehicle metres, without its index. */
function cutSide(
  mesh: THREE.Mesh,
  toVehicle: THREE.Matrix4,
  side: 1 | -1
): THREE.BufferGeometry | null {
  const source = mesh.geometry;
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  const index = source.getIndex();
  const count = index ? index.count : position.count;
  const positions: number[] = [];
  const normals: number[] = [];
  const point = new THREE.Vector3();
  const place = toVehicle.clone().multiply(mesh.matrixWorld);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(place);
  for (let i = 0; i < count; i += 3) {
    let middle = 0;
    const triangle: number[] = [];
    const facing: number[] = [];
    for (let k = 0; k < 3; k += 1) {
      const at = index ? index.getX(i + k) : i + k;
      point.fromBufferAttribute(position, at).applyMatrix4(place);
      middle += point.x;
      triangle.push(point.x, point.y, point.z);
      if (normal) {
        point.fromBufferAttribute(normal, at).applyMatrix3(normalMatrix).normalize();
        facing.push(point.x, point.y, point.z);
      }
    }
    if (middle * side <= 0) continue;
    positions.push(...triangle);
    normals.push(...facing);
  }
  if (!positions.length) return null;
  const cut = new THREE.BufferGeometry();
  cut.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length) cut.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  else cut.computeVertexNormals();
  return cut;
}

/** Both forklifts are the one model, so they share the cut. */
const cutByModel = new WeakMap<THREE.BufferGeometry, RollingWheel[]>();

/** Front +x, front -x, rear +x, rear -x: the order `ForkliftSway.rolled` counts in. */
export function cutForkliftWheels(
  root: THREE.Object3D,
  front: THREE.Object3D,
  rear: THREE.Object3D
): RollingWheel[] {
  let first: THREE.BufferGeometry | undefined;
  front.traverse((child) => {
    first ??= (child as THREE.Mesh).geometry;
  });
  const known = first && cutByModel.get(first);
  if (known) return known;
  root.updateWorldMatrix(true, true);
  const toVehicle = root.matrixWorld.clone().invert();
  const wheels: RollingWheel[] = [];
  for (const axle of [front, rear])
    for (const side of [1, -1] as const) {
      const parts: Record<WheelPart, THREE.BufferGeometry[]> = { rubber: [], steel: [] };
      axle.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const name = (mesh.material as THREE.Material).name;
        const cut = cutSide(mesh, toVehicle, side);
        if (cut) parts[name === 'industrial-rubber' ? 'rubber' : 'steel'].push(cut);
      });
      const rubber = mergeGeometries(parts.rubber, false);
      const steel = mergeGeometries(parts.steel, false);
      if (!rubber || !steel) throw new Error('The forklift has no wheel here to cut');
      rubber.computeBoundingBox();
      const centre = rubber.boundingBox!.getCenter(new THREE.Vector3());
      const size = rubber.boundingBox!.getSize(new THREE.Vector3());
      for (const geometry of [rubber, steel]) {
        geometry.translate(-centre.x, -centre.y, -centre.z);
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      }
      wheels.push({ centre, radius: Math.max(size.y, size.z) / 2, rubber, steel });
      [...parts.rubber, ...parts.steel].forEach((geometry) => geometry.dispose());
    }
  if (first) cutByModel.set(first, wheels);
  return wheels;
}

/**
 * The shell closes each back wheel into a well just deep enough for a wheel
 * that points straight ahead (`forklift-chassis-unit.py`: arch radius 0.285,
 * wall at 0.31, hub boss at 0.33). Near full lock the inner half of the tyre
 * ran into that wall. A real steer axle turns in an open pocket, so while D3
 * is on the wall and its boss stand this much further in: the same triangles,
 * and nothing outside the arch moves.
 */
const WELL_DEEPER = 0.25;
const WELL_RADIUS = 0.287;
/** The rim further behind the hub than this stays: the bumper's ends are let into the shell there. */
const WELL_BEHIND = 0.2;

/** Deepens the back wells of a shell this forklift alone draws. Returns the way back. */
export function openForkliftWheelWells(
  shell: THREE.Mesh,
  root: THREE.Object3D,
  wheels: readonly Pick<RollingWheel, 'centre'>[]
): () => void {
  const position = shell.geometry.getAttribute('position') as THREE.BufferAttribute;
  const before = position.array.slice();
  root.updateWorldMatrix(true, true);
  const toVehicle = root.matrixWorld.clone().invert().multiply(shell.matrixWorld);
  const toShell = toVehicle.clone().invert();
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i).applyMatrix4(toVehicle);
    const { centre } = wheels[point.x > 0 ? 2 : 3];
    const deep = Math.abs(point.x);
    if (deep < 0.28 || deep > 0.335) continue;
    if (Math.hypot(point.y - centre.y, point.z - centre.z) > WELL_RADIUS) continue;
    if (point.z < centre.z - WELL_BEHIND) continue;
    point.x -= Math.sign(point.x) * WELL_DEEPER;
    point.applyMatrix4(toShell);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  position.needsUpdate = true;
  return () => {
    position.array.set(before);
    position.needsUpdate = true;
  };
}

export const ForkliftRollingWheels: React.FC<{
  handling: ForkliftHandling;
  /** The body shell, and the model file's own copy of it, which every forklift shares. */
  shellRef: React.RefObject<THREE.Mesh | null>;
  sharedShell: THREE.BufferGeometry | undefined;
  root: THREE.Object3D;
  front: THREE.Object3D;
  rear: THREE.Object3D;
  rubber: THREE.Material;
  steel: THREE.Material;
}> = ({ handling, shellRef, sharedShell, root, front, rear, rubber, steel }) => {
  const groundRef = useRef<THREE.Group>(null);
  const wheels = useMemo(() => cutForkliftWheels(root, front, rear), [root, front, rear]);
  useLayoutEffect(() => {
    const ground = groundRef.current;
    if (!ground) return undefined;
    front.visible = false;
    rear.visible = false;
    handling.ground = ground;
    handling.wheels = [...ground.children];
    return () => {
      front.visible = true;
      rear.visible = true;
      handling.ground = null;
      handling.wheels = [];
    };
  }, [front, rear, handling, wheels]);

  // The finished shell arrives after the model does, and a new clone brings its own.
  const openedRef = useRef<{ geometry: THREE.BufferGeometry; close: () => void } | null>(null);
  useFrame(() => {
    const shell = shellRef.current;
    if (!shell || shell.geometry === sharedShell) return;
    if (openedRef.current?.geometry === shell.geometry) return;
    openedRef.current?.close();
    openedRef.current = {
      geometry: shell.geometry,
      close: openForkliftWheelWells(shell, root, wheels),
    };
  });
  useLayoutEffect(
    () => () => {
      openedRef.current?.close();
      openedRef.current = null;
    },
    []
  );
  return (
    <group ref={groundRef} name="forklift-rolling-wheels">
      {wheels.map((wheel, i) => (
        <group
          key={i}
          position={wheel.centre}
          userData={{ radius: wheel.radius, hub: wheel.centre.x }}
        >
          <mesh geometry={wheel.rubber} material={rubber} castShadow receiveShadow dispose={null} />
          <mesh geometry={wheel.steel} material={steel} castShadow receiveShadow dispose={null} />
        </group>
      ))}
    </group>
  );
};
