import * as THREE from 'three';
import { expect, it, vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=none,F2,C8,C10'));
const { COMMUNITY_ROSTER, createCommunityPose, sampleCommunityPerson } =
  await import('../../simulation/communityLife');
const { COVERING, MARKET_SALES, saleSecond, sheetOver } =
  await import('../../simulation/marketDay');
const { SQUARE_THINGS, VILLAGE_X, stallOf } = await import('../../constants/marketLayout');
const { walkingObstacleAt } = await import('../../utils/walkingObstacles');
const { sampleWalkingGroundHeight } = await import('../../utils/castleNavigation');
const { createFlourTestState } = await import('../workers/flourTest');
const { SALE, scriptStart, sellerHands, shopperHands } = await import('./marketHands');
const { KEEPERS, isThere } = await import('./keepers');
const { keeperThing } = await import('./keeperThings');
const { FAR, MarketCompany, farBodyOf } = await import('./marketCompany');

const market = COMMUNITY_ROSTER.filter(({ id }) => id.startsWith('market-'));
const poses = market.map(() => createCommunityPose());
const at = (hour: number) =>
  market.map((person, i) => {
    sampleCommunityPerson(person, hour, poses[i]);
    return poses[i];
  });

it('adds the market after everybody a save already knows', () => {
  expect(COMMUNITY_ROSTER.slice(-market.length)).toEqual(market);
  expect(market).toHaveLength(9);
});

it('has every counter kept and at least three shoppers in the square through the middle of the day', () => {
  for (let hour = 11; hour < 15; hour += 0.05) {
    const here = at(hour);
    const seen = (kind: RegExp) => market.filter((p, i) => kind.test(p.id) && here[i].visible);
    expect(seen(/greengrocer|breadseller|harvest|cheesemonger/)).toHaveLength(4);
    expect(seen(/shopper/).length).toBeGreaterThanOrEqual(3);
  }
});

it('walks round every stall, bench and tub, and round each other', () => {
  // They come, go round once (every round is the same), and go home.
  for (let hour = 7.5; hour < 18; hour += 0.004) {
    if (hour > 10.2 && hour < 15.4) hour = 15.4;
    const here = at(hour);
    here.forEach(({ position: [x, , z], visible }, i) => {
      if (!visible) return;
      const body = market[i].mobility ? 0.33 : 0.22;
      const where = `${market[i].id} at ${hour.toFixed(3)}`;
      for (const [cx, cz, radius] of SQUARE_THINGS)
        expect(Math.hypot(x - VILLAGE_X - cx, z - cz), where).toBeGreaterThan(radius + body - 0.02);
      // Up against a counter to serve or be served, and never in it.
      expect(walkingObstacleAt(x, z, 0.12)?.id ?? '', where).not.toMatch(/^market-/);
      here.forEach((other, k) => {
        if (k <= i || !other.visible) return;
        const gap = Math.hypot(x - other.position[0], z - other.position[2]);
        expect(gap, `${where} by ${market[k].id}`).toBeGreaterThan(0.75);
      });
    });
  }
}, 30_000);

it('brings the seller in a wheelchair down the town hall’s ramp and back up it, not under it', () => {
  const seller = market.findIndex(({ mobility }) => mobility === 'wheelchair');
  const { open, close } = market[seller].day!;
  let high = 0;
  for (const from of [open, close - 0.2])
    for (let hour = from + 1e-4; hour < from + 0.2 - 1e-4; hour += 0.001) {
      const [x, y, z] = at(hour)[seller].position;
      // To 3 cm: the sill of the town hall's door has a small ramp of its own, 2 cm high.
      const off = Math.abs(y - sampleWalkingGroundHeight(x, z, 128));
      expect(off, `${hour.toFixed(3)} at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeLessThan(0.03);
      high = Math.max(high, y);
    }
  expect(high).toBeCloseTo(0.8, 2);
});

it('has every counter covered from when its seller goes until they are back, and never in a sale', () => {
  for (const person of market.filter(({ role }) => role === 'Stallholder')) {
    expect(sheetOver(person, 5)).toBe(1);
    expect(sheetOver(person, 22)).toBe(1);
    for (let hour = 9; hour < 16; hour += 0.05) expect(sheetOver(person, hour)).toBe(0);
    // Whenever it moves, the one who moves it stands at the counter.
    let moved = 0;
    for (let second = 0; second < 24 * 120; second += 0.5) {
      const over = sheetOver(person, second / 120);
      if (over === 0 || over === 1) continue;
      moved += 0.5;
      sampleCommunityPerson(person, second / 120, poses[0]);
      expect(poses[0].visible).toBe(true);
      const near = person.stops.map(({ position: [x, , z] }) =>
        Math.hypot(poses[0].position[0] - x, poses[0].position[2] - z)
      );
      expect(Math.min(...near), `${person.id} at ${second}`).toBeLessThan(0.05);
    }
    expect(Math.abs(moved - 2 * COVERING)).toBeLessThan(2);
  }
});

it('hands the bag over where both hands are', () => {
  expect(MARKET_SALES.length).toBeGreaterThanOrEqual(6);
  const seller = createFlourTestState();
  const buyer = createFlourTestState();
  for (const sale of MARKET_SALES) {
    expect(scriptStart(sale), sale.buyer).toBeGreaterThanOrEqual(0);
    const hour = 12 + (sale.from + scriptStart(sale) + SALE.given) / 120;
    expect(saleSecond(sale, hour)).toBeGreaterThan(0);
    sellerHands(seller, sale.stall, hour, { sale: null, second: 0 });
    shopperHands(buyer, sale.buyer, 'Buying', hour);
    const { seller: from, customer: to } = stallOf(sale.stall);
    // One faces +x and the other -x, so ahead is x and to the left is -z, and +z.
    const gap = [
      to[0] - buyer.right.z - (from[0] + seller.right.z),
      to[1] + buyer.right.x - (from[1] - seller.right.x),
      buyer.right.y - seller.right.y,
    ];
    expect(Math.hypot(...gap), `${sale.stall} to ${sale.buyer}`).toBeLessThan(0.25);
  }
});

it('stands the keepers clear of walls, with whatever they hold made', () => {
  const state = createFlourTestState();
  for (const who of KEEPERS) {
    if (!who.indoors) expect(walkingObstacleAt(who.at[0], who.at[2], 0.2), who.id).toBeNull();
    for (const kind of who.things ?? [])
      expect(keeperThing(kind).getAttribute('position').count).toBeGreaterThan(20);
    for (let second = 0; second < 30; second += 0.1) {
      who.hands?.(state, second, 12);
      for (const hand of [state.left, state.right]) {
        expect(Math.hypot(hand.x, hand.z), `${who.id} at ${second}`).toBeLessThan(1);
        expect(Math.hypot(hand.fx, hand.fy, hand.fz)).toBeGreaterThan(0.2);
      }
    }
  }
  expect(KEEPERS.filter((who) => isThere(who, 12)).length).toBeGreaterThanOrEqual(8);
  expect(KEEPERS.filter((who) => isThere(who, 3))).toHaveLength(0);
});

it('draws the far ones as one skin on their own bones, and only the far ones', () => {
  const person = (x: number) => {
    const root = new THREE.Group();
    const near = new THREE.Group();
    const bone = new THREE.Bone();
    const geometry = new THREE.BoxGeometry(0.4, 1.7, 0.3, 4, 12, 4);
    const { count } = geometry.attributes.position;
    const each = (size: number, first: number) =>
      new Float32Array(count * size).map((_, i) => (i % size ? 0 : first));
    geometry.setAttribute('color', new THREE.BufferAttribute(each(3, 1), 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(each(4, 0), 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(each(4, 1), 4));
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'worker-distant-body';
    mesh.add(bone);
    mesh.bind(new THREE.Skeleton([bone]));
    near.add(mesh);
    root.add(near);
    root.position.x = x;
    root.updateMatrixWorld(true);
    return farBodyOf(root)!;
  };
  const bodies = [person(0), person(60)];
  const company = new MarketCompany(bodies, new THREE.Vector3());
  company.update(new THREE.Vector3());
  expect(bodies.map(({ near }) => near.visible)).toEqual([true, false]);
  expect(company.mesh.visible).toBe(true);
  company.mesh.skeleton.update();
  const reach = new THREE.Box3();
  const corner = new THREE.Vector3();
  const spans = [0, 1].map((which) => {
    reach.makeEmpty();
    const { count } = company.mesh.geometry.attributes.position;
    for (let i = 0; i < count; i++)
      if (company.mesh.geometry.attributes.skinIndex.getX(i) === which)
        reach.expandByPoint(
          company.mesh.applyBoneTransform(
            i,
            corner.fromBufferAttribute(
              company.mesh.geometry.attributes.position as THREE.BufferAttribute,
              i
            )
          )
        );
    return reach.clone();
  });
  expect(spans[0].getSize(corner).length()).toBeLessThan(1e-6);
  expect(spans[1].getCenter(corner).x).toBeCloseTo(60, 1);
  company.update(new THREE.Vector3(60 + FAR.gone + 5, 0, 0));
  expect(company.mesh.visible).toBe(false);
  company.dispose();
  expect(bodies.every(({ near }) => near.visible)).toBe(true);
});
