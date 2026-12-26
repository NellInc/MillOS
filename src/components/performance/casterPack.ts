import * as THREE from 'three';
import { visualTerm } from '../../runtime/visualTerms';
import {
  type Block,
  blockAllocator,
  CAST_ROW_TEXELS,
  CAST_TEXELS,
  castVertexShader,
  type FloatTable,
  floatTable,
  PACK_WIDTH,
  sendTexels,
  writeAffine,
} from './drawPackShader';
import type { SceneFront, Sift } from './sceneFront';
import { createSpots } from './spots';

/**
 * ONE SUBMISSION FOR THE SUN'S CASTERS.
 *
 * On every third frame three also draws the sun's shadow map: 680 draws in the overview on
 * medium, by 22 programs and 39 pipelines (`drawPack.ts` says what those cost), after a walk
 * of the whole scene. But all that a solid object has for a shadow map is its outline. So
 * outlines are copied here, positions and nothing else, into a few large buffers, and one
 * program draws them through WEBGL_multi_draw.
 *
 * And a spot is all that a corner is to a shadow. Two thirds of the app's corners differ from
 * another at the same spot in their normal, colour or place on a map only, so they are one here
 * (`weld`): the GPU then works out each spot once and not once for every face that meets there.
 *
 * What stays three's: the light, its camera and its map, when that is drawn, which side of a
 * surface casts, and the view test, asked of each object as three asks it. An object with more
 * to its shadow than an outline (a cut-out, bones, a depth material or a hook of its own) stays
 * in the list, and three draws it.
 *
 * A copy belongs to a geometry and not to an object, and serves only while the geometry is what
 * was copied. So objects come, go, move and change material with nothing here to keep in step.
 *
 * Runs inside the draw pack's frame, on the list its front made. Diagnostic until a paired, quiet
 * run shows the gain: `drawCasters` is authored at 0 (D-136).
 */

const term = visualTerm('drawCasters');
term.value = 0;

type Program = NonNullable<THREE.WebGLRenderer['info']['programs']>[number];
/** With a buffer of its own, or in one that several share. */
export type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

/** 0xffff restarts a strip in WebGL2, so index 65,534 is the last usable one. */
const CHUNK_VERTICES = 65_535;
const CHUNK_INDICES = 262_144;
/** 21 MB in all, and as much again until the GPU has them. */
const MAX_CHUNKS = 16;
/** Corners read before one frame, unless a single outline has more. */
const COPY_CORNERS = 16_384;
/** The matrices of sets: 2 MB. */
const ROW_TABLE = 128;
const MAX_INSTANCES = 4_096;
/** Instances copied in one pass, unless a single set is more. */
const COPY_INSTANCES = 2_048;
/** Shadow passes that something which changed is left to three, and that a copy is kept unused. */
const RETRY_PASSES = 200;
const STALE_PASSES = 300;
/** Tables in turn: one the GPU may still be reading would stall the upload. */
const RING = 4;

/** Which side of a surface three has cast, unless its material says: the one turned away. */
const CASTS = {
  [THREE.FrontSide]: THREE.BackSide,
  [THREE.BackSide]: THREE.FrontSide,
  [THREE.DoubleSide]: THREE.DoubleSide,
};
/** How a caster is culled: not at all, or by which way round its triangles are to count as fronts. */
const NOT = 0;
const AS_WOUND = 1;
const TURNED = 2;
const CULLS = 3;

interface Outline {
  geometry: THREE.BufferGeometry;
  position: Attribute;
  version: number;
  index: THREE.BufferAttribute | null;
  indexVersion: number;
  rangeStart: number;
  rangeCount: number;
  /** Elements three would draw, and once it is copied, those it is drawn by here. */
  start: number;
  count: number;
  /** Spots it takes in its chunk. */
  vertices: number;
  /** Null while it waits to be copied, and for good if it cannot be. */
  chunk: Chunk | null;
  /** Its first index there, in bytes. */
  offset: number;
  /** The last pass that asked for it, and the first in which it may be read again. */
  seen: number;
  retry: number;
}

/** The matrices of a set, in the table. */
interface Lot {
  version: number;
  block: Block | null;
  /** How many of them are there. */
  count: number;
  seen: number;
  retry: number;
}

interface Chunk {
  mesh: THREE.Mesh;
  outlines: Outline[];
  vertices: number;
  indices: number;
  /** Of those vertices, the ones of outlines that still hold. */
  live: number;
  /** What it draws in this walk, by how it is culled, and where in the records each kind starts. */
  items: number[][];
  starts: number[];
}

export interface CasterPackStatus {
  /** Drawn by the last walk of a shadow pass, and in how many submissions. */
  drawn: number;
  calls: number;
  /** Left to three by the last pass: those it might draw, and all else it walks. */
  left: number;
  passes: number;
  outlines: number;
  waiting: number;
  chunks: number;
  vertices: number;
  sets: number;
  failure: string | null;
}

export const versionOf = (a: Attribute): number => ('data' in a ? a.data.version : a.version);

/** Whether a geometry still is what was copied. */
function holds(outline: Outline): boolean {
  const { geometry, position, index } = outline;
  const { attributes, drawRange } = geometry;
  return (
    attributes.position === position &&
    versionOf(position) === outline.version &&
    geometry.index === index &&
    (index === null || index.version === outline.indexVersion) &&
    drawRange.start === outline.rangeStart &&
    drawRange.count === outline.rangeCount
  );
}

function read(geometry: THREE.BufferGeometry): Outline {
  const { index, drawRange } = geometry;
  const position = geometry.attributes.position as Attribute | undefined;
  const total = position ? (index ?? position).count : 0;
  const start = Math.max(drawRange.start, 0);
  return {
    geometry,
    position: position as Attribute,
    version: position ? versionOf(position) : 0,
    index,
    indexVersion: index?.version ?? 0,
    rangeStart: drawRange.start,
    rangeCount: drawRange.count,
    start,
    count: Math.min(drawRange.start + drawRange.count, total) - start,
    vertices: 0,
    chunk: null,
    offset: 0,
    seen: 0,
    retry: Infinity,
  };
}

/** Whether all that three would draw of it is there to be copied, and fits. */
function canCopy({ geometry, position, index, count }: Outline): boolean {
  return (
    !('isInstancedBufferGeometry' in geometry) &&
    !geometry.morphAttributes.position &&
    count > 0 &&
    count <= CHUNK_INDICES &&
    position.itemSize === 3 &&
    // Some let go of their numbers once the GPU has them.
    position.array?.length >= position.count * 3 &&
    (index === null || index.array?.length >= index.count)
  );
}

/** How the shadow of an object is culled, or -1 if three has more to do for it than draw an outline. */
function cullOf(object: THREE.Mesh): number {
  const { material } = object;
  if (
    Array.isArray(material) ||
    !material.visible ||
    material.alphaTest > 0 ||
    material.alphaToCoverage ||
    ('wireframe' in material && material.wireframe) ||
    ('displacementMap' in material && material.displacementMap) ||
    object.customDepthMaterial ||
    object.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow ||
    object.onAfterShadow !== THREE.Object3D.prototype.onAfterShadow
  )
    return -1;
  const side = material.shadowSide ?? CASTS[material.side];
  if (side === THREE.DoubleSide) return NOT;
  const mirrored = object.matrixWorld.determinantAffine() < 0;
  return (side === THREE.BackSide) !== mirrored ? TURNED : AS_WOUND;
}

export function createCasterPack(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  front: SceneFront
) {
  let map = renderer.shadowMap;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let multi: WEBGL_multi_draw | null = null;
  let inner: typeof map.render | null = null;
  /** The kind three drew last. At a change it reads every material in the scene again, so it must meet them all. */
  let kind: THREE.ShadowMapType | null = null;
  /** The camera of the frame being drawn, if the front has looked at the scene for it. */
  let eye: THREE.Camera | null = null;

  const outlines = new Map<THREE.BufferGeometry, Outline>();
  const lots = new Map<THREE.InstancedBufferAttribute, Lot>();
  const waiting: Outline[] = [];
  const chunks: Chunk[] = [];
  let blocks = blockAllocator(0, 0);
  let table: FloatTable | null = null;
  const ring: FloatTable[] = [];
  let turn = 0;

  let pass = 0;
  let swept = 0;
  let copied = 0;
  let failure: string | null = null;
  let asked: Program | null = null;
  let program: Program | null = null;
  let location: WebGLUniformLocation | null = null;

  /** The outline being copied: where its corners are, and which of those each face has. */
  const spots = createSpots();
  let faces = new Uint16Array(0);

  /** The casters of this pass that the pack draws, side by side: what, its outline, how, and with which rows. */
  const objects: THREE.InstancedMesh[] = [];
  const shapes: Outline[] = [];
  const culls: number[] = [];
  const rowStarts: number[] = [];
  let left = 0;
  let drawn = 0;
  let written = true;
  /** What the multi-draw calls read, a place for every record. */
  let offsets = new Int32Array(0);
  let counts = new Int32Array(0);
  let instances = new Int32Array(0);

  const castsUniform: { value: THREE.Texture | null } = { value: null };
  const rowsUniform: { value: THREE.Texture | null } = { value: null };
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.name = 'draw-casters';
  // Three then requires GL_ANGLE_multi_draw, which declares gl_DrawID.
  (depth as THREE.Material & { extensions?: Record<string, boolean> }).extensions = {
    multiDraw: true,
  };
  depth.onBeforeCompile = (shader) => {
    const vertex = castVertexShader(shader.vertexShader);
    if (!vertex) {
      failure = 'shader anchors';
      return;
    }
    shader.vertexShader = vertex;
    shader.uniforms.millCasts = castsUniform;
    shader.uniforms.millCastRows = rowsUniform;
  };
  depth.customProgramCacheKey = () => 'draw-casters-v2';
  /** Three reads of it that both sides cast; `submit` then culls for itself. */
  const whole = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

  const properties = () => renderer.properties.get(depth) as { currentProgram?: Program };

  // --- Copies ----------------------------------------------------------------

  function createChunk(): Chunk {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(CHUNK_VERTICES * 3), 3)
    );
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(CHUNK_INDICES), 1));
    // Three binds program, state and buffers for an empty draw; `submit` then draws against those.
    geometry.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geometry, whole);
    mesh.name = 'draw-casters';
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.layers.enableAll();
    mesh.customDepthMaterial = depth;
    const chunk: Chunk = {
      mesh,
      outlines: [],
      vertices: 0,
      indices: 0,
      live: 0,
      items: Array.from({ length: CULLS }, () => []),
      starts: new Array<number>(CULLS + 1).fill(0),
    };
    mesh.onBeforeShadow = (_renderer, _object, _camera, sun) => {
      if (!written) write(sun);
    };
    mesh.onAfterShadow = () => submit(chunk);
    chunks.push(chunk);
    return chunk;
  }

  /**
   * Reads an outline into `spots` and `faces`, each spot once. A face with two corners at one spot
   * covers nothing and is left out. False if it has more spots than a chunk can hold.
   */
  function weld(outline: Outline): boolean {
    const { position, index, start, count } = outline;
    if (!faces.length) faces = new Uint16Array(CHUNK_INDICES);
    spots.begin(count);
    const spot = (i: number) => {
      const v = index ? index.array[start + i] : start + i;
      return spots.at(position.getX(v), position.getY(v), position.getZ(v));
    };
    let corners = 0;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = spot(i);
      const b = spot(i + 1);
      const c = spot(i + 2);
      if (spots.count > CHUNK_VERTICES) return false;
      if (a === b || b === c || c === a) continue;
      faces[corners++] = a;
      faces[corners++] = b;
      faces[corners++] = c;
    }
    outline.vertices = spots.count;
    outline.count = corners;
    return true;
  }

  /** Put an outline behind the others of a chunk with room. False if there is none. */
  function copy(outline: Outline): boolean {
    if (!weld(outline)) return false;
    const { vertices, count } = outline;
    const chunk =
      chunks.find(
        (one) => one.vertices + vertices <= CHUNK_VERTICES && one.indices + count <= CHUNK_INDICES
      ) ?? (chunks.length < MAX_CHUNKS ? createChunk() : null);
    if (!chunk) return false;
    const { geometry } = chunk.mesh;
    const into = geometry.attributes.position as THREE.BufferAttribute;
    const base = chunk.vertices;
    into.array.set(spots.places(), base * 3);
    into.addUpdateRange(base * 3, vertices * 3);
    into.needsUpdate = true;
    const order = geometry.index as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) order.array[chunk.indices + i] = base + faces[i];
    order.addUpdateRange(chunk.indices, count);
    order.needsUpdate = true;
    outline.chunk = chunk;
    outline.offset = chunk.indices * 2;
    chunk.outlines.push(outline);
    chunk.vertices += vertices;
    chunk.live += vertices;
    chunk.indices += count;
    return true;
  }

  /** An outline no longer to be drawn. Its room is only got back with the whole chunk. */
  function leave(outline: Outline): void {
    const { chunk } = outline;
    if (!chunk) return;
    chunk.live -= outline.vertices;
    chunk.outlines.splice(chunk.outlines.indexOf(outline), 1);
    outline.chunk = null;
  }

  function dropChunk(chunk: Chunk): void {
    // What was left of it is read again when next it is met.
    for (const outline of chunk.outlines) {
      outline.chunk = null;
      outline.retry = 0;
    }
    chunks.splice(chunks.indexOf(chunk), 1);
    chunk.mesh.geometry.dispose();
  }

  /** The outline of a geometry if it can be drawn now. One not met before is put down to be copied. */
  function outlineOf(geometry: THREE.BufferGeometry): Outline | null {
    let outline = outlines.get(geometry);
    if (outline) {
      outline.seen = pass;
      if (outline.chunk) {
        if (holds(outline)) return outline;
        leave(outline);
        outline.retry = pass + RETRY_PASSES;
      }
      if (outline.retry > pass) return null;
    }
    outline = read(geometry);
    outline.seen = pass;
    outlines.set(geometry, outline);
    if (canCopy(outline)) waiting.push(outline);
    else outline.retry = pass + RETRY_PASSES;
    return null;
  }

  /** Where the matrices of a set start in the table, or -1 while they are not there. */
  function rowsOf({ instanceMatrix, count, morphTexture }: THREE.InstancedMesh): number {
    if (morphTexture) return -1;
    let lot = lots.get(instanceMatrix);
    if (!lot)
      lots.set(instanceMatrix, (lot = { version: -1, block: null, count: 0, seen: 0, retry: 0 }));
    lot.seen = pass;
    if (lot.block && lot.version === instanceMatrix.version && lot.count >= count)
      return lot.block.start;
    const { array, count: capacity } = instanceMatrix;
    if (
      lot.retry > pass ||
      count <= 0 ||
      count > capacity ||
      capacity > MAX_INSTANCES ||
      instanceMatrix.meshPerAttribute !== 1 ||
      !array ||
      (copied > 0 && copied + count > COPY_INSTANCES)
    )
      return -1;
    lot.block ??= blocks.take(capacity * CAST_ROW_TEXELS);
    if (!lot.block) {
      lot.retry = pass + RETRY_PASSES;
      return -1;
    }
    const { start } = lot.block;
    const { data } = (table as FloatTable).image;
    copied += count;
    lot.version = -1;
    for (let i = 0, at = start * 4; i < count; i++, at += CAST_ROW_TEXELS * 4) {
      const m = i * 16;
      if (array[m + 3] || array[m + 7] || array[m + 11] || array[m + 15] !== 1) {
        lot.retry = pass + RETRY_PASSES;
        return -1;
      }
      writeAffine(data, at, array, m);
    }
    sendTexels(table as FloatTable, start, count * CAST_ROW_TEXELS);
    lot.version = instanceMatrix.version;
    lot.count = count;
    return start;
  }

  // --- The pass --------------------------------------------------------------

  /** Whether the pack draws a caster in this pass. */
  function take(object: THREE.InstancedMesh): boolean {
    const cull = cullOf(object);
    if (cull < 0) return false;
    // The table has no room for a projective row.
    const w = object.matrixWorld.elements;
    if (w[3] || w[7] || w[11] || w[15] !== 1) return false;
    const outline = outlineOf(object.geometry);
    if (!outline) return false;
    const rows = 'isInstancedMesh' in object ? rowsOf(object) : 0;
    if (rows < 0) return false;
    objects.push(object);
    shapes.push(outline);
    culls.push(cull);
    rowStarts.push(rows);
    return true;
  }

  /**
   * Of the objects three would meet, those it must in a shadow pass: any it may find something
   * below, and casters the pack does not draw.
   */
  const sift: Sift = (met, found, count, plain, list) => {
    pass++;
    const { layers } = eye as THREE.Camera;
    objects.length = shapes.length = culls.length = rowStarts.length = copied = 0;
    let n = 0;
    for (let i = 0; i < count; i++) {
      const object = met[found[i]] as THREE.InstancedMesh;
      if (plain[found[i]] === 1 && object.children.length === 0) {
        if (!object.visible || !object.castShadow || !object.layers.test(layers)) continue;
        if (take(object)) continue;
      }
      list[n++] = object;
    }
    left = n;
    const most = objects.length;
    if (offsets.length < most) {
      offsets = new Int32Array(most * 2);
      counts = new Int32Array(most * 2);
      instances = new Int32Array(most * 2);
    }
    return n;
  };

  /** Three visits it last in each walk, and then its children, one for each chunk with a caster in view. */
  const stage = new THREE.Mesh(new THREE.BufferGeometry(), whole);
  stage.name = 'draw-casters-stage';
  stage.castShadow = true;
  stage.layers.enableAll();
  stage.intersectsFrustum = (frustum) => {
    drawn = 0;
    for (let c = 0; c < chunks.length; c++)
      for (let k = 0; k < CULLS; k++) chunks[c].items[k].length = 0;
    for (let i = 0; i < objects.length; i++) {
      const object = objects[i];
      if (object.frustumCulled && !object.intersectsFrustum(frustum)) continue;
      (shapes[i].chunk as Chunk).items[culls[i]].push(i);
      drawn++;
    }
    let n = 0;
    for (let c = 0; c < chunks.length; c++) {
      const { items, mesh } = chunks[c];
      if (items[NOT].length + items[AS_WOUND].length + items[TURNED].length)
        stage.children[n++] = mesh;
    }
    stage.children.length = n;
    written = false;
    return false;
  };

  /** The records of all that is in view, once the walk's first submission tells through which camera. */
  function write({ matrixWorldInverse }: THREE.Camera): void {
    written = true;
    const need = Math.ceil((drawn * CAST_TEXELS) / PACK_WIDTH);
    if (!ring.length || ring[0].image.height < need) {
      for (const old of ring) old.dispose();
      const rows = 2 ** Math.ceil(Math.log2(Math.max(need, 4)));
      for (let i = 0; i < RING; i++) ring[i] = floatTable(rows);
    }
    turn = (turn + 1) % RING;
    const texture = ring[turn];
    const { data } = texture.image;
    let n = 0;
    for (let c = 0; c < chunks.length; c++) {
      const { items, starts } = chunks[c];
      for (let k = 0; k < CULLS; k++) {
        starts[k] = n;
        for (let i = 0; i < items[k].length; i++, n++) {
          const caster = items[k][i];
          const object = objects[caster];
          const at = n * CAST_TEXELS * 4;
          object.modelViewMatrix.multiplyMatrices(matrixWorldInverse, object.matrixWorld);
          writeAffine(data, at, object.modelViewMatrix.elements);
          data[at + 12] = rowStarts[caster];
          data[at + 13] = 'isInstancedMesh' in object ? 0 : 1;
          offsets[n] = shapes[caster].offset;
          counts[n] = shapes[caster].count;
          instances[n] = 'isInstancedMesh' in object ? object.count : 1;
        }
      }
      starts[CULLS] = n;
    }
    // Three sends both tables with the first draw into a target, which this comes before.
    texture.needsUpdate = true;
    castsUniform.value = texture;
  }

  /** Draw a chunk's casters against the state three bound for its empty draw. */
  function submit({ starts }: Chunk): void {
    const { currentProgram } = properties();
    if (!multi || !currentProgram) return;
    if (currentProgram !== program) {
      // Another variant than the one prepared: a stall, not a loss.
      program = currentProgram;
      location = gl.getUniformLocation(program.program as WebGLProgram, 'millCastFirst');
    }
    const { state, info } = renderer;
    for (let k = 0; k < CULLS; k++) {
      const from = starts[k];
      const size = starts[k + 1] - from;
      if (!size) continue;
      if (k === NOT) state.disable(gl.CULL_FACE);
      else state.enable(gl.CULL_FACE);
      state.setFlipSided(k === TURNED);
      // `gl_DrawID` starts again with every call.
      gl.uniform1i(location, from);
      multi.multiDrawElementsInstancedWEBGL(
        gl.TRIANGLES,
        counts,
        from,
        gl.UNSIGNED_SHORT,
        offsets,
        from,
        instances,
        from,
        size
      );
      for (let i = from; i < from + size; i++)
        info.render.triangles += (counts[i] / 3) * instances[i];
    }
  }

  /** Whether three is about to walk the scene for a shadow map that the pack can help with. */
  function isDue(lights: THREE.Light[], camera: THREE.Camera): boolean {
    if (!map.enabled || (!map.autoUpdate && !map.needsUpdate) || !lights.length) return false;
    const same = map.type === kind;
    kind = map.type;
    if (!same || kind === THREE.VSMShadowMap || camera !== eye || !program) return false;
    let due = false;
    for (let i = 0; i < lights.length; i++) {
      const { shadow } = lights[i] as THREE.DirectionalLight;
      if (!shadow || (!shadow.autoUpdate && !shadow.needsUpdate)) continue;
      // The one is drawn by another program, to show how far instead of how deep. The other, the
      // sun's on high and ultra, has two views in one target, and the tables are sent once for each.
      if ('isPointLight' in lights[i] || shadow.getViewportCount() > 1) return false;
      due = true;
    }
    return due;
  }

  const render: typeof map.render = function (lights, target, camera) {
    const draw = inner as typeof map.render;
    if (!isDue(lights, camera) || !front.lendAgain(stage, sift))
      return draw.call(map, lights, target, camera);
    try {
      draw.call(map, lights, target, camera);
    } finally {
      front.takeBack();
      stage.children.length = 0;
    }
  };

  // --- Between frames ----------------------------------------------------------

  /** For the kind of target a shadow map is, and off the frame: three waits for a program it needs. */
  function compile(camera: THREE.Camera): void {
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const level = renderer.getActiveMipmapLevel();
    const blank = new THREE.WebGLRenderTarget(1, 1);
    try {
      renderer.setRenderTarget(blank);
      renderer.compile(new THREE.Mesh(stage.geometry, depth), camera, scene);
    } finally {
      renderer.setRenderTarget(target, face, level);
      blank.dispose();
    }
    asked = properties().currentProgram ?? null;
    if (!asked) failure ??= 'no program';
  }

  function settle(one: Program & { isReady?: () => boolean }): void {
    if (one.isReady && !one.isReady()) return;
    const handle = one.program as WebGLProgram;
    asked = null;
    location = gl.getUniformLocation(handle, 'millCastFirst');
    if (gl.getProgramParameter(handle, gl.LINK_STATUS) && location) program = one;
    else failure = (gl.getProgramInfoLog(handle) ?? '').trim().slice(0, 600) || 'link';
  }

  function sweep(): void {
    for (const [geometry, outline] of outlines) {
      if (pass - outline.seen < STALE_PASSES) continue;
      leave(outline);
      outlines.delete(geometry);
    }
    for (const [matrices, lot] of lots) {
      if (pass - lot.seen < STALE_PASSES) continue;
      if (lot.block) blocks.give(lot.block);
      lots.delete(matrices);
    }
  }

  function start(): void {
    table = floatTable(ROW_TABLE);
    rowsUniform.value = table;
    blocks = blockAllocator(0, ROW_TABLE * PACK_WIDTH);
    // A single object is drawn as a set of one that lies where it is.
    const { start: at } = blocks.take(CAST_ROW_TEXELS) as Block;
    writeAffine(table.image.data, at, new THREE.Matrix4().elements);
    sendTexels(table, at, CAST_ROW_TEXELS);
  }

  /** Drop every copy. Also what a restored context needs. */
  function reset(): void {
    for (const { mesh } of chunks) mesh.geometry.dispose();
    for (const texture of ring) texture.dispose();
    table?.dispose();
    depth.dispose();
    outlines.clear();
    lots.clear();
    chunks.length = ring.length = waiting.length = 0;
    objects.length = shapes.length = culls.length = rowStarts.length = 0;
    table = asked = program = location = failure = eye = null;
    castsUniform.value = rowsUniform.value = null;
    pass = swept = drawn = left = 0;
    kind = null;
  }

  return {
    /** One piece of work before a frame: get the program, copy what waits, let go of what nobody casts. */
    work(camera: THREE.Camera, extension: WEBGL_multi_draw | null): void {
      multi = extension;
      if (term.value <= 0 || !multi || failure || !renderer.shadowMap.enabled) return;
      // A restored context comes with a new one.
      if (!inner || map !== renderer.shadowMap) {
        map = renderer.shadowMap;
        inner = map.render;
        map.render = render;
      }
      if (!table) start();
      if (asked) return settle(asked);
      if (!program) return compile(camera);
      if (pass >= swept + STALE_PASSES) {
        swept = pass;
        sweep();
      }
      const sparse = chunks.find(({ live, vertices }) => live * 2 < vertices);
      if (sparse) dropChunk(sparse);
      for (let n = 0; waiting.length && n < COPY_CORNERS; ) {
        const outline = waiting.shift() as Outline;
        n += outline.count;
        // It may have let go of its numbers since.
        if (!canCopy(outline) || !copy(outline)) outline.retry = pass + RETRY_PASSES;
      }
    },
    /** For the frame about to be drawn: its camera, or null if the front does not look. */
    hold(camera: THREE.Camera | null): void {
      eye = term.value > 0 ? camera : null;
    },
    status(): CasterPackStatus {
      return {
        drawn,
        calls: chunks.reduce(
          (sum, { items }) => sum + items.filter((list) => list.length).length,
          0
        ),
        left,
        passes: pass,
        outlines: outlines.size,
        waiting: waiting.length,
        chunks: chunks.length,
        vertices: chunks.reduce((sum, chunk) => sum + chunk.live, 0),
        sets: lots.size,
        failure,
      };
    },
    reset,
    dispose(): void {
      if (inner && map.render === render) map.render = inner;
      reset();
      stage.geometry.dispose();
      whole.dispose();
    },
  };
}

export type CasterPack = ReturnType<typeof createCasterPack>;
