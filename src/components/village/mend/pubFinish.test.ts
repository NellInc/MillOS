import { vi } from 'vitest';

vi.hoisted(() => window.history.replaceState(null, '', '/?terms=C15,F2,C10,finPub'));
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  COMMUNITY_ROSTER,
  createCommunityPose,
  layOutDoors,
  sampleCommunityPerson,
} from '../../../simulation/communityLife';
import { DOORWAYS, HOURS_PER_SECOND, passagesAt } from '../../../simulation/doorways';
import { applyForgeWindows } from '../../models/GeneratedOfficeModel';
import { createVillageRoomGeometry, solids } from '../../models/villageRoomLayout';
import { communityDetailsFlags } from '../../scenery/CommunityDetails';
import { openDoorway } from '../doors/doorCuts';
import { mendForge } from './forgeModel';
import { mendPond } from './pondWall';
import { mendPub } from './pubModel';
import { INN_STACK_RISE } from '../../../constants/pubFinish';

const loaded = new Map<string, THREE.BufferGeometry>();
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const name of ['pub', 'forge', 'duckpond']) {
    const document = await io.readBinary(readFileSync(`public/models/village/${name}.glb`));
    const primitive = document.getRoot().listMeshes()[0].listPrimitives()[0];
    const geometry = new THREE.BufferGeometry();
    for (const [key, semantic, size] of [
      ['position', 'POSITION', 3],
      ['normal', 'NORMAL', 3],
      ['uv', 'TEXCOORD_0', 2],
    ] as const) {
      const accessor = primitive.getAttribute(semantic)!;
      const values: number[] = [];
      const element: number[] = [];
      for (let i = 0; i < accessor.getCount(); i++)
        values.push(...accessor.getElement(i, element).slice(0, size));
      geometry.setAttribute(key, new THREE.Float32BufferAttribute(values, size));
    }
    geometry.setIndex(Array.from(primitive.getIndices()!.getArray()!));
    loaded.set(name, geometry);
  }
});

/** Triangles that face away from where their corners say. */
function turnedIn(geometry: THREE.BufferGeometry) {
  const { position, normal } = geometry.attributes;
  const index = geometry.index!;
  const [a, b, c, n, m] = Array.from({ length: 5 }, () => new THREE.Vector3());
  let turned = 0;
  for (let i = 0; i < index.count; i += 3) {
    const at = [0, 1, 2].map((k) => index.getX(i + k));
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, at[k]));
    m.set(0, 0, 0);
    for (const k of at) m.add(n.fromBufferAttribute(normal, k));
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    if (n.length() > 1e-9 && n.dot(m) < 0) turned += 1;
  }
  return turned;
}
/** ...but for those the delivered model has already. */
function sound(geometry: THREE.BufferGeometry, before: THREE.BufferGeometry) {
  expect(turnedIn(geometry)).toBeLessThanOrEqual(turnedIn(before));
  const { position, normal, uv } = geometry.attributes;
  for (const { array } of [position, normal, uv])
    expect(Array.from(array).every(Number.isFinite)).toBe(true);
}

describe('the inn, the forge and the pond, mended (finPub)', () => {
  it('thatches the inn for fewer triangles, its ridge against the sky and its eave cut straight', () => {
    const source = loaded.get('pub')!;
    const inn = mendPub(source);
    sound(inn, source);
    expect(inn.index!.count).toBeLessThan(source.index!.count);
    const at = inn.attributes.position;
    let [ridge, wide, deep] = [0, 0, 0];
    for (let i = 0; i < at.count; i++) {
      if (Math.abs(at.getX(i)) < 1.9) ridge = Math.max(ridge, at.getY(i));
      wide = Math.max(wide, Math.abs(at.getX(i)));
      deep = Math.max(deep, Math.abs(at.getZ(i)));
    }
    // Straw needs a steep roof: 44 degrees. Its stack stands over the ridge as it did, and
    // the house is no wider.
    source.computeBoundingBox();
    inn.computeBoundingBox();
    expect(inn.boundingBox!.max.y).toBeCloseTo(source.boundingBox!.max.y + INN_STACK_RISE, 3);
    expect(ridge).toBeGreaterThan(9);
    expect(ridge).toBeLessThan(inn.boundingBox!.max.y - 0.5);
    // And its shaft has its foot in the straw on every side.
    const shaft = solids(inn).find(
      ({ box }) => box.min.x > 2.6 && box.max.x < 3.4 && box.max.y > 9.4
    )!;
    expect(shaft.box.min.y).toBeLessThan(7);
    expect(wide).toBeLessThanOrEqual(source.boundingBox!.max.x);
    expect(deep).toBeLessThanOrEqual(source.boundingBox!.max.z);
  });

  it("carries the inn's sill to the door post and stands the uprights on it", () => {
    const parts = solids(mendPub(loaded.get('pub')!)).filter(({ slot }) => slot === 7);
    const front = parts.filter(({ box }) => box.min.z > 2.8 && box.max.z < 3.12);
    const sills = front.filter(({ box }) => box.max.y < 0.6 && box.max.x - box.min.x > 3);
    expect(sills).toHaveLength(2);
    for (const { box } of sills) {
      expect(Math.min(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThan(0.78);
      // On the footing, whose top is at 34 cm.
      expect(box.min.y).toBeLessThanOrEqual(0.339);
    }
    const uprights = front.filter(({ box }) => box.max.y - box.min.y > 4.2 && box.max.x < 2);
    expect(uprights).toHaveLength(2);
    for (const { box } of uprights)
      expect(Math.abs(box.min.y - sills[0].box.max.y)).toBeLessThan(0.02);
  });

  it('keeps the rooms behind its windows and the way through its door', () => {
    const inn = mendPub(loaded.get('pub')!);
    const rooms = createVillageRoomGeometry(inn, 'pub');
    expect(rooms).not.toBe(inn);
    expect(rooms.getAttribute('color')).toBeDefined();
    expect(openDoorway('pub', rooms)).not.toBe(rooms);
  });

  it('lays coal on the hearth and lights the near side of the anvil, with no cells in the fire', () => {
    const source = loaded.get('forge')!;
    const forge = mendForge(source);
    sound(forge, source);
    const { position: at, uv } = forge.attributes;
    let [coal, horn] = [0, 0];
    for (let i = source.attributes.position.count; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      // Coal draws with the sheet's ink; the lintel over the arch is stone.
      const ink = Math.floor(uv.getX(i) * 4) === 2 && uv.getY(i) < 0.25;
      if (x < 0.2) coal = ink ? Math.max(coal, y) : coal;
      else horn = Math.max(horn, x);
      expect(z).toBeLessThan(2.82);
    }
    expect(coal).toBeGreaterThan(0.88);
    expect(coal).toBeLessThan(1.05);
    expect(horn).toBeGreaterThan(1.65);
    const material = new THREE.MeshStandardMaterial();
    applyForgeWindows(material);
    const shader = {
      uniforms: {},
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <emissivemap_fragment>',
    } as Parameters<typeof material.onBeforeCompile>[0];
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(material.customProgramCacheKey()).toContain('millos-forge-fire-v1');
    expect(shader.fragmentShader).toContain('onAnvil');
    expect(shader.fragmentShader).not.toContain('nearest');
  });

  it('gives the pond a plain wall at least six courses high', () => {
    const source = loaded.get('duckpond')!;
    const pond = mendPond(source);
    sound(pond, source);
    expect(source.index!.count - pond.index!.count).toBeGreaterThan(9000);
    const from = source.attributes.position.count;
    const heights = Array.from({ length: pond.attributes.position.count - from }, (_, i) =>
      pond.attributes.position.getY(from + i)
    );
    // The foundation's top is at 0.54, the underside of the coping at 1.04.
    expect(Math.min(...heights)).toBeLessThan(0.54);
    expect((1.04 - 0.54) / 0.075).toBeGreaterThan(6);
    expect(Math.max(...heights)).toBeGreaterThan(1.04);
  });
});

describe("the inn's door at night (finPub)", () => {
  layOutDoors();
  const door = DOORWAYS.pub;
  const out = (x: number, z: number) =>
    (x - door.foot[0]) * Math.sin(door.yaw) + (z - door.foot[2]) * Math.cos(door.yaw);

  it('says OPEN until the door has shut behind the last who is let in', () => {
    const last = Math.max(...passagesAt('pub').map(({ shut }) => shut));
    expect(last).toBeGreaterThan(23);
    const open = (hour: number) => Boolean(communityDetailsFlags(hour, 'clear') & 2);
    expect(open(22.9)).toBe(true);
    expect(open(last - 0.001)).toBe(true);
    expect(open(last + 0.001)).toBe(false);
    expect(open(10.9)).toBe(false);
  });

  it('takes the step boot by boot: none through the stone, and no lunge', () => {
    const pose = createCommunityPose();
    for (const { who, sill } of passagesAt('pub')) {
      const person = COMMUNITY_ROSTER.find(({ id }) => id === who)!;
      const down: number[][] = [[], []];
      for (let t = -3.4; t < 2; t += 1 / 60) {
        sampleCommunityPerson(person, sill + t * HOURS_PER_SECOND, pose);
        pose.steps!.feet.forEach((foot, side) => {
          const from = out(foot.x, foot.z);
          const height = foot.y + foot.lift - door.foot[1];
          if (from < 0.45) expect(height, `${who} ${t.toFixed(2)} ${from}`).toBeGreaterThan(-0.03);
          if (foot.swing === 0 && down[side].at(-1) !== from) down[side].push(from);
        });
      }
      // From standing at the door, the first boot over the sill lands within one step.
      const [near, far] = down.map((places) => places.filter((z) => Math.abs(z) < 1.2));
      expect(near.length + far.length).toBeGreaterThan(3);
      for (const places of [near, far])
        for (let i = 1; i < places.length; i++)
          expect(Math.abs(places[i] - places[i - 1]), `${who}`).toBeLessThan(1.5);
    }
  });
});
