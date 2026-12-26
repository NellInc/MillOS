import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { installCasterCache, pageStaticMerge } from './passBatches';

it('casts one shape under any sun, preserves page ranges and restores on failure', () => {
  const source = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let page = 0; page < 4; page++) {
    const x = page * 10;
    vertices.push(x, 0, -4, x + 1, 0, -4, x, 1, -4);
    const i = 3 * page;
    for (let t = 0; t < 256; t++) indices.push(i, i + 1, i + 2, i, i + 2, i + 1);
  }
  source.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  source.setIndex(indices);
  source.computeBoundingSphere();
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight();
  const mesh = new THREE.Mesh(source, new THREE.MeshBasicMaterial());
  mesh.castShadow = true;
  scene.add(mesh, light, light.target);
  pageStaticMerge(mesh);
  const eye = new THREE.PerspectiveCamera();
  const sun = new THREE.OrthographicCamera(9, 12, 2, -2, 0.1, 20);
  const group = new THREE.Group();
  const streams: THREE.BufferGeometry[] = [];
  const render = vi.fn(() => {
    const g = mesh.geometry;
    streams.push(g);
    mesh.onBeforeShadow(renderer, scene, eye, sun, g, mesh.material, group);
    expect(g.drawRange).toEqual({ start: 1536, count: 1536 });
    const at = (from: THREE.BufferGeometry, i: number) => {
      const position = from.getAttribute('position');
      const v = from.index!.getX(i);
      return [position.getX(v), position.getY(v), position.getZ(v)];
    };
    for (let i = 1536; i < 1542; i++) expect(at(g, i)).toEqual(at(source, i));
    mesh.onAfterShadow(renderer, scene, eye, sun, g, mesh.material, group);
  });
  const renderer = {
    shadowMap: { render, enabled: true, autoUpdate: true, type: THREE.PCFShadowMap },
  } as unknown as THREE.WebGLRenderer;
  const release = installCasterCache(renderer);
  function draw(x: number, z: number) {
    light.position.set(x, 0, z);
    scene.updateMatrixWorld();
    renderer.shadowMap.render([light], scene, eye);
    expect(mesh.geometry).toBe(source);
    expect(source.drawRange.count).toBe(Infinity);
  }
  try {
    draw(0, 1);
    expect(streams[0]).not.toBe(source);
    const version = streams[0].index!.version;
    // A little later, and from the other side.
    draw(0.05, 1);
    draw(0, -1);
    expect(streams[1]).toBe(streams[0]);
    expect(streams[2]).toBe(streams[0]);
    expect(streams[2].index!.version).toBe(version);
    mesh.material.side = THREE.DoubleSide;
    draw(0, 1);
    expect(streams[3]).toBe(source);
    mesh.material.side = THREE.FrontSide;
    render.mockImplementationOnce(() => {
      throw new Error('failed shadow draw');
    });
    expect(() => draw(0, 1)).toThrow('failed shadow draw');
    expect(mesh.geometry).toBe(source);
    const disposed = vi.fn();
    streams[0].addEventListener('dispose', disposed);
    source.dispose();
    expect(disposed).toHaveBeenCalledOnce();
  } finally {
    release();
    source.dispose();
    mesh.material.dispose();
  }
  expect(renderer.shadowMap.render).toBe(render);
});

/** Three numbers to a corner, three corners to a face, in the order they are drawn. */
function facesOf(g: THREE.BufferGeometry): string[] {
  const position = g.getAttribute('position');
  const count = g.index?.count ?? position.count;
  const corner = (i: number) => {
    const v = g.index ? g.index.getX(i) : i;
    return [position.getX(v) + 0, position.getY(v) + 0, position.getZ(v) + 0].join();
  };
  return Array.from({ length: count / 3 }, (_, i) =>
    [corner(i * 3), corner(i * 3 + 1), corner(i * 3 + 2)].join(' ')
  );
}

function sunOver(meshes: THREE.Mesh[], look: () => void) {
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight();
  light.position.set(1, 2, 3);
  scene.add(light, light.target, ...meshes);
  scene.updateMatrixWorld();
  const eye = new THREE.PerspectiveCamera();
  const renderer = {
    shadowMap: { render: look, enabled: true, autoUpdate: true, type: THREE.PCFShadowMap },
  } as unknown as THREE.WebGLRenderer;
  const release = installCasterCache(renderer);
  return { draw: () => renderer.shadowMap.render([light], scene, eye), release };
}

it('casts each spot of a merge once, and every face that has an area in its order', () => {
  const ball = new THREE.SphereGeometry(2, 12, 8).toNonIndexed();
  const own = [...ball.getAttribute('position').array];
  // One face with two corners at a spot, and a corner at each of the two zeros.
  own.push(0, 0, 0, 1, 1, 1, 0, 0, 0, -0, 5, 0, 0, 6, -0, 1, 5, 0, 0, 5, -0, 2, 5, 0, 1, 7, 0);
  const source = new THREE.BufferGeometry();
  source.setAttribute('position', new THREE.Float32BufferAttribute(own, 3));
  const merge = new THREE.Mesh(source, new THREE.MeshStandardMaterial());
  merge.castShadow = merge.userData.staticBatch = true;
  pageStaticMerge(merge);
  const cast: THREE.BufferGeometry[] = [];
  const { draw, release } = sunOver([merge], () => cast.push(merge.geometry));
  try {
    draw();
    const [depth] = cast;
    const drawn = facesOf(source);
    const flat = drawn.splice(-3, 1);
    expect(flat).toEqual(['0,0,0 1,1,1 0,0,0']);
    expect(facesOf(depth)).toEqual(drawn);
    const spots = new Set(drawn.flatMap((face) => face.split(' ')));
    // The one the face without an area had for itself is there too, and nothing stands on it.
    expect(depth.getAttribute('position').count).toBe(spots.size + 2);
    expect(depth.drawRange).toEqual({ start: 0, count: Infinity });
    expect(merge.onBeforeShadow).toBe(THREE.Object3D.prototype.onBeforeShadow);
    expect(merge.geometry).toBe(source);
  } finally {
    release();
    source.dispose();
    merge.material.dispose();
  }
});

it('reads what merges cast over a few maps, and until then lets them cast as they are', () => {
  const material = new THREE.MeshStandardMaterial();
  const merges = [0, 1, 2].map(() => {
    const g = new THREE.PlaneGeometry(1, 1, 180, 180).toNonIndexed();
    const merge = new THREE.Mesh(g, material);
    merge.castShadow = true;
    pageStaticMerge(merge);
    return merge;
  });
  const sources = merges.map((merge) => merge.geometry);
  const read: number[] = [];
  const { draw, release } = sunOver(merges, () =>
    read.push(merges.filter((merge, i) => merge.geometry !== sources[i]).length)
  );
  try {
    // 194,400 corners each: one is read whole once begun, and no other after it.
    for (let i = 0; i < 4; i++) draw();
    expect(read).toEqual([1, 2, 3, 3]);
  } finally {
    release();
    for (const g of sources) g.dispose();
    material.dispose();
  }
});
