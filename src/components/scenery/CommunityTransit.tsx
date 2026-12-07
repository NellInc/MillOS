import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyVehicleSurface } from '../../utils/vehicleSurface';
import { SceneText } from '../shared/SceneText';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';

export interface CommunityBusPose {
  x: number;
  z: number;
  rotation: number;
  doorsOpen: boolean | number;
  visible: boolean;
  /** Separate service hours from the short hidden turnaround gap. */
  serviceOpen?: boolean;
}
export interface DeliveryHandcartPose {
  visible: boolean;
  position: readonly [number, number, number];
  rotation: number;
  loaded: boolean;
}
export const COMMUNITY_BUS_LAYOUT = Object.freeze({
  width: 2.2,
  length: 8,
  height: 3,
  wheelRadius: 0.42,
  doorway: Object.freeze([-1.1, 0.58, 2.4] as const),
  doorTravel: 0.65,
});
const GREEN = '#34594c';
const CREAM = '#e4d8b3';
const IRON = '#394844';
const OAK = '#98744e';
const PAINT = applyVehicleSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.1,
    envMapIntensity: 1.12,
  }),
  { grime: 0.12, grimeFloor: 0.1, grimeCeiling: 1.2, ribPitch: 0, weatherWet: true }
);
const RUBBER = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
const DAY_BUS_GLASS = new THREE.Color('#1c2f3a');
const NIGHT_BUS_GLASS = new THREE.Color('#f5dfa8');
const GLASS = new THREE.MeshStandardMaterial({
  color: '#1c2f3a',
  emissive: '#ffcf78',
  emissiveIntensity: 0,
  roughness: 0.05,
  metalness: 0,
  envMapIntensity: 1.75,
  transparent: true,
  opacity: 0.36,
  depthWrite: false,
});
const SIGN = new THREE.MeshStandardMaterial({
  color: '#ffe3a4',
  emissive: '#ffe3a4',
  emissiveIntensity: 0.72,
  roughness: 0.2,
});

const HEADLAMP = new THREE.MeshStandardMaterial({
  name: 'community-bus-headlamp-optics',
  color: '#fff2bd',
  emissive: '#ffc860',
  emissiveIntensity: 0.04,
  roughness: 0.14,
});
const REAR_LAMP = new THREE.MeshStandardMaterial({
  name: 'community-bus-rear-lamp-optics',
  color: '#a93228',
  emissive: '#ff4934',
  emissiveIntensity: 0.025,
  roughness: 0.16,
});

/** Share the existing smooth weather/dusk dimmer; these are optics, not extra sources.
 * Working if daytime lenses remain coloured and evening front/rear faces are visible.
 */
export function setCommunityBusLampLevel(level: number) {
  const night = Number.isFinite(level) ? THREE.MathUtils.clamp(level, 0, 1) : 0;
  HEADLAMP.emissiveIntensity = 0.04 + night * 2.4;
  REAR_LAMP.emissiveIntensity = 0.025 + night * 1.45;
  GLASS.color.copy(DAY_BUS_GLASS).lerp(NIGHT_BUS_GLASS, night);
  GLASS.emissiveIntensity = night * 0.72;
  GLASS.opacity = 0.36 + night * 0.24;
}

function busOptics(front: boolean) {
  const b = new PlotGeometry();
  for (const side of [-1, 1])
    b.box(
      front ? [0.23, 0.09, 0.008] : [0.115, 0.185, 0.008],
      front ? [side * 0.7, 0.97, 4.0135] : [side * 0.85, 1.07, -4.0135],
      '#ffffff'
    );
  // Flush downward ceiling lenses, part of the same existing optics draw.
  if (front) for (const z of [-2.4, -0.7, 1]) b.box([0.16, 0.025, 0.5], [0, 2.69, z], '#ffffff');
  return b.finish();
}

function busBody() {
  const b = new PlotGeometry();
  b.box([2.12, 0.14, 7.86], [0, 0.51, 0], IRON);
  // Small rolled roof corners, retaining the existing three-metre crown.
  const roof = new THREE.Shape();
  roof.moveTo(-1.1, 2.8);
  roof.lineTo(1.1, 2.8);
  roof.lineTo(1.1, 2.89);
  roof.quadraticCurveTo(1.1, 3, 0.99, 3);
  roof.lineTo(-0.99, 3);
  roof.quadraticCurveTo(-1.1, 3, -1.1, 2.89);
  roof.closePath();
  b.add(
    new THREE.ExtrudeGeometry(roof, {
      depth: 7.98,
      bevelEnabled: false,
      curveSegments: 4,
    }).translate(0, 0, -3.99),
    CREAM
  );
  b.box([1.95, 0.1, 7.6], [0, 2.75, 0], GREEN);
  // The nearside wall has a real 1.2m entrance gap. No solid box behind the doors.
  // The green panel meets the cream rail edge-on and sits 3 mm inside its face:
  // overlapping, the two shared 25 mm of both side planes in this one draw.
  for (const [side, centre, length] of [
    [1, 0, 7.98],
    [-1, -1.095, 5.79],
    [-1, 3.5, 0.98],
  ]) {
    b.box([0.077, 0.775, length], [side * 1.0585, 1.0075, centre], GREEN);
    b.box([0.08, 0.13, length], [side * 1.06, 1.46, centre], CREAM);
  }
  for (const side of [-1, 1]) {
    for (const z of [-3.9, -2.7, -1.5, -0.3, 0.9, 1.78, 3.02, 3.9])
      b.box([0.09, 1.18, 0.065], [side * 1.055, 2.13, z], CREAM);
    b.box([0.09, 0.09, 7.98], [side * 1.055, 2.69, 0], CREAM);
    for (const z of [-3.99, 3.99]) b.box([0.157, 2.16, 0.02], [side * 1.0185, 1.61, z], GREEN);
  }
  for (const z of [-3.96, 3.96]) {
    b.box([2.08, 0.83, 0.08], [0, 1.035, z], GREEN);
    b.box([2.12, 0.14, 0.09], [0, 1.48, z], CREAM);
    b.box([2.1, 0.13, 0.07], [0, 0.59, z], IRON);
  }
  b.box([1.84, 0.355, 0.07], [0, 2.6225, 3.955], '#203831');
  b.box([0.07, 0.8, 0.07], [0, 2, 3.965], CREAM);
  // Shallow boarding step under the opening and contrasting threshold.
  b.box([0.34, 0.12, 1.16], [-0.93, 0.26, 2.4], IRON);
  b.box([0.13, 0.04, 1.16], [-1.025, 0.34, 2.4], CREAM);
  for (const side of [-1, 1]) {
    b.box([0.29, 0.15, 0.06], [side * 0.7, 0.97, 3.98], IRON);
    b.box([0.16, 0.23, 0.04], [side * 0.85, 1.07, -3.99], IRON);
  }
  // Empty paired seats, visible through the glazing. The aisle and boarding portal stay clear.
  for (const z of [-2.6, -1.3, 0, 1.2])
    for (const side of [-1, 1]) {
      b.add(
        new RoundedBoxGeometry(0.62, 0.14, 0.8, 1, 0.06).translate(side * 0.65, 1.03, z),
        GREEN
      );
      b.add(
        new RoundedBoxGeometry(0.64, 0.65, 0.12, 1, 0.05).translate(side * 0.65, 1.43, z - 0.32),
        CREAM
      );
      b.add(
        new RoundedBoxGeometry(0.52, 0.45, 0.06, 1, 0.025).translate(side * 0.65, 1.43, z - 0.25),
        '#486a59'
      );
      b.box([0.055, 0.46, 0.055], [side * 0.65, 0.77, z], IRON);
      // Three sides of a grab rail, behind each backrest and clear of the aisle.
      for (const edge of [-1, 1])
        b.box([0.025, 0.19, 0.025], [side * 0.65 + edge * 0.22, 1.7, z - 0.4], '#b5a06a');
      b.box([0.465, 0.025, 0.025], [side * 0.65, 1.795, z - 0.4], '#b5a06a');
    }
  // Wipers lie just outside the front glass, without touching the destination.
  for (const side of [-1, 1]) {
    b.beam([side * 0.62, 1.65, 3.976], [side * 0.4, 2.05, 3.976], 0.018, IRON);
    b.box([0.022, 0.4, 0.018], [side * 0.4, 2.13, 3.978], IRON);
  }
  // Rear grille, heritage front radiator grille, and proud front bumper over-riders
  // stay strictly inside the 2.2 x 3.0 x 8.0 m bus envelope without coplanar overlaps.
  b.box([0.88, 0.31, 0.008], [0, 1.04, -4.004], IRON);
  for (let i = 0; i < 5; i++) b.box([0.82, 0.016, 0.006], [0, 0.93 + i * 0.055, -4.011], '#788176');
  b.box([0.86, 0.3, 0.006], [0, 0.97, 4.005], '#203831');
  for (let i = 0; i < 2; i++) b.box([0.78, 0.022, 0.005], [0, 0.91 + i * 0.12, 4.0115], '#c9c2a6');
  for (const side of [-1, 1]) {
    b.box([0.07, 0.16, 0.014], [side * 0.54, 0.59, 4.009], '#2c3633');
    for (const z of [-3.2, -1.9, -0.6, 0.7])
      b.box([0.006, 0.61, 0.009], [side * 1.097, 1.02, z], '#2b493f');
  }
  return b.finish();
}
function busWindows() {
  const b = new PlotGeometry();
  for (const side of [-1, 1])
    for (const [centre, length] of [
      [-1.1, 5.64],
      [3.46, 0.75],
    ])
      b.box([0.018, 1.09, length], [side * 1.055, 2.11, centre], '#ffffff');
  b.box([0.018, 1.09, 1.17], [1.055, 2.11, 2.4], '#ffffff');
  b.box([1.87, 0.79, 0.016], [0, 2.02, 3.955], '#ffffff');
  b.box([1.85, 1.04, 0.016], [0, 2.12, -3.955], '#ffffff');
  return b.finish();
}
function door() {
  const b = new PlotGeometry();
  b.box([0.065, 0.92, 0.6], [0, 1.02, 0], GREEN);
  for (const z of [-0.265, 0.265]) b.box([0.065, 1.21, 0.07], [0, 2.085, z], GREEN);
  b.box([0.065, 0.09, 0.6], [0, 2.645, 0], GREEN);
  b.box([0.082, 0.125, 0.59], [0, 1.4225, 0], CREAM);
  b.box([0.085, 0.24, 0.022], [-0.015, 1.25, 0.2], CREAM);
  return b.finish();
}
function doorGlass() {
  const b = new PlotGeometry();
  b.box([0.018, 1.13, 0.46], [-0.006, 2.035, 0], '#ffffff');
  return b.finish();
}
function wheel(radius: number, width: number) {
  const b = new PlotGeometry();
  b.add(new THREE.CylinderGeometry(radius, radius, width, 20).rotateZ(Math.PI / 2), '#262c29');
  b.add(
    new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, width + 0.014, 12).rotateZ(
      Math.PI / 2
    ),
    '#a19b85'
  );
  for (const side of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      b.box(
        [0.013, 0.036, 0.036],
        [
          side * (width / 2 + 0.012),
          Math.cos(angle) * radius * 0.3,
          Math.sin(angle) * radius * 0.3,
        ],
        IRON
      );
    }
  return b.finish();
}
function cart() {
  const b = new PlotGeometry();
  for (const [index, x] of [-0.32, -0.16, 0, 0.16, 0.32].entries())
    b.box([0.145, 0.06, 0.91], [x, 0.44, 0], [OAK, '#8e6c49', '#a07d57'][index % 3]);
  for (const side of [-1, 1]) {
    for (const y of [0.57, 0.76]) b.box([0.055, 0.12, 0.94], [side * 0.4, y, 0], OAK);
    for (const z of [-0.46, 0.46]) b.box([0.065, 0.55, 0.065], [side * 0.4, 0.56, z], IRON);
    b.beam([side * 0.32, 0.38, -0.35], [side * 0.32, 1.04, -1.22], 0.05, IRON);
    b.add(
      new THREE.CylinderGeometry(0.035, 0.035, 0.26, 8)
        .rotateX(Math.PI / 2)
        .translate(side * 0.32, 1.05, -1.2),
      OAK
    );
  }
  for (const y of [0.58, 0.77]) b.box([0.8, 0.12, 0.055], [0, y, 0.46], OAK);
  b.box([1.08, 0.055, 0.055], [0, 0.27, 0], IRON);
  return b.finish();
}
function flourSacks() {
  const b = new PlotGeometry();
  // Seat thread on the actual faceted cloth, rather than hovering on an ellipse.
  const cloth = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 0).scale(0.18, 0.25, 0.19),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  );
  const stitchDepths = [0.59, 0.64, 0.69, 0.74].map((y) => ({
    y,
    z: new THREE.Raycaster(
      new THREE.Vector3(0.105, y - 0.68, 0.3),
      new THREE.Vector3(0, 0, -1)
    ).intersectObject(cloth)[0].point.z,
  }));
  cloth.geometry.dispose();
  cloth.material.dispose();
  for (const x of [-0.19, 0.19])
    for (const z of [-0.22, 0.2]) {
      b.round([x, 0.68, z], [0.18, 0.25, 0.19], CREAM);
      b.round([x, 0.91, z], [0.08, 0.07, 0.085], '#c7b68d');
      b.box([0.06, 0.055, 0.018], [x, 0.69, z + 0.174], GREEN);
      // Neck binding and short stitched seam stay within the existing sack bounds.
      b.add(
        new THREE.TorusGeometry(0.068, 0.009, 3, 8).rotateX(Math.PI / 2).translate(x, 0.895, z),
        '#8c7957'
      );
      for (const stitch of stitchDepths)
        b.box([0.018, 0.009, 0.009], [x + 0.105, stitch.y, z + stitch.z + 0.002], '#af9d76');
    }
  return b.finish();
}
export const COMMUNITY_TRANSIT_GEOMETRY = Object.freeze({
  bus: busBody(),
  headlamps: busOptics(true),
  rearLamps: busOptics(false),
  windows: busWindows(),
  door: door(),
  doorGlass: doorGlass(),
  busWheel: wheel(0.42, 0.19),
  cart: cart(),
  cartWheel: wheel(0.27, 0.11),
  sacks: flourSacks(),
});

/** Physical doorway opens monotonically, even when the schedule jumps.
 * Working if both leaves clear the 1.2m portal at progress1 and close without drift.
 */
export function communityDoorPositions(progress: number) {
  const p = Number.isFinite(progress) ? THREE.MathUtils.clamp(progress, 0, 1) : 0;
  return [
    2.1 - p * COMMUNITY_BUS_LAYOUT.doorTravel,
    2.7 + p * COMMUNITY_BUS_LAYOUT.doorTravel,
  ] as const;
}
const BUS_WHEELS = [
  [-0.995, 0.42, -2.45],
  [0.995, 0.42, -2.45],
  [-0.995, 0.42, 1],
  [0.995, 0.42, 1],
] as const;
const CART_WHEELS = [
  [-0.48, 0.27, 0],
  [0.48, 0.27, 0],
] as const;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const SCALE = new THREE.Vector3(1, 1, 1);

function RollingWheels({
  radius,
  geometry,
  positions,
  movement,
}: {
  radius: number;
  geometry: THREE.BufferGeometry;
  positions: readonly (readonly [number, number, number])[];
  movement: { current: number };
}) {
  const wheels = useRef<THREE.InstancedMesh>(null);
  const lastMovementRef = useRef(Number.NaN);
  const scratch = useRef({
    matrix: new THREE.Matrix4(),
    rotation: new THREE.Quaternion(),
    position: new THREE.Vector3(),
  });
  useFrame(() => {
    if (!wheels.current || movement.current === lastMovementRef.current) return;
    lastMovementRef.current = movement.current;
    const s = scratch.current;
    s.rotation.setFromAxisAngle(X_AXIS, movement.current / radius);
    const wheelMesh = wheels.current;
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      s.position.set(p[0], p[1], p[2]);
      wheelMesh.setMatrixAt(i, s.matrix.compose(s.position, s.rotation, SCALE));
    }
    wheelMesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={wheels}
      args={[geometry, RUBBER, positions.length]}
      castShadow
      receiveShadow
      frustumCulled={false}
    />
  );
}

export function CommunityBus({ pose }: { pose: CommunityBusPose }) {
  const root = useRef<THREE.Group>(null);
  const frontDoor = useRef<THREE.Group>(null);
  const rearDoor = useRef<THREE.Group>(null);
  const state = useRef({ open: 0, x: pose.x, z: pose.z, visible: false });
  const movement = useRef(0);
  useFrame((_, delta) => {
    if (!root.current) return;
    const valid = [pose.x, pose.z, pose.rotation].every(Number.isFinite);
    root.current.userData.communityServiceOpen = pose.serviceOpen ?? pose.visible;
    root.current.userData.communityDoorsOpen = pose.doorsOpen;
    root.current.visible = pose.visible && valid;
    if (!root.current.visible) {
      state.current.visible = false;
      return;
    }
    if (state.current.visible)
      movement.current += Math.hypot(pose.x - state.current.x, pose.z - state.current.z);
    state.current.x = pose.x;
    state.current.z = pose.z;
    state.current.visible = true;
    root.current.position.set(pose.x, 0, pose.z);
    root.current.rotation.y = pose.rotation;
    setCommunityBusLampLevel(EXTERIOR_LAMP_LEVEL.value);
    const target =
      typeof pose.doorsOpen === 'boolean'
        ? Number(pose.doorsOpen)
        : Number.isFinite(pose.doorsOpen)
          ? THREE.MathUtils.clamp(pose.doorsOpen, 0, 1)
          : 0;
    state.current.open = THREE.MathUtils.damp(state.current.open, target, 9, Math.min(delta, 0.1));
    const [rear, front] = communityDoorPositions(state.current.open);
    if (rearDoor.current) rearDoor.current.position.z = rear;
    if (frontDoor.current) frontDoor.current.position.z = front;
  });
  return (
    <group
      ref={root}
      name="community-autonomous-village-bus"
      visible={false}
      userData={{ noStaticBatch: true, dynamic: true }}
      dispose={null}
    >
      <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.bus} material={PAINT} castShadow receiveShadow />
      <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.windows} material={GLASS} />
      <mesh
        name="community-bus-headlamps"
        geometry={COMMUNITY_TRANSIT_GEOMETRY.headlamps}
        material={HEADLAMP}
        receiveShadow
      />
      <mesh
        name="community-bus-rear-lamps"
        geometry={COMMUNITY_TRANSIT_GEOMETRY.rearLamps}
        material={REAR_LAMP}
        receiveShadow
      />
      <RollingWheels
        radius={0.42}
        geometry={COMMUNITY_TRANSIT_GEOMETRY.busWheel}
        positions={BUS_WHEELS}
        movement={movement}
      />
      <group ref={rearDoor} position={[-1.11, 0, 2.1]}>
        <mesh
          geometry={COMMUNITY_TRANSIT_GEOMETRY.door}
          material={PAINT}
          castShadow
          receiveShadow
        />
        <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.doorGlass} material={GLASS} />
      </group>
      <group ref={frontDoor} position={[-1.11, 0, 2.7]}>
        <mesh
          geometry={COMMUNITY_TRANSIT_GEOMETRY.door}
          material={PAINT}
          castShadow
          receiveShadow
        />
        <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.doorGlass} material={GLASS} />
      </group>
      <SceneText
        position={[0, 2.64, 3.997]}
        fontSize={0.145}
        anchorX="center"
        anchorY="middle"
        material={SIGN}
      >
        42 MILL &amp; VILLAGE
      </SceneText>
    </group>
  );
}

export function DeliveryHandcart({ pose }: { pose: DeliveryHandcartPose }) {
  const root = useRef<THREE.Group>(null);
  const load = useRef<THREE.Mesh>(null);
  const movement = useRef(0);
  const previous = useRef({ x: pose.position[0], z: pose.position[2], visible: false });
  useFrame(() => {
    if (!root.current) return;
    root.current.visible =
      pose.visible && pose.position.every(Number.isFinite) && Number.isFinite(pose.rotation);
    if (!root.current.visible) {
      previous.current.visible = false;
      return;
    }
    const [x, y, z] = pose.position;
    if (previous.current.visible)
      movement.current += Math.hypot(x - previous.current.x, z - previous.current.z);
    previous.current.x = x;
    previous.current.z = z;
    previous.current.visible = true;
    root.current.position.set(x, y, z);
    root.current.rotation.y = pose.rotation;
    if (load.current) load.current.visible = pose.loaded;
  });
  return (
    <group
      ref={root}
      name="community-flour-handcart"
      visible={false}
      userData={{ noStaticBatch: true, dynamic: true }}
      dispose={null}
    >
      <mesh geometry={COMMUNITY_TRANSIT_GEOMETRY.cart} material={PAINT} castShadow receiveShadow />
      <RollingWheels
        radius={0.27}
        geometry={COMMUNITY_TRANSIT_GEOMETRY.cartWheel}
        positions={CART_WHEELS}
        movement={movement}
      />
      <mesh
        ref={load}
        geometry={COMMUNITY_TRANSIT_GEOMETRY.sacks}
        material={PAINT}
        castShadow
        receiveShadow
      />
    </group>
  );
}

export interface CommunityBicyclePose {
  x: number;
  z: number;
  rotation: number;
  visible: boolean;
  /** Right pedal begins at top dead centre; radians about the local +X axle. */
  pedalPhase: number;
}
export const COMMUNITY_BICYCLE_LAYOUT = Object.freeze({
  wheelRadius: 0.34,
  saddle: Object.freeze([0, 0.86, -0.1] as const),
  pedalAxle: Object.freeze([0, 0.36, 0.04] as const),
  crankRadius: 0.15,
  grips: Object.freeze([
    Object.freeze([-0.23, 1.08, 0.57] as const),
    Object.freeze([0.23, 1.08, 0.57] as const),
  ]),
});

function bicycleFrame() {
  const b = new PlotGeometry();
  const axle = COMMUNITY_BICYCLE_LAYOUT.pedalAxle;
  const seat: readonly [number, number, number] = [0, 0.78, -0.1];
  const head: readonly [number, number, number] = [0, 0.77, 0.48];
  b.beam(axle, seat, 0.034, GREEN);
  b.beam(axle, head, 0.036, GREEN);
  b.beam(seat, head, 0.03, GREEN);
  for (const side of [-1, 1]) {
    const rear: readonly [number, number, number] = [side * 0.065, 0.34, -0.58];
    b.beam(rear, seat, 0.023, GREEN);
    b.beam(rear, axle, 0.025, GREEN);
    b.beam([side * 0.065, 0.34, 0.63], head, 0.026, GREEN);
    b.beam([side * 0.065, 0.34, -0.58], [side * 0.1, 0.76, -0.46], 0.012, IRON);
  }
  b.beam(seat, [0, 0.85, -0.1], 0.024, '#aaa998');
  // Sculpted touring leather saddle (exact top y = 0.86 at [0, -0.1]) with twin rear coil springs
  b.add(new RoundedBoxGeometry(0.185, 0.044, 0.16, 1, 0.014).translate(0, 0.838, -0.12), '#714b34');
  b.box([0.088, 0.036, 0.135], [0, 0.841, 0.005], '#714b34');
  for (const side of [-1, 1])
    b.add(
      new THREE.CylinderGeometry(0.015, 0.017, 0.044, 6).translate(side * 0.052, 0.8, -0.17),
      '#aaa998'
    );
  b.beam(head, [0, 1.04, 0.54], 0.025, '#aaa998');
  for (const side of [-1, 1]) {
    b.beam([0, 1.04, 0.54], [side * 0.23, 1.08, 0.57], 0.022, '#aaa998');
    b.add(
      new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.23, 1.08, 0.57),
      '#714b34'
    );
    // Swept chrome brake lever tucked neatly ahead of each grip
    b.beam([side * 0.16, 1.055, 0.575], [side * 0.24, 1.042, 0.605], 0.009, '#b8bab0');
  }
  // Classic brass handlebar bell and chrome round front headlamp
  b.add(new THREE.CylinderGeometry(0.022, 0.026, 0.02, 8).translate(-0.12, 1.095, 0.56), '#c9a64c');
  b.add(
    new THREE.CylinderGeometry(0.036, 0.028, 0.075, 10)
      .rotateX(Math.PI / 2)
      .translate(0, 0.84, 0.56),
    '#b8bab0'
  );
  b.add(
    new THREE.CylinderGeometry(0.033, 0.033, 0.012, 10)
      .rotateX(Math.PI / 2)
      .translate(0, 0.84, 0.6),
    '#fff4d2'
  );
  // Woven wicker commuter front basket strapped to the handlebar stem (|x| <= 0.135)
  b.box([0.26, 0.165, 0.18], [0, 0.96, 0.68], '#b88e56');
  b.box([0.275, 0.024, 0.195], [0, 1.042, 0.68], '#9c7340');
  b.box([0.22, 0.035, 0.14], [0, 1.03, 0.68], '#6e512e');
  for (const side of [-1, 1]) {
    b.box([0.022, 0.055, 0.04], [side * 0.085, 1.03, 0.575], '#5c3c28');
    b.beam([side * 0.065, 0.34, 0.63], [side * 0.04, 0.67, 0.42], 0.008, '#aaa998');
    b.beam([side * 0.065, 0.34, -0.58], [side * 0.04, 0.55, -0.88], 0.008, '#aaa998');
  }
  // Practical chain guard, mudguards and rear luggage rack distinguish the town bicycle.
  b.beam([0.09, 0.36, 0.04], [0.09, 0.34, -0.58], 0.105, GREEN);
  b.add(
    new THREE.CylinderGeometry(0.105, 0.105, 0.035, 16)
      .rotateZ(Math.PI / 2)
      .translate(0.1, 0.36, 0.04),
    GREEN
  );
  b.add(
    new THREE.CylinderGeometry(0.025, 0.025, 0.34, 10).rotateZ(Math.PI / 2).translate(...axle),
    IRON
  );
  for (const z of [-0.58, 0.63])
    b.add(
      new THREE.TorusGeometry(0.37, 0.016, 6, 20, Math.PI)
        .rotateY(Math.PI / 2)
        .translate(0, 0.34, z),
      CREAM
    );
  for (const x of [-0.1, 0, 0.1]) b.box([0.016, 0.02, 0.36], [x, 0.765, -0.51], IRON);
  for (const z of [-0.68, -0.34]) b.box([0.22, 0.02, 0.016], [0, 0.765, z], IRON);
  // Seated rear tail reflector mounted directly onto the rear rack rail (fixes floating offset)
  b.box([0.05, 0.042, 0.022], [0, 0.765, -0.698], '#c43b2b');
  return b.finish();
}
function bicycleWheel() {
  const b = new PlotGeometry();
  b.add(new THREE.TorusGeometry(0.32, 0.02, 7, 28).rotateY(Math.PI / 2), '#262c29');
  b.add(new THREE.TorusGeometry(0.299, 0.01, 5, 28).rotateY(Math.PI / 2), '#b3b5a9');
  b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.09, 10).rotateZ(Math.PI / 2), '#aaa998');
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    b.beam(
      [i % 2 ? -0.028 : 0.028, 0, 0],
      [0, Math.sin(angle) * 0.3, Math.cos(angle) * 0.3],
      0.006,
      '#bbbdb1'
    );
  }
  return b.finish();
}
const crank = new PlotGeometry();
crank.box([0.022, 0.15, 0.024], [0, 0.075, 0], '#a4a795');
const pedal = new PlotGeometry();
pedal.box([0.12, 0.025, 0.085], [0, 0, 0], '#3b433b');
for (const z of [-0.035, 0.035]) pedal.box([0.105, 0.013, 0.008], [0, 0.018, z], '#8b8971');
export const COMMUNITY_BICYCLE_GEOMETRY = Object.freeze({
  frame: bicycleFrame(),
  wheel: bicycleWheel(),
  crank: crank.finish(),
  pedal: pedal.finish(),
});

/** Same opposed, ground-referenced targets used by the separately posed cyclist. */
export function communityBicyclePedals(phase: number) {
  const finitePhase = Number.isFinite(phase) ? phase : 0;
  const y = 0.15 * Math.cos(finitePhase);
  const z = 0.15 * Math.sin(finitePhase);
  return [
    [0.16, 0.36 + y, 0.04 + z],
    [-0.16, 0.36 - y, 0.04 - z],
  ] as const;
}
const BICYCLE_WHEELS = [
  [0, 0.34, -0.58],
  [0, 0.34, 0.63],
] as const;

export function CommunityBicycle({ pose }: { pose: CommunityBicyclePose }) {
  const root = useRef<THREE.Group>(null);
  const cranks = useRef<THREE.InstancedMesh>(null);
  const pedals = useRef<THREE.InstancedMesh>(null);
  const movement = useRef(0);
  const lastPhaseRef = useRef(Number.NaN);
  const previous = useRef({ x: pose.x, z: pose.z, visible: false });
  const scratch = useRef({
    matrix: new THREE.Matrix4(),
    rotation: new THREE.Quaternion(),
    position: new THREE.Vector3(),
  });
  useFrame(() => {
    if (!root.current) return;
    root.current.visible =
      pose.visible &&
      Number.isFinite(pose.x) &&
      Number.isFinite(pose.z) &&
      Number.isFinite(pose.rotation);
    if (!root.current.visible) {
      previous.current.visible = false;
      return;
    }
    if (previous.current.visible)
      movement.current += Math.hypot(pose.x - previous.current.x, pose.z - previous.current.z);
    previous.current.x = pose.x;
    previous.current.z = pose.z;
    previous.current.visible = true;
    root.current.position.set(pose.x, 0, pose.z);
    root.current.rotation.y = pose.rotation;
    const phase = Number.isFinite(pose.pedalPhase) ? pose.pedalPhase : 0;
    if (phase === lastPhaseRef.current) return;
    lastPhaseRef.current = phase;
    const targets = communityBicyclePedals(phase);
    const s = scratch.current;
    const crankMesh = cranks.current;
    const pedalMesh = pedals.current;
    for (let index = 0; index < targets.length; index++) {
      const target = targets[index];
      s.position.set(index === 0 ? 0.16 : -0.16, 0.36, 0.04);
      s.rotation.setFromAxisAngle(X_AXIS, phase + index * Math.PI);
      crankMesh?.setMatrixAt(index, s.matrix.compose(s.position, s.rotation, SCALE));
      s.position.set(target[0], target[1], target[2]);
      s.rotation.identity();
      pedalMesh?.setMatrixAt(index, s.matrix.compose(s.position, s.rotation, SCALE));
    }
    if (crankMesh) crankMesh.instanceMatrix.needsUpdate = true;
    if (pedalMesh) pedalMesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <group
      ref={root}
      name="community-upright-bicycle"
      visible={false}
      userData={{ noStaticBatch: true, dynamic: true }}
      dispose={null}
    >
      <mesh geometry={COMMUNITY_BICYCLE_GEOMETRY.frame} material={PAINT} castShadow receiveShadow />
      <RollingWheels
        radius={0.34}
        geometry={COMMUNITY_BICYCLE_GEOMETRY.wheel}
        positions={BICYCLE_WHEELS}
        movement={movement}
      />
      <instancedMesh
        ref={cranks}
        args={[COMMUNITY_BICYCLE_GEOMETRY.crank, PAINT, 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={pedals}
        args={[COMMUNITY_BICYCLE_GEOMETRY.pedal, RUBBER, 2]}
        frustumCulled={false}
      />
    </group>
  );
}
