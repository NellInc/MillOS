import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { firstPersonPose } from '../../utils/firstPersonPose';
import { passByHidden } from '../../utils/passByHidden';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { WorkerModel } from '../models/WorkerModel';
import { bringIndoors, setIndoorLight } from '../scenery/stationHallCompany';
import { createFlourTestState, type FlourTestCue } from '../workers/flourTest';
import type { WorkerAppearance, WorkerMotionState } from '../workers/workerTypes';
import { GOOD_SHIFT_ON } from '../../simulation/goodShift/dockThanks';
import { thumbUp } from '../goodShift/thumbUp';
import { createBearing } from '../workers/bearing';
import { dressKey, useWinterDress, winterDress } from '../workers/winterDress';
import { createMotion } from '../yardLife/peopleOnFoot';
import { findHand, hollow, type Hand } from './holds';
import { CUP_ROUND, TACO } from './keeperHands';
import { keeperThing } from './keeperThings';
import { KEEPERS, isThere, type Keeper, type KeeperThing } from './keepers';
import { marketAppearance } from './marketCast';
import { MARKET_MATERIAL } from './marketThings';

/** Metres: past the first nobody is drawn, past the second nothing in a hand. */
const SEEN = 44;
const HELD_SEEN = 22;
/** Seconds between looks for a model that has loaded since. */
const LOOK = 0.7;
/** Standard seconds in an hour of the plant's day. */
const SECONDS = 120;
/** Lit by the lamp over it, or by its own heat: the colour is the light. */
const LAMPLIT = new THREE.MeshBasicMaterial({ name: 'keeper-things-lamplit', vertexColors: true });
const UNLIT: ReadonlySet<KeeperThing> = new Set(['taco', 'cup', 'cloth', 'heat']);

interface Placed {
  readonly who: Keeper;
  readonly appearance: WorkerAppearance;
  readonly motion: WorkerMotionState;
  readonly cue: FlourTestCue;
  /** Unknown until the first look at the clock. */
  present?: boolean;
  left?: Hand;
  right?: Hand;
}

/** Where a taco is put down: the inside of the truck's shelf. */
const SHELF = new THREE.Vector3(136.05, 1.365, 24.46);
const eye = new THREE.Vector3();
const place = new THREE.Vector3();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const basis = new THREE.Matrix4();
const { clamp, smoothstep } = THREE.MathUtils;

/** Turns a thing to the grip of the hand that has it: +z along the thumb. */
function toGrip(thing: THREE.Object3D, cue: FlourTestCue, side: 1 | -1) {
  const { fx, fy, fz, px, py, pz } = side > 0 ? cue.state.left : cue.state.right;
  Y.set(-fx, -fy, -fz).normalize();
  X.set(px, py, pz)
    .multiplyScalar(-side)
    .addScaledVector(Y, side * (px * Y.x + py * Y.y + pz * Y.z))
    .normalize();
  thing.quaternion.setFromRotationMatrix(basis.makeBasis(X, Y, Z.crossVectors(X, Y)));
}

export function AtTheirWork() {
  const reduced = useReducedMotion();
  const enabled = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const roots = useRef<(THREE.Group | null)[]>([]);
  const things = useRef(new Map<KeeperThing, THREE.Mesh>());
  const looked = useRef(0);
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const shapes = useMemo(
    () =>
      new Map(
        KEEPERS.flatMap(({ things: held }) => held ?? []).map((kind) => [kind, keeperThing(kind)])
      ),
    []
  );
  useEffect(() => () => shapes.forEach((shape) => shape.dispose()), [shapes]);
  const people = useMemo<Placed[]>(
    () =>
      KEEPERS.map((who, i) => {
        const cue: FlourTestCue = {
          state: createFlourTestState(),
          seconds: 0,
          weight: 1,
          carries: true,
        };
        // ART C14: he sees a lorry off, over his stocktaking; the papers stay in his left hand.
        const seesOff = GOOD_SHIFT_ON && who.id === 'dock-hand';
        if (seesOff)
          Object.assign(cue, { carries: false, fromBody: true, left: 0, right: 0, eyes: 0 });
        const appearance = marketAppearance(who.role, who.id);
        return {
          who,
          appearance: who.hands
            ? appearance
            : {
                ...appearance,
                hasHearingProtection: false,
                hasGloves: false,
                tool: 'clipboard',
                workAction: 'stocktake',
              },
          cue,
          motion: {
            ...createMotion(0.9 + i * 2.93),
            activity: who.hands ? 'idle' : 'working',
            ...((who.hands || seesOff) && { labTest: cue }),
            ...(seesOff && { bearing: createBearing() }),
          },
        };
      }),
    []
  );

  /** E17: coats and hats in winter, on another body with other hands. */
  const cold = useWinterDress();
  useEffect(() => {
    for (const body of people) body.left = body.right = undefined;
  }, [people, cold]);

  useFrame(({ camera, scene }, delta) => {
    const game = useGameSimulationStore.getState();
    stepPresentedClock(clock, game, delta);
    const hour = ((clock.hour % 24) + 24) % 24;
    const seconds = clock.hour * SECONDS;
    camera.getWorldPosition(eye);
    const look = (looked.current -= delta) <= 0;
    if (look) looked.current = LOOK;
    const visitor = firstPersonPose;
    for (const thing of things.current.values()) thing.visible = false;
    const guest = people.find(({ who }) => who.id === 'taco-guest');
    const buys = guest && roots.current[people.indexOf(guest)];
    if (guest && buys) guest.right ??= findHand(buys, 'R');
    for (let i = 0; i < people.length; i++) {
      const root = roots.current[i];
      if (!root) continue;
      const body = people[i];
      const { who, motion, cue, appearance } = body;
      const away = eye.distanceTo(root.position);
      // They come and go while nobody is looking.
      if (body.present === undefined || clock.cut || away > SEEN) body.present = isThere(who, hour);
      root.visible = enabled && !!body.present && away < SEEN;
      motion.enabled = root.visible && clock.moving && !reduced;
      motion.gaitScale = clock.pace;
      motion.animationInterval = away < 16 ? 1 / 60 : away < 28 ? 1 / 30 : 1 / 15;
      if (!root.visible) continue;
      if (who.indoors) {
        // Before they are first drawn, so their paint is only made ready once.
        if (look) bringIndoors(root, scene);
        const lamps = EXTERIOR_LAMP_LEVEL.value;
        const sky = smoothstep(hour, 5.2, 8) * (1 - smoothstep(hour, 16.6, 19.6));
        // A little under the station's rooms (`StationHall.tsx`), which only set it close by.
        setIndoorLight(0.15 + 0.55 * Math.max(lamps, 1 - sky), sky * 0.4);
      }
      who.hands?.(cue.state, reduced ? 0 : seconds, hour);
      // ART C14
      if (GOOD_SHIFT_ON && who.id === 'dock-hand') thumbUp(cue, who, appearance.heightScale);
      if (motion.bearing) motion.bearing.smile = cue.eyes ?? 0;
      if (who.notices) {
        const dx = visitor.x - who.at[0];
        const dz = visitor.z - who.at[2];
        const distance = Math.hypot(dx, dz);
        const bearing = Math.atan2(dx, dz) - who.yaw;
        const turn = Math.atan2(Math.sin(bearing), Math.cos(bearing));
        const near = visitor.active && distance < who.notices && Math.abs(turn) < 1.3;
        motion.encounterId = near ? `${who.id}-visitor` : null;
        motion.attentionYaw = near ? clamp(turn, -0.88, 0.88) : 0;
        const tall = who.at[1] + appearance.heightScale * 1.59;
        motion.encounterPitch = near
          ? clamp(Math.atan2(tall - eye.y, Math.max(0.6, distance)), -0.44, 0.44)
          : 0;
        if (near && who.hands) {
          // The work goes on; the eyes come up to whoever is there.
          cue.state.lookYaw = motion.attentionYaw;
          cue.state.lookPitch = motion.encounterPitch;
        }
      }
      if (away > HELD_SEEN || !who.things) continue;
      body.left ??= findHand(root, 'L');
      body.right ??= findHand(root, 'R');
      if (!body.left || !body.right) continue;
      for (const kind of who.things) {
        const thing = things.current.get(kind);
        if (thing) hold(thing, kind, body, root, seconds, kind === 'taco' ? guest : undefined);
      }
    }
  });

  return (
    <group
      name="market-keepers"
      ref={passByHidden}
      userData={{ noStaticBatch: true, dynamic: true }}
    >
      {people.map(({ who, appearance, motion }, i) => {
        const worn = cold && !who.indoors ? winterDress(who.id, appearance) : appearance;
        return (
          <group
            key={who.id}
            name={who.id}
            ref={(root) => {
              roots.current[i] = root;
            }}
            position={[...who.at]}
            rotation-y={who.yaw}
            visible={false}
          >
            <WorkerModel key={dressKey(worn)} appearance={worn} motion={motion} />
            {who.things?.map((kind) => (
              <mesh
                key={kind}
                ref={(mesh) => {
                  if (mesh) things.current.set(kind, mesh);
                  else things.current.delete(kind);
                }}
                name={`keeper-${kind}`}
                geometry={shapes.get(kind)}
                material={UNLIT.has(kind) ? LAMPLIT : MARKET_MATERIAL}
                castShadow={!UNLIT.has(kind)}
                receiveShadow={!UNLIT.has(kind)}
                visible={false}
                dispose={null}
              />
            ))}
          </group>
        );
      })}
    </group>
  );
}

/** Puts a thing where the hands have just gone, in its holder's own frame. */
function hold(
  thing: THREE.Object3D,
  kind: KeeperThing,
  { left, right, cue }: Placed,
  root: THREE.Object3D,
  seconds: number,
  guest?: Placed
) {
  thing.visible = true;
  if (kind === 'case' || !left || !right) return;
  const from = ['cup', 'books', 'tongs', 'heat', 'keys'].includes(kind);
  root.worldToLocal(hollow(from ? left : right, place));
  if (kind === 'taco') {
    const t = seconds % TACO.seconds;
    // On the board between two hands, then in one of them, then passed over.
    root.worldToLocal(hollow(left, Z));
    thing.position.copy(place).lerp(Z, 0.5);
    thing.position.y = Math.min(thing.position.y, 0.76);
    const lifted = smoothstep(t, TACO.lifted - 0.4, TACO.lifted + 0.2);
    place.y += 0.03;
    thing.position.lerp(place, lifted);
    thing.rotation.set(0, 0.35 * lifted, 0);
    thing.visible = t > 0.6 && t < TACO.eaten && !!guest?.present;
    let much = 1;
    if (t > TACO.down - 0.45) {
      // Set down on the shelf between them.
      root.worldToLocal(Z.copy(SHELF));
      thing.position.lerp(Z, smoothstep(t, TACO.down - 0.45, TACO.down));
    }
    if (t > TACO.given - 0.1 && guest?.right) {
      root.worldToLocal(hollow(guest.right, Z));
      thing.position.lerp(Z, smoothstep(t, TACO.given - 0.1, TACO.given + 0.15));
      thing.position.y += 0.03;
      thing.rotation.y += Math.PI / 2;
      // Three bites and it is gone.
      much = 1 - 0.3 * TACO.bites.filter((bite) => t > bite + 0.9).length;
    }
    thing.scale.setScalar(much);
    if (much < 0.2) thing.visible = false;
    return;
  }
  thing.position.copy(place);
  if (kind === 'hammer') toGrip(thing, cue, -1);
  else if (kind === 'tongs' || kind === 'heat') toGrip(thing, cue, 1);
  else if (kind === 'keys') {
    // They hang, and swing a little when the other hand turns one over.
    thing.rotation.set(0.1 * Math.sin(seconds * 2.3), 0.3, 0.12 * Math.sin(seconds * 3.7));
  } else if (kind === 'cup') {
    const t = seconds % CUP_ROUND;
    // Set down and left standing until it is taken up again.
    if (t > 10.7) thing.position.set(0.2, 1.06, 0.56);
    thing.rotation.set(t < 9.4 ? 0.5 : 0, 0, t < 9.4 ? -0.3 : 0);
  }
}
