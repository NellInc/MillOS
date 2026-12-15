import { afterEach, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NodeIO } from '@gltf-transform/core';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { setLocale } from '../../i18n';
import { useWindmillLearningStore as wind } from '../../stores/windmillLearningStore';
import { WindmillLearningCard } from '../ui-new/widgets/WindmillLearningCard';
import { createHenhouseInterior, FLOOR_HEN } from './henhouseSection';
import { createWindmillInteriorGeometry, WINDMILL_KERNEL_RADIUS } from './WindmillInterior';
import { sampleGrainPath } from './windmillMechanism';

afterEach(() => {
  cleanup();
  setLocale('en');
});

it('rests both pans, both perch supports and the floor hen on the actual GLB deck', async () => {
  const doc = await new NodeIO().readBinary(readFileSync('public/models/farm/coop.glb'));
  const node = doc.getRoot().listNodes()[0];
  const body = node.getMesh()!.listPrimitives()[0];
  const scale = node.getScale()[0];
  const deck = new THREE.BufferGeometry();
  deck.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(body.getAttribute('POSITION')!.getArray()!), 3)
  );
  deck.setIndex(Array.from(body.getIndices()!.getArray()!));
  deck.scale(scale, scale, scale);
  const interior = createHenhouseInterior(scale);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const y = (g: THREE.BufferGeometry, x: number, z: number, dir: number) => {
    const ray = new THREE.Raycaster(
      new THREE.Vector3(scale * x, scale * (dir === 1 ? -0.32 : -0.25), scale * z),
      new THREE.Vector3(0, dir, 0)
    );
    return ray.intersectObject(new THREE.Mesh(g, material))[0].point.y;
  };
  for (const x of [-0.3, -0.14])
    expect(y(interior.metal, x, 0.155, 1)).toBeCloseTo(y(deck, x, 0.155, -1), 6);
  for (const x of [-0.35, -0.03])
    expect(y(interior.wood, x, -0.045, 1)).toBeCloseTo(y(deck, x, -0.045, -1), 6);
  expect(FLOOR_HEN[1] * scale).toBeCloseTo(y(deck, FLOOR_HEN[0], FLOOR_HEN[2], -1), 6);
  Object.values(interior).forEach((g) => g.dispose());
  material.dispose();
  deck.dispose();
});

it('leaves a full kernel of clearance through the shoe, gallery, spout and sack mouth', () => {
  const parts = createWindmillInteriorGeometry(1);
  const grain = new THREE.Vector3(),
    nearest = new THREE.Vector3();
  // The source and these merged, non-rotating faces share the same local frame.
  const triangles: { face: THREE.Triangle; bounds: THREE.Box3 }[] = [];
  for (const g of [parts.wood, parts.stone, parts.iron, parts.cloth]) {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      const face = new THREE.Triangle();
      face.a.fromBufferAttribute(p, i);
      face.b.fromBufferAttribute(p, i + 1);
      face.c.fromBufferAttribute(p, i + 2);
      const bounds = new THREE.Box3()
        .setFromPoints([face.a, face.b, face.c])
        .expandByScalar(WINDMILL_KERNEL_RADIUS);
      triangles.push({ face, bounds });
    }
  }
  for (const stage of ['feed', 'grind', 'collect'] as const) {
    let blocked = 0;
    for (let i = 0; i <= 500; i++) {
      sampleGrainPath(stage, i / 500, grain);
      if (
        triangles.some(
          ({ face, bounds }) =>
            bounds.containsPoint(grain) &&
            face.closestPointToPoint(grain, nearest).distanceTo(grain) < WINDMILL_KERNEL_RADIUS
        )
      )
        blocked++;
    }
    expect(blocked, stage).toBe(0);
  }
  Object.values(parts).forEach((g) => g.dispose());
});

it('turns the cutaway by hand on a walk and gives it back to the wind on reset, step or exit', () => {
  const release = wind.getState().registerModel();
  try {
    wind.getState().start('walk');
    render(<WindmillLearningCard fromWalk />);
    const range = screen.getByRole('slider', { name: 'Turn the sails' });
    fireEvent.change(range, { target: { value: '30' } });
    expect(range).toHaveAttribute('aria-valuetext', 'Sails 30°, runner stone 360°');
    expect(wind.getState().sailDegrees).toBe(30);
    act(() => setLocale('pt-BR'));
    expect(screen.getByRole('slider', { name: 'Girar as velas' })).toHaveAttribute(
      'aria-valuetext',
      'Velas 30°, mó móvel 360°'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Voltar à força do vento' }));
    expect(range).toHaveFocus();
    expect(wind.getState().sailDegrees).toBeNull();
    fireEvent.keyDown(range, { key: 'Home' });
    expect(wind.getState().sailDegrees).toBe(0);
    act(() => {
      wind.getState().answer('runner');
      wind.getState().next();
    });
    expect(wind.getState()).toMatchObject({ stage: 'feed', sailDegrees: null });
    act(() => {
      wind.getState().turnSails(120);
      wind.getState().turnSails(NaN);
    });
    expect(wind.getState().sailDegrees).toBe(90);
    act(() => wind.getState().back());
    expect(wind.getState().sailDegrees).toBeNull();
    act(() => {
      wind.getState().turnSails(17);
      wind.getState().close();
      wind.getState().turnSails(16);
    });
    expect(wind.getState()).toMatchObject({ open: false, sailDegrees: null });
  } finally {
    act(release);
    wind.setState(wind.getInitialState());
  }
});
