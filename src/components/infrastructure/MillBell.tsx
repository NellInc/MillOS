/**
 * The bell in the clock tower, its voice, and the pigeons it puts up (art entry
 * F9). `millBellClock` says when it strikes; `MILL_BELL` there is for anybody
 * who wants to know.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { playMillBell } from '../../audio/millBellVoice';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { lampLitCopy, lampLitMaterial } from '../../utils/lampLitCopy';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import {
  SCHOOL_BELL_CLAPPER_HANG_Y,
  createSchoolBellCastingGeometry,
  createSchoolBellClapperGeometry,
  createSchoolBellHeadstockGeometry,
} from '../scenery/schoolBellGeometry';
import { ARCH_HALF, archHead, BELFRY, BELFRY_LAMPS, BELL_HANG, BELL_SCALE } from './belfry';
import {
  MILL_BELL,
  millBellAngle,
  millClapperAngle,
  stepMillBell,
  type MillBellState,
} from './millBellClock';
import { createPigeonFlock } from './pigeonBody';
import { flightOver } from './pigeonFlight';

const HALL = SITE_LAYOUT.factory.bounds;
/** World place of the axle: the clock house stands 3.78 m behind the front wall. */
const AT = [0, BELL_HANG, HALL.maxZ - 3.78] as const;
/** Sitting pigeons are a pixel or two from further off than this, metres. */
const BIRDS_SEEN = 125;
/** The clapper is only worth drawing from close by. */
const CLAPPER_SEEN = 60;

function painted(geometry: THREE.BufferGeometry, colour: string) {
  const c = new THREE.Color(colour);
  const { count } = geometry.getAttribute('position');
  const values = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.toArray(values, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

/** Casting, headstock and straps in one piece, swinging about the axle. */
function bellGeometry() {
  const { oak, iron } = createSchoolBellHeadstockGeometry();
  const parts = [
    painted(createSchoolBellCastingGeometry(), '#8f6c37'),
    painted(oak, '#4b3b2e'),
    painted(iron, '#2f393c'),
  ];
  const merged = mergeGeometries(parts)!;
  parts.forEach((part) => part.dispose());
  return merged;
}

const BRONZE = new THREE.MeshStandardMaterial({
  name: 'mill-bell',
  vertexColors: true,
  roughness: 0.42,
  metalness: 0.45,
});
const BRONZE_CLAPPER = new THREE.MeshStandardMaterial({ color: '#2f393c', roughness: 0.6 });
const PLUMAGE = new THREE.MeshStandardMaterial({
  name: 'tower-pigeons',
  vertexColors: true,
  roughness: 0.85,
});
/** After dark the lamps under the ceiling light the far side of the lantern from within: the
 * heads of the arches, and the posts more thinly downwards. Between them stands the night,
 * with a breath of light in its top. */
const GLOW = new THREE.MeshBasicMaterial({
  name: 'belfry-glow',
  color: '#ffdc9c',
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  side: THREE.BackSide,
});

function glowGeometry() {
  const { floor, ceiling, side } = BELFRY;
  const tall = ceiling - floor;
  const middle = (ceiling + floor) / 2;
  const parts: THREE.BufferGeometry[] = [];
  /** `alpha` by height, 0 at the sill and 1 at the ceiling. */
  const add = (part: THREE.BufferGeometry, alpha: (up: number) => number) => {
    const flat = part.index ? part.toNonIndexed() : part;
    const p = flat.getAttribute('position');
    const values = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const up = (p.getY(i) - floor) / tall;
      values.set([1, 0.72 + 0.28 * up, 0.5 + 0.5 * up, alpha(up)], i * 4);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(values, 4));
    parts.push(flat);
  };
  // Just inside the arches' and the posts' own inner faces.
  const inner = side - 0.036;
  for (let i = 0; i < 8; i++) {
    const turn = (i * Math.PI) / 4;
    add(
      new THREE.PlaneGeometry(2 * ARCH_HALF, tall, 1, 6)
        .translate(0, middle, inner - 0.02)
        .rotateY(turn),
      (up) => 0.15 * up ** 2
    );
    add(
      new THREE.ShapeGeometry(archHead(), 12).translate(0, ceiling, inner).rotateY(turn),
      (up) => 0.25 + 0.65 * up ** 3
    );
    add(
      new THREE.PlaneGeometry(0.2, tall, 1, 6)
        .translate(0, middle, 1.893)
        .rotateY(turn + Math.PI / 8),
      (up) => 0.1 + 0.75 * up ** 1.6
    );
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((part) => part.dispose());
  return merged.translate(0, -BELL_HANG, 0);
}

/** The lamps under the ceiling, in the bell's own metres: what they light of it from above. */
const CEILING_LAMPS = BELFRY_LAMPS.map(([x, z]) => {
  const y = (BELFRY.ceiling - 0.1 - BELL_HANG) / BELL_SCALE;
  return { at: [x, y, z] as const, power: 0.62 };
});
const LAMPLIGHT = lampLitMaterial('mill-bell-lamplight');

const toBell = new THREE.Vector3(),
  right = new THREE.Vector3();

export function MillBell() {
  const swing = useRef<THREE.Group>(null),
    clapper = useRef<THREE.Mesh>(null),
    glow = useRef<THREE.Mesh>(null),
    lamplight = useRef<THREE.Mesh>(null),
    birds = useRef<THREE.Mesh>(null);
  const seated = useRef(true);
  const made = useMemo(() => {
    const bell = bellGeometry();
    return {
      bell,
      lit: lampLitCopy([bell], CEILING_LAMPS),
      clapper: createSchoolBellClapperGeometry(),
      glow: glowGeometry(),
      flock: createPigeonFlock(),
    };
  }, []);
  useEffect(
    () => () => {
      made.bell.dispose();
      made.lit.dispose();
      made.clapper.dispose();
      made.glow.dispose();
      made.flock.geometry.dispose();
    },
    [made]
  );

  useFrame(({ camera }, delta) => {
    if (!swing.current || !clapper.current || !glow.current || !lamplight.current || !birds.current)
      return;
    const { gameTime, gameSpeed } = useGameSimulationStore.getState();
    toBell.set(...AT).sub(camera.position);
    const away = toBell.length();
    const { x, y, z } = camera.position;
    const indoors =
      y < HALL.maxY && x > HALL.minX && x < HALL.maxX && z > HALL.minZ && z < HALL.maxZ;
    if (stepMillBell(MILL_BELL as MillBellState, gameTime, gameSpeed, delta)) {
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      playMillBell({
        distance: away,
        pan: (toBell.dot(right) / Math.max(away, 1)) * 0.7,
        indoors,
      });
    }
    const { moving, since, strokes } = MILL_BELL;
    const angle = moving ? millBellAngle(since, strokes) : 0;
    swing.current.rotation.x = angle;
    clapper.current.rotation.x = millClapperAngle(angle);
    clapper.current.visible = away < CLAPPER_SEEN;
    LAMPLIGHT.opacity = EXTERIOR_LAMP_LEVEL.value;
    GLOW.opacity = LAMPLIGHT.opacity * 0.94;
    glow.current.visible = lamplight.current.visible = GLOW.opacity > 0.002;
    const flying = moving && since > 0 && since < flightOver(strokes);
    if (flying || !seated.current) made.flock.pose(since, flying ? strokes : 0);
    seated.current = !flying;
    // They sit on the outside of the front wall, where nobody in the hall can see them.
    birds.current.visible = flying || (away < BIRDS_SEEN && !indoors);
  });

  return (
    <group name="mill-bell" userData={{ dynamic: true }}>
      {/* The axle runs front to back, so from the yard the bell swings side to side. */}
      <group position={AT} rotation={[0, Math.PI / 2, 0]}>
        <group ref={swing} scale={BELL_SCALE}>
          <mesh name="mill-bell-casting" geometry={made.bell} material={BRONZE} />
          <mesh
            ref={lamplight}
            name="mill-bell-lamplight"
            geometry={made.lit}
            material={LAMPLIGHT}
          />
          <mesh
            ref={clapper}
            name="mill-bell-clapper"
            position={[0, SCHOOL_BELL_CLAPPER_HANG_Y, 0]}
            geometry={made.clapper}
            material={BRONZE_CLAPPER}
          />
        </group>
      </group>
      <mesh ref={glow} name="belfry-glow" position={AT} geometry={made.glow} material={GLOW} />
      <mesh ref={birds} name="tower-pigeons" geometry={made.flock.geometry} material={PLUMAGE} />
    </group>
  );
}
