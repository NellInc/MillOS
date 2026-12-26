/** People about, and what stands at the kerb, in the village and at the station (endLife). */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { rareDayNow } from '../../runtime/rareDay';
import { shownWeather } from '../../simulation/liveSky';
import {
  createPresentedClock,
  stepPresentedClock,
  type PresentedClock,
} from '../../simulation/presentedClock';
import {
  PICKUP_HOURS,
  pickupStands,
  QUAY_PICKUP,
  VILLAGE_CARS,
} from '../../simulation/villageCars';
import { STATION_NEIGHBOURS, VILLAGE_NEIGHBOURS } from '../../simulation/villageLife';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { ParkedCars } from '../exterior/ParkedCars';
import { isWet } from '../wetDay/wetDayPlan';
import { createComings } from './comeAndGo';
import { PeopleAbout } from './PeopleAbout';

/** The village is looked at from 85 m; from above the mill they are specks. */
const VILLAGE_FAR = 150;
const STATION_FAR = 60;
/** The platform has a roof. */
const always = () => true;

const DELIVERING = [QUAY_PICKUP];
const PICKUP = new THREE.Vector3(QUAY_PICKUP.x, 1, QUAY_PICKUP.z);
const BETWEEN_THEM = VILLAGE_CARS.reduce(
  (sum, { x, z }) => sum.add(new THREE.Vector3(x, 1, z)),
  new THREE.Vector3()
).divideScalar(VILLAGE_CARS.length);

/** From the mill's side of the water a car is a dozen pixels, and not drawn. */
const CARS_FAR = 330;
const eye = new THREE.Vector3();

function KerbCars() {
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    if (group.current)
      group.current.visible = camera.getWorldPosition(eye).distanceTo(BETWEEN_THEM) < CARS_FAR;
  });
  return (
    <group ref={group}>
      <ParkedCars cars={VILLAGE_CARS} name="village-parked-cars" />
    </group>
  );
}

function QuayPickup({ clock }: { clock: PresentedClock }) {
  const group = useRef<THREE.Group>(null);
  const comes = useMemo(() => createComings(new THREE.Sphere(PICKUP, 3)), []);
  useFrame(({ camera }) => {
    const hour = ((clock.hour % 24) + 24) % 24;
    const wanted = hour >= PICKUP_HOURS[0] && hour < PICKUP_HOURS[1];
    pickupStands.here = comes(wanted, clock.hour, camera, clock.cut);
    if (group.current)
      group.current.visible =
        pickupStands.here && camera.getWorldPosition(eye).distanceTo(PICKUP) < CARS_FAR;
  });
  return (
    <group ref={group} visible={false}>
      <ParkedCars cars={DELIVERING} name="village-quay-pickup" />
    </group>
  );
}

const dry = () => !isWet(shownWeather(useGameSimulationStore.getState().weather));
/** Everybody is at the fair on the day of it, and at the supper. */
const ordinary = () => {
  const day = rareDayNow();
  return dry() && day !== 'fair' && day !== 'supper';
};

export function VillageLife() {
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  // Before the people below are placed.
  useFrame((_, delta) => stepPresentedClock(clock, useGameSimulationStore.getState(), delta), -2);
  return (
    <>
      <KerbCars />
      <QuayPickup clock={clock} />
      <PeopleAbout
        name="village-people"
        people={VILLAGE_NEIGHBOURS}
        gone={VILLAGE_FAR}
        clock={clock}
        out={ordinary}
      />
      <PeopleAbout
        name="station-people"
        people={STATION_NEIGHBOURS}
        gone={STATION_FAR}
        clock={clock}
        out={always}
      />
    </>
  );
}
