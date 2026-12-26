import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { setVisualTerm } from '../../runtime/visualTerms';
import { canonicalProcessMachines } from '../../simulation/materialTransport';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useProductionStore } from '../../stores/productionStore';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { buildSpoutFan } from '../flow/spoutFan';
import { createSpoutFanCraft } from '../flow/spoutFanCraft';
import { createStackSource, stepStack } from '../scenery/engine/steam';
import { createPuff } from '../trouble/plume';
import { buildGalleryCastings, buildMillFrontage } from './MillFrontage';
import {
  buildCeilingFixtures,
  buildFactoryRooflights,
  buildFactoryRooftopPlant,
  buildFactoryRoofStructure,
  type BoxInstance,
} from './OptimizedFactoryInfrastructure';
import { SKYLIGHT_SIZE, SKYLIGHT_Z } from './roofDaylight';
import {
  addRoofDustPlant,
  addSifterDuct,
  clearOfDustPlant,
  deckAt,
  DUCT_HANGERS,
  DUST_PLANT,
} from './roofDustPlant';
import { lineBreathes } from './StackVapour';

/**
 * The dust plant on the roof (B21). Working if everything on the deck stands in the
 * deck and off the roof lights, the duct indoors meets nothing it passes, the clock
 * tower stays far taller, and the stack breathes only while the line does.
 */
const sifterX = SITE_LAYOUT.machines.sifters.map((s) => s.position[0]);

const roof = (() => {
  const parts = new PlotGeometry();
  addRoofDustPlant(parts, parts, parts);
  return parts.finish();
})();
const indoors = (() => {
  const parts = new PlotGeometry();
  addSifterDuct(parts, sifterX);
  return parts.finish();
})();

const faces = (geometry: THREE.BufferGeometry): THREE.Triangle[] => {
  const p = geometry.getAttribute('position') as THREE.BufferAttribute;
  return Array.from({ length: p.count / 3 }, (_, i) =>
    new THREE.Triangle().setFromAttributeAndIndices(p, i * 3, i * 3 + 1, i * 3 + 2)
  );
};
/** How many faces enter a box, which may be turned. */
const entering = (all: readonly THREE.Triangle[], { position, scale, rotation }: BoxInstance) => {
  const back = new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(...(rotation ?? [0, 0, 0])))
    .setPosition(...position)
    .invert();
  const box = new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(),
    new THREE.Vector3(...scale)
  );
  const local = new THREE.Triangle();
  return all.filter((face) => {
    local.a.copy(face.a).applyMatrix4(back);
    local.b.copy(face.b).applyMatrix4(back);
    local.c.copy(face.c).applyMatrix4(back);
    return box.intersectsTriangle(local);
  }).length;
};
const met = (geometry: THREE.BufferGeometry, things: readonly BoxInstance[]) => {
  const all = faces(geometry);
  return things.filter((thing) => entering(all, thing) > 0).map(({ position }) => position);
};

describe('the dust plant on the roof (B21)', () => {
  const before = useProductionStore.getState();
  const sim = useGameSimulationStore.getState();
  afterEach(() => {
    setVisualTerm('artB21', 0);
    useProductionStore.setState(before);
    useGameSimulationStore.setState(sim);
  });

  it('stands in the deck, with nothing hanging far below it', () => {
    const p = roof.getAttribute('position');
    let [low, foot] = [Infinity, Infinity];
    for (let i = 0; i < p.count; i++) {
      const above = p.getY(i) - deckAt(p.getX(i));
      low = Math.min(low, above);
      if (Math.abs(p.getX(i) - DUST_PLANT.collectors.x[0]) < 2) foot = Math.min(foot, above);
    }
    // The deck is 0.36 m thick, so nothing shows from inside.
    expect(low).toBeGreaterThan(-0.34);
    expect(foot).toBeLessThan(0);
  });

  it('keeps off the roof lights and the machines that were there', () => {
    const wells = SKYLIGHT_Z.map(
      (z): BoxInstance => ({
        position: [-15, 24, z],
        scale: [SKYLIGHT_SIZE.x + 0.6, 6, SKYLIGHT_SIZE.z + 0.6],
      })
    );
    const units = buildFactoryRooftopPlant();
    expect(units.filter(clearOfDustPlant)).toHaveLength(units.length - 1);
    expect(met(roof, [...wells, ...units.filter(clearOfDustPlant)])).toEqual([]);
    expect(met(roof, buildFactoryRooflights().top)).toEqual([]);
  });

  it('runs indoors between the trusses, over the lights and clear of the fan of pipes', () => {
    const { frames, purlins } = buildFactoryRoofStructure();
    const fan = buildSpoutFan(canonicalProcessMachines());
    const pipes = [
      ...fan.routes.map(({ curve }, i) => ({ curve, radius: fan.radii[i] })),
      ...fan.slim,
    ].flatMap(({ curve, radius }) =>
      curve.getSpacedPoints(Math.ceil(curve.getLength() / 0.1)).map(
        ({ x, y, z }): BoxInstance => ({
          position: [x, y, z],
          scale: [2 * radius, 2 * radius, 2 * radius],
        })
      )
    );
    const steel = createSpoutFanCraft(fan).members.map(({ a, b, width }): BoxInstance => {
      const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
      const way = to.clone().sub(from);
      const turn = new THREE.Euler().setFromQuaternion(
        new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          way.clone().normalize()
        )
      );
      const mid = from.add(to).multiplyScalar(0.5);
      return {
        position: [mid.x, mid.y, mid.z],
        scale: [width, way.length(), width],
        rotation: [turn.x, turn.y, turn.z],
      };
    });
    // Every rod ends inside a purlin: one that stops short of it holds nothing.
    const all = faces(indoors);
    for (const x of DUCT_HANGERS) {
      const runs = purlins.filter(({ position }) => Math.abs(position[0] - x) < 0.01);
      const held = runs.reduce((sum, run) => sum + entering(all, run), 0);
      // Two rods, each of four sides of two faces.
      expect(held).toBe(16);
    }
    // They take hold of the purlins on purpose; the duct itself must pass them.
    const riser = faces(indoors).filter(
      ({ a, b, c }) => Math.min(a.z, b.z, c.z) < DUST_PLANT.duct.z + 0.6
    );
    expect(purlins.filter((purlin) => entering(riser, purlin) > 0)).toEqual([]);
    expect(
      met(indoors, [...frames, ...buildCeilingFixtures().housings, ...steel, ...pipes])
    ).toEqual([]);
  });

  it('leaves the clock tower the tallest thing by far', () => {
    roof.computeBoundingBox();
    const { trim } = buildMillFrontage();
    trim.computeBoundingBox();
    expect(trim.boundingBox!.max.y - roof.boundingBox!.max.y).toBeGreaterThan(8);
    expect(roof.boundingBox!.max.x).toBeLessThan(-15);
  });

  it('is in the picture only while its switch is on', () => {
    const count = () => {
      const { brick, trim, lamps } = buildMillFrontage();
      const { castings } = buildGalleryCastings();
      return [brick, trim, lamps, castings].map(
        (g) => g.index?.count ?? g.attributes.position.count
      );
    };
    const off = count();
    setVisualTerm('artB21', 1);
    count().forEach((n, i) => expect(n).toBeGreaterThan(off[i]));
  });

  it('breathes while a mill or a sifter works, and not when the line is stopped', () => {
    const machines = canonicalProcessMachines().map((m) => ({ ...m, status: 'running' as const }));
    useProductionStore.setState({ machines, productionSpeed: 0.8 } as never);
    expect(lineBreathes()).toBe(true);
    useProductionStore.setState({ productionSpeed: 0 });
    expect(lineBreathes()).toBe(false);
    useProductionStore.setState({
      productionSpeed: 0.8,
      machines: machines.map((m) => ({ ...m, status: 'idle' as const })),
    } as never);
    expect(lineBreathes()).toBe(false);
  });

  it('lets the last of the wisp drift away when the fan stops, and shows none on a load', () => {
    const stack = createStackSource(0, 35, 0);
    const { life, puffs } = stack.style;
    const puff = createPuff();
    const alive = (time: number, running: boolean) => {
      stack.time = time;
      stepStack(stack, running);
      let n = 0;
      for (let i = 0; i < puffs; i++) if (stack.sample!(stack, i, puff).alive) n++;
      return n;
    };
    expect(alive(1000, true)).toBe(puffs);
    expect(alive(1001, false)).toBe(puffs);
    const thinning = alive(1001 + life * 0.8, false);
    expect(thinning).toBeGreaterThan(0);
    expect(thinning).toBeLessThan(puffs);
    expect(alive(1001 + life + 3.1, false)).toBe(0);
    // Started again, it builds up from nothing; and a clock set back finds it settled.
    expect(alive(1020, true)).toBe(0);
    expect(alive(1020 + life + 1, true)).toBe(puffs);
    expect(alive(500, false)).toBe(0);
  });
});
