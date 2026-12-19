import { staticSunAtlas } from './staticSunAtlas';
import { coveredBatch } from './staticVisibility';
import { civicUnderlyingHooks } from '../../shaders/civicLampShadows';
import * as THREE from 'three';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { ownsOnlyWorldSurface } from '../../utils/worldSurface';

const lights = visualTerm('routeLightBlocks');
const colour = visualTerm('routeColourPages');
const shadows = visualTerm('routeShadowPages');
const smallCasters = visualTerm('smallCasters');
function multipleViews(camera: THREE.Camera) {
  return 'isArrayCamera' in camera && camera.isArrayCamera;
}

type Uniform = {
  setValue(gl: WebGL2RenderingContext, value: unknown, textures: unknown): void;
};

// Three r186 re-walks every field of every light whenever it switches
// programs, even if this program already has the same render state's lights.
// Cache only built-in numeric light blocks. Samplers must allocate texture
// units on every bind, and per-object uniforms must always go through.
const blocks = [
  'pointLights',
  'spotLights',
  'directionalLights',
  'hemisphereLights',
  'pointLightShadows',
  'spotLightShadows',
  'directionalLightShadows',
  'millPointRows',
  'millSpotRows',
  'civicSources',
  'directionalShadowMatrix',
  'spotLightMatrix',
  'pointShadowMatrix',
];

export function batchLightBlocks(renderer: THREE.WebGLRenderer) {
  type Program = NonNullable<typeof renderer.info.programs>[number];
  const installed = new Map<Program, () => void>();
  const live = new Set<Program>();
  const lastPrograms: Program[] = [];
  let active = false;
  function attach(program: Program) {
    const get = program.getUniforms;
    const undo: (() => void)[] = [];
    // Don't call getUniforms while a shader is still compiling. Let Three
    // resolve it at the normal first use and keep the cached uniform objects.
    function resolve() {
      const uniforms = get.call(program);
      program.getUniforms = get;
      const map = (uniforms as { map?: Record<string, Uniform> }).map;
      for (const name of blocks) {
        const entry = map?.[name];
        if (!entry || typeof entry.setValue !== 'function') continue;
        const original = entry.setValue;
        const own = Object.hasOwn(entry, 'setValue');
        let frame = -1;
        let previous: unknown;
        const write: Uniform['setValue'] = (gl, value, textures) => {
          // Nested reflections have their own render state arrays. Coming
          // back from a reflection must upload the outer view again.
          const current = renderer.info.render.frame;
          if (active && frame === current && previous === value) return;
          original.call(entry, gl, value, textures);
          frame = active ? current : -1;
          previous = value;
        };
        entry.setValue = write;
        undo.push(() => {
          if (entry.setValue !== write) return;
          if (own) entry.setValue = original;
          else Reflect.deleteProperty(entry, 'setValue');
        });
      }
      return uniforms;
    }
    program.getUniforms = resolve;
    return () => {
      if (program.getUniforms === resolve) program.getUniforms = get;
      for (const restore of undo) restore();
    };
  }
  function dispose() {
    outsideEyes.delete(renderer);
    eyes.delete(renderer);
    if (!active) return;
    active = false;
    for (const restore of installed.values()) restore();
    installed.clear();
    lastPrograms.length = 0;
    live.clear();
  }
  function update(camera: THREE.Camera, route = true) {
    if (
      route &&
      (sharedDraws.value > 0 ||
        facadeCover.value > 0 ||
        scheduling.value > 0 ||
        visibility.value > 0 ||
        architecture.value > 0)
    )
      eyes.set(renderer, camera);
    else eyes.delete(renderer);
    if (!route && portalTrees.value > 0 && camera.position.z >= 60)
      outsideEyes.set(renderer, camera);
    else outsideEyes.delete(renderer);
    const programs = renderer.info.programs;
    if (!programs || lights.value <= 0 || renderer.xr.isPresenting || multipleViews(camera)) {
      dispose();
      return;
    }
    active = true;
    // Three swaps the last entry into a retired slot. Check identity at
    // every index, including same-length replacements, before reusing bindings.
    let unchanged = programs.length === lastPrograms.length;
    for (let i = 0; unchanged && i < programs.length; i++)
      unchanged = programs[i] === lastPrograms[i];
    if (unchanged) return;
    lastPrograms.length = 0;
    live.clear();
    for (const program of programs) {
      lastPrograms.push(program);
      live.add(program);
      if (!installed.has(program)) installed.set(program, attach(program));
    }
    if (installed.size !== live.size) {
      for (const [program, restore] of installed) {
        if (live.has(program)) continue;
        restore();
        installed.delete(program);
      }
    }
  }
  return { update, dispose };
}

const clip = new THREE.Matrix4();
const planes = new THREE.Frustum();
// Consecutive road pages frequently lie outside the same plane.
// Test that plane first, then all remaining planes before admitting a
// page. Keep Three's positive corner and exact distance arithmetic.
const pageFrustum = new THREE.Frustum();
function intersectsPage(box: THREE.Box3) {
  const sides = pageFrustum.planes;
  for (let i = 0; i < 6; i++) {
    const side = sides[i],
      n = side.normal;
    const x = n.x > 0 ? box.max.x : box.min.x;
    const y = n.y > 0 ? box.max.y : box.min.y;
    const z = n.z > 0 ? box.max.z : box.min.z;
    if (n.x * x + n.y * y + n.z * z + side.constant < 0) {
      sides[i] = sides[0];
      sides[0] = side;
      return false;
    }
  }
  return true;
}
const point = new THREE.Vector3();

// The map moves with the viewer. Cache the caster index stream instead of
// reprojecting old depth texels: positions and shadow matrices stay exact.
const cache = visualTerm('routeCasterCache');
const sun = new THREE.Vector3();
const target = new THREE.Vector3();
const localSun = new THREE.Vector3();
const inverse = new THREE.Matrix4();
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const casters = new Set<(scene: THREE.Scene) => void>();
const swapped: THREE.Mesh[] = [];
const originals: THREE.BufferGeometry[] = [];

/** Three r186 takes the colour render list before entering the shadow pass.
 * Its depth pass reads object.geometry independently. Scope substitutions to
 * that call, even when a draw throws. Never touch another light's map. */
export function installCasterCache(renderer: THREE.WebGLRenderer) {
  let releaseSpatial: (() => void) | undefined;
  function configureRanges() {
    releaseSpatial?.();
    const native =
      multi.value > 0 && renderer.extensions?.has?.('WEBGL_multi_draw')
        ? renderer.getContext().getExtension('WEBGL_multi_draw')
        : null;
    releaseSpatial =
      spatial.value > 0 || native ? installSpatialRanges(renderer, native) : undefined;
  }
  const unsubscribe = onVisualTerm('routeSpatialRanges', configureRanges);
  const unsubscribeMulti = onVisualTerm('routeMultiDraw', configureRanges);
  renderer.domElement?.addEventListener?.('webglcontextrestored', configureRanges);
  const releaseRuns = installSharedDraws(renderer);
  const packets = architecturePackets();
  const atlas = staticSunAtlas(renderer);
  const map = renderer.shadowMap;
  const render = map.render;
  const draw: typeof render = function (sources, scene, camera) {
    if (
      (scheduling.value > 0 || visibility.value > 0 || facadeCover.value > 0) &&
      renderer.renderLists &&
      (eyes.get(renderer) === camera || outsideEyes.get(renderer) === camera) &&
      !scene.overrideMaterial &&
      !renderer.clippingPlanes.length &&
      !renderer.xr.isPresenting
    ) {
      const opaque = renderer.renderLists.get(scene, 0).opaque;
      if (facadeCover.value > 0 && !renderer.capabilities?.logarithmicDepthBuffer)
        compactFacadeDraws(opaque, camera);
      if (visibility.value > 0) compactRouteDraws(opaque, camera);
      if (scheduling.value > 0 && 'isPerspectiveCamera' in camera)
        scheduleOpaque(opaque, camera as THREE.PerspectiveCamera, renderer);
    }
    const light = sources[0] as THREE.DirectionalLight | undefined;
    if (
      cache.value <= 0 ||
      !map.enabled ||
      (!map.autoUpdate && !map.needsUpdate) ||
      map.type === THREE.VSMShadowMap ||
      sources.length !== 1 ||
      !light?.isDirectionalLight ||
      (!light.shadow.autoUpdate && !light.shadow.needsUpdate) ||
      swapped.length
    )
      return render.call(map, sources, scene, camera);
    sun
      .setFromMatrixPosition(light.matrixWorld)
      .sub(target.setFromMatrixPosition(light.target.matrixWorld));
    if (sun.lengthSq() < 1e-8) return render.call(map, sources, scene, camera);
    try {
      for (const prepare of casters) prepare(scene);
      if (
        architecture.value > 0 &&
        eyes.get(renderer) === camera &&
        !renderer.xr.isPresenting &&
        !multipleViews(camera)
      ) {
        atlas.begin(scene, light, packets.begin(scene, camera));
      }
      render.call(map, sources, scene, camera);
    } finally {
      atlas.end();
      packets.end(scene);
      for (let i = 0; i < swapped.length; i++) swapped[i].geometry = originals[i];
      swapped.length = originals.length = 0;
    }
  };
  map.render = draw;
  return () => {
    unsubscribe();
    unsubscribeMulti();
    renderer.domElement?.removeEventListener?.('webglcontextrestored', configureRanges);
    releaseSpatial?.();
    releaseRuns();
    atlas.dispose();
    packets.dispose();
    if (map.render === draw) map.render = render;
  };
}

function cacheCaster(
  mesh: THREE.Mesh,
  geometry: THREE.BufferGeometry,
  count: number,
  pageSize: number,
  current: () => boolean
) {
  const position = geometry.getAttribute('position');
  const source = geometry.index;
  const axis = new THREE.Vector3();
  const offsets = new Uint32Array(Math.ceil(count / pageSize) + 1);
  let depth: THREE.BufferGeometry | undefined;
  function prepare(scene: THREE.Scene) {
    if (!current() || (count < pageSize * 4 && smallCasters.value <= 0)) return;
    if (
      !mesh.castShadow ||
      !mesh.visible ||
      mesh.geometry !== geometry ||
      geometry.drawRange.start !== 0 ||
      geometry.drawRange.count !== Infinity ||
      !solidCaster(mesh)
    )
      return;
    let parent = mesh.parent;
    while (parent && parent !== scene && parent.visible) parent = parent.parent;
    if (parent !== scene) return;
    inverse.copy(mesh.matrixWorld).invert();
    localSun.copy(sun).transformDirection(inverse);
    if (localSun.lengthSq() < 0.99) return;
    if (!depth) {
      depth = new THREE.BufferGeometry();
      // The depth proxy dies with its source. Share the existing GPU position
      // buffer; only the sun-dependent index prefix belongs to this pass.
      depth.setAttribute('position', position);
      depth.setIndex(
        new THREE.BufferAttribute(
          position.count < 65535 ? new Uint16Array(count) : new Uint32Array(count),
          1
        )
      );
      depth.boundingSphere = geometry.boundingSphere?.clone() ?? null;
      depth.boundingBox = geometry.boundingBox?.clone() ?? null;
    }
    if (axis.dot(localSun) < 0.995) {
      // Unit directions differ by at most 0.1 within this cone. Only omit
      // triangles whose front-facing dot exceeds 0.12: the stock BackSide
      // depth draw rejects them throughout the cone. Retain grazing faces.
      const stream = depth.index!;
      let cursor = 0;
      for (let i = 0; i < count; i += 3) {
        if (i % pageSize === 0) offsets[i / pageSize] = cursor;
        const x = source ? source.getX(i) : i;
        const y = source ? source.getX(i + 1) : i + 1;
        const z = source ? source.getX(i + 2) : i + 2;
        a.fromBufferAttribute(position, x);
        b.fromBufferAttribute(position, y).sub(a);
        c.fromBufferAttribute(position, z).sub(a);
        b.cross(c);
        if (b.dot(localSun) > 0.12 * b.length()) continue;
        stream.array[cursor++] = x;
        stream.array[cursor++] = y;
        stream.array[cursor++] = z;
      }
      offsets[offsets.length - 1] = cursor;
      depthSizes.set(depth, cursor);
      stream.needsUpdate = true;
      axis.copy(localSun);
    }
    swapped.push(mesh);
    originals.push(geometry);
    mesh.geometry = depth;
  }
  casters.add(prepare);
  geometry.addEventListener('dispose', () => {
    casters.delete(prepare);
    depth?.dispose();
  });
  return () => (mesh.geometry === depth ? offsets : null);
}

const pageHooks = new WeakMap<
  THREE.Mesh,
  {
    before: THREE.Mesh['onBeforeRender'];
    after: THREE.Mesh['onAfterRender'];
    geometry: THREE.BufferGeometry;
  }
>();

/** A large static merge keeps one VAO, its exact draw order and one draw.
 * Trim contiguous pages at both ends independently for each eye, reflection
 * and shadow camera. Never change the geometry seen by picking or a later pass. */
export function pageStaticMerge(mesh: THREE.Mesh, displacement = 0, triangles: 128 | 512 = 512) {
  const pageSize = 3 * triangles;
  const geometry = mesh.geometry;
  const positions = geometry.getAttribute('position');
  const index = geometry.index;
  const count = index?.count ?? positions.count;
  if (geometry.groups.length) return;
  const buffer = 'data' in positions ? positions.data : positions;
  const version = buffer.version;
  const indexVersion = index?.version;
  // Neither the page bounds nor the sun cone remains valid after edits.
  const current = () =>
    geometry.attributes.position === positions &&
    buffer.version === version &&
    geometry.index === index &&
    index?.version === indexVersion;
  // Small masonry batches share the directional depth packet too. They need
  // no page table or colour hooks, only the exact live caster index prefix.
  if (count < pageSize * 4) {
    if (mesh.castShadow && mesh.userData.staticBatch && count >= 144) {
      const ranges = cacheCaster(mesh, geometry, count, pageSize, current);
      mesh.onBeforeShadow = () => {
        const offsets = ranges();
        if (offsets) mesh.geometry.setDrawRange(0, offsets[offsets.length - 1]);
      };
    }
    return;
  }
  const cachedOffsets = mesh.castShadow
    ? cacheCaster(mesh, geometry, count, pageSize, current)
    : null;
  const pages: THREE.Box3[] = [];
  for (let start = 0; start < count; start += pageSize) {
    const box = new THREE.Box3();
    const end = Math.min(count, start + pageSize);
    for (let i = start; i < end; i++) {
      box.expandByPoint(point.fromBufferAttribute(positions, index ? index.getX(i) : i));
    }
    pages.push(box.expandByScalar(0.025 + displacement));
  }
  // A conservative second level skips whole wings of large static batches.
  // Leaf bounds still decide every retained edge, including the shadow pass.
  const blocks: THREE.Box3[] = [];
  if (pages.length >= 32) {
    for (let i = 0; i < pages.length; i += 8) {
      const bounds = new THREE.Box3();
      for (let j = i; j < Math.min(i + 8, pages.length); j++) bounds.union(pages[j]);
      blocks.push(bounds);
    }
  }
  const packet: Spans = { ends: [], camera: null };
  spans.set(geometry, packet);
  let trimmed = false;
  function trim(camera: THREE.Camera, enabled: number, cached = false, native = false) {
    packet.camera = null;
    if (!current()) return;
    const ranges = cached ? cachedOffsets?.() : null;
    if (ranges) mesh.geometry.setDrawRange(0, ranges[pages.length]);
    if (
      enabled <= 0 ||
      (!ranges && mesh.geometry !== geometry) ||
      geometry.drawRange.start !== 0 ||
      geometry.drawRange.count !== Infinity ||
      multipleViews(camera)
    )
      return;
    clip
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(mesh.matrixWorld);
    pageFrustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth);
    let first = 0;
    let last = pages.length - 1;
    if (blocks.length) {
      let left = 0,
        right = blocks.length - 1;
      while (left <= right && !intersectsPage(blocks[left])) left++;
      while (right > left && !intersectsPage(blocks[right])) right--;
      first = Math.min(left * 8, pages.length);
      last = Math.min(last, right * 8 + 7);
    }
    while (first <= last && !intersectsPage(pages[first])) first++;
    while (last > first && !intersectsPage(pages[last])) last--;
    if (
      !cached &&
      (native || spatial.value > 0) &&
      last - first >= (native ? 2 : 5) &&
      !Array.isArray(mesh.material) &&
      !mesh.material.transparent &&
      !('displacementMap' in mesh.material && mesh.material.displacementMap)
    ) {
      const ends = packet.ends;
      ends.length = 0;
      let lo = first;
      for (let i = first + 1; i < last && ends.length < 6; ) {
        if (intersectsPage(pages[i])) {
          i++;
          continue;
        }
        const gap = i++;
        while (i < last && !intersectsPage(pages[i])) i++;
        if (i - gap >= (native ? 1 : 4)) {
          ends.push(lo * pageSize, gap * pageSize);
          lo = i;
        }
      }
      if (ends.length) {
        ends.push(lo * pageSize, Math.min(count, (last + 1) * pageSize));
        packet.camera = camera;
      }
    }
    if (first === 0 && last === pages.length - 1) return;
    // A fully rejected last partial page still needs a valid empty range.
    const start = ranges ? ranges[first] : Math.min(count, first * pageSize);
    const end = ranges ? ranges[last + 1] : Math.min(count, (last + 1) * pageSize);
    mesh.geometry.setDrawRange(start, Math.max(0, end - start));
    trimmed = true;
  }
  function restore() {
    packet.camera = null;
    if (trimmed) mesh.geometry.setDrawRange(0, Infinity);
    trimmed = false;
  }
  mesh.onBeforeRender = (renderer, __, camera) =>
    trim(camera, colour.value, false, nativeRenderers.has(renderer) && multi.value > 0);
  mesh.onBeforeShadow = (_, __, ___, camera) => trim(camera, shadows.value, true);
  mesh.onAfterShadow = mesh.onAfterRender = restore;
  pageHooks.set(mesh, { before: mesh.onBeforeRender, after: restore, geometry });
}

const portalTrees = visualTerm('portalTrees');
const outsideEyes = new WeakMap<THREE.WebGLRenderer, THREE.Camera>();
const visibility = visualTerm('routeVisibility');
const facadeCover = visualTerm('facadeCover');
// Diagnostic only. Fewer calls did not offset the CPU cost on Route 42.
visibility.value = 0;
const eyes = new WeakMap<THREE.WebGLRenderer, THREE.Camera>();
type Items = ReturnType<THREE.WebGLRenderer['renderLists']['get']>['opaque'];
const cones: THREE.Frustum[] = [];
const eye = new THREE.Vector3();
const face = Array.from({ length: 4 }, () => new THREE.Vector3());
const edge = new THREE.Vector3();
const across = new THREE.Vector3();
const centre = new THREE.Vector3();
const extent = new THREE.Vector3();
const bounds = new THREE.Box3();
const instance = new THREE.Matrix4();
let coneCount = 0;

// Build a pyramid through a real opaque quad. Use the drawn indices rather
// than the mesh envelope: window openings and gaps stay open. Reject small
// faces, near-plane crossings, non-planar quads and back faces.
function addFace(g: THREE.BufferGeometry, start: number, matrix: THREE.Matrix4) {
  const idx = g.index!;
  const p = g.attributes.position;
  if (idx) {
    if (idx.getX(start + 1) !== idx.getX(start + 3) || idx.getX(start + 2) !== idx.getX(start + 5))
      return;
  } else if (
    !edge.fromBufferAttribute(p, start + 1).equals(across.fromBufferAttribute(p, start + 3)) ||
    !edge.fromBufferAttribute(p, start + 2).equals(across.fromBufferAttribute(p, start + 5))
  )
    return;
  for (let j = 0; j < 4; j++) {
    const offset = start + (j === 2 ? 4 : j === 3 ? 2 : j);
    const v = face[j].fromBufferAttribute(p, idx ? idx.getX(offset) : offset).applyMatrix4(matrix);
    if (planes.planes[5].distanceToPoint(v) < 0.05 || planes.planes[4].distanceToPoint(v) < 0.05)
      return;
  }
  const a0 = face[0],
    a1 = face[1],
    a2 = face[2],
    a3 = face[3];
  edge.subVectors(a1, a0);
  across.subVectors(a3, a0);
  if (edge.lengthSq() < 1 || across.lengthSq() < 1 || edge.cross(across).lengthSq() < 16) return;
  const pyramid = cones[coneCount] ?? (cones[coneCount] = new THREE.Frustum());
  const sides = pyramid.planes;
  sides[4].setFromCoplanarPoints(a0, a1, a3);
  if (!(sides[4].distanceToPoint(eye) > 0.1) || Math.abs(sides[4].distanceToPoint(a2)) > 0.0001)
    return;
  sides[4].negate();
  for (let j = 0; j < 4; j++) {
    const plane = sides[j].setFromCoplanarPoints(eye, face[j], face[(j + 1) % 4]);
    if (plane.distanceToPoint(face[(j + 2) % 4]) < 0) plane.negate();
    if (
      !(
        plane.distanceToPoint(face[(j + 2) % 4]) > 0.05 &&
        plane.distanceToPoint(face[(j + 3) % 4]) > 0.05
      )
    )
      return;
  }
  coneCount++;
}

function hidden(box: THREE.Box3) {
  if (!planes.intersectsBox(box)) return true;
  box.getCenter(centre);
  box.getSize(extent).multiplyScalar(0.5);
  outer: for (let i = 0; i < coneCount; i++) {
    const sides = cones[i].planes;
    for (let j = 4; j >= 0; j--) {
      const plane = sides[j],
        n = plane.normal;
      if (
        !(
          plane.distanceToPoint(centre) >
          0.05 + Math.abs(n.x) * extent.x + Math.abs(n.y) * extent.y + Math.abs(n.z) * extent.z
        )
      )
        continue outer;
    }
    return true;
  }
  return false;
}

// A page can drop triangles, never add any. Its full bounds are safe as
// a target behind a wall, but the page itself must never provide cover.
function safeDrawHooks(mesh: THREE.Mesh, target: boolean) {
  if (!Object.hasOwn(mesh, 'onBeforeRender') && !Object.hasOwn(mesh, 'onAfterRender')) return true;
  if (!target || !mesh.userData.staticBatch) return false;
  const hooks = pageHooks.get(mesh);
  return (
    !!hooks &&
    mesh.geometry === hooks.geometry &&
    mesh.onBeforeRender === hooks.before &&
    mesh.onAfterRender === hooks.after
  );
}

function rigid(item: Items[number], target = false) {
  const m = item.material as THREE.MeshStandardMaterial;
  const mesh = item.object as THREE.Mesh;
  return (
    mesh.isMesh &&
    mesh.frustumCulled &&
    !('isSkinnedMesh' in mesh) &&
    !('isBatchedMesh' in mesh) &&
    !mesh.morphTargetInfluences &&
    safeDrawHooks(mesh, target) &&
    (m.isMeshStandardMaterial || 'isMeshBasicMaterial' in m) &&
    !m.displacementMap &&
    !m.wireframe &&
    !m.stencilWrite &&
    m.depthTest &&
    m.depthFunc === THREE.LessEqualDepth &&
    !m.polygonOffset &&
    (!Object.hasOwn(m, 'onBeforeCompile') ||
      ownsOnlyWorldSurface(m) ||
      (portalTrees.value > 0 &&
        civicUnderlyingHooks(m)?.before === THREE.Material.prototype.onBeforeCompile)) &&
    !Object.hasOwn(m, 'onBeforeRender')
  );
}

// A shop or warehouse can be one draw containing a whole street. Extract
// only actual large wall faces, never the bounding hull across a glazed bay.
const wallStarts = new WeakMap<THREE.BufferGeometry, number[]>();
function wallFaces(g: THREE.BufferGeometry) {
  const cached = wallStarts.get(g);
  if (cached) return cached;
  const starts: number[] = [];
  const pos = g.attributes.position,
    idx = g.index;
  const count = idx?.count ?? pos.count;
  for (let i = 0; i + 5 < count; i += 3) {
    point.fromBufferAttribute(pos, idx ? idx.getX(i) : i);
    edge.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).sub(point);
    across.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).sub(point);
    edge.cross(across);
    if (edge.x * edge.x + edge.z * edge.z >= 100) starts.push(i);
  }
  wallStarts.set(g, starts);
  return starts;
}

// A broad phase only. Looking out towards the fields, avoid walking every
// render item for cover. Never use this volume to reject a draw: every
// rejection below still needs a real, closed, front-facing wall.
const millEnvelope = new THREE.Box3(new THREE.Vector3(-48, -2, -58), new THREE.Vector3(48, 42, 58));
export function compactFacadeDraws(items: Items, camera: THREE.Camera) {
  if (!('isPerspectiveCamera' in camera) || camera.reversedDepth || multipleViews(camera)) return;
  eye.setFromMatrixPosition(camera.matrixWorld);
  if (eye.z < 60 || eye.y > 16) return;
  clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  planes.setFromProjectionMatrix(clip);
  if (!planes.intersectsBox(millEnvelope)) return;
  coneCount = 0;
  for (const item of items) {
    const mesh = item.object as THREE.Mesh;
    const g = item.geometry;
    const m = item.material;
    if (
      !g ||
      item.group ||
      'isInstancedMesh' in mesh ||
      !(
        mesh.userData.staticBatch ||
        mesh.name.startsWith('railway-station-') ||
        mesh.parent?.name === 'mill-frontage'
      ) ||
      !rigid(item) ||
      !m.visible ||
      !m.depthWrite ||
      !m.colorWrite ||
      m.transparent ||
      m.alphaTest ||
      m.alphaHash ||
      m.alphaToCoverage ||
      m.clippingPlanes?.length ||
      m.side !== THREE.FrontSide ||
      m.blending !== THREE.NormalBlending ||
      g.drawRange.start !== 0 ||
      g.drawRange.count !== Infinity ||
      mesh.matrixWorld.determinant() <= 0
    )
      continue;
    for (const start of wallFaces(g)) {
      addFace(g, start, mesh.matrixWorld);
      if (coneCount >= 16) break;
    }
    if (coneCount >= 16) break;
  }
  if (!coneCount) return;
  let write = 0;
  for (const item of items) {
    const mesh = item.object as THREE.Mesh;
    const g = item.geometry;
    const target = g && rigid(item, true);
    if (target && portalTrees.value > 0 && mesh.userData.staticBatch && coveredBatch(mesh, hidden))
      continue;
    if (target && !('isInstancedMesh' in mesh)) {
      if (!g.boundingBox) g.computeBoundingBox();
      if (
        g.boundingBox &&
        !g.boundingBox.isEmpty() &&
        hidden(bounds.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld).expandByScalar(0.025))
      )
        continue;
    }
    items[write++] = item;
  }
  items.length = write;
}

// Three r186 has already sorted the colour list when shadowMap.render starts.
// Compact that list in place. Shadows, picking and nested reflection lists
// still see the full scene. Never change scene visibility or draw order.
export function compactRouteDraws(items: Items, camera: THREE.Camera) {
  if (!('isPerspectiveCamera' in camera) || camera.reversedDepth || multipleViews(camera)) return;
  clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  planes.setFromProjectionMatrix(clip);
  eye.setFromMatrixPosition(camera.matrixWorld);
  coneCount = 0;
  for (const item of items) {
    if (coneCount >= 24) break;
    const g = item.geometry;
    if (
      g?.type !== 'BoxGeometry' ||
      g.index?.count !== 36 ||
      g.drawRange.start !== 0 ||
      g.drawRange.count !== Infinity ||
      !rigid(item)
    )
      continue;
    const m = item.material;
    if (
      !m.depthWrite ||
      !m.colorWrite ||
      m.alphaTest ||
      m.alphaHash ||
      m.alphaToCoverage ||
      m.transparent ||
      m.side !== THREE.FrontSide ||
      m.clippingPlanes?.length ||
      m.blending !== THREE.NormalBlending
    )
      continue;
    const mesh = item.object as THREE.InstancedMesh;
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    if (count > 64 || mesh.morphTexture) continue;
    if (item.group || mesh.matrixWorld.determinant() <= 0) continue;
    const dims = (g as THREE.BoxGeometry).parameters;
    if (!dims) continue;
    for (let i = 0; i < count; i++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i, instance);
        instance.premultiply(mesh.matrixWorld);
      } else instance.copy(mesh.matrixWorld);
      const x = edge.setFromMatrixColumn(instance, 0).lengthSq() * dims.width ** 2;
      const y = edge.setFromMatrixColumn(instance, 1).lengthSq() * dims.height ** 2;
      const z = edge.setFromMatrixColumn(instance, 2).lengthSq() * dims.depth ** 2;
      if (Math.max(x * y, y * z, z * x) < 16) continue;
      for (let k = 0; k < 36; k += 6) addFace(g, k, instance);
      if (coneCount >= 24) break;
    }
  }
  let written = 0;
  for (const item of items) {
    const mesh = item.object as THREE.InstancedMesh;
    const g = item.geometry;
    if (g && rigid(item)) {
      if (mesh.isInstancedMesh) {
        if (mesh.count <= 64 && !mesh.morphTexture) {
          if (!g.boundingBox) g.computeBoundingBox();
          if (g.boundingBox && !g.boundingBox.isEmpty()) {
            let i = 0;
            for (; i < mesh.count; i++) {
              mesh.getMatrixAt(i, instance);
              instance.premultiply(mesh.matrixWorld);
              if (!hidden(bounds.copy(g.boundingBox).applyMatrix4(instance).expandByScalar(0.025)))
                break;
            }
            if (i === mesh.count) continue;
          }
        }
      } else {
        if (!g.boundingBox) g.computeBoundingBox();
        if (
          g.boundingBox &&
          !g.boundingBox.isEmpty() &&
          hidden(bounds.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld).expandByScalar(0.025))
        )
          continue;
      }
    }
    items[written++] = item;
  }
  items.length = written;
}

const architecture = visualTerm('routeArchitecture');
const depthSizes = new WeakMap<THREE.BufferGeometry, number>();
type Volume = Parameters<THREE.Mesh['intersectsFrustum']>[0];

function solidCaster(mesh: THREE.Mesh) {
  const m = mesh.material;
  return (
    !Array.isArray(m) &&
    m.visible &&
    !m.alphaTest &&
    !m.alphaToCoverage &&
    !m.alphaHash &&
    !m.clipShadows &&
    m.shadowSide == null &&
    m.side === THREE.FrontSide &&
    !('wireframe' in m && m.wireframe) &&
    !('displacementMap' in m && m.displacementMap) &&
    !mesh.customDepthMaterial
  );
}

// Both depth packets own their streams. Preserve the union when another
// visibility check runs before Three has consumed the previous dirty span.
function uploadSpan(stream: THREE.BufferAttribute, first: number, end: number) {
  if (end <= first) return;
  const pending = stream.updateRanges[0];
  if (pending) {
    first = Math.min(first, pending.start);
    end = Math.max(end, pending.start + pending.count);
    stream.clearUpdateRanges();
  }
  stream.addUpdateRange(first, end - first);
  stream.needsUpdate = true;
}

// Concatenate the exact position streams only for equal model matrices.
// Rebuild the index prefix on a changed sun cone or frustum membership.
// Material colour, normals and UVs have no role in an opaque depth draw.
function stonePacket(members: THREE.Mesh[]) {
  let vertices = 0,
    indices = 0;
  const parts = members.map((mesh) => {
    const g = mesh.geometry,
      pos = g.getAttribute('position');
    const part = { mesh, g, base: vertices, version: -1, inPass: false };
    vertices += pos.count;
    indices += g.index!.count;
    return part;
  });
  const points = new Float32Array(vertices * 3);
  for (const p of parts) points.set(p.g.attributes.position.array, p.base * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const stream = new THREE.BufferAttribute(
    vertices < 65535 ? new Uint16Array(indices) : new Uint32Array(indices),
    1
  );
  stream.onUpload(() => stream.clearUpdateRanges());
  g.setIndex(stream);
  const proxy = new THREE.Mesh(g, members[0].material);
  proxy.name = 'architecture-depth';
  proxy.matrixWorld.copy(members[0].matrixWorld);
  proxy.castShadow = true;
  proxy.intersectsFrustum = (frustum: Volume) => {
    let changed = false;
    for (const p of parts) {
      const v = p.inPass && p.mesh.intersectsFrustum(frustum) ? p.g.index!.version : -1;
      if (v !== p.version) {
        changed = true;
        p.version = v;
      }
    }
    if (changed) {
      let n = 0;
      let first = indices;
      let end = 0;
      for (const p of parts) {
        if (p.version < 0) continue;
        const source = p.g.index!.array;
        const count = depthSizes.get(p.g)!;
        for (let i = 0; i < count; i++, n++) {
          const value = p.base + source[i];
          if (stream.array[n] === value) continue;
          stream.array[n] = value;
          first = Math.min(first, n);
          end = n + 1;
        }
      }
      g.setDrawRange(0, n);
      // Dropping a trailing building only changes the draw count. Keep the
      // old tail resident, including any dirty span still awaiting upload.
      uploadSpan(stream, first, end);
    }
    return g.drawRange.count > 0 && g.drawRange.count !== Infinity;
  };
  return {
    proxy,
    dispose: () => g.dispose(),
    prepare(camera: THREE.Camera, muted: THREE.Mesh[]) {
      let active = false;
      for (const p of parts) {
        const m = p.mesh;
        p.inPass =
          m.geometry === p.g &&
          m.castShadow &&
          m.layers.test(camera.layers) &&
          m.matrixWorld.equals(proxy.matrixWorld) &&
          solidCaster(m);
        if (!p.inPass) continue;
        proxy.material = m.material;
        m.castShadow = false;
        muted.push(m);
        active = true;
      }
      return active;
    },
  };
}

// Pocket membership is camera-specific. Repack only complete visible rows,
// retaining original instance order and the real leaf cutout material.
function grovePacket(members: THREE.InstancedMesh[]) {
  const first = members[0];
  const proxy = new THREE.InstancedMesh(
    first.geometry,
    first.material,
    members.reduce((n, m) => n + m.instanceMatrix.count, 0)
  );
  proxy.name = 'architecture-grove';
  proxy.instanceMatrix.onUpload(() => proxy.instanceMatrix.clearUpdateRanges());
  proxy.castShadow = true;
  proxy.matrixWorld.copy(first.matrixWorld);
  const active: THREE.InstancedMesh[] = [];
  const matrix = new THREE.Matrix4();
  const box = new THREE.Box3();
  if (!proxy.geometry.boundingBox) proxy.geometry.computeBoundingBox();
  const local = proxy.geometry.boundingBox!.clone().expandByScalar(0.025);
  proxy.intersectsFrustum = (frustum: Volume) => {
    const out = proxy.instanceMatrix.array;
    let n = 0,
      start = out.length,
      end = 0;
    for (const mesh of active) {
      if (!mesh.intersectsFrustum(frustum)) continue;
      const data = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        matrix.premultiply(mesh.matrixWorld);
        if (!frustum.intersectsBox(box.copy(local).applyMatrix4(matrix))) continue;
        for (let j = 0; j < 16; j++) {
          const v = data[i * 16 + j];
          if (out[n] !== v) {
            out[n] = v;
            start = Math.min(start, n);
            end = n + 1;
          }
          n++;
        }
      }
    }
    proxy.count = n / 16;
    uploadSpan(proxy.instanceMatrix, start, end);
    return n > 0;
  };
  return {
    proxy,
    dispose: () => proxy.dispose(),
    prepare(camera: THREE.Camera, muted: THREE.Mesh[], scene: THREE.Scene) {
      active.length = 0;
      let total = 0;
      for (const m of members) {
        if (
          !m.visible ||
          !m.castShadow ||
          !m.layers.test(camera.layers) ||
          m.geometry !== proxy.geometry ||
          m.material !== proxy.material ||
          m.customDepthMaterial ||
          m.morphTexture ||
          !m.frustumCulled ||
          !m.matrixWorld.equals(proxy.matrixWorld) ||
          m.count + total > proxy.instanceMatrix.count
        )
          continue;
        let parent = m.parent;
        while (parent && parent !== scene && parent.visible) parent = parent.parent;
        if (parent !== scene) continue;
        total += m.count;
        active.push(m);
        m.castShadow = false;
        muted.push(m);
      }
      return active.length > 0;
    },
  };
}

function architecturePackets() {
  const packets: Array<ReturnType<typeof stonePacket> | ReturnType<typeof grovePacket>> = [];
  const attached: THREE.Mesh[] = [],
    muted: THREE.Mesh[] = [];
  let root: THREE.Scene | undefined;
  let generation = -1;
  function dispose() {
    for (const p of packets) p.dispose();
    packets.length = 0;
    root = undefined;
  }
  function build(scene: THREE.Scene) {
    dispose();
    root = scene;
    generation = casters.size;
    const solids: THREE.Mesh[][] = [];
    for (const mesh of swapped) {
      const pos = mesh.geometry.attributes.position;
      if (
        !solidCaster(mesh) ||
        pos.itemSize !== 3 ||
        pos.normalized ||
        !(pos.array instanceof Float32Array) ||
        'isInterleavedBufferAttribute' in pos
      )
        continue;
      let group = solids.find((a) => a[0].matrixWorld.equals(mesh.matrixWorld));
      if (!group) {
        group = [];
        solids.push(group);
      }
      group.push(mesh);
    }
    for (const group of solids) if (group.length >= 3) packets.push(stonePacket(group));
    const trees: THREE.InstancedMesh[][] = [];
    scene.traverse((object) => {
      const mesh = object as THREE.InstancedMesh;
      if (
        !mesh.isInstancedMesh ||
        !mesh.name.startsWith('proc-flora-') ||
        Array.isArray(mesh.material) ||
        !mesh.castShadow
      )
        return;
      let group = trees.find(
        (a) =>
          a[0].geometry === mesh.geometry &&
          a[0].material === mesh.material &&
          a[0].matrixWorld.equals(mesh.matrixWorld)
      );
      if (!group) {
        group = [];
        trees.push(group);
      }
      group.push(mesh);
    });
    for (const group of trees)
      if (group.length > 1 || group[0].count > 1) packets.push(grovePacket(group));
  }
  return {
    dispose,
    begin(scene: THREE.Scene, camera: THREE.Camera) {
      if (root !== scene || generation !== casters.size) build(scene);
      for (const p of packets) {
        if (!p.prepare(camera, muted, scene)) continue;
        p.proxy.layers.mask = camera.layers.mask;
        attached.push(p.proxy);
        scene.children.push(p.proxy);
      }
      return attached;
    },
    end(scene: THREE.Scene) {
      for (const m of muted) m.castShadow = true;
      for (const m of attached) {
        const i = scene.children.lastIndexOf(m);
        if (i >= 0) scene.children.splice(i, 1);
      }
      attached.length = muted.length = 0;
    },
  };
}

// A program run can move left only across disjoint view-depth intervals.
// Keep the original order for possible depth ties, unknown bounds, custom
// rendering and every explicit order boundary. The scene and shadow list
// never change. Three still uploads each material's own uniforms.
const scheduling = visualTerm('routeProgramRuns');
// The four held views matched, but fewer program switches did not produce
// a repeatable end-to-end gain on the six live Route 42 rides.
scheduling.value = 0;
const viewModel = new THREE.Matrix4();
const nearEdge: number[] = [];
const farEdge: number[] = [];
const keys: number[] = [];

export function scheduleOpaque(
  items: Items,
  camera: THREE.PerspectiveCamera,
  renderer: THREE.WebGLRenderer
) {
  if (camera.reversedDepth || multipleViews(camera) || renderer.capabilities.logarithmicDepthBuffer)
    return;
  let start = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i],
      mesh = item.object as THREE.InstancedMesh;
    const m = item.material as THREE.MeshStandardMaterial;
    const g = item.geometry;
    if (
      i &&
      (items[i - 1].groupOrder !== item.groupOrder || items[i - 1].renderOrder !== item.renderOrder)
    )
      start = i;
    const p = renderer.properties.get(m) as { currentProgram?: { id: number } };
    const program = p.currentProgram?.id;
    if (
      program === undefined ||
      !g ||
      !mesh.isMesh ||
      !mesh.frustumCulled ||
      mesh.morphTargetInfluences ||
      'isSkinnedMesh' in mesh ||
      'isBatchedMesh' in mesh ||
      m.transparent ||
      !m.depthTest ||
      !m.depthWrite ||
      !m.colorWrite ||
      m.stencilWrite ||
      m.polygonOffset ||
      m.displacementMap ||
      m.wireframe ||
      m.depthFunc !== THREE.LessEqualDepth ||
      m.blending !== THREE.NormalBlending ||
      !(m.isMeshStandardMaterial || 'isMeshBasicMaterial' in m) ||
      Object.hasOwn(mesh, 'onBeforeRender') ||
      Object.hasOwn(mesh, 'onAfterRender') ||
      Object.hasOwn(m, 'onBeforeRender') ||
      (Object.hasOwn(m, 'onBeforeCompile') &&
        !ownsOnlyWorldSurface(m) &&
        civicUnderlyingHooks(m)?.before !== THREE.MeshStandardMaterial.prototype.onBeforeCompile)
    ) {
      start = i + 1;
      continue;
    }
    const sphere = mesh.isInstancedMesh ? mesh.boundingSphere : g.boundingSphere;
    if (!sphere || sphere.radius < 0) {
      start = i + 1;
      continue;
    }
    const e = viewModel.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld).elements;
    const { x, y, z } = sphere.center;
    const d = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
    const radius = sphere.radius * Math.sqrt(e[2] ** 2 + e[6] ** 2 + e[10] ** 2);
    // Pad by two 16-bit perspective depth steps at the far edge.
    const pad = 0.02 + (d + radius) ** 2 / (30000 * camera.near);
    const lo = d - radius - pad,
      hi = d + radius + pad;
    let dest = i;
    if (lo > 0 && i > start && keys[i - 1] !== program) {
      for (let j = i - 1; j >= start && j >= i - 32; j--) {
        if (keys[j] === program) {
          dest = j + 1;
          break;
        }
        if (!(lo > farEdge[j] || hi < nearEdge[j])) break;
      }
    }
    for (let j = i; j > dest; j--) {
      items[j] = items[j - 1];
      keys[j] = keys[j - 1];
      nearEdge[j] = nearEdge[j - 1];
      farEdge[j] = farEdge[j - 1];
    }
    items[dest] = item;
    keys[dest] = program;
    nearEdge[dest] = lo;
    farEdge[dest] = hi;
  }
}

const sharedDraws = visualTerm('routeSharedDraws');
// A smaller draw list alone did not improve the six-ride median beyond drift.
sharedDraws.value = 0;

// A new draw restarts gl_InstanceID. Keep grain feed indices and every
// geometry-owned instance stream (decal UVs, inspection state) local.
function localRows(g: THREE.BufferGeometry) {
  for (const name in g.attributes) {
    const a = g.attributes[name];
    if (
      'isInstancedBufferAttribute' in a ||
      ('isInterleavedBufferAttribute' in a && 'isInstancedInterleavedBuffer' in a.data)
    )
      return true;
  }
  return false;
}

function eligibleInstance(item: Items[number]) {
  const mesh = item.object as THREE.InstancedMesh;
  const g = item.geometry;
  return (
    mesh.isInstancedMesh &&
    g &&
    !item.group &&
    mesh.count > 0 &&
    !mesh.morphTexture &&
    !mesh.morphTargetInfluences &&
    !item.material.transparent &&
    !item.material.defines?.MILL_GRAIN_FEED &&
    !localRows(g) &&
    !mesh.instanceMatrix.normalized &&
    !mesh.instanceColor?.normalized &&
    !item.material.stencilWrite &&
    !Object.hasOwn(mesh, 'onBeforeRender') &&
    !Object.hasOwn(mesh, 'onAfterRender') &&
    !Object.hasOwn(item.material, 'onBeforeRender') &&
    !('isInstancedBufferGeometry' in g) &&
    mesh.instanceMatrix.meshPerAttribute === 1 &&
    (!mesh.instanceColor || mesh.instanceColor.meshPerAttribute === 1) &&
    mesh.instanceMatrix.array instanceof Float32Array &&
    (!mesh.instanceColor || mesh.instanceColor.array instanceof Float32Array)
  );
}

// Do not change object order, shader variants or the original pick/shadow tree.
// Projecting the staging node last lets Three upload the combined attributes
// through its ordinary WebGLObjects path before drawing the colour list.
export function instanceRuns() {
  const stage = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  stage.material.visible = false;
  stage.layers.enableAll();
  const slots: THREE.InstancedMesh[] = [];
  function combine(items: Items) {
    let used = 0,
      written = 0;
    stage.children.length = 0;
    for (let i = 0; i < items.length; ) {
      const start = i,
        head = items[i++];
      items[written++] = head;
      if (!eligibleInstance(head)) continue;
      const first = head.object as THREE.InstancedMesh;
      let count = first.count;
      while (i < items.length) {
        const item = items[i],
          m = item.object as THREE.InstancedMesh;
        if (
          item.geometry !== head.geometry ||
          item.material !== head.material ||
          item.groupOrder !== head.groupOrder ||
          item.renderOrder !== head.renderOrder ||
          !eligibleInstance(item) ||
          m.receiveShadow !== first.receiveShadow ||
          !!m.instanceColor !== !!first.instanceColor ||
          !m.matrixWorld.equals(first.matrixWorld) ||
          count + m.count > 4096
        )
          break;
        count += m.count;
        i++;
      }
      if (i === start + 1) continue;
      let proxy = slots[used];
      if (
        !proxy ||
        proxy.instanceMatrix.count < count ||
        !!proxy.instanceColor !== !!first.instanceColor
      ) {
        proxy?.dispose();
        proxy = slots[used] = new THREE.InstancedMesh(
          first.geometry,
          stage.material,
          2 ** Math.ceil(Math.log2(count))
        );
        if (first.instanceColor) proxy.setColorAt(0, stage.material.color);
        const matrix = proxy.instanceMatrix,
          tint = proxy.instanceColor;
        matrix.onUpload(() => matrix.clearUpdateRanges());
        tint?.onUpload(() => tint.clearUpdateRanges());
        proxy.name = 'shared-colour-run';
        proxy.frustumCulled = false;
        proxy.layers.enableAll();
      }
      used++;
      proxy.count = count;
      proxy.geometry = first.geometry;
      proxy.boundingSphere = first.boundingSphere;
      proxy.matrixWorld.copy(first.matrixWorld);
      proxy.receiveShadow = first.receiveShadow;
      // Rows can change in place (setMatrixAt does not bump the version).
      // Compare the resident prefix and union any not-yet-consumed spans.
      const matrices = proxy.instanceMatrix.array,
        colours = proxy.instanceColor?.array;
      let mi = 0,
        ci = 0,
        firstMatrix = count * 16,
        endMatrix = 0,
        firstColour = count * 3,
        endColour = 0;
      for (let j = start; j < i; j++) {
        const m = items[j].object as THREE.InstancedMesh;
        const a = m.instanceMatrix.array,
          b = m.instanceColor?.array;
        for (let k = 0; k < m.count * 16; k++, mi++) {
          if (matrices[mi] === a[k]) continue;
          matrices[mi] = a[k];
          firstMatrix = Math.min(firstMatrix, mi);
          endMatrix = mi + 1;
        }
        if (b && colours)
          for (let k = 0; k < m.count * 3; k++, ci++) {
            if (colours[ci] === b[k]) continue;
            colours[ci] = b[k];
            firstColour = Math.min(firstColour, ci);
            endColour = ci + 1;
          }
      }
      uploadSpan(proxy.instanceMatrix, firstMatrix, endMatrix);
      if (proxy.instanceColor) uploadSpan(proxy.instanceColor, firstColour, endColour);
      stage.children.push(proxy);
      head.object = proxy;
    }
    items.length = written;
  }
  return {
    stage,
    combine,
    dispose() {
      for (const m of slots) m.dispose();
      slots.length = stage.children.length = 0;
      stage.geometry.dispose();
      stage.material.dispose();
    },
  };
}

function installSharedDraws(gl: THREE.WebGLRenderer) {
  const original = gl.render;
  let pool: ReturnType<typeof instanceRuns> | undefined;
  let active: THREE.Scene | undefined;
  const render: typeof original = function (scene, camera) {
    if (
      active ||
      sharedDraws.value <= 0 ||
      eyes.get(gl) !== camera ||
      !('isScene' in scene) ||
      (scene as THREE.Scene).overrideMaterial ||
      gl.xr.isPresenting ||
      multipleViews(camera) ||
      !gl.sortObjects ||
      !gl.renderLists ||
      !('isPerspectiveCamera' in camera)
    )
      return original.call(gl, scene, camera);
    if (!pool) {
      pool = instanceRuns();
      pool.stage.intersectsFrustum = () => {
        if (active && pool) {
          pool.stage.visible = false;
          const list = gl.renderLists.get(active, 0);
          (list.sort as unknown as () => void)();
          pool.combine(list.opaque);
        }
        return false;
      };
    }
    active = scene as THREE.Scene;
    pool.stage.visible = true;
    scene.children.push(pool.stage);
    try {
      return original.call(gl, scene, camera);
    } finally {
      const index = scene.children.lastIndexOf(pool.stage);
      if (index >= 0) scene.children.splice(index, 1);
      pool.stage.children.length = 0;
      active = undefined;
    }
  };
  gl.render = render;
  return () => {
    if (gl.render === render) gl.render = original;
    pool?.dispose();
  };
}

const nativeRenderers = new WeakSet<THREE.WebGLRenderer>();
const multi = visualTerm('routeMultiDraw');
// Require a matched driver capture before enabling the raw submission path.
multi.value = 0;
const spatial = visualTerm('routeSpatialRanges');
// Diagnostic only. Extra draws offset the triangle savings on Route 42.
spatial.value = 0;
type Spans = { ends: number[]; camera: THREE.Camera | null };
const spans = new WeakMap<THREE.BufferGeometry, Spans>();

// Split only large hidden interiors. Keep both the source buffers and the order
// of all visible triangles. No fragment changes, asynchronous GPU readback or
// index uploads. A maximum of three extra commands bounds submission cost.
function installSpatialRanges(renderer: THREE.WebGLRenderer, extension: WEBGL_multi_draw | null) {
  if (extension) nativeRenderers.add(renderer);
  // Three r186 binds the VAO, program and all material state even for a
  // zero-count draw. Submit the disjoint spans against those exact bindings
  // without wrapping WebGL entry points or compiling a BatchedMesh variant.
  const starts = new Int32Array(4);
  const counts = new Int32Array(4);
  const draw = renderer.renderBufferDirect;
  const submit: typeof draw = function (camera, scene, g, m, object, group) {
    const native =
      extension &&
      multi.value > 0 &&
      !renderer.xr.isPresenting &&
      object?.userData.staticBatch &&
      !('isInstancedMesh' in object) &&
      !('isBatchedMesh' in object) &&
      !('isInstancedBufferGeometry' in g) &&
      !('isShaderMaterial' in m) &&
      !multipleViews(camera);
    const packet =
      (spatial.value > 0 || native) &&
      !group &&
      !m.transparent &&
      !('wireframe' in m && m.wireframe)
        ? spans.get(g)
        : undefined;
    if (!packet || packet.camera !== camera || !packet.ends.length)
      return draw.call(renderer, camera, scene, g, m, object, group);
    const { start, count } = g.drawRange;
    try {
      if (native && extension) {
        const gl = renderer.getContext();
        const index = g.index;
        const bytes = index?.array.BYTES_PER_ELEMENT ?? 1;
        const n = packet.ends.length / 2;
        let elements = 0;
        for (let i = 0; i < n; i++) {
          const lo = packet.ends[i * 2];
          starts[i] = lo * bytes;
          counts[i] = packet.ends[i * 2 + 1] - lo;
          elements += counts[i];
        }
        g.setDrawRange(start, 0);
        draw.call(renderer, camera, scene, g, m, object, group);
        if (index) {
          const type =
            bytes === 4 ? gl.UNSIGNED_INT : bytes === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE;
          extension.multiDrawElementsWEBGL(gl.TRIANGLES, counts, 0, type, starts, 0, n);
        } else extension.multiDrawArraysWEBGL(gl.TRIANGLES, starts, 0, counts, 0, n);
        renderer.info.render.triangles += elements / 3;
        renderer.info.render.calls++;
        return;
      }
      for (let i = 0; i < packet.ends.length; i += 2) {
        const lo = packet.ends[i];
        g.setDrawRange(lo, packet.ends[i + 1] - lo);
        draw.call(renderer, camera, scene, g, m, object, group);
      }
    } finally {
      g.setDrawRange(start, count);
    }
  };
  renderer.renderBufferDirect = submit;
  return () => {
    nativeRenderers.delete(renderer);
    if (renderer.renderBufferDirect === submit) renderer.renderBufferDirect = draw;
  };
}
