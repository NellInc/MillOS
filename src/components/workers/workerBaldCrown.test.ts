import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { createBaldFringe, fringeEdges, isBareHeaded, roundBareCrown } from './workerBaldCrown';
import { createWorkerHeadClosure } from './workerHeadClosure';
import { headFrame, portraitSkin } from './workerPortrait';
import { getWorkerAppearance } from './workerTypes';

const BODIES = ['masculine', 'feminine'] as const;
type Head = {
  skin: THREE.SkinnedMesh;
  head: THREE.Object3D;
  covered: THREE.BufferGeometry;
  bare: THREE.BufferGeometry;
  crown: THREE.BufferGeometry;
  points: THREE.Vector3[];
};
const heads = new Map<string, Head>();

function headPoints(skin: THREE.SkinnedMesh, head: THREE.Object3D, g: THREE.BufferGeometry) {
  const mesh = skin.clone();
  mesh.geometry = g;
  const frame = headFrame(mesh as THREE.SkinnedMesh, head)!;
  const p = g.getAttribute('position');
  return Array.from({ length: p.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(frame)
  );
}

beforeAll(async () => {
  const { default: draco } = await import('draco3dgltf');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
  });
  for (const body of BODIES) {
    const doc = await io.readBinary(
      new Uint8Array(readFileSync(`public/models/worker/worker-${body}.glb`))
    );
    for (const ext of doc.getRoot().listExtensionsUsed()) ext.dispose();
    const bytes = await io.writeBinary(doc);
    const { scene } = await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '');
    scene.updateMatrixWorld(true);
    const head = scene.getObjectByName('Head')!;
    const parts: THREE.SkinnedMesh[] = [];
    scene.getObjectByName('Worker_Head')!.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh);
    });
    const skin = parts.find((m) => (m.material as THREE.Material).name === 'Skin')!;
    const donor = parts.find((m) => m !== skin && createWorkerHeadClosure(skin, m, head))!;
    const covered = createWorkerHeadClosure(skin, donor, head)!;
    const bare = createWorkerHeadClosure(skin, donor, head, true)!;
    skin.geometry = bare;
    const crown = roundBareCrown(skin, head)!;
    skin.geometry = crown;
    heads.set(body, {
      skin,
      head,
      covered,
      bare,
      crown,
      points: headPoints(skin, head, crown),
    });
  }
}, 30000);

describe.each(BODIES)('a bare %s head', (body) => {
  it('keeps its height, where a covered scalp is still pressed flat', () => {
    const { skin, head, covered, points } = heads.get(body)!;
    const top = (list: THREE.Vector3[]) => Math.max(...list.map((p) => p.y));
    expect(top(headPoints(skin, head, covered))).toBeCloseTo(0.203, 4);
    expect(top(points)).toBeGreaterThan(0.234);
    expect(top(points)).toBeLessThan(0.248);
  });

  it('is one smooth curve over the top: no edge of the scalp folds sharply', () => {
    const { skin, head, covered, crown } = heads.get(body)!;
    const sharpest = (g: THREE.BufferGeometry) => {
      const points = headPoints(skin, head, g);
      const first = new Map<string, number>();
      const ids = points.map((p, i) => {
        const key = p
          .toArray()
          .map((v) => Math.round(v * 1e5))
          .join();
        if (!first.has(key)) first.set(key, i);
        return first.get(key)!;
      });
      const sides = new Map<string, THREE.Vector3>();
      let worst = 0;
      for (let i = 0; i < g.index!.count; i += 3) {
        const t = [0, 1, 2].map((c) => ids[g.index!.getX(i + c)]);
        const normal = new THREE.Triangle(
          ...(t.map((v) => points[v]) as never as [THREE.Vector3, THREE.Vector3, THREE.Vector3])
        ).getNormal(new THREE.Vector3());
        for (let c = 0; c < 3; c++) {
          const pair = [t[c], t[(c + 1) % 3]];
          if (Math.min(...pair.map((v) => points[v].y)) < 0.165) continue;
          const key = pair.sort((a, b) => a - b).join();
          const other = sides.get(key);
          if (other) worst = Math.max(worst, THREE.MathUtils.radToDeg(normal.angleTo(other)));
          else sides.set(key, normal);
        }
      }
      return worst;
    };
    expect(sharpest(covered)).toBeGreaterThan(38);
    expect(sharpest(crown)).toBeLessThan(26);
  });

  it('closes on the face, which keeps its own vertices, and loses no joint weight', () => {
    const { bare, crown, points } = heads.get(body)!;
    const meta = crown.userData.workerScalpClosure as {
      triangles: number;
      sourceVertices: number;
      seam: [number, number][];
    };
    for (const [cap, face] of meta.seam)
      expect(points[cap].distanceTo(points[face])).toBeLessThan(1e-6);
    let moved = 0;
    const before = bare.getAttribute('position'),
      after = crown.getAttribute('position');
    const old = headPoints(heads.get(body)!.skin, heads.get(body)!.head, bare);
    for (let i = 0; i < meta.sourceVertices; i++) {
      if (
        before.getX(i) === after.getX(i) &&
        before.getY(i) === after.getY(i) &&
        before.getZ(i) === after.getZ(i)
      )
        continue;
      moved++;
      // Only the top of the forehead turns in, by a few millimetres.
      expect(old[i].y).toBeGreaterThan(0.155);
      expect(old[i].distanceTo(points[i])).toBeLessThan(0.009);
    }
    expect(moved).toBeGreaterThan(0);
    const weight = crown.getAttribute('skinWeight');
    for (let i = 0; i < weight.count; i++) {
      let sum = 0;
      for (let c = 0; c < 4; c++) sum += weight.getComponent(i, c);
      expect(sum).toBeCloseTo(1, 4);
    }
    for (const value of after.array) expect(Number.isFinite(value)).toBe(true);
    expect(meta.triangles).toBeLessThan(700);
  });

  it('wears a fringe that clears the ears and the spectacles and leaves the crown bare', () => {
    const { skin, head } = heads.get(body)!;
    const fringe = createBaldFringe(skin, head, body)!;
    expect(fringe.index!.count / 3).toBeLessThan(700);
    for (const name of ['position', 'normal', 'uv', 'color', 'hairFlex'])
      for (const value of fringe.getAttribute(name).array)
        expect(Number.isFinite(value)).toBe(true);
    // As it hangs: narrowed for the smaller head and lowered by the hair mount.
    const p = fringe.getAttribute('position');
    const narrow = body === 'feminine' ? 0.92 : 1;
    let front = -Infinity,
      high = -Infinity;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * narrow,
        y = p.getY(i) - 0.008,
        z = p.getZ(i);
      front = Math.max(front, z);
      high = Math.max(high, y);
      expect(Math.abs(x)).toBeLessThan(0.115);
      // The fold of the ear, and the spectacle arm that runs back to it.
      if (z > 0.022 && z < 0.055) expect(y).toBeGreaterThan(body === 'masculine' ? 0.114 : 0.106);
    }
    expect(front).toBeLessThan(0.07);
    expect(high).toBeLessThan(0.172);
    fringe.dispose();
  });
});

it('sends the fringe over the ear, down behind it, and round the nape', () => {
  for (const body of BODIES) {
    const ear = fringeEdges(85, body),
      nape = fringeEdges(180, body),
      temple = fringeEdges(62, body);
    expect(ear[0]).toBeGreaterThan(nape[0] + 0.05);
    expect(nape[1] - nape[0]).toBeGreaterThan(0.07);
    expect(temple[1] - temple[0]).toBeLessThan(0.012);
  }
});

it('is for bald people with nothing on their heads', () => {
  const bald = ['Baker/daily-loaf', 'Passenger/bus-departing', 'Passenger/millbrook-grain'].map(
    (who) => getWorkerAppearance(who.split('/')[0], '#3d5a6c', who.split('/')[1])
  );
  for (const appearance of bald) {
    expect(isBareHeaded(appearance)).toBe(true);
    expect(isBareHeaded({ ...appearance, hasHardHat: true })).toBe(false);
    expect(isBareHeaded({ ...appearance, coachRole: 'driver' })).toBe(false);
    expect(isBareHeaded({ ...appearance, workAction: 'garden' })).toBe(false);
    expect(isBareHeaded({ ...appearance, hairStyle: 'short' })).toBe(false);
  }
});

it('takes the shade of a hat off a bare brow, and off nobody else', () => {
  const shader = (bare?: boolean) => {
    const material = portraitSkin(
      new THREE.MeshPhysicalMaterial(),
      new THREE.Matrix4(),
      'masculine',
      false,
      bare
    );
    const program = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <lights_fragment_end>',
    };
    material.onBeforeCompile(program as never, undefined as never);
    return { text: program.fragmentShader, key: material.customProgramCacheKey() };
  };
  const [plain, bare] = [shader(), shader(true)];
  expect(plain.text).toContain('float brimP=smoothstep(.11,.171,faceP.y);');
  expect(plain.text).not.toContain('vPortrait.y));');
  expect(bare.text).toContain('float brimP=0.;');
  expect(bare.key).not.toBe(plain.key);
});
