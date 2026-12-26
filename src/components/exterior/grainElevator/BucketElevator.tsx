/**
 * THE GRAIN ELEVATOR AT WORK (art entry B12). The tower's own steelwork and
 * foundation stay in `GrainElevator`; this is its cased legs, head house and
 * roof, the buckets that climb while wheat is coming in, the gallery over the
 * silos and the covered troughs from the yard's two grates.
 */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { POLYGON_OFFSET, RENDER_ORDER } from '../../../constants/renderLayers';
import { BULK_STORAGE_GALLERY, SITE_LAYOUT } from '../../../constants/siteLayout';
import { lampLitMaterial } from '../../../utils/lampLitCopy';
import { applyWorldSurface } from '../../../utils/worldSurface';
import { useDrawnFromTheStart } from '../../truckbay/drawnFromTheStart';
import { GRAIN_INTAKE_NOW } from '../../truckbay/grainTipMotion';
import { EXTERIOR_LAMP_LEVEL } from '../ExteriorLighting';
import { BUCKETS, ELEVATOR_NOW, fullBuckets, stepElevator, strandShift } from './elevatorMotion';
import { buildDrum, buildGallery, drumZ, GALLERY, type GallerySpan } from './galleryParts';
import { receivingTroughGeometry, yardTroughGeometry } from './intakeTrough';
import { madeInTwo, madeOnce } from './partShapes';
import {
  bucketGeometry,
  bucketWheatGeometry,
  glassGeometry,
  LEG,
  liningGeometry,
  liningLitGeometry,
  towerGeometry,
} from './towerParts';

const PAINT = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'grain-elevator-paint',
    vertexColors: true,
    roughness: 0.56,
    metalness: 0,
  }),
  'painted',
  { grime: 0.12, weatherWet: true }
);
const TROUGH_STEEL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'intake-trough',
    vertexColors: true,
    roughness: 0.72,
    metalness: 0,
    envMapIntensity: 0.72,
  }),
  'metal',
  { weatherWet: true }
);
const LINING = new THREE.MeshStandardMaterial({
  name: 'grain-elevator-lining',
  vertexColors: true,
  emissive: '#ffc98a',
  emissiveIntensity: 0,
  roughness: 0.8,
  metalness: 0,
});
const BUCKET = new THREE.MeshStandardMaterial({
  name: 'grain-elevator-bucket',
  vertexColors: true,
  emissive: '#ffc98a',
  emissiveIntensity: 0,
  roughness: 0.5,
  metalness: 0.15,
});
const WHEAT = new THREE.MeshStandardMaterial({
  name: 'grain-elevator-wheat',
  vertexColors: true,
  emissive: '#c98a3a',
  emissiveIntensity: 0,
  roughness: 0.8,
  metalness: 0,
});
const GLASS = new THREE.MeshStandardMaterial({
  name: 'grain-elevator-glass',
  color: '#a9bcbd',
  roughness: 0.08,
  metalness: 0,
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
  envMapIntensity: 1.1,
});

/** What the lamps in the legs throw on the lining, drawn only while they are on. */
const LINING_LIT = lampLitMaterial('grain-elevator-lining-lit');
// The casing stands a centimetre before the lining: an offset that grows with the slope, as
// that material has it, let the light through at the casing's edges.
LINING_LIT.polygonOffsetFactor = POLYGON_OFFSET.litCopyBehindCasing.factor;
/** And what is left of it everywhere in there. A glow of its own hides the plates' paint and seams. */
const LEG_LAMPS = 0.035;
/** Past this a bucket is a pixel or two, and the drum less. */
const BUCKET_METRES = 230;
const DRUM_METRES = 110;
/** Past this the fittings (frames, straps, hatches, posts) and the plates in the ground are not drawn. */
const FITTING_METRES = 170;
const STILL = { noStaticBatch: true, dynamic: true } as const;

const matrix = new THREE.Matrix4();
/** One strand of buckets, a pitch apart, the lowest at the origin. */
function placeStrand(mesh: THREE.InstancedMesh, side: number): void {
  for (let k = 0; k < BUCKETS.count; k += 1) {
    // The empty strand hangs mouth down on the belt's other side.
    if (side > 0) matrix.makeRotationZ(Math.PI);
    else matrix.identity();
    mesh.setMatrixAt(k, matrix.setPosition(0, k * BUCKETS.pitch, 0));
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(0, (BUCKETS.count * BUCKETS.pitch) / 2, 0),
    BUCKETS.count * BUCKETS.pitch * 0.52
  );
}

/** Belt, buckets and wheat, moved whole. */
function Buckets() {
  const root = useRef<THREE.Group>(null);
  const waiting = useDrawnFromTheStart(root);
  const up = useRef<THREE.InstancedMesh>(null);
  const down = useRef<THREE.InstancedMesh>(null);
  const wheat = useRef<THREE.InstancedMesh>(null);
  const glass = useRef<THREE.Mesh>(null);
  const lit = useRef<THREE.Mesh>(null);
  const full = useMemo(() => ({ first: 0, count: 0 }), []);
  useLayoutEffect(() => {
    if (up.current) placeStrand(up.current, -1);
    if (wheat.current) placeStrand(wheat.current, -1);
    if (down.current) placeStrand(down.current, 1);
  }, []);
  useFrame(({ camera }) => {
    const now = ELEVATOR_NOW;
    stepElevator(now, GRAIN_INTAKE_NOW);
    LINING.emissiveIntensity = EXTERIOR_LAMP_LEVEL.value * LEG_LAMPS;
    LINING_LIT.opacity = EXTERIOR_LAMP_LEVEL.value;
    if (lit.current) lit.current.visible = waiting.current || EXTERIOR_LAMP_LEVEL.value > 0.01;
    BUCKET.emissiveIntensity = EXTERIOR_LAMP_LEVEL.value * 0.1;
    // By day a little of the light that finds its way through the glass, or the wheat reads as mud.
    WHEAT.emissiveIntensity = 0.16 + EXTERIOR_LAMP_LEVEL.value * 0.2;
    const [x, , z] = SITE_LAYOUT.bulkStorage.elevator.position;
    const near =
      waiting.current || Math.hypot(camera.position.x - x, camera.position.z - z) < BUCKET_METRES;
    if (glass.current) glass.current.visible = near;
    if (!up.current || !down.current || !wheat.current) return;
    up.current.visible = near;
    down.current.visible = near;
    const shift = strandShift(now.travel);
    up.current.position.y = BUCKETS.firstY + shift;
    down.current.position.y = BUCKETS.firstY + BUCKETS.pitch - shift;
    fullBuckets(now, full);
    wheat.current.visible = near && (full.count > 0 || waiting.current);
    wheat.current.count = Math.max(1, full.count);
    wheat.current.position.y = BUCKETS.firstY + full.first * BUCKETS.pitch + shift;
  });
  return (
    <group ref={root} userData={STILL}>
      <instancedMesh
        ref={up}
        name="grain-elevator-buckets-up"
        args={[bucketGeometry(), BUCKET, BUCKETS.count]}
        position={[-LEG.beltX - 0.016, BUCKETS.firstY, 0]}
        receiveShadow
        dispose={null}
      />
      <instancedMesh
        ref={down}
        name="grain-elevator-buckets-down"
        args={[bucketGeometry(), BUCKET, BUCKETS.count]}
        position={[LEG.beltX + 0.016, BUCKETS.firstY, 0]}
        receiveShadow
        dispose={null}
      />
      <instancedMesh
        ref={wheat}
        name="grain-elevator-wheat"
        args={[bucketWheatGeometry(), WHEAT, BUCKETS.count]}
        position={[-LEG.beltX - 0.016, BUCKETS.firstY, 0]}
        receiveShadow
        dispose={null}
      />
      <mesh
        ref={lit}
        name="grain-elevator-lining-lit"
        geometry={liningLitGeometry()}
        material={LINING_LIT}
        dispose={null}
      />
      <mesh
        ref={glass}
        name="grain-elevator-glass"
        geometry={glassGeometry()}
        material={GLASS}
        dispose={null}
      />
    </group>
  );
}

/** A mesh nobody misses from further than `metres`, measured on the ground from its own middle. */
function UpTo({
  metres,
  geometry,
  material,
  renderOrder,
}: {
  metres: number;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  renderOrder?: number;
}) {
  const mesh = useRef<THREE.Mesh>(null);
  const middle = useMemo(() => {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return new THREE.Vector3();
  }, [geometry]);
  useFrame(({ camera }) => {
    if (!mesh.current) return;
    middle.copy(geometry.boundingSphere!.center).applyMatrix4(mesh.current.matrixWorld);
    mesh.current.visible =
      Math.hypot(camera.position.x - middle.x, camera.position.z - middle.z) < metres;
  });
  return (
    <mesh
      ref={mesh}
      name={geometry.name}
      geometry={geometry}
      material={material}
      renderOrder={renderOrder}
      receiveShadow
      userData={STILL}
      dispose={null}
    />
  );
}

/** Goes inside the tower's group, in place of its plain legs, head house and roof. */
export function BucketElevatorBody() {
  return (
    <>
      <mesh
        name="grain-elevator-tower"
        geometry={towerGeometry().outline}
        material={PAINT}
        castShadow
        receiveShadow
        dispose={null}
      />
      <UpTo metres={FITTING_METRES} geometry={towerGeometry().fittings} material={PAINT} />
      <mesh
        name="grain-elevator-lining"
        geometry={liningGeometry()}
        material={LINING}
        receiveShadow
        userData={STILL}
        dispose={null}
      />
      <Buckets />
    </>
  );
}

const { head, nearBin, farBin } = BULK_STORAGE_GALLERY;
const FORWARD = new THREE.Vector3(0, 0, 1);
interface Placed {
  readonly key: string;
  readonly span: GallerySpan;
  readonly position: THREE.Vector3;
  readonly quaternion: THREE.Quaternion;
  readonly geometry: ReturnType<typeof madeInTwo>;
}
function place(
  key: string,
  start: readonly [number, number, number],
  end: readonly [number, number, number],
  open: Omit<GallerySpan, 'length'>
): Placed {
  const [a, b] = [new THREE.Vector3(...start), new THREE.Vector3(...end)];
  const span = { ...open, length: a.distanceTo(b) };
  return {
    key,
    span,
    position: a.clone().add(b).multiplyScalar(0.5),
    quaternion: new THREE.Quaternion().setFromUnitVectors(FORWARD, b.sub(a).normalize()),
    geometry: madeInTwo(`bulk-gallery-${key}`, (g, near) => buildGallery(g, near, span)),
  };
}
/** The two spans: from under the head house down to the first silo, then level along the rest. */
export const GALLERY_SPANS: readonly Placed[] = [
  place('head', head, nearBin, { walkFrom: 3.8, coverFrom: 1.05, closed: false }),
  place('bins', nearBin, farBin, { walkFrom: 0, coverFrom: 0.6, closed: true }),
];
const drumGeometry = madeOnce('bulk-gallery-drum', buildDrum);

export function CoveredGalleries() {
  const drums = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ camera }) => {
    const angle = (ELEVATOR_NOW.travel / GALLERY.drum.radius) % (Math.PI * 2);
    GALLERY_SPANS.forEach(({ position }, i) => {
      const drum = drums.current[i];
      if (!drum) return;
      drum.visible =
        Math.hypot(camera.position.x - position.x, camera.position.z - drumWorldZ[i]) < DRUM_METRES;
      if (drum.visible) drum.rotation.x = angle;
    });
  });
  return (
    <>
      {GALLERY_SPANS.map(({ key, span, position, quaternion, geometry }, i) => (
        <group key={key} name="bulk-conveyor-gallery" position={position} quaternion={quaternion}>
          <mesh
            name="gallery-covered-conveyor"
            geometry={geometry().outline}
            material={PAINT}
            castShadow
            receiveShadow
            dispose={null}
          />
          <UpTo metres={FITTING_METRES} geometry={geometry().fittings} material={PAINT} />
          <mesh
            ref={(mesh) => {
              drums.current[i] = mesh;
            }}
            name="gallery-drive-drum"
            geometry={drumGeometry()}
            material={PAINT}
            position={[0, GALLERY.drum.y, drumZ(span.length)]}
            userData={STILL}
            dispose={null}
          />
        </group>
      ))}
    </>
  );
}
const drumWorldZ = GALLERY_SPANS.map(
  ({ span, position, quaternion }) =>
    new THREE.Vector3(0, 0, drumZ(span.length)).applyQuaternion(quaternion).add(position).z
);

export function IntakeTroughs() {
  return (
    <group name="intake-troughs">
      {[receivingTroughGeometry, yardTroughGeometry].map((geometry) => (
        <UpTo
          key={geometry().name}
          metres={FITTING_METRES}
          geometry={geometry()}
          material={TROUGH_STEEL}
          renderOrder={RENDER_ORDER.floorMarkings + 1}
        />
      ))}
    </group>
  );
}
