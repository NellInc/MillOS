import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  HALL_CLOCK,
  HALL_DOOR,
  HALL_FLOOR,
  HALL_ROOMS,
  HALL_SHELL,
  MANTEL_CLOCK,
} from '../../constants/stationHallLayout';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { EXTERIOR_LAMP_LEVEL, ExteriorLampPool } from '../exterior/ExteriorLighting';
import { SceneText } from '../shared/SceneText';
import { RailwayGeometry } from './railwayGeometry';
import { buildHallFittings } from './stationHallFittings';
import { setIndoorLight } from './stationHallCompany';
import { HALL_MATERIAL, setHallLight } from './stationHallLight';
import { HALL_POSTERS, POSTER_NAME_DROP, POSTER_RATIO } from './stationHallPosters';
import { StationHallPeople } from './StationHallPeople';
import { artOn } from '../../runtime/artSwitches';
import { CANOPY_WALL_X } from './stationFinish';
import { shineByDay, WINDOW_SHINE } from './windowShine';

/**
 * Riverside Station's rooms (art entry F6). Close to, the panes are glass and
 * the rooms are there; further off the panes close to the dark or lamplit
 * glass the station always had, and nothing behind them is drawn.
 */
const LETTERING = `${import.meta.env.BASE_URL}fonts/RiversideRosario-Regular.ttf`;
const MIDDLE = { x: 145, z: 55 } as const;
/** Metres from the middle of the hall over which the panes close. */
const CLOSING = 72;
const CLOSED = 88;
/** Metres within which lettering and people are worth drawing. */
const NEAR = 34;

const DAY = new THREE.Color('#14242e');
const NIGHT = new THREE.Color('#4c3e26');
const CLEAR = new THREE.Color('#8b9fa6');
/** How clear a pane is close to. */
const PANE = 0.24;
const PANE_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'station-hall-panes',
  color: CLEAR.clone(),
  emissive: '#ffb84d',
  emissiveIntensity: 0,
  roughness: 0.05,
  metalness: 0.1,
  envMapIntensity: 1.6,
  transparent: true,
  opacity: 0.2,
  depthWrite: false,
});

/** ART finStation: by day these panes mirror the sky, and platform 1's canopy over theirs. */
const PANE_SHINE = artOn('finStation')
  ? shineByDay(PANE_MATERIAL, { x: CANOPY_WALL_X - 0.2, y: 5.25, toX: 154.6 })
  : null;

/** The ticket office's glass and the doors': always clear. */
const INNER_GLASS = new THREE.MeshStandardMaterial({
  name: 'station-hall-inner-glass',
  color: CLEAR,
  roughness: 0.05,
  metalness: 0.1,
  transparent: true,
  opacity: PANE,
  depthWrite: false,
});

const HAND = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.4, 0);
const HAND_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'station-hall-clock-hands',
  color: '#16191a',
  roughness: 0.4,
});
/** Two hands on each dial: both faces of the hanging clock, and the mantel's. */
const HANDS = [
  ...([-1, 1] as const).map((side) => ({ ...HALL_CLOCK, z: HALL_CLOCK.z + side * 0.097, side })),
  { ...MANTEL_CLOCK, z: MANTEL_CLOCK.z + 0.008, side: 1 as const },
].flatMap((dial) => [
  { ...dial, minute: false, length: dial.radius * 0.56, width: dial.radius * 0.075 },
  {
    ...dial,
    z: dial.z + dial.side * 0.004,
    minute: true,
    length: dial.radius * 0.84,
    width: dial.radius * 0.05,
  },
]);
const tint = new THREE.Color();
const matrix = new THREE.Matrix4();
const place = new THREE.Vector3();
const turn = new THREE.Quaternion();
const size = new THREE.Vector3();
const FACING = new THREE.Vector3(0, 0, 1);

const { smoothstep, lerp } = THREE.MathUtils;
/** The pendants by day, and the sky at noon, as shares of the lamps at night. */
const LAMPS_BY_DAY = 0.17;
const SKY_SHARE = 0.45;
/** Lamplit from across the car park. */
const PANE_LIT = 0.6;
/** By day, from outside: a room is dimmer than the street, and the glass shows the sky. */
const PANE_DAY = 0.52;
const SKYLIT = new THREE.Color('#1b2a33');

/**
 * Not `surface="painted"`: that paint is lit by the yard's sun and sky alone,
 * and under this roof it went grey by day and black at night.
 */
const SIGNS = [
  { text: 'TICKETS', at: [146.96, HALL_FLOOR + 2.415, 55.13], yaw: 0, size: 0.25 },
  { text: 'TEAS', at: [144.85, 4.615, 65.915], yaw: Math.PI, size: 0.27 },
  { text: 'WAITING ROOM', at: [143, 4.375, 52.17], yaw: 0, size: 0.215 },
] as const;

export function StationHall({ panes }: { panes: THREE.BufferGeometry }) {
  const [fittings, glass] = useMemo(() => {
    const extra = new RailwayGeometry();
    return [buildHallFittings(extra), extra.finish('station-hall-glass')] as const;
  }, []);
  useEffect(
    () => () => {
      fittings.dispose();
      glass.dispose();
    },
    [fittings, glass]
  );
  const rooms = useRef<THREE.Group>(null);
  const close = useRef<THREE.Group>(null);
  const hands = useRef<THREE.InstancedMesh>(null);
  const shownHour = useRef(NaN);
  useLayoutEffect(() => {
    shownHour.current = NaN;
  }, [fittings]);

  useFrame(({ camera }) => {
    if (!rooms.current || !close.current) return;
    const eye = camera.position;
    const away = Math.hypot(eye.x - MIDDLE.x, eye.y - HALL_FLOOR, eye.z - MIDDLE.z);
    const closing = smoothstep(away, CLOSING, CLOSED);
    const lamps = EXTERIOR_LAMP_LEVEL.value;
    rooms.current.visible = closing < 1;
    close.current.visible = away < NEAR;
    // Glass from here, the old solid pane from far off.
    const out = Math.hypot(
      Math.max(HALL_SHELL.minX - eye.x, 0, eye.x - HALL_SHELL.maxX),
      Math.max(HALL_ROOMS.waiting.minZ - eye.z, 0, eye.z - HALL_SHELL.southZ)
    );
    const outside = smoothstep(out, 0.4, 4);
    const day = outside * (1 - lamps);
    const across = Math.max(0.42 * outside, smoothstep(away, 16, 48));
    const pane = lerp(lerp(PANE, PANE_DAY, day), PANE_LIT, across * lamps);
    PANE_MATERIAL.opacity = lerp(pane, 1, closing);
    if (PANE_SHINE) PANE_SHINE.strength.value = day * WINDOW_SHINE.value;
    PANE_MATERIAL.color
      .copy(DAY)
      .lerp(NIGHT, lamps)
      .lerp(tint.copy(CLEAR).lerp(SKYLIT, day), 1 - closing);
    PANE_MATERIAL.metalness = 0.1 + 0.52 * closing;
    // From the forecourt a lit window has a gold cast; from across the car park
    // it is mostly its own glow.
    PANE_MATERIAL.emissiveIntensity = lamps * lerp(outside * 0.75, 1.25, Math.max(closing, across));
    if (closing >= 1) return;
    const hour = useGameSimulationStore.getState().gameTime;
    const safe = Number.isFinite(hour) ? hour : 12;
    const sky = smoothstep(safe, 5.2, 8) * (1 - smoothstep(safe, 16.6, 19.6));
    // The lamps are lit all day in a deep room, and turned up as the sky goes.
    const lit = LAMPS_BY_DAY + (1 - LAMPS_BY_DAY) * Math.max(lamps, 1 - sky);
    setHallLight(lit, sky * SKY_SHARE);
    setIndoorLight(lit, sky * SKY_SHARE);
    const mesh = hands.current;
    if (!mesh || safe === shownHour.current) return;
    shownHour.current = safe;
    HANDS.forEach((hand, i) => {
      const round = hand.minute ? safe % 1 : (safe % 12) / 12;
      turn.setFromAxisAngle(FACING, -hand.side * round * Math.PI * 2);
      place.set(hand.x, hand.y, hand.z);
      size.set(hand.width, hand.length, 0.003);
      mesh.setMatrixAt(i, matrix.compose(place, turn, size));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="station-hall" userData={{ noStaticBatch: true }}>
      <mesh
        name="railway-station-panes"
        geometry={panes}
        material={PANE_MATERIAL}
        renderOrder={2}
      />
      <group ref={rooms}>
        <mesh
          name="station-hall-fittings"
          geometry={fittings}
          material={HALL_MATERIAL}
          receiveShadow
        />
        <group ref={close}>
          <mesh name="station-hall-glass" geometry={glass} material={INNER_GLASS} renderOrder={1} />
          <instancedMesh
            name="station-hall-clock-hands"
            ref={hands}
            args={[HAND, HAND_MATERIAL, HANDS.length]}
            frustumCulled={false}
          />
          {SIGNS.map(({ text, at, yaw, size: fontSize }) => (
            <SceneText
              key={text}
              name="station-hall-sign"
              position={[...at]}
              rotation={[0, yaw, 0]}
              fontSize={fontSize}
              letterSpacing={0.06}
              color="#dcc78f"
              anchorX="center"
              anchorY="middle"
              font={LETTERING}
            >
              {text}
            </SceneText>
          ))}
          {HALL_POSTERS.map(({ name, at: [x, y, z], yaw, width }, i) => (
            <SceneText
              key={`${name}-${i}`}
              name="station-hall-poster-name"
              position={[
                x + Math.sin(yaw) * 0.032,
                y - width * POSTER_RATIO * POSTER_NAME_DROP,
                z + Math.cos(yaw) * 0.032,
              ]}
              rotation={[0, yaw, 0]}
              fontSize={width * 0.135}
              letterSpacing={0.04}
              color="#1c4630"
              anchorX="center"
              anchorY="middle"
              font={LETTERING}
            >
              {name}
            </SceneText>
          ))}
          {/* Lamplight out over the step and on to the platform. */}
          <group position={[139.75, HALL_FLOOR + 0.022, HALL_DOOR.z]}>
            <ExteriorLampPool radius={1.05} />
          </group>
          <group position={[150.35, HALL_FLOOR + 0.022, HALL_DOOR.z]}>
            <ExteriorLampPool radius={1.35} />
          </group>
          <StationHallPeople />
        </group>
      </group>
    </group>
  );
}
