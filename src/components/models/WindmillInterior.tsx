import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useGraphicsStore } from '../../stores/graphicsStore';
import type { WindmillLearningStage } from '../../stores/windmillLearningStore';
import { EXTERIOR_LAMP_LEVEL, EXTERIOR_LAMP_LENS_MATERIAL } from '../exterior/ExteriorLighting';
import { composeWorldSurface, type WorldSurfaceOverrides } from '../../utils/worldSurface';
import { angularRatios, gearContacts, sampleGrainPath, grainPhase } from './windmillMechanism';

export interface WindmillTaskLight {
  position: THREE.IUniform<THREE.Vector3>;
  color: THREE.IUniform<THREE.Color>;
  strength: THREE.IUniform<number>;
  gain: THREE.IUniform<number>;
}

/** One local PBR source, compiled only into owned inspection materials.
 * A scene Light changes every world's NUM_POINT_LIGHTS variant on open. This
 * uses Three's own distance falloff and direct BRDF without that global churn.
 * Working if the held same-page gain control changes the night interior, with
 * no scene-light addition and no change to the cached exterior materials.
 */
export function taskLitMaterial(
  color: string,
  profile: 'painted' | 'masonry' | 'metal' | 'fabric',
  light: WindmillTaskLight,
  metalness = 0,
  overrides?: WorldSurfaceOverrides
) {
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.82,
    metalness,
    envMapIntensity: metalness >= 0.5 ? 0.55 : 1,
  });
  material.userData.windmillTaskLight = light;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uMillLampPosition: light.position,
      uMillLampColor: light.color,
      uMillLampStrength: light.strength,
      uMillLampGain: light.gain,
    });
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
      uniform vec3 uMillLampPosition;
      uniform vec3 uMillLampColor;
      uniform float uMillLampStrength;
      uniform float uMillLampGain;
    `
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
      #if defined(RE_Direct) && defined(STANDARD)
        vec3 millLampVector = (viewMatrix * vec4(uMillLampPosition, 1.0)).xyz - geometryPosition;
        float millLampDistance = length(millLampVector);
        IncidentLight millLamp;
        millLamp.direction = millLampVector / max(millLampDistance, 0.0001);
        millLamp.color = uMillLampColor * uMillLampStrength * uMillLampGain *
          getDistanceAttenuation(millLampDistance, 6.5, 2.0);
        millLamp.visible = true;
        // r186 initialises this only when a scene direct light exists. A local
        // source also needs it when the global count is zero (including Low).
        #if NUM_SUN_LIGHTS == 0 && NUM_DIR_LIGHTS == 0 && NUM_POINT_LIGHTS == 0 && NUM_SPOT_LIGHTS == 0
          material.multiScatteringCompensation = 1.0 + material.specularColorBlended *
            (1.0 / max(material.dfg.x + material.dfg.y, 0.0001) - 1.0);
        #endif
        RE_Direct(millLamp, geometryPosition, geometryNormal, geometryViewDir,
          geometryClearcoatNormal, material, reflectedLight);
      #endif
    `
      );
  };
  return composeWorldSurface(material, profile, {
    cacheKey: 'windmill_task_lamp_v1',
    overrides: { objectSpace: 1, ...overrides },
  });
}

type Parts = THREE.BufferGeometry[];
type Point = THREE.Vector3Tuple;
const CX = -0.03;
const CZ = 0.006;
export const WINDMILL_KERNEL_RADIUS = 0.0017;

/** Each geometry is built in real component metres before surface treatment. */
export function createWindmillInteriorGeometry(scale: number) {
  const wood: Parts = [],
    stone: Parts = [],
    iron: Parts = [],
    cream: Parts = [],
    cloth: Parts = [],
    lens: Parts = [];
  const crown: Parts = [],
    upright: Parts = [],
    nut: Parts = [],
    runner: Parts = [];
  const transform = (
    parts: Parts,
    geometry: THREE.BufferGeometry,
    p: Point,
    rotation: Point = [0, 0, 0],
    tint = 0xffffff
  ) => {
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)));
    geometry.translate(...p);
    geometry.scale(scale, scale, scale);
    // All primitive types merge through the same non-indexed attribute contract.
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    if (plain !== geometry) geometry.dispose();
    if (
      parts === wood ||
      parts === crown ||
      parts === upright ||
      parts === stone ||
      parts === runner ||
      parts === cloth
    ) {
      const pos = plain.getAttribute('position');
      const color = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      const c = new THREE.Color(tint);
      const timber = parts === wood || parts === crown || parts === upright;
      const piece = timber ? 0.8 + 0.2 * Math.cos(parts.length * 2.4) : 1;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / scale;
        const shade =
          parts === cloth
            ? 0.44 + 0.56 * THREE.MathUtils.smoothstep(y, -0.424, -0.393)
            : timber
              ? piece * (0.85 + 0.15 * plain.getAttribute('normal').getY(i))
              : 1;
        color.setXYZ(i, c.r * shade, c.g * shade, c.b * shade);
      }
      plain.setAttribute('color', color);
    }
    parts.push(plain);
  };
  const box = (parts: Parts, p: Point, size: Point, rotation?: Point, tint?: number) =>
    transform(parts, new THREE.BoxGeometry(...size), p, rotation, tint);
  const cylinder = (
    parts: Parts,
    p: Point,
    r: number,
    h: number,
    rotation?: Point,
    top = r,
    segments = 24
  ) => transform(parts, new THREE.CylinderGeometry(top, r, h, segments), p, rotation);
  const ring = (
    parts: Parts,
    p: Point,
    inner: number,
    outer: number,
    h: number,
    arc = Math.PI * 2,
    tint?: number
  ) =>
    transform(
      parts,
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(inner, -h / 2),
          new THREE.Vector2(outer, -h / 2),
          new THREE.Vector2(outer, h / 2),
          new THREE.Vector2(inner, h / 2),
          new THREE.Vector2(inner, -h / 2),
        ],
        32,
        arc === Math.PI ? Math.PI / 2 : 0,
        arc
      ),
      p,
      undefined,
      tint
    );
  const beam = (parts: Parts, a: Point, b: Point, width: number) => {
    const start = new THREE.Vector3(...a),
      end = new THREE.Vector3(...b);
    const geometry = new THREE.BoxGeometry(width, start.distanceTo(end), width);
    geometry.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        end.clone().sub(start).normalize()
      )
    );
    transform(parts, geometry, start.add(end).multiplyScalar(0.5).toArray());
  };
  // A closed cross-section creates an actual thick lining, including both cut returns.
  transform(
    cream,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.219, -0.428),
        new THREE.Vector2(0.164, 0.069),
        new THREE.Vector2(0.154, 0.069),
        new THREE.Vector2(0.209, -0.428),
        new THREE.Vector2(0.219, -0.428),
      ],
      32,
      Math.PI / 2,
      Math.PI
    ),
    [CX, 0, CZ]
  );
  for (const side of [-1, 1]) {
    beam(cream, [CX + side * 0.214, -0.428, CZ], [CX + side * 0.159, 0.069, CZ], 0.011);
  }
  for (const y of [-0.428, -0.22]) {
    // Full circular galleries surround the machinery opening, supported below.
    if (y < -0.3) cylinder(wood, [CX, y, CZ], 0.211, 0.009);
    else {
      // The meal trunk passes through the stone floor. Keep the complete
      // gallery, with an actual mortise instead of a chute through solid oak.
      const gallery = new THREE.Shape();
      gallery.absarc(CX, -CZ, 0.187, 0, Math.PI * 2, false);
      const machinery = new THREE.Path();
      machinery.absarc(CX, -CZ, 0.115, 0, Math.PI * 2, true);
      const trunk = new THREE.Path();
      trunk.moveTo(0.071, -0.084);
      trunk.lineTo(0.103, -0.084);
      trunk.lineTo(0.103, -0.11);
      trunk.lineTo(0.071, -0.11);
      trunk.closePath();
      gallery.holes.push(machinery, trunk);
      transform(
        wood,
        new THREE.ExtrudeGeometry(gallery, {
          depth: 0.009,
          bevelEnabled: false,
          curveSegments: 16,
        }),
        [0, y - 0.0045, 0],
        [-Math.PI / 2, 0, 0]
      );
    }
    for (const z of [-0.13, 0.115]) box(wood, [CX, y - 0.014, z], [0.3, 0.02, 0.018]);
  }
  for (const x of [-0.16, 0.12]) {
    for (const z of [-0.1, 0.09]) {
      box(wood, [x, -0.19, z], [0.019, 0.47, 0.019]);
      beam(wood, [x, -0.21, z], [x * 0.55, -0.12, z], 0.012);
    }
  }
  // Bearing trestles transmit the shaft loads into the timber frame.
  for (const y of [0.0948, -0.24]) {
    box(wood, [-0.045, y - 0.035, 0.031], [0.24, 0.019, 0.028]);
    for (const x of [-0.13, 0.07]) beam(wood, [x, y - 0.095, -0.03], [x, y - 0.025, 0.031], 0.014);
  }

  for (const y of [-0.12, -0.29]) ring(iron, [-0.06, y, 0.031], 0.008, 0.015, 0.012);
  // Crown wheel lies in YZ, with face pegs pointing west along -X.
  // The windshaft is part of this same rigid +1 assembly, reaching the retained bearing.
  cylinder(crown, [0, -0.13, 0], 0.009, 0.31, undefined, 0.009, 12);
  ring(crown, [0, 0, 0], 0.047, 0.063, 0.012);
  for (const a of [0, Math.PI / 2]) box(crown, [0, 0, 0], [0.118, 0.012, 0.013], [0, a, 0]);
  for (let i = 0; i < gearContacts.crown.teeth; i++) {
    const a = (i * Math.PI * 2) / 48 + gearContacts.crown.phase;
    cylinder(
      crown,
      [Math.cos(a) * 0.066, 0.008, Math.sin(a) * 0.066],
      0.0022,
      0.017,
      undefined,
      0.0022,
      6
    );
  }
  // Crown is authored about Y then reoriented to X, including its face pegs.
  for (const geometry of crown) geometry.rotateZ(Math.PI / 2);
  // Wallower, upright shaft and great spur are one rigid -3 assembly.
  cylinder(upright, [0, -0.21, 0], 0.007, 0.46, undefined, 0.007, 12);
  for (const y of [-0.011, 0.011]) cylinder(upright, [0, y, 0], 0.024, 0.005);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16;
    cylinder(
      upright,
      [Math.cos(a) * 0.022, 0, Math.sin(a) * 0.022],
      0.0028,
      0.025,
      undefined,
      0.0028,
      6
    );
  }
  const spurY = -0.4208;
  ring(upright, [0, spurY, 0], 0.043, 0.062, 0.014);
  for (const a of [0, Math.PI / 2]) box(upright, [0, spurY, 0], [0.12, 0.014, 0.012], [0, a, 0]);
  for (let i = 0; i < 64; i++) {
    const a = (i * Math.PI * 2) / 64 + gearContacts.spur.phase;
    box(
      upright,
      [Math.cos(a) * 0.064, spurY, Math.sin(a) * 0.064],
      [0.005, 0.012, 0.003],
      [0, -a, 0]
    );
  }
  cylinder(nut, [0, 0.04, 0], 0.0045, 0.085, undefined, 0.0045, 12);
  cylinder(nut, [0, 0, 0], 0.0135, 0.018, undefined, 0.0135, 16);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16;
    box(nut, [Math.cos(a) * 0.016, 0, Math.sin(a) * 0.016], [0.005, 0.016, 0.003], [0, -a, 0]);
  }
  // Bed-stone bearers bridge the upper gallery and meet the actual underside.
  for (const z of [-0.018, 0.08]) box(wood, [0.02, -0.224, z], [0.29, 0.016, 0.018]);
  // Two separate annular stones, an open eye, a visible inter-stone gap.
  ring(stone, [0.02, -0.207, 0.031], 0.009, 0.072, 0.018, Math.PI * 2, 0xb3b4b4);
  ring(runner, [0, 0, 0], 0.009, 0.071, 0.012);
  // A dark hoop with one broad ochre mark makes a turn countable against
  // the fixed bed. Attach it to the runner's rigid batch, never the casing.
  ring(runner, [0, 0, 0], 0.0708, 0.0717, 0.0048, Math.PI * 2, 0x534639);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const mark = i === 0;
    box(
      runner,
      [0.0719 * Math.sin(a), 0, 0.0719 * Math.cos(a)],
      [mark ? 0.008 : 0.002, mark ? 0.008 : 0.002, 0.001],
      [0, a, 0],
      mark ? 0xffad3c : 0xe6d9b8
    );
  }
  // Separated face sectors leave real radial furrows down to the basal stone.
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 + 0.018;
    const span = Math.PI / 6 - 0.036;
    const face = new THREE.Shape();
    face.moveTo(Math.cos(a) * 0.012, Math.sin(a) * 0.012);
    face.absarc(0, 0, 0.012, a, a + span, false);
    face.lineTo(Math.cos(a + span) * 0.07, Math.sin(a + span) * 0.07);
    face.absarc(0, 0, 0.07, a + span, a, true);
    face.closePath();
    transform(
      runner,
      new THREE.ExtrudeGeometry(face, {
        depth: 0.003,
        bevelEnabled: true,
        bevelSize: 0.0004,
        bevelThickness: 0.0004,
        bevelSegments: 1,
        curveSegments: 2,
      }),
      [0, 0.0058, 0],
      [-Math.PI / 2, 0, 0]
    );
  }
  ring(wood, [0.02, -0.195, 0.031], 0.074, 0.079, 0.032, Math.PI);
  // Match the panel ends to the flare: no gaps at the corners or crossing
  // boards at the throat. The lip and its pegs share the existing batches.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const panel = new THREE.BoxGeometry(0.05, 0.052, 0.004);
    const pos = panel.getAttribute('position');
    for (let v = 0; v < pos.count; v++)
      pos.setX(v, Math.sign(pos.getX(v)) * (0.025 + Math.sin(0.45) * pos.getY(v)));
    panel.computeVertexNormals();
    transform(
      wood,
      panel.rotateX(0.45),
      [0.042 + 0.025 * Math.sin(a), -0.102, 0.031 + 0.025 * Math.cos(a)],
      [0, a, 0],
      0xffcc8d
    );
    box(
      wood,
      [0.042 + 0.036 * Math.sin(a), -0.078, 0.031 + 0.036 * Math.cos(a)],
      [0.072, 0.005, 0.006],
      [0, a, 0]
    );
    for (const side of [-1, 1])
      box(
        iron,
        [
          0.042 + 0.0325 * Math.sin(a) + side * 0.03 * Math.cos(a),
          -0.084,
          0.031 + 0.0325 * Math.cos(a) - side * 0.03 * Math.sin(a),
        ],
        [0.005, 0.016, 0.004],
        [0, a, 0]
      );
  }
  // The hopper seats in cantilever arms from the existing frame, and the
  // feeding shoe hangs from its lower rim instead of floating in the cutaway.
  for (const [postZ, rimZ] of [
    [-0.1, -0.003],
    [0.09, 0.063],
  ] as const) {
    beam(wood, [0.12, -0.075, postZ], [0.078, -0.079, rimZ], 0.008);
    beam(wood, [-0.16, -0.075, postZ], [0.006, -0.079, rimZ], 0.008);
  }
  for (const z of [0.02, 0.042]) beam(iron, [0.056, -0.125, z], [0.053, -0.14, z], 0.0015);
  // A bracketed, enclosed task lamp makes night-time inspection legible.
  // Its one bounded source shares the existing dimmer and has no shadow map.
  beam(iron, [0.12, -0.037, 0.09], [0.09, -0.037, 0.11], 0.002);
  cylinder(iron, [0.09, -0.039, 0.11], 0.01, 0.004, undefined, 0.003, 12);
  cylinder(iron, [0.09, -0.061, 0.11], 0.009, 0.004, undefined, 0.009, 12);
  cylinder(lens, [0.09, -0.05, 0.11], 0.0075, 0.018, undefined, 0.0075, 12);
  for (const x of [0.082, 0.098]) box(iron, [x, -0.05, 0.11], [0.0015, 0.02, 0.002]);
  box(wood, [0.04, -0.1425, 0.031], [0.035, 0.004, 0.018], [0, 0, 0.22]);
  for (const z of [0.02, 0.042]) box(wood, [0.04, -0.138, z], [0.035, 0.009, 0.004], [0, 0, 0.22]);
  // Meal chute has a rear panel and two sides; its front is genuinely open.
  box(wood, [0.049, -0.206, 0.1055], [0.061, 0.004, 0.016], [0, 0.191, -0.202]);
  box(wood, [0.0625, -0.204, 0.0945], [0.03, 0.011, 0.002], [0, 0.191, -0.202]);
  box(wood, [0.087, -0.285, 0.088], [0.022, 0.14, 0.004]);
  for (const x of [0.075, 0.099]) box(wood, [x, -0.285, 0.096], [0.004, 0.14, 0.02]);
  // Turned-over cuff and open throat. The last particles disappear inside
  // the bag, below the rim, rather than through a solid cylindrical lid.
  const sack = [
    [0, -0.4235],
    [0.026, -0.4235],
    [0.03, -0.418],
    [0.028, -0.398],
    [0.023, -0.376],
    [0.02, -0.362],
    [0.023, -0.361],
    [0.022, -0.356],
    [0.017, -0.356],
    [0.016, -0.362],
    [0.02, -0.377],
    [0, -0.377],
  ];
  const bag = new THREE.LatheGeometry(
    sack.map(([r, y]) => new THREE.Vector2(r, y)),
    32
  );
  const fabric = bag.getAttribute('position');
  for (let i = 0; i < fabric.count; i++) {
    const x = fabric.getX(i),
      y = fabric.getY(i),
      z = fabric.getZ(i);
    const a = Math.atan2(x, z);
    const fold = 1 + 0.07 * Math.sin(7 * a + 36 * y) + 0.035 * Math.cos(4 * a - 45 * y);
    fabric.setXYZ(i, x * fold, y, z * fold);
  }
  bag.computeVertexNormals();
  transform(cloth, bag, [0.087, 0, 0.098]);
  const lists = { wood, stone, iron, cream, cloth, lens, crown, upright, nut, runner };
  return Object.fromEntries(
    Object.entries(lists).map(([name, parts]) => {
      const geometry = mergeGeometries(parts, false)!;
      parts.forEach((part) => part.dispose());
      geometry.computeBoundingSphere();
      return [name, geometry];
    })
  ) as Record<keyof typeof lists, THREE.BufferGeometry>;
}

export interface WindmillInteriorProps {
  angle: THREE.IUniform<number>;
  stage: WindmillLearningStage;
  modelScale: number;
  modelOrigin: THREE.Vector3Tuple;
}

export function WindmillInterior({ angle, stage, modelScale, modelOrigin }: WindmillInteriorProps) {
  const directLight = useGraphicsStore(
    (state) =>
      !state.graphics.perfDebug.disablePunctualLights &&
      !state.graphics.perfDebug.disableLightingPolish
  );
  const root = useRef<THREE.Group>(null);
  const light = useMemo<WindmillTaskLight>(
    () => ({
      position: { value: new THREE.Vector3() },
      color: { value: new THREE.Color('#ffdda8') },
      strength: { value: 0 },
      gain: { value: 1 },
    }),
    []
  );
  const crown = useRef<THREE.Mesh>(null),
    upright = useRef<THREE.Mesh>(null);
  const nut = useRef<THREE.Mesh>(null),
    runner = useRef<THREE.Mesh>(null);
  const grain = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => createWindmillInteriorGeometry(modelScale), [modelScale]);
  const materials = useMemo(() => {
    const make = (
      color: string,
      profile: 'painted' | 'masonry' | 'metal' | 'fabric',
      metalness = 0,
      overrides?: WorldSurfaceOverrides
    ) => taskLitMaterial(color, profile, light, metalness, overrides);
    const wood = make('#b58052', 'painted');
    const stone = make('#d0c5ab', 'masonry', 0, { lichen: 0 });
    const cloth = make('#c7b889', 'fabric');
    wood.vertexColors = stone.vertexColors = cloth.vertexColors = true;
    return {
      wood,
      stone,
      iron: make('#45484a', 'metal', 0.65),
      cream: make('#c1b7a1', 'masonry', 0, { lichen: 0 }),
      cloth,
      grain: make('#d6ae5e', 'painted'),
    };
  }, [light]);
  const kernelGeometry = useMemo(
    () => new THREE.SphereGeometry(WINDMILL_KERNEL_RADIUS * modelScale, 5, 3).scale(1, 0.65, 0.65),
    [modelScale]
  );
  const scratch = useMemo(
    () => ({ position: new THREE.Vector3(), matrix: new THREE.Matrix4() }),
    []
  );
  useEffect(
    () => () => {
      Object.values(geometry).forEach((item) => item.dispose());
      kernelGeometry.dispose();
    },
    [geometry, kernelGeometry]
  );
  useEffect(() => () => Object.values(materials).forEach((item) => item.dispose()), [materials]);
  // The key carries the mesh and scale too: a rebuilt mesh with the clock still
  // would otherwise keep identity matrices.
  const lastGrainStateRef = useRef({
    angle: Number.NaN,
    stage: '',
    mesh: null as THREE.InstancedMesh | null,
    scale: Number.NaN,
  });
  useFrame(() => {
    if (root.current) {
      light.position.value.set(0.09 * modelScale, -0.05 * modelScale, 0.11 * modelScale);
      root.current.localToWorld(light.position.value);
      light.strength.value = directLight ? EXTERIOR_LAMP_LEVEL.value * 40 : 0;
    }
    if (crown.current) crown.current.rotation.x = angle.value * angularRatios.crown;
    if (upright.current) upright.current.rotation.y = angle.value * angularRatios.upright;
    if (nut.current) nut.current.rotation.y = angle.value * angularRatios.stoneNut;
    if (runner.current) runner.current.rotation.y = angle.value * angularRatios.runner;
    if (!grain.current) return;
    const showGrain = stage !== 'power';
    grain.current.visible = showGrain;
    if (!showGrain) return;
    const last = lastGrainStateRef.current;
    if (
      angle.value === last.angle &&
      stage === last.stage &&
      grain.current === last.mesh &&
      modelScale === last.scale
    ) {
      return;
    }
    last.angle = angle.value;
    last.stage = stage;
    last.mesh = grain.current;
    last.scale = modelScale;
    for (let i = 0; i < 24; i++) {
      const phase = grainPhase(angle.value, i);
      sampleGrainPath(stage, phase, scratch.position).multiplyScalar(modelScale);
      scratch.matrix.makeTranslation(scratch.position);
      grain.current.setMatrixAt(i, scratch.matrix);
    }
    grain.current.instanceMatrix.needsUpdate = true;
  });
  const p = (x: number, y: number, z: number): Point => [
    x * modelScale,
    y * modelScale,
    z * modelScale,
  ];
  return (
    <group
      ref={root}
      name="windmill-interior"
      position={modelOrigin}
      userData={{ noStaticBatch: true }}
      dispose={null}
    >
      {(['wood', 'stone', 'iron', 'cream', 'cloth'] as const).map((name) => (
        <mesh key={name} geometry={geometry[name]} material={materials[name]} receiveShadow />
      ))}
      <mesh
        name="windmill-crown"
        ref={crown}
        position={p(-0.03, 0.0948, 0.031)}
        geometry={geometry.crown}
        material={materials.wood}
      />
      <mesh
        name="windmill-upright"
        ref={upright}
        position={p(-0.06, 0.1608, 0.031)}
        geometry={geometry.upright}
        material={materials.wood}
      />
      <mesh
        name="windmill-stone-nut"
        ref={nut}
        position={p(0.02, -0.26, 0.031)}
        geometry={geometry.nut}
        material={materials.iron}
      />
      <mesh
        name="windmill-runner"
        ref={runner}
        position={p(0.02, -0.185, 0.031)}
        geometry={geometry.runner}
        material={materials.stone}
      />
      <mesh
        name="windmill-inspection-lens"
        geometry={geometry.lens}
        material={EXTERIOR_LAMP_LENS_MATERIAL}
        dispose={null}
      />
      <instancedMesh
        name="windmill-grain"
        ref={grain}
        args={[kernelGeometry, materials.grain, 24]}
        frustumCulled={false}
      />
    </group>
  );
}
