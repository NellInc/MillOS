import * as THREE from 'three';

/**
 * The shader half of `drawPack.ts`: how a program reads its per-object and
 * per-material values from two tables instead of from uniforms.
 *
 * Nothing here changes a formula. Three's own chunks still do the work, on
 * globals that carry the names of the uniforms they replace, filled on the
 * first line of `main()`:
 *   - `modelViewMatrix`, `modelMatrix`, `normalMatrix` (and, for instanced
 *     draws, `instanceMatrix`, `instanceColor`) in the vertex stage;
 *   - `fieldsOf` its kind in the fragment stage.
 * An edit that does not find its anchor returns null and the caller keeps the
 * ordinary draws. A half-edited shader must never reach the screen.
 */

/** Both tables are this wide, so a texel address is a mask and a shift. */
export const PACK_WIDTH = 1024;
/**
 * Texels per drawn object: model-view rows, model rows, normal-matrix columns. Beside the last:
 * its slot, whether it shows more than fronts and whether shadows fall on it; where its instance
 * rows start; and whether it is one object and not a set.
 */
export const RECORD_TEXELS = 9;
/** Texels reserved per material, a divisor of the width so no slot spans two rows. */
export const SLOT_TEXELS = 32;
/** Texels per instance: three matrix rows and a colour. */
export const INSTANCE_TEXELS = 4;
/**
 * Texels per caster (`casterPack.ts`): model-view rows, then where its instance rows start and
 * whether it is one object.
 */
export const CAST_TEXELS = 4;
/** Texels per instance there: a shadow asks for no colour. */
export const CAST_ROW_TEXELS = 3;
/** `millSurfaceRows` (worldSurface.ts) as it stands in a material slot. */
export const SURFACE_ROWS = 14;
/** First texel of the surface rows, after the four of plain material values. */
export const SURFACE_FIRST = 4;

type Field = readonly [type: string, name: string, size?: number];

/** Uniforms three uploads for every material (or object) and the table replaces. */
export const PACK_FIELDS: readonly Field[] = [
  ['vec3', 'diffuse'],
  ['float', 'opacity'],
  ['vec3', 'emissive'],
  ['float', 'roughness'],
  ['float', 'metalness'],
  ['float', 'envMapIntensity'],
  ['float', 'aoMapIntensity'],
  ['vec2', 'normalScale'],
  ['float', 'bumpScale'],
  ['bool', 'receiveShadow'],
];

/** The world surface's per-material uniforms outside `millSurfaceRows`. */
export const PACK_SURFACE_FIELDS: readonly Field[] = [
  ['vec4', 'millSurfaceRows', SURFACE_ROWS],
  ['vec4', 'uSurfRib'],
  ['vec4', 'uSurfAge'],
  ['vec4', 'uSurfAgeSpan'],
  ['float', 'uSurfWeatherWetness'],
];

/** What a material is to the tables: unlit, lit, or lit and finished by the world surface. */
export type PackKind = 'basic' | 'lit' | 'surface';
const BASIC_FIELDS = new Set(['diffuse', 'opacity', 'aoMapIntensity']);
/** The uniforms the table replaces in a program of this kind. */
export function fieldsOf(kind: PackKind): readonly Field[] {
  if (kind === 'surface') return [...PACK_FIELDS, ...PACK_SURFACE_FIELDS];
  return kind === 'lit' ? PACK_FIELDS : PACK_FIELDS.filter(([, name]) => BASIC_FIELDS.has(name));
}

const INCLUDE = /^[ \t]*#include +<([\w\d./]+)>/gm;
const MAIN = /void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/g;

/** Three's own include expansion: the uniforms to replace live inside its chunks. */
function expand(source: string): string {
  return source.replace(INCLUDE, (line, name: string) => {
    const chunk = (THREE.ShaderChunk as Record<string, string | undefined>)[name];
    return chunk === undefined ? line : expand(chunk);
  });
}

function loadFirst(source: string): string | null {
  if (source.match(MAIN)?.length !== 1) return null;
  return source.replace(MAIN, (open) => `${open}\n\tmillPackLoad();\n`);
}

const FETCH = /* glsl */ `
vec4 millPackAt( highp sampler2D rows, int k ) {
	return texelFetch( rows, ivec2( k & ${PACK_WIDTH - 1}, k >> ${Math.log2(PACK_WIDTH)} ), 0 );
}
`;
/** An affine matrix from its rows, which a `mat3x4` keeps as columns. */
const AFFINE = /* glsl */ `mat4 millAffine( mat3x4 r ) {
	return mat4( r[0].x, r[1].x, r[2].x, 0.0, r[0].y, r[1].y, r[2].y, 0.0,
		r[0].z, r[1].z, r[2].z, 0.0, r[0].w, r[1].w, r[2].w, 1.0 );
}
`;

/**
 * Where a vertex goes, to the last bit as in three's own program.
 *
 * A compiler may add up a matrix product in any order (Metal's does), and it picks one by
 * where the matrix comes from and what came before: not the same for a table as for a
 * uniform. One digit is enough to move an edge by a pixel. A `dot` is added up from its first
 * component to its last wherever it stands, so these write out the order three's gets: the
 * first matrix starts from its translation, those after it end with theirs.
 */
const PLACE = /* glsl */ `vec4 millFirst( mat3x4 r, vec4 p ) {
	vec4 v = vec4( 1.0, p.xyz );
	return vec4( dot( r[0].wxyz, v ), dot( r[1].wxyz, v ), dot( r[2].wxyz, v ), 1.0 );
}
vec4 millThen( mat3x4 r, vec4 p ) {
	return vec4( dot( r[0], p ), dot( r[1], p ), dot( r[2], p ), 1.0 );
}
vec4 millThrough( mat4 m, vec4 p ) {
	return vec4( dot( vec4( m[0].x, m[1].x, m[2].x, m[3].x ), p ), dot( vec4( m[0].y, m[1].y, m[2].y, m[3].y ), p ),
		dot( vec4( m[0].z, m[1].z, m[2].z, m[3].z ), p ), dot( vec4( m[0].w, m[1].w, m[2].w, m[3].w ), p ) );
}
mat4 millJoin( mat4 m, mat4 i ) {
	return mat4( millThrough( m, i[0] ), millThrough( m, i[1] ), millThrough( m, i[2] ), millThrough( m, i[3] ) );
}
vec3 millTurn( mat3 m, vec3 v ) {
	return vec3( dot( vec3( m[0].x, m[1].x, m[2].x ), v ), dot( vec3( m[0].y, m[1].y, m[2].y ), v ),
		dot( vec3( m[0].z, m[1].z, m[2].z ), v ) );
}
`;

/**
 * Three's lines that place a vertex, in those words: null unless each is there just once.
 * One object among sets has an identity for its instance matrix, and its own goes first
 * (`millOne`). A shadow has no use for the last four (`shaded`).
 */
function placesAsThree(source: string, instanced: boolean, shaded: boolean): string | null {
  const place = (name: string, matrix: string, rows: string): [string, string][] => {
    const [first, then] = instanced
      ? [`millOne ? ${rows} : millInstance`, `millThen( millOne ? millInstance : ${rows}`]
      : ['millInstance', `millFirst( ${rows}`];
    return [
      [`${name} = instanceMatrix * ${name};`, `${name} = millFirst( ${first}, ${name} );`],
      [`${name} = ${matrix} * ${name};`, `${name} = ${then}, ${name} );`],
    ];
  };
  const turn = (matrix: string): [string, string] => [
    `transformedNormal = ${matrix} * transformedNormal;`,
    `transformedNormal = millTurn( ${matrix}, transformedNormal );`,
  ];
  const lines = place('mvPosition', 'modelViewMatrix', 'millModelViewRows');
  lines.push([
    'gl_Position = projectionMatrix * mvPosition;',
    'gl_Position = millThrough( projectionMatrix, mvPosition );',
  ]);
  if (shaded)
    lines.push(
      ...place('worldPosition', 'modelMatrix', 'millModelRows'),
      turn('im'),
      turn('normalMatrix')
    );
  let text = source;
  for (const [theirs, ours] of lines) {
    if (text.split(theirs).length !== 2) return null;
    text = text.replace(theirs, ours);
  }
  // A hook may join the two matrices and use what comes of it.
  return text.replace(/= (\w+) \* instanceMatrix;/g, '= millJoin( $1, instanceMatrix );');
}

/** Whether a surface shows more than a front, asked by the app for one number. */
const SIDED =
  /^[ \t]*#if defined\( DOUBLE_SIDED \) \|\| defined\( FLIP_SIDED \) \|\| (.+)\n([ \t]*\w+ (\w+) = )(.+);\n[ \t]*#else\n[ \t]*\w+ \3 = (.+);\n[ \t]*#endif/gm;

/**
 * The shadow lookup asks that for how far off a surface to look (`shadowEdge.ts`). A folded
 * program has two sides whatever it draws, so there each draw brings its own answer.
 */
export function asksByDraw(source: string): string {
  return source.replace(SIDED, '#if $1\n$2$4;\n#else\n$2millSided ? $4 : $5;\n#endif');
}

/**
 * `gl_DrawID` picks the object's record. Its slot goes to the fragment stage as an
 * ordinary varying, equal at every vertex and rounded there: a `flat` one has some
 * drivers rewrite the index buffer of every sub-draw to move the provoking vertex. `USE_INSTANCING` is defined in the
 * body, after three's prefix, so the chunks take their instanced branches while
 * the prefix declares no instance attributes: a merged buffer has none.
 */
export function packVertexShader(
  source: string,
  instanced: boolean,
  tinted: boolean
): string | null {
  // A host that indexes by vertex or instance would read the merged buffer's.
  if (/gl_(?:VertexID|InstanceID|DrawID)\b/.test(source)) return null;
  const edited = placesAsThree(asksByDraw(expand(source)), instanced, true);
  const body = edited && loadFirst(edited);
  if (!body) return null;
  const head = /* glsl */ `
${instanced ? '#define USE_INSTANCING' : ''}
${tinted ? '#define USE_INSTANCING_COLOR' : ''}
uniform highp sampler2D millPackFrame;
${instanced ? 'uniform highp sampler2D millPackTable;\nmat4 instanceMatrix;\nmat3x4 millInstance;\nbool millOne;' : ''}
${tinted ? 'vec3 instanceColor;' : ''}
uniform highp int millPackFirst;
varying highp float millPackSlot;
bool millSided;
mat3x4 millModelViewRows;
mat3x4 millModelRows;
mat4 millModelView;
mat4 millModel;
mat3 millNormal;
#define modelViewMatrix millModelView
#define modelMatrix millModel
#define normalMatrix millNormal
${FETCH}${AFFINE}${PLACE}void millPackLoad() {
	int k = ( millPackFirst + gl_DrawID ) * ${RECORD_TEXELS};
	millModelViewRows = mat3x4( millPackAt( millPackFrame, k ),
		millPackAt( millPackFrame, k + 1 ), millPackAt( millPackFrame, k + 2 ) );
	millModelRows = mat3x4( millPackAt( millPackFrame, k + 3 ),
		millPackAt( millPackFrame, k + 4 ), millPackAt( millPackFrame, k + 5 ) );
	millModelView = millAffine( millModelViewRows );
	millModel = millAffine( millModelRows );
	vec4 a = millPackAt( millPackFrame, k + 6 );
	vec4 b = millPackAt( millPackFrame, k + 7 );
	vec4 c = millPackAt( millPackFrame, k + 8 );
	millNormal = mat3( a.xyz, b.xyz, c.xyz );
	millPackSlot = a.w;
	millSided = ( int( a.w ) & 2 ) == 2;
${
  instanced
    ? `	int j = int( b.w ) + gl_InstanceID * ${INSTANCE_TEXELS};
	millInstance = mat3x4( millPackAt( millPackTable, j ),
		millPackAt( millPackTable, j + 1 ), millPackAt( millPackTable, j + 2 ) );
	instanceMatrix = millAffine( millInstance );
	millOne = c.w > 0.5;`
    : ''
}
${tinted ? '	instanceColor = millPackAt( millPackTable, j + 3 ).rgb;' : ''}
}
`;
  return head + body;
}

/** The same for three's depth shader, which asks for no more than where things are. */
export function castVertexShader(source: string): string | null {
  const edited = placesAsThree(expand(source), true, false);
  const body = edited && loadFirst(edited);
  if (!body) return null;
  const head = /* glsl */ `
#define USE_INSTANCING
uniform highp sampler2D millCasts;
uniform highp sampler2D millCastRows;
uniform highp int millCastFirst;
mat3x4 millModelViewRows;
mat3x4 millInstance;
bool millOne;
mat4 millModelView;
mat4 instanceMatrix;
#define modelViewMatrix millModelView
${FETCH}${AFFINE}${PLACE}
void millPackLoad() {
	int k = ( millCastFirst + gl_DrawID ) * ${CAST_TEXELS};
	millModelViewRows = mat3x4( millPackAt( millCasts, k ),
		millPackAt( millCasts, k + 1 ), millPackAt( millCasts, k + 2 ) );
	millModelView = millAffine( millModelViewRows );
	vec4 a = millPackAt( millCasts, k + 3 );
	int j = int( a.x ) + gl_InstanceID * ${CAST_ROW_TEXELS};
	millInstance = mat3x4( millPackAt( millCastRows, j ),
		millPackAt( millCastRows, j + 1 ), millPackAt( millCastRows, j + 2 ) );
	instanceMatrix = millAffine( millInstance );
	millOne = a.y > 0.5;
}
`;
  return head + body;
}

const DECLARED =
  /^[ \t]*uniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+(\w+)\s*(?:\[\s*(\d+)\s*\])?\s*;/gm;

const AFTER = SURFACE_FIRST + SURFACE_ROWS;
/** Where each lies in its material's slot, or in the object's record. */
const READS: Record<string, string> = {
  diffuse: 'a.rgb',
  opacity: 'a.a',
  emissive: 'b.rgb',
  envMapIntensity: 'b.a',
  roughness: 'c.x',
  metalness: 'c.y',
  aoMapIntensity: 'c.z',
  uSurfWeatherWetness: 'c.w',
  normalScale: 'd.xy',
  bumpScale: 'd.z',
  receiveShadow: '( slot & 1 ) == 1',
  uSurfRib: `millPackAt( millPackTable, k + ${AFTER} )`,
  uSurfAge: `millPackAt( millPackTable, k + ${AFTER + 1} )`,
  uSurfAgeSpan: `millPackAt( millPackTable, k + ${AFTER + 2} )`,
};

/** `tinted`: coloured instances. */
export function packFragmentShader(source: string, kind: PackKind, tinted: boolean): string | null {
  const fields = fieldsOf(kind);
  // All in one pass: the text is long, and a pass for each took most of a frame.
  const found: string[] = [];
  const edited = asksByDraw(expand(source)).replace(DECLARED, (line, type, name, size) => {
    const ours = fields.some(
      (field) => field[1] === name && field[0] === type && field[2] === (size && Number(size))
    );
    if (ours) found.push(name);
    return ours ? '' : line;
  });
  if (found.length !== fields.length || new Set(found).size !== found.length) return null;
  const body = loadFirst(edited);
  if (!body) return null;
  const globals = fields.map(([type, name, size]) => `${type} ${name}${size ? `[${size}]` : ''};`);
  const loads = fields.flatMap(([, name]) => (READS[name] ? `	${name} = ${READS[name]};` : []));
  const head = /* glsl */ `
${tinted ? '#ifndef USE_COLOR\n#define USE_COLOR\n#endif' : ''}
uniform highp sampler2D millPackTable;
varying highp float millPackSlot;
bool millSided;
${globals.join('\n')}
${FETCH}
void millPackLoad() {
	int slot = int( millPackSlot + 0.5 );
	int k = ( slot >> 2 ) * ${SLOT_TEXELS};
	millSided = ( slot & 2 ) == 2;
	vec4 a = millPackAt( millPackTable, k );
	vec4 b = millPackAt( millPackTable, k + 1 );
	vec4 c = millPackAt( millPackTable, k + 2 );
	vec4 d = millPackAt( millPackTable, k + 3 );
${loads.join('\n')}
${
  kind === 'surface'
    ? `	for ( int i = 0; i < ${SURFACE_ROWS}; i ++ ) millSurfaceRows[ i ] = millPackAt( millPackTable, k + ${SURFACE_FIRST} + i );`
    : ''
}
}
`;
  return head + body;
}

/** Three rows of an affine matrix, as `millAffine` reads them. */
export function writeAffine(rows: Float32Array, at: number, e: ArrayLike<number>, from = 0): void {
  rows[at] = e[from];
  rows[at + 1] = e[from + 4];
  rows[at + 2] = e[from + 8];
  rows[at + 3] = e[from + 12];
  rows[at + 4] = e[from + 1];
  rows[at + 5] = e[from + 5];
  rows[at + 6] = e[from + 9];
  rows[at + 7] = e[from + 13];
  rows[at + 8] = e[from + 2];
  rows[at + 9] = e[from + 6];
  rows[at + 10] = e[from + 10];
  rows[at + 11] = e[from + 14];
}

export interface Block {
  start: number;
  size: number;
}

/** Contiguous texels for instance rows: first fit, neighbours joined on release. */
export function blockAllocator(start: number, size: number) {
  const free: Block[] = [{ start, size }];
  return {
    take(wanted: number): Block | null {
      const i = free.findIndex((block) => block.size >= wanted);
      if (i < 0) return null;
      const block = { start: free[i].start, size: wanted };
      free[i].start += wanted;
      free[i].size -= wanted;
      if (!free[i].size) free.splice(i, 1);
      return block;
    },
    give(block: Block): void {
      let i = free.findIndex((other) => other.start > block.start);
      if (i < 0) i = free.length;
      free.splice(i, 0, { ...block });
      for (const j of [i, i - 1]) {
        const a = free[j];
        const b = free[j + 1];
        if (!a || !b || a.start + a.size !== b.start) continue;
        a.size += b.size;
        free.splice(j + 1, 1);
      }
    },
  };
}

export type FloatTable = THREE.DataTexture & { image: { data: Float32Array } };

export function floatTable(rows: number): FloatTable {
  const texture = new THREE.DataTexture(
    new Float32Array(PACK_WIDTH * rows * 4),
    PACK_WIDTH,
    rows,
    THREE.RGBAFormat,
    THREE.FloatType
  );
  texture.colorSpace = THREE.NoColorSpace;
  return texture as FloatTable;
}

/** Have three send some texels of a table: in pieces, since a range may not run on into a new row. */
export function sendTexels(table: FloatTable, first: number, count: number): void {
  for (let at = first; at < first + count; ) {
    const end = Math.min(first + count, (Math.floor(at / PACK_WIDTH) + 1) * PACK_WIDTH);
    table.addUpdateRange(at * 4, (end - at) * 4);
    at = end;
  }
  table.needsUpdate = true;
}
