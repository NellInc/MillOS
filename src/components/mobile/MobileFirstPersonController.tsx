import { spawnAtHome } from '../../stores/walkShift';
import { noteStanding, rememberWalkPlace, returnToWalkPlace } from '../../stores/walkPlace';
import { arriveAtTheGate } from '../../stores/welcomeMemory';
import { lookPitchScale, lookYawScale } from '../../stores/lookSettings';
import { carryPassenger, leaveRoute, route42 } from '../../stores/route42Ride';
import { galleryLift } from '../../stores/galleryLift';
import { galleryStair } from '../../stores/galleryStair';
import { SEATED_EYE, useWheelchairMode } from '../../stores/wheelchairMode';
import React, { useRef, useEffect, useState } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Forklift, Hand, Move } from 'lucide-react';
import { useMobileControlStore } from '../../stores/mobileControlStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useUIStore } from '../../stores/uiStore';
import { clampWalkingSpawn } from '../../utils/castleNavigation';
import { sampleWalkingGroundHeight, moveWalkingPosition } from '../../utils/stepFreeNavigation';
import { findFreeWalkingSpawn, walkingCollides } from '../../utils/firstPersonSpawn';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { FIRST_PERSON_EYE_HEIGHT, clampNavigationDelta } from '../../utils/cameraNavigation';
import { useT } from '../../i18n';
import { mobileFirstPersonControllerMessages } from './MobileFirstPersonController.messages';
import {
  manualForkliftInput,
  resetManualForkliftInput,
  useForkliftDriveStore,
} from '../../stores/forkliftDriveStore';
import { forkliftStepDownPoint, publishForkliftInReach } from '../../utils/forkliftBoarding';
import {
  activateAimedInteractable,
  clearAimedInteractable,
  updateAimedInteractable,
} from '../../utils/worldInteractables';
import { LADDER_CLIMB_SPEED, walkingPace } from '../../utils/walkingPace';
import { LADDER_TOP_TOLERANCE, siloLadderAt } from '../../utils/siloLadders';
import { clearFirstPersonPose, writeFirstPersonPose } from '../../utils/firstPersonPose';
import { linkSceneInteractables, unlinkSceneInteractables } from '../../utils/sceneInteractables';
import { updateSiloCard } from '../worldCard/worldCardStore';
import { inspectingOnFoot } from '../../hooks/useWalkLesson';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useFootSight } from '../../hooks/useFootSight';
import { WalkingCompany } from '../../utils/walkingCompany';
import { artOn } from '../../runtime/artSwitches';
import { WalkRig } from '../../utils/walkRig';
import { OnFoot } from '../onFoot/OnFoot';
import { StepRhythmSwitch } from '../onFoot/StepRhythmSwitch';

// Movement configuration: paces come from utils/walkingPace.ts (D16), as on desktop.

const PLAYER_RADIUS = 0.4;
const FPS_FOV = 75; // Reduced FOV for mobile to reduce fish-eye effect
const LOOK_SENSITIVITY = 0.006; // Fine-tuned for smooth mobile experience
const LOOK_SMOOTHING = 0.15; // Lerp factor per 60 Hz frame for smooth camera movement
const limitPitch = (pitch: number) =>
  THREE.MathUtils.clamp(pitch, -Math.PI / 2 + 0.1, Math.PI / 2 - 0.1);

// Module-level reusable vectors to avoid per-frame allocation (GC pressure on mobile)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _cameraLook = new THREE.Euler(0, 0, 0, 'YXZ');
const _aimDirection = new THREE.Vector3();

/**
 * The walking camera, while the controller is mounted, so a tap on the
 * overlay's context button (DOM, outside the Canvas) can use what the view is
 * on, as E and a click do on desktop (FirstPersonController's `interact`).
 */
let aimCamera: THREE.Camera | null = null;
/** The walker's rig while the controller is mounted (H2), told when a tap acted. */
let aimRig: WalkRig | null = null;

/**
 * Activate whatever the view is on (the school bell). Called in the tap itself,
 * so a sound it starts stays inside the user gesture. True when it acted.
 */
export function activateMobileAim(): boolean {
  if (
    route42.riding ||
    galleryLift.moving ||
    inspectingOnFoot() ||
    !aimCamera ||
    useForkliftDriveStore.getState().drivenId
  )
    return false;
  aimCamera.getWorldDirection(_aimDirection);
  const acted = activateAimedInteractable(aimCamera.position, _aimDirection);
  if (acted && aimRig) aimRig.used += 1;
  return acted;
}

/** True when a player standing at (x, z) would overlap the world edge or an obstacle. */
const collides = walkingCollides;

/**
 * Nearest point to (x, z) the player can stand on and walk away from
 * (utils/firstPersonSpawn.ts, shared with the desktop controller).
 */
const findFreeSpawn = (x: number, z: number): [number, number] =>
  findFreeWalkingSpawn(
    x,
    z,
    getTerrainGridSegments(useGraphicsStore.getState().graphics.quality),
    useWheelchairMode.getState().enabled
  );

/**
 * Mobile-friendly first-person controller.
 * Uses D-pad for WASD movement and touch-to-look for camera rotation.
 * No pointer lock required - works on touch devices.
 */
export const MobileFirstPersonController: React.FC = () => {
  const chair = useWheelchairMode((s) => s.enabled);
  const PLAYER_HEIGHT = chair ? SEATED_EYE : FIRST_PERSON_EYE_HEIGHT;
  // Read by the spawn effect's cleanup: a change means the chair, not the end of the walk.
  const eyeNow = useRef(PLAYER_HEIGHT);
  eyeNow.current = PLAYER_HEIGHT;
  const { camera, gl, scene } = useThree();
  const velocity = useRef(new THREE.Vector3());
  const direction = useRef(new THREE.Vector3());
  const euler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const targetEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastTouchTimeRef = useRef<number>(0);
  // The yaw this controller last gave the camera, and the forklift being driven.
  const writtenYawRef = useRef<number | null>(null);
  const drivenRef = useRef<string | null>(null);
  const previousSegments = useRef(
    getTerrainGridSegments(useGraphicsStore.getState().graphics.quality)
  );
  // Eye height while on a silo ladder, held between frames (null on the ground),
  // and the silo whose ladder top the body is on.
  const climbHeight = useRef<number | null>(null);
  const siloAtTop = useRef<string | null>(null);

  // The walker's weight and body (H2). Its dip is off the eye before the place is saved below.
  const [rig] = useState(() => (artOn('H2') ? new WalkRig() : null));
  useEffect(() => {
    if (!rig) return;
    aimRig = rig;
    return () => {
      if (aimRig === rig) aimRig = null;
      rig.release(camera);
    };
  }, [camera, PLAYER_HEIGHT, rig]);

  // Set initial position and FOV for FPS mode
  useEffect(() => {
    // Remember the orbit pose so leaving first-person returns to the same view.
    const prevFov = camera instanceof THREE.PerspectiveCamera ? camera.fov : null;
    const prevPosition = camera.position.clone();

    const onWalk = useUIStore.getState().fpsMode;
    // A later walk goes on from where the last one stopped (walkPlace.ts).
    const segments = getTerrainGridSegments(useGraphicsStore.getState().graphics.quality);
    if (
      !returnToWalkPlace(camera, PLAYER_HEIGHT, segments) &&
      !arriveAtTheGate(camera, PLAYER_HEIGHT, segments)
    ) {
      const currentX = camera.position.x;
      const currentZ = camera.position.z;
      let [spawnX, spawnZ] = clampWalkingSpawn(currentX, currentZ, PLAYER_RADIUS);
      [spawnX, spawnZ] = findFreeSpawn(spawnX, spawnZ);

      const groundY = sampleWalkingGroundHeight(spawnX, spawnZ, segments);
      camera.position.set(spawnX, PLAYER_HEIGHT + groundY, spawnZ);
      camera.lookAt(0, PLAYER_HEIGHT, 0);
    }

    // Initialize euler from camera
    euler.current.setFromQuaternion(camera.quaternion);
    targetEuler.current.copy(euler.current);

    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = FPS_FOV;
      camera.updateProjectionMatrix();
    }

    // Force D-pad to move mode during FPS, and give back the player's own
    // look/move choice on leaving: the centre toggle is disabled while walking.
    const prevDpadMode = useMobileControlStore.getState().dpadMode;
    useMobileControlStore.getState().setDpadMode('move');
    aimCamera = camera;

    return () => {
      // First, while the rides and the cab still say where the player is.
      // Sitting down or standing up mid-walk happens on the spot, too.
      if (onWalk && (!useUIStore.getState().fpsMode || eyeNow.current !== PLAYER_HEIGHT))
        rememberWalkPlace(camera);
      leaveRoute();
      galleryLift.reset();
      if (aimCamera === camera) aimCamera = null;
      clearAimedInteractable();
      unlinkSceneInteractables();
      clearFirstPersonPose();
      // Leaving first-person in a seat hands the forklift back to its autopilot.
      resetManualForkliftInput();
      useForkliftDriveStore.getState().exit();
      useForkliftDriveStore.getState().setInReach(null);
      useMobileControlStore.getState().setDpadMode(prevDpadMode);
      camera.position.copy(prevPosition);
      if (camera instanceof THREE.PerspectiveCamera && prevFov !== null) {
        camera.fov = prevFov;
        camera.updateProjectionMatrix();
      }
    };
  }, [camera, PLAYER_HEIGHT]);
  // After it, so that the lift's own near plane is back before the orbit's.
  useFootSight(camera);
  const [company] = useState(() => new WalkingCompany());

  // Touch-to-look handlers
  useEffect(() => {
    const canvas = gl.domElement;
    const TOUCH_THROTTLE_MS = 16;

    const handleTouchStart = (e: TouchEvent) => {
      // Use targetTouches to only count touches on this element (canvas)
      // This allows D-pad and look to work simultaneously
      if (e.targetTouches.length !== 1) return;

      // Check if touch is on UI
      const target = e.target as HTMLElement;
      if (target.closest('.pointer-events-auto')) return;

      // No preventDefault here: cancelling touchstart suppresses the
      // synthesized click, which is what R3F onClick (forklifts) listens for.
      // touch-action below and touchmove's preventDefault stop page scrolling.
      touchStartRef.current = {
        x: e.targetTouches[0].clientX,
        y: e.targetTouches[0].clientY,
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      // Use targetTouches to allow simultaneous D-pad + look
      if (!touchStartRef.current || e.targetTouches.length !== 1) return;

      const now = Date.now();
      if (now - lastTouchTimeRef.current < TOUCH_THROTTLE_MS) return;
      lastTouchTimeRef.current = now;

      e.preventDefault();

      const deltaX = e.targetTouches[0].clientX - touchStartRef.current.x;
      const deltaY = e.targetTouches[0].clientY - touchStartRef.current.y;

      // Apply rotation with smoothing for better feel
      targetEuler.current.y -= deltaX * LOOK_SENSITIVITY * lookYawScale();
      targetEuler.current.x = limitPitch(
        targetEuler.current.x - deltaY * LOOK_SENSITIVITY * lookPitchScale()
      );

      touchStartRef.current = {
        x: e.targetTouches[0].clientX,
        y: e.targetTouches[0].clientY,
      };
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        touchStartRef.current = null;
      }
    };

    // OrbitControls normally owns the canvas touch-action and is unmounted in
    // first-person, so hold the browser's pan/zoom off here instead.
    const prevTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';

    canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
    canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });

    return () => {
      canvas.style.touchAction = prevTouchAction;
      canvas.removeEventListener('touchstart', handleTouchStart);
      canvas.removeEventListener('touchmove', handleTouchMove);
      canvas.removeEventListener('touchend', handleTouchEnd);
      canvas.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [gl, camera]);

  // Collision detection
  const checkCollision = collides;

  // Per-frame update: camera look (touch-drag) and D-pad movement.
  const walkFrame = (delta: number) => {
    if (inspectingOnFoot()) {
      touchStartRef.current = null;
      targetEuler.current.copy(euler.current);
      return;
    }
    if (spawnAtHome(camera, PLAYER_HEIGHT, previousSegments.current)) {
      euler.current.setFromQuaternion(camera.quaternion);
      targetEuler.current.copy(euler.current);
      climbHeight.current = null;
      touchStartRef.current = null;
    }
    const { dpadDirection, isSprinting } = useMobileControlStore.getState();
    // Clamped like the desktop controllers: an unclamped hitch or tab resume
    // moved the player several metres in one step, straight through a conveyor.
    const dt = clampNavigationDelta(delta);
    // Frame-rate independent form of the per-60Hz-frame smoothing factor.
    const lookBlend = 1 - Math.pow(1 - LOOK_SMOOTHING, dt * 60);

    // --- Camera look (touch-to-look) ---
    // MUST run every frame, independent of movement. Previously this lived after
    // the no-movement early-return below, so touch-to-look did nothing unless a
    // D-pad direction was also held.
    const drive = useForkliftDriveStore.getState();
    const riding =
      carryPassenger(camera, PLAYER_HEIGHT) ||
      galleryLift.carry(camera, PLAYER_HEIGHT, delta, !!drive.drivenId);
    if ((drive.drivenId || riding || galleryStair.climbing) && writtenYawRef.current !== null) {
      // In a seat the forklift carries the camera and turns it with the cab
      // (ForkliftSystem). Fold that turn into the look, or the write below
      // would undo it and the view would stay fixed while the truck turns.
      const turn = _cameraLook.setFromQuaternion(camera.quaternion).y - writtenYawRef.current;
      const wrapped = Math.atan2(Math.sin(turn), Math.cos(turn));
      euler.current.y += wrapped;
      targetEuler.current.y += wrapped;
      // Route 42 levels the view during boarding. Carry that change through
      // both ends of the touch smoothing, preserving any drag still in flight.
      if (route42.riding) {
        const pitch = _cameraLook.x - euler.current.x;
        euler.current.x = _cameraLook.x;
        targetEuler.current.x = limitPitch(targetEuler.current.x + pitch);
      }
    }
    euler.current.x += (targetEuler.current.x - euler.current.x) * lookBlend;
    euler.current.y += (targetEuler.current.y - euler.current.y) * lookBlend;
    camera.quaternion.setFromEuler(euler.current);
    writtenYawRef.current = _cameraLook.setFromQuaternion(camera.quaternion).y;
    linkSceneInteractables(scene);
    noteStanding(camera);
    writeFirstPersonPose(camera.position.x, camera.position.z, writtenYawRef.current);

    if (riding || galleryLift.upstairs) {
      if (!riding && rig)
        rig.walkUpstairs(camera, dpadDirection?.x ?? 0, -(dpadDirection?.y ?? 0), isSprinting, dt);
      // ART H2: goes when H2 is on for good
      else if (!riding && dpadDirection)
        galleryLift.walk(camera, dpadDirection.x, -dpadDirection.y, isSprinting, dt);
      drive.setInReach(null);
      if (riding) clearAimedInteractable();
      else {
        camera.getWorldDirection(_aimDirection);
        updateAimedInteractable(camera.position, _aimDirection);
      }
      return;
    }
    // Driving: the D-pad is throttle and steering (forks are their own buttons,
    // MobileControlsOverlay), and the seat owns the camera's position.
    if (drive.drivenId) {
      drivenRef.current = drive.drivenId;
      // In a seat the buttons are the forklift's; nothing else is aimed at.
      clearAimedInteractable();
      manualForkliftInput.throttle = dpadDirection
        ? Math.max(-1, Math.min(1, -dpadDirection.y))
        : 0;
      manualForkliftInput.steer = dpadDirection ? Math.max(-1, Math.min(1, dpadDirection.x)) : 0;
      return;
    }

    // Touch navigation follows the same quality-tier triangles as the trees.
    const segments = getTerrainGridSegments(useGraphicsStore.getState().graphics.quality);
    if (drivenRef.current || (chair && segments !== previousSegments.current)) {
      // Step down on the driver's side. If the cab went away or a change
      // of mesh cut off the chair, look for free ground around the camera.
      const point = drivenRef.current ? forkliftStepDownPoint(drivenRef.current) : null;
      drivenRef.current = null;
      const [x, z] = findFreeSpawn(
        point ? point[0] : camera.position.x,
        point ? point[1] : camera.position.z
      );
      camera.position.x = x;
      camera.position.z = z;
    }
    previousSegments.current = segments;
    const groundEye =
      PLAYER_HEIGHT + sampleWalkingGroundHeight(camera.position.x, camera.position.z, segments);
    // On a silo ladder the D-pad climbs, as W and S do on desktop: forward up,
    // back down. The height is held between frames, so lifting the thumb
    // leaves the body where it is on the rungs (report 04 F8).
    const ladder = siloLadderAt(camera.position.x, camera.position.z);
    if (ladder && !chair) {
      const climb = dpadDirection ? -dpadDirection.y : 0;
      const eye = Math.min(
        ladder.height,
        Math.max(
          groundEye,
          (climbHeight.current ?? groundEye) +
            // ART H2: the plain product goes when H2 is on for good
            (rig ? rig.easeClimb(climb * LADDER_CLIMB_SPEED, dt) : climb * LADDER_CLIMB_SPEED * dt)
        )
      );
      climbHeight.current = eye;
      camera.position.y = eye;
      updateSiloCard(siloAtTop, eye >= ladder.height - LADDER_TOP_TOLERANCE ? ladder.siloId : null);
      // Sideways and off the ladder only from its foot, at half pace; above
      // the ground the body stays on the rungs.
      if (dpadDirection && eye <= groundEye + LADDER_TOP_TOLERANCE) {
        const pace = walkingPace(camera.position.x, camera.position.z, false) * 0.5 * dt;
        _forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
        _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
        _forward.y = 0;
        _right.y = 0;
        _forward.normalize();
        _right.normalize();
        const dx = (_forward.x * -dpadDirection.y + _right.x * dpadDirection.x) * pace;
        const dz = (_forward.z * -dpadDirection.y + _right.z * dpadDirection.x) * pace;
        if (!checkCollision(camera.position.x + dx, camera.position.z)) camera.position.x += dx;
        if (!checkCollision(camera.position.x, camera.position.z + dz)) camera.position.z += dz;
      }
      return;
    }
    climbHeight.current = null;
    updateSiloCard(siloAtTop, chair ? (ladder?.siloId ?? null) : null);
    camera.position.y = groundEye;
    // Room for the people walking by, whether or not the thumb is moving.
    company.stand(scene, camera.position, PLAYER_HEIGHT, chair, segments, dt, true);
    publishForkliftInReach(camera.position.x, camera.position.y, camera.position.z, segments);
    // What the view ray is on, for the context button (the school bell).
    camera.getWorldDirection(_aimDirection);
    updateAimedInteractable(camera.position, _aimDirection);

    // --- D-pad movement ---
    direction.current.set(0, 0, 0);
    if (dpadDirection) {
      // D-pad Y: negative = forward, positive = backward
      direction.current.z = dpadDirection.y;
      // D-pad X: negative = left, positive = right
      direction.current.x = dpadDirection.x;
    }

    // No movement input this frame — look is already applied above, so just stop here.
    // With H2 a walk runs out over its last half step instead.
    if (direction.current.length() === 0 && !rig) return;

    // Normalize diagonal movement
    direction.current.normalize();

    // A person's pace in the hall, a jog and a run outside it (D16).
    const speed = Math.min(
      chair ? (isSprinting ? 2.7 : 1.4) : Infinity,
      walkingPace(camera.position.x, camera.position.z, isSprinting)
    );

    // Get forward and right vectors from the (already-updated) camera orientation
    _forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion);

    // Keep movement horizontal
    _forward.y = 0;
    _right.y = 0;
    _forward.normalize();
    _right.normalize();

    // Calculate desired movement
    velocity.current.set(0, 0, 0);
    velocity.current.addScaledVector(_forward, -direction.current.z * speed * dt);
    velocity.current.addScaledVector(_right, direction.current.x * speed * dt);
    if (rig)
      rig.ease(camera.position, velocity.current, dt, segments, PLAYER_HEIGHT, chair, company);
    // ART H2: goes when H2 is on for good
    else company.bend(camera.position, velocity.current, dt);

    moveWalkingPosition(
      camera.position,
      velocity.current.x,
      velocity.current.z,
      segments,
      true,
      PLAYER_HEIGHT,
      checkCollision,
      chair ? 1.48 : 1.8,
      chair
    );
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
      true,
      climbHeight.current !== null
    );
  });

  return rig && <OnFoot rig={rig} chair={chair} />;
};

/**
 * Mobile FPS instructions overlay
 */
export const MobileFPSInstructions: React.FC<{ visible: boolean; onDismiss: () => void }> = ({
  visible,
  onDismiss,
}) => {
  const t = useT(mobileFirstPersonControllerMessages);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dismissButtonRef = useRef<HTMLButtonElement | null>(null);

  useFocusTrap(dialogRef as React.RefObject<HTMLElement>, visible, onDismiss);

  if (!visible) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-fps-instructions-title"
      tabIndex={-1}
      className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center pointer-events-auto"
      onClick={onDismiss}
    >
      <div
        className="millos-glass millos-glass-thick rounded-2xl p-4 max-w-sm text-center mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="mobile-fps-instructions-title" className="text-white text-sm font-semibold mb-3">
          {t('title')}
        </h2>
        <div className="flex gap-3 mb-4">
          <div className="flex-1 bg-slate-800/50 rounded-lg p-3 flex flex-col items-center gap-1">
            <div className="w-8 h-8 bg-slate-700 rounded-lg flex items-center justify-center">
              <Move className="w-5 h-5 text-slate-200" aria-hidden="true" />
            </div>
            <div className="text-white text-xs font-medium">{t('dpadWalk')}</div>
          </div>

          <div className="flex-1 bg-slate-800/50 rounded-lg p-3 flex flex-col items-center gap-1">
            <div className="w-8 h-8 bg-slate-700 rounded-lg flex items-center justify-center">
              <Hand className="w-5 h-5 text-slate-200" aria-hidden="true" />
            </div>
            <div className="text-white text-xs font-medium">{t('dragLook')}</div>
          </div>

          <div className="flex-1 bg-slate-800/50 rounded-lg p-3 flex flex-col items-center gap-1">
            <div className="w-8 h-8 bg-slate-700 rounded-lg flex items-center justify-center">
              <Forklift className="w-5 h-5 text-slate-200" aria-hidden="true" />
            </div>
            <div className="text-white text-xs font-medium">{t('forklift')}</div>
          </div>
        </div>
        {artOn('H2') && <StepRhythmSwitch />}

        <button
          type="button"
          ref={dismissButtonRef}
          onClick={onDismiss}
          className="w-full min-h-11 py-2.5 bg-cyan-700 hover:bg-cyan-600 text-white rounded-lg font-medium transition-colors motion-reduce:transition-none text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {t('startExploring')}
        </button>
      </div>
    </div>
  );
};
