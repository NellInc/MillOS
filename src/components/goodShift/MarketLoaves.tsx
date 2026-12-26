/**
 * The bakers' bread at the market (art entry C14). `breadRack.ts` has the shapes. The rack
 * stands empty until the bakery really has its flour; the bread comes, and goes at the end
 * of the day and in the rain, while nobody has the rack before their eyes.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BREAD_STALL, BREAD_TRAYS } from '../../constants/breadRackPlace';
import { VILLAGE_X } from '../../constants/marketLayout';
import { shownWeather } from '../../simulation/liveSky';
import { MARKET_PEOPLE, sheetOver } from '../../simulation/marketDay';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { MARKET_MATERIAL } from '../market/marketThings';
import { instanceScale, instanceYaw } from '../models/GeneratedModel';
import { MARKET_GOODS_MATERIAL } from '../scenery/AuthoredPropTrim';
import { isWet } from '../wetDay/wetDayPlan';
import { breadGeometry, breadRackGeometry, loavesLeft } from './breadRack';

/** Metres: past the first it is not drawn, and within the second nothing appears in plain sight. */
const SEEN = 75;
const NEAR = 38;
const SELLER = MARKET_PEOPLE.find(({ id }) => id === 'market-breadseller');
const OPENS = 8.9;
const CLOSES = 17.4;

const [X, , Z] = BREAD_STALL;
const middle = new THREE.Vector3(VILLAGE_X + X, 0.6, Z + BREAD_TRAYS.from + 0.3);
const toward = new THREE.Vector3();
const ahead = new THREE.Vector3();

export function MarketLoaves({ stocked }: { stocked: boolean }) {
  const group = useRef<THREE.Group>(null);
  const bread = useRef<THREE.Mesh>(null);
  const shown = useRef(-1);
  const made = useMemo(() => ({ rack: breadRackGeometry(), bread: breadGeometry() }), []);
  useEffect(
    () => () => {
      made.rack.dispose();
      made.bread.geometry.dispose();
    },
    [made]
  );
  useFrame(({ camera }) => {
    if (!group.current || !bread.current) return;
    toward.copy(middle).sub(camera.position);
    const away = toward.length();
    group.current.visible = away < SEEN;
    const { gameTime, weather, gameSpeed, timeOfDayHeld } = useGameSimulationStore.getState();
    const covered = SELLER ? sheetOver(SELLER, gameTime) > 0.5 : false;
    const { ends } = made.bread;
    // Past the edge of the awning: in the rain it is taken in.
    const out = stocked && !covered && !isWet(shownWeather(weather));
    const want = out ? loavesLeft(gameTime, ends.length, OPENS, CLOSES) : 0;
    if (want !== shown.current) {
      // One loaf less in an hour is a sale; a rack that fills or empties waits until it is out of sight.
      // With the hour held there is nobody to surprise, and the picture must not depend on the last one.
      const watched =
        gameSpeed > 0 &&
        !timeOfDayHeld &&
        away < NEAR &&
        camera.getWorldDirection(ahead).dot(toward) > 0.55 * away;
      if (shown.current < 0 || !watched || (want > 0 && shown.current === want + 1))
        shown.current = want;
    }
    const count = Math.max(0, shown.current);
    bread.current.visible = count > 0;
    if (count > 0) made.bread.geometry.setDrawRange(0, ends[count - 1]);
  });
  return (
    <group
      ref={group}
      name="market-bread-rack"
      position={[VILLAGE_X + X, 0, Z]}
      rotation-y={instanceYaw(BREAD_STALL)}
      scale={instanceScale(BREAD_STALL)}
      userData={{ noStaticBatch: true }}
    >
      <mesh geometry={made.rack} material={MARKET_MATERIAL} castShadow receiveShadow />
      <mesh
        ref={bread}
        name="market-bakers-bread"
        geometry={made.bread.geometry}
        material={MARKET_GOODS_MATERIAL}
        castShadow
        receiveShadow
        visible={false}
      />
    </group>
  );
}
