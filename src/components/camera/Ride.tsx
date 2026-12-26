/**
 * Riding along (art entry H3), inside the canvas: what a click meets, how the
 * camera gets there, and the camera itself while it rides.
 *
 * The orbit controls stay awake and are told where the camera looks on every
 * frame. So the moment a hand touches anything, they carry on from exactly the
 * picture on the screen.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Box3,
  Matrix4,
  PerspectiveCamera,
  Ray,
  Vector2,
  Vector3,
  type Camera,
  type Scene,
} from 'three';
import { CAMERA_DEPTH, FOOT_SIGHT_NEAR } from '../../constants/renderLayers';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useForkliftDriveStore } from '../../stores/forkliftDriveStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useUIStore } from '../../stores/uiStore';
import { sampleWalkingGroundHeight } from '../../utils/stepFreeNavigation';
import { useAimedInteractableStore } from '../../utils/worldInteractables';
import { useCameraStore } from '../CameraController';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { useWorldCardStore } from '../worldCard/worldCardStore';
import { clearReach, inTunnel, rideSolids, sightSolids } from './cameraSolids';
import { createChase, OWN_FRAMING, type Framing } from './rideChase';
import { offerPlace } from './rideOffer';
import { ROOM_PANES } from './roomSolids';
import { ANYTHING, letGo, rideAlong, useRideStore } from './rideStore';
import {
  findRideSubject,
  RIDE_SPECS,
  rideSubjects,
  type RideKind,
  type RideSubject,
} from './rideSubjects';
import { dissolveView, endDissolve } from './viewDissolve';

interface OrbitTarget {
  readonly target: Vector3;
}

const FOV = 48;
/** Nearer than this, with a clear way, the camera swings over instead of cutting. */
const NEAR_ENOUGH = 32;
const GLIDE = 1.7;
/** The controls keep at least 15 m from what they turn about. */
const ORBIT_REACH = 15.3;
const FILM_LEG = 15;
/** The film leaves a thing that has stood still this long. */
const STOOD = 3;
const OFFERED_FOR = 9;

/** How the film's journeys are seen, one after the other. */
const FILM_FRAMINGS: readonly Framing[] = [
  OWN_FRAMING,
  { back: 0.95, up: 0.7, side: 142 },
  { back: 1.35, up: 1.9, side: -38 },
  { back: 1.05, up: 0.6, side: 84 },
  { back: 0.9, up: 0.85, side: -24 },
  { back: 1.2, up: 1.2, side: -128 },
];
/** The film goes round these, so that two of a kind seldom follow each other. A sack's way is too short. */
const FILM_ORDER: readonly RideKind[] = [
  'truck',
  'person',
  'forklift',
  'boat',
  'cyclist',
  'train',
  'bus',
  'farm',
];

const ray = new Ray();
const local = new Ray();
const inverse = new Matrix4();
const box = new Box3();
const pointer = new Vector2();
const point = new Vector3();

/** The nearest thing under a point of the picture that is not behind a wall. */
export function pickRide(
  scene: Scene,
  camera: PerspectiveCamera,
  at: Vector2,
  most: number
): RideSubject | undefined {
  ray.origin.setFromMatrixPosition(camera.matrixWorld);
  ray.direction.set(at.x, at.y, 0.5).unproject(camera).sub(ray.origin).normalize();
  const solids = sightSolids();
  let nearest = most;
  let found: RideSubject | undefined;
  for (const subject of rideSubjects(scene)) {
    const [half, height, tail, front] = RIDE_SPECS[subject.kind].body;
    const matrix = subject.matrix();
    const away = point.setFromMatrixPosition(matrix).distanceTo(ray.origin);
    // Somebody a hundred metres off is a few pixels tall: a click near them counts.
    const slack = away * 0.012;
    box.min.set(-half - slack, -slack, tail - slack);
    box.max.set(half + slack, height + slack, front + slack);
    local.copy(ray).applyMatrix4(inverse.copy(matrix).invert());
    const met = local.intersectBox(box, point);
    if (!met) continue;
    met.applyMatrix4(matrix);
    const distance = met.distanceTo(ray.origin);
    if (distance >= nearest) continue;
    const [up, forward] = RIDE_SPECS[subject.kind].look;
    const body = met.set(0, up, forward).applyMatrix4(matrix);
    // Asked from the thing outwards, so the dock it stands in does not hide it.
    if (clearReach(body.toArray(), ray.origin.toArray(), solids, 0) < 1) continue;
    nearest = distance;
    found = subject;
  }
  return found;
}

/**
 * How near the view may begin. Pressed against somebody in a small room, the orbit
 * view's 80 cm cut their face away and showed the hollow behind it.
 */
const sightNear = (away: number) =>
  Math.min(CAMERA_DEPTH.near, Math.max(FOOT_SIGHT_NEAR, away * 0.4));

function seeFrom(camera: Camera, near: number): void {
  if (!(camera instanceof PerspectiveCamera) || camera.near === near) return;
  if (near < CAMERA_DEPTH.near && Math.abs(camera.near - near) < 0.01) return;
  camera.near = near;
  camera.updateProjectionMatrix();
}

/** Where everything is, to know a moment later what has moved. */
const placesNow = (scene: Scene) =>
  new Map(
    rideSubjects(scene).map((s) => [s.id, new Vector3().setFromMatrixPosition(s.matrix())] as const)
  );

/** The film's next journey: the next kind round that has something on the move. */
export function nextInFilm(
  subjects: readonly RideSubject[],
  leg: number,
  before: ReadonlyMap<string, Vector3> | null,
  /** The last few it has shown, the one it is with last. */
  shown: readonly string[]
): RideSubject | undefined {
  const moves = subjects.filter((s) => {
    if (s.id === shown.at(-1)) return false;
    point.setFromMatrixPosition(s.matrix());
    if (inTunnel(point.x, point.z)) return false;
    const was = before?.get(s.id);
    return !before || (was && was.distanceTo(point) > 0.6);
  });
  const fresh = moves.filter((s) => !shown.includes(s.id));
  for (const some of [fresh, moves])
    for (let i = 0; i < FILM_ORDER.length; i += 1) {
      const kind = some.filter((s) => s.kind === FILM_ORDER[(leg + i) % FILM_ORDER.length]);
      if (kind.length) return kind[(leg * 7) % kind.length];
    }
  return undefined;
}

function RideCamera({
  subject,
  controls,
  glides,
  framing,
  onEnd,
}: {
  subject: RideSubject;
  controls: RefObject<OrbitTarget | null>;
  glides: boolean;
  framing: Framing;
  /** The journey is over: the thing went out of sight, or the film moves on. */
  onEnd: (before: ReadonlyMap<string, Vector3> | null) => void;
}) {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const reducedMotion = useReducedMotion();
  // As the journey began: turning the film on or off in it doesn't move the camera.
  const [chase] = useState(() => {
    const segments = getTerrainGridSegments(useGraphicsStore.getState().graphics.quality);
    return createChase(
      RIDE_SPECS[subject.kind],
      [...rideSolids(), ...ROOM_PANES],
      (x, z) => sampleWalkingGroundHeight(x, z, segments),
      framing,
      !reducedMotion
    );
  });
  const run = useRef({
    age: 0,
    ended: false,
    moveOn: false,
    stood: 0,
    before: null as ReadonlyMap<string, Vector3> | null,
    at: new Vector3(),
    last: new Vector3(),
    fromEye: new Vector3(),
    fromLook: new Vector3(),
    fromFov: FOV,
    eye: new Vector3(),
    look: new Vector3(),
  });

  // Any touch of the controls hands the view back; the touch itself carries on
  // to whatever it was meant for.
  useEffect(() => {
    const release = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('[data-ride-keep]')) return;
      if (event instanceof KeyboardEvent) {
        // 9 takes a picture of the view, so it must not move it.
        if (event.repeat || /^(9|Tab|Shift|Control|Alt|Meta)/.test(event.key)) return;
      }
      letGo();
    };
    const events = ['pointerdown', 'wheel', 'keydown'] as const;
    for (const name of events)
      window.addEventListener(name, release, { capture: true, passive: true });
    const stopWalk = useUIStore.subscribe((s) => {
      if (!s.fpsMode) return;
      // Before the walk begins: it notes how near the orbit view began, and sets its own.
      seeFrom(camera, CAMERA_DEPTH.near);
      letGo();
    });
    return () => {
      for (const name of events) window.removeEventListener(name, release, { capture: true });
      stopWalk();
      if (!useUIStore.getState().fpsMode) seeFrom(camera, CAMERA_DEPTH.near);
    };
  }, [camera]);

  useFrame((_, delta) => {
    const now = run.current;
    if (now.ended || !(camera instanceof PerspectiveCamera)) return;
    const dt = Math.min(delta, 0.1);
    const starts = now.age === 0;
    const seen = subject.read(now.at);
    // One that goes in under a hill is let go at the tunnel's mouth. And nothing
    // on the site covers twelve metres in one frame: it has been put elsewhere.
    if (!seen || inTunnel(now.at.x, now.at.z) || (!starts && now.at.distanceTo(now.last) > 12)) {
      now.ended = true;
      onEnd(now.before);
      return;
    }
    now.stood = !starts && now.at.distanceTo(now.last) < 0.05 * dt ? now.stood + dt : 0;
    now.last.copy(now.at);
    if (starts) {
      now.fromEye.copy(camera.position);
      now.fromFov = camera.fov;
      camera.getWorldDirection(now.fromLook).multiplyScalar(ORBIT_REACH).add(camera.position);
    }
    const { eye, look } = chase.step(dt, now.at.x, now.at.y, now.at.z, subject.facing());
    now.age += Math.max(dt, 1e-6);
    now.eye.set(eye[0], eye[1], eye[2]);
    now.look.set(look[0], look[1], look[2]);
    // The controls cannot look at anything below the ground, so neither does this.
    const fall = (now.eye.y - 0.55) / ORBIT_REACH;
    if (fall < 1) {
      const flat = Math.hypot(now.look.x - now.eye.x, now.look.z - now.eye.z);
      now.look.y = Math.max(now.look.y, now.eye.y - (flat * fall) / Math.sqrt(1 - fall * fall));
    }
    if (glides && now.age < GLIDE) {
      const t = now.age / GLIDE;
      const eased = t * t * (3 - 2 * t);
      now.eye.lerpVectors(now.fromEye, now.eye, eased);
      now.look.lerpVectors(now.fromLook, now.look, eased);
      camera.fov = now.fromFov + (FOV - now.fromFov) * eased;
      camera.updateProjectionMatrix();
    } else if (camera.fov !== FOV) {
      camera.fov = FOV;
      camera.updateProjectionMatrix();
    }
    seeFrom(camera, sightNear(now.eye.distanceTo(now.look)));
    camera.position.copy(now.eye);
    camera.lookAt(now.look);
    const target = controls.current?.target;
    if (target) camera.getWorldDirection(target).multiplyScalar(ORBIT_REACH).add(camera.position);

    if (useRideStore.getState().film) {
      const stands = now.stood > STOOD && now.age > FILM_LEG / 3;
      if (!now.before && (now.stood > 1 || now.age > FILM_LEG - 4)) now.before = placesNow(scene);
      // The camera stays with this one until the next picture is there.
      if ((stands || now.age > FILM_LEG) && !now.moveOn) {
        now.moveOn = true;
        onEnd(now.before);
      }
    } else {
      now.before = null;
      now.moveOn = false;
    }
  });
  return null;
}

/** Shows the button of what was clicked beside it, and takes it away again. */
function RideOffer({ subject }: { subject: RideSubject }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const run = useRef({ age: 0, at: new Vector3() });
  useFrame((_, delta) => {
    const now = run.current;
    now.age += delta;
    const plate = offerPlace.current;
    if (!plate) return;
    const seen = subject.read(now.at);
    const [, height] = RIDE_SPECS[subject.kind].body;
    now.at.y += height + 0.25;
    now.at.project(camera);
    const inView = Math.abs(now.at.x) < 1 && Math.abs(now.at.y) < 1 && now.at.z < 1;
    if (!seen || !inView || now.age > OFFERED_FOR) {
      useRideStore.setState({ offered: null });
      return;
    }
    const half = plate.offsetWidth / 2 + 8;
    const x = Math.min(size.width - half, Math.max(half, ((now.at.x + 1) / 2) * size.width));
    const y = Math.max(72, ((1 - now.at.y) / 2) * size.height);
    plate.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    plate.style.visibility = 'visible';
  });
  return null;
}

export function Ride({ controls }: { controls: RefObject<OrbitTarget | null> }) {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const clock = useThree((s) => s.clock);
  const reducedMotion = useReducedMotion();
  const { wanted, riding, glides, leg, film, offered } = useRideStore();
  const chosen = useRef<RideSubject | undefined>(undefined);
  const moved = useRef<ReadonlyMap<string, Vector3> | null>(null);
  const shown = useRef<string[]>([]);

  // A click in the world, and Enter for a walker, whose pointer is held.
  useEffect(() => {
    const canvas = gl.domElement;
    let down: { x: number; y: number } | null = null;
    const offerAt = (x: number, y: number, most: number) => {
      if (!(camera instanceof PerspectiveCamera)) return;
      const found = pickRide(scene, camera, pointer.set(x, y), most);
      // A forklift has a card of its own, with the button in it.
      const own = found?.kind === 'forklift' && !useUIStore.getState().fpsMode;
      chosen.current = own ? undefined : found;
      useRideStore.setState({ offered: own ? null : (found?.id ?? null) });
    };
    const press = (event: PointerEvent) => {
      down = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    };
    const lift = (event: PointerEvent) => {
      const from = down;
      down = null;
      if (!from || useRideStore.getState().riding) return;
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > 5) return;
      const walking = useUIStore.getState().fpsMode;
      if (walking) {
        const { drivenId, inReachId } = useForkliftDriveStore.getState();
        if (drivenId || inReachId || useAimedInteractableStore.getState().aimedId) return;
      }
      if (document.pointerLockElement) return offerAt(0, 0, 120);
      const frame = canvas.getBoundingClientRect();
      offerAt(
        ((event.clientX - frame.left) / frame.width) * 2 - 1,
        1 - ((event.clientY - frame.top) / frame.height) * 2,
        walking ? 120 : 200
      );
    };
    const enter = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || !useUIStore.getState().fpsMode) return;
      if (event.target instanceof Element && event.target.closest('button, a, input, select'))
        return;
      const { offered: waiting, riding: busy } = useRideStore.getState();
      const { card } = useWorldCardStore.getState();
      const id = waiting ?? (card?.kind === 'resident' ? card.personId : null);
      if (id && !busy) rideAlong(id);
    };
    canvas.addEventListener('pointerdown', press);
    canvas.addEventListener('pointerup', lift);
    window.addEventListener('keydown', enter);
    return () => {
      canvas.removeEventListener('pointerdown', press);
      canvas.removeEventListener('pointerup', lift);
      window.removeEventListener('keydown', enter);
    };
  }, [camera, gl, scene]);

  useEffect(() => {
    if (!wanted) return;
    const { leg: at, riding: from } = useRideStore.getState();
    const subject =
      wanted === ANYTHING
        ? (nextInFilm(rideSubjects(scene), at, moved.current, shown.current) ??
          (from ? findRideSubject(scene, from) : undefined))
        : chosen.current?.id === wanted
          ? chosen.current
          : findRideSubject(scene, wanted);
    if (!subject) {
      letGo();
      return;
    }
    const walking = useUIStore.getState().fpsMode;
    const body = point.setFromMatrixPosition(subject.matrix()).setY(point.y + 1.5);
    const near =
      !walking &&
      !from &&
      !reducedMotion &&
      body.distanceTo(camera.position) < NEAR_ENOUGH &&
      clearReach(
        body.toArray(),
        camera.position.toArray(),
        [...rideSolids(), ...ROOM_PANES],
        0.6
      ) === 1;
    const begin = () => {
      if (useRideStore.getState().wanted !== wanted) return;
      chosen.current = subject;
      shown.current = [...(from ? shown.current : []), subject.id].slice(-4);
      if (useUIStore.getState().fpsMode) useUIStore.getState().setFpsMode(false);
      useWorldCardStore.getState().close();
      useCameraStore.getState().cancelAnimation();
      useRideStore.setState({ wanted: null, riding: subject.id, glides: near, leg: at + 1 });
    };
    if (near) begin();
    else dissolveView(gl, () => clock.elapsedTime, begin, from ? 1.1 : 0.6);
  }, [wanted, camera, clock, gl, reducedMotion, scene]);

  useEffect(() => () => endDissolve(), []);
  // The scene is going, or walking and the tour have taken the camera.
  useEffect(() => letGo, []);

  const subject = chosen.current;
  if (riding && subject)
    return (
      <RideCamera
        key={leg}
        subject={subject}
        controls={controls}
        glides={glides}
        framing={film ? FILM_FRAMINGS[(leg - 1) % FILM_FRAMINGS.length] : OWN_FRAMING}
        onEnd={(before) => {
          // The next journey may have begun between that frame and this one.
          if (useRideStore.getState().leg !== leg) return;
          moved.current = before;
          if (useRideStore.getState().film) useRideStore.setState({ wanted: ANYTHING });
          else letGo();
        }}
      />
    );
  return offered && subject ? <RideOffer key={offered} subject={subject} /> : null;
}
