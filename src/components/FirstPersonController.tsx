import { carryPassenger, leaveRoute, requestRoute, useRoutePrompt } from '../stores/route42Ride';
import { galleryLift, requestGallery, useLiftPrompt } from '../stores/galleryLift';
import { routeMessages } from './FirstPersonController.messages';
import { SEATED_EYE, useWheelchairMode } from '../stores/wheelchairMode';
import React, { useRef, useEffect, useCallback } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { PointerLockControls } from '@react-three/drei';
import * as THREE from 'three';
import { clampShelterVerticalMovement } from '../constants/publicRealmLayout';
import { clampWalkingSpawn } from '../utils/castleNavigation';
import {
  chairSpawnClear,
  sampleWalkingGroundHeight,
  moveWalkingPosition,
} from '../utils/stepFreeNavigation';
import { findFreeWalkingSpawn, walkingCollides } from '../utils/firstPersonSpawn';
import { getTerrainGridSegments } from './terrain/terrainTypes';
import { useGraphicsStore } from '../stores/graphicsStore';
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
  shouldHandleNavigationKey,
  shouldPreventNavigationDefault,
} from '../utils/cameraNavigation';
import {
  FORKLIFT_FLEET_TAGS,
  manualForkliftInput,
  resetManualForkliftInput,
  useForkliftDriveStore,
} from '../stores/forkliftDriveStore';
import { forkliftInReach, forkliftStepDownPoint } from '../utils/forkliftBoarding';
import { forkliftWorkMessages } from '../stores/forkliftDriveStore.messages';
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
import { ProcessReadout } from './infrastructure/ProcessReadout';
import { updateSiloCard } from './worldCard/worldCardStore';
import { useWindmillLearningStore } from '../stores/windmillLearningStore';
import { useProcessInspectionStore } from '../stores/processInspectionStore';

/** View direction scratch for the activation's aim test (no per-frame allocation). */
const _aimDirection = new THREE.Vector3();
/** Yaw scratch for the published pose (the mini-map). */
const _yaw = new THREE.Euler(0, 0, 0, 'YXZ');

/** True while a farm lesson card (windmill or henhouse) is open. */
const lessonOpen = (): boolean =>
  useWindmillLearningStore.getState().open || useProcessInspectionStore.getState().active !== null;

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
    useWheelchairMode.getState().enabled ? chairSpawnClear : undefined
  );

// Track pressed keys
const pressedKeys = new Set<string>();

/** Step down on the driver's (left) side of the forklift, on the nearest free ground. */
const exitForklift = (camera: THREE.Camera, id: string): number | null => {
  const point = forkliftStepDownPoint(id);
  if (!point) return null;
  const [x, z] = findFreeSpawn(point[0], point[1]);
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

  // Set initial position and FOV for FPS mode
  useEffect(() => {
    // Remember the orbit pose so leaving first-person returns to the same view
    // rather than a fixed FOV at eye level.
    const prevFov = camera instanceof THREE.PerspectiveCamera ? camera.fov : null;
    const prevPosition = camera.position.clone();

    // Spawn at current camera XZ position, projected to ground level
    // Preserve valid castle access; unrelated exterior cameras retain valley bounds.
    const currentX = camera.position.x;
    const currentZ = camera.position.z;
    let [spawnX, spawnZ] = clampWalkingSpawn(currentX, currentZ, PLAYER_RADIUS);
    [spawnX, spawnZ] = findFreeSpawn(spawnX, spawnZ);

    const groundY = sampleWalkingGroundHeight(
      spawnX,
      spawnZ,
      getTerrainGridSegments(useGraphicsStore.getState().graphics.quality)
    );
    camera.position.set(spawnX, PLAYER_HEIGHT + groundY, spawnZ);
    currentHeight.current = camera.position.y;
    verticalSpeed.current = 0;
    jumpRequested.current = false;
    camera.lookAt(0, PLAYER_HEIGHT, 0);

    // Set wide FOV for FPS mode
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = FPS_FOV;
      camera.updateProjectionMatrix();
    }

    // Restore the orbit pose and release pointer lock when unmounting (exiting FPS mode)
    return () => {
      leaveRoute();
      galleryLift.reset();
      camera.position.copy(prevPosition);
      if (camera instanceof THREE.PerspectiveCamera && prevFov !== null) {
        camera.fov = prevFov;
        camera.updateProjectionMatrix();
      }
      // Release pointer lock when exiting FPS mode
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    };
  }, [camera, PLAYER_HEIGHT]);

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
   * otherwise use what the player is looking at (the school bell). Forklifts
   * keep precedence. E and a left click do it; F is only fullscreen (Nell,
   * 2026-11-07). True when it acted.
   */
  const interact = useCallback((): boolean => {
    if (requestRoute() || requestGallery()) return true;
    const drive = useForkliftDriveStore.getState();
    if (drive.drivenId) {
      // At a station, E picks or drops (the store says when it used the press).
      if (drive.requestWork()) return true;
      const height = exitForklift(camera, drive.drivenId);
      if (height !== null) currentHeight.current = height;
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
    return activateAimedInteractable(camera.position, _aimDirection);
  }, [camera]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const plain = isLocked.current && !e.ctrlKey && !e.metaKey && !e.altKey;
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
      if (e.button !== 0 || !isLocked.current || !document.pointerLockElement) return;
      if (interact()) e.preventDefault();
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [interact]);

  const handleKeyUp = useCallback((e: KeyboardEvent) => {
    pressedKeys.delete(e.code);
  }, []);

  const handleBlur = useCallback(() => {
    pressedKeys.clear();
  }, []);
  const handleVisibilityChange = useCallback(() => {
    if (document.hidden) pressedKeys.clear();
  }, []);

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

  /**
   * A farm lesson is a card in the Overview panel, answered with the mouse.
   * Opening one from first person releases the mouse without leaving first
   * person; closing it takes the mouse back (inside the close click, which
   * the browser requires), or leaves first person if that is refused.
   */
  const releasedForLesson = useRef(false);
  useEffect(() => {
    let wasOpen = lessonOpen();
    // Taking the mouse back failed: leave first person rather than strand a dead view.
    const leave = () => {
      if (!releasedForLesson.current) return;
      releasedForLesson.current = false;
      useUIStore.getState().setFpsMode(false);
    };
    const onLessonChange = () => {
      const open = lessonOpen();
      const opened = open && !wasOpen;
      const closed = !open && wasOpen;
      wasOpen = open;
      if (opened && isLocked.current && document.pointerLockElement) {
        releasedForLesson.current = true;
        document.exitPointerLock();
      } else if (closed && releasedForLesson.current && !isLocked.current) {
        try {
          const request: Promise<void> | void = gl.domElement.requestPointerLock?.();
          if (request) void request.catch(leave);
          else if (!gl.domElement.requestPointerLock) leave();
        } catch {
          leave();
        }
      }
    };
    // Browsers whose request returns nothing report a refusal as this event.
    const onLockError = () => {
      if (!lessonOpen()) leave();
    };
    const offWindmill = useWindmillLearningStore.subscribe(onLessonChange);
    const offInspection = useProcessInspectionStore.subscribe(onLessonChange);
    document.addEventListener('pointerlockerror', onLockError);
    return () => {
      offWindmill();
      offInspection();
      document.removeEventListener('pointerlockerror', onLockError);
    };
  }, [gl]);

  // Collision detection
  const checkCollision = collides;

  const currentHeight = useRef(PLAYER_HEIGHT);
  // The forklift last driven, until the player is back on their feet.
  const seatedInRef = useRef<string | null>(null);
  const isClimbing = useRef(false);
  // The silo whose ladder top the body is on, while its card shows.
  const siloAtTop = useRef<string | null>(null);

  // Movement update
  useFrame((_, delta) => {
    linkSceneInteractables(scene);
    const riding =
      carryPassenger(camera, PLAYER_HEIGHT) ||
      galleryLift.carry(camera, PLAYER_HEIGHT, delta, !!useForkliftDriveStore.getState().drivenId);
    writeFirstPersonPose(
      camera.position.x,
      camera.position.z,
      _yaw.setFromQuaternion(camera.quaternion).y
    );
    if (riding || galleryLift.upstairs) {
      if (!riding && isLocked.current) {
        const input = getNavigationIntent(pressedKeys);
        galleryLift.walk(
          camera,
          input.strafe,
          input.forward,
          input.sprint,
          clampNavigationDelta(delta)
        );
      }
      useForkliftDriveStore.getState().setInReach(null);
      jumpRequested.current = false;
      verticalSpeed.current = 0;
      velocity.current.setScalar(0);
      currentHeight.current = camera.position.y;
      clearAimedInteractable();
      return;
    }
    if (!isLocked.current) return;
    const movementDelta = clampNavigationDelta(delta);
    const keyboardIntent = getNavigationIntent(pressedKeys);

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
      const height = exitForklift(camera, seatedInRef.current);
      if (height === null) {
        const [x, z] = findFreeSpawn(camera.position.x, camera.position.z);
        currentHeight.current =
          PLAYER_HEIGHT +
          sampleWalkingGroundHeight(
            x,
            z,
            getTerrainGridSegments(useGraphicsStore.getState().graphics.quality)
          );
        camera.position.set(x, currentHeight.current, z);
      } else currentHeight.current = height;
      seatedInRef.current = null;
    }
    useForkliftDriveStore
      .getState()
      .setInReach(
        forkliftInReach(
          camera.position.x,
          camera.position.y,
          camera.position.z,
          getTerrainGridSegments(useGraphicsStore.getState().graphics.quality)
        )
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

      velocity.current.y += keyboardIntent.forward * climbSpeed * movementDelta;
      // Q climbs down the ladder too.
      velocity.current.y += verticalInput * climbSpeed * movementDelta;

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
        currentHeight.current =
          PLAYER_HEIGHT +
          sampleWalkingGroundHeight(camera.position.x, camera.position.z, terrainSegments);
        camera.position.y = currentHeight.current;
      }
      previousSegments.current = terrainSegments;
      velocity.current.addScaledVector(forward, -direction.current.z * speed * movementDelta);
      velocity.current.addScaledVector(right, direction.current.x * speed * movementDelta);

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
  });

  // Handle lock state changes
  const handleLock = useCallback(() => {
    isLocked.current = true;
    releasedForLesson.current = false;
    onLockChange?.(true);
  }, [onLockChange]);

  const handleUnlock = useCallback(() => {
    isLocked.current = false;
    pressedKeys.clear();
    resetManualForkliftInput();
    useForkliftDriveStore.getState().exit();
    clearAimedInteractable();
    onLockChange?.(false);
    // Released for a farm lesson: first person waits for the card to close.
    if (releasedForLesson.current) return;

    // Exit FPS mode when pointer lock is lost
    useUIStore.getState().setFpsMode(false);
  }, [onLockChange]);

  return (
    <PointerLockControls
      ref={controlsRef}
      domElement={gl.domElement}
      // The instructions own handled native admission. Keep Drei's mouse
      // and lock listeners, with no automatic document/canvas requests.
      selector=":not(*)"
      pointerSpeed={MOUSE_SENSITIVITY}
      onLock={handleLock}
      onUnlock={handleUnlock}
    />
  );
};

// Crosshair overlay for FPS mode
export const FPSCrosshair: React.FC<{ touch?: boolean }> = ({ touch = false }) => {
  const fpsMode = useUIStore((state) => state.fpsMode);
  const drivenId = useForkliftDriveStore((state) => state.drivenId);
  const inReachId = useForkliftDriveStore((state) => state.inReachId);
  const aimedPrompt = useAimedInteractableStore((state) => state.prompt);
  const workOffer = useForkliftDriveStore((state) => state.workOffer);
  const workRefusal = useForkliftDriveStore((state) => state.workRefusal);
  const t = useT(forkliftPromptMessages);
  const bus = useRoutePrompt((s) => s.label);
  const lift = useLiftPrompt((s) => s.label);
  const route = lift ?? bus;
  const tRoute = useT(routeMessages);
  const tWork = useT(forkliftWorkMessages);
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
        ? tInteract(aimedPrompt)
        : null;

  return (
    <div className="fixed inset-0 pointer-events-none z-50 flex items-center justify-center">
      {/* Crosshair dot */}
      <div className="w-1.5 h-1.5 bg-white/80 rounded-full shadow-sm" />
      <WorldCard />
      {!route && !drivenId && !inReachId && !aimedPrompt && <ProcessReadout />}
      {route && (
        <div
          role="status"
          className="absolute top-[25%] max-w-[92vw] rounded-2xl bg-emerald-950/95 text-white shadow-lg ring-1 ring-amber-200/50"
        >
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
              {tRoute(route)}
            </button>
          ) : (
            <p className="px-4 py-3 text-sm">{tRoute(route)}</p>
          )}
        </div>
      )}
      {!route && promptId && prompt && (
        <div
          data-testid="forklift-drive-prompt"
          className="absolute top-1/2 left-1/2 -translate-x-1/2 translate-y-8 flex items-center gap-2 rounded-lg bg-slate-900/80 px-3 py-1.5 text-sm text-white"
        >
          <kbd className="px-2 py-0.5 bg-slate-700 rounded font-mono">E</kbd>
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
    </div>
  );
};

// FPS mode instructions overlay
export const FPSInstructions: React.FC<{ visible: boolean }> = ({ visible }) => {
  const t = useT(fpsInstructionsMessages);
  const chair = useWheelchairMode((s) => s.enabled);
  const [captureFailed, setCaptureFailed] = React.useState(false);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const attempt = useRef(0);

  useEffect(() => {
    attempt.current += 1;
    pending.current = false;
    setCaptureFailed(false);
    if (!visible) return;
    const onError = () => {
      if (!pending.current || !surfaceRef.current?.isConnected) return;
      pending.current = false;
      setCaptureFailed(true);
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
  }, [visible]);

  const requestCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('button')) return;
    if (pending.current) return;
    const canvas = document.querySelector<HTMLCanvasElement>(
      'canvas[data-millos-fps-entry="true"]'
    );
    const surface = surfaceRef.current;
    const id = ++attempt.current;
    setCaptureFailed(false);
    if (!canvas?.requestPointerLock || !surface) {
      setCaptureFailed(true);
      return;
    }
    const reportFailure = () => {
      if (id === attempt.current && surfaceRef.current === surface && surface.isConnected)
        setCaptureFailed(true);
    };
    pending.current = true;
    try {
      const request: Promise<void> | void = canvas.requestPointerLock();
      // Native change/error ends the pending request. Keeping that ownership
      // until the event prevents a late native error racing a second click.
      if (request)
        void request
          .then(() => {
            if (!useUIStore.getState().fpsMode && document.pointerLockElement === canvas)
              document.exitPointerLock();
          })
          .catch(reportFailure);
    } catch {
      pending.current = false;
      reportFailure();
    }
  };

  if (!visible) return null;

  return (
    <div
      ref={surfaceRef}
      onClick={requestCapture}
      className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center pointer-events-auto"
    >
      <div className="millos-glass millos-glass-thick rounded-2xl p-8 max-w-md text-center">
        <h2 className="text-2xl font-bold text-white mb-4">{t('heading')}</h2>
        {captureFailed ? (
          <p role="alert" className="text-amber-200 mb-6">
            {t('captureFailed')}
          </p>
        ) : (
          <p className="text-slate-300 mb-6">{t('clickToEnter')}</p>
        )}

        <div className="grid grid-cols-2 gap-4 mb-6 text-left">
          <div className="bg-slate-800/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2">
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">W</kbd>
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">A</kbd>
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">S</kbd>
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">D</kbd>
            </div>
            <span className="text-slate-300 text-sm">{t('moveAround')}</span>
          </div>

          <div className="bg-slate-800/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2">
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">
                {chair ? t('chair') : t('keySpace')}
              </kbd>
            </div>
            <span className="text-slate-300 text-sm">
              {chair ? t('chairSiloAction') : t('jump')}
            </span>
          </div>

          <div className="bg-slate-800/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-slate-300 text-sm">{t('mouse')}</span>
            </div>
            <span className="text-slate-300 text-sm">{t('lookAround')}</span>
          </div>

          <div className="bg-slate-800/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2">
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">
                Shift
              </kbd>
            </div>
            <span className="text-slate-300 text-sm">{chair ? t('faster') : t('sprint')}</span>
          </div>

          <div className="bg-slate-800/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2">
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">E</kbd>
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">
                {t('keyClick')}
              </kbd>
            </div>
            <span className="text-slate-300 text-sm">{t('forklift')}</span>
          </div>

          <div className="bg-slate-800/50 rounded-lg p-3" data-testid="fps-help-forks">
            <div className="flex items-center gap-2 mb-2">
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">R</kbd>
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">Q</kbd>
            </div>
            <span className="text-slate-300 text-sm">{t('forks')}</span>
          </div>

          <div className="bg-slate-800/50 rounded-lg p-3" data-testid="fps-help-forklift-stop">
            <div className="flex items-center gap-2 mb-2">
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">X</kbd>
            </div>
            <span className="text-slate-300 text-sm">{t('forkliftStop')}</span>
          </div>

          <div className="bg-slate-800/50 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2">
              <kbd className="px-2 py-1 bg-slate-700 rounded text-white text-sm font-mono">ESC</kbd>
            </div>
            <span className="text-slate-300 text-sm">{t('exitFirstPerson')}</span>
          </div>
        </div>

        {captureFailed ? (
          <button
            type="button"
            onClick={() => useUIStore.getState().setFpsMode(false)}
            className="min-h-11 rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300"
          >
            {t('returnToOverview')}
          </button>
        ) : (
          <p className="text-slate-300 text-sm">{t('pressEsc')}</p>
        )}
      </div>
    </div>
  );
};

export default FirstPersonController;
