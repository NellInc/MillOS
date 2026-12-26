import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { createShopDisplayGeometry, SHOP_DISPLAY_ITEM_GRID } from './GeneratedOfficeModel';
import { createBarnJoineryGeometry } from '../scenery/AuthoredPropTrim';
import { GeneratedBody, GeneratedBoundary, GeneratedModel } from './GeneratedModel';
import { applyBatchWorldSurface, hasWorldSurface } from '../../utils/worldSurface';

const holder = vi.hoisted(() => ({ scene: null as THREE.Group | null }));
vi.mock('../../utils/dracoLoader', () => ({ useDracoGLTF: () => ({ scene: holder.scene }) }));
afterEach(cleanup);
// Real GLB decodes and whole-geometry sweeps. After the fast paths below, the
// slowest (the five delivered goods) still took 16.0-17.6 s at ~50 runnable per core
// beside a render (2026-10-20), against the 10 s default.
vi.setConfig({ testTimeout: 60_000 });

/**
 * Per-vertex assertions over delivered GLBs, without a matcher call per
 * component. `holds` restates the matcher's own pass rule (`Object.is` for
 * `toBe`, `|a - b| < 10^-d / 2` for `toBeCloseTo`); only where it is false does
 * `assert` run the original matcher, which then decides and reports. A passing
 * sweep is a plain loop. The barn and shop sweeps made ~10^5 matcher calls
 * (29.8 s and 11.2 s at ~450 runnable per core, 2026-10-20).
 */
function sweep(count: number, holds: (i: number) => boolean, assert: (i: number) => void): void {
  for (let i = 0; i < count; i++) if (!holds(i)) assert(i);
}
const closeTo = (actual: number, expected: number, digits: number) =>
  Math.abs(expected - actual) < 10 ** -digits / 2;
/** `toEqual` for whole buffers, as in workerPose.test.ts: a plain loop decides
 * the common case and anything else goes to the matcher for its verdict. */
function expectSameArray(actual: ArrayLike<number>, expected: ArrayLike<number>): void {
  if (actual.constructor === expected.constructor && actual.length === expected.length) {
    let same = true;
    for (let i = 0; i < actual.length && same; i++) same = Object.is(actual[i], expected[i]);
    if (same) return;
  }
  expect(actual).toEqual(expected);
}

it('retains shadow defaults while allowing authored no-reception meshes', () => {
  const source = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  source.add(mesh);
  holder.scene = source;
  const clones: THREE.Group[] = [];
  const original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => {
    const clone = original(recursive);
    clones.push(clone);
    return clone;
  });
  const view = render(<GeneratedModel asset="stationCounter" />);
  expect((clones[0].children[0] as THREE.Mesh).receiveShadow).toBe(true);
  view.rerender(<GeneratedModel asset="stationCounter" receiveShadow={false} />);
  expect((clones[1].children[0] as THREE.Mesh).receiveShadow).toBe(false);
  expect((clones[1].children[0] as THREE.Mesh).castShadow).toBe(true);
  expect((clones[1].children[0] as THREE.Mesh).geometry).toBe(mesh.geometry);
  expect(mesh.receiveShadow).toBe(false);
  view.unmount();
  render(<GeneratedBody asset="stationCounter" receiveShadow={false} fallback={null} />);
  expect((clones.at(-1)!.children[0] as THREE.Mesh).receiveShadow).toBe(false);
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});

it('leaves unmatched geometry variants authored without loading the child', () => {
  const child = vi.fn(() => <span>Loaded</span>);
  const Child = child;
  const view = render(
    <GeneratedBoundary enabled={false} fallback={<span>Authored</span>}>
      <Child />
    </GeneratedBoundary>
  );
  expect(screen.getByText('Authored')).toBeInTheDocument();
  expect(child).not.toHaveBeenCalled();
  view.rerender(
    <GeneratedBoundary fallback={<span>Authored</span>}>
      <Child />
    </GeneratedBoundary>
  );
  expect(screen.getByText('Loaded')).toBeInTheDocument();
});

it('preserves mixed authored shadow flags and explicit per-instance overrides', () => {
  const source = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  mesh.userData = { authoredCastShadow: false, authoredReceiveShadow: true };
  source.add(mesh);
  holder.scene = source;
  let clone: THREE.Group;
  const original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => (clone = original(recursive)));
  const view = render(<GeneratedModel asset="stationCounter" />);
  expect((clone!.children[0] as THREE.Mesh).castShadow).toBe(false);
  expect((clone!.children[0] as THREE.Mesh).receiveShadow).toBe(true);
  view.rerender(
    <GeneratedBody asset="stationCounter" castShadow receiveShadow={false} fallback={null} />
  );
  expect((clone!.children[0] as THREE.Mesh).castShadow).toBe(true);
  expect((clone!.children[0] as THREE.Mesh).receiveShadow).toBe(false);
  expect(mesh.receiveShadow).toBe(false);
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});

it('draws closed double-faced assets front-side only, on an owned material it disposes', () => {
  const source = new THREE.Group();
  const shared = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), shared);
  source.add(mesh);
  holder.scene = source;
  let clone: THREE.Group;
  const original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => (clone = original(recursive)));
  const view = render(<GeneratedModel asset="dockCanopyStructure" />);
  const owned = (clone!.children[0] as THREE.Mesh).material as THREE.Material;
  expect(owned).not.toBe(shared);
  expect(owned.side).toBe(THREE.FrontSide);
  expect(shared.side).toBe(THREE.DoubleSide);
  const dispose = vi.spyOn(owned, 'dispose');
  view.unmount();
  expect(dispose).toHaveBeenCalled();

  // An asset with genuinely single-sheet parts keeps its authored DoubleSide.
  render(<GeneratedModel asset="brickCarport" />);
  expect(((clone!.children[0] as THREE.Mesh).material as THREE.Material).side).toBe(
    THREE.DoubleSide
  );
  mesh.geometry.dispose();
  shared.dispose();
});

it('keeps an empty 3D fallback empty when an optional model fails', () => {
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const FailedModel = () => {
    throw new Error('Optional model unavailable');
  };
  try {
    const view = render(
      <GeneratedBoundary fallback={null}>
        <FailedModel />
      </GeneratedBoundary>
    );
    expect(view.container).toBeEmptyDOMElement();
    expect(screen.queryByText('Something went wrong')).toBeNull();
  } finally {
    errorLog.mockRestore();
  }
});

it('installs each real shop trade on a private material, keeping shared body and atlas custody', () => {
  const source = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  const geometry = new THREE.BoxGeometry();
  source.add(new THREE.Mesh(geometry, material));
  holder.scene = source;
  const clones: THREE.Mesh[] = [];
  const original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => {
    const clone = original(recursive);
    clones.push(clone.children[0] as THREE.Mesh);
    return clone;
  });
  const view = render(<GeneratedBody asset="shop" shopTrade="bakery" fallback={null} />);
  const bakery = clones[0].material as THREE.MeshStandardMaterial;
  const dispose = vi.spyOn(bakery, 'dispose');
  view.rerender(<GeneratedBody asset="shop" shopTrade="general" fallback={null} />);
  expect(dispose).toHaveBeenCalledTimes(1);
  for (const mesh of clones) {
    const paint = mesh.material as THREE.MeshStandardMaterial;
    expect(paint).not.toBe(material);
    expect(paint.map).toBe(material.map);
    expect(mesh.geometry).toBe(geometry);
    expect(mesh.castShadow).toBe(true);
    expect(mesh.receiveShadow).toBe(true);
    expect(paint.color.getHex()).toBe(0xffffff);
    expect(paint.customProgramCacheKey()).toContain('millos-authored-shop-joinery-v4');
  }
  view.rerender(<GeneratedModel asset="church" shopTrade="bakery" />);
  expect((clones.at(-1)!.material as THREE.Material).customProgramCacheKey()).toBe(
    // Roofs hold frost and old snow (E17).
    'millos_season_roofs_year18:millos-authored-village-windows-v10-stained'
  );
  expect(material.customProgramCacheKey()).not.toContain('shop-joinery');
  view.unmount();
  geometry.dispose();
  material.map!.dispose();
  material.dispose();
});

async function deliveredShopGeometry() {
  const doc = await new NodeIO().readBinary(
    new Uint8Array(readFileSync('public/models/village/shop.glb'))
  );
  const primitive = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const geometry = new THREE.BufferGeometry();
  for (const [attribute, accessor, size] of [
    ['position', 'POSITION', 3],
    ['normal', 'NORMAL', 3],
    ['uv', 'TEXCOORD_0', 2],
  ] as const) {
    geometry.setAttribute(
      attribute,
      new THREE.BufferAttribute(
        new Float32Array(primitive.getAttribute(accessor)!.getArray()!),
        size
      )
    );
  }
  geometry.setIndex(Array.from(primitive.getIndices()!.getArray()!));
  return geometry;
}

it('volumes the delivered five goods while preserving the building, anchors and cached buffers', async () => {
  const source = await deliveredShopGeometry();
  const originalPositions = Array.from(source.getAttribute('position').array);
  const originalNormals = Array.from(source.getAttribute('normal').array);
  const uv = source.getAttribute('uv');
  const p = source.getAttribute('position');
  const goods = new Map<number, number[]>();
  for (let i = 0; i < uv.count; i++) {
    if (uv.getX(i) > 0.75 && uv.getX(i) < 1 && uv.getY(i) > 0.25 && uv.getY(i) < 0.5) {
      const band = Math.floor((p.getX(i) + SHOP_DISPLAY_ITEM_GRID[0]) * SHOP_DISPLAY_ITEM_GRID[1]);
      goods.set(band, [...(goods.get(band) ?? []), i]);
    }
  }
  expect([...goods.keys()].sort()).toEqual([0, 1, 2, 3, 4]);
  expect([...goods.values()].map((vertices) => vertices.length)).toEqual([62, 62, 62, 62, 62]);
  const selected = new Set([...goods.values()].flat());
  for (const trade of ['bakery', 'butcher', 'general'] as const) {
    const variant = createShopDisplayGeometry(source, trade);
    const q = variant.getAttribute('position');
    const n = variant.getAttribute('normal');
    expect(variant).not.toBe(source);
    expect(q.array).not.toBe(p.array);
    expect(variant.index!.array).not.toBe(source.index!.array);
    expectSameArray(
      Array.from(variant.index!.array).slice(0, source.index!.count),
      Array.from(source.index!.array)
    );
    expectSameArray(
      Array.from(variant.getAttribute('uv').array).slice(0, uv.array.length),
      Array.from(uv.array)
    );
    if (trade !== 'general') {
      expect(q.count).toBe(p.count);
      // The kept asset-loop shop (2026-11-06, won its in-game blind A/B), with
      // the framed door joinery of 2026-11-07, has 24780 indices (24528 before
      // the joinery, 10380 in the earlier delivery); the variant still adds
      // none of its own.
      expect(source.index!.count).toBe(24780);
      expect(variant.index!.count).toBe(source.index!.count);
    }
    const sourceNormal = source.getAttribute('normal');
    const band = (x: number) =>
      Math.floor((x + SHOP_DISPLAY_ITEM_GRID[0]) * SHOP_DISPLAY_ITEM_GRID[1]);
    sweep(
      p.count,
      (i) =>
        selected.has(i)
          ? closeTo(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)), 1, 5) &&
            Object.is(band(q.getX(i)), band(p.getX(i)))
          : [0, 1, 2].every(
              (axis) =>
                Object.is(q.getComponent(i, axis), p.getComponent(i, axis)) &&
                Object.is(n.getComponent(i, axis), sourceNormal.getComponent(i, axis))
            ),
      (i) => {
        if (!selected.has(i)) {
          for (let axis = 0; axis < 3; axis++) {
            expect(q.getComponent(i, axis)).toBe(p.getComponent(i, axis));
            expect(n.getComponent(i, axis)).toBe(sourceNormal.getComponent(i, axis));
          }
        } else {
          expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 5);
          expect(band(q.getX(i))).toBe(band(p.getX(i)));
        }
      }
    );
    for (const [band, vertices] of goods) {
      const scale =
        trade === 'general'
          ? [0.58, 1.2, 8]
          : trade === 'butcher'
            ? [1, 0.9, 4]
            : band % 3 === 0
              ? [0.76, 1.38, 8]
              : band % 3 === 1
                ? [1, 1.12, 7]
                : [1.4, 0.8, 5];
      for (let axis = 0; axis < 3; axis++) {
        const before = vertices.map((i) => p.getComponent(i, axis));
        const after = vertices.map((i) => q.getComponent(i, axis));
        expect(Math.max(...after) - Math.min(...after)).toBeCloseTo(
          (Math.max(...before) - Math.min(...before)) * scale[axis],
          5
        );
        if (axis > 0) expect(Math.min(...after)).toBe(Math.min(...before));
      }
    }
    if (trade === 'bakery') {
      const silhouettes = [...goods.values()].map((vertices) =>
        [0, 1, 2]
          .map((axis) => {
            const values = vertices.map((i) => q.getComponent(i, axis));
            return (Math.max(...values) - Math.min(...values)).toFixed(4);
          })
          .join(',')
      );
      expect(new Set(silhouettes).size).toBe(3);
      for (const i of selected) {
        expect(q.getY(i)).toBeLessThan(1);
        expect(q.getZ(i)).toBeLessThan(2.53);
      }
    }
    if (trade === 'general') {
      const atlas = variant.getAttribute('uv');
      const extra = new Map<number, number[]>();
      let stems = 0;
      for (let i = p.count; i < q.count; i++) {
        expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 5);
        for (let a = 0; a < 3; a++) expect(Number.isFinite(q.getComponent(i, a))).toBe(true);
        if (atlas.getX(i) === 0.625 && atlas.getY(i) === 0.625) {
          stems++;
          continue;
        }
        expect(atlas.getX(i)).toBeGreaterThan(0.75);
        expect(atlas.getY(i)).toBeGreaterThan(0.25);
        expect(atlas.getY(i)).toBeLessThan(0.5);
        const band = Math.floor(
          (q.getX(i) + SHOP_DISPLAY_ITEM_GRID[0]) * SHOP_DISPLAY_ITEM_GRID[1]
        );
        extra.set(band, [...(extra.get(band) ?? []), i]);
        expect(q.getY(i)).toBeGreaterThanOrEqual(0.82475);
        expect(q.getY(i)).toBeLessThan(1.15);
        expect(q.getZ(i)).toBeGreaterThan(2.38);
        expect(q.getZ(i)).toBeLessThan(2.53);
      }
      expect([...extra.keys()].sort()).toEqual([0, 1, 2, 3, 4]);
      expect([...extra.values()].map((v) => v.length)).toEqual([124, 124, 124, 124, 124]);
      expect(stems).toBe(
        15 * new THREE.CylinderGeometry(0.0035, 0.005, 0.027, 4).getAttribute('position').count
      );
      // Source indices plus 4320 for the added fruit and stalks (10380 + 4320 = 14700 before
      // the kept 2026-11-06 shop).
      expect(variant.index!.count).toBe(source.index!.count + 4320);
      expect(Math.max(...variant.index!.array)).toBeLessThan(q.count);
      // The green middle-layer fruit is a taller, tapered pear. The upper fruit stays round.
      const pear = extra
        .get(1)!
        .slice(0, 62)
        .map((i) => q.getY(i));
      expect(Math.max(...pear) - Math.min(...pear)).toBeCloseTo(0.119674 * 1.2 * 1.22, 5);
      expect(variant.groups).toEqual(source.groups);
    }
    expect(Number.isFinite(variant.boundingSphere!.radius)).toBe(true);
    variant.dispose();
  }
  expectSameArray(Array.from(p.array), originalPositions);
  expectSameArray(Array.from(source.getAttribute('normal').array), originalNormals);
  source.dispose();
});

it('releases owned display variants on trade changes and unmount, leaving cached GLB custody intact', async () => {
  const geometry = await deliveredShopGeometry();
  const source = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  source.add(new THREE.Mesh(geometry, material));
  holder.scene = source;
  const cachedDispose = vi.spyOn(geometry, 'dispose');
  const clones: THREE.Mesh[] = [];
  const original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => {
    const clone = original(recursive);
    clones.push(clone.children[0] as THREE.Mesh);
    return clone;
  });
  const view = render(<GeneratedBody asset="shop" shopTrade="general" fallback={null} />);
  expect(clones[0].geometry).not.toBe(geometry);
  const firstDispose = vi.spyOn(clones[0].geometry, 'dispose');
  view.rerender(<GeneratedBody asset="shop" shopTrade="butcher" fallback={null} />);
  expect(firstDispose).toHaveBeenCalledOnce();
  expect(clones[1].geometry).not.toBe(clones[0].geometry);
  const secondDispose = vi.spyOn(clones[1].geometry, 'dispose');
  view.unmount();
  expect(secondDispose).toHaveBeenCalledOnce();
  expect(cachedDispose).not.toHaveBeenCalled();
  geometry.dispose();
  material.dispose();
});

it('keeps real loader-style interleaved produce attributes aligned in the owned expansion', async () => {
  const source = await deliveredShopGeometry();
  const count = source.getAttribute('position').count;
  const packed = new THREE.InterleavedBuffer(new Float32Array(count * 8), 8);
  for (let i = 0; i < count; i++) {
    let offset = 0;
    for (const name of ['position', 'normal', 'uv']) {
      const a = source.getAttribute(name);
      for (let c = 0; c < a.itemSize; c++) packed.array[i * 8 + offset++] = a.getComponent(i, c);
    }
  }
  source.setAttribute('position', new THREE.InterleavedBufferAttribute(packed, 3, 0));
  source.setAttribute('normal', new THREE.InterleavedBufferAttribute(packed, 3, 3));
  source.setAttribute('uv', new THREE.InterleavedBufferAttribute(packed, 2, 6));
  const before = packed.array.slice();
  const variant = createShopDisplayGeometry(source, 'general');
  try {
    const p = variant.getAttribute('position'),
      n = variant.getAttribute('normal'),
      u = variant.getAttribute('uv');
    // Every retained vertex of the kept 2026-11-06 shop with its 2026-11-07 door
    // joinery (10320 before it; the earlier delivery retained 6034, for 7074),
    // plus 620 fruit and 420 stalk vertices.
    expect(count).toBe(10472);
    expect(p.count).toBe(count + 620 + 420);
    expect(n.count).toBe(p.count);
    expect(u.count).toBe(p.count);
    expect(Array.from(p.array).every(Number.isFinite)).toBe(true);
    expect(Math.max(...variant.index!.array)).toBeLessThan(p.count);
    expect(packed.array).toEqual(before);
  } finally {
    variant.dispose();
    source.dispose();
  }
});

it('finishes only the cloned castle paving material, retaining geometry, atlas, shadow flags and disposal', () => {
  const source = new THREE.Group(),
    geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  source.add(new THREE.Mesh(geometry, material));
  holder.scene = source;
  const clones: THREE.Mesh[] = [],
    original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => {
    const clone = original(recursive);
    clones.push(clone.children[0] as THREE.Mesh);
    return clone;
  });
  const view = render(<GeneratedModel asset="castle" />);
  const castle = clones[0].material as THREE.Material;
  expect(castle.customProgramCacheKey()).toBe(
    'millos_season_roofs_year18:millos-castle-paving-v1:millos-authored-village-windows-v8'
  );
  const dispose = vi.spyOn(castle, 'dispose');
  view.rerender(<GeneratedModel asset="cottage" />);
  expect(dispose).toHaveBeenCalledTimes(1);
  expect((clones[1].material as THREE.Material).customProgramCacheKey()).toBe(
    'millos_season_roofs_year18:millos-authored-village-windows-v8'
  );
  for (const clone of clones) {
    expect(clone.geometry).toBe(geometry);
    expect((clone.material as THREE.MeshStandardMaterial).map).toBe(material.map);
    expect(clone.material).not.toBe(material);
    expect(clone.castShadow).toBe(true);
    expect(clone.receiveShadow).toBe(true);
  }
  expect(material.customProgramCacheKey()).not.toContain('castle-paving');
  view.unmount();
  geometry.dispose();
  material.map!.dispose();
  material.dispose();
});

it('owns market paint variants while retaining shared atlas, shadow flags and cleanup', () => {
  const geometry = new THREE.BoxGeometry();
  geometry.getAttribute('uv').setXY(0, 0.75, 0.42);
  const material = new THREE.MeshStandardMaterial({
    map: new THREE.Texture(),
    roughnessMap: new THREE.Texture(),
  });
  const source = new THREE.Group();
  source.add(new THREE.Mesh(geometry, material));
  holder.scene = source;
  let clone: THREE.Group;
  const original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => (clone = original(recursive)));
  const view = render(<GeneratedBody asset="marketstall" marketDressing={0} fallback={null} />);
  const painted = clone!.children[0] as THREE.Mesh;
  const paint = painted.material as THREE.MeshStandardMaterial;
  expect(painted.geometry).not.toBe(geometry);
  expect(paint).not.toBe(material);
  expect(paint.vertexColors).toBe(true);
  expect(paint.map).toBe(material.map);
  expect(paint.roughnessMap).toBe(material.roughnessMap);
  expect(painted.castShadow && painted.receiveShadow).toBe(true);
  const disposeGeometry = vi.spyOn(painted.geometry, 'dispose'),
    disposePaint = vi.spyOn(paint, 'dispose');
  const disposeAtlas = vi.spyOn(material.map!, 'dispose'),
    disposeSource = vi.spyOn(geometry, 'dispose');
  view.rerender(<GeneratedModel asset="marketstall" marketDressing={1} />);
  expect(disposeGeometry).toHaveBeenCalledTimes(1);
  expect(disposePaint).toHaveBeenCalledTimes(1);
  view.rerender(<GeneratedModel asset="marketstall" />);
  expect((clone!.children[0] as THREE.Mesh).geometry).toBe(geometry);
  expect((clone!.children[0] as THREE.Mesh).material).toBe(material);
  view.unmount();
  expect(disposeAtlas).not.toHaveBeenCalled();
  expect(disposeSource).not.toHaveBeenCalled();
  expect(geometry.hasAttribute('color')).toBe(false);
  expect(material.vertexColors).toBe(false);
  geometry.dispose();
  material.map!.dispose();
  material.roughnessMap!.dispose();
  material.dispose();
});

it('owns farm glazing materials only, preserving loader geometry, textures and original transforms', () => {
  for (const asset of ['farmhouse', 'barn'] as const) {
    const geometry = new THREE.BoxGeometry(),
      map = new THREE.Texture();
    const material = new THREE.MeshStandardMaterial({ map });
    const source = new THREE.Group(),
      body = new THREE.Mesh(geometry, material);
    body.name = asset === 'barn' ? 'BarnBody' : 'FarmhouseBody';
    body.position.set(0.001, 5.003, -0.001);
    body.scale.setScalar(asset === 'barn' ? 10.007632 : 6.001156);
    body.userData.authoredCastShadow = false;
    source.add(body);
    holder.scene = source;
    let clone: THREE.Group;
    const original = source.clone.bind(source);
    vi.spyOn(source, 'clone').mockImplementation((recursive) => (clone = original(recursive)));
    const sourceDispose = vi.spyOn(geometry, 'dispose');
    const materialDispose = vi.spyOn(material, 'dispose');
    const textureDispose = vi.spyOn(map, 'dispose');
    const view = render(<GeneratedModel asset={asset} />);
    const copy = clone!.getObjectByName(body.name) as THREE.Mesh;
    expect(copy.geometry).toBe(geometry);
    expect(copy.position).toEqual(body.position);
    expect(copy.scale).toEqual(body.scale);
    expect(copy.castShadow).toBe(false);
    const finish = copy.material as THREE.MeshStandardMaterial;
    expect(finish).not.toBe(material);
    expect(finish.map).toBe(map);
    expect(finish.customProgramCacheKey()).toBe(
      `millos_season_roofs_year18:millos_rain_coat_v1:millos-farm-window-${asset}-v1`
    );
    expect(copy.children).toHaveLength(0);
    const ownedDisposals = [vi.spyOn(finish, 'dispose')];
    expect(body.children).toHaveLength(0);
    view.unmount();
    for (const dispose of ownedDisposals) expect(dispose).toHaveBeenCalledOnce();
    expect(sourceDispose).not.toHaveBeenCalled();
    expect(materialDispose).not.toHaveBeenCalled();
    expect(textureDispose).not.toHaveBeenCalled();
    geometry.dispose();
    material.dispose();
    map.dispose();
  }
});

async function deliveredBarnGeometry() {
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { default: draco } = await import('draco3dgltf');
  const doc = await new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() })
    .read('public/models/farm/barn.glb');
  const primitive = doc.getRoot().listMeshes()[0].listPrimitives()[0],
    geometry = new THREE.BufferGeometry();
  for (const [name, semantic, size] of [
    ['position', 'POSITION', 3],
    ['normal', 'NORMAL', 3],
    ['uv', 'TEXCOORD_0', 2],
  ] as const)
    geometry.setAttribute(
      name,
      new THREE.Float32BufferAttribute(primitive.getAttribute(semantic)!.getArray()!, size)
    );
  geometry.setIndex(Array.from(primitive.getIndices()!.getArray()!));
  return geometry;
}

it('builds the real barn within its original cost/envelope with retained roof/floor and a clean recessed loft', async () => {
  const source = await deliveredBarnGeometry();
  const before = Object.fromEntries(
    Object.entries(source.attributes).map(([k, a]) => [k, Array.from(a.array)])
  );
  const variant = createBarnJoineryGeometry(source);
  expect(variant).not.toBe(source);
  source.computeBoundingBox();
  variant.computeBoundingBox();
  const p = variant.getAttribute('position'),
    n = variant.getAttribute('normal'),
    uv = variant.getAttribute('uv'),
    c = variant.getAttribute('color');
  expect(p.count / 3).toBeLessThanOrEqual(source.index!.count / 3);
  const kept = variant.userData.barnJoinery.retainedSourceFaces as number[];
  for (const face of [5307, 6071, 6081]) expect(kept).not.toContain(face);
  const keptFaces = new Set(kept);
  let roof = 0,
    floor = 0;
  for (let face = 0; face < source.index!.count / 3; face++) {
    const ids = [0, 1, 2].map((i) => source.index!.getX(face * 3 + i));
    const ys = ids.map((i) => source.getAttribute('position').getY(i));
    if (Math.min(...ys) > 0.32) {
      if (!keptFaces.has(face)) expect(kept).toContain(face);
      roof++;
    }
    if (Math.max(...ys) < -0.49) {
      if (!keptFaces.has(face)) expect(kept).toContain(face);
      floor++;
    }
  }
  expect(roof).toBeGreaterThan(200);
  expect(floor).toBeGreaterThan(100);
  const corner = (k: number) => source.index!.getX(kept[Math.floor(k / 3)] * 3 + (k % 3));
  sweep(
    kept.length * 3,
    (target) =>
      ['position', 'normal', 'uv'].every((name) => {
        const from = source.getAttribute(name),
          to = variant.getAttribute(name);
        for (let axis = 0; axis < from.itemSize; axis++)
          if (!Object.is(to.getComponent(target, axis), from.getComponent(corner(target), axis)))
            return false;
        return true;
      }) &&
      c.getX(target) === 1 &&
      c.getY(target) === 1 &&
      c.getZ(target) === 1,
    (target) => {
      for (const name of ['position', 'normal', 'uv'])
        for (let axis = 0; axis < source.getAttribute(name).itemSize; axis++)
          expect(variant.getAttribute(name).getComponent(target, axis)).toBe(
            source.getAttribute(name).getComponent(corner(target), axis)
          );
      expect([c.getX(target), c.getY(target), c.getZ(target)]).toEqual([1, 1, 1]);
    }
  );
  const { min, max } = source.boundingBox!;
  sweep(
    p.count,
    (i) =>
      [p.getX(i), p.getY(i), p.getZ(i), uv.getX(i), uv.getY(i)].every(Number.isFinite) &&
      closeTo(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)), 1, 4) &&
      [0, 1, 2].every(
        (axis) =>
          p.getComponent(i, axis) >= min.getComponent(axis) - 1e-6 &&
          p.getComponent(i, axis) <= max.getComponent(axis) + 1e-6
      ),
    (i) => {
      expect([p.getX(i), p.getY(i), p.getZ(i), uv.getX(i), uv.getY(i)].every(Number.isFinite)).toBe(
        true
      );
      expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 4);
      for (let axis = 0; axis < 3; axis++) {
        expect(p.getComponent(i, axis)).toBeGreaterThanOrEqual(min.getComponent(axis) - 1e-6);
        expect(p.getComponent(i, axis)).toBeLessThanOrEqual(max.getComponent(axis) + 1e-6);
      }
    }
  );
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    mesh = new THREE.Mesh(variant, material),
    old = new THREE.Mesh(source, material);
  mesh.updateMatrixWorld(true);
  old.updateMatrixWorld(true);
  const hit = (object: THREE.Mesh, origin: number[], direction: number[]) =>
    new THREE.Raycaster(
      new THREE.Vector3(...origin),
      new THREE.Vector3(...direction)
    ).intersectObject(object)[0].point;
  expect(hit(mesh, [0, 0.05, 1], [0, 0, -1]).z).toBeCloseTo(0.374, 6);
  expect(hit(mesh, [0, 0, 1], [0, 0, -1]).z).toBeGreaterThan(0.375);
  for (const x of [-0.09, -0.06, -0.03, 0, 0.03, 0.06, 0.09])
    for (const y of [-0.05, -0.03, -0.01, 0.01, 0.03, 0.05, 0.065])
      expect(hit(mesh, [x, y, 0.38], [0, 0, -1]).z).toBeCloseTo(0.374, 6);
  // Below the real frame/braces, even oblique rays must land on the inset,
  // including its hidden overlap beneath all four sides of the surround.
  for (const x of [-0.123, 0, 0.123])
    for (const y of [-0.079, 0.005, 0.089])
      for (const side of [-1, 1])
        expect(hit(mesh, [x - side * 0.003, y, 0.38], [side * 0.5, 0, -1]).z).toBeCloseTo(0.374, 6);
  for (const z of [-0.426, 0, 0.426])
    for (const x of [-0.3, -0.15, 0.15, 0.3])
      expect(hit(mesh, [x, 1, z], [0, -1, 0]).y).toBeCloseTo(hit(old, [x, 1, z], [0, -1, 0]).y, 6);
  expect(hit(mesh, [0, 0.16, 1], [0, 0, -1]).z).toBeCloseTo(0.405, 4);
  // The side backer stands 2.3 mm off the delivered wall plane it used to share.
  expect(hit(mesh, [1, -0.3, 0], [-1, 0, 0]).x).toBeCloseTo(0.423, 4);
  expect(hit(mesh, [0.3, -0.3, 1], [0, 0, -1]).z).toBeCloseTo(0.419, 3);
  expect(hit(mesh, [1, -0.3, 0.2], [-1, 0, 0]).x).toBeCloseTo(0.438, 3);
  for (const [name, values] of Object.entries(before))
    expectSameArray(Array.from(source.getAttribute(name).array), values);
  console.log(
    'BARN_JOINERY_COST',
    JSON.stringify({
      triangles: p.count / 3,
      source: source.index!.count / 3,
      retained: kept.length,
      roof,
      floor,
      bounds: variant.boundingBox,
    })
  );
  variant.dispose();
  source.dispose();
  material.dispose();
});

it('cleans up real barn replacement geometry and paint while leaving cached asset resources intact', async () => {
  const geometry = await deliveredBarnGeometry(),
    material = new THREE.MeshStandardMaterial({ map: new THREE.Texture() }),
    source = new THREE.Group();
  const body = new THREE.Mesh(geometry, material);
  body.name = 'BarnBody';
  body.scale.setScalar(10.007632);
  source.add(body);
  holder.scene = source;
  let clone: THREE.Group;
  const original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => (clone = original(recursive)));
  const cached = vi.spyOn(geometry, 'dispose'),
    cachedMaterial = vi.spyOn(material, 'dispose'),
    cachedMap = vi.spyOn(material.map!, 'dispose');
  const view = render(<GeneratedModel asset="barn" />),
    copy = clone!.getObjectByName('BarnBody') as THREE.Mesh;
  expect(copy.geometry).not.toBe(geometry);
  expect(copy.scale).toEqual(body.scale);
  expect(copy.children).toHaveLength(0);
  const paint = copy.material as THREE.MeshStandardMaterial;
  expect(paint.vertexColors).toBe(true);
  expect(paint.map).toBe(material.map);
  expect(paint.customProgramCacheKey()).toBe(
    'millos_season_roofs_year18:millos_rain_coat_v1:millos-farm-window-barn-v1'
  );
  const ownedGeometry = vi.spyOn(copy.geometry, 'dispose'),
    ownedPaint = vi.spyOn(paint, 'dispose');
  view.unmount();
  expect(ownedGeometry).toHaveBeenCalledOnce();
  expect(ownedPaint).toHaveBeenCalledOnce();
  expect(cached).not.toHaveBeenCalled();
  expect(cachedMaterial).not.toHaveBeenCalled();
  expect(cachedMap).not.toHaveBeenCalled();
  geometry.dispose();
  material.map!.dispose();
  material.dispose();
});

it('takes the vessel shells off their near-mirror roughness map and gives them a clean painted finish', () => {
  // The four tank GLBs ship a metallicRoughness map whose green channel is a
  // near-constant 60/255: 0.64 x 0.24 = 0.15 effective roughness, i.e. the
  // "uniform plastic gloss" the art review named on every tank. Their normal
  // map is flat (std 0.6/255) and does nothing.
  const flat = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  const orm = new THREE.DataTexture(new Uint8Array([255, 60, 8, 255]), 1, 1);
  for (const asset of [
    'utilityFuelShell',
    'utilityProcessShell',
    'propaneLargeShell',
    'propaneSmallShell',
  ] as const) {
    const source = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({
      roughness: 0.64,
      metalness: 0.03,
      roughnessMap: orm,
      metalnessMap: orm,
      normalMap: flat,
      vertexColors: true,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    source.add(mesh);
    holder.scene = source;
    let clone: THREE.Group;
    const original = source.clone.bind(source);
    vi.spyOn(source, 'clone').mockImplementation((recursive) => (clone = original(recursive)));
    const view = render(<GeneratedModel asset={asset} />);
    const finished = (clone!.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(finished).not.toBe(material);
    expect(finished.roughnessMap).toBeNull();
    expect(finished.metalnessMap).toBeNull();
    expect(finished.normalMap).toBeNull();
    // One clean highlight along the shell: satin, not the 0.15 gloss and not
    // the 0.5 that left no highlight at all (final-med-12 tank-farm).
    expect(finished.roughness).toBeCloseTo(0.4, 5);
    expect(finished.vertexColors).toBe(true);
    expect(hasWorldSurface(finished)).toBe(true);
    // Near-constant factory paint: the `painted` profile's meso, grime and dust
    // read as cotton on a white shell.
    expect(finished.userData.millosWorldSurfaceProfile).toBe('vessel');
    // The static batcher re-finishes the clone it merges into from the source;
    // the shells must keep their finish through it, not fall back to `painted`.
    const merged = finished.clone();
    expect(applyBatchWorldSurface(merged, finished)).toBe('vessel');
    expect(merged.userData.millosWorldSurfaceProfile).toBe('vessel');
    merged.dispose();
    // The cached loader material is untouched.
    expect(material.roughnessMap).toBe(orm);
    expect(hasWorldSurface(material)).toBe(false);
    const dispose = vi.spyOn(finished, 'dispose');
    view.unmount();
    expect(dispose).toHaveBeenCalled();
    mesh.geometry.dispose();
    material.dispose();
  }
  flat.dispose();
  orm.dispose();
});

it('owns a private formed grill from the actual delivered box and disposes each clone without touching cached resources', async () => {
  const doc = await new NodeIO().read('public/models/world/station-grill.glb');
  const node = doc
    .getRoot()
    .listNodes()
    .find((n) => n.getMesh())!;
  const primitive = node.getMesh()!.listPrimitives()[0];
  const geometry = new THREE.BufferGeometry();
  for (const [name, semantic] of [
    ['position', 'POSITION'],
    ['normal', 'NORMAL'],
    ['uv', 'TEXCOORD_0'],
    ['color', 'COLOR_0'],
  ] as const) {
    const attr = primitive.getAttribute(semantic)!;
    geometry.setAttribute(name, new THREE.BufferAttribute(attr.getArray()!, attr.getElementSize()));
  }
  geometry.setIndex(Array.from(primitive.getIndices()!.getArray()!));
  const saved = Object.fromEntries(
    Object.entries(geometry.attributes).map(([name, a]) => [name, Array.from(a.array)])
  );
  const map = new THREE.Texture(),
    normalMap = new THREE.Texture(),
    orm = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    roughnessMap: orm,
    metalnessMap: orm,
    side: primitive.getMaterial()!.getDoubleSided() ? THREE.DoubleSide : THREE.FrontSide,
    vertexColors: true,
    roughness: 0.6,
    metalness: 0.5,
  });
  const source = new THREE.Group(),
    body = new THREE.Mesh(geometry, material);
  body.name = node.getName();
  body.applyMatrix4(new THREE.Matrix4().fromArray(node.getWorldMatrix()));
  source.add(body);
  holder.scene = source;
  const clones: THREE.Mesh[] = [],
    original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => {
    const clone = original(recursive);
    clones.push(clone.getObjectByName(body.name) as THREE.Mesh);
    return clone;
  });
  const cachedGeometry = vi.spyOn(geometry, 'dispose'),
    cachedMaterial = vi.spyOn(material, 'dispose');
  const textureDisposals = [map, normalMap, orm].map((t) => vi.spyOn(t, 'dispose'));
  const first = render(<GeneratedModel asset="stationGrill" />),
    second = render(<GeneratedModel asset="stationGrill" />);
  expect(clones).toHaveLength(2);
  expect(clones[0].geometry).not.toBe(geometry);
  expect(clones[1].geometry).not.toBe(clones[0].geometry);
  for (const clone of clones) {
    expect(clone.geometry.getAttribute('position').count / 3).toBe(412);
    expect(clone.position).toEqual(body.position);
    expect(clone.scale).toEqual(body.scale);
    expect(clone.quaternion.toArray()).toEqual(body.quaternion.toArray());
    const paint = clone.material as THREE.MeshStandardMaterial;
    expect(paint).not.toBe(material);
    expect(paint.side).toBe(THREE.FrontSide);
    expect(material.side).toBe(THREE.DoubleSide);
    expect(paint.map).toBe(map);
    expect(paint.normalMap).toBe(normalMap);
    expect(paint.roughnessMap).toBe(orm);
    expect(paint.metalnessMap).toBe(orm);
    expect(paint.roughness).toBe(material.roughness);
    expect(paint.metalness).toBe(material.metalness);
  }
  const privateGeometry = clones.map((m) => vi.spyOn(m.geometry, 'dispose'));
  const privateMaterial = clones.map((m) => vi.spyOn(m.material as THREE.Material, 'dispose'));
  first.unmount();
  expect(privateGeometry[0]).toHaveBeenCalledTimes(1);
  expect(privateMaterial[0]).toHaveBeenCalledTimes(1);
  expect(privateGeometry[1]).not.toHaveBeenCalled();
  expect(privateMaterial[1]).not.toHaveBeenCalled();
  second.unmount();
  expect(privateGeometry[1]).toHaveBeenCalledTimes(1);
  expect(privateMaterial[1]).toHaveBeenCalledTimes(1);
  expect(cachedGeometry).not.toHaveBeenCalled();
  expect(cachedMaterial).not.toHaveBeenCalled();
  for (const disposal of textureDisposals) expect(disposal).not.toHaveBeenCalled();
  for (const [name, values] of Object.entries(saved))
    expectSameArray(geometry.getAttribute(name).array, new Float32Array(values));
  geometry.dispose();
  material.dispose();
  map.dispose();
  normalMap.dispose();
  orm.dispose();
});

it('isolates market cloth mip storage while retaining original UVs and all triangles', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0], 3)
  );
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(
      [0.68, 0.35, 0.82, 0.35, 0.68, 0.49, 0.1, 0.1, 0.15, 0.1, 0.1, 0.15],
      2
    )
  );
  geometry.setIndex([0, 1, 2, 3, 4, 5]);
  const texture = new THREE.DataTexture(new Uint8Array(768 * 768 * 4).fill(145), 768, 768);
  texture.image.data[(262 * 768 + 518) * 4] = 17;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  const material = new THREE.MeshStandardMaterial({ map: texture });
  const source = new THREE.Group();
  source.add(new THREE.Mesh(geometry, material));
  holder.scene = source;
  let clone: THREE.Group;
  const original = source.clone.bind(source);
  vi.spyOn(source, 'clone').mockImplementation((recursive) => (clone = original(recursive)));
  const view = render(<GeneratedModel asset="marketstall" marketDressing={3} />);
  const mesh = clone!.children[0] as THREE.Mesh;
  const cloth = clone!.getObjectByName('market-isolated-cloth') as THREE.Mesh;
  expect(cloth).toBeTruthy();
  const mats = [mesh.material, cloth.material] as THREE.MeshStandardMaterial[];
  expect(mats[0].map).toBe(texture);
  expect(mats[1].map).not.toBe(texture);
  expect(mats[1].map!.image.width).toBe(116);
  expect(mats[1].map!.image.height).toBe(116);
  expect(mats[1].map!.image.data[0]).toBe(17);
  expect(mats[1].map!.image.data[4]).toBe(145);
  expect(mats[1].map!.colorSpace).toBe(texture.colorSpace);
  expect(mats[1].map!.wrapS).toBe(THREE.ClampToEdgeWrapping);
  expect(mats[1].map!.minFilter).toBe(texture.minFilter);
  expect(mats[1].map!.generateMipmaps).toBe(true);
  expectSameArray(mesh.geometry.getAttribute('uv').array, geometry.getAttribute('uv').array);
  expect(Array.from(mesh.geometry.index!.array)).toEqual([3, 4, 5]);
  expect(Array.from(cloth.geometry.index!.array)).toEqual([0, 1, 2]);
  expectSameArray(
    cloth.geometry.getAttribute('position').array,
    geometry.getAttribute('position').array
  );
  expectSameArray(cloth.geometry.getAttribute('uv').array, geometry.getAttribute('uv').array);
  expect(cloth.castShadow && cloth.receiveShadow).toBe(true);
  const sample = new THREE.Vector2(518 / 768, 262 / 768).applyMatrix3(mats[1].map!.matrix);
  expect(sample.x).toBeCloseTo(0);
  expect(sample.y).toBeCloseTo(0);
  const crop = mats[1].map!;
  const disposed = vi.spyOn(crop, 'dispose');
  const shared = vi.spyOn(texture, 'dispose');
  view.unmount();
  expect(disposed).toHaveBeenCalledOnce();
  expect(shared).not.toHaveBeenCalled();
});
