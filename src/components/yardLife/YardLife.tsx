/**
 * THE YARD AND THE ROADS AT WORK (art entry D7), mounted once in world metres.
 *
 * Everything in here is scenery: nobody is on the roster, nothing reaches the
 * plant's figures, no lorry or coach is told to wait. It reads the hour and the
 * lorry's place, and is held by the same stops as the valley's people.
 */
import { Suspense, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import ErrorBoundary from '../ErrorBoundary';
import { FrontYardWork } from './FrontYardWork';
import { stepSettling } from './peopleOnFoot';
import { PumpCustomer } from './PumpCustomer';
import { createValleyNow, useValleyDrive, ValleyTraffic } from './ValleyTraffic';
import { YardStanding } from './YardStanding';

export function YardLife() {
  const reducedMotion = useReducedMotion();
  const people = useGraphicsStore((s) => !s.graphics.perfDebug.disableCommunityLife);
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  // Before everything that reads it, whichever mounted first.
  useFrame((_, delta) => {
    stepPresentedClock(clock, useGameSimulationStore.getState(), delta);
    stepSettling(clock, delta);
  }, -2);
  const first = useMemo(() => createValleyNow(clock), [clock]);
  const now = useRef(first);
  useValleyDrive(clock, now);
  const shared = { clock, people, reducedMotion };
  return (
    <group name="yard-life">
      <FrontYardWork {...shared}>
        <PumpCustomer {...shared} now={now} />
      </FrontYardWork>
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <ValleyTraffic {...shared} now={now} />
          <YardStanding />
        </Suspense>
      </ErrorBoundary>
    </group>
  );
}
