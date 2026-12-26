import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MARKET_STALLS, VILLAGE_X } from '../../constants/marketLayout';
import type { CommunityPerson, CommunityPose } from '../../simulation/communityLife';
import { shownWeather } from '../../simulation/liveSky';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { KEEPERS } from '../market/keepers';
import { marketAppearance } from '../market/marketCast';
import type { RainKit } from '../workers/showerCanopy';
import type { WorkerAppearance, WorkerBodyType } from '../workers/workerTypes';
import { cutRainMac, type RainMac } from './rainMac';
import { END_SQUARE } from '../village/square/endSquare';
import { marketOpen } from '../village/square/OutByDay';
import { MarketTarps } from './marketTarps';
import {
  clearOfAwnings,
  isWet,
  macLook,
  PUT_ON,
  PUT_UP,
  WET_ANSWERS,
  type WetAnswer,
} from './wetDayPlan';

/**
 * WHAT PEOPLE HAVE ON IN THE RAIN (art entry C11): a waterproof each, umbrellas for the two
 * with a hand free, and tarpaulins over what stands about in the square. Cut the first time
 * it rains, one a moment, and hung on people already there. Mounted after them.
 */
interface Resident {
  readonly person: CommunityPerson;
  readonly appearance: WorkerAppearance;
  readonly pose: CommunityPose;
  readonly rain: RainKit | null;
}
interface Wearer {
  readonly id: string;
  readonly answer: WetAnswer;
  readonly body: WorkerBodyType;
  readonly resident?: Resident;
  root?: THREE.Object3D;
  mac?: RainMac | null;
  /** The rest of the work on a coat that is being cut. */
  cutting?: Generator<undefined, RainMac | null>;
  /** Times a coat was asked for before there was a body to cut it on. */
  missed: number;
  /** The umbrella as somebody in the far crowd holds it (`marketCompany.ts`). */
  far?: THREE.Mesh;
  canopy?: THREE.Mesh;
  near?: THREE.Object3D;
  on: number;
  up: number;
  /** Not dressed since they were last found. */
  fresh: boolean;
}
/** Metres past which a waterproof is not drawn. */
const SEEN = 85;
/** Seconds between looks for a body that has loaded, or loaded again, and between two cuts. */
const LOOK = 0.7;
const at = new THREE.Vector3();
const matrix = new THREE.Matrix4();

export function RainWear({
  residents,
  coated,
}: {
  residents: readonly Resident[];
  /** Whoever has a winter coat on already. */
  coated: (id: string, appearance: WorkerAppearance) => boolean;
}) {
  const looked = useRef(0);
  const since = useRef(0);
  /** Frames left in which everybody is dressed at once. */
  const placing = useRef(0);
  const coveredNow = useRef(false);
  const wetNow = useRef<boolean | null>(null);
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const tarps = useMemo(() => new MarketTarps(), []);
  const wearers = useMemo(() => {
    const own = new Map(residents.map((resident) => [resident.person.id, resident]));
    const keepers = new Map(KEEPERS.map((who) => [who.id, who]));
    return Object.entries(WET_ANSWERS).flatMap(([id, answer]): Wearer[] => {
      const resident = own.get(id);
      const keeper = keepers.get(id);
      const look = resident?.appearance ?? (keeper && marketAppearance(keeper.role, id));
      const body = answer.body ?? look?.bodyType;
      if (!body) return [];
      const warm = !!look && coated(id, look);
      return [
        {
          id,
          answer: warm ? { ...answer, mac: undefined } : answer,
          body: body === 'feminine' ? 'feminine' : 'masculine',
          resident,
          missed: 0,
          on: 0,
          up: 0,
          fresh: true,
        },
      ];
    });
  }, [residents, coated]);
  useEffect(
    () => () => {
      for (const wearer of wearers) {
        wearer.mac?.mesh.removeFromParent();
        wearer.mac?.mesh.geometry.dispose();
        wearer.far?.removeFromParent();
        wearer.mac = wearer.far = wearer.root = wearer.cutting = undefined;
      }
    },
    [wearers]
  );
  useEffect(() => () => tarps.dispose(), [tarps]);

  useFrame(({ scene, camera }, delta) => {
    const game = useGameSimulationStore.getState();
    stepPresentedClock(clock, game, delta);
    const wet = isWet(shownWeather(game.weather));
    const changed = wet !== wetNow.current;
    if (changed) since.current = 0;
    // The first sight of the place, a jump, and a new sky over a held clock find it all done.
    const held = !clock.moving || game.timeOfDayHeld;
    const settle = wetNow.current === null || clock.cut || (changed && held);
    wetNow.current = wet;
    const seconds = settle || held ? 0 : Math.min(delta, 0.1);
    since.current += seconds;
    // endSquare: the goods go home with the sellers, and the sheets over them too.
    const covered = wet && (!END_SQUARE || marketOpen(clock.hour));
    tarps.draw(covered, seconds / 2.4, settle || (held && covered !== coveredNow.current));
    coveredNow.current = covered;
    looked.current -= delta;
    const look = looked.current <= 0;
    if (look) looked.current = LOOK;
    // In play one is cut at a time, whoever is nearest first: they are the ones looked at.
    // Whoever is not out, or has no body loaded, waits behind the rest. After a jump all are
    // seen to, for a few frames: this runs before the people themselves are placed.
    placing.current = settle ? 4 : Math.max(0, placing.current - 1);
    const all = held || placing.current > 0;
    let next: Wearer | undefined;
    if (wet && look && !all) {
      let least = Infinity;
      for (const wearer of wearers) {
        if (wearer.cutting) {
          next = undefined;
          break;
        }
        if (!wearer.answer.mac || wearer.mac || !wearer.root) continue;
        const far =
          camera.position.distanceToSquared(wearer.root.getWorldPosition(at)) +
          (wearer.missed + (wearer.root.visible ? 0 : 1)) * 1e6;
        if (far < least) {
          least = far;
          next = wearer;
        }
      }
    }
    for (const wearer of wearers) {
      const { answer, resident } = wearer;
      // Those with a body of their own may not be there at all: no search for them every frame.
      if (look || (!wearer.root && !answer.body)) {
        if (!wearer.root?.parent) {
          wearer.root = scene.getObjectByName(wearer.id);
          wearer.fresh = true;
        }
        if (wearer.mac && wearer.root && !wearer.mac.fits(wearer.root)) {
          wearer.mac.mesh.removeFromParent();
          wearer.mac.mesh.geometry.dispose();
          wearer.mac = undefined;
        }
      }
      const { root } = wearer;
      if (!root) continue;
      if (wet && !wearer.mac && (all || wearer === next)) {
        const look = macLook(wearer.id, wearer.body, answer);
        if (look) wearer.cutting ??= cutRainMac(root, look);
      }
      if (wearer.cutting) {
        // A piece of the work a frame, or the whole of it where nobody is watching.
        let work = wearer.cutting.next();
        while (all && !work.done) work = wearer.cutting.next();
        if (work.done) {
          wearer.cutting = undefined;
          wearer.mac = work.value;
          if (wearer.mac) {
            root.add(wearer.mac.mesh);
            // Nobody walks the matrices of a person who stands still (`poseHold.ts`).
            root.updateWorldMatrix(true, false);
            wearer.mac.mesh.updateMatrixWorld(true);
          } else wearer.missed++;
        }
      }
      const ready = since.current > (wet ? answer.after : answer.after + 3);
      if (settle || wearer.fresh) {
        wearer.on = wearer.up = Number(wet);
        wearer.fresh = false;
      } else if (ready) {
        const way = wet ? 1 : -1;
        if (!wet || wearer.mac || !answer.mac)
          wearer.on = THREE.MathUtils.clamp(wearer.on + (way * seconds) / PUT_ON, 0, 1);
        wearer.up = THREE.MathUtils.clamp(wearer.up + (way * seconds) / PUT_UP, 0, 1);
      }
      if (wearer.mac) {
        const near = camera.position.distanceTo(root.getWorldPosition(at)) < SEEN;
        wearer.mac.wear(near ? wearer.on : 0);
      }
      if (!resident?.rain?.lent) continue;
      const { pose, rain } = resident;
      const [x, , z] = pose.position;
      rain.open =
        pose.visible && !pose.seated
          ? THREE.MathUtils.smoothstep(wearer.up, 0, 1) *
            clearOfAwnings(x, z, MARKET_STALLS, VILLAGE_X)
          : 0;
      // Far off a plainer copy stands in for the whole person; the umbrella is held up over it.
      if (look && !wearer.canopy?.parent) {
        const canopy = root.getObjectByName('walking-umbrella') as THREE.Mesh | undefined;
        wearer.far?.removeFromParent();
        wearer.far = undefined;
        wearer.canopy = canopy;
        if (canopy) {
          // Its own shadow lay on so thin a cloth in dots.
          canopy.receiveShadow = false;
          let near: THREE.Object3D = canopy;
          while (near.parent && near.parent !== root) near = near.parent;
          wearer.near = near;
          const far = new THREE.Mesh(canopy.geometry, canopy.material);
          far.name = 'far-umbrella';
          far.morphTargetInfluences = canopy.morphTargetInfluences;
          far.matrixAutoUpdate = false;
          far.visible = false;
          far.raycast = () => {};
          root.add(far);
          wearer.far = far;
        }
      }
      if (wearer.far && wearer.canopy) {
        wearer.far.visible = wearer.canopy.visible && wearer.near?.visible === false;
        if (wearer.far.visible) {
          wearer.canopy.updateWorldMatrix(true, false);
          wearer.far.matrix
            .copy(matrix.copy(root.matrixWorld).invert())
            .multiply(wearer.canopy.matrixWorld);
          wearer.far.updateMatrixWorld(true);
        }
      }
    }
  });

  return (
    <group name="wet-day" userData={{ noStaticBatch: true, dynamic: true }}>
      <primitive object={tarps.mesh} dispose={null} />
    </group>
  );
}
