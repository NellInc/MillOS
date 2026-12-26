import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const stage = vi.hoisted(() => ({
  on: true,
  assets: {} as Record<string, unknown>,
  model: null as unknown,
}));
vi.mock('../../../runtime/artSwitches', async (real) => ({
  ...(await real<object>()),
  artOn: (id: string) => id === 'C8' || (id === 'C6' && stage.on),
}));
vi.mock('@react-three/fiber', () => ({
  useFrame: () => {},
  createPortal: (children: React.ReactNode) => children,
}));
vi.mock('../../../utils/dracoLoader', () => ({
  useDracoGLTF: (path: string) => stage.assets[/feminine/.test(path) ? 'feminine' : 'masculine'],
}));
vi.mock('three/addons/utils/SkeletonUtils.js', async (real) => {
  const { clone } = await real<{ clone: (o: THREE.Object3D) => THREE.Object3D }>();
  return { clone: (scene: THREE.Object3D) => (stage.model = clone(scene)) };
});
import { WorkerModel } from '../../models/WorkerModel';
import { CAST } from '../workerCast';
import { getWorkerAppearance } from '../workerTypes';
import { mergeHair, scalpHair, whiskers } from './faceHair';
import { FACES, faceFor, MOODS, shapeOf, type HairCut } from './faceLooks';
import { createHeadForm, REST } from './headForm';
import { createHeadSkin } from './headSkin';

const appearanceOf = (id: string, on = true) => {
  stage.on = on;
  const a = getWorkerAppearance('Resident', '#597665', id);
  stage.on = true;
  return a;
};
const bodyOf = (id: string) => appearanceOf(id).bodyType;
const formOf = (id: string) => {
  const look = FACES[id];
  return createHeadForm(bodyOf(id), shapeOf(look), { ...REST, ...MOODS[look.mood].mouth });
};
const skinOf = (id: string) => {
  const mood = MOODS[FACES[id].mood];
  return createHeadSkin(formOf(id), {
    lids: mood,
    mouth: { ...REST, ...mood.mouth },
    ears: true,
    ruddy: 0,
    stubble: 0,
    bones: { head: 0, neck: 1, chest: 2 },
  });
};

beforeAll(async () => {
  const { default: draco } = await import('draco3dgltf');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
  });
  for (const body of ['masculine', 'feminine']) {
    const doc = await io.readBinary(
      new Uint8Array(readFileSync(`public/models/worker/worker-${body}.glb`))
    );
    for (const ext of doc.getRoot().listExtensionsUsed()) ext.dispose();
    const bytes = await io.writeBinary(doc);
    stage.assets[body] = await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '');
  }
}, 60_000);
afterEach(cleanup);

describe('Faces, hair and glasses (C6)', () => {
  it('gives nobody a face of their own while it is off', () => {
    expect(appearanceOf('mill-operator-west', false).face).toBeUndefined();
    expect(appearanceOf('mill-operator-west').face).toBe(FACES['mill-operator-west']);
  });

  it('writes a face for everybody in the cast, no two alike', () => {
    expect(Object.keys(FACES).sort()).toEqual(Object.keys(CAST).sort());
    const seen = new Set(Object.values(FACES).map((f) => JSON.stringify(f)));
    expect(seen.size).toBe(Object.keys(FACES).length);
    // More than half a dozen cuts and moods are really worn.
    expect(new Set(Object.values(FACES).map((f) => f.cut)).size).toBeGreaterThan(6);
    expect(new Set(Object.values(FACES).map((f) => f.mood)).size).toBeGreaterThan(6);
  });

  it('draws the same face every time for somebody without one', () => {
    const a = appearanceOf('a-stranger'),
      b = appearanceOf('another-stranger');
    expect(faceFor(a)).toEqual(faceFor({ ...a }));
    expect(faceFor(a)).not.toEqual(faceFor(b));
  });

  it('keeps every head whole: real numbers, and triangles that turn outwards', () => {
    for (const id of Object.keys(FACES)) {
      const { geometry, near, far, tiny } = skinOf(id);
      const p = geometry.getAttribute('position'),
        n = geometry.getAttribute('normal');
      expect([...p.array, ...n.array].every(Number.isFinite), id).toBe(true);
      expect(geometry.index!.count).toBe(near + far + tiny);
      expect(near / 3).toBeLessThan(7600);
      expect(far / 3).toBeLessThan(2100);
      expect(tiny / 3).toBeLessThan(640);
      // The forehead's normals look forwards, the nape's back.
      let front = 0,
        back = 0;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) < 0.13 || p.getY(i) > 0.15) continue;
        if (p.getZ(i) > 0.1) front += n.getZ(i);
        if (p.getZ(i) < -0.07) back += n.getZ(i);
      }
      expect(front, id).toBeGreaterThan(0);
      expect(back, id).toBeLessThan(0);
    }
  });

  it('gives every point that any distance draws a side to be lit from', () => {
    // A point only the lighter drawings used had no normal, and was drawn black.
    for (const id of ['mill-operator-west', 'mill-packer', 'village-baker', 'bus-arriving']) {
      const a = appearanceOf(id),
        form = formOf(id),
        skin = skinOf(id);
      const hair = mergeHair([
        scalpHair(form, FACES[id].cut),
        whiskers(form, skin, skin.grid, a.moustache, a.beard),
      ]);
      for (const [index, normal] of [
        [skin.geometry.index!.array, skin.geometry.getAttribute('normal').array],
        [hair.index, hair.normal],
      ] as const) {
        const dark = Array.from(index).filter(
          (i) => Math.hypot(normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]) < 0.9
        );
        expect(dark, id).toEqual([]);
      }
    }
  });

  it('ties every whisker to the skin right under it, so that no turn of the head shows a gap', () => {
    for (const id of ['mill-operator-west', 'gallery--1', 'bus-arriving']) {
      const a = appearanceOf(id),
        skin = skinOf(id),
        at = skin.geometry.getAttribute('position').array;
      const hair = mergeHair([
        whiskers(formOf(id), skin, skin.grid, a.moustache ?? 'natural', a.beard ?? 'short'),
      ]);
      let edge = 0;
      for (let i = 0; i < hair.skin.length; i++) {
        let far = 0,
          whole = 0;
        for (let c = 0; c < 3; c++) whole += hair.share[i * 3 + c];
        for (let q = 0; q < 3; q++) {
          let under = 0;
          for (let c = 0; c < 3; c++)
            under += hair.share[i * 3 + c] * at[hair.from[i * 3 + c] * 3 + q];
          far += (under - hair.position[i * 3 + q]) ** 2;
        }
        expect(whole).toBeCloseTo(1, 4);
        if (far < 0.0005 ** 2) edge++;
      }
      // Along its edge a beard lies on the skin itself, between the skin's own points too.
      expect(edge, id).toBeGreaterThan(120);
    }
  });

  it('closes the lids until they meet, and opens the mouth below the upper lip', () => {
    for (const id of ['mill-engineer', 'mill-supervisor', 'village-gardener']) {
      const { geometry, moving } = skinOf(id);
      const p = geometry.getAttribute('position');
      const rims = new Map<number, number[]>();
      moving.lidIds.forEach((vertex, k) => {
        if (k % 5 !== 1) return;
        const x = Math.round(p.getX(vertex) * 1e4);
        rims.set(x, [...(rims.get(x) ?? []), p.getY(vertex) + moving.blink[k * 3 + 1]]);
      });
      const pairs = [...rims.values()].filter((y) => y.length === 2);
      expect(pairs.length, id).toBeGreaterThan(8);
      for (const [a, b] of pairs) expect(Math.abs(a - b), id).toBeLessThan(0.0022);
      let drop = 0;
      for (let k = 1; k < moving.open.length; k += 3) drop = Math.min(drop, moving.open[k]);
      expect(drop, id).toBeLessThan(-0.005);
      expect(drop, id).toBeGreaterThan(-0.02);
    }
  });

  it('lies flat under a helmet in every cut', () => {
    const cuts: HairCut[] = ['crop', 'parted', 'quiff', 'swept', 'curls', 'afro', 'tousled', 'bob'];
    for (const cut of cuts) {
      const { position } = scalpHair(formOf('mill-packer'), cut, { top: 152, side: 95, back: 113 });
      for (let i = 0; i < position.length; i += 3) {
        const [x, y, z] = position.slice(i, i + 3);
        // The shell's own wall: 99 mm at the sides, 131 behind, from its rim upwards.
        if (y > 118) expect(Math.abs(x), cut).toBeLessThan(99);
        if (y > 118 && x > -20 && x < 20 && z < 0) expect(z, cut).toBeGreaterThan(-122);
      }
    }
  });

  it('takes the place of the lids, lips and hair a person had, and leaves nothing behind', () => {
    const motion = {
      activity: 'idle' as const,
      groundSpeed: 0,
      seated: false,
      phase: 0,
      enabled: true,
    };
    const drawn = (on: boolean) => {
      const appearance = appearanceOf('village-shopkeeper', on);
      stage.on = on;
      const view = render(<WorkerModel appearance={appearance} motion={motion} />);
      const model = stage.model as THREE.Group;
      const names: string[] = [];
      const kept = new Set<THREE.BufferGeometry>();
      model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible || !(m.material as THREE.Material).visible) return;
        if (m.name.startsWith('worker-distant')) return;
        names.push((m.material as THREE.Material).name || m.name);
        kept.add(m.geometry);
      });
      const fittings = view.container.querySelectorAll('mesh').length;
      return { view, names, kept, fittings };
    };
    const old = drawn(false);
    old.view.unmount();
    const now = drawn(true);
    // Lids, lips, the cut and the moustache were four drawings beside the skin and brows.
    expect(now.names.length + now.fittings, `${old.names} | ${now.names}`).toBeLessThanOrEqual(
      old.names.length + old.fittings - 4
    );
    const gone = vi.fn();
    const own = [...now.kept].filter((g) => g.getAttribute('color') && g.drawRange.count < 1e6);
    expect(own.length).toBeGreaterThanOrEqual(2);
    own.forEach((g) => g.addEventListener('dispose', gone));
    now.view.unmount();
    expect(gone).toHaveBeenCalledTimes(own.length);
    stage.on = true;
  });
});
