import { clockIn, spawnAtHome } from '../stores/walkShift';
import {
  carriedOnWalk,
  noteStanding,
  rememberWalkPlace,
  returnToWalkPlace,
} from '../stores/walkPlace';
import { arriveAtTheGate } from '../stores/welcomeMemory';
import { carryPassenger, leaveRoute, requestRoute, useRoutePrompt } from '../stores/route42Ride';
import { galleryLift, requestGallery, useLiftPrompt } from '../stores/galleryLift';
import { galleryStair } from '../stores/galleryStair';
import { routeMessages } from './FirstPersonController.messages';
import { walkKeyMessages } from './walkKeys.messages';
import { SEATED_EYE, useWheelchairMode } from '../stores/wheelchairMode';
import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { PointerLockControls } from '@react-three/drei';
import { stepArrowLook, useCapturedLook, useDragLook } from '../hooks/useDragLook';
import { claimMouse, noteMouseFreed } from '../hooks/walkMouse';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { Hand, Mouse, X } from 'lucide-react';
import * as THREE from 'three';
import { clampShelterVerticalMovement } from '../constants/publicRealmLayout';
import { clampWalkingSpawn } from '../utils/castleNavigation';
import { sampleWalkingGroundHeight, moveWalkingPosition } from '../utils/stepFreeNavigation';
import { findFreeWalkingSpawn, walkingCollides } from '../utils/firstPersonSpawn';
import { walksIntoForklift } from '../simulation/vehicles/forkliftOnFoot';
import { getTerrainGridSegments } from './terrain/terrainTypes';
import { useGraphicsStore } from '../stores/graphicsStore';
import {
  isPlayerHold,
  selectClockHolder,
  useGameSimulationStore,
} from '../stores/gameSimulationStore';
import { paceMessages } from '../simulation/pace.messages';
import { useUIStore } from '../stores/uiStore';
import { useMobileControlStore } from '../stores/mobileControlStore';
import { useT } from '../i18n';
import {
  forkliftPromptMessages,
  fpsInstructionsMessages,
  interactPromptMessages,
} from './FirstPersonController.messages';
import {
  FIRST_PERSON_EYE_HEIGHT,
  clampNavigationDelta,
  getNavigationIntent,
  isNavigationBlockedTarget,
  releaseNavigationKey,
  shouldHandleNavigationKey,
  shouldPreventNavigationDefault,
} from '../utils/cameraNavigation';
import {
  FORKLIFT_FLEET_TAGS,
  manualForkliftInput,
  resetManualForkliftInput,
  useForkliftDriveStore,
} from '../stores/forkliftDriveStore';
import { forkliftStepDownPoint, publishForkliftInReach } from '../utils/forkliftBoarding';
import {
  boardingRefusalMessages,
  driverHoldMessages,
  forkliftWorkMessages,
} from '../stores/forkliftDriveStore.messages';
import {
  activateAimedInteractable,
  clearAimedInteractable,
  updateAimedInteractable,
  useAimedInteractableStore,
} from '../utils/worldInteractables';
import { LADDER_CLIMB_SPEED, walkingPace } from '../utils/walkingPace';
import { LADDER_TOP_TOLERANCE, siloLadderAt } from '../utils/siloLadders';
import { clearFirstPersonPose, writeFirstPersonPose } from '../utils/firstPersonPose';
import { linkSceneInteractables, unlinkSceneInteractables } from '../utils/sceneInteractables';
import { WorldCard } from './worldCard/WorldCard';
import { ProcessReadout, useProcessReadout } from './infrastructure/ProcessReadout';
import { updateSiloCard, useWorldCardStore } from './worldCard/worldCardStore';
import { inspectingOnFoot, lessonOpen, useWalkLesson } from '../hooks/useWalkLesson';
import { useFootSight } from '../hooks/useFootSight';
import { WalkingCompany } from '../utils/walkingCompany';
import { artOn } from '../runtime/artSwitches';
import { WalkRig } from '../utils/walkRig';
import { OnFoot } from './onFoot/OnFoot';
import { StepRhythmSwitch } from './onFoot/StepRhythmSwitch';

/** View direction scratch for the activation's aim test (no per-frame allocation). */
const _aimDirection = new THREE.Vector3();
/** Yaw scratch for the published pose (the mini-map). */
const _yaw = new THREE.Euler(0, 0, 0, 'YXZ');

// Movement configuration: paces come from utils/walkingPace.ts (D16).

const PLAYER_RADIUS = 0.4; // Collision radius
// Vertical FOV. 105 was a fish-eye (~140 degrees across at 16:9); 75 is about
// 106 degrees across, still wide but without stretched edges (Nell, 2026-11-07).
const FPS_FOV = 75;
/** Take-off speed of a Space jump, in metres per second (about 0.85 m of rise). */
const JUMP_SPEED = 4.5;
/** Downward acceleration while airborne, in metres per second squared. */
const JUMP_GRAVITY = 12;
const MOUSE_SENSITIVITY = 1.875; // Mouse look speed multiplier (increased 25%)

/** True when a player standing at (x, z) would overlap the world edge or an obstacle. */
const collides = walkingCollides;

/**
 * Nearest point to (x, z) the player can stand on and walk away from
 * (utils/firstPersonSpawn.ts, shared with the phone controller).
 */
const findFreeSpawn = (x: number, z: number): [number, number] =>
  findFreeWalkingSpawn(
    x,
    z,
    getTerrainGridSegments(useGraphicsStore.getState().graphics.quality),
    useWheelchairMode.getState().enabled
  );

// Track pressed keys
const pressedKeys = new Set<string>();

/** Step down on the driver's (left) side of the forklift, on the nearest free ground. */
const exitForklift = (camera: THREE.Camera, id: string): number => {
  const point = forkliftStepDownPoint(id);
  // The registry can lose the cab before the driver's E or click arrives.
  const [x, z] = findFreeSpawn(point?.[0] ?? camera.position.x, point?.[1] ?? camera.position.z);
  const height =
    (useWheelchairMode.getState().enabled ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT) +
    sampleWalkingGroundHeight(
      x,
      z,
      getTerrainGridSegments(useGraphicsStore.getState().graphics.quality)
    );
  camera.position.set(x, height, z);
  return height;
};

/** Ceiling for the eye in the air, high enough to clear the roof but not the sky. */
const MAX_FREE_HEIGHT = 60;

/**
 * The orbit target to mount the orbit rig with. The rig unmounts for walk mode
 * and a fresh one took the fixed `initial` target, so leaving walk mode
 * restored the camera position (below) while turning it to face the overview
 * target. The store subscription runs inside `setFpsMode`, before React
 * unmounts the rig, so every entry path (V, the dock, mobile landscape) is seen.
 * Working if leaving walk mode looks at what the orbit view looked at.
 */
export function useOrbitTargetAcrossWalk(
  orbitControlsRef: React.RefObject<{ target: THREE.Vector3 } | null>,
  initial: readonly [number, number, number]
): [number, number, number] {
  const lastTarget = useRef<THREE.Vector3 | null>(null);
  if (lastTarget.current === null) lastTarget.current = new THREE.Vector3(...initial);
  useEffect(
    () =>
      useUIStore.subscribe((state, previous) => {
        const target = orbitControlsRef.current?.target;
        if (state.fpsMode && !previous.fpsMode && target) lastTarget.current?.copy(target);
      }),
    [orbitControlsRef]
  );
  return lastTarget.current.toArray() as [number, number, number];
}

interface FirstPersonControllerProps {
  onLockChange?: (locked: boolean) => void;
}

export const FirstPersonController: React.FC<FirstPersonControllerProps> = ({ onLockChange }) => {
  const chair = useWheelchairMode((s) => s.enabled);
  const PLAYER_HEIGHT = chair ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT;
  // Read by the spawn effect's cleanup: a change means the chair, not the end of the walk.
  const eyeNow = useRef(PLAYER_HEIGHT);
  eyeNow.current = PLAYER_HEIGHT;
  const { camera, gl, scene } = useThree();
  const controlsRef = useRef<any>(null);
  const velocity = useRef(new THREE.Vector3());
  const direction = useRef(new THREE.Vector3());
  const forwardRef = useRef(new THREE.Vector3());
  const rightRef = useRef(new THREE.Vector3());
  const isLocked = useRef(false);
  // Space asks for a jump; the frame loop takes off only from the ground.
  const jumpRequested = useRef(false);
  const verticalSpeed = useRef(0);
  const previousSegments = useRef(
    getTerrainGridSegments(useGraphicsStore.getState().graphics.quality)
  );

  // The walker's weight and body (H2). Its dip is off the eye before the place is saved below.
  const [rig] = useState(() => (artOn('H2') ? new WalkRig() : null));
  useEffect(() => () => rig?.release(camera), [camera, PLAYER_HEIGHT, rig]);

  // Set initial position and FOV for FPS mode
  useEffect(() => {
    // Remember the orbit pose so leaving first-person returns to the same view
    // rather than a fixed FOV at eye level.
    const prevFov = camera instanceof THREE.PerspectiveCamera ? camera.fov : null;
    const prevPosition = camera.position.clone();

    const onWalk = useUIStore.getState().fpsMode;
    // A later walk goes on from where the last one stopped (walkPlace.ts).
    const segments = getTerrainGridSegments(useGraphicsStore.getState().graphics.quality);
    if (
      !returnToWalkPlace(camera, PLAYER_HEIGHT, segments) &&
      !arriveAtTheGate(camera, PLAYER_HEIGHT, segments)
    ) {
      // Spawn at current camera XZ position, projected to ground level
      // Preserve valid castle access; unrelated exterior cameras retain valley bounds.
      const currentX = camera.position.x;
      const currentZ = camera.position.z;
      let [spawnX, spawnZ] = clampWalkingSpawn(currentX, currentZ, PLAYER_RADIUS);
      [spawnX, spawnZ] = findFreeSpawn(spawnX, spawnZ);

      const groundY = sampleWalkingGroundHeight(spawnX, spawnZ, segments);
      camera.position.set(spawnX, PLAYER_HEIGHT + groundY, spawnZ);
      camera.lookAt(0, PLAYER_HEIGHT, 0);
    }
    currentHeight.current = camera.position.y;
    verticalSpeed.current = 0;
    jumpRequested.current = false;

    // Set wide FOV for FPS mode
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = FPS_FOV;
      camera.updateProjectionMatrix();
    }

    // Restore the orbit pose and release pointer lock when unmounting (exiting FPS mode)
    return () => {
      // First, while the rides and the cab still say where the player is.
      // Sitting down or standing up mid-walk happens on the spot, too.
      if (onWalk && (!useUIStore.getState().fpsMode || eyeNow.current !== PLAYER_HEIGHT))
        rememberWalkPlace(camera);
      leaveRoute();
      galleryLift.reset();
      camera.position.copy(prevPosition);
      if (camera instanceof THREE.PerspectiveCamera && prevFov !== null) {
        camera.fov = prevFov;
        camera.updateProjectionMatrix();
      }
      // Release pointer lock when exiting FPS mode
      if (document.pointerLockElement === gl.domElement) {
        document.exitPointerLock();
      }
    };
  }, [camera, PLAYER_HEIGHT, gl.domElement]);
  // After it, so that the lift's own near plane is back before the orbit's.
  useFootSight(camera);
  const [company] = useState(() => new WalkingCompany());

  // Keyboard handlers
  //
  // Tracked by `event.code` (physical key) rather than `event.key` (produced
  // character). `event.key` is keyboard-layout dependent: on AZERTY the WASD
  // keys emit z/q/s/d and on QWERTZ the W emits 'y', so a layout-keyed lookup
  // leaves movement completely dead for those users. `code` is positional and
  // identical on every layout, which is why it is the standard choice for
  // game movement. It is also immune to Shift and AltGr changing the character.
  /**
   * The activation: board the forklift in reach, or leave the one being driven;
   * otherwise use what the player is looking at (the school bell), or clock in
   * at the gate. Forklifts keep precedence. E and a left click do it; F is only fullscreen (Nell,
   * 2026-11-07). True when it acted.
   */
  const interact = useCallback((): boolean => {
    if (requestRoute() || requestGallery()) return true;
    const drive = useForkliftDriveStore.getState();
    if (drive.drivenId) {
      // At a station, E picks or drops (the store says when it used the press).
      if (drive.requestWork()) return true;
      currentHeight.current = exitForklift(camera, drive.drivenId);
      verticalSpeed.current = 0;
      seatedInRef.current = null;
      drive.exit();
      return true;
    }
    if (drive.inReachId) {
      drive.board(drive.inReachId);
      return true;
    }
    camera.getWorldDirection(_aimDirection);
    const acted = activateAimedInteractable(camera.position, _aimDirection);
    if (acted && rig) rig.used += 1;
    return acted || clockIn();
  }, [camera, rig]);

  // A player who looks with the captured mouse has it back from a click on the
  // floor. One who chose the drag controls is never captured by a click.
  const capturedOnce = useRef(false);
  const handleLockRef = useRef<() => void>(() => undefined);
  const clickWorld = useCallback((): boolean => {
    const recapture = () =>
      capturedOnce.current &&
      claimMouse(gl.domElement, () => {
        useUIStore.setState({ fpsDragLook: false });
        handleLockRef.current();
      });
    // From a seat the first click is only for the mouse: it never steps down.
    if (capturedOnce.current && carriedOnWalk()) return recapture();
    return interact() || recapture();
  }, [gl.domElement, interact]);

  const handleBlur = useCallback(() => {
    pressedKeys.clear();
    jumpRequested.current = false;
    resetManualForkliftInput();
    rig?.halt();
  }, [rig]);
  const dragLook = useDragLook(
    gl.domElement,
    camera,
    MOUSE_SENSITIVITY,
    clickWorld,
    handleBlur,
    lessonOpen
  );
  useCapturedLook(camera, isLocked, MOUSE_SENSITIVITY);
  // Drag look can begin while the mouse is still captured (E at an incident's
  // beacon). The library drops its unlock listener as it is disabled, so
  // handleUnlock never hears of it. Working if the freed cursor crosses the
  // screen without turning the view, and no held key walks on.
  useEffect(() => {
    if (!dragLook || !isLocked.current) return;
    isLocked.current = false;
    handleBlur();
  }, [dragLook, handleBlur]);
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (
        inspectingOnFoot() ||
        (!isLocked.current && (!useUIStore.getState().fpsDragLook || lessonOpen()))
      )
        return;
      if (e.repeat && !pressedKeys.has(e.code)) return;
      const plain =
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.defaultPrevented &&
        !e.isComposing &&
        !isNavigationBlockedTarget(e.target, e.code === 'Space' ? undefined : e.code);
      // E boards the forklift in reach, or leaves the one being driven. F is
      // left to the fullscreen shortcut (useKeyboardShortcuts) everywhere.
      if (plain && !e.repeat && e.code === 'KeyE') {
        e.preventDefault();
        interact();
        return;
      }
      // Space jumps (the forklift stop moved to X). Held Space does not bounce.
      if (plain && e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat && !useWheelchairMode.getState().enabled) jumpRequested.current = true;
        return;
      }
      // R raises the forks from the cab (E is the activation key there too).
      if (plain && e.code === 'KeyR') {
        e.preventDefault();
        pressedKeys.add(e.code);
        return;
      }
      if (shouldHandleNavigationKey(e)) {
        pressedKeys.add(e.code);
        if (shouldPreventNavigationDefault(e.code)) e.preventDefault();
      }
    },
    [interact]
  );

  // A left click while the mouse is captured is the activation too.
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (inspectingOnFoot() || e.button !== 0 || !isLocked.current || !document.pointerLockElement)
        return;
      if (interact()) e.preventDefault();
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [interact]);

  const handleKeyUp = useCallback((e: KeyboardEvent) => {
    releaseNavigationKey(pressedKeys, e);
  }, []);

  const handleVisibilityChange = useCallback(() => {
    if (document.hidden) handleBlur();
  }, [handleBlur]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      pressedKeys.clear();
      useForkliftDriveStore.getState().exit();
      useForkliftDriveStore.getState().setInReach(null);
      clearAimedInteractable();
    };
  }, [handleKeyDown, handleKeyUp, handleBlur, handleVisibilityChange]);

  // Scene targets (residents, the farm lessons) and the published pose live
  // only while first person is mounted.
  useEffect(
    () => () => {
      unlinkSceneInteractables();
      clearFirstPersonPose();
    },
    []
  );

  const releasedForLesson = useWalkLesson(gl.domElement, isLocked, handleBlur);

  // Collision detection
  const checkCollision = useCallback(
    (x: number, z: number) =>
      collides(x, z) || walksIntoForklift(x, z, camera.position.x, camera.position.z),
    [camera]
  );

  const currentHeight = useRef(PLAYER_HEIGHT);
  // The forklift last driven, until the player is back on their feet.
  const seatedInRef = useRef<string | null>(null);
  const isClimbing = useRef(false);
  // The silo whose ladder top the body is on, while its card shows.
  const siloAtTop = useRef<string | null>(null);

  // Movement update
  const walkFrame = (delta: number) => {
    if (inspectingOnFoot()) return;
    if (spawnAtHome(camera, PLAYER_HEIGHT, previousSegments.current)) {
      currentHeight.current = camera.position.y;
      verticalSpeed.current = 0;
      velocity.current.setScalar(0);
      jumpRequested.current = false;
      isClimbing.current = false;
    }
    if (galleryStair.setDown) {
      // A chair on the stair is put on a floor: stay there, don't fall from the old height.
      galleryStair.setDown = false;
      currentHeight.current = camera.position.y;
      verticalSpeed.current = 0;
    }
    linkSceneInteractables(scene);
    const freeLook = dragLook && !lessonOpen();
    if (freeLook) stepArrowLook(camera, pressedKeys, delta);
    const riding =
      carryPassenger(camera, PLAYER_HEIGHT) ||
      galleryLift.carry(camera, PLAYER_HEIGHT, delta, !!useForkliftDriveStore.getState().drivenId);
    noteStanding(camera);
    writeFirstPersonPose(
      camera.position.x,
      camera.position.z,
      _yaw.setFromQuaternion(camera.quaternion).y
    );
    if (riding || galleryLift.upstairs) {
      if (!riding && (isLocked.current || freeLook)) {
        const input = getNavigationIntent(pressedKeys, !dragLook);
        const dt = clampNavigationDelta(delta);
        if (rig) rig.walkUpstairs(camera, input.strafe, input.forward, input.sprint, dt);
        // ART H2: goes when H2 is on for good
        else galleryLift.walk(camera, input.strafe, input.forward, input.sprint, dt);
      }
      useForkliftDriveStore.getState().setInReach(null);
      jumpRequested.current = false;
      verticalSpeed.current = 0;
      velocity.current.setScalar(0);
      currentHeight.current = camera.position.y;
      if (!riding && (isLocked.current || freeLook)) {
        camera.getWorldDirection(_aimDirection);
        updateAimedInteractable(camera.position, _aimDirection);
      } else clearAimedInteractable();
      return;
    }
    // Room for the people walking by, whether or not the mouse is held.
    if (
      !useForkliftDriveStore.getState().drivenId &&
      !seatedInRef.current &&
      company.stand(
        scene,
        camera.position,
        PLAYER_HEIGHT,
        chair,
        previousSegments.current,
        clampNavigationDelta(delta),
        verticalSpeed.current === 0 && !isClimbing.current
      )
    )
      currentHeight.current = camera.position.y;
    if (!isLocked.current && !freeLook) return;
    const movementDelta = clampNavigationDelta(delta);
    const keyboardIntent = getNavigationIntent(pressedKeys, !dragLook);

    // In a forklift's seat the keys are its controls and the forklift carries
    // the camera (ForkliftSystem): W/S drive, A/D steer, R/Q raise and lower.
    const drivenId = useForkliftDriveStore.getState().drivenId;
    if (drivenId) {
      seatedInRef.current = drivenId;
      jumpRequested.current = false;
      manualForkliftInput.throttle = keyboardIntent.forward;
      manualForkliftInput.steer = keyboardIntent.strafe;
      manualForkliftInput.lift = Number(pressedKeys.has('KeyR')) - Number(pressedKeys.has('KeyQ'));
      return;
    }
    if (seatedInRef.current) {
      // Out of the seat without E (a save restored, the forklift gone): onto
      // the ground beside it, or beneath the eye where it no longer stands.
      currentHeight.current = exitForklift(camera, seatedInRef.current);
      seatedInRef.current = null;
    }
    publishForkliftInReach(
      camera.position.x,
      camera.position.y,
      camera.position.z,
      getTerrainGridSegments(useGraphicsStore.getState().graphics.quality)
    );
    // What the view ray is on, for the crosshair prompt (the school bell).
    camera.getWorldDirection(_aimDirection);
    updateAimedInteractable(camera.position, _aimDirection);

    // Get movement input
    direction.current.set(keyboardIntent.strafe, 0, -keyboardIntent.forward);

    // Normalize diagonal movement
    if (direction.current.length() > 0) {
      direction.current.normalize();
    }

    // A person's pace in the hall, a jog and a run outside it (D16).
    const speed = Math.min(
      chair ? (keyboardIntent.sprint ? 2.7 : 1.4) : Infinity,
      walkingPace(camera.position.x, camera.position.z, keyboardIntent.sprint)
    );

    // On a ladder Q descends (E is the activation key, so it no longer climbs;
    // W/S do). Held apart from the horizontal direction so a diagonal walk does
    // not dilute the climb rate when both are pressed.
    const verticalInput = keyboardIntent.vertical;

    // Calculate world-space movement based on camera direction
    const forward = forwardRef.current.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const right = rightRef.current.set(1, 0, 0).applyQuaternion(camera.quaternion);

    // Keep movement horizontal (no flying) unless climbing
    forward.y = 0;
    right.y = 0;
    forward.normalize();
    right.normalize();

    // Check ladder status
    const ladder = siloLadderAt(camera.position.x, camera.position.z);
    const ladderMaxHeight = chair ? null : (ladder?.height ?? null);

    // Enter/Exit climbing mode
    if (ladderMaxHeight !== null) {
      isClimbing.current = true;
    } else {
      isClimbing.current = false;
    }

    // Calculate desired movement
    velocity.current.set(0, 0, 0);

    if (isClimbing.current && ladderMaxHeight !== null) {
      // CLIMBING PHYSICS: W/S moves Up/Down
      const climbSpeed = LADDER_CLIMB_SPEED;
      jumpRequested.current = false;
      verticalSpeed.current = 0;

      if (rig)
        velocity.current.y = rig.easeClimb(
          (keyboardIntent.forward + verticalInput) * climbSpeed,
          movementDelta
        );
      else {
        // ART H2: goes when H2 is on for good
        velocity.current.y += keyboardIntent.forward * climbSpeed * movementDelta;
        // Q climbs down the ladder too.
        velocity.current.y += verticalInput * climbSpeed * movementDelta;
      }

      // Allow some horizontal movement to guide onto/off ladder
      velocity.current.addScaledVector(right, direction.current.x * speed * 0.5 * movementDelta);
      velocity.current.addScaledVector(forward, -direction.current.z * speed * 0.5 * movementDelta);

      // Update height
      currentHeight.current += velocity.current.y;

      // Clamp height
      if (currentHeight.current < PLAYER_HEIGHT) currentHeight.current = PLAYER_HEIGHT;
      if (currentHeight.current > ladderMaxHeight) currentHeight.current = ladderMaxHeight;

      const newX = camera.position.x + velocity.current.x;
      const newZ = camera.position.z + velocity.current.z;

      // Simple collision for ladder (don't walk through silo wall)
      if (!checkCollision(newX, camera.position.z)) camera.position.x = newX;
      if (!checkCollision(camera.position.x, newZ)) camera.position.z = newZ;

      camera.position.y = currentHeight.current;
      velocity.current.y = 0; // Reset vertical velocity accumulation for next frame logic
      updateSiloCard(
        siloAtTop,
        ladder && currentHeight.current >= ladder.height - LADDER_TOP_TOLERANCE
          ? ladder.siloId
          : null
      );
    } else {
      updateSiloCard(siloAtTop, chair ? (ladder?.siloId ?? null) : null);
      // WALKING PHYSICS
      const terrainSegments = getTerrainGridSegments(useGraphicsStore.getState().graphics.quality);
      const previousFloor =
        PLAYER_HEIGHT +
        sampleWalkingGroundHeight(camera.position.x, camera.position.z, previousSegments.current);
      const walkingOnGround = currentHeight.current <= previousFloor + 0.05;
      if (walkingOnGround && terrainSegments !== previousSegments.current) {
        // A different terrain mesh can close the only gentle slope off a bank.
        if (chair) {
          const [x, z] = findFreeSpawn(camera.position.x, camera.position.z);
          camera.position.x = x;
          camera.position.z = z;
        }
        currentHeight.current =
          PLAYER_HEIGHT +
          sampleWalkingGroundHeight(camera.position.x, camera.position.z, terrainSegments);
        camera.position.y = currentHeight.current;
      }
      previousSegments.current = terrainSegments;
      velocity.current.addScaledVector(forward, -direction.current.z * speed * movementDelta);
      velocity.current.addScaledVector(right, direction.current.x * speed * movementDelta);
      if (rig)
        rig.ease(
          camera.position,
          velocity.current,
          movementDelta,
          terrainSegments,
          PLAYER_HEIGHT,
          chair,
          company
        );
      // ART H2: goes when H2 is on for good
      else company.bend(camera.position, velocity.current, movementDelta);

      // A jump keeps the walker's ground rules (no stepping onto water), and
      // its raised feet let it hop onto a ledge a plain step could not climb.
      moveWalkingPosition(
        camera.position,
        velocity.current.x,
        velocity.current.z,
        terrainSegments,
        true,
        PLAYER_HEIGHT,
        checkCollision,
        chair ? 1.48 : 1.8,
        chair
      );

      const floorHeight =
        PLAYER_HEIGHT +
        sampleWalkingGroundHeight(camera.position.x, camera.position.z, terrainSegments);

      // Space takes off from the ground. On the ground the eye stays glued to
      // the mesh (stairs and slopes, as before); only a jump, or an eye left
      // above the ground (a ladder top, a cab), falls under gravity.
      if (!chair && jumpRequested.current) {
        jumpRequested.current = false;
        if (walkingOnGround && verticalSpeed.current === 0) verticalSpeed.current = JUMP_SPEED;
      }
      if (verticalSpeed.current === 0 && walkingOnGround) {
        currentHeight.current = floorHeight;
      } else {
        verticalSpeed.current -= JUMP_GRAVITY * movementDelta;
        const nextHeight = Math.min(
          currentHeight.current + verticalSpeed.current * movementDelta,
          MAX_FREE_HEIGHT
        );
        // Roofs and shelters stop the rise, as they stopped the old fly key.
        const clamped =
          PLAYER_HEIGHT +
          clampShelterVerticalMovement(
            camera.position.x,
            camera.position.z,
            currentHeight.current - PLAYER_HEIGHT,
            nextHeight - PLAYER_HEIGHT
          );
        if (clamped < nextHeight && verticalSpeed.current > 0) verticalSpeed.current = 0;
        currentHeight.current = clamped;
      }

      // Landing: walking follows the actual mesh.
      if (currentHeight.current <= floorHeight) {
        currentHeight.current = floorHeight;
        verticalSpeed.current = 0;
      }
      camera.position.y = currentHeight.current;
    }
  };
  useFrame((_, delta) => {
    rig?.begin(camera);
    walkFrame(delta);
    rig?.end(
      camera,
      delta,
      PLAYER_HEIGHT,
      chair,
      previousSegments.current,
      verticalSpeed.current === 0,
      isClimbing.current
    );
  });

  // Handle lock state changes
  const handleLock = useCallback(() => {
    if (useUIStore.getState().fpsDragLook) return;
    isLocked.current = true;
    capturedOnce.current = true;
    releasedForLesson.current = null;
    onLockChange?.(true);
  }, [onLockChange, releasedForLesson]);
  handleLockRef.current = handleLock;

  const handleUnlock = useCallback(() => {
    if (useUIStore.getState().fpsDragLook) return;
    isLocked.current = false;
    handleBlur();
    clearAimedInteractable();
    // Escape, or the window losing focus, frees the mouse and nothing else: the
    // player stays where they are, seat included, with the drag controls. A
    // lesson borrows the mouse instead, and gives it back when its card closes.
    if (!releasedForLesson.current && useUIStore.getState().fpsMode) {
      noteMouseFreed();
      useUIStore.setState({ fpsDragLook: true });
    }
    onLockChange?.(false);
  }, [handleBlur, onLockChange, releasedForLesson]);

  const controls = (
    <PointerLockControls
      ref={controlsRef}
      enabled={!dragLook}
      domElement={gl.domElement}
      // The instructions own handled native admission. Keep Drei's lock
      // listeners, with no automatic document/canvas requests. Its mouse look
      // is off: useCapturedLook turns the view at the player's speed.
      selector=":not(*)"
      pointerSpeed={0}
      onLock={handleLock}
      onUnlock={handleUnlock}
    />
  );
  return rig ? (
    <>
      {controls}
      <OnFoot rig={rig} chair={chair} />
    </>
  ) : (
    controls
  );
};

// Crosshair overlay for FPS mode
export const FPSCrosshair: React.FC<{ touch?: boolean }> = ({ touch = false }) => {
  const fpsMode = useUIStore((state) => state.fpsMode);
  const mapOpen = useUIStore((state) => state.showMiniMap);
  const drivenId = useForkliftDriveStore((state) => state.drivenId);
  const inReachId = useForkliftDriveStore((state) => state.inReachId);
  const aimedPrompt = useAimedInteractableStore((state) => state.prompt);
  const aimedName = useAimedInteractableStore((state) => state.name);
  const greeting = useWorldCardStore((s) => s.card?.kind === 'resident');
  const reading = useProcessReadout((s) => s.display !== null);
  const workOffer = useForkliftDriveStore((state) => state.workOffer);
  const workRefusal = useForkliftDriveStore((state) => state.workRefusal);
  const driverHold = useForkliftDriveStore((state) => state.driverHold);
  const refusedId = useForkliftDriveStore((state) => state.refusedId);
  const boardingRefusal = useForkliftDriveStore((state) => state.refusal);
  const t = useT(forkliftPromptMessages);
  const bus = useRoutePrompt((s) => s.label);
  const lift = useLiftPrompt((s) => s.label);
  const route = lift ?? bus;
  const tRoute = useT(routeMessages);
  const pace = useT(paceMessages);
  // Route 42 follows the shift clock. The gallery lift runs on navigation
  // time, so a paused shift must never mask its controls.
  const busHold = useGameSimulationStore((s) => {
    if (!bus || lift) return null;
    if (s.emergencyDrillMode) return 'busDrill';
    if (s.emergencyActive) return 'busStopped';
    if (s.timeOfDayHeld) return 'busClockHeld';
    return selectClockHolder(s);
  });
  const holdText =
    busHold === 'busDrill' || busHold === 'busStopped' || busHold === 'busClockHeld'
      ? tRoute(busHold)
      : touch && isPlayerHold(busHold)
        ? tRoute('busPausedTouch')
        : busHold && pace(`heldBy_${busHold}`);
  const tWork = useT(forkliftWorkMessages);
  const tHold = useT(driverHoldMessages);
  const tRefusal = useT(boardingRefusalMessages);
  const tInteract = useT(interactPromptMessages);
  // A phone sheet is read, not walked through: the dot drew over its tabs.
  const sheetOpen = useMobileControlStore((state) => state.mobilePanelVisible);

  if (!fpsMode || (touch && sheetOpen)) return null;

  // A touch player has buttons for this (MobileControlsOverlay), not an E key.
  const promptId = touch ? null : (drivenId ?? inReachId ?? aimedPrompt);
  const prompt = drivenId
    ? workOffer
      ? tWork(workOffer)
      : t('leave')
    : inReachId
      ? t('drive', { tag: FORKLIFT_FLEET_TAGS[inReachId] ?? inReachId })
      : aimedPrompt
        ? tInteract(aimedPrompt, { name: aimedName })
        : null;

  return (
    <div className="fixed inset-0 pointer-events-none z-50 flex items-center justify-center">
      {/* Keep the precision mark on instruments. Don't put it over someone's eyes. */}
      {(route || drivenId || inReachId || aimedPrompt !== 'greet') && (
        <div
          aria-hidden="true"
          className={`size-1.5 rounded-full bg-white/80 ring-1 ring-black/70 ${promptId || route ? 'outline outline-2 outline-offset-4 outline-amber-200' : ''}`}
        />
      )}
      <WorldCard />
      {!route &&
        !drivenId &&
        !inReachId &&
        (!aimedPrompt || aimedPrompt === 'inspectMachine' || aimedPrompt === 'controlRoom') && (
          <ProcessReadout />
        )}
      {route && (
        <div
          role="status"
          className={`absolute rounded-2xl bg-emerald-950/95 text-white shadow-lg ring-1 ring-amber-200/50 ${
            mapOpen
              ? 'right-3 top-[max(4.75rem,env(safe-area-inset-top))] max-w-[min(24rem,46vw-2rem)] landscape:left-[calc(50%+0.75rem)] landscape:right-auto landscape:max-w-[min(24rem,50vw-8rem)]'
              : 'top-[25%] max-w-[92vw]'
          }`}
        >
          {holdText && <p className="max-w-sm px-4 py-3 text-sm text-amber-200">{holdText}</p>}
          {route === 'waiting' ||
          route === 'callMill' ||
          route === 'callMeadow' ||
          route === 'liftUp' ||
          route === 'liftDown' ? (
            <button
              type="button"
              onClick={lift ? requestGallery : requestRoute}
              className="pointer-events-auto flex min-h-12 items-center gap-3 px-4 py-2 text-sm font-medium"
            >
              {!touch && (
                <kbd className="rounded bg-amber-200 px-2 py-1 font-mono text-emerald-950">E</kbd>
              )}
              {route === 'waiting' && holdText ? tRoute('cancel') : tRoute(route)}
            </button>
          ) : holdText ? null : (
            <p className="px-4 py-3 text-sm">{tRoute(route)}</p>
          )}
        </div>
      )}
      {!route && promptId && prompt && !(greeting && promptId === 'greet') && (
        <div
          data-testid="forklift-drive-prompt"
          className={`absolute top-1/2 left-1/2 flex w-max max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-lg bg-slate-900/80 px-3 py-1.5 text-sm text-white ${
            reading &&
            (aimedPrompt === 'inspectMachine' || aimedPrompt === 'controlRoom') &&
            !drivenId &&
            !inReachId
              ? 'translate-y-[14vh]'
              : 'translate-y-[min(24vh,13rem)]'
          }`}
        >
          <kbd className="px-2 py-0.5 bg-slate-700 rounded font-mono">E</kbd>
          {promptId === 'greet' && <Hand size={16} className="text-amber-200" aria-hidden="true" />}
          <span>{prompt}</span>
        </div>
      )}
      {drivenId && workRefusal && (
        <div
          role="alert"
          data-testid="forklift-work-refusal"
          className="absolute top-1/2 left-1/2 -translate-x-1/2 translate-y-20 rounded-lg bg-amber-900/85 px-3 py-1.5 text-sm text-amber-100"
        >
          {tWork(workRefusal)}
        </div>
      )}
      {drivenId && !workRefusal && driverHold && (
        <div
          role="status"
          data-testid="forklift-driver-hold"
          className="absolute top-1/2 left-1/2 w-max max-w-[92vw] -translate-x-1/2 translate-y-20 rounded-lg bg-slate-900/80 px-3 py-1.5 text-sm text-white"
        >
          {tHold(driverHold)}
        </div>
      )}
      {!touch && !route && !promptId && !greeting && !reading && refusedId && boardingRefusal && (
        <div
          role="status"
          data-testid="forklift-boarding-refusal"
          className="absolute top-1/2 left-1/2 w-max max-w-[92vw] -translate-x-1/2 translate-y-[min(24vh,13rem)] rounded-lg bg-slate-900/80 px-3 py-1.5 text-sm text-white"
        >
          {tRefusal(boardingRefusal, { tag: FORKLIFT_FLEET_TAGS[refusedId] ?? refusedId })}
        </div>
      )}
    </div>
  );
};

// FPS mode instructions overlay
const leaveWalk = () => useUIStore.getState().setFpsMode(false);

export const FPSInstructions: React.FC<{ visible: boolean }> = ({ visible: requested }) => {
  const t = useT(fpsInstructionsMessages);
  const keys = useT(walkKeyMessages);
  const chair = useWheelchairMode((s) => s.enabled);
  const dragLook = useUIStore((s) => s.fpsDragLook);
  const visible = requested && !dragLook;
  const [captureFailed, setCaptureFailed] = React.useState(false);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const dragButton = useRef<HTMLButtonElement>(null);
  const captureButton = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const attempt = useRef(0);
  useFocusTrap(surfaceRef as React.RefObject<HTMLElement>, visible, leaveWalk);

  const offerDrag = useCallback(() => {
    pending.current = false;
    setCaptureFailed(true);
    // Enter should take the player into the mill, not ask for permission
    // all over again. Leave focus alone if they have tabbed on to Close.
    if (
      document.activeElement === captureButton.current ||
      document.activeElement === document.body
    )
      dragButton.current?.focus();
  }, []);

  useEffect(() => {
    attempt.current += 1;
    pending.current = false;
    setCaptureFailed(false);
    if (!visible) {
      // The focus trap restores the opener. A dock button would then take
      // Space and arrow keys away from the walk it just started.
      const canvas = document.querySelector<HTMLCanvasElement>(
        'canvas[data-millos-fps-entry="true"]'
      );
      if (canvas && (dragLook || document.pointerLockElement === canvas)) {
        const previous = canvas.getAttribute('tabindex');
        canvas.tabIndex = -1;
        canvas.focus({ preventScroll: true });
        return () => {
          if (previous === null) canvas.removeAttribute('tabindex');
          else canvas.setAttribute('tabindex', previous);
        };
      }
      return;
    }
    const onError = () => {
      if (!pending.current || !surfaceRef.current?.isConnected) return;
      offerDrag();
    };
    const onChange = () => {
      pending.current = false;
    };
    document.addEventListener('pointerlockerror', onError);
    document.addEventListener('pointerlockchange', onChange);
    return () => {
      attempt.current += 1;
      pending.current = false;
      document.removeEventListener('pointerlockerror', onError);
      document.removeEventListener('pointerlockchange', onChange);
    };
  }, [visible, dragLook, offerDrag]);

  const requestCapture = () => {
    if (pending.current) return;
    const canvas = document.querySelector<HTMLCanvasElement>(
      'canvas[data-millos-fps-entry="true"]'
    );
    const surface = surfaceRef.current;
    const id = ++attempt.current;
    setCaptureFailed(false);
    if (!canvas?.requestPointerLock || !surface) return offerDrag();
    const reportFailure = () => {
      if (id !== attempt.current || surfaceRef.current !== surface || !surface.isConnected) return;
      offerDrag();
    };
    pending.current = true;
    try {
      const request: Promise<void> | void = canvas.requestPointerLock();
      // Some hosts reject the promise without delivering pointerlockerror.
      // A stale promise must never settle a newer attempt.
      if (request)
        void request
          .then(() => {
            const { fpsMode, fpsDragLook } = useUIStore.getState();
            if ((!fpsMode || fpsDragLook) && document.pointerLockElement === canvas)
              document.exitPointerLock();
          })
          .catch(reportFailure);
    } catch {
      reportFailure();
    }
  };

  if (!visible) return null;

  const row = (caps: string[], label: string, testId?: string) => (
    <div
      data-testid={testId}
      className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3 py-2"
    >
      <dt className="flex flex-wrap gap-1">
        {caps.map((key) => (
          <kbd
            key={key}
            className="rounded border border-slate-500/60 bg-slate-800 px-1.5 py-0.5 text-center font-mono text-xs text-white"
          >
            {key}
          </kbd>
        ))}
      </dt>
      <dd className="text-sm leading-snug text-slate-200">{label}</dd>
    </div>
  );

  return (
    <div
      ref={surfaceRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="fps-entry-title"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) {
          e.preventDefault();
          leaveWalk();
        }
      }}
      onClick={(e) => {
        if (
          e.target === e.currentTarget ||
          (e.target instanceof Element && e.target.closest('#fps-entry-title'))
        )
          requestCapture();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 pointer-events-auto"
    >
      <div className="millos-glass millos-glass-thick relative max-h-full w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl p-4 sm:p-6">
        <h2
          id="fps-entry-title"
          className="flex min-h-11 items-center pr-12 text-xl font-bold text-white"
        >
          {t('heading')}
        </h2>
        {captureFailed && (
          <p role="alert" className="my-2 text-sm text-amber-200">
            {t('captureFailed')}
          </p>
        )}
        <div className="my-3 grid gap-2 sm:grid-cols-2">
          <button
            ref={dragButton}
            type="button"
            onClick={() => useUIStore.setState({ fpsDragLook: true })}
            className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-cyan-200 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
          >
            <Hand size={18} className="shrink-0" aria-hidden="true" />
            {t('drag')}
          </button>
          <button
            ref={captureButton}
            type="button"
            onClick={requestCapture}
            className="flex min-h-12 items-center justify-center gap-2 rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
          >
            <Mouse size={18} className="shrink-0" aria-hidden="true" />
            {t(captureFailed ? 'retryCapture' : 'capture')}
          </button>
        </div>
        <button
          type="button"
          aria-label={t('returnToOverview')}
          onClick={leaveWalk}
          className="absolute right-4 top-4 grid size-11 place-items-center rounded-lg text-slate-200 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-cyan-300 sm:right-6 sm:top-6"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <dl className="divide-y divide-slate-500/25">
          {row(['W', 'A', 'S', 'D'], t('moveAround'))}
          {row([t('mouse')], t('lookAround'))}
          {row(['Shift'], t(chair ? 'faster' : 'sprint'))}
          {row([t(chair ? 'chair' : 'keySpace')], t(chair ? 'chairSiloAction' : 'jump'))}
          {row(['E', t('keyClick')], keys('act'))}
          {row(['G'], keys('map'))}
          {row([','], keys('fleetMap'))}
          {row(['9'], keys('picture'))}
          {row(['R', 'Q'], t('forks'), 'fps-help-forks')}
          {row(['X'], t('forkliftStop'), 'fps-help-forklift-stop')}
          {row(['Esc'], keys('freeMouse'))}
          {row(['V'], t('exitFirstPerson'))}
        </dl>
        {artOn('H2') && <StepRhythmSwitch />}
      </div>
    </div>
  );
};

export default FirstPersonController;
