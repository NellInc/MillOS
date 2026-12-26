/**
 * FOLLOW A LOAF (art entry C13), drawn: the carrier and the sacks, the bakery's
 * other hand, the trays, and four neighbours with a loaf each. Who is where and
 * when is `simulation/loafTrail.ts`; this puts bodies and things there.
 *
 * Nothing is mounted until the bakers' order has shipped. The people go again
 * when the last loaf is home; the trays and the bread on the tables stay out for
 * the day. Mounted inside `CommunityLife`, whose frame has already set the second.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  BREAD_COUNTER,
  PUB_TABLE,
  SACK_PILE,
  TEA_TABLE,
  TRAYS,
  BAKER_STAND,
} from '../../constants/loafPlaces';
import { COMMUNITY_OPENING_HOURS } from '../../constants/communityLayout';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  createLoafPose,
  firstTrayZ,
  isServed,
  LAY,
  LOAF_NOW,
  loafDoor,
  loafStory,
  openTheBakery,
  PILE,
  SALE,
  sampleLoafPerson,
  SET_DOWN,
  SET_OUT,
  TRUCK_LOAD,
  type LoafPerson,
  type LoafPose,
} from '../../simulation/loafTrail';
import { STANDARD_HOURS_PER_REAL_SECOND } from '../../simulation/communityLife';
import { atDoorway, DOORS_OPEN, DOORWAYS } from '../../simulation/doorways';
import { STANDARD_GAME_SPEED } from '../../simulation/pace';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { getMillSackGeometry, getMillSackMaterial, MILL_SACK } from '../../utils/millSack';
import { sagging } from './saggingSack';
import { MARKET_MATERIAL } from '../market/marketThings';
import { WorkerModel } from '../models/WorkerModel';
import { squareDoorHinge } from '../village/square/SquareFronts';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import { carrySteps } from '../workers/workerFootwork';
import type { WorkerAppearance, WorkerMotionState } from '../workers/workerTypes';
import { createMotion } from '../yardLife/peopleOnFoot';
import { loafAppearance } from './loafCast';
import { PUB_BREAD, PUB_SPOT } from './loafEater';
import {
  crouch,
  lifted,
  LOAF_HELD,
  noteAt,
  putBy,
  SACK_HELD,
  trailHands,
  TRAY_HELD,
  TRUCK,
  type TruckNow,
} from './loafHands';
import {
  breadTray,
  LOAF,
  loafPaper,
  loafSlot,
  LOAVES,
  longLoaf,
  roundLoaves,
  sackTruck,
  tornLoaf,
  tornPiece,
} from './loafThings';

/** Metres past which nobody is drawn, nor what they carry, nor bread. */
const SEEN = 90;
const BREAD_SEEN = 48;
/** ...and the loaf that is being eaten. */
const CRUMBS_SEEN = 24;
/** The people are made ready this long before the flour comes, s. */
const AHEAD = 25;

/** A sack small enough for one pair of arms: 25 kg, the big one's print and shape. */
const SACK = 0.72;
const SACK_HIGH = MILL_SACK.height * SACK;

interface Body {
  readonly who: LoafPerson;
  readonly appearance: WorkerAppearance;
  readonly motion: WorkerMotionState;
  readonly pose: LoafPose;
  readonly cue: FlourTestCue;
  readonly position: [number, number, number];
  readonly truck: TruckNow;
}

const { clamp } = THREE.MathUtils;
const smooth = (t: number, from: number, to: number) => {
  const s = clamp((t - from) / (to - from), 0, 1);
  return s * s * (3 - 2 * s);
};
const UP = new THREE.Vector3(0, 1, 0);
const eye = new THREE.Vector3();
const place = new THREE.Vector3();
const next = new THREE.Vector3();
const size = new THREE.Vector3();
const turn = new THREE.Quaternion();
const turnTo = new THREE.Quaternion();
const lean = new THREE.Euler();
const matrix = new THREE.Matrix4();
const other = new THREE.Matrix4();
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

/** The pile by the door: which way the sacks lie, and how each one slipped. */
const door = DOORWAYS.baker;
const WALL = door.yaw + Math.PI;
const slip = (i: number, salt: number) => Math.sin(i * 12.9 + salt * 4.1) * 0.5;
const spots = (at: (i: number) => [u: number, y: number, w: number]) =>
  Array.from(
    { length: SACK_PILE.count },
    (_, i) => new THREE.Vector3(...atDoorway(door, ...at(i)))
  );
const PILED = spots((i) => [
  PILE[0] + slip(i, 1) * 0.05,
  0.02 + SACK_HIGH * (i + 0.5),
  PILE[1] + slip(i, 2) * 0.035,
]);
/** ...and in the shop, for a door that has no passage behind it. */
const PUT_IN = spots((i) => [0.72, 0.01 + SACK_HIGH * (SACK_PILE.count - i - 0.5), -2.1]);

/** A point of somebody's own frame, in the world. */
function from({ steps }: LoafPose, x: number, y: number, z: number, out: THREE.Vector3) {
  const [s, c] = [Math.sin(steps.yaw), Math.cos(steps.yaw)];
  return out.set(steps.x + x * c + z * s, steps.y + y, steps.z - x * s + z * c);
}
const BAKER_POSE = createLoafPose();
[BAKER_POSE.steps.x, , BAKER_POSE.steps.z] = BAKER_STAND.stand;
BAKER_POSE.steps.yaw = BAKER_STAND.facing;

/** A board's top over the table it lies on. */
const BOARD = 0.008;
const eatenNear = () => eye.distanceTo(next.copy(PUB_SPOT)) < CRUMBS_SEEN;

/** Turned about y by `yaw`, then leant about its own x or z. */
const turned = (out: THREE.Quaternion, yaw: number, x = 0, z = 0) =>
  out.setFromEuler(lean.set(x, yaw, z, 'YXZ'));

export function LoafTrail() {
  const [showing, setShowing] = useState<'nothing' | 'bread' | 'all'>('nothing');
  const shown = useRef(showing);
  useFrame(() => {
    const { order, second, arrival } = LOAF_NOW;
    let now: typeof showing = 'nothing';
    if (order !== null) {
      if (second >= 0) now = second < loafStory().until ? 'all' : 'bread';
      else {
        const { gameDay, gameTime } = useGameSimulationStore.getState();
        if ((arrival - gameDay * 24 - gameTime) * (3600 / STANDARD_GAME_SPEED) < AHEAD) now = 'all';
      }
    }
    if (now !== shown.current) setShowing((shown.current = now));
  });
  return showing === 'nothing' ? null : <Told people={showing === 'all'} />;
}

function Told({ people }: { people: boolean }) {
  const reduced = useReducedMotion();
  const enabled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const group = useRef<THREE.Group>(null);
  const roots = useRef<(THREE.Group | null)[]>([]);
  const things = useMemo(() => {
    const make = (
      geometry: THREE.BufferGeometry,
      count: number,
      material: THREE.Material = MARKET_MATERIAL
    ) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.name = geometry.name;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      for (let i = 0; i < count; i++) mesh.setMatrixAt(i, GONE);
      return mesh;
    };
    const sacks = make(
      getMillSackGeometry('strong', false, true),
      SACK_PILE.count,
      getMillSackMaterial()
    );
    sacks.name = 'loaf-sacks';
    sacks.castShadow = true;
    // The one that is in somebody's arms hangs over them.
    const held = make(sagging.geometry, 1, getMillSackMaterial());
    held.name = 'loaf-sack-held';
    held.castShadow = true;
    const truck = new THREE.Mesh(sackTruck(), MARKET_MATERIAL);
    truck.name = 'loaf-truck';
    truck.castShadow = truck.receiveShadow = true;
    truck.matrixAutoUpdate = false;
    const rounds = new THREE.Mesh(roundLoaves(), MARKET_MATERIAL);
    rounds.name = 'loaf-rounds';
    rounds.receiveShadow = true;
    rounds.matrixAutoUpdate = false;
    const torn = new THREE.Mesh(tornLoaf(0), MARKET_MATERIAL);
    torn.name = 'loaf-pub-torn';
    torn.receiveShadow = true;
    torn.matrixAutoUpdate = false;
    torn.matrix.compose(
      place.set(PUB_SPOT.x, PUB_SPOT.y + BOARD + LOAF.high, PUB_SPOT.z),
      turned(turn, PUB_SPOT.yaw),
      size.setScalar(1)
    );
    const piece = new THREE.Mesh(tornPiece(), MARKET_MATERIAL);
    piece.name = 'loaf-piece';
    piece.receiveShadow = true;
    return {
      torn,
      piece,
      sacks,
      held,
      truck,
      rounds,
      loaves: make(longLoaf(), LOAVES),
      papers: make(loafPaper(), LOAVES),
      // Two trays, and the same boards smaller under the bread on two tables.
      trays: make(breadTray(), 4),
    };
  }, []);
  useEffect(
    () => () => {
      for (const mesh of [things.loaves, things.papers, things.trays]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      things.sacks.dispose();
      things.held.dispose();
      things.truck.geometry.dispose();
      things.torn.geometry.dispose();
      things.piece.geometry.dispose();
      things.rounds.geometry.dispose();
    },
    [things]
  );
  const bodies = useMemo<Body[]>(
    () =>
      loafStory().people.map((who, i) => {
        const cue: FlourTestCue = {
          state: createFlourTestState(),
          seconds: 0,
          weight: 1,
          carries: true,
          fromBody: true,
          bare: true,
        };
        return {
          who,
          appearance: loafAppearance(who.id),
          motion: { ...createMotion(1.1 + i * 2.3), labTest: cue },
          pose: createLoafPose(),
          cue,
          position: [0, 0, 0],
          truck: { reach: 1, tilt: 0 },
        };
      }),
    []
  );
  useEffect(() => openTheBakery(), []);

  // The baker's own leaf, where C15 has not hung them all. ART C15: goes when C15 is on for good.
  const leaf = useRef<THREE.Object3D | null>(null);
  const hinge = useMemo(() => (DOORS_OPEN ? null : squareDoorHinge('baker')), []);
  useEffect(
    () => () => {
      if (leaf.current && hinge) leaf.current.matrix.copy(hinge);
    },
    [hinge]
  );
  const looked = useRef(0);
  const torn = useRef(0);

  useFrame(({ camera, scene }, delta) => {
    if (!group.current) return;
    const { second, arrival } = LOAF_NOW;
    const story = loafStory();
    const game = useGameSimulationStore.getState();
    const moving =
      game.gameSpeed > 0 && game.isTabVisible && !game.emergencyActive && !game.emergencyDrillMode;
    camera.getWorldPosition(eye);
    group.current.visible = enabled && second >= 0;

    if (hinge) {
      if (!leaf.current?.parent && (looked.current -= delta) <= 0) {
        looked.current = 0.7;
        leaf.current = scene.getObjectByName('square-door-baker') ?? null;
      }
      if (leaf.current) {
        leaf.current.matrix.copy(hinge).multiply(other.makeRotationY(1.62 * loafDoor(second)));
        leaf.current.matrixWorldNeedsUpdate = true;
      }
    }

    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      const { who, pose, motion, cue, position } = body;
      sampleLoafPerson(who, second, pose);
      if (pose.present && who.loaf >= 0) pose.present = isServed(who.sale, arrival);
      const root = roots.current[i];
      if (!root) continue;
      const { steps } = pose;
      root.position.set(steps.x, steps.y, steps.z);
      const away = eye.distanceTo(root.position);
      root.visible = pose.present && away < SEEN;
      motion.enabled = root.visible && moving && !reduced;
      if (!root.visible) continue;
      const height = heightOf(pose, who);
      if (pose.does === 'lift') root.position.y -= crouch(pose.second, height);
      root.rotation.y = steps.yaw;
      motion.animationInterval = away < 18 ? 1 / 60 : away < 45 ? 1 / 30 : 1 / 15;
      const walks = pose.walking && steps.walk > 0.02;
      motion.activity = walks ? 'walking' : 'idle';
      motion.gaitScale = moving ? game.gameSpeed / STANDARD_GAME_SPEED : 1;
      motion.groundSpeed = walks && motion.enabled ? steps.speed * motion.gaitScale : 0;
      motion.forwardTransfer = walks ? 1 : 0;
      motion.attentionYaw = walks ? clamp(steps.look, -0.6, 0.6) : 0;
      position[0] = root.position.x;
      position[1] = root.position.y;
      position[2] = root.position.z;
      carrySteps(motion, { position, steps }, steps.yaw, 0);
      const reach = who.id === 'loaf-pub' ? 0.76 : 0.44;
      trailHands(cue.state, pose, body.truck, height, second >= who.sale + SALE.given, reach);
      cue.seconds = cue.posed = second;
    }

    const [carrier, hand] = bodies;
    drawTruck(things.truck, carrier);
    drawSacks(things, second, carrier, hand.pose);
    const near = Math.min(
      eye.distanceTo(place.set(BREAD_COUNTER.x, 1, BREAD_COUNTER.z)),
      eye.distanceTo(place.set(PUB_TABLE.x, 1, -6))
    );
    const bread = second >= story.trays[0] - 12 && near < BREAD_SEEN;
    things.trays.visible = things.rounds.visible = things.loaves.visible = bread;
    things.papers.visible = bread && second < story.until;
    things.torn.visible = things.piece.visible = false;
    if (!bread) return;
    // The counter is cleared when the shop shuts; the bread on the tables goes with the day.
    const hour = arrival + second * STANDARD_HOURS_PER_REAL_SECOND;
    const day = Math.floor(arrival / 24);
    const { open, close } = COMMUNITY_OPENING_HOURS.shops;
    const today = hour < (day + 1) * 24;
    const trade = hour % 24 >= open && hour % 24 < close;
    things.rounds.visible = trade;
    drawBread(things, second, arrival, bodies, trade, today);
    drawEaten(things, today && isServed(bodies[4].who.sale, arrival), torn);
  });

  return (
    <group
      name="loaf-trail"
      ref={group}
      visible={false}
      userData={{ noStaticBatch: true, dynamic: true }}
    >
      {people &&
        bodies.map(({ who, appearance, motion }, i) => (
          <group
            key={who.id}
            name={who.id}
            ref={(root) => {
              roots.current[i] = root;
            }}
            visible={false}
          >
            <WorkerModel appearance={appearance} motion={motion} />
          </group>
        ))}
      {Object.values(things).map((thing) => (
        <primitive key={thing.name} object={thing} />
      ))}
    </group>
  );
}

/** What they reach for: a sack where it lies, or a table's top. */
function heightOf({ does, item }: LoafPose, { id }: LoafPerson) {
  if (does === 'lift') return 0.02 + SACK_HIGH * (item + 0.5);
  if (does === 'lay') return id === 'loaf-pub' ? PUB_TABLE.top : TEA_TABLE.top;
  return 0;
}

/** The truck where the carrier's hands have it; `at` is how it leans, with its load. */
function truckFrame({ pose, truck }: Body, out: THREE.Matrix4) {
  from(pose, 0, TRUCK.axle, truck.reach, place);
  // Leant back about its axle, toward whoever has the handles.
  out.compose(place, turned(turn, pose.steps.yaw, -truck.tilt), size.setScalar(1));
  return out.multiply(other.makeTranslation(0, -TRUCK.axle, 0));
}
function drawTruck(mesh: THREE.Mesh, carrier: Body) {
  mesh.visible = carrier.pose.present;
  if (!mesh.visible) return;
  truckFrame(carrier, mesh.matrix);
  mesh.matrixWorldNeedsUpdate = true;
}

function drawSacks(
  { sacks: mesh, held }: { sacks: THREE.InstancedMesh; held: THREE.InstancedMesh },
  second: number,
  carrier: Body,
  hand: LoafPose
) {
  held.visible = false;
  const { lifts, putBys, setDown, sacksIn } = loafStory();
  // In the back passage they are out of sight; in the shop itself they stay.
  mesh.visible =
    second >= 0 &&
    (!DOORS_OPEN || second < sacksIn + 1) &&
    eye.distanceTo(PILED[0]) < (DOORS_OPEN || second < sacksIn ? SEEN : BREAD_SEEN);
  if (!mesh.visible) return;
  size.set(SACK, SACK, SACK);
  const rides = second < setDown + SET_DOWN.stood + 0.3;
  for (let i = 0; i < SACK_PILE.count; i++) {
    // The big sack lies along its own z; across the truck and the arms that is x.
    if (rides) {
      truckFrame(carrier, matrix);
      place
        .set(slip(i, 1) * 0.05, 0.02 + SACK_HIGH * (i + 0.5), TRUCK_LOAD + slip(i, 2) * 0.035)
        .applyMatrix4(matrix);
      turned(turn, carrier.pose.steps.yaw, -carrier.truck.tilt);
    } else {
      place.copy(PILED[i]);
      turned(turn, WALL);
    }
    turn.multiply(turnTo.setFromAxisAngle(UP, Math.PI / 2 + slip(i, 3) * 0.16));
    if (second >= lifts[i]) {
      const since = second - lifts[i];
      const up = lifted(since);
      from(
        hand,
        0,
        SACK_HELD.y + 0.02 * Math.sin(hand.steps.stride * Math.PI) * hand.steps.walk,
        SACK_HELD.z,
        next
      );
      turned(turnTo, hand.steps.yaw).multiply(tilted);
      if (up < 1) {
        place.lerp(next, up);
        // Clear of the edge of the one below before it comes across.
        place.y += 0.06 * Math.sin(Math.PI * up);
        turn.slerp(turnTo, up);
      } else {
        place.copy(next);
        turn.copy(turnTo);
      }
    }
    let gone = false;
    if (second >= putBys[i]) {
      const down = putBy(second - putBys[i]);
      place.lerp(PUT_IN[i], down);
      turn.slerp(turned(turnTo, door.yaw), down);
      gone = DOORS_OPEN && down >= 1;
    }
    matrix.compose(place, turn, size);
    const hangs = second < lifts[i] ? 0 : sags(second - lifts[i], second - putBys[i]);
    if (hangs > 0 && !gone) {
      held.visible = true;
      sagging.by(hangs);
      held.setMatrixAt(0, matrix);
      held.instanceMatrix.needsUpdate = true;
      gone = true;
    }
    mesh.setMatrixAt(i, gone ? GONE : matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}
/** How far it hangs over the arms, from the lift until it is put by. */
const sags = (lift: number, by: number) => lifted(lift) * (by < 0 ? 1 : 1 - putBy(by));
/** Stood up on its long edge against the chest, the printed face outward. */
const tilted = new THREE.Quaternion()
  .setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.3)
  .multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2));

/** The loaf the sitter outside the pub tears from, and the piece in the hand. */
function drawEaten(
  { torn, piece }: { torn: THREE.Mesh; piece: THREE.Mesh },
  today: boolean,
  shown: { current: number }
) {
  const now = PUB_BREAD;
  torn.visible = today && now.torn > 0 && eatenNear();
  piece.visible = torn.visible && now.piece > 0;
  if (!torn.visible) return;
  if (shown.current !== now.torn) {
    shown.current = now.torn;
    torn.geometry.dispose();
    torn.geometry = tornLoaf(now.torn);
  }
  if (!piece.visible) return;
  piece.position.set(now.x, now.y, now.z);
  // The crust lies in the palm, and the crumb looks out of it.
  place.copy(now.tornSide).normalize();
  next.copy(now.crown).addScaledVector(place, -now.crown.dot(place)).normalize();
  piece.quaternion.setFromRotationMatrix(
    matrix.makeBasis(place, next, size.crossVectors(place, next))
  );
  piece.scale.set(0.9 * now.piece, 0.62 + 0.26 * now.piece, 0.62 + 0.26 * now.piece);
}

type Things = {
  trays: THREE.InstancedMesh;
  rounds: THREE.Mesh;
  loaves: THREE.InstancedMesh;
  papers: THREE.InstancedMesh;
};
function drawBread(
  { trays, rounds, loaves, papers }: Things,
  second: number,
  arrival: number,
  bodies: readonly Body[],
  trade: boolean,
  today: boolean
) {
  const story = loafStory();
  const hand = bodies[1].pose;
  const counter = BREAD_COUNTER.top;
  // --- The two trays: in the bakery hand's arms, then on the counter. ---
  for (let i = 0; i < 2; i++) {
    const out = trade && second >= story.trays[i];
    const carried =
      !out && hand.present && hand.item === i && (hand.does === 'tray' || hand.does === 'set-out');
    if (!out && !carried) {
      trays.setMatrixAt(i, GONE);
      if (i === 1) rounds.visible = false;
      else first.copy(GONE);
      continue;
    }
    place.set(TRAYS[1].x, counter, i === 0 ? firstTrayZ(second) : TRAYS[1].z);
    turned(turn, 0);
    if (carried) {
      const down = hand.does === 'set-out' ? smooth(hand.second, 0.2, SET_OUT.down) : 0;
      from(hand, 0, TRAY_HELD.y - 0.02, TRAY_HELD.z, next);
      place.lerp(next, 1 - down);
      place.y += 0.12 * Math.sin(Math.PI * down);
      turned(turnTo, hand.steps.yaw);
      turn.slerp(turnTo, 1 - down);
    }
    matrix.compose(place, turn, size.setScalar(1));
    trays.setMatrixAt(i, matrix);
    if (i === 0) first.copy(matrix);
    else {
      rounds.matrix.copy(matrix);
      rounds.matrixWorldNeedsUpdate = true;
    }
  }
  // --- The boards on the two tables, set there with their loaf. ---
  for (let i = 0; i < 2; i++) {
    const who = bodies[4 + i].who;
    const laid = today && second >= who.sale + SALE.seconds && isServed(who.sale, arrival);
    const at = tableSpot(i);
    trays.setMatrixAt(
      2 + i,
      laid && second >= story.laid[2 + i] - LAY.down
        ? matrix.compose(
            place.set(at.x, at.y, at.z),
            turned(turn, at.yaw),
            size.set(0.84, 0.5, 0.3)
          )
        : GONE
    );
  }
  trays.instanceMatrix.needsUpdate = true;

  // --- The long loaves, one to a customer. ---
  for (let i = 0; i < LOAVES; i++) {
    const body = bodies[2 + i] as Body | undefined;
    // In the tray.
    place.set(0, 0.014 + LOAF.high, loafSlot(i)).applyMatrix4(first);
    turn.setFromRotationMatrix(first);
    turn.multiply(turnTo.setFromAxisAngle(UP, slip(i, 5) * 0.09));
    let paper = 0;
    let there = first.elements[15] === 1 && first.elements[0] !== 0;
    const into = body && isServed(body.who.sale, arrival) ? second - body.who.sale : -1;
    if (body && into >= 3.4) {
      const { pose, who } = body;
      const taken = smooth(into, 3.4, 4.5);
      const out = smooth(into, SALE.wrapped + 0.8, 10.4);
      from(BAKER_POSE, 0, 1.03 + 0.17 * out, 0.47 + 0.37 * out, next);
      place.lerp(next, taken);
      place.y += 0.1 * Math.sin(Math.PI * taken);
      turn.slerp(turned(turnTo, BAKER_STAND.facing), taken);
      paper = smooth(into, SALE.wraps + 0.7, SALE.wrapped);
      // From two hands into two hands, then up against the shoulder.
      const given = smooth(into, SALE.given - 0.25, SALE.given + 0.25);
      if (given > 0) {
        const hugged = smooth(into, SALE.given + 0.35, 13);
        from(pose, 0, 1.19, 0.7, next);
        place.lerp(next, given);
        from(pose, LOAF_HELD.x, LOAF_HELD.y, LOAF_HELD.z, next);
        place.lerp(next, hugged);
        turned(turnTo, pose.steps.yaw + Math.PI * (1 - hugged)).multiply(upright(hugged));
        turn.slerp(turnTo, given);
      }
      const laid = story.laid[i];
      if (second >= laid - LAY.down) {
        const down = smooth(second, laid - LAY.down + 0.2, laid);
        const at = tableSpot(i - 2);
        place.lerp(next.set(at.x, at.y + BOARD + LOAF.high, at.z), down);
        turn.slerp(turned(turnTo, at.yaw), down);
        paper *= 1 - smooth(second, laid - 0.3, laid);
        there = today;
      } else there = second < who.until;
    }
    // Once it has been torn it is drawn by itself (`drawEaten`).
    if (i === 2 && PUB_BREAD.torn > 0 && second >= story.laid[i]) there &&= !eatenNear();
    loaves.setMatrixAt(i, there ? matrix.compose(place, turn, size.setScalar(1)) : GONE);
    papers.setMatrixAt(
      i,
      there && paper > 0.02 ? matrix.compose(place, turn, size.set(paper, 1, 1)) : GONE
    );
  }
  // --- What is paid with: a note, from the buyer's fingers to the baker's palm and away. ---
  papers.setMatrixAt(LOAVES - 1, GONE);
  for (let i = 0; i < LOAVES - 1; i++) {
    const { pose, who } = bodies[2 + i];
    if (!isServed(who.sale, arrival) || !noteAt(second - who.sale, note)) continue;
    from(pose, note.x, note.y, note.z, place);
    from(BAKER_POSE, note.bx, note.by, note.bz, next);
    place.lerp(next, note.given);
    // The wrapping paper's own shape, pressed flat and folded small.
    papers.setMatrixAt(
      LOAVES - 1,
      matrix.compose(
        place,
        turned(turn, pose.steps.yaw + Math.PI / 2, 1.0 * (1 - note.given), 0.1),
        size.set(0.5, 0.05, 0.72)
      )
    );
  }
  loaves.instanceMatrix.needsUpdate = true;
  papers.instanceMatrix.needsUpdate = true;
}
const note = { x: 0, y: 0, z: 0, bx: 0, by: 0, bz: 0, given: 0 };
/** The first tray, where it is now. */
const first = new THREE.Matrix4();
/** From lying across the hands to standing against the left shoulder. */
const upright = (share: number) =>
  hug.setFromEuler(lean.set(LOAF_HELD.lean * share, 0, share * (Math.PI / 2 - 0.14), 'YXZ'));
const hug = new THREE.Quaternion();
/** On the sitter's side of the lantern (`PUB_SPOT`); and in front of the teapot and its cups. */
const TEA_SPOT = { x: TEA_TABLE.x + 0.23, y: TEA_TABLE.top, z: TEA_TABLE.z, yaw: Math.PI / 2 };
const tableSpot = (i: number) => (i === 0 ? PUB_SPOT : TEA_SPOT);
