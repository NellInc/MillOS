import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { roundConsoleJaw } from './consoleSculpt';
import { sculptWorkerProfile } from './workerFacialProfile';
import { headFrame, shapeCheeks } from './workerPortrait';
import { shapeWorkerLikeness } from './workerTailoring';
import { getWorkerAppearance } from './workerTypes';

it('turns the cheeks and normals without moving eye beds or reversing faces on either rig', async () => {
  const { default: draco } = await import('draco3dgltf');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco.createDecoderModule(),
  });
  for (const body of ['feminine', 'masculine'] as const) {
    const small = body === 'feminine';
    const doc = await io.readBinary(
      new Uint8Array(readFileSync('public/models/worker/worker-' + body + '.glb'))
    );
    for (const ext of doc.getRoot().listExtensionsUsed()) ext.dispose();
    const bytes = await io.writeBinary(doc);
    const { scene } = await new GLTFLoader().parseAsync(bytes.buffer as ArrayBuffer, '');
    scene.updateMatrixWorld(true);
    const skin = scene
      .getObjectByName('Worker_Head')!
      .children.find(
        (part) => (part as T.Mesh<T.BufferGeometry, T.Material>).material.name === 'Skin'
      ) as T.SkinnedMesh;
    const frame = headFrame(skin, scene.getObjectByName('Head'))!;
    const rest = skin.geometry.clone();
    shapeCheeks(rest, frame);
    sculptWorkerProfile(rest, frame, body);
    const crew = small
      ? ['meadow-post', 'gallery-1']
      : ['meadow-traveller', 'route-42-driver', 'gallery--1'];
    for (const id of crew) {
      const operator = id.startsWith('gallery-');
      const appearance = getWorkerAppearance(operator ? 'Operator' : 'Passenger', '', id);
      if (operator) {
        appearance.bodyType = body;
        appearance.hasSafetyGlasses = !small;
        appearance.hairStyle = small ? 'ponytail' : 'short';
      }
      const g = rest.clone();
      shapeWorkerLikeness(g, frame, appearance);
      const { position, normal } = g.attributes;
      const before = position.clone(),
        norms = normal.clone();
      const index = g.index!;
      roundConsoleJaw(g, frame, small);
      let moved = 0,
        turned = 0,
        least = 1;
      const old = new T.Vector3(),
        next = new T.Vector3();
      for (let i = 0; i < position.count; i++) {
        old.fromBufferAttribute(before, i).applyMatrix4(frame);
        next.fromBufferAttribute(position, i).applyMatrix4(frame);
        if (old.equals(next)) continue;
        moved++;
        expect(old.y, id).toBeLessThan(0.085);
        expect(old.distanceTo(next), id).toBeLessThan(0.01);
        old.fromBufferAttribute(norms, i);
        next.fromBufferAttribute(normal, i);
        if (old.distanceTo(next) > 0.001) turned++;
        expect(next.length(), id).toBeCloseTo(1, 4);
      }
      expect(moved, id).toBeGreaterThan(36);
      expect(turned, id).toBeGreaterThan(24);
      const tri = new T.Triangle();
      for (let k = 0; k < index.count; k += 3) {
        const a = index.getX(k),
          b = index.getX(k + 1),
          c = index.getX(k + 2);
        tri.setFromAttributeAndIndices(before, a, b, c).getNormal(old);
        tri.setFromAttributeAndIndices(position, a, b, c).getNormal(next);
        least = Math.min(least, old.dot(next));
      }
      expect(least, id).toBeGreaterThan(0.95);
    }
  }
});
