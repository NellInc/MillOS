/**
 * The precision-authored windmill retains the accepted raw mesh frame and
 * single-mesh/material contract. Its static tower/cap and closed rigid lattice
 * parts share that one mesh; the surface and depth shaders turn the sail parts
 * through the same per-vertex attribute and angle owner.
 *
 * `scripts/craft-precise-windmill.mjs` derives it from the immutable accepted
 * parent. Straight joinery replaces the provider's softened beams and dented
 * plaster. White plaster, jointed stone, copper-brown cap and open timber sails
 * retain their identity through three authored 512px maps, including clean
 * tangent normals. Individually fitted panels retain source asymmetry; this
 * does not claim exact fourfold geometry or rotational balance.
 *
 * The raw hub Y/Z and radius gates below are the original ones; the X band was
 * narrowed (2026-11-12) so the fixed collar meets the rotor flange. Every authored
 * rotor vertex evaluates exactly one and every static vertex exactly zero;
 * every triangle is rigid, with no blended bridge between moving and fixed
 * parts. The narrow bearing separation is inside the hub assembly. Static foot
 * vertices beyond the X gate remain outside the entire rotor sweep.
 *
 * Actual-asset tests re-derive weights, triangle rigidity, separation, atlas
 * charts and swept bounds. Node normalisation, world roots, wind speed,
 * pause/reduced-motion/hidden-tab holds and surface/depth angle sharing remain
 * the existing runtime owners. Never silently renormalise this raw contract.
 */

import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { GENERATED_ASSET_PATHS } from '../../utils/modelLoader';
import { applyRainCoat } from '../../shaders/rainCoat';
import { applySeasonRoofs } from '../../shaders/seasonShade';
import ErrorBoundary from '../ErrorBoundary';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { shownPace } from '../../runtime/openingHour';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { createAtmosphereState, sampleAtmosphere } from '../../simulation/atmosphere';
import { getWindmillAngularSpeed } from '../../simulation/ambientWorld';
import { useWindmillLearningStore } from '../../stores/windmillLearningStore';
import { InspectionLens } from '../machines/InspectionLens';
import { createWindmillCutawayGeometry } from './windmillCutaway';
import { WindmillInterior } from './WindmillInterior';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import {
  createFantailGeometry,
  createSailBarTexture,
  createSailClothGeometry,
  WINDMILL_RENDER_FRAGMENT,
  WINDMILL_RENDER_PARS,
  WINDMILL_RENDER_VERTEX,
} from './windmillDressing';
import { WINDMILL_TURN } from '../../shaders/lakeShore';

/** Mesh-local Y of the sail axis. */
export const SAIL_HUB_Y = 0.0948;
/** Mesh-local Z of the sail axis. The sails turn about model-local +X. */
export const SAIL_HUB_Z = 0.031;
/**
 * Weight ramps in across this x band. The authored weights are binary, so the band
 * only has to separate the fixed bearing collar (which stops just short of SAIL_X_IN)
 * from the rotor flange (which starts just past SAIL_X_OUT). It is 0.0003 raw wide so
 * that running joint is 2.7 mm delivered: the collar meets the hub instead of leaving
 * an 8 cm air gap. `scripts/craft-precise-windmill.mjs` mirrors these two values and
 * must change with them.
 */
export const SAIL_X_IN = 0.2277;
export const SAIL_X_OUT = 0.228;
/** Weight ramps back out across this radius band, which separates the authored rotor and static foot. */
export const SAIL_R_IN = 0.55;
export const SAIL_R_OUT = 0.57;

/**
 * Sail speed, in radians per second.
 *
 * Carried over unchanged from `WindmillPrimitiveBody`'s driver, which turned
 * its blade group at `time * 0.5`. Roughly 4.8 rpm, which is a working mill in
 * a decent breeze rather than a fairground ride.
 */
export const SAIL_ANGULAR_RATE = 0.5;

/**
 * Per-vertex sail weight from rest positions.
 *
 * Exported because the test re-derives the split from the shipped GLB with it,
 * rather than restating the expected counts against a copy of the rule.
 */
export function computeSailWeights(position: THREE.BufferAttribute): Float32Array {
  const weights = new Float32Array(position.count);
  for (let i = 0; i < position.count; i += 1) {
    const radius = Math.hypot(position.getY(i) - SAIL_HUB_Y, position.getZ(i) - SAIL_HUB_Z);
    weights[i] =
      THREE.MathUtils.smoothstep(position.getX(i), SAIL_X_IN, SAIL_X_OUT) *
      (1 - THREE.MathUtils.smoothstep(radius, SAIL_R_IN, SAIL_R_OUT));
  }
  return weights;
}

/**
 * Bounds that hold for every sail angle.
 *
 * A bounding volume fitted to the rest pose culls the mill the moment a blade
 * tip swings past where the box used to end: the tips rotate about a hub
 * that is itself off-centre, so the swept envelope is wider in y and
 * z than the static one. Swept rather than inflated by a guessed margin,
 * because the sweep of a rotation about a known axis is exactly computable -
 * every weighted vertex traces a circle of its own radius.
 */
export function sweptBounds(position: THREE.BufferAttribute, weights: Float32Array): THREE.Box3 {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  let sailRadius = 0;
  let sailMinX = Infinity;
  let sailMaxX = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    if (weights[i] > 0.001) {
      sailRadius = Math.max(
        sailRadius,
        Math.hypot(position.getY(i) - SAIL_HUB_Y, position.getZ(i) - SAIL_HUB_Z)
      );
      sailMinX = Math.min(sailMinX, position.getX(i));
      sailMaxX = Math.max(sailMaxX, position.getX(i));
      // A partially weighted vertex traces a shorter arc, but bounding it by
      // the full circle costs nothing and cannot be wrong.
      continue;
    }
    box.expandByPoint(point.set(position.getX(i), position.getY(i), position.getZ(i)));
  }
  if (sailRadius > 0) {
    box.expandByPoint(point.set(sailMinX, SAIL_HUB_Y - sailRadius, SAIL_HUB_Z - sailRadius));
    box.expandByPoint(point.set(sailMaxX, SAIL_HUB_Y + sailRadius, SAIL_HUB_Z + sailRadius));
  }
  return box;
}

/**
 * GLSL for the turn, shared by the surface material and the depth material.
 *
 * Both need it or the mill's shadow keeps still while the mill turns, which
 * reads as a bug in the lighting rather than as a windmill - the same trap
 * `InstancedGrainField` already documents for the crop's custom depth material.
 */
const SAIL_PARS = /* glsl */ `
attribute float aSailWeight;
uniform float uSailAngle;
const vec2 millosSailHub = vec2(${SAIL_HUB_Y.toFixed(6)}, ${SAIL_HUB_Z.toFixed(6)});
vec2 millosTurnSail(vec2 offset, float angle) {
  float s = sin(angle);
  float c = cos(angle);
  return vec2(offset.x * c - offset.y * s, offset.x * s + offset.y * c);
}
`;

/**
 * A FUNCTION rather than two locals shared between the hooks, and that is a
 * fix rather than a preference.
 *
 * `MeshDepthMaterial`'s vertex shader has no `#include <beginnormal_vertex>` -
 * a depth pass has no use for a normal - so the earlier version, which computed
 * `sailSin`/`sailCos` in the normal hook and reused them in the position hook,
 * compiled on the surface material and failed on the depth material with four
 * undeclared identifiers. Each injection is self-contained now, and the second
 * sin/cos pair costs a vertex shader nothing.
 *
 * Caught by `capture:art`'s own `consoleErrors`, which is exactly the reason
 * CLAUDE.md says a non-empty diagnostics array is a finding rather than noise.
 */
const SAIL_NORMAL = /* glsl */ `
objectNormal.yz = millosTurnSail(objectNormal.yz, uSailAngle * aSailWeight);
`;

const SAIL_POSITION = /* glsl */ `
transformed.yz = millosSailHub + millosTurnSail(transformed.yz - millosSailHub, uSailAngle * aSailWeight);
`;

/**
 * `objectNormal` has to be turned BEFORE `defaultnormal_vertex` derives
 * `transformedNormal` from it, so the normal hook is the earlier of the two.
 * The position replace is the one that matters on the depth material, where the
 * normal hook is simply absent and its `replace` is a no-op.
 */
function injectSailRotation(
  shader: { vertexShader: string; uniforms: Record<string, THREE.IUniform> },
  angle: THREE.IUniform
): void {
  shader.uniforms.uSailAngle = angle;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${SAIL_PARS}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${SAIL_NORMAL}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SAIL_POSITION}`);
}

/**
 * A stable key, per CLAUDE.md's shader-cache rule: it must change when the
 * shader's configuration changes and never otherwise. There is exactly one
 * configuration here, so it is a constant - a timestamp or a counter would
 * recompile the program every frame.
 */
const SAIL_CACHE_KEY = 'windmill_sails_v1';

/** Same-page control for the tower's render break-up (`windmillDressing.ts`). */
const TOWER_RENDER_STRENGTH = visualTerm('frmMillRender');
const TOWER_RENDER_KEY = 'frm_render_v4';
/** Colour material only: the depth material has no fragment colour to break up. */
function injectTowerRender(shader: {
  vertexShader: string;
  fragmentShader?: string;
  uniforms: Record<string, THREE.IUniform>;
}): void {
  if (!shader.fragmentShader) return;
  shader.uniforms.frmMillRender = TOWER_RENDER_STRENGTH;
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vFrmMillPos;\nvarying float vFrmMillSail;'
    )
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WINDMILL_RENDER_VERTEX}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${WINDMILL_RENDER_PARS}`)
    .replace('#include <map_fragment>', `#include <map_fragment>\n${WINDMILL_RENDER_FRAGMENT}`);
}

/** Owned copies retain shared maps; disposing a lesson never disposes the GLTF cache. */
export function prepareWindmillModel(scene: THREE.Group, angle: THREE.IUniform<number>) {
  const model = scene.clone(true);
  const parts: {
    mesh: THREE.Mesh;
    geometry: THREE.BufferGeometry;
    material: THREE.Material;
    depth: THREE.MeshDepthMaterial;
  }[] = [];
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const geometry = mesh.geometry.clone();
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const weights = computeSailWeights(position);
    geometry.setAttribute('aSailWeight', new THREE.BufferAttribute(weights, 1));
    const box = sweptBounds(position, weights);
    geometry.boundingBox = box;
    geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    mesh.geometry = geometry;
    const material = (mesh.material as THREE.Material).clone();
    material.onBeforeCompile = (shader) => {
      injectSailRotation(shader, angle);
      injectTowerRender(shader);
    };
    material.customProgramCacheKey = () => `${SAIL_CACHE_KEY}_${TOWER_RENDER_KEY}`;
    applyRainCoat(material);
    applySeasonRoofs(material, '1.0 - aSailWeight');
    mesh.material = material;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (shader) => injectSailRotation(shader, angle);
    depth.customProgramCacheKey = () => `${SAIL_CACHE_KEY}_depth`;
    mesh.customDepthMaterial = depth;
    parts.push({ mesh, geometry, material, depth });
  });
  model.updateMatrixWorld(true);
  // The retained asset has one translated, uniformly scaled mesh. Refuse an
  // instructional transform for a future incompatible asset, leaving it intact.
  const origin = new THREE.Vector3(),
    scale = new THREE.Vector3(),
    q = new THREE.Quaternion();
  parts[0]?.mesh.matrixWorld.decompose(origin, q, scale);
  const frame =
    parts.length === 1 &&
    scale.x > 0 &&
    Math.abs(scale.x - scale.y) < 1e-6 &&
    Math.abs(scale.x - scale.z) < 1e-6 &&
    q.angleTo(new THREE.Quaternion()) < 1e-6
      ? { origin: origin.toArray(), scale: scale.x, part: parts[0] }
      : null;
  return {
    model,
    parts,
    frame,
    dispose: () =>
      parts.forEach(({ geometry, material, depth }) => {
        geometry.dispose();
        material.dispose();
        depth.dispose();
      }),
  };
}

/**
 * Windshaft, mesh-local units (x along the shaft, radius about the sail
 * axis), lathed into one geometry and drawn as one mesh.
 *
 * Added when the GLB's static bearing stub ended at x 0.215 and the rotor
 * started at 0.228, a 0.013 gap the turntable judge read as a broken shaft.
 * The GLB now closes that itself: its fixed collar (r 0.0275) runs to x 0.22765
 * and the rotor flange (r 0.035) starts at 0.22805, so this shaft (r 0.016,
 * x 0.198-0.278) lies wholly inside the collar, flange, poll end and turned boss
 * (which tapers past r 0.016 at x 0.284) and only backs the 0.0004 running
 * joint. A dark iron boss and nose cap on the hub face lost a blind A/B to the
 * plain wooden hub (ab-rt6-2) and was removed. The binary sail weights are
 * untouched; nothing here is part of the GLB.
 */
export const WINDMILL_HUB_PROFILE: readonly (readonly [radius: number, x: number])[] = [
  [0, 0.198],
  [0.016, 0.198],
  [0.016, 0.278],
  [0, 0.278],
];

function createWindmillHubGeometry(): THREE.BufferGeometry {
  // LatheGeometry revolves about +Y; rotateZ(-pi/2) carries +Y onto +X, the
  // sail axis, so the profile's second coordinate is mesh-local x.
  const lathe = new THREE.LatheGeometry(
    WINDMILL_HUB_PROFILE.map(([radius, x]) => new THREE.Vector2(radius, x)),
    20
  );
  lathe.rotateZ(-Math.PI / 2);
  return lathe;
}

const WINDMILL_HUB_GEOMETRY = createWindmillHubGeometry();
const WINDMILL_HUB_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'windmill-shaft-iron',
  color: '#4a4d4f',
  roughness: 0.36,
  metalness: 0.82,
  envMapIntensity: 1.08,
});

/**
 * Turns with the rotor: `rotation.x = angle` is the same right-handed turn
 * about mesh-local +X that `millosTurnSail` applies to the sail vertices.
 */
const WindmillHub: React.FC<{
  angle: THREE.IUniform<number>;
  modelScale: number;
  modelOrigin: number[];
}> = ({ angle, modelScale, modelOrigin }) => {
  const hubRef = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (hubRef.current) hubRef.current.rotation.x = angle.value;
  });
  return (
    <group
      name="windmill-hub"
      position={modelOrigin as [number, number, number]}
      scale={modelScale}
    >
      <mesh
        ref={hubRef}
        geometry={WINDMILL_HUB_GEOMETRY}
        material={WINDMILL_HUB_MATERIAL}
        position={[0, SAIL_HUB_Y, SAIL_HUB_Z]}
        receiveShadow
      />
    </group>
  );
};

/** Registered at load so the probe can find it before the farm mounts. */
visualTerm('frmSailCloth');
const SAIL_CLOTH_GEOMETRY = createSailClothGeometry();
const FANTAIL_GEOMETRY = createFantailGeometry();
/**
 * Weathered sail canvas: matte, both faces, its seams and tip wear in vertex
 * colour, and a little sky through the weave.
 */
const SAIL_CLOTH_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'windmill-sail-cloth',
  vertexColors: true,
  roughness: 0.93,
  metalness: 0,
  transparent: true,
  opacity: 0.9,
  side: THREE.DoubleSide,
});
/**
 * The lattice drawn through the cloth (`frmSailBars`, 2026-12-11): the GLB's
 * sail bars are a few centimetres across, under a pixel from the farm, so
 * the canvas filled each lattice as one pale board. Real sail cloth is laced
 * behind the bars and they shadow it, so the bars and the two uplongs are a
 * darker line pattern in the cloth's map (`createSailBarTexture`), aligned
 * to the full lattice whatever the reef.
 */
const SAIL_BAR_TEXTURE = createSailBarTexture();
onVisualTerm('frmSailBars', (value) => {
  SAIL_CLOTH_MATERIAL.map = value > 0.5 ? SAIL_BAR_TEXTURE : null;
  SAIL_CLOTH_MATERIAL.needsUpdate = true;
});
/** Tarred timber, the frame and fan of the fantail. */
const FANTAIL_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'windmill-fantail-timber',
  color: '#4a3a2c',
  roughness: 0.82,
  metalness: 0,
});

/**
 * Canvas on the sail lattices, turned with them about the hub, and the fantail
 * off the back of the cap (`windmillDressing.ts`). The canvas is a mesh of its
 * own, so `frmSailCloth` takes it out by visibility.
 */
const WindmillSailDressing: React.FC<{
  angle: THREE.IUniform<number>;
  modelScale: number;
  modelOrigin: number[];
}> = ({ angle, modelScale, modelOrigin }) => {
  const clothRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  useEffect(
    () =>
      onVisualTerm('frmSailCloth', (value) => {
        if (meshRef.current) meshRef.current.visible = value > 0.5;
      }),
    []
  );
  useFrame(() => {
    if (clothRef.current) clothRef.current.rotation.x = angle.value;
  });
  return (
    <group
      name="windmill-sail-dressing"
      position={modelOrigin as [number, number, number]}
      scale={modelScale}
    >
      <group ref={clothRef} position={[0, SAIL_HUB_Y, SAIL_HUB_Z]}>
        <mesh
          ref={meshRef}
          name="windmill-sail-cloth"
          geometry={SAIL_CLOTH_GEOMETRY}
          material={SAIL_CLOTH_MATERIAL}
          castShadow
          receiveShadow
        />
      </group>
      <mesh
        name="windmill-fantail"
        geometry={FANTAIL_GEOMETRY}
        material={FANTAIL_MATERIAL}
        castShadow
        receiveShadow
      />
    </group>
  );
};

export const GeneratedWindmillModel: React.FC = () => {
  const { scene } = useDracoGLTF(GENERATED_ASSET_PATHS.windmill);
  const angleRef = useRef<THREE.IUniform<number>>({ value: 0 });
  const windAngle = useRef(0);
  const atmosphereRef = useRef(createAtmosphereState());
  const reducedMotion = useReducedMotion();
  const open = useWindmillLearningStore((state) => state.open);
  const fromWalk = useWindmillLearningStore((state) => state.fromWalk);
  const stage = useWindmillLearningStore((state) => state.stage);
  const prepared = useMemo(() => prepareWindmillModel(scene, angleRef.current), [scene]);
  const { frame } = prepared;
  const section = useMemo(() => {
    if (!open || !frame) return null;
    const geometry = createWindmillCutawayGeometry(frame.part.geometry);
    const box = sweptBounds(
      geometry.getAttribute('position') as THREE.BufferAttribute,
      (geometry.getAttribute('aSailWeight') as THREE.BufferAttribute).array as Float32Array
    );
    geometry.boundingBox = box;
    geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return geometry;
  }, [open, frame]);
  useEffect(() => () => prepared.dispose(), [prepared]);
  useEffect(() => {
    if (frame) return useWindmillLearningStore.getState().registerModel();
  }, [frame]);
  useLayoutEffect(() => {
    if (!frame || !section) return;
    const { mesh, geometry, material, depth } = frame.part;
    const side = material.side,
      depthSide = depth.side;
    mesh.geometry = section;
    material.side = depth.side = THREE.DoubleSide;
    material.needsUpdate = depth.needsUpdate = true;
    return () => {
      mesh.geometry = geometry;
      material.side = side;
      depth.side = depthSide;
      material.needsUpdate = depth.needsUpdate = true;
      section.dispose();
    };
  }, [frame, section]);
  const framing = React.useCallback(() => {
    if (!frame) return null;
    const mesh = frame.part.mesh;
    mesh.updateWorldMatrix(true, false);
    const targets = {
      power: [-0.03, 0.015, 0.006],
      feed: [0.035, -0.127, 0.031],
      grind: [0.02, -0.188, 0.031],
      collect: [0.069, -0.306, 0.098],
    } as const;
    // Detail framing uses the lens, never a bypass of the ordinary 15m orbit limit.
    // Sight down the shoe, across the gap between the stones, then into the
    // receiving sack. The front timber otherwise obscures the discharge.
    const views = {
      power: [0.75, 0.12, 45],
      feed: [-0.24, 0.31, 7.5],
      grind: [-0.31, -0.127, 7.6],
      collect: [-0.16, -0.138, 10.5],
    };
    const [x, y, detail] = views[stage];
    const eye = mesh.localToWorld(new THREE.Vector3(x, y, 1.65));
    const target = mesh.localToWorld(new THREE.Vector3(...targets[stage]));
    return {
      eye: eye.toArray(),
      target: target.toArray(),
      fov: fromWalk ? detail : Math.max(detail, 20),
    };
  }, [frame, stage, fromWalk]);

  // Integrate active time, shared with the primitive's atmospheric speed.
  // Pausing or resuming never jumps to a later wall-clock sail angle.
  // The sails face +X, so a positive turn about +X reads anticlockwise from the
  // front; the angle decreases so they turn clockwise.
  useFrame((_state, delta) => {
    const { gameDay, gameTime, gameSpeed, weather, isTabVisible } =
      useGameSimulationStore.getState();
    if (!reducedMotion && isTabVisible && shownPace(gameSpeed) > 0) {
      const atmosphere = sampleAtmosphere(gameDay, gameTime, weather, atmosphereRef.current);
      windAngle.current =
        (windAngle.current - Math.min(delta, 0.1) * getWindmillAngularSpeed(atmosphere.wind)) %
        (Math.PI * 2);
    }
    // Every moving part, including the sail shadow, reads this one uniform.
    // Hand positioning works on pause and never overwrites the natural angle.
    const degrees = open ? useWindmillLearningStore.getState().sailDegrees : null;
    angleRef.current.value =
      degrees === null ? windAngle.current : -THREE.MathUtils.degToRad(degrees);
    WINDMILL_TURN.value = angleRef.current.value;
  }, -1);

  return (
    <>
      <primitive object={prepared.model} />
      {open && frame && <InspectionLens fromWalk={fromWalk} pose={framing} />}
      {frame && (
        <WindmillHub angle={angleRef.current} modelScale={frame.scale} modelOrigin={frame.origin} />
      )}
      {frame && (
        <WindmillSailDressing
          angle={angleRef.current}
          modelScale={frame.scale}
          modelOrigin={frame.origin}
        />
      )}
      {open && frame && (
        <WindmillInterior
          angle={angleRef.current}
          stage={stage}
          modelScale={frame.scale}
          modelOrigin={frame.origin}
        />
      )}
    </>
  );
};

GeneratedWindmillModel.displayName = 'GeneratedWindmillModel';

/**
 * The turning generated mill with both of its safety nets, matching
 * `GeneratedBody`. The fallback is still `WindmillPrimitiveBody`, whose own
 * blade group turns from the scene driver, so the sails move on either path.
 */
export const GeneratedWindmillBody: React.FC<{ fallback: React.ReactNode }> = ({ fallback }) => (
  <ErrorBoundary fallback={fallback}>
    <React.Suspense fallback={fallback}>
      <GeneratedWindmillModel />
    </React.Suspense>
  </ErrorBoundary>
);

GeneratedWindmillBody.displayName = 'GeneratedWindmillBody';
