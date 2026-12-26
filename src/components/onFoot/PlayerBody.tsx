import { useEffect, useMemo, useRef, useState } from 'react';
import type { Group } from 'three';
import { inspectingOnFoot } from '../../hooks/useWalkLesson';
import type { WalkRig } from '../../utils/walkRig';
import { createMobilityState, MobilityAidProp } from '../accessibility/MobilityAids';
import { advancePlayerKit, type PlayerKit } from './playerKit';
import { PlayerPose } from './playerPose';

/** Between one piece of the body and the next, so that building it is not a stop, ms. */
const PIECE_EVERY = 30;

export default function PlayerBody({ rig, chair }: { rig: WalkRig; chair: boolean }) {
  const [kit, setKit] = useState<PlayerKit | null>(null);
  useEffect(() => {
    let timer = 0;
    const next = () => {
      const built = advancePlayerKit();
      if (built) setKit(built);
      else timer = window.setTimeout(next, PIECE_EVERY);
    };
    next();
    return () => window.clearTimeout(timer);
  }, []);
  return kit && <Body kit={kit} rig={rig} chair={chair} />;
}

function Body({ kit, rig, chair }: { kit: PlayerKit; rig: WalkRig; chair: boolean }) {
  const pose = useMemo(() => new PlayerPose(kit), [kit]);
  const seat = useRef<Group>(null);
  const wheels = useMemo(() => (chair ? createMobilityState('wheelchair') : null), [chair]);
  useEffect(() => {
    // Told by the controller at the end of its own frame, so the body is never a frame behind.
    rig.follow = (camera, now) => {
      // A forklift's seat and the 42 draw their own.
      const shown = !now.carried && !inspectingOnFoot();
      pose.mesh.visible = shown;
      if (seat.current) seat.current.visible = shown;
      if (!shown) return pose.forget();
      pose.update(camera, now, rig.used);
      if (!seat.current || !wheels) return;
      seat.current.position.copy(pose.mesh.position);
      seat.current.quaternion.copy(pose.mesh.quaternion);
      wheels.wheelAngle = pose.wheels.angle;
      wheels.wheelTurn = pose.wheels.turn;
    };
    pose.mesh.visible = false;
    return () => {
      rig.follow = null;
    };
  }, [rig, pose, wheels]);
  useEffect(() => () => pose.dispose(), [pose]);
  return (
    <>
      <primitive object={pose.mesh} dispose={null} />
      {wheels && (
        <group
          ref={seat}
          name="player-wheelchair"
          userData={{ noStaticBatch: true, dynamic: true }}
        >
          <MobilityAidProp state={wheels} />
        </group>
      )}
    </>
  );
}
