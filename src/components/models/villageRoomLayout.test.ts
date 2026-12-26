import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createCottageRoomGeometry,
  createVillageRoomGeometry,
  EVENING,
  VILLAGE_WINDOWS,
} from './villageRoomLayout';
import { ROOM_KINDS } from './villageRoomPictures';
import { VILLAGE_HOMES } from '../scenery/VillageGardens';

type Building = keyof typeof VILLAGE_WINDOWS;
const BUILDINGS = Object.keys(VILLAGE_WINDOWS) as Building[];
const loaded = new Map<Building, THREE.BufferGeometry>();

beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const building of BUILDINGS) {
    const document = await io.readBinary(readFileSync(`public/models/village/${building}.glb`));
    const primitive = document.getRoot().listMeshes()[0].listPrimitives()[0];
    const geometry = new THREE.BufferGeometry();
    for (const [name, semantic, size] of [
      ['position', 'POSITION', 3],
      ['normal', 'NORMAL', 3],
      ['uv', 'TEXCOORD_0', 2],
    ] as const) {
      const accessor = primitive.getAttribute(semantic)!;
      const values = new Float32Array(accessor.getCount() * size);
      const element: number[] = [];
      for (let i = 0; i < accessor.getCount(); i++) {
        accessor.getElement(i, element);
        values.set(element.slice(0, size), i * size);
      }
      geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
    }
    geometry.setIndex(Array.from(primitive.getIndices()!.getArray()!));
    loaded.set(building, geometry);
  }
});

/** Every window's numbers, once each. */
function windowsOf(geometry: THREE.BufferGeometry) {
  const at = geometry.getAttribute('roomAt');
  const pane = geometry.getAttribute('roomPane');
  const kind = geometry.getAttribute('roomKind');
  const found = new Map<
    string,
    { corners: number[][]; kind: number; evening: number; half: number[] }
  >();
  for (let i = 0; i < at.count; i++) {
    if (kind.getY(i) === 0) continue;
    const middle = [at.getX(i) - pane.getX(i), at.getY(i) - pane.getY(i)].map((n) => n.toFixed(2));
    const p = geometry.getAttribute('position');
    const face =
      Math.abs(p.getX(i)) > 100 ? 0 : Math.round(p.getX(i)) * 100 + Math.round(p.getZ(i));
    const key = `${middle.join()}|${kind.getX(i)}|${Math.round(face / 3)}`;
    const entry = found.get(key) ?? {
      corners: [],
      kind: kind.getX(i),
      evening: kind.getW(i),
      half: [pane.getZ(i), pane.getW(i)],
    };
    entry.corners.push([at.getX(i), at.getY(i), at.getZ(i), at.getW(i)]);
    found.set(key, entry);
  }
  return [...found.values()];
}

describe('rooms behind the village windows', () => {
  it.each(BUILDINGS)('finds the windows of the %s and clears their glass', (building) => {
    const source = loaded.get(building)!;
    const furnished = createVillageRoomGeometry(source, building);
    expect(furnished).not.toBe(source);
    // Never more triangles than before: the shelf and the strips are gone.
    expect(furnished.index!.count).toBeLessThan(source.index!.count);
    expect(windowsOf(furnished)).not.toHaveLength(0);
    for (const { corners } of windowsOf(furnished))
      for (const [x, y, width, height] of corners) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(width);
        expect(y).toBeGreaterThan(0.3);
        expect(y).toBeLessThan(height);
      }
  });

  it('leaves a building it does not know alone', () => {
    const box = new THREE.BoxGeometry(4, 4, 4);
    expect(createVillageRoomGeometry(box, 'school')).toBe(box);
  });

  it('puts every cottage window in a room, and not all alike at night', () => {
    const evenings: number[] = [];
    VILLAGE_HOMES.forEach((home, index) => {
      const glass = createCottageRoomGeometry(home.glass, index);
      const kind = glass.getAttribute('roomKind');
      const at = glass.getAttribute('roomAt');
      expect(glass.getAttribute('position').count).toBe(home.glass.getAttribute('position').count);
      for (let i = 0; i < kind.count; i++) {
        expect(kind.getY(i)).not.toBe(0);
        expect(ROOM_KINDS[kind.getX(i)]).toBeDefined();
        expect(at.getX(i)).toBeGreaterThan(0);
        expect(at.getX(i)).toBeLessThan(at.getZ(i));
        expect(at.getY(i)).toBeLessThan(at.getW(i) + 0.2);
      }
      for (let i = 0; i < kind.count; i += 24) evenings.push(kind.getW(i));
    });
    for (const state of [EVENING.dark, EVENING.lit, EVENING.drawn])
      expect(evenings).toContain(state);
  });
});
