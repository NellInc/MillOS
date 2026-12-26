/**
 * The flour laboratory, as it stands in the hall (B18): the room, everything in
 * it, and the few things the technician picks up. Mounted from AccessFittings
 * in place of the old bench and the tea table.
 *
 * Across the hall the room is three draws. The things that move are drawn only near by; they are
 * placed by the body's own pose (`flourTest.place`), so a hand and what it holds
 * are never a frame apart.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FLOUR_LAB } from '../../constants/flourLab';
import { applyWorldSurface } from '../../utils/worldSurface';
import { SceneText } from '../shared/SceneText';
import {
  FLOUR_TEST_BENCH,
  createFlourTestState,
  flourTest,
  flourTestEase,
  sampleFlourTest,
  type FlourTestCue,
  type TestPose,
} from '../workers/flourTest';
import { buildFlourLab, buildFlourTools } from './flourLabGeometry';

const M = {
  shell: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'flour-lab-joinery',
      vertexColors: true,
      roughness: 0.46,
    }),
    'painted',
    { indoorBounce: 0.85, reliefMetres: 0.00035 }
  ),
  things: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'flour-lab-things',
      vertexColors: true,
      roughness: 0.62,
    }),
    'painted',
    { indoorBounce: 0.95, reliefMetres: 0 }
  ),
  metal: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'flour-lab-metal',
      vertexColors: true,
      roughness: 0.27,
      metalness: 0.82,
      envMapIntensity: 1.12,
    }),
    'metal',
    { indoorBounce: 0.85 }
  ),
  glass: new THREE.MeshStandardMaterial({
    name: 'flour-lab-glass',
    // Clean glass takes light rather than giving it: a pale pane in the sun is a veil.
    color: '#6f857d',
    roughness: 0.07,
    metalness: 0,
    envMapIntensity: 1.25,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
  }),
  /** Light sources: the bulbs, the shades' lit insides, the oven. */
  glow: new THREE.MeshBasicMaterial({ name: 'flour-lab-glow', vertexColors: true }),
  flour: new THREE.MeshStandardMaterial({
    name: 'flour-lab-flour',
    vertexColors: true,
    roughness: 0.96,
  }),
};

/** Beyond this the hands are a few pixels, and what they hold is less. */
const TOOLS_WITHIN = 16;
/** And past this the jars and loaves are: the room is then three draws. */
const THINGS_WITHIN = 18;
/** The signwriter's letters can be made out from farther. */
const LETTERS_WITHIN = 32;
const MOTES = 40;
const REST = sampleFlourTest(0, createFlourTestState());
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Move a thing between where it rests and where the test has it. */
function put(object: THREE.Object3D | null, rest: TestPose, now: TestPose, w: number) {
  if (!object) return;
  const mix = (a: number, b: number) => a + (b - a) * w;
  object.position.set(mix(rest.x, now.x), mix(rest.y, now.y), mix(rest.z, now.z));
  object.quaternion.setFromEuler(
    _e.set(mix(rest.pitch, now.pitch), mix(rest.yaw, now.yaw), mix(rest.roll, now.roll), 'YXZ')
  );
}
function heapOf(mesh: THREE.Object3D | null, amount: number, wide: number, high: number) {
  if (!mesh) return;
  mesh.visible = amount > 0.004;
  // A heap spreads faster than it rises.
  const r = Math.cbrt(Math.max(0, amount));
  mesh.scale.set(wide * (0.35 + 0.65 * r), Math.max(1e-4, high * r), wide * (0.35 + 0.65 * r));
}

function FlourTools() {
  const tools = useMemo(buildFlourTools, []);
  useEffect(() => () => Object.values(tools).forEach((g) => g.dispose()), [tools]);
  const root = useRef<THREE.Group>(null);
  const parts = useRef<Record<string, THREE.Object3D | null>>({});
  const motes = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const place = (cue: FlourTestCue) => {
      const group = root.current;
      if (!group?.visible) return;
      const now = cue.state,
        w = flourTestEase(cue),
        p = parts.current;
      put(p.sieve, REST.sieve, now.sieve, w);
      put(p.scoop, REST.scoop, now.scoop, w);
      put(p.pencil, REST.pencil, now.pencil, w);
      put(p.pan, REST.pan, now.pan, w);
      if (p.needle) p.needle.rotation.z = now.needle * w;
      heapOf(p.load, 1 + (now.load - 1) * w, 0.08, 0.026);
      heapOf(p.sifted, now.sifted * w, 0.082, 0.03);
      heapOf(p.inScoop, now.inScoop * w, 0.027, 0.03);
      if (p.inScoop) p.inScoop.scale.z *= 1.55;
      heapOf(p.inPan, now.inPan * w, 0.056, 0.03);
      const mesh = motes.current;
      if (!mesh) return;
      const falling = now.falling * w;
      mesh.visible = falling > 0.02;
      if (!mesh.visible) return;
      // Each fleck falls on its own beat; the clock is the test's own.
      const drop = Math.max(0.01, now.fallY - now.fallTo);
      for (let i = 0; i < MOTES; i++) {
        const a = i * 2.39996,
          r = Math.sqrt((i + 0.5) / MOTES) * now.fallWide;
        const beat = (cue.seconds * 3.1 + i * 0.618) % 1;
        const size = i / MOTES < falling ? 0.0022 + 0.0016 * ((i * 7) % 5) * 0.25 : 0;
        _m.compose(
          _p.set(
            now.fallX + Math.cos(a) * r,
            now.fallY - drop * beat * beat,
            now.fallZ + Math.sin(a) * r
          ),
          _q.identity(),
          _s.set(size, size * (1.4 + 3 * beat), size)
        );
        mesh.setMatrixAt(i, _m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    flourTest.place = place;
    place(flourTest);
    return () => {
      if (flourTest.place === place) flourTest.place = undefined;
    };
  }, []);

  useFrame(({ camera }) => {
    const group = root.current;
    if (!group) return;
    const near =
      Math.hypot(camera.position.x - FLOUR_LAB.post[0], camera.position.z - FLOUR_LAB.post[2]) <
        TOOLS_WITHIN && camera.position.y < 9;
    if (near === group.visible) return;
    group.visible = near;
    if (near) flourTest.place?.(flourTest);
  });

  const keep = (name: string) => (object: THREE.Object3D | null) => {
    parts.current[name] = object;
  };
  const B = FLOUR_TEST_BENCH;
  return (
    <group ref={root} name="flour-test-tools" position={[...FLOUR_LAB.post]}>
      <group ref={keep('sieve')}>
        <mesh geometry={tools.sieve} material={M.things} castShadow />
        <mesh
          ref={keep('load')}
          geometry={tools.flour}
          material={M.flour}
          position={[0, 0.011, 0]}
        />
      </group>
      <group ref={keep('scoop')}>
        <mesh geometry={tools.scoop} material={M.things} castShadow />
        <mesh
          ref={keep('inScoop')}
          geometry={tools.flour}
          material={M.flour}
          position={[0, -0.012, 0.108]}
        />
      </group>
      <mesh ref={keep('pencil')} geometry={tools.pencil} material={M.things} />
      <group ref={keep('pan')}>
        <mesh geometry={tools.pan} material={M.metal} castShadow />
        <mesh
          ref={keep('inPan')}
          geometry={tools.flour}
          material={M.flour}
          position={[0, 0.004, 0]}
        />
      </group>
      <mesh
        ref={keep('sifted')}
        geometry={tools.flour}
        material={M.flour}
        position={[B.tray.x, B.top + 0.0065, B.tray.z]}
      />
      <mesh
        ref={keep('needle')}
        geometry={tools.needle}
        material={M.things}
        position={[B.scale.x, B.scale.dialY, B.scale.dialZ]}
      />
      <instancedMesh
        ref={motes}
        args={[tools.mote, M.flour, MOTES]}
        frustumCulled={false}
        visible={false}
      />
    </group>
  );
}

export function FlourLab() {
  const near = useRef<THREE.Group>(null);
  const letters = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    if (!near.current) return;
    const [x, , z] = FLOUR_LAB.post;
    const away = Math.hypot(camera.position.x - x, camera.position.z - z, camera.position.y - 1.5);
    near.current.visible = away < THINGS_WITHIN + (near.current.visible ? 1.5 : 0);
    if (letters.current) letters.current.visible = away < LETTERS_WITHIN;
  });
  const lab = useMemo(buildFlourLab, []);
  useEffect(() => () => Object.values(lab).forEach((g) => g.dispose()), [lab]);
  const cornice = FLOUR_LAB.height - 0.16;
  return (
    <group name="flour-laboratory">
      <mesh
        name="flour-lab-frame"
        geometry={lab.frame}
        material={M.shell}
        castShadow
        receiveShadow
      />
      <mesh name="flour-lab-joinery" geometry={lab.shell} material={M.shell} receiveShadow />
      <mesh name="flour-lab-glass" geometry={lab.glass} material={M.glass} renderOrder={2} />
      <group ref={near} name="flour-lab-near">
        <mesh name="flour-lab-things" geometry={lab.things} material={M.things} receiveShadow />
        <mesh name="flour-lab-metal" geometry={lab.metal} material={M.metal} receiveShadow />
        <mesh name="flour-lab-jars" geometry={lab.jars} material={M.glass} renderOrder={1} />
        <mesh name="flour-lab-glow" geometry={lab.glow} material={M.glow} />
        <FlourTools />
      </group>
      {/* Signwriter's gold on the frieze: over the bench outside, and over the door. */}
      <group ref={letters}>
        {([1, -1] as const).map((side) => (
          <SceneText
            key={side}
            surface="painted"
            position={[-20, cornice, side > 0 ? FLOUR_LAB.maxZ + 0.002 : FLOUR_LAB.minZ - 0.002]}
            rotation={[0, side > 0 ? 0 : Math.PI, 0]}
            fontSize={0.125}
            letterSpacing={0.09}
            color="#e2c37a"
            anchorX="center"
            anchorY="middle"
          >
            FLOUR LABORATORY
          </SceneText>
        ))}
      </group>
    </group>
  );
}
