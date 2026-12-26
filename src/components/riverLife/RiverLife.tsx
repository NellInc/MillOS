/**
 * Life by the water (art entry G6): the heron, the kingfisher and the otter that the
 * river's sign promises, frogs in both ponds and fish that rise. The animals' day is one
 * pure function of the hour on the clock, so a pause holds them and a picture repeats.
 * The frogs answer to whoever walks up. Nothing is drawn beyond where it can be seen.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { playCritterSound } from '../../utils/critterAudio';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { HeartParticle } from '../effects/HeartParticle';
import { smooth } from './dayPlan';
import { RISE_PLACES, rise, riseAt } from './fishRises';
import { frogCroaks, plop } from './frogChorus';
import { createHeron, poseHeron } from './heronBody';
import { heronAt, heronNow, heronStill } from './heronDay';
import { createKingfisher, poseKingfisher } from './kingfisherBody';
import { DIVE, kingfisherAt, kingfisherNow, kingfisherStill } from './kingfisherDay';
import { createOtter, poseOtter } from './otterBody';
import { otterAt, otterNow, otterStill } from './otterDay';
import { createFrogGeometry, FROG_MORPHS } from './pondFrogBody';
import { callAt, frogOn, frogSeats, songAt, songful, stepFrog, type Visitor } from './pondFrogs';
import {
  FROG_PONDS,
  KINGFISHER_RAIL,
  RIVER_WATER,
  SECONDS_AN_HOUR,
  layShallows,
} from './riverPlaces';
import { createPerches, createRisers, createSplash, leapsClear } from './riverProps';
import { beginStir, endStir, stillWater, stir, WATER_STIR } from './waterStir';

/** Metres from which each is still more than a few pixels. */
const SEEN = {
  heron: 60,
  /** On the wing it is nearly two metres across, and it goes 123 m from one fishing place to the other. */
  heronFlying: 120,
  kingfisher: 40,
  otter: 45,
  perches: 45,
  frogs: 34,
  rises: 40,
};
const SHADOWS = 32;
const ROW = FROG_MORPHS.length + 1;

const eye = new THREE.Vector3(),
  before = new THREE.Vector3(Number.NaN, 0, 0),
  right = new THREE.Vector3();
const place = new THREE.Object3D();
place.rotation.order = 'YXZ';
const coat = new THREE.Color();
const chance = (n: number): number => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

function createFrogs() {
  const ponds = FROG_PONDS.map((pond) => ({ pond, frogs: frogSeats(pond).map(frogOn) }));
  const most = Math.max(...ponds.map(({ frogs }) => frogs.length));
  const material = new THREE.MeshStandardMaterial({
    name: 'pond-frogs',
    vertexColors: true,
    roughness: 0.36,
  });
  // One draw for whichever pond is near.
  const mesh = new THREE.InstancedMesh(createFrogGeometry(), material, most);
  mesh.name = 'pond-frogs';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.morphTexture = new THREE.DataTexture(
    new Float32Array(ROW * most),
    ROW,
    most,
    THREE.RedFormat,
    THREE.FloatType
  );
  for (let i = 0; i < most; i++) {
    const shade = 0.82 + 0.3 * chance(i + 3);
    mesh.setColorAt(i, coat.setRGB(shade * (0.95 + 0.3 * chance(i + 40)), shade, shade * 0.9));
  }
  mesh.userData.dynamic = mesh.userData.noStaticBatch = true;
  mesh.boundingSphere = new THREE.Sphere();
  mesh.receiveShadow = true;
  mesh.visible = false;
  let shown = ponds[0];
  const ball = new THREE.Sphere(),
    hit = new THREE.Vector3();
  // A frog is small: a ball round it is easier to click than its legs.
  mesh.raycast = (ray, hits) => {
    if (!mesh.visible) return;
    shown.frogs.forEach((frog, instanceId) => {
      if (frog.state === 'under') return;
      ball.set(hit.set(frog.x, frog.y + 0.06, frog.z), 0.15);
      const point = ray.ray.intersectSphere(ball, new THREE.Vector3());
      if (point)
        hits.push({ distance: ray.ray.origin.distanceTo(point), point, object: mesh, instanceId });
    });
  };
  return {
    ponds,
    mesh,
    get shown() {
      return shown;
    },
    show(next: (typeof ponds)[number]) {
      shown = next;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}

function createRiver() {
  const root = new THREE.Group();
  root.name = 'river-life-animals';
  root.userData.noStaticBatch = true;
  const heron = createHeron(),
    kingfisher = createKingfisher(),
    otter = createOtter(),
    perches = createPerches(),
    splash = createSplash(),
    risers = createRisers();
  perches.userData.noStaticBatch = true;
  root.add(heron.mesh, kingfisher.mesh, otter.mesh, perches, splash.mesh, risers.mesh);
  return {
    root,
    heron,
    kingfisher,
    otter,
    perches,
    splash,
    risers,
    heronNow: heronNow(),
    kingfisherNow: kingfisherNow(),
    otterNow: otterNow(),
    /** The second at which it was put up from the rail, or -1. */
    fled: { at: -1 },
    dispose() {
      heron.dispose();
      kingfisher.dispose();
      otter.dispose();
      perches.geometry.dispose();
      (perches.material as THREE.Material).dispose();
      splash.dispose();
      risers.dispose();
      stillWater();
    },
  };
}
type River = ReturnType<typeof createRiver>;

/** Puts an animal's sphere where it is, so that it is culled as an ordinary mesh. */
function carry(mesh: THREE.SkinnedMesh, x: number, y: number, z: number, radius: number): void {
  mesh.boundingSphere!.center.set(x, y, z);
  mesh.boundingSphere!.radius = radius;
}

function moveHeron(river: River, seconds: number, still: boolean): void {
  const { heron, heronNow: now, splash } = river;
  const { mesh, bones } = heron;
  if (still) heronStill(seconds, now);
  else heronAt(seconds, now);
  const far = eye.distanceTo(place.position.set(now.x, now.y, now.z));
  mesh.visible = far < (now.act === 'fly' ? SEEN.heronFlying : SEEN.heron);
  if (!mesh.visible) return;
  // It keeps an eye on whoever comes close.
  if (far < 9 && !still && (now.act === 'stand' || now.act === 'wade')) {
    let turn = Math.atan2(eye.x - now.x, eye.z - now.z) - now.heading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const share = 1 - smooth(far, 6, 9);
    now.pose.look += (Math.max(-1.3, Math.min(1.3, turn)) - now.pose.look) * share;
  }
  bones[0].position.set(now.x, now.y, now.z);
  bones[0].rotation.set(0, now.heading, -now.roll, 'YXZ');
  poseHeron(heron, now.pose);
  mesh.castShadow = far < SHADOWS;
  carry(mesh, now.x, now.y + 0.6, now.z, 1.5);
  if (still) return;
  if (now.struckAge >= 0) {
    stir(now.struckX, now.struckZ, now.struckAge, 1);
    splash.add(now.struckX, now.water, now.struckZ, now.struckAge, 0.8);
  }
  if (now.act !== 'wade') return;
  // Small rings from the leg that has just come down, and from the one before.
  const beat = (now.into / 1.05) % 1;
  stir(now.x, now.z, beat * 1.05, 0.28);
  if (now.into > 1.05) stir(now.x, now.z, beat * 1.05 + 1.05, 0.28);
}

function moveKingfisher(river: River, seconds: number, still: boolean): void {
  const { kingfisher, kingfisherNow: now, splash, fled } = river;
  const { mesh, bones } = kingfisher;
  if (still) kingfisherStill(seconds, now);
  else {
    kingfisherAt(seconds, now);
    // Somebody beside its perch on the rail sends it back to the stake.
    const time = now.began + now.into;
    if (now.act !== 'rail' && now.act !== 'to-post') fled.at = -1;
    else if (
      fled.at < 0 &&
      now.act === 'rail' &&
      Math.hypot(eye.x - KINGFISHER_RAIL.x, eye.z - KINGFISHER_RAIL.z) < 1.5 &&
      eye.y < 4
    )
      fled.at = time;
    if (fled.at >= 0) kingfisherAt(seconds, now, fled.at);
  }
  const far = eye.distanceTo(place.position.set(now.x, now.y, now.z));
  if (now.splashAge >= 0 && far < SEEN.kingfisher) {
    // In with a snap, out again a moment later with a second, smaller one.
    stir(now.splashX, now.splashZ, now.splashAge, 0.85);
    splash.add(now.splashX, RIVER_WATER, now.splashZ, now.splashAge, 0.55);
    splash.add(now.splashX, RIVER_WATER, now.splashZ, now.splashAge - DIVE.under, 0.3);
    stir(now.splashX, now.splashZ, now.splashAge - DIVE.under, 0.5);
  }
  mesh.visible = !now.away && far < SEEN.kingfisher;
  if (!mesh.visible) return;
  bones[0].position.set(now.x, now.y, now.z);
  bones[0].rotation.set(0, now.heading, 0);
  poseKingfisher(kingfisher, now.pose);
  mesh.castShadow = far < 12;
  carry(mesh, now.x, now.y, now.z, 0.3);
}

function moveOtter(river: River, seconds: number, still: boolean): void {
  const { otter, otterNow: now, splash } = river;
  const { mesh } = otter;
  if (still) otterStill(seconds, now);
  else otterAt(seconds, now);
  const far = eye.distanceTo(place.position.set(now.x, now.y, now.z));
  mesh.visible = !now.away && far < SEEN.otter;
  WATER_STIR.uSwimmerWake.value = mesh.visible && !still ? now.wake : 0;
  if (!mesh.visible) return;
  WATER_STIR.uSwimmer.value.set(now.bowX, now.bowZ, Math.sin(now.course), Math.cos(now.course));
  poseOtter(otter, now.pose);
  mesh.castShadow = far < SHADOWS;
  carry(mesh, now.x, now.y, now.z, 0.95);
  if (still) return;
  for (const { x, z, age, strength, drops } of now.marks) {
    stir(x, z, age, strength);
    if (drops) splash.add(x, RIVER_WATER, z, age, drops);
  }
  // What it shakes out of its coat.
  if (now.ashore > 0.5 && now.ashore < 2.4) {
    const beat = (now.ashore * 4) % 1;
    splash.add(now.x, now.y + 0.05, now.z, beat * 0.4, 0.35);
    splash.add(now.x + 0.25, now.y + 0.05, now.z, ((beat + 0.5) % 1) * 0.4, 0.3);
  }
}

const one = rise();
function moveFish({ risers, splash }: River, seconds: number, still: boolean): void {
  if (still) return;
  for (let i = 0; i < RISE_PLACES.length; i++) {
    const at = RISE_PLACES[i];
    if (Math.hypot(at.x - eye.x, at.z - eye.z) > SEEN.rises + at.round) continue;
    riseAt(i, seconds, one);
    risers.add(one, at.water);
    // It rings where it breaks the surface, and once more where a leap comes down.
    if (leapsClear(one)) {
      const x = one.x + Math.sin(one.heading) * 0.36,
        z = one.z + Math.cos(one.heading) * 0.36;
      stir(x, z, one.age - 0.5, 1);
      splash.add(x, at.water, z, one.age - 0.5, 0.7);
    }
    stir(one.x, one.z, one.age, 0.45 + 0.5 * one.strength);
  }
}

export function RiverLife() {
  const reducedMotion = useReducedMotion();
  const ground = useGraphicsStore(({ graphics }) => getTerrainGridSegments(graphics.quality));
  useLayoutEffect(() => layShallows(ground), [ground]);
  const river = useMemo(createRiver, []);
  const frogs = useMemo(createFrogs, []);
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const visitor = useRef<Visitor & { pace: number; hush: number }>({
    x: 0,
    z: 0,
    walks: false,
    pace: 0,
    hush: 0,
  });
  const [hearts, setHearts] = useState<{ id: number; pos: [number, number, number] }[]>([]);
  const count = useRef(0);
  const over = useRef(false);
  useEffect(() => river.dispose, [river]);
  useEffect(() => frogs.dispose, [frogs]);
  const point = (on: boolean) => {
    if (over.current === on) return;
    over.current = on;
    document.body.style.cursor = on ? 'pointer' : 'auto';
  };
  // Only a frog that set the cursor puts it back.
  useEffect(() => () => point(false), []);

  useFrame(({ camera }, delta) => {
    const state = useGameSimulationStore.getState();
    stepPresentedClock(clock, state, delta);
    const hour = ((clock.hour % 24) + 24) % 24,
      seconds = hour * SECONDS_AN_HOUR;
    camera.getWorldPosition(eye);
    beginStir(eye.x, eye.z);
    river.splash.begin();
    river.risers.begin();
    moveHeron(river, seconds, reducedMotion);
    moveKingfisher(river, seconds, reducedMotion);
    moveOtter(river, seconds, reducedMotion);
    river.perches.visible = eye.distanceTo(place.position.set(8, RIVER_WATER, -133)) < SEEN.perches;
    moveFish(river, seconds, reducedMotion);
    moveFrogs(
      camera,
      state.gameSpeed > 0 && state.isTabVisible ? Math.min(delta, 0.1) : 0,
      hour,
      seconds
    );
    river.splash.end();
    river.risers.end();
    endStir();
  });

  const moveFrogs = (camera: THREE.Camera, dt: number, hour: number, seconds: number) => {
    const { mesh, ponds } = frogs;
    let next = ponds[0],
      far = Infinity;
    for (const each of ponds) {
      const away = Math.hypot(eye.x - each.pond.x, eye.z - each.pond.z) - each.pond.radius;
      if (away < far) [next, far] = [each, away];
    }
    // Pace over the ground: a cut to another view, a flight overhead and a car are no walk.
    const who = visitor.current;
    if (dt > 0) {
      const pace = Math.hypot(eye.x - before.x, eye.z - before.z) / dt;
      who.pace = pace < 14 ? who.pace + (pace - who.pace) * Math.min(1, dt * 9) : 0;
      before.copy(eye);
    }
    who.x = eye.x;
    who.z = eye.z;
    who.walks = !reducedMotion && who.pace > 0.35 && who.pace < 9 && eye.y < 3.4;
    mesh.visible = far < SEEN.frogs;
    if (!mesh.visible) return;
    frogs.show(next);
    // The song stops when somebody comes, and takes a while to begin again.
    who.hush = who.walks && far < 7 ? 11 : Math.max(0, who.hush - dt);
    const sung = reducedMotion ? 0 : songful(hour) * (1 - smooth(who.hush, 0, 1.5));
    const weights = mesh.morphTexture!.image.data as Float32Array;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    next.frogs.forEach((frog, i) => {
      const song = sung > 0 ? sung * songAt(i, seconds) : 0;
      const wet = frog.since;
      stepFrog(frog, next.pond, dt, who, song, chance(i * 3.1 + Math.floor(seconds / 7)));
      const dx = frog.x - eye.x,
        dz = frog.z - eye.z,
        away = Math.hypot(dx, dz);
      const side = (right.x * dx + right.z * dz) / Math.max(1, away);
      if (frog.since < wet) plop(away, frog.seat.size - 0.6, side);
      const call = sung > 0.3 && frog.state === 'sit' ? callAt(i, seconds) : -1;
      if (call >= 0 && call !== frog.call && dt > 0) frogCroaks(away, chance(i + 11), side);
      frog.call = call;
      stir(frog.inX, frog.inZ, frog.since, 0.9);
      river.splash.add(frog.inX, next.pond.water, frog.inZ, frog.since, 0.5);
      place.position.set(frog.x, frog.y, frog.z);
      place.rotation.set(-frog.pitch, frog.heading, 0);
      place.scale.setScalar(frog.state === 'under' ? 0 : frog.seat.size);
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      weights[i * ROW] = 1;
      weights[i * ROW + 1] = frog.leap;
      weights[i * ROW + 2] = frog.throat;
    });
    mesh.count = next.frogs.length;
    mesh.castShadow = far < 10;
    mesh.boundingSphere!.set(
      place.position.set(next.pond.x, next.pond.water, next.pond.z),
      next.pond.radius + 0.6
    );
    mesh.instanceMatrix.needsUpdate = true;
    mesh.morphTexture!.needsUpdate = true;
  };

  const greet = (event: ThreeEvent<MouseEvent>) => {
    const frog = event.instanceId === undefined ? undefined : frogs.shown.frogs[event.instanceId];
    if (!frog) return;
    event.stopPropagation();
    playCritterSound('frog');
    if (!reducedMotion) frog.hop = 0;
    const id = ++count.current;
    setHearts((now) => [...now, { id, pos: [frog.x, frog.y + 0.35, frog.z] }]);
  };
  return (
    <group name="river-life" userData={{ dynamic: true, noStaticBatch: true }}>
      <primitive object={river.root} dispose={null} />
      <primitive
        object={frogs.mesh}
        dispose={null}
        onClick={greet}
        onPointerOver={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation();
          point(true);
        }}
        onPointerOut={() => point(false)}
      />
      {hearts.map(({ id, pos }) => (
        <HeartParticle
          key={id}
          position={pos}
          onComplete={() => setHearts((now) => now.filter((heart) => heart.id !== id))}
        />
      ))}
    </group>
  );
}
