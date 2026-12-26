import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  FORKLIFT_BLUE_SPOT,
  FORKLIFT_CAB_LAMP,
  FORKLIFT_CAB_ROOF,
  FORKLIFT_CAB_WHEEL,
  type ForkliftCabTier,
} from '../../constants/forkliftCab';
import { FLOOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { artOn } from '../../runtime/artSwitches';
import { shownHour } from '../../runtime/openingHour';
import { createAtmosphereState, sampleAtmosphere } from '../../simulation/atmosphere';
import { forkliftRimTurn } from '../../simulation/forkliftCrew';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { applyWorldSurface } from '../../utils/worldSurface';

/**
 * The parts of the roomier forklift cab that move or light up (art D1): the
 * steering wheel, the small amber lamp on the roof, and the blue spot on the
 * floor that says a truck is coming. Built the first time one is drawn.
 */

let wheelGeometry: Partial<Record<ForkliftCabTier, THREE.BufferGeometry>> | null = null;
/** Facing +z, its top at +y: a padded rim on three spokes and a horn button. */
function getWheelGeometry(tier: ForkliftCabTier): THREE.BufferGeometry {
  wheelGeometry ??= {};
  const built = wheelGeometry[tier];
  if (built) return built;
  const { radius, tube } = FORKLIFT_CAB_WHEEL[tier];
  const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(radius, tube, 10, 36)];
  for (const angle of [Math.PI / 2, Math.PI * 1.17, Math.PI * 1.83])
    parts.push(
      new THREE.BoxGeometry(0.02, radius, 0.007)
        .translate(0, radius / 2, 0)
        .rotateZ(angle - Math.PI / 2)
        // The spokes dish away from the driver to the hub.
        .translate(0, 0, 0.004)
    );
  parts.push(
    new THREE.CylinderGeometry(0.031, 0.036, 0.03, 18).rotateX(Math.PI / 2).translate(0, 0, 0.002),
    new THREE.CylinderGeometry(0.018, 0.018, 0.008, 14)
      .rotateX(Math.PI / 2)
      .translate(0, 0, -0.016),
    // The column carried up to it from the authored one.
    new THREE.CylinderGeometry(0.017, 0.02, 0.15, 12).rotateX(Math.PI / 2).translate(0, 0, 0.085)
  );
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error('Could not build the forklift steering wheel');
  merged.name = `forklift-steering-wheel-${tier}`;
  wheelGeometry[tier] = merged;
  return merged;
}

/** Turns with the driver's hands: both read `forkliftRimTurn`. */
export const ForkliftSteeringWheel: React.FC<{
  tier: ForkliftCabTier;
  steeringAngleRef?: React.MutableRefObject<number>;
  material: THREE.Material;
}> = ({ tier, steeringAngleRef, material }) => {
  const rimRef = useRef<THREE.Mesh>(null);
  const { y, z, tilt } = FORKLIFT_CAB_WHEEL[tier];
  useFrame(() => {
    if (rimRef.current)
      rimRef.current.rotation.z = -forkliftRimTurn(steeringAngleRef?.current ?? 0);
  });
  return (
    <group position={[0, y, z]} rotation={[-tilt, 0, 0]}>
      <mesh
        ref={rimRef}
        name="forklift-steering-wheel"
        geometry={getWheelGeometry(tier)}
        material={material}
        castShadow
        dispose={null}
      />
    </group>
  );
};

/** A soft round falloff in alpha; `core` is how much of it is full. */
function softDisc(size: number, core: number, rim: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row += 1)
    for (let column = 0; column < size; column += 1) {
      const r = Math.hypot((column + 0.5) / size - 0.5, (row + 0.5) / size - 0.5) * 2;
      const edge = Math.min(1, Math.max(0, (1 - r) / (1 - core)));
      const soft = edge * edge * (3 - 2 * edge);
      // A lens throws a brighter ring just inside its edge.
      const ring = rim * Math.exp(-(((r - core) / 0.12) ** 2));
      const at = (row * size + column) * 4;
      data[at] = data[at + 1] = data[at + 2] = 255;
      data[at + 3] = Math.round(255 * Math.min(1, soft * (0.62 + ring)));
    }
  const texture = createLinearDataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  return texture;
}

/**
 * A lamp's pool on a floor (`endFloor`): brightest and palest in the middle, where the
 * beam is thickest, and gone at its rim without an edge anywhere. Colour in rgb, how much
 * of it lies on the floor in alpha.
 */
function lampPool(size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row += 1)
    for (let column = 0; column < size; column += 1) {
      const r = Math.hypot((column + 0.5) / size - 0.5, (row + 0.5) / size - 0.5) * 2;
      const hot = Math.exp(-((r / 0.3) ** 2));
      const wide = Math.exp(-((r / 0.52) ** 2)) * Math.min(1, Math.max(0, (1 - r) / 0.35));
      const at = (row * size + column) * 4;
      data[at] = Math.round(255 * (0.015 + 0.17 * hot));
      data[at + 1] = Math.round(255 * (0.09 + 0.3 * hot));
      data[at + 2] = 255;
      data[at + 3] = Math.round(255 * Math.min(1, 0.72 * wide + 0.28 * hot));
    }
  const texture = createLinearDataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  return texture;
}

let lampParts: {
  foot: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
  footMaterial: THREE.Material;
  glow: THREE.DataTexture;
} | null = null;
const getLampParts = () => {
  if (lampParts) return lampParts;
  const { base, lens } = FORKLIFT_CAB_LAMP;
  const profile = [
    [0.0001, lens.height],
    [lens.radius * 0.45, lens.height * 0.97],
    [lens.radius * 0.8, lens.height * 0.82],
    [lens.radius * 0.97, lens.height * 0.55],
    [lens.radius, lens.height * 0.2],
    [lens.radius, 0],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  lampParts = {
    foot: new THREE.CylinderGeometry(base.radius * 0.86, base.radius, base.height, 18).translate(
      0,
      base.height / 2,
      0
    ),
    lens: new THREE.LatheGeometry(profile.reverse(), 18).translate(0, base.height, 0),
    footMaterial: applyWorldSurface(
      new THREE.MeshStandardMaterial({
        name: 'forklift-lamp-foot',
        color: '#1e2124',
        roughness: 0.6,
      }),
      'vehicle'
    ),
    glow: softDisc(64, 0.02, 0),
  };
  return lampParts;
};

/**
 * One small amber lamp at the back of the roof, always amber: it says a truck
 * is working, and the floor's blue spot says where it is going. It throws no
 * light on the driver. A slow swell, never a strobe; steady for anyone who has
 * asked for less motion.
 */
export const ForkliftCabLamp: React.FC<{
  tier: ForkliftCabTier;
  paused: boolean;
  visible: boolean;
}> = ({ tier, paused, visible }) => {
  const parts = getLampParts();
  const still = useReducedMotion();
  const glowRef = useRef<THREE.SpriteMaterial>(null);
  const lens = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        name: 'forklift-lamp-amber',
        color: '#8a4a05',
        emissive: '#ff9a1f',
        emissiveIntensity: 1.1,
        roughness: 0.28,
      }),
    []
  );
  React.useEffect(() => () => lens.dispose(), [lens]);
  useFrame(({ clock }) => {
    if (paused && !still) return;
    // The reflector coming round to face you: a quick bright pass, then a rest.
    const turn = Math.cos(clock.elapsedTime * FORKLIFT_CAB_LAMP.rate * Math.PI * 2);
    const facing = still ? 0.4 : Math.pow(Math.max(0, turn), 3);
    lens.emissiveIntensity = 0.7 + 2.6 * facing;
    if (glowRef.current) glowRef.current.opacity = 0.1 + 0.5 * facing;
  });
  const { base, lens: glass, glow } = FORKLIFT_CAB_LAMP;
  return (
    <group
      name="forklift-cab-lamp"
      position={[0, FORKLIFT_CAB_ROOF[tier].top, FORKLIFT_CAB_LAMP.z]}
      visible={visible}
    >
      <mesh geometry={parts.foot} material={parts.footMaterial} dispose={null} />
      <mesh geometry={parts.lens} material={lens} dispose={null} />
      <sprite
        position={[0, base.height + glass.height / 2, 0]}
        scale={[glow, glow, 1]}
        renderOrder={RENDER_ORDER.vehicleGlass}
      >
        <spriteMaterial
          ref={glowRef}
          map={parts.glow}
          color="#ff9a1f"
          opacity={0.1}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
    </group>
  );
};

let spotTexture: THREE.DataTexture | null = null;
// ART endFloor: the hard disc goes when endFloor is on for good, with `softDisc`'s ring
const SOFT_POOL = artOn('endFloor');
/** A pool has faded out long before its rim, so its sheet is wider than the disc's. */
const POOL_SPREAD = SOFT_POOL ? 1.7 : 1;
/** How much of it shows by day, against a sunlit floor, and by night. */
const POOL_STRENGTH = { day: 0.46, night: 0.86 } as const;
const spotSky = createAtmosphereState();
const poolStrength = (): number => {
  const { gameDay, gameTime, weather } = useGameSimulationStore.getState();
  const { daylight } = sampleAtmosphere(gameDay, shownHour(gameTime), weather, spotSky);
  return POOL_STRENGTH.night + (POOL_STRENGTH.day - POOL_STRENGTH.night) * daylight;
};
const spotGeometry = new THREE.PlaneGeometry(
  FORKLIFT_BLUE_SPOT.width * POOL_SPREAD,
  FORKLIFT_BLUE_SPOT.length * POOL_SPREAD
);
spotGeometry.rotateX(-Math.PI / 2);
const spotPoint = new THREE.Vector3();

/**
 * The blue spot a warehouse truck throws on the floor ahead of it, so someone
 * coming round a rack sees it before they see the truck. It leads the way the
 * truck is going, crosses over as it starts to back, and goes out when the
 * truck has stood a moment or the floor there is taken. `speedRef` is the
 * drawn body's own, negative backwards. Lies on the floor, outside the body.
 */
export const ForkliftBlueSpot: React.FC<{
  speedRef: React.MutableRefObject<number>;
  paused: boolean;
  visible: boolean;
  blocked: (x: number, z: number) => boolean;
}> = ({ speedRef, paused, visible, blocked }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null);
  const stateRef = useRef({ at: FORKLIFT_BLUE_SPOT.ahead as number, lit: 0, stood: 9 });
  spotTexture ??= SOFT_POOL ? lampPool(128) : softDisc(128, 0.7, 0.5);
  useFrame((_, delta) => {
    const mesh = meshRef.current;
    const material = materialRef.current;
    if (!mesh?.parent || !material || paused || !(delta > 0)) return;
    const state = stateRef.current;
    const dt = Math.min(delta, 0.1);
    const speed = speedRef.current;
    const wanted = speed < -0.05 ? -FORKLIFT_BLUE_SPOT.behind : FORKLIFT_BLUE_SPOT.ahead;
    state.stood = Math.abs(speed) > 0.05 ? 0 : state.stood + dt;
    // To change ends it goes out, moves, and comes on again: it never slides under the truck.
    const changing = Math.sign(wanted) !== Math.sign(state.at);
    if (changing && state.lit < 0.02) state.at = wanted;
    mesh.position.z = state.at;
    mesh.parent.localToWorld(spotPoint.set(0, 0, state.at));
    const on =
      visible && !changing && state.stood < 2.5 && !blocked(spotPoint.x, spotPoint.z) ? 1 : 0;
    state.lit += (on - state.lit) * (1 - Math.exp(-dt * (on ? 6 : 11)));
    mesh.visible = state.lit > 0.01;
    material.opacity = SOFT_POOL && mesh.visible ? state.lit * poolStrength() : state.lit;
  });
  return (
    <mesh
      ref={meshRef}
      name="forklift-blue-spot"
      geometry={spotGeometry}
      position={[0, FLOOR_LAYERS.grid, FORKLIFT_BLUE_SPOT.ahead]}
      renderOrder={RENDER_ORDER.floorEffects}
      visible={false}
      dispose={null}
    >
      <meshBasicMaterial
        ref={materialRef}
        map={spotTexture}
        // Laid over the floor, not added to it: in daylight an added blue went lilac.
        color={SOFT_POOL ? '#ffffff' : '#1f55ff'}
        transparent
        opacity={0}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={POLYGON_OFFSET.moderate.factor}
        polygonOffsetUnits={POLYGON_OFFSET.moderate.units}
      />
    </mesh>
  );
};
