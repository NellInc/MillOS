import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FAIR_RIDE,
  FAIR_SOLIDS,
  rareDayBlocks,
  setRareDaySolids,
  SUPPER_SOLIDS,
  SUPPER_TABLES,
} from '../../constants/rareDayGround';
import { VILLAGE_X } from '../../constants/marketLayout';
import { RARE_DAY, rareDayNow } from '../../runtime/rareDay';
import { chronicleShifts } from '../../chronicle/schedule';
import type { Charter } from '../../chronicle/types';
import { rareDayOn } from '../../simulation/rareDays';
import { useChronicleStore } from '../../stores/chronicleStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useOperationsCampaignStore } from '../../stores/operationsCampaignStore';
import { walkingObstacleBlocks } from '../../utils/walkingObstacles';
import { farBodyOf, MarketCompany } from '../market/marketCompany';
import { createFlourTestState } from '../workers/flourTest';
import { rideAngle, rideRise } from './fairHands';
import { MOUNTS, RIDE } from './fairShapes';
import { SITTINGS } from './Supper';
import { dinerHands, mugHeld } from './supperHands';

afterEach(() => {
  setRareDaySolids([]);
  RARE_DAY.value = -1;
});

describe('ART E18: what stands in the square', () => {
  it('keeps to the north side, off the way of the market and out of the churchyard', () => {
    for (const box of [...SUPPER_SOLIDS, ...FAIR_SOLIDS]) {
      expect(box.maxZ).toBeLessThanOrEqual(-4.7);
      expect(box.minZ).toBeGreaterThanOrEqual(-11.4);
      expect(box.minX - VILLAGE_X).toBeGreaterThanOrEqual(-7.6);
      expect(box.maxX - VILLAGE_X).toBeLessThanOrEqual(10);
    }
  });

  it('stops a walker only while it is there', () => {
    const { x, z } = SUPPER_TABLES.rows[0];
    expect(walkingObstacleBlocks(VILLAGE_X + x, z)).toBe(false);
    setRareDaySolids(SUPPER_SOLIDS);
    expect(walkingObstacleBlocks(VILLAGE_X + x, z)).toBe(true);
    // One can walk between the two rows, and out again.
    const between = (SUPPER_TABLES.rows[0].z + SUPPER_TABLES.rows[1].z) / 2;
    expect(rareDayBlocks(VILLAGE_X + 0.2, between, 0.3)).toBe(false);
    setRareDaySolids(FAIR_SOLIDS);
    expect(rareDayBlocks(VILLAGE_X + FAIR_RIDE.x, FAIR_RIDE.z, 0.3)).toBe(true);
  });

  it('gives everybody at the supper a seat of their own, and hands that move without a jump', () => {
    const seats = SITTINGS.map(({ row, side, seat }) => `${row} ${side} ${seat}`);
    expect(new Set(seats).size).toBe(seats.length);
    const [now, before] = [createFlourTestState(), createFlourTestState()];
    for (const who of SITTINGS) {
      dinerHands(before, 0, who);
      for (let t = 0.05; t < 100; t += 0.05) {
        dinerHands(now, t, who);
        for (const side of ['left', 'right'] as const) {
          const [a, b] = [now[side], before[side]];
          expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.17);
          expect(a.y).toBeGreaterThan(0.75);
        }
        expect(mugHeld(t, who)).toBeLessThanOrEqual(1);
        dinerHands(before, t, who);
      }
    }
  });

  it('turns the roundabout forward only, and keeps its horses off the deck and the boards', () => {
    let last = rideAngle(0);
    for (let t = 0.1; t < 320; t += 0.1) {
      const now = rideAngle(t);
      expect(now - last).toBeGreaterThanOrEqual(-1e-9);
      expect(now - last).toBeLessThan(0.08);
      last = now;
    }
    for (const { phase } of MOUNTS)
      for (let a = 0; a < 7; a += 0.1) {
        const y = RIDE.horse + RIDE.rise * rideRise(a, phase);
        expect(y - 0.47).toBeGreaterThan(RIDE.deck);
        // A tall rider's head stays under the boards.
        expect(y + 1.15).toBeLessThan(RIDE.rim);
      }
  });
});

it('draws nothing of whoever stands close by in the shape they share from afar', () => {
  const body = (x: number) => {
    const root = new THREE.Group();
    const [near, bone] = [new THREE.Group(), new THREE.Bone()];
    const g = new THREE.BoxGeometry(0.5, 1.7, 0.3);
    const many = g.getAttribute('position').count;
    const fill = (size: number, value: number) =>
      new THREE.Float32BufferAttribute(new Float32Array(many * size).fill(value), size);
    g.setAttribute('color', fill(3, 0.5));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(many * 4), 4));
    g.setAttribute('skinWeight', fill(4, 0.25));
    const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial());
    mesh.name = 'worker-distant-body';
    mesh.bind(new THREE.Skeleton([bone]));
    root.add(near.add(mesh, bone));
    root.position.x = x;
    root.updateMatrixWorld(true);
    return farBodyOf(root)!;
  };
  const crowd = new MarketCompany([body(0), body(20)], new THREE.Vector3(), {
    out: 7,
    back: 6,
    gone: 150,
  });
  const drawn = () => crowd.mesh.geometry.drawRange.count;
  crowd.update(new THREE.Vector3(60, 0, 0));
  const both = drawn();
  expect(both).toBeGreaterThan(0);
  crowd.update(new THREE.Vector3(0, 1.7, 0));
  expect(drawn()).toBe(both / 2);
  const { index } = crowd.mesh.geometry;
  const { skinIndex } = crowd.mesh.geometry.attributes;
  for (let i = 0; i < drawn(); i++) expect(skinIndex.getX(index!.getX(i))).toBe(1);
  crowd.dispose();
});

describe('ART E18: nobody is told', () => {
  it.each(['none', 'full', 'short'] as const)(
    'brings two or more in the first thirty days of play, on the running clock (chronicle: %s)',
    (length) => {
      const [game, saga, campaign] = [
        useGameSimulationStore.getState(),
        useChronicleStore.getState(),
        useOperationsCampaignStore.getState(),
      ];
      const { status } = saga.chronicle;
      useGameSimulationStore.setState({
        gameDay: 0,
        gameTime: 10,
        gameSpeed: 3600,
        clockHolds: [],
      });
      const charter = (length === 'short' ? { length } : {}) as Charter;
      const met: string[] = [];
      for (let hour = 0; hour < 24 * 30; hour++) {
        if (length !== 'none') {
          const shift = Math.floor(hour / 8);
          useChronicleStore.setState({
            chronicle: {
              ...saga.chronicle,
              status: shift < chronicleShifts(charter) ? 'active' : 'ended',
              charter,
              shift,
              lastReportEndedAt: shift * 480,
            },
          });
          useOperationsCampaignStore.setState({ elapsedMinutes: hour * 60 });
        }
        const { gameDay } = useGameSimulationStore.getState();
        const kind = rareDayNow();
        if (kind && !met.includes(`${gameDay} ${kind}`)) met.push(`${gameDay} ${kind}`);
        // An hour of play at two game minutes a second.
        for (let second = 0; second < 30; second++)
          useGameSimulationStore.getState().tickGameTime(1);
      }
      expect(useGameSimulationStore.getState().gameDay).toBeGreaterThanOrEqual(29);
      expect(met.length).toBeGreaterThanOrEqual(2);
      expect(met.length).toBeLessThanOrEqual(7);
      // One day is one thing from morning to night.
      expect(new Set(met.map((entry) => entry.split(' ')[0])).size).toBe(met.length);
      useGameSimulationStore.setState(game);
      useChronicleStore.setState({ chronicle: { ...saga.chronicle, status } });
      useOperationsCampaignStore.setState({ elapsedMinutes: campaign.elapsedMinutes });
    }
  );

  it('has today from the calendar, and any of them for a picture', () => {
    const { gameDay } = useGameSimulationStore.getState();
    for (let day = 0; day < 40; day++) {
      useGameSimulationStore.setState({ gameDay: day });
      expect(rareDayNow()).toBe(rareDayOn(day));
    }
    RARE_DAY.value = 0;
    expect(rareDayNow()).toBeNull();
    RARE_DAY.value = 3;
    expect(rareDayNow()).toBe('fair');
    useGameSimulationStore.setState({ gameDay });
  });

  it('says nothing: no alert, line, log or label comes from any of it', () => {
    const here = join(process.cwd(), 'src/components/rareDays');
    const files = readdirSync(here)
      .filter((name) => !name.includes('.test.'))
      .map((name) => join(here, name));
    for (const file of [
      ...files,
      join(process.cwd(), 'src/runtime/rareDay.ts'),
      join(process.cwd(), 'src/simulation/rareDays.ts'),
    ]) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(
        /addAlert|paAnnounce|announce\(|useToast|useUIStore|<Html|<Text/i
      );
      expect(text, file).not.toMatch(/Date\.now|performance\.now|Math\.random/);
    }
  });
});
