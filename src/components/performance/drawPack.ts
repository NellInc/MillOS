import * as THREE from 'three';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { civicUnderlyingHooks } from '../../shaders/civicLampShadows';
import { type Attribute, type CasterPackStatus, createCasterPack, versionOf } from './casterPack';
import { finishStreamUnderlying } from './finishStream';
import { coverOutside, isPaged } from './passBatches';
import { createSceneFront, type SceneFrontStatus } from './sceneFront';
import {
  ownsOnlyWorldSurface,
  surfaceRows,
  WORLD_SURFACE_CACHE_KEY,
  type WorldSurfaceMaterial,
} from '../../utils/worldSurface';
import {
  type Block,
  blockAllocator,
  fieldsOf,
  floatTable,
  INSTANCE_TEXELS,
  PACK_WIDTH,
  type PackKind,
  packFragmentShader,
  packVertexShader,
  RECORD_TEXELS,
  SLOT_TEXELS,
  SURFACE_FIRST,
  SURFACE_ROWS,
  writeAffine,
} from './drawPackShader';

/**
 * ONE SUBMISSION FOR MANY SMALL DRAWS.
 *
 * The overview submits some 1,300 draws, and three spends about 9 us of the
 * main thread on each: a program lookup, a material's worth of uniforms, one
 * matrix set, one GL call. Most of those draws differ from a neighbour only in
 * numbers (a tint, a roughness, a surface profile, a matrix) and not in
 * program, textures or GL state. This module keeps the numbers in two tables
 * and submits each such class once, through WEBGL_multi_draw.
 *
 * What the driver pays for is not the calls but the pipelines. ANGLE on Metal keeps
 * 96 of them: a frame that uses more, in the same order as the last, finds almost
 * none where it left them and builds each again, 30 to 50 us of the GPU process
 * apiece. So one program here serves what three gives a dozen (`FOLDED`), by one
 * vertex layout (`readBy`), and what is left to three costs the most by its programs.
 *
 * What stays three's, and the original objects': visibility, layers, frustum
 * culling, LOD, picking, shadows, sort order inside a class, disposal. The pack
 * acts at the END of three's own projection: it takes the draws it can stand in
 * for out of the finished lists and puts one proxy per class in their place. An
 * object it does not know, or no longer recognises, is simply left in its list.
 * So every failure here costs speed and never a wrong picture.
 *
 * What moves is the order of submission, which for opaque draws the depth test
 * makes harmless except beside one that writes no depth or ignores it (paint on
 * the ground): a chunk is submitted before and after those, in two parts
 * (`divide`). Of two surfaces at EXACTLY one depth the later drawn stays, which three
 * settles by material number: a chunk is numbered without gaps and stands where three
 * has its first member (`stand`), so nearly all such pairs keep their winner. Polygon
 * offsets are for the rest. Among paint and among transparent draws order always counts,
 * but only where two share a pixel: one moves only past others that its bounds on screen
 * cannot touch (`layPaint`, `join`).
 *
 * Draws that leave nothing on screen are dropped from the lists too (`idle`). And a
 * packed object need not enter them: its visibility test hands it to the pack and
 * tells three it is out of view (`guard`), unless anything about it is in doubt.
 *
 *   - `Slot`   a material's row in the static table, compared every frame with
 *              the live material (a colour or a surface profile may change
 *              without a version bump).
 *   - `Shape`  a geometry, with the attribute versions it was copied at.
 *   - `Class`  everything two draws must share: program, GL state, vertex layout,
 *              render order. A run of members with the same maps is one GL call;
 *              between two runs `dress` changes what three would have.
 *   - `Chunk`  up to 65,535 vertices of one class, merged once and then fixed;
 *              late arrivals rebuild the last chunk or start another.
 *   - the frame table holds nine texels per drawn object, rewritten each frame
 *     with the matrices three itself would have uploaded.
 *
 * A program is compiled outside the frame and polled; until it links, and
 * whenever the light counts, fog, environment size or target kind that three
 * keys programs on change (dusk lights the lamps), the class draws as before.
 *
 * Diagnostic until a paired, quiet run shows the gain: `drawPack` is authored
 * at 0 (D-136), and at 0 nothing here is installed.
 */

const term = visualTerm('drawPack');
term.value = 0;

/** Take packed objects as three tests them for view, not from its finished list. */
const gating = visualTerm('drawGate');
/** Have three walk a list of what matters in the scene, not all of it (`sceneFront.ts`). */
const listing = visualTerm('sceneFront');
/** Compare a material whole with its record on one frame in `TURNS`, not on every one. */
const turning = visualTerm('drawTurns');
/** Stand a submission where three has its first member, not after all that is left to three. */
const placing = visualTerm('drawPlace');

/** Any material here. A basic one has some of the same fields, and none besides that count. */
type Standard = THREE.MeshStandardMaterial;
type ViewTest = THREE.Mesh['intersectsFrustum'];
type Program = NonNullable<THREE.WebGLRenderer['info']['programs']>[number];
type RenderItem = ReturnType<THREE.WebGLRenderer['renderLists']['get']>['opaque'][number];
/** Three numbers its materials; its types leave the number out. */
type Numbered = THREE.Material & { readonly id: number };

/** With fewer under one program, that program costs what the member's own would have. */
const MIN_MEMBERS = 2;
/** Frames a class must gain no member before it is merged. */
const SETTLE_FRAMES = 30;
/** A power of two. */
const TURNS = 4;
/** How long a material that changed of itself is compared whole on every frame. */
const RESTLESS_FRAMES = 600;
/** Frames between two pieces of build work, so neither lands on the other. */
const BUILD_GAP = 4;
/** 0xffff restarts a strip in WebGL2, so index 65,534 is the last usable one. */
const MAX_VERTICES = 65_535;
/** More than this, or half of those vertices, and a shape is drawn from its own buffers. */
const MAX_INDICES = 24_000;
const MAX_INSTANCES = 4_096;
/** Merged copies in all, 77 MB in the common layout. */
const VERTEX_BUDGET = 1_600_000;
const NOTES_PER_FRAME = 24;
/** Of those, what it takes besides to read a material not met before, and what hooks make of it. */
const READ_NOTES = 3;
const MADE_NOTES = 8;
const PENDING_PROGRAMS = 4;
const RETRY_FRAMES = 600;
const STALE_FRAMES = 900;
/** An object that changes more often than this is cheaper drawn on its own, */
const STRIKES = 8;
/** but a set that only moves is not if it has no more instances than this. */
const SMALL_SET = 256;
/** Puts a chunk before or after all of its render order; those are whole numbers. */
const NUDGE = 1 / 1024;
/** Puts a draw in its material's place there, by far less than two draws of paint lie apart. */
const stepOf = (number: number) => Math.min(number, 2 ** 20) * 2 ** -40;
/** Table rows given to materials; the rest hold instances. */
const SLOT_ROWS = 64;
const TABLE_ROWS = 256;
const SLOTS = (SLOT_ROWS * PACK_WIDTH) / SLOT_TEXELS;

/** Read by three only where the pack refuses the material, or never for colour. */
const INERT_FIELDS = new Set([
  'isMaterial',
  'isMeshStandardMaterial',
  'isMeshBasicMaterial',
  'uuid',
  'name',
  'userData',
  'version',
  'defines',
  'visible',
  'allowOverride',
  'shadowSide',
  'clipShadows',
  'clipIntersection',
  'wireframeLinewidth',
  'wireframeLinecap',
  'wireframeLinejoin',
  'displacementScale',
  'displacementBias',
]);
/** Carried by the material's slot, so members of a class may differ in them. */
const SLOT_FIELDS = new Set([
  'color',
  'opacity',
  'emissive',
  'emissiveIntensity',
  'roughness',
  'metalness',
  'envMapIntensity',
  'aoMapIntensity',
  'normalScale',
  'bumpScale',
  'forceSinglePass',
]);
const SLOT_SURFACE_FIELDS = new Set([
  'uSurfMask',
  'uSurfDetail',
  'uSurfFibre',
  'uSurfSpan',
  'uSurfGrime',
  'uSurfDust',
  'uSurfBare',
  'uSurfSlab',
  'uSurfDeck',
  'uSurfFinish',
  'uSurfBevel',
  'uSurfClass',
  'uSurfStrength',
  'uSurfDepth',
  'uSurfRibNyquist',
  'uSurfWeatherStrength',
  'uMatFinish',
  'uMatEdge',
  'uMatSheen',
  'uMatClassTone',
  'uSurfRib',
  'uSurfAge',
  'uSurfAgeSpan',
  'uSurfWeatherWetness',
]);
const keyedFields = (material: THREE.Material) =>
  Object.keys(material).filter((name) => !INERT_FIELDS.has(name) && !SLOT_FIELDS.has(name));
const LIT_FIELDS = keyedFields(new THREE.MeshStandardMaterial());
const BASIC_FIELDS = keyedFields(new THREE.MeshBasicMaterial());
const isLit = (material: THREE.Material): boolean => 'isMeshStandardMaterial' in material;
const MAPS = [
  'map',
  'lightMap',
  'aoMap',
  'emissiveMap',
  'bumpMap',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'alphaMap',
] as const;

/**
 * Maps that can change between two draws of one program: it depends on whether there is
 * one and on its channel, not on which. (A light map brings a strength no slot carries.)
 */
const LOOK_MAPS = [
  'map',
  'aoMap',
  'emissiveMap',
  'bumpMap',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'alphaMap',
] as const;
type LookMap = (typeof LOOK_MAPS)[number];
const TRANSFORMS = Object.fromEntries(LOOK_MAPS.map((name) => [name, `${name}Transform`]));
const isLookMap = (name: string): name is LookMap =>
  (LOOK_MAPS as readonly string[]).includes(name);
const PLAIN_TEXTURES = new Set<object>(
  [THREE.Texture, THREE.DataTexture, THREE.CanvasTexture, THREE.CompressedTexture].map(
    (kind) => kind.prototype
  )
);

/** Whether binding it is all it takes: no video, no target, no layers. */
function isPlain(texture: THREE.Texture): boolean {
  return (
    PLAIN_TEXTURES.has(Object.getPrototypeOf(texture)) &&
    !texture.isRenderTargetTexture &&
    !texture.isArrayTexture
  );
}

/** A map one class may hold several of. Normals that come packed take another program. */
function isLook(name: LookMap, texture?: THREE.Texture | null): texture is THREE.Texture {
  return (
    !!texture && isPlain(texture) && (name !== 'normalMap' || texture.format === THREE.RGBAFormat)
  );
}

const BLANKS = new Set<string>(LOOK_MAPS.filter((name) => !/bump|alpha/.test(name)));
/** Whether a program that reads this map serves a material with none: a blank one shows nothing. */
function canBeBlank(m: Standard, name: string): boolean {
  if (name === 'alphaMap') return m.transparent || m.alphaTest > 0;
  if (!isLit(m)) return name === 'map';
  // Three reads bumps only where there are no normals.
  return BLANKS.has(name) && (name !== 'normalMap' || !m.bumpMap);
}

/** The vertex attribute a map is laid out by. */
const layoutOf = ({ channel }: THREE.Texture) => (channel ? `uv${channel}` : 'uv');

/** The channel all maps of a material are laid out by, if it is one, and not the first. */
function channelOf(m: Standard): number {
  let found = m.lightMap ? 0 : -1;
  for (const name of LOOK_MAPS) {
    const map = m[name];
    if (map && found < 0) found = map.channel;
    if (map && map.channel !== found) return 0;
  }
  return Math.max(found, 0);
}
/** Where a lane of a class comes from in a shape whose maps lie by that channel. */
const sourceOf = (lane: string, channel: number) =>
  channel && lane === 'uv' ? `uv${channel}` : lane;

/** Clear and with two sides, three draws it once for each, far one first, unless told not to. */
const isTwice = (m: Pick<THREE.Material, 'transparent' | 'side' | 'forceSinglePass'>) =>
  m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass;

/** What of its triangles a draw shows: with none of these their fronts, as they are wound. */
const MIRRORED = 1;
const BACKS = 2;
const BOTH = 4;

/** All that three itself gives a program, lit or not. The rest a hook has added. */
const [LIT_UNIFORMS, BASIC_UNIFORMS] = (['physical', 'basic'] as const).map(
  (shader) => new Set([...Object.keys(THREE.ShaderLib[shader].uniforms), 'clippingPlanes'])
);

/** The attributes a program reads of a geometry: neither GL's own nor those of a set. */
const attributesOf = (program: Program) =>
  Object.keys(program.getAttributes() as object).filter(
    (name) => !/^(?:gl_|instanceMatrix$|instanceColor$)/.test(name)
  );

/** A uniform that a hook gave its material. */
interface Gift {
  name: string;
  uniform: THREE.IUniform;
  /** Whether each member of a class may have one of its own: numbers, or a plain texture. */
  own: boolean;
  /** Its value when read, if another in its place must be noticed: a texture, or one not `own`. */
  held: unknown;
}

/** Whether one call or one binding gives a program this value. */
function isSettable(value: unknown): boolean {
  if (value === null || typeof value !== 'object')
    return typeof value === 'number' || typeof value === 'boolean';
  if ('isTexture' in value) return isPlain(value as THREE.Texture);
  // Numbers, however many: rows of lights are none while no such light is on.
  if (ArrayBuffer.isView(value)) return true;
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'number' || (typeof first === 'object' && 'toArray' in (first ?? {}));
}

function readGifts(m: Standard, uniforms: Record<string, THREE.IUniform>): Gift[] {
  const gifts: Gift[] = [];
  const threes = isLit(m) ? LIT_UNIFORMS : BASIC_UNIFORMS;
  for (const name in uniforms) {
    if (threes.has(name)) continue;
    const uniform = uniforms[name];
    const { value } = uniform;
    const own = isSettable(value);
    gifts.push({ name, uniform, own, held: own && !value?.isTexture ? undefined : value });
  }
  return gifts;
}

/**
 * What a class binds until a look is put on, and for members without that map, by layout.
 * All of them are ones, or for normals a level surface: in half floats, as bytes have no 0.5.
 */
const blanks = [0, 1, 2, 3].map((channel) => {
  const half = THREE.DataUtils.toHalfFloat;
  const white = new THREE.DataTexture(new Uint8Array(4).fill(255), 1, 1);
  const level = new THREE.DataTexture(
    new Uint16Array([half(0.5), half(0.5), half(1), half(1)]),
    1,
    1,
    THREE.RGBAFormat,
    THREE.HalfFloatType
  );
  for (const map of [white, level]) {
    map.colorSpace = THREE.NoColorSpace;
    map.channel = channel;
    map.needsUpdate = true;
  }
  return { white, level };
});
const blankFor = (name: LookMap, channel = 0) =>
  name === 'normalMap' ? blanks[channel].level : blanks[channel].white;
/** Where a blank map of normals lies: all at one point, so that it gives them no way to lean. */
const NOWHERE = new THREE.Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0);

/** 64 bits of a text (cyrb53's mixing), for keys that would else hold all of a shader. */
function digest(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

const identities = new WeakMap<object, number>();
let nextIdentity = 1;
function identity(value: object): string {
  let id = identities.get(value);
  if (id === undefined) identities.set(value, (id = nextIdentity++));
  return `@${id}`;
}

function token(value: unknown): string {
  if (value === null || typeof value !== 'object') return String(value);
  if ('isTexture' in value) return `t${(value as THREE.Texture).id}`;
  if ('toArray' in value) return (value as THREE.Color).toArray().join(',');
  return identity(value);
}

/** The world surface's live uniforms, when it is the material's only host. */
function surfaceOf(material: Standard) {
  return ownsOnlyWorldSurface(material)
    ? (material as unknown as WorldSurfaceMaterial).userData.millosWorldSurface
    : undefined;
}

/** The hooks under the two wrappers known here, and whether the vertices carry the finish. */
function hooksOf(m: Standard) {
  const civic = civicUnderlyingHooks(m);
  const before = civic?.before ?? m.onBeforeCompile;
  const key = civic?.key ?? m.customProgramCacheKey;
  const stream = finishStreamUnderlying(before, key);
  return { before: stream?.before ?? before, key: stream?.key ?? key, streamed: !!stream };
}

/**
 * Why a material cannot be packed, or null. Whatever its hooks do to its shader, the
 * pack's program is made by them too: those not known here (`knowsHooks`, by identity,
 * never by name) only have to wait until three has a program of theirs to compare with.
 */
export function refuseMaterial(material: THREE.Material): string | null {
  // Not `instanceof`: a subclass can override the hooks on its own prototype.
  const kind = Object.getPrototypeOf(material);
  if (kind !== THREE.MeshStandardMaterial.prototype && kind !== THREE.MeshBasicMaterial.prototype)
    return 'type';
  const m = material as Standard;
  if (
    // Three turns their relief over for the far side, and a slot holds one of each.
    (isTwice(m) && (m.normalMap || m.bumpMap)) ||
    !m.visible ||
    !m.depthTest ||
    !m.colorWrite ||
    m.depthFunc !== THREE.LessEqualDepth ||
    // Any but one's own: what those are made of is in no key.
    (m.transparent
      ? m.blending < THREE.NormalBlending || m.blending > THREE.MultiplyBlending
      : m.blending !== THREE.NormalBlending) ||
    m.stencilWrite ||
    m.alphaHash ||
    m.wireframe ||
    m.displacementMap ||
    // Of these the unlit shader makes more than the lit one, and no key says what.
    (!isLit(m) && (m.envMap || (m as { specularMap?: unknown }).specularMap)) ||
    m.clippingPlanes?.length ||
    (m.normalMap && m.normalMapType !== THREE.TangentSpaceNormalMap) ||
    'extensions' in m
  )
    return 'state';
  return m.onBeforeRender === THREE.Material.prototype.onBeforeRender ? null : 'hook';
}

/** Whether everything that edits its shader is known here. */
function knowsHooks(m: Standard): boolean {
  const plain = THREE.Material.prototype;
  const { before, key } = hooksOf(m);
  if (before === plain.onBeforeCompile && key === plain.customProgramCacheKey) return true;
  return surfaceOf(m) !== undefined && key.call(m) === WORLD_SURFACE_CACHE_KEY;
}

/** Whether its shader leaves every vertex where the geometry and the matrices put it. */
export function keepsPlace(m: THREE.Material): boolean {
  return (
    !('isShaderMaterial' in m) &&
    !('isPointsMaterial' in m) &&
    !('displacementMap' in m && m.displacementMap) &&
    knowsHooks(m as Standard)
  );
}

/** Whether what such a draw leaves on screen depends on the draws before it. */
export function dependsOnOrder(m: THREE.Material): boolean {
  // Writes neither depth nor colour: only a stencil would show.
  if (!m.depthWrite && !m.colorWrite) return m.stencilWrite;
  return (
    !m.depthWrite ||
    !m.depthTest ||
    !m.colorWrite ||
    m.stencilWrite ||
    m.depthFunc !== THREE.LessEqualDepth ||
    (m.blending !== THREE.NormalBlending && m.blending !== THREE.NoBlending)
  );
}

/**
 * Whether a program that cuts serves it without a cut-off, as nothing is less than none. Only a
 * clear draw: what is solid would no longer hide what lies behind it before that is shaded.
 */
const canCutNone = (m: Standard) => m.transparent && !m.alphaToCoverage && knowsHooks(m);

/** How much a key leaves out: nothing; what `dress` can change; what a program can be blind to. */
const WHOLE = 0;
export const PROGRAM = 1;
export const FOLDED = 2;

/**
 * Everything two packed materials must agree on. Fields the slot carries are
 * left out; every other field three reads is in, textures by identity, so a
 * field a later three adds separates classes rather than being missed.
 * `gifts`: what hooks that are not known here gave it.
 *
 * Under `FOLDED` go materials that one program can serve though three would give each its
 * own: it reads a map, a colour or another side that those without have blank, white and
 * culled, and maps by `channel` as by the first. What more it rests on, besides the
 * material, `programOf` adds. (Whether depth is written the class says, not the program.)
 */
export function materialKey(
  m: Standard,
  gifts: readonly Gift[] = [],
  less = WHOLE,
  hooks = m.customProgramCacheKey(),
  channel = 0
): string {
  const lit = isLit(m);
  const parts = [lit ? '' : 'basic', hooks];
  for (const name of lit ? LIT_FIELDS : BASIC_FIELDS) {
    const value = (m as unknown as Record<string, unknown>)[name];
    if (less > WHOLE) {
      if (name === 'depthWrite' || name.startsWith('polygonOffset')) continue;
      if (name === '_alphaTest') {
        parts.push(`cut=${m.alphaTest > 0 || (less > PROGRAM && canCutNone(m))}`);
        continue;
      }
      const map = isLookMap(name) ? m[name] : null;
      if (isLook(name as LookMap, map) || (less > PROGRAM && !map && canBeBlank(m, name))) {
        parts.push(`${name}=${map && map.channel !== channel ? layoutOf(map) : 'uv'}`);
        continue;
      }
    }
    if (less > PROGRAM) {
      if (name === 'vertexColors' || name === 'toneMapped') continue;
      if (name === 'side' || (lit && name.startsWith('envMap'))) continue;
    }
    if (name === 'lightMapIntensity' && !m.lightMap) continue;
    if (name === 'envMapRotation' && !m.envMap) continue;
    // With one, it is of the one type taken here.
    if (name === 'normalMapType' && (less > PROGRAM || !m.normalMap)) continue;
    if (!m.polygonOffset && (name === 'polygonOffsetFactor' || name === 'polygonOffsetUnits'))
      continue;
    // Three's own ways of blending read none of these, and the stencil is refused above.
    if (/^(?:blend[SDEAC]|stencil)/.test(name)) continue;
    parts.push(`${name}=${token(value)}`);
  }
  for (const name of Object.keys(m.defines ?? {}).sort())
    if (name !== 'MILL_SEPARATE_SURFACE_FIELDS') parts.push(`#${name}=${m.defines?.[name]}`);
  const surface = surfaceOf(m) as Record<string, object> | undefined;
  // A uniform the slot does not carry must be the same object for every member.
  if (surface)
    for (const name of Object.keys(surface).sort())
      if (!SLOT_SURFACE_FIELDS.has(name)) parts.push(`${name}=${identity(surface[name])}`);
  for (const { name, uniform, own } of gifts)
    parts.push(less > WHOLE && own ? name : `${name}=${identity(uniform)}`);
  return parts.join('|');
}

/** A question whether there is any of what folding puts there for all, or takes away. */
const ASKS =
  /^\s*#\s*(?:el)?if.*\b(?:USE_(?:(?:AO|ALPHA|EMISSIVE|METALNESS|ROUGHNESS)?MAP|NORMALMAP(?:_\w+)?|COLOR(?:_ALPHA)?|INSTANCING_COLOR)|DOUBLE_SIDED|FLIP_SIDED)\b/;
/** What then only turns normals to the eye, or only tints. */
const SCALES = /^(.*)\n((?:[ \t]*[\w.[\]]+ \*= (?:faceDirection|vColor(?:\.rgb)?);[ \t]*\n)+).*$/;
/** Whether it asks only to scale by what folding made one: right for those that have none of it. */
function onlyScales(block: string): boolean {
  const [, asked, body] = SCALES.exec(block) ?? [];
  if (!body) return false;
  const [turns, tints] = [body.includes('faceDirection'), body.includes('vColor')];
  if (turns && tints) return false;
  return !ASKS.test(asked.replace(turns ? /\bDOUBLE_SIDED\b/g : /\bUSE_COLOR(?:_ALPHA)?\b/g, ''));
}

/**
 * The first question by which a hook could tell a folded program from its material's own, or
 * null. Not one that three's own parts ask, as the app has edited them: a hook may write a
 * part out in full, and all that a folded program makes of it is right wherever it stands.
 */
export function tellsFolds(source: string): string | null {
  const lines = source.split('\n');
  const open: { from: number; asked: string | null }[] = [];
  let parts: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const word = /^\s*#\s*(if|elif|endif)/.exec(lines[i])?.[1];
    if (!word) continue;
    if (word === 'if') open.push({ from: i, asked: null });
    const block = open[open.length - 1];
    if (!block) return lines[i];
    if (word !== 'endif') {
      if (ASKS.test(lines[i])) block.asked ??= lines[i].trim();
      continue;
    }
    open.pop();
    if (!block.asked) continue;
    // Without the indent of the `#include` it may have been put in place of.
    const text = lines
      .slice(block.from, i + 1)
      .join('\n')
      .trimStart();
    if (onlyScales(text)) continue;
    parts ??= Object.values(THREE.ShaderChunk).join('\n');
    if (!parts.includes(text)) return block.asked;
  }
  return null;
}

/** Its macros, and what its maps are laid out by. Three reads them only as it picks a program. */
function definesOf(m: Standard): string {
  let text = '';
  for (const name in m.defines) text += `#${name}=${m.defines[name]}`;
  for (const name of MAPS) text += m[name]?.channel ?? '-';
  return text;
}

/** The fields a class was keyed on, for an exact cheap compare. */
function stateOf(m: Standard) {
  const { x, y, z, order } = m.envMapRotation;
  return {
    defines: definesOf(m),
    map: m.map,
    lightMap: m.lightMap,
    lightMapIntensity: m.lightMapIntensity,
    aoMap: m.aoMap,
    emissiveMap: m.emissiveMap,
    bumpMap: m.bumpMap,
    normalMap: m.normalMap,
    normalMapType: m.normalMapType,
    roughnessMap: m.roughnessMap,
    metalnessMap: m.metalnessMap,
    alphaMap: m.alphaMap,
    envMap: m.envMap,
    envX: x,
    envY: y,
    envZ: z,
    envOrder: order,
    displacementMap: m.displacementMap,
    precision: m.precision,
    transparent: m.transparent,
    side: m.side,
    forceSinglePass: m.forceSinglePass,
    wireframe: m.wireframe,
    flatShading: m.flatShading,
    vertexColors: m.vertexColors,
    fog: m.fog,
    toneMapped: m.toneMapped,
    dithering: m.dithering,
    alphaTest: m.alphaTest,
    alphaHash: m.alphaHash,
    alphaToCoverage: m.alphaToCoverage,
    premultipliedAlpha: m.premultipliedAlpha,
    blending: m.blending,
    depthTest: m.depthTest,
    depthWrite: m.depthWrite,
    depthFunc: m.depthFunc,
    colorWrite: m.colorWrite,
    stencilWrite: m.stencilWrite,
    clippingPlanes: m.clippingPlanes,
    polygonOffset: m.polygonOffset,
    polygonOffsetFactor: m.polygonOffsetFactor,
    polygonOffsetUnits: m.polygonOffsetUnits,
    onBeforeCompile: m.onBeforeCompile,
    customProgramCacheKey: m.customProgramCacheKey,
    onBeforeRender: m.onBeforeRender,
  };
}
type State = ReturnType<typeof stateOf>;

/**
 * What three applies on every bind, whatever the version says. Written out: a loop
 * over field names costs ten times as much.
 */
function holdsLive(m: Standard, s: State): boolean {
  return (
    m.envMap === s.envMap &&
    (m.envMap === null ||
      (m.envMapRotation.x === s.envX &&
        m.envMapRotation.y === s.envY &&
        m.envMapRotation.z === s.envZ &&
        m.envMapRotation.order === s.envOrder)) &&
    m.side === s.side &&
    m.forceSinglePass === s.forceSinglePass &&
    m.depthTest === s.depthTest &&
    m.depthWrite === s.depthWrite &&
    m.depthFunc === s.depthFunc &&
    m.colorWrite === s.colorWrite &&
    m.stencilWrite === s.stencilWrite &&
    m.blending === s.blending &&
    m.alphaToCoverage === s.alphaToCoverage &&
    m.polygonOffset === s.polygonOffset &&
    m.polygonOffsetFactor === s.polygonOffsetFactor &&
    m.polygonOffsetUnits === s.polygonOffsetUnits &&
    m.wireframe === s.wireframe &&
    m.toneMapped === s.toneMapped &&
    m.alphaTest === s.alphaTest &&
    m.onBeforeRender === s.onBeforeRender &&
    m.map === s.map &&
    m.lightMap === s.lightMap &&
    m.lightMapIntensity === s.lightMapIntensity &&
    m.aoMap === s.aoMap &&
    m.emissiveMap === s.emissiveMap &&
    m.bumpMap === s.bumpMap &&
    m.normalMap === s.normalMap &&
    m.roughnessMap === s.roughnessMap &&
    m.metalnessMap === s.metalnessMap &&
    m.alphaMap === s.alphaMap
  );
}

/**
 * What three reads only when it picks a program: for a new version, for other lights,
 * and for reasons of its own that are not followed here (another fog of the same kind,
 * a material that a mesh and a set share). So any difference is left to three.
 */
function holdsUnread(m: Standard, s: State): boolean {
  return (
    m.displacementMap === s.displacementMap &&
    m.normalMapType === s.normalMapType &&
    m.precision === s.precision &&
    m.transparent === s.transparent &&
    m.flatShading === s.flatShading &&
    m.vertexColors === s.vertexColors &&
    m.fog === s.fog &&
    m.dithering === s.dithering &&
    m.alphaHash === s.alphaHash &&
    m.premultipliedAlpha === s.premultipliedAlpha &&
    m.clippingPlanes === s.clippingPlanes &&
    m.onBeforeCompile === s.onBeforeCompile &&
    m.customProgramCacheKey === s.customProgramCacheKey
  );
}

/**
 * Whether the program picked for that state would be picked again. Three applies a
 * side, a map or a blend at once, yet compiles for them only when it next picks. What it
 * drew twice it has left with the program for one side.
 */
function keepsProgram(m: Standard, s: State): boolean {
  if (
    !holdsUnread(m, s) ||
    m.side !== s.side ||
    (isTwice(s) && !isTwice(m)) ||
    m.blending !== s.blending ||
    m.alphaToCoverage !== s.alphaToCoverage
  )
    return false;
  for (const name of MAPS) if (!m[name] !== !s[name]) return false;
  return true;
}

interface Slot {
  material: Standard;
  /** Which program draws it, as a number; 0 once the material is refused. */
  key: number;
  /** Whether others that three gives a program of their own may share that one. */
  folded: boolean;
  /** What stands for its hooks in the key of that program. */
  hooks: string;
  /** The map channel that program reads as the first, or 0. */
  channel: number;
  /** What `programOf` rested on besides the material. */
  setting: number;
  /** And of all it shows: what `dress` sets is alike for equal ones. */
  look: number;
  version: number;
  state: State;
  /** The light era it was last read in. */
  era: number;
  /** Changed where three has not looked: its program is one its fields no longer tell. */
  stale: boolean;
  uniforms: ReturnType<typeof surfaceOf>;
  /** `millSurfaceRows` of those uniforms, refreshed on every read. */
  surface: { readonly value: Float32Array } | null;
  /**
   * The uniforms three last compiled it with, if a hook not known here has a part in
   * them: undefined until there are any, null for all other materials.
   */
  given: Record<string, THREE.IUniform> | null | undefined;
  gifts: readonly Gift[];
  row: number;
  users: number;
  frame: number;
  /** Spreads the whole comparisons over the frames. */
  turn: number;
  /** Until then it is compared whole on every frame. */
  restless: number;
}

/** An attribute that can be copied. */
interface Lane {
  name: string;
  attribute: Attribute;
  version: number;
}

interface Shape {
  geometry: THREE.BufferGeometry;
  index: THREE.BufferAttribute | null;
  indexVersion: number;
  lanes: Lane[];
  /** How many attributes it had: one more, and a program may read what was not copied. */
  names: number;
  vertices: number;
  rangeStart: number;
  rangeCount: number;
  /** Elements three would draw. */
  start: number;
  count: number;
  /** Too large to copy: drawn from its own buffers, in a chunk of its own. */
  large: boolean;
  frame: number;
  ok: boolean;
}

/** A shape as one chunk holds it. */
interface Span {
  shape: Shape;
  /** With its own colours, or white. */
  coloured: boolean;
  /** The map channel put where the class has the first. */
  channel: number;
  /** Its first vertex and first index there. */
  base: number;
  start: number;
}

interface Class {
  key: string;
  /** Blended: among the transparent draws, which go back to front. */
  clear: boolean;
  /** That, or paint: writes no depth, so what it shows depends on when it is drawn. */
  ordered: boolean;
  /** The `key` of its members' slots. */
  material: number;
  /** Classes with the same one share a program. */
  program: string;
  folded: boolean;
  kind: PackKind;
  /** Its surroundings may differ from one member to the next. */
  open: boolean;
  /** Its program draws sets, and a single object as a set of one. */
  instanced: boolean;
  tinted: boolean;
  /** Made by a hook not known here. */
  hooked: boolean;
  /** The attributes its program reads, and their sizes. */
  lanes: { name: string; size: number }[];
  /** The maps its members may differ in. */
  maps: LookMap[];
  order: number;
  waiting: Entry[];
  touched: number;
  chunks: Chunk[];
  proxy: Standard | null;
  /** What is compiling now, and every signature that has linked: three keeps them all. */
  asked: { signature: number; program: Program | null } | null;
  ready: Map<number, Variant>;
  failure: string | null;
}

interface Variant {
  program: Program;
  location: WebGLUniformLocation | null;
}

/** What `dress` uses of three's uniforms of a program (`WebGLUniforms`). */
interface Live {
  /** By name, those the program reads. For a sampler, `cache[0]` is the unit it was given. */
  map: Record<string, { cache: number[] } | undefined>;
  setValue(gl: WebGLRenderingContext, name: string, value: unknown): void;
}

interface Entry {
  object: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Its material's record, kept when it leaves its class. */
  slot: Slot | null;
  shape: Shape | null;
  /** Whether its copy has the colours of its shape, and which map channel as the first. */
  coloured: boolean;
  channel: number;
  /** `MIRRORED`, or 0: three then flips what is a front for the whole draw. */
  mirrored: number;
  /** If it is paint, the last frame in which its chunk could have drawn it. */
  ready: number;
  class: Class | null;
  chunk: Chunk | null;
  /** Byte offset and length in the chunk's index buffer: of all of it, and of what is shown. */
  offset: number;
  count: number;
  from: number;
  shown: number;
  /** First texel of the instance rows, and how many instances they hold. */
  base: number;
  capacity: number;
  /** Null for a single object. */
  matrices: THREE.InstancedBufferAttribute | null;
  matrixVersion: number;
  colours: THREE.InstancedBufferAttribute | null;
  colourVersion: number;
  seen: number;
  /** The first frame it may be considered again. */
  retry: number;
  /** Why it is not packed. */
  why: string;
  strikes: number;
  struck: number;
  /** The light era and edition it was last drawn in, once it leaves nothing. */
  drawnEra: number;
  drawnEdition: number;
  extent: Extent | null;
  /** The depth three sorts it by, on a frame that draws it from its chunk. */
  z: number;
  /** What three would have listed it as, for the frames in which the pack takes it first. */
  item: RenderItem | null;
  /** How to give it back its own view test. */
  unguard: (() => void) | null;
}

/** The box an object's vertices lie in, in its own space, and what that was read from. */
interface Extent {
  position: unknown;
  version: number;
  rows: THREE.InstancedBufferAttribute | null;
  rowsVersion: number;
  count: number;
  /** Null until all of that has held still from one frame to the next. */
  box: THREE.Box3 | null;
  frame: number;
  /** Whether its shader leaves vertices there, and the light era and version that was read in. */
  rigid: boolean;
  era: number;
  edition: number;
}

interface Chunk {
  class: Class;
  geometry: THREE.BufferGeometry;
  /** Attributes of that which are the member's own, and not to be freed with it. */
  lent: string[];
  /** Its one member is too large to copy. */
  large: boolean;
  /** GL's name for what its indices are, and how many bytes each takes. */
  type: number;
  bytes: number;
  entries: Entry[];
  /** Members when it was merged: half of them gone, it is merged afresh. */
  size: number;
  vertices: number;
  rows: Block | null;
  /** The material ids of the draws it must not cross, or infinite, when last divided. */
  low: number;
  high: number;
  /** The lowest among its members' on either side of those, or null when not known. */
  first: [number, number] | null;
  /** Where in the list being joined its latest group starts, or -1. */
  open: number;
  /** This frame's members, if the depth test alone orders them. */
  items: Entry[];
  /** Of those, the ones before the fence and the ones after it. For others a pool, `used` taken. */
  parts: Part[];
  used: number;
}

/** One submission of a chunk: some members, and what the multi-draw calls read. */
interface Part {
  chunk: Chunk;
  mesh: THREE.Mesh & { boundingSphere?: THREE.Sphere | null };
  items: Entry[];
  /** Runs of draws of one look and facing: a material of each, that, and where it ends. */
  looks: Slot[];
  faces: Uint8Array;
  ends: Int32Array;
  /** Its records in the frame table: the first, and how many. */
  first: number;
  draws: number;
  triangles: number;
  offsets: Int32Array;
  counts: Int32Array;
  instances: Int32Array;
}

/** Its attributes that can be copied for this many vertices, from a buffer of their own or a shared one. */
function lanesOf(attributes: THREE.NormalBufferAttributes, vertices: number): Lane[] {
  const lanes: Lane[] = [];
  for (const name in attributes) {
    const a = attributes[name] as Attribute;
    const [stride, first] = 'data' in a ? [a.data.stride, a.offset] : [a.itemSize, 0];
    if (
      (a.array instanceof Float32Array ? !a.normalized : a.normalized) &&
      // Neither one of a set's, nor one that let go of its numbers once the GPU had them.
      !('isInstancedBufferAttribute' in a) &&
      !('data' in a && 'isInstancedInterleavedBuffer' in a.data) &&
      a.array?.length >= (vertices - 1) * stride + first + a.itemSize
    )
      lanes.push({ name, attribute: a, version: versionOf(a) });
  }
  return lanes;
}

const findLane = (lanes: Lane[], name: string) => lanes.find((lane) => lane.name === name);
/** Whether its array is what a lane of that size would hold, number for number. */
const isWhole = (a: Attribute, size: number) =>
  a.itemSize === size && !a.normalized && !('data' in a);

/**
 * Put a shape's vertices into a lane of its class, as three's shader would have read them.
 * What a geometry does not have reads as zeros there, and an alpha it does not have as one.
 */
function pour(into: Float32Array, at: number, name: string, size: number, span: Span): void {
  const { shape, coloured, channel } = span;
  const end = at + shape.vertices * size;
  const attribute = findLane(shape.lanes, sourceOf(name, channel))?.attribute;
  if (name === 'color' && !coloured) into.fill(1, at, end);
  else if (attribute && isWhole(attribute, size))
    into.set((attribute.array as Float32Array).subarray(0, end - at), at);
  else
    for (let v = 0; at < end; v++)
      for (let k = 0; k < size; k++, at++)
        if (attribute && k < attribute.itemSize) into[at] = attribute.getComponent(v, k);
        else into[at] = k === 3 ? 1 : 0;
}

function countNames(attributes: THREE.NormalBufferAttributes): number {
  let n = 0;
  for (const name in attributes) if (attributes[name]) n++;
  return n;
}

export function readShape(geometry: THREE.BufferGeometry): Shape | string {
  if ('isInstancedBufferGeometry' in geometry) return 'instanced geometry';
  const { index, attributes } = geometry;
  const vertices = attributes.position?.count ?? 0;
  const lanes = lanesOf(attributes, vertices);
  if (
    findLane(lanes, 'position')?.attribute.itemSize !== 3 ||
    (index && index.array.length < index.count)
  )
    return 'layout';
  const total = index ? index.count : vertices;
  const start = Math.max(geometry.drawRange.start, 0);
  const count = Math.min(geometry.drawRange.start + geometry.drawRange.count, total) - start;
  if (!(count > 0)) return 'empty';
  const large = count > MAX_INDICES || vertices > MAX_VERTICES >> 1;
  if (large && index && !/^Uint(?:16|32)Array$/.test(index.array.constructor.name)) return 'layout';
  return {
    geometry,
    index,
    indexVersion: index?.version ?? 0,
    lanes,
    names: countNames(attributes),
    vertices,
    rangeStart: geometry.drawRange.start,
    rangeCount: geometry.drawRange.count,
    start,
    count,
    large,
    frame: -1,
    ok: true,
  };
}

function holdsShape(s: Shape): boolean {
  const { geometry, index, lanes } = s;
  const { attributes, drawRange } = geometry;
  if (
    geometry.index !== index ||
    (index !== null && index.version !== s.indexVersion) ||
    drawRange.start !== s.rangeStart ||
    drawRange.count !== s.rangeCount ||
    countNames(attributes) !== s.names
  )
    return false;
  for (let i = 0; i < lanes.length; i++) {
    const { name, attribute, version } = lanes[i];
    if (attributes[name] !== attribute || versionOf(attribute) !== version) return false;
    // Let go once the GPU had them: it could not be merged a second time.
    if (!attribute.array) return false;
  }
  return true;
}

/** Three's opaque order inside one render order (`painterSortStable`). */
function byNumber(a: RenderItem, b: RenderItem): number {
  return (
    (a.material as Numbered).id - (b.material as Numbered).id ||
    a.materialVariant - b.materialVariant ||
    a.z - b.z ||
    a.id - b.id
  );
}

/** The same for members of one chunk, look by look. */
function byMaterial(a: Entry, b: Entry): number {
  return (
    (a.slot as Slot).look - (b.slot as Slot).look ||
    a.mirrored - b.mirrored ||
    (a.material as Numbered).id - (b.material as Numbered).id ||
    a.z - b.z ||
    a.object.id - b.object.id
  );
}

/** Three's transparent order (`reversePainterSortStable`). */
function byDistance(a: RenderItem, b: RenderItem): number {
  if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;
  if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder;
  return a.z !== b.z ? b.z - a.z : a.id - b.id;
}

/** Whether an object has nothing to do before or after its draw but leave out what is not in view. */
function isBare(object: THREE.Object3D): boolean {
  return (
    (object.onBeforeRender === THREE.Object3D.prototype.onBeforeRender &&
      object.onAfterRender === THREE.Object3D.prototype.onAfterRender) ||
    isPaged(object)
  );
}

/** Whether nothing else that three has can run before or after this one draw. */
function unhooked({ object, material }: RenderItem): boolean {
  return material.onBeforeRender === THREE.Material.prototype.onBeforeRender && isBare(object);
}

/**
 * Whether the ambient-occlusion masks (`transparencyTransforms.ts`) read more of a draw
 * than its material: marks on the object, or what stands above it. A proxy has neither.
 */
function maskedApart(object: THREE.Object3D, clear: boolean): boolean {
  if (object.userData.cannotReceiveAO) return true;
  if (!clear) return false;
  if (object.userData.treatAsOpaque) return true;
  for (let above = object.parent; above; above = above.parent)
    if ('material' in above && above.material) return true;
  return false;
}

const _one = new THREE.Box3();
const _row = new THREE.Matrix4();
/** Read from the numbers themselves: bounds that someone set need not hold them. */
function measure(
  position: Attribute,
  rows: THREE.InstancedBufferAttribute | null,
  count: number
): THREE.Box3 {
  const box = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute);
  if (!rows) return box;
  const all = new THREE.Box3();
  for (let i = 0; i < count; i++)
    all.union(_one.copy(box).applyMatrix4(_row.fromArray(rows.array, i * 16)));
  return all;
}

/** Where `sameLight` leaves the shadow map's state; what comes before it makes an era. */
const SHADOWS = 22;

/** What three keys a light on: its kind, and whether it casts. (Ambient light is only added up.) */
function lightKind(light: THREE.Light): number {
  const kind =
    'isDirectionalLight' in light
      ? 0
      : 'isPointLight' in light
        ? 1
        : 'isSpotLight' in light
          ? 2
          : 'isRectAreaLight' in light
            ? 3
            : 'isHemisphereLight' in light
              ? 4
              : 'isLightProbe' in light
                ? 5
                : 6;
  return light.castShadow ? kind + 8 : kind;
}

export interface DrawPackStatus {
  installed: boolean;
  classes: number;
  chunks: number;
  packed: number;
  /** Members three never listed this frame. */
  taken: number;
  proxies: number;
  /** And the programs those take. */
  shaders: number;
  /** Runs of members that bind the same maps: one GL call each. */
  looks: number;
  /** Members drawn on their own this frame: alone in view, or among draws that depend on order. */
  aside: number;
  /** Draws dropped this frame because they leave nothing. */
  idle: number;
  waiting: number;
  materials: number;
  vertices: number;
  programs: { ready: number; pending: number; failed: string[] };
  signature: string;
  /** Programs under hooks not known here: how many fold, and the first thing against the rest. */
  hooks: Record<string, number>;
  /** Objects it leaves alone now, by reason. */
  refused: Record<string, number>;
  /** Every time one was let go, by reason. */
  evicted: Record<string, number>;
  front: SceneFrontStatus;
  casters: CasterPackStatus;
}

/**
 * `start` answers whether build work may begin, and is asked once a frame until it does:
 * while the loading cover is up its own work has the main thread, and new programs and
 * textures hold off the certificate that startup is over.
 */
export function createDrawPack(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  start: () => boolean
) {
  const findMultiDraw = () =>
    renderer.extensions.has('WEBGL_multi_draw')
      ? renderer.getContext().getExtension('WEBGL_multi_draw')
      : null;
  let multi = findMultiDraw();
  let inner: typeof renderer.render | null = null;
  const front = createSceneFront(scene);
  const casters = createCasterPack(renderer, scene, front);

  /** Indexed by `object.id`. */
  let entries: (Entry | undefined)[] = [];
  const known: Entry[] = [];
  let slots = new WeakMap<THREE.Material, Slot>();
  let shapes = new WeakMap<THREE.BufferGeometry, Shape>();
  const classes = new Map<string, Class>();
  const live: Class[] = [];
  const chunks: Chunk[] = [];
  const interned = new Map<string, number>();
  const signatures = new Map<string, number>();
  /** By program: what hooks make of three's shader, in short, or null and why it cannot fold. */
  const made = new Map<number, { text: string | null; against: string }>();
  /** Folded programs that came to nothing. */
  const broken = new Set<number>();
  const evicted: Record<string, number> = {};

  let table: ReturnType<typeof floatTable> | null = null;
  let ring: ReturnType<typeof floatTable>[] = [];
  const tableUniform: { value: THREE.Texture | null } = { value: null };
  const frameUniform: { value: THREE.Texture | null } = { value: null };
  const dirtyFrom = new Float64Array(TABLE_ROWS).fill(Infinity);
  const dirtyTo = new Float64Array(TABLE_ROWS).fill(-1);
  let freeSlots: number[] = [];
  let nextSlot = 0;
  let blocks = blockAllocator(0, 0);
  let blank: THREE.WebGLRenderTarget | null = null;
  /** The table's row for a set of one: where its object is, and white. */
  let alone = 0;

  const lights: THREE.Light[] = [];
  const tally = new Int32Array(24);
  const lastTally = new Int32Array(24).fill(-1);
  let signature = 0;
  let signatureText = '';
  /** Counts changes of signature, as three's light version does: never back to an old one. */
  let era = 0;
  /** Both for surfaces that no light falls on. Three gives those no other program for it. */
  let unlit = 0;
  let unlitEra = 0;
  const signatureFor = ({ kind }: Class) => (kind === 'basic' ? unlit : signature);
  let lightsVersion: unknown;
  /** What folding rests on besides the materials: moves with the light. */
  let setting = 0;

  let installed = false;
  let eye: THREE.Camera | null = null;
  let offscreen = false;
  /** Set by `update`: only the first render after it is a frame to pack. */
  let armed = false;
  let busy = false;
  /** Renders that have thrown: for each, three keeps its lists a level further down for good. */
  let thrown = 0;
  let started = false;
  let frame = 0;
  let nextBuild = 0;
  let turn = 0;
  let cursor = 0;
  let notes = 0;
  let vertices = 0;
  let packed = 0;
  let aside = 0;
  let dropped = 0;

  const properties = (material: THREE.Material) =>
    renderer.properties.get(material) as {
      currentProgram?: Program & { isReady?: () => boolean };
      uniforms?: Record<string, THREE.IUniform>;
      lightsStateVersion?: unknown;
      /** The version of the material it last read. */
      __version?: number;
    };

  // --- Materials -----------------------------------------------------------

  let changed = false;
  function put(rows: Float32Array, at: number, value: number): void {
    const v = Math.fround(value);
    if (rows[at] === v) return;
    rows[at] = v;
    changed = true;
  }

  /**
   * The values `refreshMaterialUniforms` would upload, for this frame: colour, opacity,
   * glow and surroundings, and if `all` the rest too. True when any of the rest changed.
   */
  function writeSlot(slot: Slot, all: boolean): boolean {
    if (!table || slot.row < 0) return false;
    const m = slot.material;
    const lit = isLit(m);
    const rows = table.image.data;
    const at = slot.row * SLOT_TEXELS * 4;
    const facing = m.side === THREE.BackSide ? -1 : 1;
    changed = false;
    put(rows, at, m.color.r);
    put(rows, at + 1, m.color.g);
    put(rows, at + 2, m.color.b);
    put(rows, at + 3, m.opacity);
    if (lit) {
      put(rows, at + 4, m.emissive.r * m.emissiveIntensity);
      put(rows, at + 5, m.emissive.g * m.emissiveIntensity);
      put(rows, at + 6, m.emissive.b * m.emissiveIntensity);
      put(
        rows,
        at + 7,
        !m.envMap && scene.environment ? scene.environmentIntensity : m.envMapIntensity
      );
    }
    if (changed) touch(slot.row * SLOT_TEXELS, 2);
    if (!all) return false;
    changed = false;
    put(rows, at + 10, m.aoMapIntensity);
    if (lit) {
      put(rows, at + 8, m.roughness);
      put(rows, at + 9, m.metalness);
      put(rows, at + 12, m.normalScale.x * facing);
      put(rows, at + 13, m.normalScale.y * facing);
      put(rows, at + 14, m.bumpScale * facing);
    }
    let texels = SURFACE_FIRST;
    const u = slot.uniforms;
    if (u && slot.surface) {
      put(rows, at + 11, u.uSurfWeatherWetness.value);
      const values = slot.surface.value;
      const first = at + SURFACE_FIRST * 4;
      for (let i = 0; i < SURFACE_ROWS * 4; i++) put(rows, first + i, values[i]);
      let k = first + SURFACE_ROWS * 4;
      for (let i = 0; i < 3; i++, k += 4) {
        const v = (i === 0 ? u.uSurfRib : i === 1 ? u.uSurfAge : u.uSurfAgeSpan).value;
        put(rows, k, v.x);
        put(rows, k + 1, v.y);
        put(rows, k + 2, v.z);
        put(rows, k + 3, v.w);
      }
      texels = SURFACE_FIRST + SURFACE_ROWS + 3;
    }
    if (changed) touch(slot.row * SLOT_TEXELS, texels);
    return changed;
  }

  /** Mark texels as written: one span per table row, however often it changes. */
  function touch(first: number, count: number): void {
    for (let at = first; at < first + count; ) {
      const row = Math.floor(at / PACK_WIDTH);
      const end = Math.min(first + count, (row + 1) * PACK_WIDTH);
      if (at < dirtyFrom[row]) dirtyFrom[row] = at;
      if (end > dirtyTo[row]) dirtyTo[row] = end;
      at = end;
    }
  }

  /** Hand the written spans to three, on a frame that will draw from the table. */
  function sendTable(): void {
    if (!table) return;
    for (let row = 0; row < TABLE_ROWS; row++) {
      if (dirtyTo[row] < 0) continue;
      table.addUpdateRange(dirtyFrom[row] * 4, (dirtyTo[row] - dirtyFrom[row]) * 4);
      dirtyFrom[row] = Infinity;
      dirtyTo[row] = -1;
      table.needsUpdate = true;
    }
  }

  function intern(text: string): number {
    let id = interned.get(text);
    if (!id) interned.set(text, (id = interned.size + 1));
    return id;
  }

  /** The uniforms three has for a material, once a program of its own can be asked about. */
  function givenTo(m: Standard): Slot['given'] {
    if (knowsHooks(m)) return null;
    const { currentProgram, uniforms } = properties(m);
    return currentProgram?.isReady?.() === false ? undefined : uniforms;
  }

  /** Whether what hooks gave a material is still what was read. */
  function holdsGifts({ material, given, gifts }: Slot): boolean {
    if (given === null) return true;
    if (properties(material).uniforms !== given) return false;
    for (let i = 0; i < gifts.length; i++) {
      const { uniform, held } = gifts[i];
      if (held !== undefined && uniform.value !== held) return false;
    }
    return true;
  }

  /** What a lit material reflects, if its program knows only the kind and the size of that. */
  function around({ envMap }: Standard): THREE.Texture | null {
    const map = envMap ?? scene.environment;
    return map?.mapping === THREE.CubeUVReflectionMapping ? map : null;
  }

  /**
   * What hooks not known here make of three's shader for a material: read off, not
   * compiled, and the same for any two that make the same, whatever they call it.
   */
  function madeOf(m: Standard, own: number): string | null {
    const known = made.get(own);
    if (known) return known.text;
    notes -= MADE_NOTES;
    let text: string | null = null;
    let against = '';
    const { vertexShader, fragmentShader } = THREE.ShaderLib[isLit(m) ? 'physical' : 'basic'];
    const uniforms = { ...properties(m).uniforms };
    const shader = { vertexShader, fragmentShader, uniforms, defines: { ...m.defines } };
    try {
      m.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, renderer);
      const source = shader.vertexShader + shader.fragmentShader;
      // Its normal matrix has the back's turned over: right for three's own use of it only.
      const behind = m.side === THREE.BackSide || (m.transparent && m.side === THREE.DoubleSide);
      const turned = behind && /\bnormalMatrix\b/.test(source);
      against = tellsFolds(source) ?? (turned ? 'normalMatrix from behind' : '');
      if (!against) text = `made ${digest(JSON.stringify({ ...shader, uniforms: null }))}`;
    } catch {
      against = 'asks for more than is given it here';
    }
    made.set(own, { text, against });
    return text;
  }

  /** Which program is to draw a material: one it can share where nothing would show it. */
  function programOf(slot: Slot): number {
    const { material: m, gifts, given } = slot;
    slot.hooks = m.customProgramCacheKey();
    slot.folded = false;
    slot.channel = 0;
    const own = intern(materialKey(m, gifts, PROGRAM));
    const hooks = given === null ? slot.hooks : madeOf(m, own);
    if (hooks === null) return own;
    let light = '';
    if (isLit(m)) {
      const map = around(m);
      if (map) light = `of ${(map.image as { height?: number } | undefined)?.height}`;
      else if (m.envMap) light = `${token(m.envMap)},${token(m.envMapRotation)}`;
    }
    // Off screen three maps no tones, whatever a material says.
    const mapped = offscreen || m.toneMapped;
    // A hook may name a layout of its own.
    const channel = given === null ? channelOf(m) : 0;
    const folded = intern([materialKey(m, gifts, FOLDED, hooks, channel), light, mapped].join('|'));
    if (broken.has(folded)) return own;
    slot.hooks = hooks;
    slot.folded = true;
    slot.channel = channel;
    return folded;
  }

  /** Read a material afresh. `whole`: three does too, and picks a program by what it finds. */
  function learn(slot: Slot, whole: boolean): void {
    const m = slot.material;
    // Read whole while the shadow map is not what the era began with, it is given another
    // program than the rest of its class, which three has not looked at again.
    slot.stale = whole
      ? shadowState() !== lastTally[SHADOWS]
      : slot.stale || !keepsProgram(m, slot.state);
    slot.key = slot.look = 0;
    slot.given = givenTo(m);
    slot.gifts = slot.given ? readGifts(m, slot.given) : [];
    slot.setting = setting;
    if (!slot.stale && slot.given !== undefined && !refuseMaterial(m)) {
      slot.look = intern(materialKey(m, slot.gifts));
      slot.key = programOf(slot);
    }
    slot.version = m.version;
    slot.state = stateOf(m);
    slot.uniforms = surfaceOf(m);
    slot.surface = slot.uniforms ? surfaceRows(slot.uniforms) : null;
  }

  /**
   * Bring a slot up to date with its material, once per frame and on every frame that
   * lists it, packed or not: when three last read it whole is part of what is known. A
   * packed material three does not read. So a field it needs `needsUpdate` for, changed
   * without, may show at once here where three would have shown it at the next light.
   *
   * Its colour, opacity and glow are read on every frame, and so is all of it when three
   * would pick a program. The rest of it is compared in turn: a finish or a side that
   * changes without a version shows up to `TURNS` - 1 frames late the first time, and
   * from then on, while it keeps changing, at once. `now`: whether or not it is its turn.
   */
  function follow(slot: Slot, now = false): void {
    if (slot.frame === frame && !now) return;
    slot.frame = frame;
    const { material: m, state } = slot;
    const current = isLit(m) ? era : unlitEra;
    // One it draws twice three reads afresh each time, and moves its version on for that.
    if (isTwice(state) && properties(m).__version === m.version) slot.version = m.version;
    const whole = m.version !== slot.version || slot.era !== current || isTwice(m);
    const all =
      now ||
      whole ||
      // The old one may be freed with the change: to send that again would cost a frame.
      m.map !== state.map ||
      frame < slot.restless ||
      ((frame + slot.turn) & (TURNS - 1)) === 0 ||
      turning.value <= 0;
    let moved = false;
    if (
      !holdsGifts(slot) ||
      (all &&
        (m.version !== slot.version ||
          !holdsLive(m, state) ||
          !holdsUnread(m, state) ||
          (whole &&
            (slot.stale ||
              slot.setting !== setting ||
              definesOf(m) !== state.defines ||
              shadowState() !== lastTally[SHADOWS]))))
    ) {
      learn(slot, whole);
      moved = true;
    }
    slot.era = current;
    if (slot.key && writeSlot(slot, all)) moved = true;
    if (moved && !whole) slot.restless = frame + RESTLESS_FRAMES;
  }

  let nextTurn = 0;
  function slotFor(m: Standard): Slot {
    let slot = slots.get(m);
    if (!slot) {
      notes -= READ_NOTES;
      slot = {
        material: m,
        key: 0,
        folded: false,
        hooks: '',
        channel: 0,
        setting: 0,
        look: 0,
        version: m.version,
        state: stateOf(m),
        era: 0,
        stale: false,
        uniforms: undefined,
        surface: null,
        given: null,
        gifts: [],
        row: -1,
        users: 0,
        frame: -1,
        turn: nextTurn++,
        restless: 0,
      };
      learn(slot, true);
      slots.set(m, slot);
    }
    return slot;
  }

  // --- Objects -------------------------------------------------------------

  function count(record: Record<string, number>, reason: string): void {
    record[reason] = (record[reason] ?? 0) + 1;
  }

  /** Forget where an entry was packed. The object goes back to its own draw. */
  function detach(entry: Entry): void {
    const { class: owner, chunk, slot } = entry;
    entry.unguard?.();
    if (chunk) {
      chunk.entries.splice(chunk.entries.indexOf(entry), 1);
      chunk.first = null;
      if (!chunk.entries.length) dropChunk(chunk);
    } else if (owner) {
      const i = owner.waiting.indexOf(entry);
      if (i >= 0) owner.waiting.splice(i, 1);
    }
    if (owner && slot && --slot.users === 0) {
      freeSlots.push(slot.row);
      slot.row = -1;
    }
    entry.class = entry.chunk = entry.shape = null;
    if (owner && !owner.waiting.length && !owner.chunks.length) owner.touched = frame;
  }

  /** Whether a copy of its instances on every frame that it moves costs less than its own draw. */
  const isSmall = ({ matrices }: Entry) => (matrices?.count ?? 0) <= SMALL_SET;

  /** Count a change. True once they come too often for packing to pay. */
  function strike(entry: Entry, within: number): boolean {
    entry.strikes = frame - entry.struck < within ? entry.strikes + 1 : 1;
    entry.struck = frame;
    return entry.strikes > STRIKES;
  }

  /** Back to its own draw, for a while or for longer. */
  function evict(entry: Entry, reason: string): null {
    count(evicted, reason);
    entry.why = reason;
    detach(entry);
    entry.retry = frame + (strike(entry, STALE_FRAMES) ? RETRY_FRAMES : SETTLE_FRAMES);
    return null;
  }

  function refuse(entry: Entry, reason: string, frames = RETRY_FRAMES): void {
    entry.why = reason;
    entry.retry = frame + frames;
  }

  /**
   * The attributes a material's program reads, and their sizes, if they are to be copied.
   * A folded one reads the same four whatever its members have: so do all folded programs,
   * and none of them needs a second state of the pipeline for a second layout.
   */
  function readBy(slot: Slot, has: THREE.NormalBufferAttributes): Class['lanes'] {
    const { material: m, given, folded, channel } = slot;
    const sizes = new Map([['position', 3]]);
    if (isLit(m)) sizes.set('normal', 3);
    if (folded) sizes.set('uv', 2).set('color', 4);
    else if (m.vertexColors) sizes.set('color', has.color?.itemSize ?? 3);
    for (const name of MAPS) {
      const map = m[name];
      if (map) sizes.set(map.channel === channel ? 'uv' : layoutOf(map), 2);
    }
    if (hooksOf(m).streamed) sizes.set('millFinish', 2);
    // Others a hook reads, in the program three has for one of its kinds of object.
    const { currentProgram } = properties(m);
    for (const name of given && currentProgram ? attributesOf(currentProgram) : [])
      if (!sizes.has(name)) sizes.set(name, has[name]?.itemSize ?? 0);
    return Array.from(sizes, ([name, size]) => ({ name, size }));
  }

  /** Whether a lane can be filled for a shape: from an attribute that can be copied, or from none. */
  function fits(shape: Shape, { name, size }: Class['lanes'][number], slot: Slot): boolean {
    const from = sourceOf(name, slot.channel);
    // Without normals three gives a lit surface flat ones: another program.
    if (!(from in shape.geometry.attributes)) return size > 0 && name !== 'normal';
    if (name === 'color' && !slot.material.vertexColors) return true;
    const has = findLane(shape.lanes, from)?.attribute.itemSize;
    return has === size || (name === 'color' && has === 3);
  }

  /** Meet an object, or meet it again after it changed. `clear`: in the transparent list. */
  function note(item: RenderItem, clear: boolean): void {
    if (notes <= 0) return;
    notes--;
    const object = item.object as THREE.Mesh;
    const geometry = item.geometry;
    let entry = entries[object.id];
    if (entry?.object === object) {
      if (entry.material !== item.material || entry.geometry !== geometry) {
        evict(entry, 'swapped');
        entry.material = item.material;
        entry.geometry = geometry as THREE.BufferGeometry;
        entry.extent = null;
        entry.drawnEra = -1;
        return;
      }
    } else {
      if (entry) forget(entry);
      entry = {
        object,
        geometry: geometry as THREE.BufferGeometry,
        material: item.material,
        slot: null,
        shape: null,
        coloured: false,
        channel: 0,
        mirrored: 0,
        ready: -1,
        class: null,
        chunk: null,
        offset: 0,
        count: 0,
        from: 0,
        shown: 0,
        base: 0,
        capacity: 0,
        matrices: null,
        matrixVersion: 0,
        colours: null,
        colourVersion: 0,
        seen: frame,
        retry: 0,
        why: '',
        strikes: 0,
        struck: -Infinity,
        drawnEra: -1,
        drawnEdition: -1,
        extent: null,
        z: 0,
        item: null,
        unguard: null,
      };
      if (object.id >= entries.length) {
        // Three never gives a number twice, and one past the end makes a hash of an array.
        const longer = new Array<Entry | undefined>(object.id * 2);
        for (const one of known) longer[one.object.id] = one;
        entries = longer;
      }
      entries[object.id] = entry;
      known.push(entry);
    }
    const kind = Object.getPrototypeOf(object);
    const instanced = kind === THREE.InstancedMesh.prototype;
    if (!geometry || item.groupOrder || (!instanced && kind !== THREE.Mesh.prototype))
      return refuse(entry, 'object');
    if (object.morphTargetInfluences || !isBare(object)) return refuse(entry, 'object');
    if (maskedApart(object, clear)) return refuse(entry, 'masked');
    if (!isLit(item.material) && !('isMeshBasicMaterial' in item.material))
      return refuse(entry, 'type');
    // From its first sight, refused or not: what three compiled it as may date from here.
    const m = item.material as Standard;
    const slot = (entry.slot = slotFor(m));
    follow(slot, true);
    // The one it was to share came to nothing. It may yet do with one more like its own.
    if (broken.has(slot.key)) learn(slot, false);
    if (!slot.key) {
      const against = refuseMaterial(m);
      return against || slot.given !== undefined
        ? refuse(entry, against ?? 'material changes')
        : refuse(entry, 'undrawn', SETTLE_FRAMES);
    }
    // Three draws it by two programs, and only a folded one is both.
    if (!slot.folded && isTwice(m)) return refuse(entry, 'state');
    let shape = shapes.get(geometry);
    if (!shape || !holdsShape(shape)) {
      const read = readShape(geometry);
      if (typeof read === 'string') return refuse(entry, read);
      shapes.set(geometry, (shape = read));
    }
    const lanes = readBy(slot, geometry.attributes);
    if (!lanes.every((lane) => fits(shape, lane, slot))) return refuse(entry, 'layout');
    if (m.normalMap && geometry.attributes.tangent) return refuse(entry, 'layout');
    let tinted = false;
    if (instanced) {
      const mesh = object as THREE.InstancedMesh;
      const { instanceMatrix: rows, instanceColor: tint } = mesh;
      if (
        mesh.morphTexture ||
        !(rows.array instanceof Float32Array) ||
        rows.normalized ||
        rows.meshPerAttribute !== 1 ||
        rows.count > MAX_INSTANCES ||
        (tint &&
          (!(tint.array instanceof Float32Array) ||
            tint.normalized ||
            tint.itemSize !== 3 ||
            tint.meshPerAttribute !== 1 ||
            tint.count < rows.count))
      )
        return refuse(entry, 'instances');
      tinted = tint !== null;
      // Rows that changed since the last look are moving. Look again later.
      const still = entry.matrices === rows && entry.matrixVersion === rows.version;
      const met = entry.matrices !== null;
      entry.matrices = rows;
      entry.matrixVersion = rows.version;
      if (met && !still && !isSmall(entry)) return refuse(entry, 'moving');
    }
    const { folded } = slot;
    // A single object is a set of one, unless a hook might tell them apart.
    const many = instanced || (folded && slot.given === null);
    const inked = folded ? many : tinted;
    const program = [slot.key, many, inked].join('|');
    const layout = lanes.map(({ name, size }) => name + size).join();
    const key = [program, m.depthWrite, item.renderOrder, layout].join('|');
    let owner = classes.get(key);
    if (!owner) {
      owner = {
        key,
        clear,
        ordered: clear || !m.depthWrite,
        material: slot.key,
        program,
        folded,
        kind: slot.surface ? 'surface' : isLit(m) ? 'lit' : 'basic',
        open: folded && isLit(m) && around(m) !== null,
        instanced: many,
        tinted: inked,
        hooked: slot.given !== null,
        lanes,
        maps: LOOK_MAPS.filter(
          (name) => isLook(name, m[name]) || (folded && !m[name] && canBeBlank(m, name))
        ),
        order: item.renderOrder,
        waiting: [],
        touched: frame,
        chunks: [],
        proxy: null,
        asked: null,
        ready: new Map(),
        failure: null,
      };
      // Now, while `m` is known to match the key: before the class is built its
      // material may gain a map, a hook or a side that the others do not share.
      owner.proxy = proxyMaterial(owner, slot);
      classes.set(key, owner);
    }
    if (owner.failure) return refuse(entry, 'program');
    // Changed with no new version: three still draws it with the other kind of program.
    if (owner.clear !== clear) return refuse(entry, 'material changes');
    if (slot.row < 0) {
      const row = freeSlots.pop() ?? (nextSlot < SLOTS ? nextSlot++ : -1);
      if (row < 0) return refuse(entry, 'table full');
      slot.row = row;
      writeSlot(slot, true);
    }
    slot.users++;
    entry.shape = shape;
    entry.coloured = m.vertexColors;
    entry.channel = slot.channel;
    entry.class = owner;
    owner.waiting.push(entry);
    owner.touched = frame;
  }

  function forget(entry: Entry): void {
    detach(entry);
    if (entries[entry.object.id] === entry) entries[entry.object.id] = undefined;
    const i = known.indexOf(entry);
    if (i >= 0) {
      known[i] = known[known.length - 1];
      known.pop();
    }
  }

  /** Copy an object's instances into the table. False if its class cannot draw them. */
  function copyInstances(entry: Entry): boolean {
    const mesh = entry.object as THREE.InstancedMesh;
    const { instanceMatrix, instanceColor } = mesh;
    const tinted = entry.class?.tinted;
    if (!table || (instanceColor && !tinted)) return false;
    const from = instanceMatrix.array as Float32Array;
    const tint = instanceColor?.array;
    const rows = table.image.data;
    let at = entry.base * 4;
    for (let i = 0; i < entry.capacity; i++, at += INSTANCE_TEXELS * 4) {
      const m = i * 16;
      if (from[m + 3] || from[m + 7] || from[m + 11] || from[m + 15] !== 1) return false;
      writeAffine(rows, at, from, m);
      if (!tinted) continue;
      rows[at + 12] = tint ? tint[i * 3] : 1;
      rows[at + 13] = tint ? tint[i * 3 + 1] : 1;
      rows[at + 14] = tint ? tint[i * 3 + 2] : 1;
    }
    entry.matrices = instanceMatrix;
    entry.matrixVersion = instanceMatrix.version;
    entry.colours = instanceColor;
    entry.colourVersion = instanceColor?.version ?? 0;
    touch(entry.base, entry.capacity * INSTANCE_TEXELS);
    return true;
  }

  // --- Chunks --------------------------------------------------------------

  /** Three frees every buffer of a geometry along with it: what is not the chunk's own, not here. */
  function discard({ geometry, lent }: Chunk): void {
    for (const name of lent)
      if (name === 'index') geometry.setIndex(null);
      else geometry.deleteAttribute(name);
    geometry.dispose();
  }

  function dropChunk(chunk: Chunk): void {
    const owner = chunk.class;
    owner.chunks.splice(owner.chunks.indexOf(chunk), 1);
    const i = chunks.indexOf(chunk);
    if (i >= 0) chunks.splice(i, 1);
    vertices -= chunk.vertices;
    if (chunk.rows) blocks.give(chunk.rows);
    discard(chunk);
    chunk.items.length = 0;
    for (const part of chunk.parts) part.items.length = 0;
    chunk.used = 0;
  }

  function proxyMaterial(owner: Class, { material: source, hooks, channel }: Slot): Standard {
    const before = source.onBeforeCompile;
    const key = `${hooks}|draw-pack-v6-${owner.kind}${owner.instanced ? '-i' : ''}${owner.tinted ? '-t' : ''}`;
    const proxy = (
      isLit(source) ? new THREE.MeshStandardMaterial() : new THREE.MeshBasicMaterial()
    ) as Standard;
    // `copy` would send userData, the surface's live uniforms with it, through JSON.
    // Set aside, not read through `Object.create(source)`: V8 gives a prototype a
    // hidden class of its own, and every read three makes of a material then slows.
    const { userData } = source;
    source.userData = {};
    try {
      proxy.copy(source);
    } finally {
      source.userData = userData;
    }
    proxy.name = 'draw-pack';
    // Its members' own, each in its turn: none of them is kept from being freed here.
    proxy.polygonOffset = false;
    for (const name of owner.maps) {
      const own = source[name]?.channel ?? 0;
      proxy[name] = blankFor(name, own === channel ? 0 : own);
    }
    if (owner.folded) {
      proxy.vertexColors = true;
      proxy.normalMapType = THREE.TangentSpaceNormalMap;
      // Culled by `dress`, for those with one side.
      proxy.side = THREE.DoubleSide;
      proxy.forceSinglePass = true;
      // Any but none: `dress` sets each member's own.
      if (canCutNone(source)) proxy.alphaTest = 1;
      if (owner.open) proxy.envMap = around(source);
    }
    const defines = { ...source.defines };
    delete defines.MILL_SEPARATE_SURFACE_FIELDS;
    proxy.defines = defines;
    // Three then requires GL_ANGLE_multi_draw, which declares gl_DrawID.
    (proxy as Standard & { extensions?: Record<string, boolean> }).extensions = {
      multiDraw: true,
    };
    proxy.onBeforeCompile = (shader, gl) => {
      const own = { ...shader.uniforms };
      before.call(source, shader, gl);
      const vertex = packVertexShader(shader.vertexShader, owner.instanced, owner.tinted);
      const fragment = packFragmentShader(shader.fragmentShader, owner.kind, owner.tinted);
      // A uniform of three's that a hook put its own in place of: a gift by another name.
      const taken = Object.keys(own).some((name) => shader.uniforms[name] !== own[name]);
      if (!vertex || !fragment || taken) {
        owner.failure = 'shader anchors';
        return;
      }
      shader.vertexShader = vertex;
      shader.fragmentShader = fragment;
      shader.uniforms.millPackFrame = frameUniform;
      shader.uniforms.millPackTable = tableUniform;
    };
    proxy.customProgramCacheKey = () => key;
    return proxy;
  }

  /** Have three upload a texture it has not seen, or not since it changed. */
  function send(texture: THREE.Texture): void {
    if (texture.version <= 0) return;
    const sent = renderer.properties.get(texture) as { __version?: number };
    if (sent.__version !== texture.version) renderer.initTexture(texture);
  }

  /** All that `dress` will bind for a material, uploaded before any draw. */
  function prepare({ maps, open: surrounded }: Class, { material, state, gifts }: Slot): void {
    for (let i = 0; i < maps.length; i++) {
      const map = state[maps[i]];
      if (map) send(map);
    }
    if (surrounded) send(around(material) as THREE.Texture);
    for (let i = 0; i < gifts.length; i++)
      if (gifts[i].own && gifts[i].held) send(gifts[i].held as THREE.Texture);
  }

  /** Bind a texture in place of the one three gave a program under that name, if it reads any. */
  function rebind(uniforms: Live, name: string, texture: THREE.Texture): void {
    const sampler = uniforms.map[name];
    if (!sampler) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const { __webglTexture: bound } = renderer.properties.get(texture) as {
      __webglTexture: WebGLTexture;
    };
    renderer.state.bindTexture(gl.TEXTURE_2D, bound, gl.TEXTURE0 + sampler.cache[0]);
  }

  const turned = new THREE.Matrix3();
  /**
   * All that three would bind or set for a run and has not for this class: its maps, where
   * they lie, its surroundings, what hooks gave it, its cut-off, which way it faces and its
   * depth offset. Through three's own caches, so what it knows of the context stays true.
   */
  function dress(
    owner: Class,
    program: Program,
    { material, state, gifts }: Slot,
    faces: number
  ): void {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const uniforms = program.getUniforms() as unknown as Live;
    const { maps } = owner;
    for (let i = 0; i < maps.length; i++) {
      const name = maps[i];
      const map = state[name];
      rebind(uniforms, name, map ?? blankFor(name));
      // A blank one is alike all over, and only normals ask which way it lies.
      if (!map && name !== 'normalMap') continue;
      if (map?.matrixAutoUpdate) map.updateMatrix();
      uniforms.setValue(gl, TRANSFORMS[name], map ? map.matrix : NOWHERE);
    }
    if (owner.open) {
      const { envMap } = state;
      rebind(uniforms, 'envMap', around(material) as THREE.Texture);
      toClip.makeRotationFromEuler(envMap ? material.envMapRotation : scene.environmentRotation);
      uniforms.setValue(gl, 'envMapRotation', turned.setFromMatrix4(toClip).transpose());
    }
    for (let i = 0; i < gifts.length; i++) {
      const { name, uniform, own, held } = gifts[i];
      // The same one for every member, three has set. And not every program reads each.
      if (!own || !uniforms.map[name]) continue;
      if (held) rebind(uniforms, name, held as THREE.Texture);
      else uniforms.setValue(gl, name, uniform.value);
    }
    if ((owner.proxy as Standard).alphaTest > 0)
      uniforms.setValue(gl, 'alphaTest', state.alphaTest);
    if (faces & BOTH) renderer.state.disable(gl.CULL_FACE);
    else renderer.state.enable(gl.CULL_FACE);
    renderer.state.setFlipSided(((faces & BACKS) !== 0) !== ((faces & MIRRORED) !== 0));
    renderer.state.setPolygonOffset(
      state.polygonOffset,
      state.polygonOffsetFactor,
      state.polygonOffsetUnits
    );
  }

  /** Submit a part against the exact state three bound for its empty draw. */
  function submit(part: Part): void {
    if (!part.items.length || !multi) return;
    const { class: owner, type } = part.chunk;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const { currentProgram } = properties(owner.proxy as Standard);
    const variant = owner.ready.get(signatureFor(owner)) as Variant;
    if (currentProgram && currentProgram !== variant.program) {
      // Three chose another variant than the one prepared: a stall, not a loss.
      variant.program = currentProgram;
      variant.location = gl.getUniformLocation(
        currentProgram.program as WebGLProgram,
        'millPackFirst'
      );
      count(evicted, 'program drift');
    }
    const { counts, offsets, instances, looks, faces, ends } = part;
    for (let i = 0, from = 0; i < looks.length; from = ends[i++]) {
      const size = ends[i] - from;
      dress(owner, variant.program, looks[i], faces[i]);
      // `gl_DrawID` starts again with every call.
      gl.uniform1i(variant.location, part.first + from);
      if (owner.instanced)
        multi.multiDrawElementsInstancedWEBGL(
          gl.TRIANGLES,
          counts,
          from,
          type,
          offsets,
          from,
          instances,
          from,
          size
        );
      else multi.multiDrawElementsWEBGL(gl.TRIANGLES, counts, from, type, offsets, from, size);
    }
    renderer.info.render.triangles += part.triangles;
  }

  /** The object three meets in the list: bound like any other, then submitted by `submit`. */
  function createPart(chunk: Chunk): Part {
    const { class: owner } = chunk;
    // A clear one may be drawn twice.
    const size = owner.clear ? chunk.size * 2 : chunk.size;
    const mesh: Part['mesh'] = new THREE.Mesh(chunk.geometry, owner.proxy as Standard);
    mesh.name = 'draw-pack';
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.layers.enableAll();
    mesh.raycast = () => {};
    const part: Part = {
      chunk,
      mesh,
      items: [],
      looks: [],
      faces: new Uint8Array(size),
      ends: new Int32Array(size),
      first: 0,
      draws: 0,
      triangles: 0,
      offsets: new Int32Array(size),
      counts: new Int32Array(size),
      instances: new Int32Array(owner.instanced ? size : 0),
    };
    mesh.onAfterRender = () => submit(part);
    return part;
  }

  /**
   * A merged mesh's finish is a `flat` varying. Metal takes a flat value from a
   * triangle's first corner and GL by default from its last, so ANGLE rewrites the
   * indices of every such draw, and of every sub-draw here. The corners are equal
   * (`finishStream.ts`), and nothing else in the app or three is flat.
   */
  function provokeFirst(): void {
    const extension = renderer.getContext().getExtension('WEBGL_provoking_vertex') as {
      readonly FIRST_VERTEX_CONVENTION_WEBGL: number;
      provokingVertexWEBGL(mode: number): void;
    } | null;
    extension?.provokingVertexWEBGL(extension.FIRST_VERTEX_CONVENTION_WEBGL);
  }

  function ensureTables(): void {
    if (table) return;
    table = floatTable(TABLE_ROWS);
    tableUniform.value = table;
    blocks = blockAllocator(SLOT_ROWS * PACK_WIDTH, (TABLE_ROWS - SLOT_ROWS) * PACK_WIDTH);
    alone = (blocks.take(INSTANCE_TEXELS) as Block).start;
    writeAffine(table.image.data, alone * 4, new THREE.Matrix4().elements);
    table.image.data.fill(1, alone * 4 + 12, alone * 4 + 16);
    touch(alone, INSTANCE_TEXELS);
  }

  /** Copies in the lanes of a class, never read again here: a merge starts from the members' own. */
  function copies(lanes: Class['lanes'], spans: Span[], count: number): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    for (const { name, size } of lanes) {
      const into = new Float32Array(count * size);
      for (const span of spans) pour(into, span.base * size, name, size, span);
      geometry.setAttribute(name, sentOnce(new THREE.BufferAttribute(into, size)));
    }
    return geometry;
  }
  function sentOnce(attribute: THREE.BufferAttribute): THREE.BufferAttribute {
    return attribute.onUpload(function (this: { array: unknown }) {
      this.array = null;
    });
  }

  /** The indices of some shapes, one after the other, each where its vertices are. */
  function indicesOf(spans: Span[], into: Uint16Array | Uint32Array): THREE.BufferAttribute {
    for (const { shape, base, start } of spans) {
      const source = shape.index?.array;
      for (let i = 0; i < shape.count; i++)
        into[start + i] = base + (source ? source[shape.start + i] : shape.start + i);
    }
    return sentOnce(new THREE.BufferAttribute(into, 1));
  }

  /** Merge a class's waiting objects, with a chunk of it that has room. A large one goes alone. */
  function build(owner: Class): boolean {
    for (const entry of [...owner.waiting])
      if (!holdsShape(entry.shape as Shape)) evict(entry, 'geometry');
      else if (
        entry.matrices &&
        !isSmall(entry) &&
        (entry.object as THREE.InstancedMesh).instanceMatrix.version !== entry.matrixVersion
      )
        evict(entry, 'moving');
    const large = owner.waiting.find(({ shape }) => shape?.large);
    let joined: Chunk | null = null;
    if (!large)
      for (const chunk of owner.chunks)
        if (!chunk.large && chunk.vertices < MAX_VERTICES >> 1) joined = chunk;
    const members: Entry[] = joined ? [...joined.entries] : [];
    const old = members.length;
    const spans: Span[] = [];
    const spanOf = ({ shape, coloured, channel }: Entry) =>
      spans.find(
        (span) => span.shape === shape && span.coloured === coloured && span.channel === channel
      );
    let vertexCount = 0;
    let indexCount = 0;
    let instances = 0;
    const admit = (entry: Entry): boolean => {
      const shape = entry.shape as Shape;
      if (!spanOf(entry)) {
        if (!large && vertexCount + shape.vertices > MAX_VERTICES) return false;
        const { coloured, channel } = entry;
        spans.push({ shape, coloured, channel, base: vertexCount, start: indexCount });
        vertexCount += shape.vertices;
        indexCount += shape.count;
      }
      if (entry.matrices) instances += (entry.object as THREE.InstancedMesh).instanceMatrix.count;
      return true;
    };
    for (const entry of members) admit(entry);
    // Where it stands suits all its members only if few others are numbered between them.
    owner.waiting.sort((a, b) => (a.material as Numbered).id - (b.material as Numbered).id);
    for (const entry of large ? [large] : owner.waiting) if (admit(entry)) members.push(entry);
    if (members.length === old) return false;
    // Of a large one only what lies otherwise than a lane is copied: seldom its positions.
    const place = large && findLane((large.shape as Shape).lanes, 'position');
    if (place && isWhole(place.attribute, 3)) vertexCount = 0;
    if (vertices + vertexCount - (joined?.vertices ?? 0) > VERTEX_BUDGET) return false;
    const rows = instances ? blocks.take(instances * INSTANCE_TEXELS) : null;
    if (instances && !rows) return false;

    const lent: string[] = [];
    let geometry: THREE.BufferGeometry;
    let index: THREE.BufferAttribute;
    if (large) {
      const [span] = spans;
      const { shape, channel } = span;
      const lanes = owner.lanes.filter(({ name, size }) => {
        const { attribute } = findLane(shape.lanes, sourceOf(name, channel)) ?? {};
        // Any other way to lie in a buffer would be a state of the pipeline to itself.
        const same = attribute && isWhole(attribute, size);
        if (!same || (name === 'color' && !span.coloured)) return true;
        lent.push(name);
        return false;
      });
      geometry = copies(lanes, spans, shape.vertices);
      for (const name of lent)
        geometry.setAttribute(name, shape.geometry.attributes[sourceOf(name, channel)]);
      if (shape.index) {
        index = shape.index;
        span.start = shape.start;
        lent.push('index');
      } else index = indicesOf(spans, new Uint32Array(indexCount));
    } else {
      geometry = copies(owner.lanes, spans, vertexCount);
      index = indicesOf(spans, new Uint16Array(indexCount));
    }
    geometry.setIndex(index);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    // Three binds the program, state and buffers for a zero-count draw, and the
    // members are then submitted against those bindings.
    geometry.setDrawRange(0, 0);

    const gl = renderer.getContext();
    const bytes = index.array.BYTES_PER_ELEMENT;
    const chunk: Chunk = {
      class: owner,
      geometry,
      lent,
      large: !!large,
      type: bytes === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT,
      bytes,
      entries: [],
      size: members.length,
      vertices: vertexCount,
      rows,
      low: Infinity,
      high: Infinity,
      first: null,
      open: -1,
      items: [],
      used: 0,
      parts: [],
    };
    chunk.parts.push(createPart(chunk), createPart(chunk));
    if (joined) {
      joined.entries.length = 0;
      dropChunk(joined);
    }
    owner.chunks.push(chunk);
    chunks.push(chunk);
    vertices += vertexCount;
    let base = rows?.start ?? 0;
    const taken = new Set(members);
    owner.waiting = owner.waiting.filter((entry) => !taken.has(entry));
    for (const entry of members) {
      entry.chunk = chunk;
      chunk.entries.push(entry);
      entry.from = entry.offset = (spanOf(entry) as Span).start * bytes;
      entry.shown = entry.count = (entry.shape as Shape).count;
      entry.base = alone;
      if (!entry.matrices) continue;
      entry.base = base;
      entry.capacity = (entry.object as THREE.InstancedMesh).instanceMatrix.count;
      base += entry.capacity * INSTANCE_TEXELS;
    }
    for (const entry of members)
      if (entry.matrices && !copyInstances(entry)) evict(entry, 'instances');
    if (!owner.ordered) for (const entry of chunk.entries) guard(entry);
    if (!live.includes(owner)) live.push(owner);
    return true;
  }

  // --- Programs ------------------------------------------------------------

  function findLights(): void {
    lights.length = 0;
    scene.traverse((object) => {
      if ('isLight' in object && !('isAmbientLight' in object)) lights.push(object as THREE.Light);
    });
  }

  /** Three reads this as it picks a program, and picks none because it changed. */
  function shadowState(): number {
    return renderer.shadowMap.enabled ? 1 + renderer.shadowMap.type : 0;
  }

  /**
   * Whether all that makes three pick every lit program afresh is as the last frame was
   * drawn in. Leaves what it found in `tally`.
   */
  function sameLight(camera: THREE.Camera): boolean {
    tally.fill(0);
    for (let i = 0; i < lights.length; i++) {
      const light = lights[i];
      let node: THREE.Object3D | null = light;
      while (node && node.visible && node !== scene) node = node.parent;
      if (node !== scene || !scene.visible || !light.layers.test(camera.layers)) continue;
      tally[lightKind(light)]++;
      if ('map' in light && light.map) tally[16]++;
    }
    const { fog, environment } = scene;
    tally[17] = fog ? ('isFogExp2' in fog ? 2 : 1) : 0;
    tally[18] = environment ? environment.mapping : 0;
    tally[19] = environment ? ((environment.image as { height?: number })?.height ?? 0) : 0;
    tally[20] = offscreen ? 0 : 1 + renderer.toneMapping;
    tally[21] = offscreen || renderer.outputColorSpace === THREE.SRGBColorSpace ? 0 : 1;
    tally[SHADOWS] = shadowState();
    for (let i = 0; i < SHADOWS; i++) if (tally[i] !== lastTally[i]) return false;
    return true;
  }

  function sign(text: string): number {
    let id = signatures.get(text);
    if (!id) signatures.set(text, (id = signatures.size + 1));
    return id;
  }

  function readSignature(camera: THREE.Camera): void {
    if (sameLight(camera)) return;
    era++;
    lastTally.set(tally);
    signatureText = tally.join(',');
    signature = sign(signatureText);
    // Of all that, the fog and what becomes of the colour in the end.
    const last = unlit;
    unlit = sign(`${tally[17]},${tally[20]},${tally[21]}`);
    if (unlit !== last) unlitEra++;
    // The kind of surroundings and their size, and whether tones are mapped.
    setting = tally[18] + tally[19] * 1024 + (offscreen ? 0.5 : 0);
  }

  /** Off the frame, for the target kind the frame draws to. Three keeps each variant. */
  function compile(owner: Class, camera: THREE.Camera): void {
    // A hook that changes the lights or the fog inside the render (the layer
    // isolation switches) shows here a state that no frame is drawn in. And with the
    // shadow map switched since, it would not get the program its members have.
    if (!sameLight(camera) || tally[SHADOWS] !== lastTally[SHADOWS]) return;
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const level = renderer.getActiveMipmapLevel();
    try {
      if (offscreen) blank ??= new THREE.WebGLRenderTarget(1, 1);
      renderer.setRenderTarget(offscreen ? blank : null);
      renderer.compile(owner.chunks[0].parts[0].mesh, camera, scene);
    } finally {
      renderer.setRenderTarget(target, face, level);
    }
    const { currentProgram } = properties(owner.proxy as Standard);
    owner.asked = { signature: signatureFor(owner), program: currentProgram ?? null };
  }

  /** False while it compiles. True once done with, for better or worse: enough for one frame. */
  function settle(owner: Class): boolean {
    const program = owner.asked?.program as (Program & { isReady?: () => boolean }) | null;
    if (!program || owner.failure) {
      fail(owner, owner.failure ?? 'no program');
      return true;
    }
    if (program.isReady && !program.isReady()) return false;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const handle = program.program as WebGLProgram;
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const shader = (s: unknown) => (s ? (gl.getShaderInfoLog(s as WebGLShader) ?? '') : '');
      const log = `${gl.getProgramInfoLog(handle) ?? ''} ${shader(program.vertexShader)} ${shader(program.fragmentShader)}`;
      fail(owner, log.trim().slice(0, 600) || 'link');
      // More maps than there are units for, perhaps: each may do with fewer.
      if (owner.folded) broken.add(owner.material);
      return true;
    }
    const location = gl.getUniformLocation(handle, 'millPackFirst');
    const against = location ? leftover(owner, program) : 'inactive';
    if (against) fail(owner, against);
    else owner.ready.set((owner.asked as { signature: number }).signature, { program, location });
    owner.asked = null;
    return true;
  }

  /**
   * What a program still reads that its members would each have had for themselves, and
   * the pack has for none: a hook may name in one stage what the edit moved in the other,
   * or read an attribute only where three's own program for the sets does.
   */
  function leftover({ hooked, kind, lanes }: Class, program: Program): string | null {
    if (!hooked) return null;
    const { map } = program.getUniforms() as unknown as Live;
    const moved = ['modelMatrix', 'modelViewMatrix', 'normalMatrix'].concat(
      fieldsOf(kind).map(([, name]) => name)
    );
    const uniform = moved.find((name) => map[name]);
    if (uniform) return `uniform ${uniform}`;
    const attribute = attributesOf(program).find(
      (name) => !lanes.some((lane) => lane.name === name)
    );
    return attribute ? `attribute ${attribute}` : null;
  }

  function fail(owner: Class, reason: string): void {
    owner.failure = reason;
    for (const chunk of [...owner.chunks]) for (const entry of [...chunk.entries]) detach(entry);
    for (const entry of [...owner.waiting]) detach(entry);
    release(owner);
  }

  function release(owner: Class): void {
    owner.proxy?.dispose();
    const i = live.indexOf(owner);
    if (i >= 0) live.splice(i, 1);
  }

  /** Members under each program, near enough. */
  const crowds = new Map<string, number>();
  /** Whether a class still stands for what an entry's material is, and its copy for what it reads. */
  const isDrawnBy = ({ material, proxy }: Class, { slot, coloured, channel }: Entry) =>
    slot?.key === material &&
    slot.state.depthWrite === proxy?.depthWrite &&
    slot.state.vertexColors === coloured &&
    slot.channel === channel;

  /** One bounded piece of work before a frame: settle, compile, merge or prune. */
  function work(camera: THREE.Camera): void {
    let pending = 0;
    for (const owner of live) {
      if (!owner.asked) continue;
      if (settle(owner)) return;
      pending++;
    }
    const lit = submitted.find(({ chunk: { class: c } }) => c.kind !== 'basic' && live.includes(c));
    if (lit) {
      // Three counted different lights than this list does: one joined or left.
      const version = properties(lit.chunk.class.proxy as Standard).lightsStateVersion;
      if (version !== lightsVersion) {
        lightsVersion = version;
        findLights();
      }
    }
    for (let i = 0; i < 8 && known.length; i++) {
      cursor = (cursor + 1) % known.length;
      const entry = known[cursor];
      if (entry.class && !entry.chunk) {
        // Merged, a member's material is read every frame; waiting, perhaps only here.
        const slot = entry.slot as Slot;
        follow(slot, true);
        if (!isDrawnBy(entry.class, entry)) evict(entry, 'material');
      }
      if (frame - entry.seen < STALE_FRAMES) continue;
      let root: THREE.Object3D | null = entry.object;
      while (root && root !== scene) root = root.parent;
      if (!root) forget(entry);
    }
    if (frame < nextBuild) return;
    if (pending < PENDING_PROGRAMS) {
      const cold = live.find(
        (owner) => owner.chunks.length && !owner.asked && !owner.ready.has(signatureFor(owner))
      );
      if (cold) {
        nextBuild = frame + BUILD_GAP;
        compile(cold, camera);
        return;
      }
    }
    const sparse = chunks.find((chunk) => chunk.entries.length * 2 < chunk.size);
    if (sparse) {
      const owner = sparse.class;
      const members = sparse.entries.splice(0);
      dropChunk(sparse);
      for (const entry of members) entry.chunk = null;
      owner.waiting.push(...members);
    }
    let best: Class | null = null;
    crowds.clear();
    for (const { program, waiting, chunks: own } of classes.values())
      crowds.set(program, (crowds.get(program) ?? 0) + waiting.length + own.length * MIN_MEMBERS);
    for (const owner of classes.values()) {
      const n = owner.waiting.length;
      if (!n && !owner.chunks.length && !owner.failure && frame - owner.touched > STALE_FRAMES) {
        // Nothing has belonged to it for a while, and it holds on to textures.
        release(owner);
        classes.delete(owner.key);
      }
      if (!n || owner.failure || frame - owner.touched < SETTLE_FRAMES) continue;
      if ((crowds.get(owner.program) as number) < MIN_MEMBERS) continue;
      if (!best || n > best.waiting.length) best = owner;
    }
    if (!best) return;
    nextBuild = frame + BUILD_GAP;
    // Out of room, it waits a while rather than being tried every time.
    best.touched = build(best) ? frame - SETTLE_FRAMES : frame + SETTLE_FRAMES * 4;
  }

  // --- The frame -----------------------------------------------------------

  /** The parts drawn this frame. */
  const submitted: Part[] = [];

  /**
   * Why its chunk cannot draw a packed object as three would now: a reason to let it
   * go, or '' when it may be back in a moment. Null when it can.
   */
  function objection(entry: Entry): string | null {
    const { object } = entry;
    const owner = entry.class as Class;
    const slot = entry.slot as Slot;
    const shape = entry.shape as Shape;
    follow(slot);
    if (!isDrawnBy(owner, entry)) return 'material';
    if (!owner.ready.has(signatureFor(owner))) return '';
    if (shape.frame !== frame) {
      shape.frame = frame;
      shape.ok = holdsShape(shape);
    }
    if (!shape.ok) return 'geometry';
    if (
      object.renderOrder !== owner.order ||
      object.morphTargetInfluences ||
      maskedApart(object, owner.clear) ||
      !isBare(object)
    )
      return 'object';
    // The table has no room for a projective row.
    const w = object.matrixWorld.elements;
    if (w[3] || w[7] || w[11] || w[15] !== 1) return '';
    entry.mirrored = object.matrixWorld.determinantAffine() < 0 ? MIRRORED : 0;
    if (entry.matrices) {
      const mesh = object as THREE.InstancedMesh;
      if (mesh.count <= 0) return '';
      if (
        mesh.instanceMatrix !== entry.matrices ||
        mesh.instanceColor !== entry.colours ||
        mesh.count > entry.capacity ||
        mesh.morphTexture
      )
        return 'instances';
      if (
        mesh.instanceMatrix.version !== entry.matrixVersion ||
        (mesh.instanceColor && mesh.instanceColor.version !== entry.colourVersion)
      )
        return 'moving';
    }
    return null;
  }

  /** The chunk that can draw this item exactly, or null. `clear`: in the transparent list. */
  function place(item: RenderItem, clear: boolean): Chunk | null {
    if (item.group) return null;
    const object = item.object as THREE.Mesh;
    const entry = entries[object.id];
    if (
      !entry ||
      entry.object !== object ||
      entry.material !== item.material ||
      entry.geometry !== item.geometry
    ) {
      note(item, clear);
      return null;
    }
    entry.seen = frame;
    const { chunk, slot } = entry;
    if (!chunk) {
      // Refused for what it is, a material need not be watched.
      if (slot && (slot.key || slot.stale)) follow(slot);
      if (!entry.class && entry.retry <= frame) note(item, clear);
      return null;
    }
    if (item.groupOrder) return evict(entry, 'object');
    const against = objection(entry);
    if (against === '') return null;
    if (against === 'moving' && (isSmall(entry) || !strike(entry, SETTLE_FRAMES)))
      return copyInstances(entry) ? chunk : evict(entry, 'instances');
    return against === null ? chunk : evict(entry, against);
  }

  // --- Packed objects three need not list ------------------------------------

  /** The items of the objects taken this frame, in the order three met them. */
  const taken: RenderItem[] = [];
  /** From the start of the render to `gather`, for tests against three's own view volume. */
  let open = false;
  let volume: unknown = null;

  /**
   * Take an object three has just found in view, if its chunk can draw it. Whatever
   * is not certain is left to three, which lists it for `place` to look into.
   */
  function take(entry: Entry): boolean {
    const { object, material, geometry, chunk, item } = entry;
    if (
      !chunk ||
      !item ||
      object.material !== material ||
      object.geometry !== geometry ||
      !material.visible ||
      // Among paint, as far as is known yet, it has to keep its place in the list.
      sideOf(chunk, material) < 0 ||
      // Given back (`gather`), it is projected again, and its children with it.
      object.children.length > 0
    )
      return false;
    const against = objection(entry);
    // Listed, three would send its rows as well, to a buffer that nothing reads.
    if (against !== null && !(against === 'moving' && isSmall(entry) && copyInstances(entry)))
      return false;
    entry.seen = frame;
    taken.push(item);
    return true;
  }

  /** Whether three draws all of a group later, or sooner: the nearest this camera sees. */
  function isOrdered(object: THREE.Object3D): boolean {
    let above = object.parent;
    while (above && !('isGroup' in above && above.layers.test((eye as THREE.Camera).layers)))
      above = above.parent;
    return above !== null && above.renderOrder !== 0;
  }

  /**
   * Answer the view test of a packed object: its own test first, whoever wrote it, and
   * then "out of view" once the pack has taken it. Someone who wraps the test after
   * this has a condition of their own to add, so to them it is the plain test again.
   */
  function guard(entry: Entry): void {
    if (entry.unguard) return;
    const { object, geometry, material } = entry;
    const test = object.intersectsFrustum;
    const gate: ViewTest = function (this: THREE.Mesh, frustum) {
      if (!test.call(this, frustum)) return false;
      return !(
        open &&
        frustum === volume &&
        object.intersectsFrustum === gate &&
        !isOrdered(object) &&
        take(entry)
      );
    };
    entry.item = {
      id: object.id,
      object,
      geometry,
      material,
      materialVariant: 'isInstancedMesh' in object ? 2 : 0,
      groupOrder: 0,
      renderOrder: (entry.class as Class).order,
      z: 0,
      group: null,
    } as unknown as RenderItem;
    object.intersectsFrustum = gate;
    entry.unguard = () => {
      entry.unguard = entry.item = null;
      // Put back and not taken off: V8 keeps an object that loses a property as a hash from
      // then on, and every read three makes of it, on every frame, then slows.
      if (object.intersectsFrustum === gate) object.intersectsFrustum = test;
    };
  }

  /** The depth three sorts by: that of the centre of its bounds, in clip space. Its matrix is affine. */
  function depthOf(item: RenderItem): number {
    const object = item.object as THREE.InstancedMesh;
    const bounds =
      object.boundingSphere === undefined ? (item.geometry as THREE.BufferGeometry) : object;
    if (!bounds.boundingSphere) bounds.computeBoundingSphere();
    const { x, y, z } = (bounds.boundingSphere as THREE.Sphere).center;
    const e = object.matrixWorld.elements;
    const p = viewProjection.elements;
    return (
      p[2] * (e[0] * x + e[4] * y + e[8] * z + e[12]) +
      p[6] * (e[1] * x + e[5] * y + e[9] * z + e[13]) +
      p[10] * (e[2] * x + e[6] * y + e[10] * z + e[14]) +
      p[14]
    );
  }

  /** Before three walks the scene. In other light than the last frame's, `place` decides alone. */
  function begin(camera: THREE.Camera): void {
    frame++;
    taken.length = 0;
    open = volume !== null && gating.value > 0 && sameLight(camera);
  }

  /** Per render order, the span of material ids that draws bound to their place take. */
  interface Fence {
    order: number;
    frame: number;
    first: number;
    last: number;
    /** Whether some of them are paint that a chunk could draw. */
    packed: boolean;
  }
  const fences = new Map<number, Fence>();
  /** Those of this frame. */
  const fenced: Fence[] = [];

  function fence({ renderOrder, material }: RenderItem, packed: boolean): void {
    const { id } = material as Numbered;
    let f = fences.get(renderOrder);
    if (!f)
      fences.set(
        renderOrder,
        (f = { order: renderOrder, frame: -1, first: 0, last: 0, packed: false })
      );
    if (f.frame !== frame) {
      f.frame = frame;
      f.first = f.last = id;
      f.packed = packed;
      fenced.push(f);
      return;
    }
    if (id < f.first) f.first = id;
    else if (id > f.last) f.last = id;
    if (packed) f.packed = true;
  }

  /** Which part takes a draw, or -1: it lies among those that depend on order. */
  function sideOf(chunk: Chunk, material: THREE.Material): number {
    const { id } = material as Numbered;
    return id < chunk.low ? 0 : id > chunk.high ? 1 : -1;
  }

  /**
   * Three draws a render order by material id. One submission cannot stand both
   * before and after a draw that depends on that, so members go to the side three
   * has them on, and those numbered between such draws stay in the list.
   */
  function divide(chunk: Chunk): void {
    const { items, parts } = chunk;
    const { order } = chunk.class;
    const f = fences.get(order);
    const fenced = f?.frame === frame;
    const low = fenced ? f.first : Infinity;
    const high = fenced ? f.last : Infinity;
    if (!chunk.first || low !== chunk.low || high !== chunk.high) {
      chunk.low = low;
      chunk.high = high;
      const first: [number, number] = (chunk.first = [Infinity, Infinity]);
      for (const { material } of chunk.entries) {
        const side = sideOf(chunk, material);
        if (side >= 0) first[side] = Math.min(first[side], (material as Numbered).id);
      }
    }
    parts[0].mesh.renderOrder = fenced ? order - NUDGE : order;
    parts[1].mesh.renderOrder = order + NUDGE;
    for (let i = 0; i < items.length; i++) {
      const side = sideOf(chunk, items[i].material);
      if (side >= 0) parts[side].items.push(items[i]);
    }
    items.length = 0;
    for (let i = 0; i < 2; i++) if (parts[i].items.length) submitted.push(parts[i]);
  }

  /**
   * Three draws a render order by material number, so of two surfaces at one depth the
   * one numbered later stays. Give each submission the place of its first member: before
   * whatever is numbered above that, and the same on every visit, whichever class was met
   * first. Of one that paint divides each side has its own.
   */
  function stand(list: RenderItem[]): void {
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      item.renderOrder += stepOf((item.material as Numbered).id);
    }
    for (let i = 0; i < submitted.length; i++) {
      const { chunk, mesh } = submitted[i];
      const { order, ordered } = chunk.class;
      // Paint and clear draws have the place of the one they were opened for.
      if (ordered) continue;
      const side = submitted[i] === chunk.parts[0] ? 0 : 1;
      // What is numbered after joined paint has moved up by as much.
      const up = side && fences.get(order)?.packed ? NUDGE : 0;
      mesh.renderOrder = order + up + stepOf((chunk.first as [number, number])[side]);
    }
  }

  // --- Draws bound to their place --------------------------------------------

  const viewport = new THREE.Vector4();
  const viewProjection = new THREE.Matrix4();
  const toClip = new THREE.Matrix4();
  /** By place in the list to join: its chunk; a group's part, by its first item; that item; whether one is. */
  const layers: (Chunk | null)[] = [];
  const groups: Part[] = [];
  let anchors = new Int32Array(0);
  /** Left, right, bottom and top of what each may touch, in clip units. */
  let reach = new Float64Array(0);

  /** The box an item's vertices lie in, in its object's space, or null when nothing says so. */
  function boxOf(item: RenderItem): THREE.Box3 | null {
    const object = item.object as THREE.InstancedMesh;
    const { geometry, material } = item;
    const entry = entries[object.id];
    const kind = Object.getPrototypeOf(object);
    if (
      !entry ||
      entry.object !== object ||
      entry.material !== material ||
      entry.geometry !== geometry ||
      (kind !== THREE.Mesh.prototype && kind !== THREE.InstancedMesh.prototype) ||
      object.morphTargetInfluences ||
      !unhooked(item)
    )
      return null;
    const position = entry.geometry.attributes.position as Attribute | undefined;
    if (!position) return null;
    const rows = object.isInstancedMesh ? object.instanceMatrix : null;
    const e = (entry.extent ??= {
      position: null,
      version: 0,
      rows: null,
      rowsVersion: 0,
      count: 0,
      box: null,
      frame: 0,
      rigid: false,
      era: -1,
      edition: -1,
    });
    if (e.era !== era || e.edition !== material.version) {
      e.era = era;
      e.edition = material.version;
      e.rigid = keepsPlace(material);
    }
    const count = rows ? object.count : 0;
    if (
      e.position !== position ||
      e.version !== versionOf(position) ||
      e.rows !== rows ||
      (rows && e.rowsVersion !== rows.version) ||
      e.count < count
    ) {
      e.position = position;
      e.version = versionOf(position);
      e.rows = rows;
      e.rowsVersion = rows?.version ?? 0;
      e.count = count;
      e.box = null;
      e.frame = frame;
    } else if (!e.box && e.frame !== frame && e.rigid) {
      // It may have fewer rows by now than when they were noted.
      e.count = count;
      e.box = measure(position, rows, count);
    }
    return e.rigid ? e.box : null;
  }

  /** Note where the i-th item may leave a mark: everywhere, if its box is unknown. */
  function project(item: RenderItem, i: number): void {
    const box = boxOf(item);
    let left = Infinity;
    let right = -Infinity;
    let bottom = Infinity;
    let top = -Infinity;
    let bounded = box !== null;
    if (box) {
      const { min, max } = box;
      const m = toClip.multiplyMatrices(viewProjection, item.object.matrixWorld).elements;
      for (let c = 0; c < 8 && bounded; c++) {
        const x = c & 1 ? max.x : min.x;
        const y = c & 2 ? max.y : min.y;
        const z = c & 4 ? max.z : min.z;
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        // A box that reaches behind the eye has no edges on screen.
        bounded = w > 1e-3 && w < Infinity;
        const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
        const v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
        if (u < left) left = u;
        if (u > right) right = u;
        if (v < bottom) bottom = v;
        if (v > top) top = v;
      }
    }
    // Two pixels wider on each side: rasterising rounds.
    const across = 4 / viewport.z;
    const up = 4 / viewport.w;
    reach[i * 4] = bounded ? left - across : -Infinity;
    reach[i * 4 + 1] = bounded ? right + across : Infinity;
    reach[i * 4 + 2] = bounded ? bottom - up : -Infinity;
    reach[i * 4 + 3] = bounded ? top + up : Infinity;
  }

  /** Whether the i-th item can be drawn with the a-th: it touches none of what it would pass. */
  function passes(i: number, a: number): boolean {
    const p = i * 4;
    for (let k = i - 1; k > a; k--) {
      // Of its own group, or brought forward further than that.
      if (anchors[k] <= a) continue;
      const q = k * 4;
      if (
        !(
          reach[p] > reach[q + 1] ||
          reach[p + 1] < reach[q] ||
          reach[p + 2] > reach[q + 3] ||
          reach[p + 3] < reach[q + 2]
        )
      )
        return false;
    }
    return true;
  }

  /** An empty part of this chunk, to stand in the list exactly where this item does. */
  function openPart(chunk: Chunk, item: RenderItem): Part {
    const { parts } = chunk;
    if (chunk.used === parts.length) parts.push(createPart(chunk));
    const part = parts[chunk.used++];
    const object = item.object as THREE.InstancedMesh;
    part.mesh.renderOrder = item.renderOrder;
    part.mesh.boundingSphere =
      object.boundingSphere === undefined
        ? (item.geometry as THREE.BufferGeometry).boundingSphere
        : object.boundingSphere;
    part.mesh.matrixWorld.copy(object.matrixWorld);
    submitted.push(part);
    return part;
  }

  /**
   * Members of a chunk are drawn together where the first of them is. Each of the
   * others passes only draws it cannot touch on screen, so every pixel still meets
   * its draws in three's order, whatever they blend or write. That order is by now in
   * their render orders, each its own: a submission takes over that of its first.
   */
  function join(list: RenderItem[]): void {
    const n = list.length;
    if (anchors.length < n) {
      anchors = new Int32Array(n * 2);
      reach = new Float64Array(n * 8);
    }
    let opened = false;
    for (let i = 0; i < n; i++) {
      const home = layers[i];
      anchors[i] = i;
      if (opened) project(list[i], i);
      if (!home) continue;
      if (home.open >= 0 && passes(i, home.open)) anchors[i] = home.open;
      else {
        home.open = i;
        opened = true;
      }
    }
    let kept = 0;
    for (let i = 0; i < n; i++) {
      const item = list[i];
      const home = layers[i];
      const a = anchors[i];
      layers[i] = null;
      if (!home) {
        list[kept++] = item;
        continue;
      }
      if (a === i) groups[i] = openPart(home, item);
      groups[a].items.push(entries[item.object.id] as Entry);
      packed++;
    }
    list.length = kept;
    groups.length = 0;
  }

  const strip: RenderItem[] = [];
  /**
   * Join the paint of a render order likewise. All that three has between the first of it
   * and the last keeps its place by a render order of its own, after what comes before
   * them (`divide`), and before what comes after.
   */
  function layPaint({ order, first, last }: Fence, list: RenderItem[]): void {
    let kept = (strip.length = 0);
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const { id } = item.material as Numbered;
      const beside = item.renderOrder !== order || item.groupOrder !== 0 || id < first;
      if (!beside && id <= last) {
        strip.push(item);
        continue;
      }
      if (!beside) item.renderOrder = order + NUDGE;
      list[kept++] = item;
    }
    list.length = kept;
    strip.sort(byNumber);
    for (let i = 0; i < strip.length; i++) {
      const item = strip[i];
      const entry = entries[item.object.id];
      item.renderOrder = order + (NUDGE * (i + 1)) / (strip.length + 1);
      layers[i] = entry?.ready === frame ? entry.chunk : null;
    }
    join(strip);
    for (let i = 0; i < strip.length; i++) list.push(strip[i]);
  }

  // --- Draws that leave nothing --------------------------------------------

  /** What three would prepare for a draw, as one number that moves when any of it does. */
  function editionOf(item: RenderItem): number {
    const m = item.material as Standard;
    let edition = m.version + ((item.object as THREE.InstancedMesh).instanceColor ? 0.5 : 0);
    for (let i = 0; i < MAPS.length; i++) {
      const map = m[MAPS[i]];
      if (map) edition += map.id + map.version;
    }
    return edition;
  }

  /**
   * Whether a draw leaves nothing on screen: a set of no instances, for which three
   * binds everything and submits nothing, or a draw that writes nothing. In every light
   * era, and whenever its material or a map of it changes, it is drawn once first: three
   * then compiles and uploads when it would have, and not in the frame it comes into view.
   */
  function idle(item: RenderItem): boolean {
    const object = item.object as THREE.InstancedMesh;
    const entry = entries[object.id];
    if (!entry || entry.object !== object || entry.material !== item.material || item.group)
      return false;
    const { colorWrite, depthWrite, stencilWrite } = item.material;
    const none =
      (object.isInstancedMesh === true && object.count <= 0) ||
      !(colorWrite || depthWrite || stencilWrite);
    if (!none || !unhooked(item)) return false;
    const edition = editionOf(item);
    const drawnBefore = entry.drawnEra === era && entry.drawnEdition === edition;
    entry.drawnEra = era;
    entry.drawnEdition = edition;
    return drawnBefore;
  }

  const homes: (Chunk | null)[] = [];
  /** Where the next record goes in the frame table. */
  let at = 0;

  /** Add a draw of a member to its part: a run by itself, unless the last is like it. */
  function enter(part: Part, entry: Entry, faces: number, rows: Float32Array): void {
    const { looks } = part;
    const { class: owner } = part.chunk;
    const object = entry.object as THREE.InstancedMesh;
    const slot = entry.slot as Slot;
    const i = part.draws++;
    const run = looks.length - 1;
    if (run < 0 || looks[run].look !== slot.look || part.faces[run] !== faces) {
      part.faces[looks.push(slot) - 1] = faces;
      prepare(owner, slot);
    }
    part.ends[looks.length - 1] = i + 1;
    const e = object.normalMatrix.elements;
    // A program of its own turns the normals of a back over; a shared one is given them so.
    const sign = owner.folded && faces & BACKS ? -1 : 1;
    writeAffine(rows, at, object.modelViewMatrix.elements);
    writeAffine(rows, at + 12, object.matrixWorld.elements);
    rows[at + 24] = e[0] * sign;
    rows[at + 25] = e[1] * sign;
    rows[at + 26] = e[2] * sign;
    const sided = faces & (BACKS | BOTH) ? 2 : 0;
    rows[at + 27] = slot.row * 4 + sided + (object.receiveShadow ? 1 : 0);
    rows[at + 28] = e[3] * sign;
    rows[at + 29] = e[4] * sign;
    rows[at + 30] = e[5] * sign;
    rows[at + 31] = entry.base;
    rows[at + 32] = e[6] * sign;
    rows[at + 33] = e[7] * sign;
    rows[at + 34] = e[8] * sign;
    rows[at + 35] = entry.matrices ? 0 : 1;
    at += RECORD_TEXELS * 4;
    part.offsets[i] = entry.from;
    part.counts[i] = entry.shown;
    let copies = 1;
    if (owner.instanced) copies = part.instances[i] = entry.matrices ? object.count : 1;
    part.triangles += (entry.shown / 3) * copies;
  }

  /** Have a paged merge trim itself to this view, as three would, and note what is left of it. */
  function trim(entry: Entry, camera: THREE.Camera): void {
    const { object, geometry, material, offset, count } = entry;
    const { start } = entry.shape as Shape;
    const { bytes } = entry.chunk as Chunk;
    const none = null as unknown as THREE.Group;
    object.onBeforeRender(renderer, scene, camera, geometry, material, none);
    const range = geometry.drawRange;
    const skipped = Math.min(Math.max(range.start - start, 0), count);
    entry.from = offset + skipped * bytes;
    entry.shown = Math.min(Math.max(range.start + range.count - start, 0), count) - skipped;
    object.onAfterRender(renderer, scene, camera, geometry, material, none);
  }

  /** Whether three has listed something at that level in this frame. */
  function isFilled(level: number): boolean {
    const { opaque, transmissive, transparent } = renderer.renderLists.get(scene, level);
    return opaque.length + transmissive.length + transparent.length > 0;
  }

  /** Swap packable items for proxies. Runs when three has projected the scene. */
  function gather(camera: THREE.Camera): void {
    open = false;
    notes = NOTES_PER_FRAME;
    packed = aside = dropped = 0;
    stage.children.length = submitted.length = fenced.length = 0;
    const last = era;
    readSignature(camera);
    if (era !== last) {
      // It changed since `begin`: give back all that was taken, and read them afresh.
      frame++;
      for (const { object } of taken) stage.children.push(object);
      taken.length = 0;
    }
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    renderer.getCurrentViewport(viewport);
    let level = thrown;
    while (level > 0 && !isFilled(level)) level--;
    const { opaque: list, transparent: clear } = renderer.renderLists.get(scene, level);
    // The walls must hide what they can before they leave the list.
    coverOutside(renderer, list, camera, taken);
    let blended = false;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      chunk.items.length = chunk.used = 0;
      chunk.open = -1;
      for (let k = 0; k < chunk.parts.length; k++) chunk.parts[k].items.length = 0;
      if (chunk.class.clear) blended = true;
    }
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const home = place(item, false);
      const paint = home?.class.ordered === true;
      if (home) {
        const entry = entries[item.object.id] as Entry;
        entry.z = item.z;
        if (paint) entry.ready = frame;
        else home.items.push(entry);
      } else if (idle(item)) {
        dropped++;
        continue;
      }
      if (paint || (!home && !item.groupOrder && dependsOnOrder(item.material))) fence(item, paint);
      homes[n] = paint ? null : home;
      list[n++] = item;
    }
    list.length = n;
    for (let i = 0; i < taken.length; i++) {
      const item = taken[i];
      const entry = entries[item.object.id] as Entry;
      entry.z = depthOf(item);
      (entry.chunk as Chunk).items.push(entry);
    }
    if (blended) clear.sort(byDistance);
    let left = 0;
    for (let i = 0; i < clear.length; i++) {
      const item = clear[i];
      const home = place(item, true);
      if (idle(item)) {
        dropped++;
        continue;
      }
      layers[left] = home;
      // Three sorts them once more, and at equal depth by number, which a proxy has of its own.
      if (blended) item.renderOrder = left;
      clear[left++] = item;
    }
    clear.length = left;
    for (let i = 0; i < chunks.length; i++) if (chunks[i].items.length) divide(chunks[i]);
    let kept = 0;
    for (let i = 0; i < n; i++) {
      const home = homes[i];
      homes[i] = null;
      const side = home ? sideOf(home, list[i].material) : -1;
      if (home && side >= 0 && home.parts[side].items.length) packed++;
      else {
        if (home) aside++;
        list[kept++] = list[i];
      }
    }
    list.length = kept;
    for (let i = 0; i < taken.length; i++) {
      const item = taken[i];
      const home = (entries[item.object.id] as Entry).chunk as Chunk;
      const side = sideOf(home, item.material);
      if (side >= 0 && home.parts[side].items.length) packed++;
      else {
        // Three has yet to upload what it draws, so it goes back the way it came: by its
        // number, among paint that has to stay where it is until the next frame.
        aside++;
        stage.children.push(item.object);
        const f = fences.get(item.renderOrder);
        if (f) f.packed = false;
      }
    }
    if (blended) join(clear);
    for (let i = 0; i < fenced.length; i++) if (fenced[i].packed) layPaint(fenced[i], list);
    if (!packed) return;
    // What goes back to three is listed again with no step, and has to find the others so.
    if (placing.value > 0 && !stage.children.length) stand(list);
    let most = 0;
    for (let c = 0; c < submitted.length; c++) {
      const { items, chunk } = submitted[c];
      most += chunk.class.clear ? items.length * 2 : items.length;
    }
    const need = Math.ceil((most * RECORD_TEXELS) / PACK_WIDTH);
    if (!ring.length || ring[0].image.height < need) {
      for (const old of ring) old.dispose();
      const rows = 2 ** Math.ceil(Math.log2(Math.max(need, 4)));
      ring = [floatTable(rows), floatTable(rows), floatTable(rows)];
    }
    // A table the last frame may still be reading would stall the upload.
    turn = (turn + 1) % ring.length;
    const texture = ring[turn];
    const rows = texture.image.data;
    const view = camera.matrixWorldInverse;
    at = 0;
    for (let c = 0; c < submitted.length; c++) {
      const part = submitted[c];
      const { items } = part;
      if (!part.chunk.class.ordered) items.sort(byMaterial);
      part.first = at / (RECORD_TEXELS * 4);
      part.draws = part.triangles = part.looks.length = 0;
      for (let i = 0; i < items.length; i++) {
        const entry = items[i];
        const { object, mirrored } = entry;
        const { state } = entry.slot as Slot;
        // As renderObject: the object keeps its own current matrices too.
        object.modelViewMatrix.multiplyMatrices(view, object.matrixWorld);
        object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
        if (object.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) trim(entry, camera);
        if (isTwice(state)) {
          enter(part, entry, mirrored | BACKS, rows);
          enter(part, entry, mirrored, rows);
        } else {
          const { side } = state;
          const shown = side === THREE.DoubleSide ? BOTH : side === THREE.BackSide ? BACKS : 0;
          enter(part, entry, mirrored | shown, rows);
        }
      }
      stage.children.push(part.mesh);
    }
    texture.needsUpdate = true;
    frameUniform.value = texture;
    sendTable();
  }

  // Projected last, so `gather` sees the finished list; its children are then
  // projected in their turn, which is where three uploads their buffers.
  const stage = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  stage.name = 'draw-pack-stage';
  stage.layers.enableAll();
  stage.updateMatrixWorld = () => {};
  stage.raycast = () => {};
  stage.intersectsFrustum = (frustum) => {
    front.takeBack();
    volume = frustum;
    if (eye) gather(eye);
    // The shadow pass walks the scene next and has nothing to find here.
    stage.visible = false;
    return false;
  };

  /** The scene's own hook, for as long as `listed` stands in for it. */
  let hook = scene.onBeforeRender;
  /** Three has updated all matrices and walks the scene next: hand it the short list. */
  const listed: typeof scene.onBeforeRender = function (this: THREE.Object3D, ...args) {
    hook.apply(this, args);
    // Out of sight, it is for a render within this one.
    if (stage.visible) front.lend(stage);
  };

  function draw(target: THREE.Object3D, camera: THREE.Camera): void {
    try {
      (inner as typeof renderer.render).call(renderer, target, camera);
    } catch (error) {
      thrown++;
      throw error;
    }
  }

  const render: typeof renderer.render = function (target, camera) {
    // Inside another render three keeps its lists a level down: leave those be.
    if (busy || !installed) {
      const was = open;
      const shown = stage.visible;
      open = stage.visible = false;
      try {
        draw(target, camera);
      } finally {
        open = was;
        stage.visible = shown;
      }
      return;
    }
    const engaged =
      armed &&
      target === scene &&
      camera === eye &&
      !scene.overrideMaterial &&
      renderer.sortObjects &&
      !renderer.localClippingEnabled &&
      !renderer.clippingPlanes.length &&
      !renderer.xr.isPresenting &&
      !('isArrayCamera' in camera && camera.isArrayCamera);
    if (engaged) {
      // The ambient-occlusion pass renders its masks with this scene and camera
      // too. They are not frames, and most hold nothing opaque.
      armed = false;
      offscreen = renderer.getRenderTarget() !== null;
      // Three fills a list one level down for good once a render has thrown. Emptied
      // here, all but the one it fills have nothing to offer `gather`.
      for (let level = 0; level <= thrown; level++) renderer.renderLists.get(scene, level).init();
      stage.visible = true;
      scene.children.push(stage);
      if (listing.value > 0) {
        hook = scene.onBeforeRender;
        scene.onBeforeRender = listed;
        casters.hold(camera);
      }
      begin(camera);
    }
    busy = true;
    try {
      draw(target, camera);
    } finally {
      busy = open = false;
      if (engaged) {
        casters.hold(null);
        front.takeBack();
        if (scene.onBeforeRender === listed) scene.onBeforeRender = hook;
        const i = scene.children.lastIndexOf(stage);
        if (i >= 0) scene.children.splice(i, 1);
        stage.children.length = 0;
      }
    }
  };

  /** Drop every copy and program. Also what a restored context needs. */
  function reset(): void {
    casters.reset();
    front.reset();
    for (const entry of known) entry.unguard?.();
    for (const chunk of chunks) discard(chunk);
    for (const owner of classes.values()) owner.proxy?.dispose();
    for (const texture of ring) texture.dispose();
    table?.dispose();
    blank?.dispose();
    chunks.length = live.length = known.length = lights.length = 0;
    submitted.length = taken.length = 0;
    ring = [];
    entries = [];
    slots = new WeakMap();
    shapes = new WeakMap();
    classes.clear();
    made.clear();
    broken.clear();
    table = blank = null;
    tableUniform.value = frameUniform.value = null;
    dirtyFrom.fill(Infinity);
    dirtyTo.fill(-1);
    freeSlots = [];
    nextSlot = vertices = packed = aside = dropped = nextBuild = signature = unlit = 0;
    lastTally.fill(-1);
    started = armed = false;
    multi = findMultiDraw();
  }

  /**
   * Wrapped once and then switched by a flag: another wrapper (the GPU timer) may
   * sit on top by the time the term changes. Built state is kept while the term
   * is off, so both arms of a paired run are warm on one page.
   */
  function install(value: number): void {
    installed = value > 0 && multi !== null;
    if (!installed || inner) return;
    inner = renderer.render;
    renderer.render = render;
  }
  const unsubscribe = onVisualTerm('drawPack', install);
  const canvas = renderer.domElement as HTMLCanvasElement | undefined;
  canvas?.addEventListener?.('webglcontextrestored', reset);

  return {
    /** Before each frame. `camera` null: the pack stands aside this frame. */
    update(camera: THREE.Camera | null): void {
      eye = camera;
      armed = false;
      // Nor while the context is lost, or if it came back without the extension.
      if (!installed || !camera || !multi || renderer.getContext().isContextLost()) return;
      if (!started) {
        if (!start()) return;
        // Sized up front: a sparse array falls back to a hash.
        entries = new Array<Entry | undefined>(1 << 17);
        ensureTables();
        findLights();
        provokeFirst();
        started = true;
      }
      armed = busy = true;
      try {
        work(camera);
        casters.work(camera, multi);
      } finally {
        busy = false;
      }
    },
    /** Why an object is not packed, or 'packed', 'waiting' (for more like it) or 'unmet'. */
    why(object: THREE.Object3D): string {
      const entry = entries[object.id];
      if (entry?.object !== object) return 'unmet';
      return entry.chunk ? 'packed' : entry.class ? 'waiting' : entry.why;
    },
    /** The last frame's submissions: the id each has in three's list, and of what it draws. */
    parts(): { id: number; objects: number[] }[] {
      return submitted.map(({ mesh, items }) => ({
        id: mesh.id,
        objects: items.map(({ object }) => object.id),
      }));
    },
    status(): DrawPackStatus {
      const refused: Record<string, number> = {};
      for (const entry of known) if (!entry.class) count(refused, entry.why);
      const hooks: Record<string, number> = {};
      for (const { against } of made.values()) count(hooks, against || 'folds');
      return {
        installed,
        classes: classes.size,
        chunks: chunks.length,
        packed,
        taken: taken.length,
        proxies: submitted.length,
        shaders: new Set(submitted.map((part) => part.chunk.class.program)).size,
        looks: submitted.reduce((sum, part) => sum + part.looks.length, 0),
        aside,
        idle: dropped,
        waiting: [...classes.values()].reduce((sum, owner) => sum + owner.waiting.length, 0),
        materials: nextSlot - freeSlots.length,
        vertices,
        programs: {
          ready: live.filter((owner) => owner.ready.has(signatureFor(owner))).length,
          pending: live.filter(
            (owner) => owner.chunks.length && !owner.ready.has(signatureFor(owner))
          ).length,
          failed: [...classes.values()].flatMap((owner) => owner.failure ?? []),
        },
        signature: signatureText,
        hooks,
        refused,
        evicted: { ...evicted },
        front: front.status(),
        casters: casters.status(),
      };
    },
    dispose(): void {
      unsubscribe();
      canvas?.removeEventListener?.('webglcontextrestored', reset);
      installed = false;
      if (inner && renderer.render === render) renderer.render = inner;
      reset();
      casters.dispose();
      stage.geometry.dispose();
      stage.material.dispose();
    },
  };
}

export type DrawPack = ReturnType<typeof createDrawPack>;
