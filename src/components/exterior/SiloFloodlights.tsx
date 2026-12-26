import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import { applyWorldSurface } from '../../utils/worldSurface';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import {
  SILO_FLOOD_HEAD_ANGLES,
  SILO_FLOOD_LIGHT,
  siloFloodHeadDirection,
} from '../machines/machineSurfaces';
import {
  EXTERIOR_LAMP_LENS_MATERIAL,
  EXTERIOR_LAMP_LEVEL,
  ExteriorLampPool,
  NO_LAMP_GLOW,
} from './ExteriorLighting';

/** ART finYard: the pad the heads stand on is 16 cm thick, and they stood with their feet in it. */
const ON_PAD = artOn('finYard') ? 0.16 : 0;

/**
 * Ground floods on the silo battery.
 *
 * At 22:00 the bins' brightest 1% sat at ~40/255: five 32 m drums lit only by
 * the night fill, read as murk. A silo battery is floodlit from its apron. This
 * adds no light to the scene - a punctual light is a loop iteration on every lit
 * fragment of every material in frame, which is why the yard poles are real
 * lights only on High - and no shadow caster. Instead:
 *
 *   - each bin is ringed by ground floods on its pad (`SILO_FLOOD_HEAD_ANGLES`:
 *     east, west and the four diagonals; north and south face the neighbouring
 *     bin 1 m away); a lane pool lies behind the east and west heads;
 *   - the flood heads use the shared exterior lamp lens, so they ARE the light
 *     sources, unlit-by-design and on the shared lamp clock;
 *   - the drum, skirt and rings are lit by them through their own BRDF
 *     (`SILO_FLOOD_LIGHT` in machineSurfaces): a point source per head,
 *     inverse-square and cosine, from the foot of the skirt up to the eave.
 *
 * This replaced an additive wash shell (y 5-25 m), which stopped dead at the
 * skirt seam, left the skirt black over its own floods, and painted one flat
 * cream over the corrugation: it read as a lit material, not as light.
 */
export const SILO_FLOOD = {
  /** Ground offset of a flood head beyond the shell, metres. */
  standoff: 1.2,
  /** Height of the lens centre, metres: where the light leaves the head. */
  headY: 0.36 + ON_PAD,
  /** The lens sits this far in front of the head's centre, toward the bin. */
  lensInset: 0.26,
  /**
   * The lane pool behind each head: the lit drum's foot throws light back
   * onto the paving the head stands beside. Centred this far behind the head,
   * off the pad, so it lies on the lane rather than under the 16 cm slab.
   */
  poolSetback: 3,
  poolRadius: 5.5,
} as const;

const SILO_RADIUS = SITE_LAYOUT.machineDimensions.silo[0] / 2;

export interface SiloFloodFixture {
  readonly position: readonly [number, number, number];
  /** Unit direction from the flood toward the bin's axis, horizontal. */
  readonly aim: readonly [number, number, number];
}

export function siloFloodFixtures(): SiloFloodFixture[] {
  const reach = SILO_RADIUS + SILO_FLOOD.standoff;
  return SITE_LAYOUT.machines.silos.flatMap(({ position: [x, , z] }) =>
    SILO_FLOOD_HEAD_ANGLES.map((degrees) => {
      const [dx, dz] = siloFloodHeadDirection(degrees);
      return {
        position: [x + dx * reach, 0, z + dz * reach] as const,
        aim: [-dx, 0, -dz] as const,
      };
    })
  );
}

/**
 * One ground pool per east or west flood, on the lane behind it. Without these
 * the yard camera's lane beside the battery was flat navy at 22:00: the floods
 * lit the drums and nothing returned to the paving. The diagonal heads stand on
 * the pad between the bins, where a pool behind them would fall under a drum.
 */
export function siloFloodPools(): { position: [number, number, number]; radius: number }[] {
  return siloFloodFixtures()
    .filter((fixture) => fixture.aim[2] === 0)
    .map((fixture) => ({
      position: [
        fixture.position[0] - fixture.aim[0] * SILO_FLOOD.poolSetback,
        0,
        fixture.position[2],
      ],
      radius: SILO_FLOOD.poolRadius,
    }));
}

/**
 * Solar elevation (sine) over which the floods fade in at dusk and out at dawn:
 * fully on once the sun is this far below the horizon, off before it rises.
 * The shared lamp clock (`getExteriorLampLevel`) is the wrong gate for them. It
 * once also lit in daytime rain; since D-044 it is a fixed clock, still half on
 * at 06:00 when the sun is on the horizon. That suits a lens or a window. A flood
 * paints a bright vertical stripe up 30 m of drum, so on the old clock the
 * battery read as night at sunrise and at noon in the rain (final4-med-06
 * overview, final4-med-rain farm and overview).
 */
export const SILO_FLOOD_DUSK = [-0.12, -0.01] as const;

/**
 * 0-1 gate on the floods from the sun alone, by the same elevation the sky and
 * the lamp clock use (`sampleAtmosphere`): 0 from sunrise to sunset whatever the
 * weather, on through civil dusk (18:30 at 1), fully on at night.
 */
export function getSiloFloodLevel(gameTime: number): number {
  if (!Number.isFinite(gameTime)) return 0;
  const hour = ((gameTime % 24) + 24) % 24;
  const solarElevation = Math.sin(((hour - 6) / 24) * Math.PI * 2);
  return 1 - THREE.MathUtils.smoothstep(solarElevation, SILO_FLOOD_DUSK[0], SILO_FLOOD_DUSK[1]);
}

/**
 * Publish the floods to the galvanised materials: lamp level, the lenses'
 * distance from each bin axis (the heads stand at SILO_FLOOD_HEAD_ANGLES), their
 * height and their standoff from the wall. Level 0 switches the term off. The
 * colour is the lamp lenses' warm white, `SILO_FLOOD_COLOR`.
 */
export function writeSiloFloodLight(level: number): THREE.Vector4 {
  const standoff = SILO_FLOOD.standoff - SILO_FLOOD.lensInset;
  return SILO_FLOOD_LIGHT.value.set(
    Number.isFinite(level) ? THREE.MathUtils.clamp(level, 0, 1) : 0,
    SILO_RADIUS + standoff,
    SILO_FLOOD.headY,
    standoff
  );
}

const SILO_FLOOD_TILT = -0.6;

/**
 * Single merged architectural LED ground floodlight assembly:
 * bolted ground baseplate and U-trunnion yoke (counter-rotated by +0.6 rad so
 * they sit level on the concrete apron after the instance matrix applies -0.6
 * tilt), side lock bolts, chamfered die-cast housing with rear cooling fins,
 * recessed front bezel framing the lens without occluding it, and a top glare
 * visor hood. Keeps all 30 fixtures in one instanced draw call.
 */
function createSiloFloodHeadGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const push = (g: THREE.BufferGeometry) => {
    const clean = g.index ? g.toNonIndexed() : g;
    if (clean !== g) g.dispose();
    if (!clean.getAttribute('normal')) clean.computeVertexNormals();
    if (!clean.getAttribute('uv')) {
      const count = clean.getAttribute('position').count;
      clean.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    parts.push(clean);
  };
  const pushLevel = (g: THREE.BufferGeometry) => {
    g.rotateX(-SILO_FLOOD_TILT);
    push(g);
  };

  // Lens centre in the head's tilted frame: world delta (0, +0.04, +0.26)
  // rotated by +0.6 rad about X gives y = -0.1138, z = +0.2372.
  const lensY = -0.114;
  const lensZ = 0.237;

  // Chamfered die-cast aluminum body recessed behind the lens plane.
  push(new RoundedBoxGeometry(0.68, 0.37, 0.22, 2, 0.022).translate(0, lensY, lensZ - 0.132));
  // Rear heat-dissipation cooling fins (7 vertical ribs).
  for (let i = -3; i <= 3; i++) {
    push(new THREE.BoxGeometry(0.022, 0.31, 0.068).translate(i * 0.086, lensY, lensZ - 0.27));
  }
  // Recessed perimeter bezel frame surrounding the 0.58 x 0.32 lens cleanly.
  push(new THREE.BoxGeometry(0.69, 0.036, 0.145).translate(0, lensY + 0.178, lensZ + 0.032));
  push(new THREE.BoxGeometry(0.69, 0.034, 0.068).translate(0, lensY - 0.178, lensZ - 0.004));
  for (const side of [-1, 1]) {
    push(new THREE.BoxGeometry(0.052, 0.324, 0.088).translate(side * 0.318, lensY, lensZ + 0.004));
    // Cast trunnion pivot boss on each flank of the body.
    push(
      new THREE.CylinderGeometry(0.046, 0.046, 0.034, 12)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.355, lensY, lensZ - 0.145)
    );
  }

  // Level apron-seated mounting baseplate, anchor bolts, junction box and U-yoke.
  // Pivot (0, -0.114, +0.092) rotated by -0.6 rad about X lands at level (y=-0.042, z=+0.140).
  const yokeZ = 0.14;
  const pivotY = -0.042;
  const baseY = -0.32;
  // Bolted steel foot plate resting flush on y = 0.
  pushLevel(new THREE.BoxGeometry(0.56, 0.028, 0.34).translate(0, baseY + 0.014, yokeZ));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      pushLevel(
        new THREE.CylinderGeometry(0.018, 0.018, 0.018, 6).translate(
          sx * 0.22,
          baseY + 0.037,
          yokeZ + sz * 0.11
        )
      );
    }
  }
  // U-yoke crossbar and upright arms rising to the housing pivot bolts.
  pushLevel(new THREE.BoxGeometry(0.76, 0.038, 0.082).translate(0, baseY + 0.047, yokeZ));
  for (const side of [-1, 1]) {
    pushLevel(
      new THREE.BoxGeometry(0.042, pivotY - baseY - 0.02, 0.078).translate(
        side * 0.382,
        (pivotY + baseY + 0.04) / 2,
        yokeZ
      )
    );
    // Exterior hex locking bolt head on the yoke cheek.
    pushLevel(
      new THREE.CylinderGeometry(0.028, 0.028, 0.024, 6)
        .rotateZ(Math.PI / 2)
        .translate(side * 0.415, pivotY, yokeZ)
    );
  }
  // Rear weatherproof conduit junction box behind the yoke on the baseplate.
  pushLevel(new THREE.BoxGeometry(0.15, 0.095, 0.105).translate(0, baseY + 0.074, yokeZ - 0.11));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

const HEAD_GEOMETRY = createSiloFloodHeadGeometry();
const LENS_GEOMETRY = new THREE.PlaneGeometry(0.58, 0.32);
const HEAD_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'silo-flood-housing',
    color: '#343b40',
    roughness: 0.38,
    metalness: 0.04,
  }),
  'painted',
  { weatherWet: true }
);

const _matrix = new THREE.Matrix4();
const _quaternion = new THREE.Quaternion();
const _position = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _axisY = new THREE.Vector3(0, 1, 0);
const _tilt = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);

export function SiloFloodlights() {
  const fixtures = useMemo(() => siloFloodFixtures(), []);
  const pools = useMemo(() => siloFloodPools(), []);
  const headsRef = useRef<THREE.InstancedMesh>(null);
  const lensesRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const heads = headsRef.current;
    const lenses = lensesRef.current;
    fixtures.forEach((fixture, index) => {
      const yaw = Math.atan2(fixture.aim[0], fixture.aim[2]);
      _quaternion.setFromAxisAngle(_axisY, yaw);
      // Tipped back 35 degrees so the head throws up the drum.
      _tilt.setFromAxisAngle(_axisX, -0.6);
      _quaternion.multiply(_tilt);
      _position.set(fixture.position[0], 0.32 + ON_PAD, fixture.position[2]);
      _matrix.compose(_position, _quaternion, _scale);
      heads?.setMatrixAt(index, _matrix);
      // The lens faces the bin, just proud of the housing's front.
      _position.set(
        fixture.position[0] + fixture.aim[0] * SILO_FLOOD.lensInset,
        SILO_FLOOD.headY,
        fixture.position[2] + fixture.aim[2] * SILO_FLOOD.lensInset
      );
      _matrix.compose(_position, _quaternion, _scale);
      lenses?.setMatrixAt(index, _matrix);
    });
    if (heads) heads.instanceMatrix.needsUpdate = true;
    if (lenses) lenses.instanceMatrix.needsUpdate = true;
    heads?.computeBoundingSphere();
    lenses?.computeBoundingSphere();
  }, [fixtures]);

  // Unmounted, the battery has no floods: switch the drum term off with them.
  useLayoutEffect(
    () => () => {
      writeSiloFloodLight(0);
    },
    []
  );

  const lastLevelRef = useRef(Number.NaN);

  useFrame(() => {
    // The lamp clock's damped level, gated by the sun (getSiloFloodLevel).
    // Below a visible level the shader skips the floods outright.
    const rawLevel =
      EXTERIOR_LAMP_LEVEL.value * getSiloFloodLevel(useGameSimulationStore.getState().gameTime);
    const level = rawLevel > 0.002 ? rawLevel : 0;
    if (level === lastLevelRef.current) return;
    lastLevelRef.current = level;
    writeSiloFloodLight(level);
  });

  return (
    <group name="silo-floodlights">
      <instancedMesh
        ref={headsRef}
        args={[HEAD_GEOMETRY, HEAD_MATERIAL, fixtures.length]}
        castShadow={false}
        receiveShadow
      />
      <instancedMesh
        ref={lensesRef}
        args={[LENS_GEOMETRY, EXTERIOR_LAMP_LENS_MATERIAL, fixtures.length]}
        userData={{ [NO_LAMP_GLOW]: true }}
      />
      {pools.map((pool) => (
        <group key={pool.position.join(':')} position={pool.position}>
          <ExteriorLampPool radius={pool.radius} />
        </group>
      ))}
    </group>
  );
}
