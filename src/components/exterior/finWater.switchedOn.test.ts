import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=none,E1,E3,E4,E8,finWater'));

import { canalBankHeight, canalBanks } from '../../constants/canalBanks';
import { CANAL_LEVELS, inCanalWater } from '../../constants/canalLockLayout';
import { WAY_RAILS, WAY_TREES } from '../../constants/meadowWay';
import { moveWalkingPosition, sampleWalkingGroundHeight } from '../../utils/castleNavigation';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { GardenPlot } from '../garden/gardenPlot';
import { clippedHedge } from '../scenery/clippedHedge';
import {
  SPRAY_CELL,
  SPRAY_CELLS,
  SPRAY_COLUMNS,
  sprayLevels,
} from '../scenery/valleyTrees/sprayPixels';
import { layCoping, type StoneMesh } from './canalCoping';
import { layOutMist, MIST_CARD_FIELDS } from './dawnMistLayout';
import { createRiverArchBank } from './earthFoot';
import { boatHalfBeam, createRowingBoat, deckBoards } from './lakeBoats';
import { lakeEdgeClump, lilyLeaf } from './lakeEdgePlants';
import { crossedCulvert, roadBridgePiers } from './riverCrossing';
import { createRiverCulvertGeometries } from './riverGeometry';
import { stopBed } from './stopBeds';

const EYE = 1.7;
const boxOf = (g: THREE.BufferGeometry) =>
  new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);
const sound = (g: THREE.BufferGeometry) => {
  for (const name of Object.keys(g.attributes))
    expect(Array.from(g.getAttribute(name).array).every(Number.isFinite), name).toBe(true);
};
describe("the canal's banks", () => {
  it('meet the stone a hand under its top and run out into the lawn', () => {
    expect(canalBanks()).toHaveLength(6);
    for (const { line } of canalBanks())
      for (const { x, z, nx, nz, wide, top } of line) {
        expect(top).toBeLessThan(CANAL_LEVELS.highCoping - 0.1);
        const crest = canalBankHeight(x + nx * 0.03, z + nz * 0.03);
        const half = canalBankHeight(x + nx * wide * 0.5, z + nz * wide * 0.5);
        if (crest !== null && half !== null) expect(crest).toBeGreaterThanOrEqual(half - 0.05);
      }
  });

  it('are walked on at their own height, and lead nobody into the water', () => {
    let on = 0;
    for (const { line } of canalBanks())
      for (const { x, z, nx, nz, wide } of line) {
        const [px, pz] = [x + nx * wide * 0.6, z + nz * wide * 0.6];
        const bank = canalBankHeight(px, pz);
        if (bank === null) continue;
        on++;
        expect(sampleWalkingGroundHeight(px, pz, 256)).toBeGreaterThanOrEqual(bank - 0.02);
        // Somebody who sets out from the slope toward the water stops at the stone.
        const ground = sampleWalkingGroundHeight(px, pz, 256);
        const at = { x: px, y: ground + EYE, z: pz };
        for (let i = 0; i < 24; i++)
          moveWalkingPosition(at, -nx * 0.4, -nz * 0.4, 256, true, EYE, () => false);
        expect(inCanalWater(at.x, at.z, at.y - EYE), `${px.toFixed(1)}, ${pz.toFixed(1)}`).toBe(
          false
        );
      }
    expect(on).toBeGreaterThan(80);
  });

  it('are edged with stones a metre and more long', () => {
    const row: StoneMesh = { positions: [], normals: [], uvs: [], indices: [] };
    layCoping(
      row,
      [
        [0, 0],
        [0, 12],
      ],
      1,
      1,
      1
    );
    // The ends of every upper face, along the row.
    const ends = new Set<number>();
    for (let i = 0; i < row.positions.length; i += 3)
      if (row.normals[i + 1] > 0.99) ends.add(Math.round(row.positions[i + 2] * 1000) / 1000);
    const at = [...ends].sort((a, b) => a - b);
    expect(at.length).toBeGreaterThan(12);
    for (let i = 0; i < at.length; i += 2) expect(at[i + 1] - at[i]).toBeGreaterThan(1);
  });
});

describe('the dawn mist', () => {
  it('lies no higher than a knee on the lake, some of it out over the grass', () => {
    const cards = layOutMist();
    let lawn = 0;
    for (let i = 0; i < cards.length; i += MIST_CARD_FIELDS) {
      const [x, y, z, , height] = cards.slice(i, i + 5);
      if (Math.hypot((x - 120) / 24, (z - 120) / 19) > 1) continue;
      expect(height).toBeLessThan(1.3);
      if (y > -0.1) lawn++;
    }
    expect(lawn).toBeGreaterThan(5);
  });
});

describe('the seat by the lake', () => {
  it('has a boat whose side is one curve from the beam to the stem', () => {
    const beam = { beam: 1.34 };
    let last = Infinity;
    for (let t = 0.42; t <= 1.0001; t += 0.02) {
      const half = boatHalfBeam(beam, Math.min(1, t));
      expect(half).toBeLessThanOrEqual(last);
      last = half;
    }
    expect(last).toBeLessThan(0.01);
    const boat = createRowingBoat({
      length: 4,
      beam: 1.34,
      depth: 0.46,
      hull: '#fff',
      rail: '#363',
      wood: '#a74',
      floor: 0.16,
    });
    sound(boat);
    const size = boxOf(boat).getSize(new THREE.Vector3());
    expect(size.z).toBeCloseTo(4, 0);
    expect(size.x).toBeLessThan(1.5);
    expect(boat.getAttribute('position').count / 3).toBeLessThan(900);
  });

  it('lays narrow boards that fill the deck', () => {
    const widths: number[] = [];
    const deck = new THREE.Box3();
    deckBoards(
      (g) => {
        const box = boxOf(g);
        deck.union(box);
        widths.push(box.max.z - box.min.z);
      },
      0,
      3,
      0.4,
      2
    );
    expect(widths.filter((w) => w < 0.16).length).toBeGreaterThan(16);
    expect(deck.max.z).toBeCloseTo(3, 1);
    expect(deck.max.y).toBeLessThan(0.43);
  });

  it('is edged with leaves and heads, rooted where they are told, at the cost of the rods', () => {
    for (let seed = 0; seed < 6; seed++) {
      const pieces = lakeEdgeClump(10, 0.04, 20, seed);
      let triangles = 0;
      for (const g of pieces) {
        sound(g);
        const box = boxOf(g);
        expect(box.min.y).toBeCloseTo(0.04, 1);
        expect(box.max.y).toBeLessThan(1.7);
        triangles += g.getAttribute('position').count / 3;
      }
      expect(triangles).toBeLessThan(640);
    }
    const pad = lilyLeaf(0, 1, 0, 0.3, 4);
    expect(pad.getAttribute('position').count / 3).toBe(11);
    expect(pad.getAttribute('normal').getY(0)).toBe(1);
  });
});

describe('the Meadow stop', () => {
  it('has hedges with straight sides and a level top, for fewer triangles', () => {
    const g = clippedHedge(WAY_RAILS);
    sound(g);
    const at = g.getAttribute('position');
    const [x, start, end, side] = WAY_RAILS[0];
    let [low, high] = [Infinity, 0];
    for (let z = start + 1; z < end - 1; z += 0.8) {
      let top = 0;
      for (let i = 0; i < at.count; i++)
        if (Math.abs(at.getZ(i) - z) < 0.4 && Math.abs(at.getX(i) - x + side * 0.53) < 0.1)
          top = Math.max(top, at.getY(i));
      low = Math.min(low, top);
      high = Math.max(high, top);
    }
    expect(low).toBeGreaterThan(1.2);
    expect(high - low).toBeLessThan(0.2);
    expect(g.index!.count / 3).toBeLessThan(5400);
  });

  it('keeps the way to the mill clear of trees, and has as many as before', () => {
    expect(WAY_TREES).toHaveLength(19);
    // From the yard gate to the sign and the clock.
    for (const [x, z] of WAY_TREES) expect(x < 34 && z < 118 && z > 60).toBe(false);
  });

  it('sows its beds inside a rim, well filled', () => {
    const g = new GardenPlot();
    stopBed(g, 28.9, 144.15, 150.73, 2);
    expect(g.marks.count).toBeGreaterThan(5 * 20);
    const box = boxOf(g.finish());
    expect(box.max.y).toBeLessThan(0.3);
    expect(box.max.x - box.min.x).toBeLessThan(1.25);
  });

  it('gives a birch short marks: none goes half way round', () => {
    const { data, width } = sprayLevels(0.5, false)[0];
    const column = (SPRAY_CELLS.bark % SPRAY_COLUMNS) * SPRAY_CELL;
    const row = Math.floor(SPRAY_CELLS.bark / SPRAY_COLUMNS) * SPRAY_CELL;
    let longest = 0;
    for (let y = 2; y < SPRAY_CELL - 2; y++) {
      let run = 0;
      for (let x = 0; x < 128; x++) {
        const tone = data[((row + y) * width + column + 128 + (x % 64)) * 4];
        run = tone < 130 ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
    }
    expect(longest).toBeGreaterThan(2);
    expect(longest).toBeLessThan(26);
  });
});

describe("the river's bridges", () => {
  it('has a parapet over the arch and leaves the old stone as it was', () => {
    const old = createRiverCulvertGeometries();
    const count = old.face.getAttribute('position').count;
    const now = crossedCulvert(createRiverCulvertGeometries());
    sound(now.face);
    sound(now.ring);
    expect(boxOf(now.face).max.y).toBeGreaterThan(5.4);
    expect(now.face.getAttribute('position').count - count).toBeLessThan(3 * 1400);
    // The way through stays open below the crown of the arch.
    const through = new THREE.Raycaster(new THREE.Vector3(0, 1, -20), new THREE.Vector3(0, 0, 1));
    const wall = new THREE.Mesh(now.face, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    expect(through.intersectObject(wall)).toHaveLength(0);
  });

  it('carries a lane over the mound that nothing grows through', () => {
    const bank = createRiverArchBank(-142, -145, -Math.PI / 2, 256, -0.02);
    sound(bank);
    const mesh = new THREE.Mesh(bank, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const down = new THREE.Vector3(0, -1, 0);
    for (let x = -26; x <= 26; x += 2) {
      const z = 2.45 + 0.021 * Math.max(0, Math.abs(x) - 9) ** 2;
      const [hit] = new THREE.Raycaster(new THREE.Vector3(x, 20, z), down).intersectObject(mesh);
      const colour = bank.getAttribute('color');
      // The lane is laid in gravel: redder than any grass of the bank.
      expect(
        colour.getX(hit.face!.a) + colour.getX(hit.face!.b) + colour.getX(hit.face!.c),
        `x ${x}`
      ).toBeGreaterThan(3);
    }
  });

  it('stands every beam of the road bridge on a pier that reaches the river bed', () => {
    const g = new PlotGeometry();
    roadBridgePiers(g, -0.58, -1.37);
    const box = boxOf(g.finish());
    expect(box.min.y).toBeLessThan(-10);
    expect(box.max.y).toBeLessThan(0);
    // Longer than the fifteen-metre beams at both ends.
    expect(box.min.x).toBeLessThan(-7.6);
    expect(box.max.x).toBeGreaterThan(7.6);
  });
});

describe("the shade at the avenue trees' feet", () => {
  it('stops at the trunk, so no birch wears it as a hoop', async () => {
    const { treeContact } = await import('../scenery/treeContact');
    const p = treeContact().getAttribute('position');
    for (const [x, z] of WAY_TREES) {
      let near = Infinity;
      for (let i = 0; i < p.count; i++)
        near = Math.min(near, Math.hypot(p.getX(i) - x, p.getZ(i) - z));
      expect(near).toBeGreaterThan(0.1);
      expect(near).toBeLessThan(0.6);
    }
  });
});
