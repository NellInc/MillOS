/**
 * The hauliers' cab as it is drawn (art entry D4): `lorryCabShape.ts` has its shape.
 *
 * Fewer draws than the cab it stands in for. The driver is one of the game's own
 * people within `DRIVER` metres and a few triangles beyond it, so a lorry nobody
 * is near costs no body. After dark the headlamps lay two soft patches on the
 * ground ahead; no light is added to the scene. Smoke comes from the stacks when
 * the lorry pulls away, on the plant's own clock.
 */
import { useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { FLOOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { DOCK_THANKS } from '../../simulation/goodShift/dockThanks';
import { plantTimeScale } from '../../simulation/pace';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { selectSafetyHoldActive, useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { applyVehicleSurface } from '../../utils/vehicleSurface';
import { applyWorldSurface } from '../../utils/worldSurface';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { DrivingSeat } from '../scenery/DrivingSeat';
import {
  LORRY_CAB_DRIVER,
  LORRY_DRIVER_SHIRT,
  LORRY_LAMPS,
  LORRY_PLATE,
  lorryCab,
  lorryDriverFar,
} from './lorryCabShape';
import { createStackSmoke, STACK_SMOKE, stepStackSmoke, type StackSmoke } from './stackSmoke';
import { LORRY_NOW } from './lorryNow';
import type { TruckAnimState } from './useTruckPhysics';

const MATERIALS = {
  paint: applyVehicleSurface(
    new THREE.MeshPhysicalMaterial({
      name: 'lorry-cab-paint',
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.4,
      metalness: 0,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    }),
    { grime: 0.45, grimeCeiling: 2.0, weatherWet: true }
  ),
  matt: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'lorry-cab-matt',
      vertexColors: true,
      roughness: 0.76,
      metalness: 0,
    }),
    'vehicle',
    { weatherWet: true }
  ),
  bright: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'lorry-cab-bright',
      vertexColors: true,
      roughness: 0.26,
      metalness: 1,
      envMapIntensity: 1.25,
    }),
    'metal',
    { weatherWet: true }
  ),
  glass: new THREE.MeshStandardMaterial({
    name: 'lorry-cab-glass',
    color: '#8ea6a8',
    transparent: true,
    opacity: 0.2,
    roughness: 0.06,
    metalness: 0,
    depthWrite: false,
  }),
};

/** A soft mask in the green channel, where three reads an alpha map. */
const mask = (width: number, height: number, at: (u: number, v: number) => number) => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const value = 255 * THREE.MathUtils.clamp(at((x + 0.5) / width, (y + 0.5) / height), 0, 1);
      data.fill(Math.round(value), (y * width + x) * 4, (y * width + x) * 4 + 3);
      data[(y * width + x) * 4 + 3] = 255;
    }
  const texture = createLinearDataTexture(data, width, height);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
};
const FLAT = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
/** How wide and how long the two patches of lamplight lie before the bumper. */
const POOL_SIZE = [8.4, 17] as const;
const POOL = new THREE.MeshBasicMaterial({
  name: 'lorry-lamplight',
  color: '#ffdca4',
  alphaMap: mask(96, 128, (u, v) => {
    // v runs away from the lorry; each lamp's patch spreads as it goes, and
    // reaches a little further on the near side of the road than towards the
    // middle of it, as a dipped lamp does.
    const far = 1 - v;
    const lobe = (c: number, reach: number) => {
      const wide = 0.055 + 0.15 * far;
      const across = Math.exp(-(((u - 0.5 - c * (1 + 0.5 * far)) / wide) ** 2));
      const s = far / reach;
      return across * THREE.MathUtils.smoothstep(s, 0.02, 0.2) * Math.max(0, 1 - s) ** 1.6;
    };
    return 1.25 * (lobe(-0.1, 1) + lobe(0.1, 0.86));
  }),
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
  polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
});
const POOL_Y = FLOOR_LAYERS.truckMarkings + 0.006;
/**
 * The same as light (art entry endCars). The patch above adds one flat colour, so on dark
 * ground it was a pale painted stripe that began well ahead of the cab and stopped at the tyre
 * marks. This multiplies what is there: the tarmac, its cracks and its paint show brighter,
 * from under the bumper out to both sides of the lane, and what is black stays black.
 */
const LAMPLIGHT_SIZE = [15, 22] as const;
const LAMPLIGHT = new THREE.MeshBasicMaterial({
  name: 'lorry-lamplight-lit',
  color: new THREE.Color('#ffe2b4').multiplyScalar(7),
  alphaMap: mask(96, 128, (u, v) => {
    const far = 1 - v;
    const across = (from: number, wide: number) => Math.exp(-(((u - 0.5 - from) / wide) ** 2));
    const lobe = (side: number, reach: number) =>
      across(side * (1 + 0.6 * far), 0.06 + 0.17 * far) * Math.max(0, 1 - far / reach) ** 1.7;
    const spill = 0.4 * across(0, 0.13 + 0.22 * far) * Math.max(0, 1 - far) ** 2.4;
    const edge = THREE.MathUtils.smoothstep(0.5 - Math.abs(u - 0.5), 0, 0.12);
    return (
      edge *
      THREE.MathUtils.smoothstep(far, -0.02, 0.07) *
      (0.62 * (lobe(-0.055, 1) + lobe(0.055, 0.88)) + spill)
    );
  }),
  transparent: true,
  opacity: 0,
  depthWrite: false,
  toneMapped: false,
  premultipliedAlpha: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.DstColorFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
  polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
});

/** Metres to the camera within which the driver is a whole person. */
const DRIVER = 46;

const SMOKE_LOOK = {
  vertexShader: /* glsl */ `
    attribute vec4 puff;
    varying vec2 vAt;
    varying float vDense;
    void main() {
      vAt = position.xy * 2.0;
      vDense = puff.w;
      vec4 middle = modelViewMatrix * vec4(puff.xyz, 1.0);
      float size = mix(0.34, 1.9, sqrt(1.0 - puff.w));
      middle.xy += position.xy * size;
      gl_Position = projectionMatrix * middle;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 tone;
    varying vec2 vAt;
    varying float vDense;
    void main() {
      float d = dot(vAt, vAt);
      if (d > 1.0 || vDense <= 0.0) discard;
      float soft = exp(-3.2 * d) - 0.0408;
      gl_FragColor = vec4(tone, soft * pow(vDense, 1.2) * 0.8);
      #include <colorspace_fragment>
    }
  `,
};

function Smoke({ stateRef }: { stateRef: React.RefObject<TruckAnimState> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const drawn = useRef(false);
  const own = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const puffs = new THREE.InstancedBufferAttribute(new Float32Array(STACK_SMOKE.count * 4), 4);
    puffs.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('puff', puffs);
    const material = new THREE.ShaderMaterial({
      ...SMOKE_LOOK,
      name: 'lorry-stack-smoke',
      uniforms: { tone: { value: new THREE.Color('#8f9294') } },
      transparent: true,
      depthWrite: false,
    });
    const smoke: StackSmoke = createStackSmoke();
    return {
      geometry,
      puffs,
      material,
      smoke,
      // Darker than the sky and than the trailer behind it: a paler grey could not be seen at all.
      day: new THREE.Color('#55575a'),
      night: new THREE.Color('#15181d'),
    };
  }, []);
  useEffect(
    () => () => {
      own.geometry.dispose();
      own.material.dispose();
    },
    [own]
  );
  useFrame((_, delta) => {
    const game = useGameSimulationStore.getState();
    const running = game.gameSpeed > 0 && !selectSafetyHoldActive(game);
    const seconds = running
      ? Math.min(delta, 0.1) * Math.min(4, plantTimeScale(game.gameSpeed))
      : 0;
    const state = stateRef.current;
    const { value: tone } = own.material.uniforms.tone as { value: THREE.Color };
    tone.lerpColors(own.day, own.night, EXTERIOR_LAMP_LEVEL.value);
    const moved = stepStackSmoke(own.smoke, state, seconds, own.puffs.array as Float32Array);
    // Left out while there is no smoke, once the card has its shape.
    if (mesh.current) mesh.current.visible = own.smoke.alive || !drawn.current;
    if (moved) own.puffs.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={(made) => {
        mesh.current = made;
        if (!made) return;
        // three keeps a sphere it is given: the cab, and what it leaves behind it.
        made.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, -4), 11);
        made.onAfterRender = () => {
          drawn.current = true;
        };
      }}
      name="lorry-stack-smoke"
      args={[own.geometry, own.material, STACK_SMOKE.count]}
      renderOrder={RENDER_ORDER.vehicleGlass + 1}
      userData={{ dynamic: true, noStaticBatch: true }}
    />
  );
}

function plateTexture(plateNumber: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 114;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#eceade';
    context.fillRect(0, 0, 512, 114);
    context.strokeStyle = '#1b1f20';
    context.lineWidth = 5;
    context.strokeRect(7, 7, 498, 100);
    context.fillStyle = '#14181a';
    context.font = '700 84px Inter, Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(plateNumber, 256, 61, 470);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
const PLATE = new THREE.PlaneGeometry(LORRY_PLATE.width, LORRY_PLATE.height);

export interface LorryCabProps {
  readonly dock: 'shipping' | 'receiving';
  readonly colour: string;
  readonly tipper: boolean;
  readonly plateNumber: string;
  readonly stateRef: React.RefObject<TruckAnimState>;
  readonly lamps: {
    readonly head: THREE.Material;
    readonly left: THREE.Material;
    readonly right: THREE.Material;
  };
}

/** Everything of the cab, inside the group that leans with it. */
export function LorryCab({ dock, colour, tipper, plateNumber, stateRef, lamps }: LorryCabProps) {
  const cab = lorryCab(colour, tipper);
  const far = useRef<THREE.Mesh>(null);
  const [near, setNear] = useState(false);
  const crew = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const cue = useMemo(() => ({ rimTurn: 0, lookYaw: 0 }), []);
  const plate = useMemo(() => {
    const map = plateTexture(plateNumber);
    return applyWorldSurface(
      new THREE.MeshStandardMaterial({ name: 'lorry-plate', map, roughness: 0.55, metalness: 0 }),
      'signage',
      { weatherWet: true }
    );
  }, [plateNumber]);
  useEffect(
    () => () => {
      plate.map?.dispose();
      plate.dispose();
    },
    [plate]
  );
  useFrame(({ camera }) => {
    const state = stateRef.current;
    const { held, rolling } = LORRY_NOW[dock];
    const shown = state.active || held || rolling;
    const distance = Math.hypot(
      camera.position.x - state.x,
      camera.position.y,
      camera.position.z - state.z
    );
    const wanted = shown && distance < DRIVER + (near ? 8 : 0);
    if (wanted !== near) setNear(wanted);
    if (far.current) far.current.visible = !near;
    if (state.speed < -0.02 || state.reverseLights) {
      // Going back he watches the trailer in the mirror on his own side.
      cue.lookYaw = 0.75;
      cue.rimTurn = THREE.MathUtils.clamp(-state.steeringAngle * 1.3, -0.52, 0.52);
    } else {
      const { beat } = LORRY_NOW[dock];
      cue.rimTurn = THREE.MathUtils.clamp(-state.steeringAngle * 1.3, -0.52, 0.52);
      // At the arm and on the scale he looks out to the booth, by his own window.
      cue.lookYaw =
        beat === 'at-arm' || beat === 'on-scale'
          ? 0.62
          : THREE.MathUtils.clamp(-state.steeringAngle * 1.5, -0.55, 0.55);
    }
    // ART C14: seen off by the dock hand, he looks back at him out of his own window.
    const { since } = DOCK_THANKS;
    if (dock === 'shipping' && since > 0.4 && since < 3.4) cue.lookYaw = 0.95;
  });
  return (
    <>
      <mesh
        name="tractor-cab-body"
        geometry={cab.paint}
        material={MATERIALS.paint}
        castShadow
        receiveShadow
      />
      <mesh
        name="tractor-cab-matt"
        geometry={cab.matt}
        material={MATERIALS.matt}
        castShadow
        receiveShadow
      />
      <mesh
        name="tractor-cab-bright"
        geometry={cab.bright}
        material={MATERIALS.bright}
        receiveShadow
      />
      <mesh name="tractor-headlamps" geometry={cab.lamps} material={lamps.head} />
      <mesh name="tractor-left-indicators" geometry={cab.left} material={lamps.left} />
      <mesh name="tractor-right-indicators" geometry={cab.right} material={lamps.right} />
      <mesh
        name="tractor-number-plate"
        geometry={PLATE}
        material={plate}
        position={[0, LORRY_PLATE.y, LORRY_PLATE.z]}
        receiveShadow
      />
      {crew && (
        <mesh
          ref={far}
          name="tractor-driver-far"
          geometry={lorryDriverFar()}
          material={MATERIALS.matt}
        />
      )}
      <mesh
        name="tractor-glass"
        geometry={cab.glass}
        material={MATERIALS.glass}
        renderOrder={RENDER_ORDER.vehicleGlass}
      />
      {near && (
        <Suspense fallback={null}>
          <DrivingSeat
            station={LORRY_CAB_DRIVER}
            id={`${dock}-lorry-driver`}
            shirt={LORRY_DRIVER_SHIRT}
            cue={cue}
          />
        </Suspense>
      )}
    </>
  );
}

/** What stays level while the cab leans: the light on the ground, and the smoke. */
export function LorryAir({
  tipper,
  stateRef,
}: {
  readonly tipper: boolean;
  readonly stateRef: React.RefObject<TruckAnimState>;
}) {
  const pool = useRef<THREE.Mesh>(null);
  const lit = useArtSwitch('endCars');
  // ART endCars: POOL goes when endCars is on for good.
  const [wide, long] = lit ? LAMPLIGHT_SIZE : POOL_SIZE;
  useFrame(() => {
    POOL.opacity = 0.34 * EXTERIOR_LAMP_LEVEL.value;
    LAMPLIGHT.opacity = EXTERIOR_LAMP_LEVEL.value;
    if (pool.current) pool.current.visible = EXTERIOR_LAMP_LEVEL.value > 0.02;
  });
  return (
    <>
      <mesh
        ref={pool}
        name="tractor-lamplight"
        geometry={FLAT}
        material={lit ? LAMPLIGHT : POOL}
        position={[0, POOL_Y, LORRY_LAMPS.z + long / 2 - (lit ? 0.4 : 0)]}
        scale={[wide, 1, long]}
        renderOrder={RENDER_ORDER.floorMarkings + 2}
      />
      {!tipper && <Smoke stateRef={stateRef} />}
    </>
  );
}
