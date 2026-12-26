import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MARKET_STALLS, VILLAGE_X, stallOf } from '../../constants/marketLayout';
import type { CommunityPerson, CommunityPose } from '../../simulation/communityLife';
import { MARKET_ROUND, MARKET_SALES, sheetOver } from '../../simulation/marketDay';
import type { WorkerMotionState } from '../workers/workerTypes';
import { findHand, hollow, type Hand } from './holds';
import { SALE, scriptStart } from './marketHands';
import { MarketCompany, farBodyOf, type FarBody } from './marketCompany';
import { MarketCovers } from './marketCovers';
import {
  MARKET_MATERIAL,
  counterThings,
  oneOfThem,
  panOf,
  paperBag,
  shoppingBasket,
} from './marketThings';

/**
 * The things that change hands in the square (art entry C10): a basket to each
 * shopper, a paper bag to each sale, and what is weighed before it goes in.
 * Mounted after the people, so a thing goes where a hand has just gone.
 */
interface Resident {
  readonly person: CommunityPerson;
  readonly pose: CommunityPose;
  readonly motion: WorkerMotionState;
  readonly hour: number;
  readonly rain?: { readonly open: number } | null;
}
interface Body {
  readonly index: number;
  left?: Hand;
  right?: Hand;
}

/** Metres from the fountain past which nobody can see a bag, and past which not a basket. */
const BAGS_SEEN = 32;
const THINGS_SEEN = 70;
/** Seconds between looks for a model that has loaded since. */
const LOOK = 0.7;
/** Where a basket hangs on a bent left arm, in its owner's frame. */
const CROOK = [0.295, 1.05, 0.06] as const;
const SOLD: Readonly<Record<string, string>> = {
  greens: '#7fae3c',
  bread: '#c98a45',
  harvest: '#b9b24a',
};
const SELLERS: Readonly<Record<string, string>> = {
  greens: 'market-greengrocer',
  bread: 'market-breadseller',
  harvest: 'market-harvest',
  cheese: 'market-cheesemonger',
};

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const place = new THREE.Vector3();
const turn = new THREE.Quaternion();
const size = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);
const SQUARE = new THREE.Vector3(VILLAGE_X, 1, 6);
const smooth = (t: number, from: number, to: number) => {
  const s = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return s * s * (3 - 2 * s);
};

export function MarketTrade({
  roots,
  residents,
}: {
  roots: RefObject<(THREE.Group | null)[]>;
  residents: readonly Resident[];
}) {
  const group = useRef<THREE.Group>(null);
  const crowd = useRef<THREE.Group>(null);
  const things = useMemo(() => {
    const make = (geometry: THREE.BufferGeometry, count: number) => {
      const mesh = new THREE.InstancedMesh(geometry, MARKET_MATERIAL, count);
      mesh.name = geometry.name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      for (let i = 0; i < count; i++) mesh.setMatrixAt(i, GONE);
      return mesh;
    };
    const shoppers = residents.flatMap(({ person }, index): Body[] =>
      person.id.startsWith('market-shopper') ? [{ index }] : []
    );
    const bodies = new Map(
      residents.flatMap(({ person }, index): [string, Body][] =>
        person.id.startsWith('market-') ? [[person.id, { index }]] : []
      )
    );
    for (const body of shoppers) bodies.set(residents[body.index].person.id, body);
    const pieces = make(oneOfThem(), MARKET_STALLS.length * 2);
    const colour = new THREE.Color();
    MARKET_STALLS.forEach(({ id }, i) => {
      for (const k of [0, 1]) pieces.setColorAt(2 * i + k, colour.set(SOLD[id] ?? '#ffffff'));
    });
    const counters = new THREE.Mesh(counterThings(), MARKET_MATERIAL);
    counters.name = counters.geometry.name;
    counters.castShadow = counters.receiveShadow = true;
    return {
      shoppers,
      bodies,
      cheese: bodies.get('market-cheesemonger'),
      baskets: make(shoppingBasket(), shoppers.length),
      // One to a sale, and the cheesemonger's.
      bags: make(paperBag(), MARKET_SALES.length + 1),
      pieces,
      counters,
      covers: new MarketCovers(),
      basketAt: new Map(shoppers.map(({ index }) => [index, new THREE.Matrix4()])),
    };
  }, [residents]);
  useEffect(
    () => () => {
      for (const mesh of [things.baskets, things.bags, things.pieces]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      things.counters.geometry.dispose();
      things.covers.dispose();
    },
    [things]
  );

  const company = useRef<MarketCompany | null>(null);
  const looked = useRef(0);
  useEffect(
    () => () => {
      company.current?.dispose();
      company.current = null;
    },
    [things]
  );

  useFrame(({ camera }, delta) => {
    if (!group.current) return;
    // One skin for everybody, once every one of their models is there.
    if (!company.current && (looked.current -= delta) <= 0) {
      looked.current = LOOK;
      const bodies: FarBody[] = [];
      for (const { index } of things.bodies.values()) {
        const root = roots.current[index];
        const body = root && farBodyOf(root);
        if (body) bodies.push(body);
      }
      if (bodies.length === things.bodies.size) {
        company.current = new MarketCompany(bodies, SQUARE);
        crowd.current?.add(company.current.mesh);
      }
    }
    company.current?.update(camera.position);
    const away = camera.position.distanceTo(SQUARE);
    group.current.visible = away < THINGS_SEEN;
    if (!group.current.visible) return;
    const { baskets, bags, pieces, shoppers, bodies, basketAt, cheese } = things;
    for (const { id } of MARKET_STALLS) {
      const seller = bodies.get(SELLERS[id]);
      if (seller) {
        const { person, hour } = residents[seller.index];
        things.covers.draw(id, sheetOver(person, hour));
      }
    }
    const rootOf = ({ index }: Body) => roots.current[index];
    for (const body of bodies.values()) {
      const root = rootOf(body);
      if (root && !body.right) {
        body.left = findHand(root, 'L');
        body.right = findHand(root, 'R');
      }
    }
    shoppers.forEach((body, i) => {
      const root = rootOf(body);
      const { pose, motion } = residents[body.index];
      const at = basketAt.get(body.index)!;
      if (!root || !body.left || !pose.visible) {
        baskets.setMatrixAt(i, GONE);
        at.copy(GONE);
        return;
      }
      if (pose.seated || motion.seat) {
        // Set down beside the bench's end.
        root.updateWorldMatrix(true, false);
        place.set(0.1, 0.42, 0.62).applyMatrix4(root.matrixWorld);
      } else {
        hollow(body.left, place);
        place.y -= 0.012;
        const { rain } = residents[body.index];
        if (rain && rain.open > 0) {
          // C11: that hand has the umbrella, and the basket is in the crook of the arm.
          root.updateWorldMatrix(true, false);
          a.set(...CROOK).applyMatrix4(root.matrixWorld);
          place.lerp(a, Math.min(1, rain.open * 1.5));
        }
      }
      turn.setFromAxisAngle(UP, root.rotation.y);
      at.compose(place, turn, size.setScalar(1));
      baskets.setMatrixAt(i, at);
    });
    baskets.instanceMatrix.needsUpdate = true;

    bags.visible = pieces.visible = away < BAGS_SEEN;
    if (!bags.visible) return;
    MARKET_SALES.forEach((sale, i) => {
      const seller = bodies.get(SELLERS[sale.stall]);
      const buyer = bodies.get(sale.buyer);
      const from = seller && rootOf(seller);
      const to = buyer && rootOf(buyer);
      if (!from || !to || !seller.left || !seller.right || !buyer.right) return;
      const shopper = residents[buyer.index];
      const round = (((shopper.hour % 1) + 1) % 1) * MARKET_ROUND;
      const t = ((round - sale.from + MARKET_ROUND) % MARKET_ROUND) - scriptStart(sale);
      const selling = t >= SALE.filled && t < SALE.stowed && shopper.pose.visible;
      if (!shopper.pose.visible) {
        bags.setMatrixAt(i, GONE);
        return;
      }
      const basket = basketAt.get(buyer.index)!;
      // Two bags lie side by side.
      const beside = MARKET_SALES.slice(0, i).filter((s) => s.buyer === sale.buyer).length;
      b.set(beside ? 0.035 : -0.035, -0.145, beside ? 0.05 : -0.02).applyMatrix4(basket);
      const stowed = place.copy(b);
      let yaw = to.rotation.y;
      let grown = 1;
      if (selling) {
        const inBasket = smooth(t, 16.8, SALE.stowed);
        const bought = smooth(t, SALE.given - 0.35, SALE.given + 0.35);
        const x = stowed.x;
        const y = stowed.y;
        const z = stowed.z;
        hollow(seller.right, a);
        const single = smooth(t, 12.8, 13.8);
        if (single < 1) place.copy(hollowOf(seller.left)).lerp(a, 0.5 + 0.5 * single);
        else place.copy(a);
        if (bought > 0) place.lerp(hollowOf(buyer.right), bought);
        if (t < 13) place.y -= 0.03;
        a.set(x, y, z);
        place.lerp(a, inBasket);
        yaw = from.rotation.y + Math.PI * bought;
        grown = 0.35 + 0.65 * smooth(t, SALE.filled, SALE.filled + 0.5);
      }
      turn.setFromAxisAngle(UP, yaw);
      bags.setMatrixAt(i, matrix.compose(place, turn, size.set(1, grown, 1)));
    });
    const cheeseRoot = cheese && rootOf(cheese);
    const wrapping = cheese ? ((residents[cheese.index].hour % 1) * MARKET_ROUND) % 24 : 0;
    if (cheeseRoot && cheese.left && cheese.right && residents[cheese.index].pose.visible) {
      place.copy(hollowOf(cheese.left)).lerp(hollowOf(cheese.right), 0.5);
      const single = smooth(wrapping, 16.8, 18);
      place.lerp(hollowOf(cheese.right), single);
      // Between two of them the last one waits on the low board.
      const { x, seller } = stallOf('cheese');
      a.set(VILLAGE_X + x - 0.82, 0.86, seller[1] + 0.3);
      place.lerp(a, wrapping < 10 ? 1 : 1 - smooth(wrapping, 10, 11) + smooth(wrapping, 22, 23));
      turn.setFromAxisAngle(UP, cheeseRoot.rotation.y);
      matrix.compose(place, turn, size.setScalar(0.9));
    } else matrix.copy(GONE);
    bags.setMatrixAt(MARKET_SALES.length, matrix);
    bags.instanceMatrix.needsUpdate = true;

    MARKET_STALLS.forEach((stall, i) => {
      const seller = bodies.get(SELLERS[stall.id]);
      let t = -1;
      for (const sale of MARKET_SALES) {
        if (sale.stall !== stall.id || !seller) continue;
        const round = (((residents[seller.index].hour % 1) + 1) % 1) * MARKET_ROUND;
        const into = (round - sale.from + MARKET_ROUND) % MARKET_ROUND;
        if (into < sale.until - sale.from) t = into - scriptStart(sale);
      }
      for (const k of [0, 1]) {
        const lifted = 3.1 + 2.85 * k;
        const laid = 4.35 + 2.75 * k;
        if (!seller?.right || t < lifted || t > SALE.filled) {
          pieces.setMatrixAt(2 * i + k, GONE);
          continue;
        }
        const [px, py, pz] = panOf(stall);
        a.set(px, py, pz + (k ? 0.045 : -0.045));
        place.copy(hollowOf(seller.right));
        place.y -= 0.035;
        place.lerp(a, smooth(t, laid - 0.12, laid + 0.12));
        // Into the bag as it is opened.
        const packed = 1 - smooth(t, SALE.filled - 0.5, SALE.filled);
        const long = stall.id === 'bread' ? 1.7 : 1;
        turn.setFromAxisAngle(UP, 0.6 * k);
        pieces.setMatrixAt(
          2 * i + k,
          matrix.compose(place, turn, size.set(packed, packed, packed * long))
        );
      }
    });
    pieces.instanceMatrix.needsUpdate = true;
  });

  return (
    <group ref={crowd} name="market" userData={{ noStaticBatch: true, dynamic: true }}>
      <group ref={group} name="market-trade">
        <primitive object={things.counters} dispose={null} />
        <primitive object={things.covers.mesh} dispose={null} />
        <primitive object={things.baskets} dispose={null} />
        <primitive object={things.bags} dispose={null} />
        <primitive object={things.pieces} dispose={null} />
      </group>
    </group>
  );
}
const spare = new THREE.Vector3();
const hollowOf = (hand: Hand) => hollow(hand, spare);
