import { setFlagsFromString } from 'node:v8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import '../../test/appShaders';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { setVisualTerm } from '../../runtime/visualTerms';
import { applyCivicLampShadows, CIVIC_SHADOW_ATLAS } from '../../shaders/civicLampShadows';
import { rowSuffix } from '../../shaders/lampRows';
import { SHADOW_EDGE_NEAR } from '../../shaders/shadowEdge';
import {
  createRecordingGl,
  fetchAttribute,
  preprocessGlsl,
  type GlDraw,
  type GlProgram,
} from '../../test/recordingGl';
import { THREES_OWN } from '../../test/shaderBaseline';
import {
  applyWorldSurface,
  WORLD_SURFACE_PROFILES,
  type WorldSurfaceMaterial,
  type WorldSurfaceProfileName,
} from '../../utils/worldSurface';
import {
  createDrawPack,
  type DrawPack,
  dependsOnOrder,
  FOLDED,
  keepsPlace,
  materialKey,
  PROGRAM,
  readShape,
  refuseMaterial,
  tellsFolds,
} from './drawPack';
import {
  asksByDraw,
  blockAllocator,
  INSTANCE_TEXELS,
  PACK_FIELDS,
  PACK_SURFACE_FIELDS,
  packFragmentShader,
  packVertexShader,
  RECORD_TEXELS,
  SLOT_TEXELS,
  SURFACE_FIRST,
  SURFACE_ROWS,
  writeAffine,
} from './drawPackShader';
import { applyFinishStream } from './finishStream';
import { batchLightBlocks, installCasterCache, pageStaticMerge } from './passBatches';
import { reuseBeautyTransforms } from './transparencyTransforms';

// Whole scenes against three itself: seconds of work, and many times that on a busy machine.
vi.setConfig({ testTimeout: 300_000 });
/** Rounds of the random scene, two at least. Five and more are for after a change to the pack. */
const SPELLS = Number(process.env.DRAW_PACK_SPELLS ?? 2);

type Surface = NonNullable<WorldSurfaceMaterial['userData']['millosWorldSurface']>;
const surfaceUniforms = (m: T.Material) =>
  (m as unknown as WorldSurfaceMaterial).userData.millosWorldSurface as Surface;
const profiles = Object.keys(WORLD_SURFACE_PROFILES) as WorldSurfaceProfileName[];

function finished(profile: WorldSurfaceProfileName, parameters = {}): T.MeshStandardMaterial {
  return applyWorldSurface(new T.MeshStandardMaterial(parameters), profile);
}

const offset = (preset: keyof typeof POLYGON_OFFSET) => ({
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET[preset].factor,
  polygonOffsetUnits: POLYGON_OFFSET[preset].units,
});

/** What `StaticMeshBatch` gives a merged mesh: its finishes come with its vertices. */
function streamed(profile: WorldSurfaceProfileName, parameters = {}): T.MeshStandardMaterial {
  const material = finished(profile, { vertexColors: true, ...parameters });
  applyFinishStream(material);
  return material;
}

/** A shape carrying that stream. Every vertex differs, so a mix-up cannot pass. */
function withStream(geometry: T.BufferGeometry, next: () => number): T.BufferGeometry {
  const { count } = geometry.attributes.position;
  for (const [name, size] of [
    ['color', 3],
    ['millFinish', 2],
  ] as const)
    geometry.setAttribute(
      name,
      new T.Float32BufferAttribute(Array.from({ length: count * size }, next), size)
    );
  return geometry;
}

/** A material's shader as three hands it to the pack: hooks run, includes not yet expanded. */
function assembled(material: T.MeshStandardMaterial) {
  const shader = {
    vertexShader: T.ShaderLib.standard.vertexShader,
    fragmentShader: T.ShaderLib.standard.fragmentShader,
    uniforms: T.UniformsUtils.clone(T.ShaderLib.standard.uniforms),
  } as unknown as T.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, { xr: {}, info: { render: {} } } as unknown as T.WebGLRenderer);
  return shader;
}

// Every change at once: those that may come a little late have a test of their own.
setVisualTerm('drawTurns', 0);
afterEach(() => {
  setVisualTerm('drawPack', 0);
  setVisualTerm('drawGate', 1);
  setVisualTerm('drawPlace', 1);
  setVisualTerm('sceneFront', 1);
  setVisualTerm('drawTurns', 0);
  setVisualTerm('routeLightRows', 0);
  CIVIC_SHADOW_ATLAS.value = null;
});

describe('the shader edit', () => {
  const hosts = {
    plain: () => new T.MeshStandardMaterial(),
    surface: () => finished('painted'),
    civic: () => {
      CIVIC_SHADOW_ATLAS.value = new T.Texture();
      const material = finished('painted');
      applyCivicLampShadows(material);
      return material;
    },
    streamed: () => {
      CIVIC_SHADOW_ATLAS.value = new T.Texture();
      const material = streamed('painted');
      applyCivicLampShadows(material);
      return material;
    },
  };

  it.each(Object.entries(hosts))('loads every folded value from the tables (%s)', (name, host) => {
    const surface = name !== 'plain';
    const shader = assembled(host());
    const vertex = packVertexShader(shader.vertexShader, true, true);
    const fragment = packFragmentShader(shader.fragmentShader, surface ? 'surface' : 'lit', true);
    if (!vertex || !fragment) throw new Error('an anchor is missing');
    for (const source of [vertex, fragment]) {
      expect(source.match(/millPackLoad\(\);/g)).toHaveLength(1);
      expect(source).not.toMatch(/#include </);
      expect(source.includes('flat varying vec2 vMillFinish;')).toBe(name === 'streamed');
    }
    const { text } = preprocessGlsl(fragment);
    const fields = surface ? [...PACK_FIELDS, ...PACK_SURFACE_FIELDS] : PACK_FIELDS;
    for (const [type, field, size] of fields) {
      expect(text).not.toMatch(new RegExp(`uniform\\s+\\w*\\s*\\w+\\s+${field}\\b`));
      const global = `${type} ${field}${size ? `[${size}]` : ''};`;
      expect(text.split('\n').filter((line) => line === global)).toHaveLength(1);
    }
  });

  it('reads from one number a slot, whether it shows its back and whether shadows fall on it', () => {
    const { vertexShader, fragmentShader } = T.ShaderLib.standard;
    const vertex = packVertexShader(vertexShader, false, false) as string;
    const fragment = packFragmentShader(fragmentShader, 'lit', false) as string;
    for (const [slot, back, shaded] of [
      [0, 0, 1],
      [6, 1, 0],
      [2047, 1, 1],
    ]) {
      const w = slot * 4 + back * 2 + shaded;
      const read = (source: string, name: string) => {
        const value = new RegExp(`\\b${name} = (.+);`).exec(source)?.[1];
        return new Function('int', 'a', 'slot', `return ${value};`)(Math.trunc, { w }, w);
      };
      for (const source of [vertex, fragment]) expect(read(source, 'millSided')).toBe(back > 0);
      expect(read(fragment, 'receiveShadow')).toBe(shaded > 0);
      expect(read(fragment, 'int k')).toBe(slot * SLOT_TEXELS);
    }
  });

  it.each(Object.entries(hosts))('leaves a compiler no matrix product to order (%s)', (_, host) => {
    const { vertexShader } = assembled(host());
    for (const instanced of [true, false]) {
      const edited = packVertexShader(vertexShader, instanced, false) as string;
      const { text } = preprocessGlsl(`#define USE_SHADOWMAP\n${edited}`);
      const main = text.slice(text.search(/void\s+main\s*\(/));
      expect(main).toContain('gl_Position = millThrough( projectionMatrix, mvPosition );');
      expect(main.match(/ = mill(?:First|Then)\( /g)).toHaveLength(instanced ? 4 : 2);
      expect(main).not.toMatch(/\b(?:instance|model|modelView|projection|normal)Matrix \* \w/);
      expect(main).not.toMatch(/\* instanceMatrix\b|\bim \* /);
    }
  });

  it('places a vertex by the sums three gets, each in its order', () => {
    // The functions as they stand, given names for numbers: a `dot` says what it adds up.
    interface Vec {
      at: string[];
    }
    const vec = (...parts: (number | string | Vec)[]): Vec => {
      const at = parts.flatMap((part) => (typeof part === 'object' ? part.at : [`${part}`]));
      const pick = (key: string) => [...key].map((letter) => at['xyzw'.indexOf(letter)]);
      const get = (_: Vec, key: string) =>
        key === 'at' ? at : key.length > 1 ? vec(...pick(key)) : pick(key)[0];
      return new Proxy({ at }, { get: get as ProxyHandler<Vec>['get'] });
    };
    const mat4 = (...parts: (string | Vec)[]) => {
      const { at } = vec(...parts);
      return [0, 4, 8, 12].map((i) => vec(...at.slice(i, i + 4)));
    };
    const dot = (a: Vec, b: Vec) => a.at.map((name, i) => name + b.at[i]).join(' ');
    const source = packVertexShader(T.ShaderLib.standard.vertexShader, true, false) as string;
    // One object among sets goes by its own matrix first, as three has it.
    expect(source).toContain('millOne = c.w > 0.5;');
    for (const [name, rows] of [
      ['mvPosition', 'millModelViewRows'],
      ['worldPosition', 'millModelRows'],
    ]) {
      expect(source).toContain(`millFirst( millOne ? ${rows} : millInstance, ${name} );`);
      expect(source).toContain(`millThen( millOne ? millInstance : ${rows}, ${name} );`);
    }
    const body = source
      .slice(source.indexOf('mat4 millAffine('), source.indexOf('void millPackLoad('))
      .replace(
        /^(?:vec\d|mat4) (\w+)\( \w+ (\w+)(?:, \w+ (\w+))? \) \{/gm,
        (_, name, a, b) => `function ${name}(${a}${b ? `, ${b}` : ''}) {`
      )
      .replace('vec4 v =', 'const v =');
    const names = ['millAffine', 'millFirst', 'millThen', 'millThrough', 'millJoin', 'millTurn'];
    const mill: Record<string, (...all: unknown[]) => Vec | Vec[]> = new Function(
      ...['vec3', 'vec4', 'mat4', 'dot'],
      `${body}\nreturn { ${names} };`
    )(vec, vec, mat4, dot);
    const told = (from: Vec | Vec[]) => [from].flat().flatMap(({ at }) => at);

    const p = vec('x', 'y', 'z', '1');
    const rows = [vec('a', 'b', 'c', 'd'), vec('e', 'f', 'g', 'h'), vec('i', 'j', 'k', 'l')];
    const affine = mill.millAffine(rows);
    expect(told(affine)).toEqual([...'aei0bfj0cgk0dhl1']);
    // Three's first matrix meets a position whose last number is one, and starts from there.
    expect(told(mill.millFirst(rows, p))).toEqual([
      'd1 ax by cz',
      'h1 ex fy gz',
      'l1 ix jy kz',
      '1',
    ]);
    expect(told(mill.millThen(rows, p))).toEqual([
      'ax by cz d1',
      'ex fy gz h1',
      'ix jy kz l1',
      '1',
    ]);
    expect(told(mill.millThrough(affine, p))).toEqual([
      'ax by cz d1',
      'ex fy gz h1',
      'ix jy kz l1',
      '0x 0y 0z 11',
    ]);
    const joined = told(mill.millJoin(affine, mat4(...'mnopqrstuvwxyzAB')));
    expect(joined.slice(0, 5)).toEqual([
      'am bn co dp',
      'em fn go hp',
      'im jn ko lp',
      '0m 0n 0o 1p',
      'aq br cs dt',
    ]);
    expect(joined.slice(-2)).toEqual(['iy jz kA lB', '0y 0z 0A 1B']);
    const turned = mill.millTurn([vec(...'abc'), vec(...'def'), vec(...'ghi')], vec(...'xyz'));
    expect(told(turned)).toEqual(['ax dy gz', 'bx ey hz', 'cx fy iz']);
  });

  it('declines a shader it does not fully understand', () => {
    const { vertexShader, fragmentShader } = assembled(finished('painted'));
    const lights = T.ShaderChunk.lights_pars_begin;
    expect(packFragmentShader(fragmentShader, 'surface', false)).not.toBeNull();
    expect(
      packFragmentShader(fragmentShader.replace('uniform float roughness;', ''), 'surface', false)
    ).toBeNull();
    expect(
      packFragmentShader(`uniform float roughness;\n${fragmentShader}`, 'surface', false)
    ).toBeNull();
    expect(packVertexShader(`${vertexShader}\nint a() { return gl_VertexID; }`, false, false)).toBe(
      null
    );
    expect(packVertexShader(`${vertexShader}\nvoid main() {}`, false, false)).toBeNull();
    // Or one that places a vertex, or turns a normal, by lines of its own.
    for (const part of ['project_vertex', 'worldpos_vertex', 'defaultnormal_vertex']) {
      const include = `#include <${part}>`;
      expect(vertexShader).toContain(include);
      for (const own of ['gl_Position = vec4( 0.0 );', `${include}\n${include}`])
        expect(packVertexShader(vertexShader.replace(include, own), true, false)).toBeNull();
    }
    try {
      T.ShaderChunk.lights_pars_begin = lights.replace('uniform bool receiveShadow;', '');
      expect(packFragmentShader(fragmentShader, 'surface', false)).toBeNull();
    } finally {
      T.ShaderChunk.lights_pars_begin = lights;
    }
  });
});

describe('what folding hides', () => {
  /** Puts back a normal that its map broke: a blank map breaks none. */
  const MENDS =
    /^#if defined\( USE_NORMALMAP_TANGENTSPACE \) && !defined\( USE_TANGENT \)\n +if \(.+\) \{\n +normal = nonPerturbedNormal;\n +\}\n#endif$/m;
  const asked = (text: string) => tellsFolds(asksByDraw(text).replace(MENDS, ''));

  it('is all the app has the shader parts of three ask for', () => {
    const edited = { ...T.ShaderChunk };
    // A folded program answers three's own questions. It cannot answer one that is new here:
    // such an edit needs an answer for each draw, or a class of its own (`tellsFolds`).
    Object.assign(T.ShaderChunk, THREES_OWN);
    try {
      expect(asked(Object.values(edited).join('\n'))).toBeNull();
    } finally {
      Object.assign(T.ShaderChunk, edited);
    }
  });

  /** All of a set that one object has too: a matrix to join to its own, and that one moves nothing. */
  const JOINS =
    /^[ \t]*#ifdef USE_INSTANCING\n(?:[ \t]*(\w+) = \1 \* instanceMatrix;\n)+[ \t]*#endif$/gm;
  const OF_SETS = /\b(?:USE_INSTANCING|instanceMatrix|gl_InstanceID)\b/g;

  it('is all that the hooks known here ask for', () => {
    // Known by name, they fold unread while the game runs. So what they make is read here.
    CIVIC_SHADOW_ATLAS.value = new T.Texture();
    for (const profile of profiles)
      for (const make of [finished, streamed]) {
        const material = make(profile);
        expect(applyCivicLampShadows(material)).toBe(true);
        const { vertexShader, fragmentShader } = assembled(material);
        expect([profile, asked(vertexShader), asked(fragmentShader)]).toEqual([
          profile,
          null,
          null,
        ]);
        // One object goes as a set of one: a hook that asks for sets hears yes from it.
        expect(vertexShader.replace(JOINS, '')).not.toMatch(OF_SETS);
        // By these names a fragment would read what three gives the proxy.
        expect(fragmentShader).not.toMatch(/\b(?:model|modelView|normal)Matrix\b/);
      }
  });

  it('has only three ask whether there is a cut-off', () => {
    // A clear draw that has none goes by a program that has one. Leaves are no such draw.
    const leaves = /^.*\bMILLOS_SUN_BACKLIT\b.*$/gm;
    const asks = (text = '') => text.replace(leaves, '').match(/\bUSE_ALPHATEST\b/g)?.length ?? 0;
    for (const [name, text] of Object.entries(T.ShaderChunk))
      expect([name, asks(text)]).toEqual([name, asks(THREES_OWN[name])]);
    for (const profile of profiles) {
      const { fragmentShader } = assembled(finished(profile, { transparent: true }));
      expect([profile, asks(fragmentShader)]).toEqual([profile, 0]);
      expect(fragmentShader).not.toMatch(leaves);
    }
  });

  it('has no part of three ask for sets where three itself does not', () => {
    const asks = (text = '') => text.match(OF_SETS)?.length ?? 0;
    for (const [name, text] of Object.entries(T.ShaderChunk))
      expect([name, asks(text)]).toEqual([name, asks(THREES_OWN[name])]);
  });
});

describe('which draws may share a submission', () => {
  it('ignores what the tables carry and separates everything else', () => {
    const base = () => finished('painted', { map: null });
    const key = materialKey(base());
    const folded = base();
    folded.color.set('#123456');
    folded.emissive.set('#654321');
    Object.assign(folded, {
      opacity: 0.4,
      roughness: 0.11,
      metalness: 0.9,
      emissiveIntensity: 3,
      envMapIntensity: 2,
      aoMapIntensity: 0.2,
      bumpScale: 4,
      name: 'other',
      shadowSide: T.DoubleSide,
    });
    folded.normalScale.set(2, -1);
    folded.defines = { ...folded.defines, MILL_SEPARATE_SURFACE_FIELDS: '' };
    expect(materialKey(folded)).toBe(key);

    const texture = new T.Texture();
    const changes: Partial<T.MeshStandardMaterial>[] = [
      { map: texture },
      { normalMap: texture },
      { envMap: texture },
      { side: T.BackSide },
      { alphaTest: 0.5 },
      { flatShading: true },
      { vertexColors: true },
      { fog: false },
      { toneMapped: false },
      { dithering: true },
      { precision: 'mediump' },
      { polygonOffset: true },
      { defines: { STANDARD: '', EXTRA: 1 } },
    ];
    const keys = changes.map((change) => materialKey(Object.assign(base(), change)));
    expect(new Set([key, ...keys]).size).toBe(changes.length + 1);
    expect(materialKey(Object.assign(base(), offset('standard')))).not.toBe(
      materialKey(Object.assign(base(), offset('strong')))
    );
  });

  it('carries every value in which two surface profiles differ', () => {
    // A per-material uniform the slot does not hold splits the classes here
    // before it can ever be drawn with a neighbour's value.
    const made = profiles.map((name) => finished(name));
    // Macros of its own make another program of it.
    const programs = new Set(made.map(({ defines }) => JSON.stringify(defines)));
    expect(new Set(made.map((m) => materialKey(m))).size).toBe(programs.size);
    const own = finished('painted');
    Object.assign(surfaceUniforms(own), { uFuture: { value: 1 } });
    expect(materialKey(own)).not.toBe(materialKey(finished('painted')));
  });

  it('refuses a material whose draws are more than a program and its state', () => {
    class Reflector extends T.MeshStandardMaterial {}
    const watched = new T.MeshStandardMaterial();
    watched.onBeforeRender = () => {};
    expect(refuseMaterial(streamed('painted'))).toBeNull();
    expect(materialKey(streamed('painted'))).toBe(materialKey(streamed('metal')));
    expect(materialKey(streamed('painted'))).not.toBe(
      materialKey(finished('painted', { vertexColors: true }))
    );
    expect(refuseMaterial(finished('painted'))).toBeNull();
    expect(refuseMaterial(new T.MeshStandardMaterial())).toBeNull();
    expect(refuseMaterial(new Reflector())).toBe('type');
    expect(refuseMaterial(new T.MeshPhysicalMaterial())).toBe('type');
    expect(refuseMaterial(new T.MeshBasicMaterial())).toBeNull();
    expect(refuseMaterial(new T.MeshBasicMaterial({ envMap: new T.Texture() }))).toBe('state');
    expect(refuseMaterial(new T.MeshLambertMaterial())).toBe('type');
    expect(refuseMaterial(watched)).toBe('hook');
    const film = { transparent: true, depthWrite: false };
    expect(refuseMaterial(new T.MeshStandardMaterial(film))).toBeNull();
    for (const state of [
      { ...film, side: T.DoubleSide, forceSinglePass: true, normalMap: new T.Texture() },
      { ...film, side: T.DoubleSide },
      { depthWrite: false },
    ])
      expect(refuseMaterial(new T.MeshStandardMaterial(state))).toBeNull();
    for (const state of [
      { ...film, side: T.DoubleSide, normalMap: new T.Texture() },
      { ...film, side: T.DoubleSide, bumpMap: new T.Texture() },
      { visible: false },
      { colorWrite: false },
      { stencilWrite: true },
      { alphaHash: true },
      { wireframe: true },
      { blending: T.AdditiveBlending },
      { depthFunc: T.EqualDepth },
      { displacementMap: new T.Texture() },
      { clippingPlanes: [new T.Plane()] },
    ])
      expect(refuseMaterial(new T.MeshStandardMaterial(state))).toBe('state');
  });

  it('folds a hook only if nothing it made could tell', () => {
    const when = (asked: string, body = 'x = 1.0;') => `#${asked}\n  ${body}\n#endif\n`;
    for (const source of [
      'x *= vColor.r; x *= faceDirection;',
      when('ifdef USE_FOG'),
      when('ifdef USE_INSTANCING'),
      when('if defined( USE_BUMPMAP ) || defined( USE_UV1 )'),
      // Scaled by what is one for those that have none of it.
      when('ifdef DOUBLE_SIDED', 'normal *= faceDirection;'),
      when('if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )', 'own.rgb *= vColor.rgb;'),
      // Three's own part, written out where it would have been included.
      `${T.ShaderChunk.map_fragment}\n${when('ifdef USE_FOG', T.ShaderChunk.alphamap_fragment)}`,
    ])
      expect(tellsFolds(source)).toBeNull();
    for (const source of [
      when('ifdef USE_MAP'),
      when('ifndef USE_NORMALMAP_TANGENTSPACE'),
      when('if defined( USE_FOG ) && ! defined( USE_AOMAP )'),
      `#ifdef USE_FOG\n#elif defined( USE_ALPHAMAP )\n#endif`,
      when('ifdef USE_INSTANCING_COLOR'),
      when('ifdef FLIP_SIDED', 'normal = - normal;'),
      when('ifdef DOUBLE_SIDED', 'x *= 2.0;'),
      when('if defined( DOUBLE_SIDED ) && defined( USE_MAP )', 'normal *= faceDirection;'),
      when('ifdef DOUBLE_SIDED', 'x *= vColor;'),
      when('ifdef DOUBLE_SIDED', 'x *= faceDirection;\n  y *= vColor;'),
      when('ifdef USE_COLOR', 'x += vColor;'),
      // Three's own question, with another answer to it, and one that ends what never began.
      when('ifdef USE_MAP', T.ShaderChunk.map_fragment.replace('*=', '+=')),
      '#endif',
    ])
      expect(tellsFolds(source)).toMatch(/^#/);
  });

  it('knows a draw whose result depends on the ones before it', () => {
    const depends = (state: T.MaterialParameters) =>
      dependsOnOrder(new T.MeshBasicMaterial(state as T.MeshBasicMaterialParameters));
    for (const state of [
      { depthWrite: false },
      { depthTest: false },
      { colorWrite: false },
      { depthFunc: T.AlwaysDepth },
      { blending: T.AdditiveBlending },
      { stencilWrite: true },
      { stencilWrite: true, depthWrite: false, colorWrite: false },
    ])
      expect(depends(state)).toBe(true);
    expect(depends({})).toBe(false);
    expect(depends({ blending: T.NoBlending })).toBe(false);
    // The shadow stand-ins: neither depth nor colour.
    expect(depends({ depthWrite: false, colorWrite: false })).toBe(false);
  });

  it('reads the drawn range of a geometry, or says why not', () => {
    const box = new T.BoxGeometry();
    expect(readShape(box)).toMatchObject({ start: 0, count: 36 });
    box.setDrawRange(6, 12);
    expect(readShape(box)).toMatchObject({ start: 6, count: 12 });
    box.setDrawRange(30, 100);
    expect(readShape(box)).toMatchObject({ start: 30, count: 6 });
    box.setDrawRange(0, 0);
    expect(readShape(box)).toBe('empty');
    expect(readShape(new T.BoxGeometry())).toMatchObject({ large: false });
    expect(readShape(new T.PlaneGeometry(1, 1, 99, 99))).toMatchObject({ large: true });
    expect(readShape(new T.BoxGeometry().deleteAttribute('position'))).toBe('layout');
    expect(readShape(new T.InstancedBufferGeometry().copy(new T.BoxGeometry() as never))).toBe(
      'instanced geometry'
    );
    // Of the last vertex in a shared buffer its gap may be missing, and no number.
    const shared = laced(box);
    const { data } = shared.attributes.uv as T.InterleavedBufferAttribute;
    const { array } = data;
    for (const [missing, names] of [
      [1, 3],
      [2, 2],
    ]) {
      data.array = array.subarray(0, array.length - missing);
      expect((readShape(shared) as { lanes: unknown[] }).lanes).toHaveLength(names);
    }
  });

  it('trusts an outline only when no shader can move it', () => {
    const hooked = new T.MeshBasicMaterial();
    hooked.onBeforeCompile = () => {};
    const civic = new T.MeshStandardMaterial();
    applyCivicLampShadows(civic);
    for (const m of [
      new T.MeshBasicMaterial(),
      new T.MeshPhysicalMaterial(),
      finished('metal'),
      streamed('painted'),
      civic,
    ])
      expect(keepsPlace(m)).toBe(true);
    for (const m of [
      hooked,
      new T.ShaderMaterial(),
      new T.PointsMaterial(),
      new T.MeshStandardMaterial({ displacementMap: new T.Texture() }),
    ])
      expect(keepsPlace(m)).toBe(false);
  });
});

describe('the tables', () => {
  it('stores the three rows an affine matrix needs', () => {
    const m = new T.Matrix4().compose(
      new T.Vector3(1, 2, 3),
      new T.Quaternion().setFromEuler(new T.Euler(0.3, 0.5, 0.7)),
      new T.Vector3(2, 3, 4)
    );
    const rows = new Float32Array(16);
    writeAffine(rows, 2, m.elements);
    const v = new T.Vector3(0.4, -0.2, 0.9);
    const row = (r: number) =>
      rows[2 + r * 4] * v.x + rows[3 + r * 4] * v.y + rows[4 + r * 4] * v.z + rows[5 + r * 4];
    const [x, y, z] = v.clone().applyMatrix4(m).toArray();
    expect(row(0)).toBeCloseTo(x, 5);
    expect(row(1)).toBeCloseTo(y, 5);
    expect(row(2)).toBeCloseTo(z, 5);
  });

  it('hands out instance rows and joins them again', () => {
    const blocks = blockAllocator(100, 60);
    const [a, b, c] = [20, 20, 20].map((size) => blocks.take(size));
    expect([a, b, c].map((block) => block?.start)).toEqual([100, 120, 140]);
    expect(blocks.take(1)).toBeNull();
    if (!a || !b || !c) throw new Error('unreachable');
    blocks.give(a);
    blocks.give(c);
    expect(blocks.take(21)).toBeNull();
    blocks.give(b);
    expect(blocks.take(60)).toEqual({ start: 100, size: 60 });
  });
});

// --- Against three itself --------------------------------------------------

/** Values that count only where there is such a map. */
const CONDITIONAL: Record<string, string> = {
  envMapIntensity: 'envMap',
  aoMapIntensity: 'aoMap',
  normalScale: 'normalMap',
  bumpScale: 'bumpMap',
};
/** Uniforms three sets for a packed draw as for any other. */
const SHARED = ['alphaTest', 'envMapRotation', 'fogColor', 'fogNear', 'fogFar'];
/** Uniforms that `describeDraw` compares by name, or that are no material's. */
const KNOWN_UNIFORMS = new Set([
  ...Object.keys(T.ShaderLib.physical.uniforms),
  ...Object.keys(T.ShaderLib.basic.uniforms),
  ...PACK_FIELDS.map(([, name]) => name),
  ...PACK_SURFACE_FIELDS.map(([, name]) => name),
  ...['modelMatrix', 'modelViewMatrix', 'normalMatrix', 'projectionMatrix', 'viewMatrix'],
  ...['millPackFrame', 'millPackTable', 'millPackFirst'],
]);
/** Three calls a program's map by this name, and in capitals in its macros. */
const MAPS = [
  'map',
  'normalMap',
  'roughnessMap',
  'aoMap',
  'bumpMap',
  'metalnessMap',
  'emissiveMap',
  'alphaMap',
  'lightMap',
];
/**
 * What a folded program has whether or not its draw has any use for it. `describeDraw`
 * says what the draw makes of each instead: the same, if it reads nothing by it.
 */
const FOLDS = new RegExp(
  `^(?:USE_(?:${MAPS.join('|').toUpperCase()}|NORMALMAP_TANGENTSPACE|COLOR|COLOR_ALPHA|UV\\d|INSTANCING|INSTANCING_COLOR|ALPHATEST)|DOUBLE_SIDED|FLIP_SIDED)$`
);
/** An attribute, as long as the shader has it. One that is not there reads as 0, 0, 0, 1. */
const LENGTHS: Record<string, number> = {
  position: 3,
  normal: 3,
  uv: 2,
  uv1: 2,
  uv2: 2,
  uv3: 2,
  color: 4,
  millFinish: 2,
  ownGlow: 1,
};
function readAttribute(draw: GlDraw, name: string, vertex: number): number[] {
  const found = fetchAttribute(draw, name, vertex) ?? [];
  const length = LENGTHS[name];
  if (!length) throw new Error(`no length for ${name}`);
  return Array.from({ length }, (_, i) => found[i] ?? (i === 3 ? 1 : 0));
}

/** Where a sampler finds its texture, by its type. */
const TARGETS: Record<number, string> = { 0x8b5e: 'TEXTURE_2D', 0x8b60: 'TEXTURE_CUBE_MAP' };

const float = new Float32Array(1);
const bits = new Uint32Array(float.buffer);
/** Order-sensitive digest of values as the GPU would hold them. */
function digest(values: ArrayLike<number>): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < values.length; i++) {
    float[0] = values[i] || 0;
    h = Math.imul(h ^ bits[0], 0x01000193);
  }
  return (h >>> 0).toString(36);
}
const plain = (values: ArrayLike<number>) => Array.from(values, (v) => Math.fround(v)).join(',');

const digests = new Map<string, string>();
/**
 * Vertices in submission order, remembered while the buffers behind them hold still. An
 * attribute that is one throughout is left at that: so is a colour that nobody gave.
 */
function digestVertices(draw: GlDraw, names: string[]): string {
  const stamps = names.map((name) => {
    const { buffer, offset } = draw.pointers[draw.program.attributes.get(name) ?? -1] ?? {};
    return `${buffer?.stamp}+${offset}`;
  });
  const key = [draw.elements?.stamp, draw.first, draw.count, ...names, ...stamps].join();
  let text = digests.get(key);
  if (text) return text;
  const values: number[] = [];
  for (let i = draw.first; i < draw.first + draw.count; i++) {
    const vertex = draw.elements?.data ? draw.elements.data[i] : i;
    for (const name of names) values.push(...readAttribute(draw, name, vertex));
  }
  digests.set(key, (text = values.every((v) => v === 1) ? 'ones' : digest(values)));
  return text;
}

interface Traits {
  /** The features and light counts a program was compiled for. */
  variant: string;
  /** What share of its offsets it looks a shadow up with. */
  share: string;
  treated: boolean;
  instanced: boolean;
  tinted: boolean;
}
const traits = new WeakMap<GlProgram, Traits>();
/** What the text of a program tells, read once. */
function traitsOf(program: GlProgram): Traits {
  let known = traits.get(program);
  if (!known) {
    const arrays = program.fragment.match(/\buniform \w+ \w+\[ \d+ \]/g) ?? [];
    const own = [...program.defines].filter((name) => !FOLDS.test(name));
    known = {
      variant: own.sort().join() + arrays.join().replace(/uniform /g, ''),
      share:
        /\bfloat shdShare = (.+);/
          .exec(preprocessGlsl(program.vertex).text)?.[1]
          .replace(/\s/g, '') ?? 'none',
      treated: /\bsurfFbm\b/.test(program.fragment),
      instanced: /^\s*#define USE_INSTANCING$/m.test(program.vertex),
      tinted: /^\s*#define USE_INSTANCING_COLOR$/m.test(program.vertex),
    };
    traits.set(program, known);
  }
  return known;
}

interface Drawn {
  /** Everything the submission would read. The same draw reads the same either way. */
  text: string;
  packed: boolean;
  /** Mixed with what lies under it. */
  blended: boolean;
  /** Whether what it shows depends on the draws before it: blended, or it writes no depth. */
  bound: boolean;
  /** Left, right, bottom and top of its own vertices, or null when some lie behind the eye. */
  edges: () => Edges | null;
}
type Edges = [number, number, number, number];

const corners = new Map<string, number[]>();
/** The positions a draw reads, remembered like their digest. */
function positionsOf(draw: GlDraw): number[] {
  const { buffer, offset } = draw.pointers[draw.program.attributes.get('position') ?? -1] ?? {};
  const key = [draw.elements?.stamp, draw.first, draw.count, buffer?.stamp, offset].join();
  let values = corners.get(key);
  if (values) return values;
  values = [];
  for (let i = draw.first; i < draw.first + draw.count; i++)
    values.push(
      ...(fetchAttribute(draw, 'position', draw.elements?.data ? draw.elements.data[i] : i) ?? [])
    );
  corners.set(key, values);
  return values;
}

const outlines = new Map<string, Edges | null>();
/**
 * Row by row, as the tables hold them. `copies` is one such matrix per instance. Worked out
 * when someone asks, once for all draws of the same thing in the same place.
 */
function edgesOf(draw: GlDraw, view: number[], copies: number[][]): Drawn['edges'] {
  const at = positionsOf(draw);
  const projection = draw.program.values.get('projectionMatrix') as number[];
  let edges: Edges | null | undefined;
  return () => {
    if (edges !== undefined) return edges;
    const key = [digest(at), at.length, view, copies, projection].join('|');
    edges = outlines.get(key);
    if (edges === undefined) outlines.set(key, (edges = outline(at, projection, view, copies)));
    return edges;
  };
}
function outline(at: number[], projection: number[], view: number[], copies: number[][]) {
  const project = new T.Matrix4().fromArray(projection);
  const affine = (m: number[]) => new T.Matrix4().set(...([...m, 0, 0, 0, 1] as never as Rows));
  const edges: Edges = [Infinity, -Infinity, Infinity, -Infinity];
  for (const copy of copies) {
    const m = project.clone().multiply(affine(view)).multiply(affine(copy)).elements;
    for (let i = 0; i < at.length; i += 3) {
      const x = at[i];
      const y = at[i + 1];
      const z = at[i + 2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (!(w > 0)) return null;
      const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
      const v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
      edges[0] = Math.min(edges[0], u);
      edges[1] = Math.max(edges[1], u);
      edges[2] = Math.min(edges[2], v);
      edges[3] = Math.max(edges[3], v);
    }
  }
  return edges;
}
type Rows = Parameters<T.Matrix4['set']>;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function describeDraw(draw: GlDraw, gl: ReturnType<typeof createRecordingGl>): Drawn {
  const { program } = draw;
  const { variant, share, treated, instanced, tinted } = traitsOf(program);
  const packed = program.uniforms.has('millPackFrame');
  if (packed !== draw.drawId >= 0) throw new Error('a packed program and an ordinary draw met');
  const seen: Record<string, string> = { state: gl.rasterState(), variant };
  let view: number[] = [];
  const frame = packed ? gl.sampled(program, 'millPackFrame')?.texels : null;
  const table = packed ? gl.sampled(program, 'millPackTable')?.texels : null;
  const value = (name: string) => [program.values.get(name) ?? 'unset'].flat() as number[];

  const record =
    ((program.values.get('millPackFirst') as number) + draw.drawId) * RECORD_TEXELS * 4;
  const rows = new Float32Array(12);
  let turn: number[];
  if (frame && table) {
    view = [...frame.subarray(record, record + 12)];
    seen.modelView = plain(view);
    seen.model = plain(frame.subarray(record + 12, record + 24));
    turn = [0, 4, 8].flatMap((i) => [...frame.subarray(record + 24 + i, record + 27 + i)]);
  } else {
    writeAffine(rows, 0, value('modelViewMatrix'));
    view = [...rows];
    seen.modelView = plain(rows);
    writeAffine(rows, 0, value('modelMatrix'));
    seen.model = plain(rows);
    turn = value('normalMatrix');
  }
  // All that this macro does is to turn the normals over.
  seen.normal = plain(program.defines.has('FLIP_SIDED') ? turn.map((v) => -v) : turn);

  const sided = frame !== null && frame !== undefined && (frame[record + 27] & 2) > 0;
  // A folded one asks of each draw whether it shows more than a front.
  seen.share = share.replace(/^millSided\?([^:]+):(.+)$/, sided ? '$1' : '$2');

  // Material values, by the name the shader knows them under.
  const slot = frame ? (frame[record + 27] >> 2) * SLOT_TEXELS * 4 : 0;
  const at = (texel: number, from: number, n: number) => {
    const first = slot + texel * 4 + from;
    return table ? table.subarray(first, first + n) : [];
  };
  const held: Record<string, () => ArrayLike<number>> = {
    diffuse: () => at(0, 0, 3),
    opacity: () => at(0, 3, 1),
    emissive: () => at(1, 0, 3),
    envMapIntensity: () => at(1, 3, 1),
    roughness: () => at(2, 0, 1),
    metalness: () => at(2, 1, 1),
    aoMapIntensity: () => at(2, 2, 1),
    uSurfWeatherWetness: () => at(2, 3, 1),
    normalScale: () => at(3, 0, 2),
    bumpScale: () => at(3, 2, 1),
    receiveShadow: () => [frame ? frame[record + 27] & 1 : 0],
    millSurfaceRows: () => at(SURFACE_FIRST, 0, SURFACE_ROWS * 4),
    uSurfRib: () => at(SURFACE_FIRST + SURFACE_ROWS, 0, 4),
    uSurfAge: () => at(SURFACE_FIRST + SURFACE_ROWS + 1, 0, 4),
    uSurfAgeSpan: () => at(SURFACE_FIRST + SURFACE_ROWS + 2, 0, 4),
  };
  const texel = (name: string, target?: string) => {
    const sampled = gl.sampled(program, name, target);
    return `${sampled?.width}x${sampled?.height}#${sampled?.id}`;
  };
  const lit = program.defines.has('STANDARD');
  if (program.defines.has('USE_ENVMAP')) seen.envMap = texel('envMap');
  for (const name of MAPS) {
    const macro = name.toUpperCase();
    if (!program.defines.has(`USE_${macro}`)) continue;
    const where = value(`${name}Transform`);
    const { width, height, corner } = gl.sampled(program, name) ?? {};
    if (packed && width === 1 && height === 1) {
      const blank = name === 'normalMap' ? [0x3800, 0x3800, 0x3c00, 0x3c00] : Array(4).fill(255);
      if (`${corner}` !== `${blank}` || (name === 'normalMap' && where.some((v) => v !== 0)))
        throw new Error(`a blank ${name} that would show`);
      continue;
    }
    const uv = new RegExp(`#define ${macro}_UV (\\w+)`).exec(program.vertex)?.[1] as string;
    seen[name] = `${texel(name)}:${plain(where)}:${digestVertices(draw, [uv])}`;
  }
  const fields = !lit ? PACK_FIELDS.slice(0, 2) : PACK_FIELDS;
  for (const [, name] of treated ? [...fields, ...PACK_SURFACE_FIELDS] : fields) {
    if (CONDITIONAL[name] && !seen[CONDITIONAL[name]]) continue;
    seen[name] = plain(packed ? held[name]() : value(name));
  }
  for (const name of SHARED) if (program.uniforms.has(name)) seen[name] = plain(value(name));
  // Nothing is less than none. Where it softens an edge instead, none is a cut-off like any other.
  if (seen.alphaTest === '0' && !program.defines.has('ALPHA_TO_COVERAGE')) delete seen.alphaTest;
  // What hooks gave it, each under its own name.
  for (const name of [...program.uniforms.keys()]
    .filter((name) => !KNOWN_UNIFORMS.has(name))
    .sort()) {
    const target = TARGETS[program.uniforms.get(name)?.type ?? 0];
    seen[name] = target ? texel(name, target) : plain(value(name));
  }

  // Its layouts are told with the maps that read them.
  const attributes = [...program.attributes.keys()].filter(
    (name) => !/^(?:instance\w+|uv\d?|color)$/.test(name)
  );
  seen.vertices = `${draw.count}:${attributes.sort()}:${digestVertices(draw, attributes)}`;
  seen.colours = program.attributes.has('color') ? digestVertices(draw, ['color']) : 'ones';
  const cull = !/^(?:coverage )?none /.test(seen.state);
  seen.sides = cull ? 'one' : program.defines.has('DOUBLE_SIDED') ? 'both' : 'not told apart';

  const instances: number[] = [];
  const copies: number[][] = [];
  // One object by itself is as a set of one, in its place and white.
  const white = [1, 1, 1];
  if (!instanced) instances.push(...IDENTITY, ...white);
  for (let i = 0; instanced && i < draw.instances; i++) {
    if (frame && table) {
      const first = (frame[record + 31] + i * INSTANCE_TEXELS) * 4;
      copies.push([...table.subarray(first, first + 12)]);
      instances.push(...copies[i]);
      instances.push(...(tinted ? table.subarray(first + 12, first + 15) : white));
      continue;
    }
    writeAffine(
      rows,
      0,
      [0, 1, 2, 3].flatMap((column) => fetchAttribute(draw, 'instanceMatrix', i, column) ?? [])
    );
    copies.push([...rows]);
    instances.push(...rows);
    instances.push(...((tinted && fetchAttribute(draw, 'instanceColor', i)) || white));
  }
  seen.instances = `${instances.length / 15}:${digest(instances)}`;
  // Whose matrix comes first, for one object by itself and for a set.
  const one = packed && instanced ? frame?.[record + 35] === 1 : !instanced;
  seen.first = one ? 'its own' : 'the set';
  const text = Object.entries(seen)
    .map(([name, value]) => `${name}=${value}`)
    .join(' ');
  const blended = / true (?:no-)?depth$/.test(seen.state);
  const bound = blended || / no-depth$/.test(seen.state);
  const edges = edgesOf(draw, view, instanced ? copies : [IDENTITY]);
  return { text, packed, blended, bound, edges };
}

/** The same on whatever recorder: a texture is told by its size there, not its number. */
const anywhere = (text: string) => text.replace(/#\d+/g, '');

/** Three numbers its materials, and leaves that out of their type. */
const idOf = ({ material }: { material: unknown }) => (material as { id: number }).id;
/** The opaque list as three drew it: draws of its own, and submissions of the pack. */
function turnsOf(renderer: T.WebGLRenderer, scene: T.Scene, pack: DrawPack) {
  const members = new Map(pack.parts().map(({ id, objects }) => [id, objects]));
  const meshes = new Map<number, T.Mesh>();
  scene.traverse((object) => void meshes.set(object.id, object as T.Mesh));
  return renderer.renderLists.get(scene, 0).opaque.map((item) => {
    const all = members.get(item.id)?.map((id) => meshes.get(id) as T.Mesh);
    return {
      /** The numbers of the materials in it. */
      numbers: all?.map(idOf) ?? [idOf(item)],
      order: (all ? all[0] : item.object).renderOrder,
      single: !all,
      /** Whether it was given a place by those: not so in a frame that gives something back. */
      placed: !Number.isInteger(item.renderOrder),
    };
  });
}

/** No draw of three's own before a submission that it has before some of that. */
function standsInTime(turns: ReturnType<typeof turnsOf>): void {
  const latest = new Map<number, number>();
  for (const { numbers, order, single } of turns) {
    const last = latest.get(order) ?? 0;
    if (single) latest.set(order, Math.max(last, numbers[0]));
    else expect(last).toBeLessThanOrEqual(Math.min(...numbers));
  }
}

/** What was drawn, in its order. */
const told = ({ order }: { order: Drawn[] }) => order.map(({ text }) => text);

function touch(one: Drawn, other: Drawn): boolean {
  const [a, b] = [one.edges(), other.edges()];
  return !a || !b || !(a[0] > b[1] || a[1] < b[0] || a[2] > b[3] || a[3] < b[2]);
}

const numbers = new Map<string, number>();
/** The same number for the same text: they are compared many times over. */
function numberOf({ text }: Drawn): number {
  const number = numbers.get(text) ?? numbers.size;
  numbers.set(text, number);
  return number;
}

/**
 * Each draw whose result depends on the ones before it, with those it may share a pixel
 * with. Everything solid comes before anything blended.
 */
function beneath<Name extends string | number>(order: Drawn[], name: (draw: Drawn) => Name) {
  const names = order.map(name);
  const found = order.flatMap((draw, i) => {
    if (!draw.bound) return [];
    const under = names.slice(0, i).filter((_, j) => {
      const other = order[j];
      return (draw.blended && !other.blended) || touch(draw, other);
    });
    return [`${names[i]} OVER ${under.sort().join('\n')}`];
  });
  return found.sort();
}

/** No paint under a surface it was drawn over. Told in full where it is not so. */
function sameBeneath(one: Drawn[], other: Drawn[]): void {
  if (beneath(one, numberOf).join() === beneath(other, numberOf).join()) return;
  expect(beneath(one, ({ text }) => text)).toEqual(beneath(other, ({ text }) => text));
}

function createStage(options: Parameters<typeof createRecordingGl>[0] = {}) {
  let taken: Drawn[] | null = null;
  let submissions = 0;
  const gl = createRecordingGl({
    ...options,
    onDraw(draw) {
      options.onDraw?.(draw);
      if (!taken || !draw.count) return;
      if (draw.drawId <= 0) submissions++;
      taken.push(describeDraw(draw, gl));
    },
  });
  const renderer = new T.WebGLRenderer({ canvas: gl.canvas, context: gl.context });
  // Until it is told a size three calls its viewport one pixel high and none wide.
  renderer.setSize(640, 360, false);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  camera.position.set(0, 6, 40);
  const pack = createDrawPack(renderer, scene, () => true);
  const draw = () => {
    const order: Drawn[] = (taken = []);
    submissions = 0;
    renderer.render(scene, camera);
    taken = null;
    return { draws: order.map(({ text }) => text).sort(), order, submissions };
  };
  return {
    gl,
    renderer,
    scene,
    camera,
    pack,
    draw,
    /** One frame with the pack, then the same instant without it. */
    compare() {
      setVisualTerm('drawPack', 1);
      pack.update(camera);
      const packed = draw();
      const turns = turnsOf(renderer, scene, pack);
      setVisualTerm('drawPack', 0);
      const plain = draw();
      return { packed, plain, turns };
    },
    /** Frames with the pack on, until nothing is left to build. */
    settle(frames = 160): void {
      setVisualTerm('drawPack', 1);
      for (let i = 0; i < frames; i++) {
        pack.update(camera);
        renderer.render(scene, camera);
      }
    },
  };
}
type Stage = ReturnType<typeof createStage>;

function seeded(seed: number) {
  let s = seed >>> 0;
  const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  return {
    next,
    range: (a: number, b: number) => a + (b - a) * next(),
    pick: <V>(from: readonly V[]): V => from[Math.floor(next() * from.length)],
  };
}

const texture = (width = 2) => {
  const t = new T.DataTexture(new Uint8Array(width * 8).fill(200), width, 2);
  t.needsUpdate = true;
  return t;
};

const environmentMap = (size = 16) => {
  const t = new T.DataTexture(new Uint8Array(4 * size * size), size, size);
  t.mapping = T.CubeUVReflectionMapping;
  t.needsUpdate = true;
  return t;
};

/** The one uniform that all of the next share. */
const clock = { value: 1 };
let strangersMet = 0;
/** A material under a hook of no one's here, with uniforms of every kind and all its own. */
function strange(next: () => number, parameters: T.MeshStandardMaterialParameters = {}) {
  const material = new T.MeshStandardMaterial(parameters);
  const gifts = {
    uOwnSpan: { value: next() },
    uOwnTint: { value: new T.Color(next(), next(), next()) },
    uOwnTurn: { value: new T.Matrix3().makeRotation(next()) },
    uOwnRows: { value: [new T.Vector3(next()), new T.Vector3(0, next())] },
    uOwnSteps: { value: new Float32Array([next(), next()]) },
    uOwnMap: { value: texture(2 + Math.floor(next() * 6)) as T.Texture | null },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, gifts, { uClock: clock });
    shader.vertexShader = `attribute float ownGlow;
      uniform float uOwnSpan;
      varying float vOwnGlow;
      ${shader.vertexShader.replace('#include <begin_vertex>', '$&\nvOwnGlow = ownGlow * uOwnSpan;')}`;
    shader.fragmentShader = `uniform vec3 uOwnTint;
      uniform mat3 uOwnTurn;
      uniform vec3 uOwnRows[ 2 ];
      uniform float uOwnSteps[ 2 ];
      uniform sampler2D uOwnMap;
      uniform float uClock;
      varying float vOwnGlow;
      ${shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `$&
        totalEmissiveRadiance += vOwnGlow * uClock * uOwnTint * ( uOwnTurn * uOwnRows[ 1 ] ) *
          texture2D( uOwnMap, vec2( uOwnSteps[ 0 ], uOwnSteps[ 1 ] ) ).rgb;`
      )}`;
  };
  // Three keeps a program for each name, though they make the same of its shader.
  const name = strangersMet++ % 3 ? 'strange' : 'stranger';
  material.customProgramCacheKey = () => name;
  return { material, gifts };
}

/** What only such a hook reads of a shape, and a second layout for its maps. */
function withOwn(geometry: T.BufferGeometry, next: () => number): T.BufferGeometry {
  const { count } = geometry.attributes.position;
  for (const [name, size] of [
    ['ownGlow', 1],
    ['uv1', 2],
  ] as const)
    geometry.setAttribute(
      name,
      new T.Float32BufferAttribute(Array.from({ length: count * size }, next), size)
    );
  return geometry;
}

/**
 * A shape as many model files have it: all it is made of in one buffer, vertex by vertex, or
 * its colours in a second one of whole numbers.
 */
function laced(from: T.BufferGeometry, whole = false): T.BufferGeometry {
  const { count } = from.attributes.position;
  const geometry = new T.BufferGeometry().setIndex(from.index);
  const lace = (names: string[], kind: typeof Float32Array | typeof Uint16Array) => {
    const sizes = names.map((name) => from.attributes[name].itemSize);
    // With a gap after each vertex, as they are cut to whole words.
    const stride = sizes.reduce((sum, size) => sum + size, 1);
    const data = new T.InterleavedBuffer(new kind(count * stride), stride);
    names.forEach((name, i) => {
      const at = sizes.slice(0, i).reduce((sum, size) => sum + size, 0);
      const lane = new T.InterleavedBufferAttribute(data, sizes[i], at, kind === Uint16Array);
      for (let v = 0; v < count; v++)
        for (let k = 0; k < sizes[i]; k++)
          lane.setComponent(v, k, from.attributes[name].getComponent(v, k));
      geometry.setAttribute(name, lane);
    });
  };
  const names = Object.keys(from.attributes);
  if (whole) lace(['color'], Uint16Array);
  lace(whole ? names.filter((name) => name !== 'color') : names, Float32Array);
  return geometry;
}

/** A small plant: shared shapes, many finishes, instanced sets, and things that do not fit. */
function furnish(stage: Stage, seed: number) {
  const r = seeded(seed);
  const { scene } = stage;
  const environment = (scene.environment = environmentMap());
  scene.environmentIntensity = 0.3;
  const sun = new T.DirectionalLight();
  const lamp = new T.PointLight();
  lamp.visible = false;
  scene.add(sun, lamp, new T.AmbientLight());

  const coloured = new T.SphereGeometry(1, 7, 5);
  coloured.setAttribute(
    'color',
    new T.Float32BufferAttribute(
      Array.from({ length: coloured.attributes.position.count * 3 }, r.next),
      3
    )
  );
  const ranged = new T.CylinderGeometry(1, 1, 2, 8);
  ranged.setDrawRange(6, 30);
  const geometries: T.BufferGeometry[] = [
    withOwn(new T.BoxGeometry(), r.next),
    withOwn(new T.SphereGeometry(1, 8, 6), r.next),
    new T.CylinderGeometry(0.5, 1, 2, 9).toNonIndexed(),
    coloured,
    ranged,
  ];
  const merged = [new T.BoxGeometry(1, 2, 1), new T.SphereGeometry(1, 6, 5)].map((g) =>
    withStream(g, r.next)
  );
  geometries.push(...merged, laced(geometries[0]), laced(geometries[1]), laced(coloured, true));
  const streams = [0, 1, 2, 3].map((i) => streamed(profiles[i], { roughness: r.next() }));
  const maps = [texture(2), texture(3)];
  const atlas = texture(4);
  const relief = texture(5);
  atlas.channel = relief.channel = 1;
  const finishes = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      finished(profiles[i % profiles.length], {
        color: new T.Color().setHSL(r.next(), 0.5, 0.5),
        roughness: r.next(),
        metalness: r.next(),
      })
    );
  // Paint that writes no depth, numbered before, between and after the finishes it may lie on.
  const paints = [new T.MeshStandardMaterial({ depthWrite: false, map: atlas })];
  const early = finishes(9);
  paints.push(new T.MeshStandardMaterial({ depthWrite: false }));
  paints.push(finished('painted', { depthWrite: false, ...offset('standard') }));
  const standard = [...early, ...finishes(5)];
  paints.push(finished('metal', { depthWrite: false }));
  const other = [
    new T.MeshStandardMaterial({ color: '#884422' }),
    new T.MeshStandardMaterial({ color: '#228844', emissive: '#ffffff', emissiveIntensity: 0.2 }),
    new T.MeshStandardMaterial({ map: maps[0], normalMap: maps[1] }),
    new T.MeshStandardMaterial({ map: maps[0], normalMap: maps[1], side: T.BackSide }),
    new T.MeshStandardMaterial({ envMap: environment, envMapIntensity: 1.4, metalness: 1 }),
    finished('painted', offset('exteriorMid')),
    finished('painted', { side: T.DoubleSide }),
    new T.MeshStandardMaterial({ transparent: true, opacity: 0.5 }),
    new T.MeshStandardMaterial({ map: maps[1], normalMap: atlas }),
    new T.MeshStandardMaterial({ map: atlas, roughnessMap: relief }),
    new T.MeshStandardMaterial({ map: relief, side: T.BackSide }),
    new T.MeshStandardMaterial({ map: maps[0], alphaToCoverage: true, alphaTest: 0.5 }),
    new T.MeshBasicMaterial({ color: '#ff0000' }),
  ];
  // Some of them under the town's lamps, like all that is lit there.
  CIVIC_SHADOW_ATLAS.value ??= texture(6);
  const strangers = Array.from({ length: 7 }, (_, i) => {
    const one = strange(r.next, i % 3 ? {} : { map: i ? atlas : maps[0], roughness: r.next() });
    if (i % 2) applyCivicLampShadows(one.material);
    return one;
  });
  const materials: T.Material[] = [
    ...standard,
    ...standard,
    ...other,
    ...streams,
    ...strangers.map(({ material }) => material),
  ];
  const group = new T.Group();
  scene.add(group);
  const place = (object: T.Object3D) => {
    object.position.set(r.range(-14, 14), r.range(0, 9), r.range(-14, 14));
    object.rotation.set(r.range(0, 3), r.range(0, 3), 0);
    object.scale.setScalar(r.range(0.4, 1.6));
    object.receiveShadow = r.next() > 0.5;
    return object;
  };
  const make = () => {
    const mesh = place(new T.Mesh(r.pick(geometries), r.pick(materials))) as T.Mesh;
    if (r.next() < 0.06) mesh.scale.x *= -1;
    if (r.next() < 0.06) mesh.renderOrder = 1;
    (r.next() < 0.5 ? scene : group).add(mesh);
    return mesh;
  };
  const meshes = Array.from({ length: 70 }, make);
  for (let i = 0; i < 12; i++) {
    const mesh = make();
    mesh.geometry = merged[i % 2];
    mesh.material = streams[i % 4];
    meshes.push(mesh);
  }
  // Most of the shapes above lack what a stranger reads.
  for (let i = 0; i < 14; i++) {
    const mesh = make();
    mesh.geometry = geometries[i % 2];
    mesh.material = strangers[i % 7].material;
    meshes.push(mesh);
  }
  const sets = Array.from({ length: 9 }, (_, i) => {
    const set = place(
      new T.InstancedMesh(
        geometries[i % 3],
        i % 3 ? standard[i % 4] : strangers[i % 7].material,
        3 + i
      )
    ) as T.InstancedMesh;
    const m = new T.Matrix4();
    for (let k = 0; k < set.count; k++) {
      set.setMatrixAt(k, m.makeTranslation(r.range(-3, 3), 0, r.range(-3, 3)));
      if (i % 2) set.setColorAt(k, new T.Color(r.next(), r.next(), r.next()));
    }
    scene.add(set);
    return set;
  });
  // Small, clear or painted, so that some share pixels and most do not.
  const c = seeded(seed + 1);
  const decals = Array.from({ length: 24 }, (_, i) => {
    const decal = place(new T.Mesh(geometries[i % 2], paints[i % 4])) as T.Mesh;
    decal.renderOrder = i % 5 ? 0 : 1;
    if (i > 2) decal.scale.multiplyScalar(c.range(0.05, 0.4));
    if (i % 7 === 3) decal.scale.y *= -1;
    decal.visible = false;
    scene.add(decal);
    return decal;
  });
  // Long merges, of which a view has only some pages.
  const long = [0, 1].map((i) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(90, 2, 40, 10).translate(0, i, 0),
      standard[(i * 9) % standard.length]
    );
    mesh.position.set(c.range(-9, 9), c.range(0, 6), c.range(-9, 9));
    pageStaticMerge(mesh, 0, 128);
    scene.add(mesh);
    return mesh;
  });
  const clear = [
    new T.MeshStandardMaterial({ transparent: true, opacity: 0.9, roughness: 0.2 }),
    new T.MeshStandardMaterial({ transparent: true, opacity: 0.6, roughness: 0.7 }),
    new T.MeshStandardMaterial({ transparent: true, opacity: 0.4, depthWrite: false }),
    finished('painted', { transparent: true, opacity: 0.7 }),
    finished('metal', { transparent: true, opacity: 0.8 }),
    new T.MeshStandardMaterial({ transparent: true, opacity: 0.45, map: maps[0] }),
    strange(c.next, { transparent: true, opacity: 0.5, forceSinglePass: true }).material,
  ];
  const setGlass = [0.3, 0.5].map(
    (opacity) => new T.MeshStandardMaterial({ transparent: true, opacity })
  );
  const lenses = Array.from({ length: 34 }, (_, i) => {
    const lens =
      i % 5 === 4
        ? new T.InstancedMesh(geometries[1], setGlass[i % 2], 2)
        : new T.Mesh(geometries[i % 2], clear[i % clear.length]);
    lens.position.set(c.range(-16, 16), c.range(0, 10), c.range(-16, 16));
    lens.scale.setScalar(c.range(0.05, 0.5));
    if (lens instanceof T.InstancedMesh)
      for (let k = 0; k < 2; k++)
        lens.setMatrixAt(k, new T.Matrix4().makeTranslation(c.range(-4, 4), 0, 0));
    scene.add(lens);
    return lens;
  });
  // What hangs below something: a wing that may be out of sight, and levels of detail.
  const wing = new T.Group();
  const below = Array.from({ length: 12 }, (_, i) => {
    const mesh = new T.Mesh(geometries[i % 3], standard[i % standard.length]);
    mesh.position.set(c.range(-14, 14), c.range(0, 9), c.range(-14, 14));
    mesh.scale.setScalar(c.range(0.4, 1.6));
    return mesh;
  });
  wing.add(...below.slice(0, 6));
  const levels = [0, 1, 2].map((i) => {
    const lod = new T.LOD();
    lod.addLevel(below[6 + i * 2], 0).addLevel(below[7 + i * 2], 30 + i * 4);
    return lod;
  });
  scene.add(wing, ...levels);
  // Too many to copy on every frame that it moves, few as it shows.
  const crowd = new T.InstancedMesh(geometries[0], standard[0], 300);
  crowd.count = 2;
  scene.add(crowd);
  const several = new T.Mesh(new T.BoxGeometry(), [standard[0], standard[1]]);
  several.geometry.clearGroups();
  several.geometry.addGroup(0, 18, 0);
  several.geometry.addGroup(18, 18, 1);
  scene.add(several);
  return {
    r,
    meshes,
    sets,
    decals,
    standard,
    other,
    materials,
    geometries,
    maps,
    merged,
    group,
    sun,
    lamp,
    make,
    clear,
    lenses,
    crowd,
    strangers,
    wing,
    below,
    long,
  };
}

/** All that may happen to a furnished stage, each time by its own dice. */
function lively({ scene, camera }: Stage, world: ReturnType<typeof furnish>) {
  const { r, meshes, sets, decals, standard, maps, geometries, group, lamp } = world;
  const matrix = new T.Matrix4();
  const events: Record<string, () => void> = {
    move: () => void r.pick(meshes).position.set(r.range(-14, 14), 3, r.range(-14, 14)),
    group: () => void (group.rotation.y += 0.1),
    camera: () => void (camera.position.x += r.range(-1, 1)),
    page: () => void (r.pick(world.long).position.x += r.range(-9, 9)),
    hide: () => void (r.pick(meshes).visible = false),
    show: () => meshes.forEach((mesh) => (mesh.visible = true)),
    shade: () => void (r.pick(meshes).receiveShadow = r.next() > 0.5),
    mirror: () => void (r.pick(meshes).scale.x *= -1),
    order: () => void (r.pick(meshes).renderOrder = r.pick([0, 1])),
    colour: () => void r.pick(standard).color.setHSL(r.next(), 0.6, 0.4),
    finish: () => void (r.pick(standard).roughness = r.next()),
    glow: () => void (r.pick(standard).emissiveIntensity = r.next()),
    grime: () => void (surfaceUniforms(r.pick(standard)).uSurfMask.value.x = r.next()),
    material: () => void (r.pick(meshes).material = r.pick(world.materials)),
    geometry: () => void (r.pick(meshes).geometry = r.pick(geometries)),
    side() {
      const m = r.pick([...standard, ...world.clear]);
      m.side = r.pick([T.FrontSide, T.BackSide, T.DoubleSide]);
      m.needsUpdate = true;
    },
    fade() {
      const m = r.pick(standard);
      m.transparent = !m.transparent;
      m.needsUpdate = true;
    },
    // Applied by three on the next bind, with no version bump.
    lift() {
      const m = r.pick(standard);
      Object.assign(m, m.polygonOffset ? { polygonOffset: false } : offset('standard'));
    },
    paint() {
      const m = r.pick(standard);
      m.depthWrite = !m.depthWrite;
    },
    // Three moves it to the other list at once, and keeps the program it had. (Not so
    // for a material that sets share: it picks again at each change between the two.)
    cross() {
      const m = r.pick(world.clear);
      m.transparent = !m.transparent;
    },
    turn() {
      const m = r.pick([...world.clear, ...standard.slice(4)]);
      m.side = r.pick([T.FrontSide, T.BackSide, T.DoubleSide]);
    },
    film: () => void (r.pick(world.clear).depthWrite = r.next() > 0.5),
    thin: () => void (r.pick(world.clear).opacity = r.next()),
    lens() {
      const { position, scale } = r.pick([...world.lenses, ...decals]);
      position.set(r.range(-14, 14), r.range(0, 9), r.range(-14, 38));
      scale.setScalar(r.range(0.05, 2));
    },
    swapMap: () => void ((world.other[2] as T.MeshStandardMaterial).map = r.pick(maps)),
    clock: () => void (clock.value = r.next()),
    gift() {
      const { uOwnSpan, uOwnTint, uOwnRows, uOwnSteps } = r.pick(world.strangers).gifts;
      uOwnSpan.value = r.next();
      uOwnTint.value.setHSL(r.next(), 0.5, 0.5);
      uOwnRows.value[1].y = r.next();
      uOwnSteps.value = new Float32Array([r.next(), r.next()]);
    },
    giftMap() {
      const { uOwnMap } = r.pick(world.strangers).gifts;
      uOwnMap.value = r.next() < 0.2 ? null : r.pick([...maps, texture(8)]);
    },
    giftTexels() {
      const { value } = r.pick(world.strangers).gifts.uOwnMap;
      if (value) value.needsUpdate = true;
    },
    ownGlow() {
      const { ownGlow } = r.pick(geometries.slice(0, 2)).attributes;
      ownGlow.setX(0, r.next());
      ownGlow.needsUpdate = true;
    },
    onePass: () => void (r.pick(world.clear).forceSinglePass = r.next() > 0.3),
    vertices() {
      const { position } = r.pick(geometries).attributes;
      position.setX(0, r.next());
      position.needsUpdate = true;
    },
    stream() {
      const { millFinish } = r.pick(world.merged).attributes;
      millFinish.setX(0, r.next());
      millFinish.needsUpdate = true;
    },
    range() {
      const from = 3 * Math.floor(r.range(0, 4));
      r.pick(geometries).setDrawRange(from, r.pick([3, 12, Infinity]));
    },
    rows() {
      const set = r.pick(sets);
      set.setMatrixAt(0, matrix.makeTranslation(r.next(), r.next(), 0));
      set.instanceMatrix.needsUpdate = true;
    },
    tint() {
      const set = sets[1];
      set.setColorAt(1, new T.Color(r.next(), 0, 0));
      if (set.instanceColor) set.instanceColor.needsUpdate = true;
    },
    // Other attributes, at the version the last ones had when they were first read.
    otherRows() {
      const set = r.pick(sets);
      set.instanceMatrix = set.instanceMatrix.clone() as T.InstancedBufferAttribute;
      set.setMatrixAt(0, matrix.makeTranslation(r.next(), 0, r.next()));
    },
    otherTints() {
      const set = r.pick(sets);
      const tints = Float32Array.from({ length: set.instanceMatrix.count * 3 }, r.next);
      set.instanceColor = r.next() < 0.3 ? null : new T.InstancedBufferAttribute(tints, 3);
    },
    count: () => void (r.pick(sets).count = r.pick([0, 1, 3])),
    remove() {
      const mesh = meshes.splice(Math.floor(r.next() * meshes.length), 1)[0];
      mesh.removeFromParent();
    },
    add: () => void meshes.push(world.make()),
    lamp: () => void (lamp.visible = !lamp.visible),
    fog: () => void (scene.fog = scene.fog ? null : new T.Fog('#ccd', 10, 200)),
    later: () => void (group.renderOrder = r.pick([0, 0, 1])),
    child() {
      const mesh = r.pick(meshes);
      if (mesh.children.length) mesh.clear();
      else mesh.add(new T.Mesh(r.pick(geometries), r.pick(standard)));
    },
    // What a view test rests on, each changed with no word to anyone.
    veil: () => void (world.wing.visible = !world.wing.visible),
    layer: () => void r.pick([...meshes, ...world.below]).layers.set(r.pick([0, 0, 2])),
    always: () => void (r.pick(meshes).frustumCulled = r.next() > 0.3),
    bounds() {
      const geometry = r.pick(geometries);
      if (r.next() < 0.3) geometry.boundingSphere = null;
      else if (r.next() < 0.5 && geometry.boundingSphere)
        geometry.boundingSphere.radius = r.range(0.1, 4);
      else
        geometry.boundingSphere = new T.Sphere(
          new T.Vector3(r.range(-3, 3), r.range(-3, 3), 0),
          r.range(0.1, 4)
        );
    },
    setBounds: () => void (r.pick(sets).boundingSphere = null),
    ownBounds() {
      const sphere = new T.Sphere(new T.Vector3(0, r.range(-3, 3), 0), r.range(0.5, 3));
      Object.assign(r.pick(meshes), { boundingSphere: r.next() < 0.5 ? undefined : sphere });
    },
    // Placed by hand, now and then by a matrix that also divides.
    place() {
      const mesh = r.pick([...meshes, ...world.below]);
      mesh.matrixWorldAutoUpdate = r.next() < 0.3;
      mesh.matrixWorld.elements[12] = r.range(-20, 20);
      mesh.matrixWorld.elements[15] = r.pick([1, 1, 2]);
    },
    // A view test of someone else's, on top of whatever is there.
    blinker() {
      const mesh = r.pick(meshes);
      const test = mesh.intersectsFrustum;
      mesh.intersectsFrustum = function (frustum) {
        return test.call(this, frustum) && mesh.position.x > 0;
      };
    },
  };
  return {
    /** Paint either absent or in one known place, and materials that can be packed. */
    calm(spell: number) {
      for (const decal of decals) decal.visible = spell % 2 === 1;
      group.renderOrder = 0;
      for (const m of standard) m.depthWrite = true;
      for (const m of [...standard, ...world.clear]) {
        // One seen from behind, and glass that three draws twice.
        const other = m === standard[7] ? T.BackSide : T.FrontSide;
        m.side = m === world.clear[1] || m === world.clear[3] ? T.DoubleSide : other;
        m.transparent = world.clear.includes(m);
        m.needsUpdate = true;
      }
    },
    /** Of two sets that never rest one stays in and one is left out. Neither may go wrong. */
    turn(frame: number) {
      for (const set of [sets[0], world.crowd]) {
        set.setMatrixAt(1, matrix.makeTranslation(frame * 0.01, 0, 0));
        set.instanceMatrix.needsUpdate = true;
      }
    },
    stir(without: string[]) {
      const names = Object.keys(events).filter((name) => !without.includes(name));
      for (let k = 0; k < 3; k++) events[r.pick(names)]();
    },
  };
}

type Arms = Record<'packed' | 'plain', ReturnType<Stage['draw']>> & {
  turns: ReturnType<typeof turnsOf>;
};
interface Rig<W> {
  pack: Stage['pack'];
  both(change: (world: W, stage: Stage) => void): void;
  /** Frames with the pack on. */
  run(frames: number): void;
  draw(): Arms;
}
type Options = Parameters<typeof createStage>[0];

/** One renderer for both arms: three sees every material again in the plain one. */
function alone<W>(build: (stage: Stage) => W, options?: Options): Rig<W> {
  const stage = createStage(options);
  const world = build(stage);
  return {
    pack: stage.pack,
    both: (change) => change(world, stage),
    run: (frames) => stage.settle(frames),
    draw: () => stage.compare(),
  };
}

/** The same stage twice, of which only the first packs: what the pack keeps from three, three misses. */
function twins<W>(build: (stage: Stage) => W, options?: Options): Rig<W> {
  const pair = [0, 1].map(() => {
    const stage = createStage(options);
    return { stage, world: build(stage) };
  });
  const [{ stage: first }] = pair;
  const begin = () => {
    setVisualTerm('drawPack', 1);
    first.pack.update(first.camera);
  };
  return {
    pack: first.pack,
    both(change) {
      for (const { stage, world } of pair) change(world, stage);
    },
    run(frames) {
      for (let i = 0; i < frames; i++) {
        begin();
        for (const { stage } of pair) stage.renderer.render(stage.scene, stage.camera);
      }
    },
    draw() {
      begin();
      const [packed, plain] = pair.map(({ stage }) => {
        const { order: drawn, submissions } = stage.draw();
        const order = drawn.map((draw) => ({ ...draw, text: anywhere(draw.text) }));
        return { order, submissions, draws: order.map(({ text }) => text).sort() };
      });
      return { packed, plain, turns: turnsOf(first.renderer, first.scene, first.pack) };
    },
  };
}

describe('against three itself', () => {
  it.each<[string, number, number, typeof twins, string[]]>([
    // A side or a kind changed without a version may show too soon (`follow`).
    ['taken before three lists them, on two renderers', 1, 0, twins, ['turn', 'cross']],
    ["taken from three's lists, on one renderer", 0, 0, alone, []],
    ['followed in turn, once there was time to', 1, 3, twins, ['turn', 'cross']],
  ])(
    'submits exactly what three would, through any change to the scene (members %s)',
    (_, gate, late, rig, without) => {
      setVisualTerm('drawGate', gate);
      setVisualTerm('sceneFront', gate);
      setVisualTerm('drawTurns', late);
      const { pack, both, run, draw } = rig((stage) => lively(stage, furnish(stage, 20261223)), {
        compilePolls: 2,
      });
      let best = 0;
      let folded = 0;
      let besidePaint = 0;
      let joined = 0;
      let taken = 0;
      let moving = 0;
      let placed = 0;
      let frames = 0;
      // Quiet spells let the pack build; busy ones change several things a frame.
      for (let spell = 0; spell < SPELLS; spell++) {
        both((world) => world.calm(spell));
        for (let i = 0; i < 110; i++, frames++) {
          both((world) => {
            world.turn(frames);
            if (i > 75) world.stir(without);
          });
          // Both arms of every frame, once there is something to compare.
          if (i % 6 && i < 75) {
            run(1);
            continue;
          }
          run(late);
          const { packed, plain, turns } = draw();
          if (
            packed.draws.length !== plain.draws.length ||
            packed.draws.some((d, i) => d !== plain.draws[i])
          ) {
            const extra = packed.draws.filter((d) => !plain.draws.includes(d));
            const missing = plain.draws.filter((d) => !packed.draws.includes(d));
            expect({ frame: frames, extra, missing }).toEqual({
              frame: frames,
              extra: [],
              missing: [],
            });
            expect(packed.draws).toEqual(plain.draws);
          }
          sameBeneath(packed.order, plain.order);
          if (turns.every((turn) => turn.placed)) {
            standsInTime(turns);
            placed += turns.filter(({ single }) => !single).length;
          }
          best = Math.max(best, plain.submissions - packed.submissions);
          const status = pack.status();
          folded += status.packed;
          taken += status.taken;
          moving += status.refused.moving ?? 0;
          if (spell % 2) besidePaint += status.packed;
          joined += packed.order.filter((d) => d.packed && d.blended).length;
        }
      }
      // An inert pack would pass everything above.
      expect(best).toBeGreaterThan(30);
      expect(folded).toBeGreaterThan(1000);
      expect(besidePaint).toBeGreaterThan(300);
      expect(joined).toBeGreaterThan(300);
      expect(placed).toBeGreaterThan(100);
      if (gate) expect(taken).toBeGreaterThan(1000);
      else expect(taken).toBe(0);
      expect(pack.status().programs.failed).toEqual([]);
      expect(moving).toBeGreaterThan(0);
      both((_, stage) => stage.pack.dispose());
    }
  );

  /** Meshes of one box and one plain material each, all of one class. */
  function peers(stage: Stage, n: number, change = (_: T.MeshStandardMaterial) => {}) {
    return Array.from({ length: n }, (_, i) => {
      const mesh = new T.Mesh(box, new T.MeshStandardMaterial({ roughness: i / n }));
      change(mesh.material);
      mesh.position.x = i - n / 2;
      stage.scene.add(mesh);
      return mesh;
    });
  }
  const box = new T.BoxGeometry();
  const everywhere = new T.Frustum();
  for (const plane of everywhere.planes) plane.constant = 1e6;
  function sameAsThree(stage: Stage, packedAtLeast: number) {
    const { packed, plain } = stage.compare();
    expect(packed.draws).toEqual(plain.draws);
    sameBeneath(packed.order, plain.order);
    expect(stage.pack.status().packed).toBeGreaterThanOrEqual(packedAtLeast);
  }

  it('sees an attribute that a shape is given after it was copied', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const row = peers(stage, 4, (m) => void (m.vertexColors = true));
    for (const mesh of row) mesh.geometry = new T.BoxGeometry() as never;
    stage.settle();
    sameAsThree(stage, 4);
    const { count } = row[0].geometry.attributes.position;
    row[0].geometry.setAttribute(
      'color',
      new T.Float32BufferAttribute(new Array(count * 3).fill(0.5), 3)
    );
    sameAsThree(stage, 3);
    stage.pack.dispose();
  });

  it('puts on another map at once, and never sends the old one again', () => {
    setVisualTerm('drawTurns', 1);
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const made = (n: number) => {
      const map = new T.DataTexture(new Uint8Array(n * n * 4).fill(n), n, n);
      map.needsUpdate = true;
      return map;
    };
    const row = peers(stage, 4, (m) => void (m.map = made(2)));
    stage.settle();
    sameAsThree(stage, 4);
    const { memory } = stage.renderer.info;
    for (const { material } of row) {
      const old = material.map as T.Texture;
      material.map = made(4);
      const { textures } = memory;
      old.dispose();
      sameAsThree(stage, 4);
      expect(memory.textures).toBe(textures);
    }
    stage.pack.dispose();
  });

  it('takes a member before three lists it, in the place it would have had', () => {
    const stage = createStage();
    const { pack } = stage;
    furnish(stage, 21);
    const texts = ({ order }: { order: Drawn[] }) => order.map(({ text }) => text);
    stage.settle(320);
    const early = stage.compare().packed;
    const { taken, ...rest } = pack.status();
    expect(taken).toBeGreaterThan(60);
    setVisualTerm('drawGate', 0);
    const late = stage.compare().packed;
    expect(pack.status()).toMatchObject({ ...rest, taken: 0 });
    // Not only the same draws: in the same order, nearest first inside each submission.
    expect(texts(early)).toEqual(texts(late));
    pack.dispose();
  });

  const apart: [string, (mesh: T.Mesh, scene: T.Scene) => void][] = [
    ['it has a child', (mesh) => void mesh.add(new T.Mesh(box, mesh.material))],
    [
      'its group is drawn later',
      (mesh, scene) => {
        const group = new T.Group();
        const unseen = new T.Group();
        group.renderOrder = 1;
        unseen.layers.set(3);
        scene.add(group.add(unseen.add(new T.Object3D().add(mesh))));
      },
    ],
    [
      'someone else decides when it is in view',
      (mesh) => {
        const test = mesh.intersectsFrustum;
        mesh.intersectsFrustum = function (frustum) {
          return !test.call(this, frustum);
        };
      },
    ],
    ['its material is hidden', (mesh) => void ((mesh.material as T.Material).visible = false)],
    ['it changed hands', (mesh) => void (mesh.material = new T.MeshBasicMaterial())],
    ['it changed shape', (mesh) => void (mesh.geometry = new T.SphereGeometry(1, 5, 4))],
    ['it is always drawn', (mesh) => void (mesh.frustumCulled = false)],
    ['it is hidden', (mesh) => void (mesh.visible = false)],
    ['this camera does not see its layer', (mesh) => mesh.layers.set(5)],
  ];
  it.each(apart)('leaves a member to three while %s', (_, change) => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const members = peers(stage, 6);
    // Its result depends on every draw before it.
    const paint = new T.Mesh(box, new T.MeshStandardMaterial({ depthWrite: false }));
    stage.scene.add(paint);
    stage.settle();
    sameAsThree(stage, 6);
    expect(stage.pack.status().taken).toBe(6);
    change(members[2], stage.scene);
    sameAsThree(stage, 5);
    expect(stage.pack.status().taken).toBe(5);
    stage.pack.dispose();
  });

  it('asks the view test a mesh came with', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const members = peers(stage, 6);
    let shut = false;
    const test = members[2].intersectsFrustum;
    members[2].intersectsFrustum = function (frustum) {
      return !shut && test.call(this, frustum);
    };
    stage.settle();
    sameAsThree(stage, 6);
    expect(stage.pack.status().taken).toBe(6);
    shut = true;
    sameAsThree(stage, 5);
    expect(stage.pack.status().taken).toBe(5);
    stage.pack.dispose();
  });

  it('gives back what it took when the light changes inside the render', () => {
    const stage = createStage();
    const { scene, pack } = stage;
    const lamp = new T.PointLight();
    scene.add(new T.DirectionalLight(), lamp);
    scene.fog = new T.Fog('#ccd', 10, 200);
    const members = peers(stage, 8);
    // One that three will list all the same, of a material it shares with one taken.
    members[7].material = members[0].material;
    stage.settle();
    sameAsThree(stage, 8);
    lamp.visible = false;
    stage.settle();
    sameAsThree(stage, 8);
    expect(pack.status().taken).toBe(8);
    members[7].frustumCulled = false;
    // Changed as three will see it, now that it looks its programs up again.
    scene.onBeforeRender = () => {
      lamp.visible = true;
      members[0].material.fog = false;
    };
    scene.onAfterRender = () => void (lamp.visible = false);
    sameAsThree(stage, 0);
    expect(pack.status().taken).toBe(0);
    for (let i = 0; i < 3; i++) sameAsThree(stage, 6);
    pack.dispose();
  });

  it('answers for the view only to the render it packs', () => {
    const stage = createStage();
    const { scene, camera, renderer, pack } = stage;
    furnish(stage, 23);
    stage.settle();
    const { packed, plain } = stage.compare();
    const { taken } = pack.status();
    expect(taken).toBeGreaterThan(60);
    const member = scene.children.find((o) => Object.hasOwn(o, 'intersectsFrustum')) as T.Mesh;
    let nested: ReturnType<typeof stage.draw> | undefined;
    // Between the start of the render and three's own walk: a mirror, and a question.
    scene.onBeforeRender = () => {
      scene.onBeforeRender = () => {};
      nested = stage.draw();
      expect(member.intersectsFrustum(everywhere)).toBe(true);
    };
    setVisualTerm('drawPack', 1);
    pack.update(camera);
    renderer.render(scene, camera);
    expect(nested?.draws).toEqual(plain.draws);
    expect(pack.status().taken).toBe(taken);
    expect(told(stage.compare().packed)).toEqual(told(packed));
    pack.dispose();
  });

  it('gives every object its own view test back', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const [plain, before, after, left] = peers(stage, 6);
    const own = (before.intersectsFrustum = function (this: T.Mesh, frustum) {
      return T.Mesh.prototype.intersectsFrustum.call(this, frustum);
    });
    stage.settle();
    expect(stage.pack.status().taken).toBe(6);
    const later = (after.intersectsFrustum = after.intersectsFrustum.bind(after));
    left.material = new T.MeshStandardMaterial({ map: texture() });
    sameAsThree(stage, 5);
    const { intersectsFrustum } = T.Mesh.prototype;
    expect(left.intersectsFrustum).toBe(intersectsFrustum);
    expect(plain.intersectsFrustum).not.toBe(intersectsFrustum);
    stage.pack.dispose();
    expect(plain.intersectsFrustum).toBe(intersectsFrustum);
    expect(before.intersectsFrustum).toBe(own);
    expect(after.intersectsFrustum).toBe(later);
    expect(after.intersectsFrustum(everywhere)).toBe(true);
  });

  it.each<[string, (m: T.MeshStandardMaterial) => void]>([
    ['a side', (m) => void Object.assign(m, { side: T.DoubleSide, needsUpdate: true })],
    ['a map', (m) => void Object.assign(m, { map: texture(), needsUpdate: true })],
    ['no visibility', (m) => void (m.visible = false)],
    ['a finish', (m) => void applyWorldSurface(m, 'painted')],
  ])('keeps a class as it was keyed when a member gains %s before the merge', (_, change) => {
    for (const all of [false, true]) {
      const stage = createStage();
      stage.scene.add(new T.DirectionalLight());
      const first = peers(stage, 5);
      stage.settle(8);
      expect(stage.pack.status()).toMatchObject({ waiting: 5, chunks: 0 });
      for (const mesh of all ? first : first.slice(0, 1)) change(mesh.material);
      stage.settle();
      sameAsThree(stage, all ? 0 : 4);
      // Everyone left; whoever matches the old key next must still get the old look.
      peers(stage, 4);
      stage.settle();
      sameAsThree(stage, all ? 4 : 8);
      stage.pack.dispose();
    }
  });

  it.each<[string, (m: T.MeshStandardMaterial) => void]>([
    ['another map', (m) => void (m.map = texture())],
    ['both sides', (m) => void (m.side = T.DoubleSide)],
    ['a depth bias', (m) => void Object.assign(m, offset('strong'))],
    ['its own environment', (m) => void (m.envMap = environmentMap())],
    ['its environment turned', (m) => void (m.envMapRotation.y = 1)],
    ['a hidden mark', (m) => void (m.colorWrite = false)],
  ])('shows %s at once, as three does without a version', (_, change) => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const shared = { map: texture(), envMap: environmentMap() };
    const [first] = peers(stage, 5, (m) => void Object.assign(m, shared));
    stage.settle();
    sameAsThree(stage, 5);
    change(first.material);
    sameAsThree(stage, 4);
    stage.pack.dispose();
  });

  const LOOKS = [
    'map',
    'aoMap',
    'emissiveMap',
    'bumpMap',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'alphaMap',
  ] as const;

  /** Three looks, each with its own maps, cut-off and bias, on members met in turn. */
  function dressed(stage: Stage, n: number, change = (_: T.MeshStandardMaterial) => {}) {
    const looks = [0, 1, 2].map((i) => ({
      ...Object.fromEntries(
        LOOKS.map((name, k) => {
          const map = texture(2 + i * LOOKS.length + k);
          map.repeat.set(1 + i, 2 + k);
          return [name, map];
        })
      ),
      alphaTest: 0.1 + i / 10,
      ...(i ? offset(i > 1 ? 'strong' : 'subtle') : {}),
    })) as (Partial<T.MeshStandardMaterial> & Record<(typeof LOOKS)[number], T.Texture>)[];
    let i = 0;
    const row = peers(stage, n, (m) => {
      Object.assign(m, looks[i++ % 3]);
      change(m);
    });
    return { looks, row };
  }

  it('changes everything a look is made of between two runs of one submission', () => {
    const stage = createStage();
    const { scene, pack, renderer } = stage;
    scene.add(new T.DirectionalLight());
    const { looks, row } = dressed(stage, 8);
    // Three's own, between them and after: it must find its state as it left it.
    for (const parameters of [{ map: texture(40) }, {}, offset('moderate')]) {
      const mesh = new T.Mesh(box, new T.MeshLambertMaterial(parameters));
      mesh.position.y = 2;
      scene.add(mesh);
    }
    stage.settle();
    sameAsThree(stage, 8);
    expect(pack.status()).toMatchObject({ classes: 1, proxies: 1, looks: 3, packed: 8 });
    // One that three has not met, one written afresh, one moved, and one more look.
    const { material } = row[4];
    looks[2].bumpMap.needsUpdate = true;
    looks[0].map.offset.x = 0.3;
    material.map = texture(50);
    material.polygonOffsetFactor = -7;
    material.alphaTest = 0.4;
    sameAsThree(stage, 8);
    expect(pack.status().looks).toBe(4);
    setVisualTerm('drawPack', 1);
    looks[1].aoMap.needsUpdate = true;
    pack.update(stage.camera);
    renderer.render(scene, stage.camera);
    const sent = renderer.properties.get(looks[1].aoMap) as { __version: number };
    expect(sent.__version).toBe(looks[1].aoMap.version);
    // Freed, and still worn.
    looks[1].map.dispose();
    sameAsThree(stage, 8);
    pack.dispose();
  });

  it('keeps the looks of clear draws in their order', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const { row } = dressed(stage, 9, (m) => void Object.assign(m, { transparent: true }));
    // Apart on screen, so all may share a group, and nearer one by one.
    row.forEach((mesh, i) => mesh.position.set((i - 4) * 4, 0, i));
    stage.settle();
    sameAsThree(stage, 9);
    expect(stage.pack.status()).toMatchObject({ classes: 1, proxies: 1, looks: 9 });
    stage.pack.dispose();
  });

  it('gives a map that cannot simply be bound a class of its own', () => {
    const target = new T.WebGLRenderTarget(4, 4).texture;
    const packedNormal = texture(4);
    packedNormal.format = T.RGFormat;
    const base = { map: texture(), normalMap: texture() };
    const key = (look: object) =>
      materialKey(new T.MeshStandardMaterial({ ...base, ...look }), [], PROGRAM);
    const second = texture(6);
    second.channel = 1;
    expect(key({ map: texture(5) })).toBe(key({}));
    expect(key({ map: second })).not.toBe(key({}));
    expect(key({ map: target })).not.toBe(key({}));
    expect(key({ normalMap: packedNormal })).not.toBe(key({}));
    expect(key({ map: new T.VideoTexture(document.createElement('video')) })).not.toBe(key({}));
    expect(key({ map: null })).not.toBe(key({}));
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    let i = 0;
    peers(stage, 8, (m) => {
      m.map = i % 2 ? target : texture(3 + i);
      m.normalMap = i++ < 4 ? packedNormal : texture(12);
    });
    stage.settle();
    sameAsThree(stage, 0);
    expect(stage.pack.status().classes).toBe(4);
    stage.pack.dispose();
  });

  /** Members under one stranger's hook, each with uniforms of its own. */
  function strangers(stage: Stage, n: number, parameters: () => object = () => ({})) {
    const { next } = seeded(9);
    const shape = withOwn(new T.BoxGeometry(), next);
    return Array.from({ length: n }, (_, i) => {
      const { material, gifts } = strange(next, parameters());
      const mesh = new T.Mesh(shape, material);
      mesh.position.x = i - n / 2;
      stage.scene.add(mesh);
      return { mesh, material, gifts };
    });
  }

  it('draws together what one unknown hook made, each with the uniforms it was given', () => {
    const stage = createStage();
    const { pack } = stage;
    stage.scene.add(new T.DirectionalLight());
    const row = strangers(stage, 6);
    // Not before three has a program of theirs to compare with.
    stage.settle(1);
    expect(pack.status().refused).toEqual({ undrawn: 6 });
    stage.settle();
    sameAsThree(stage, 6);
    expect(pack.status()).toMatchObject({ classes: 1, proxies: 1, looks: 6, packed: 6 });
    // In place, as an animation would, and by another value under the same name.
    row[0].gifts.uOwnRows.value[0].x = 0.123;
    row[1].gifts.uOwnTint.value = new T.Color('#123456');
    row[2].gifts.uOwnMap.value = texture(9);
    (row[3].gifts.uOwnMap.value as T.Texture).needsUpdate = true;
    clock.value = 0.75;
    sameAsThree(stage, 6);
    // A texture in it that no binding can stand for: three's to draw, and then in reach again.
    row[4].gifts.uOwnMap.value = null;
    sameAsThree(stage, 5);
    row[4].gifts.uOwnMap.value = texture(3);
    stage.settle();
    sameAsThree(stage, 6);
    // Freed, and still worn.
    (row[5].gifts.uOwnMap.value as T.Texture).dispose();
    sameAsThree(stage, 6);
    pack.dispose();
  });

  it('asks a hook again when three has, and takes what it gave then', () => {
    const stage = createStage();
    const lamp = new T.PointLight();
    lamp.visible = false;
    stage.scene.add(new T.DirectionalLight(), lamp);
    const live = [0, 1, 2, 3].map(() => ({ value: 0.5 }));
    let i = 0;
    peers(stage, 4, (m) => {
      const own = live[i++];
      // A new uniform each time, of whatever the number is by then.
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uOwnSpan = { value: own.value };
        shader.fragmentShader = `uniform float uOwnSpan;\n${shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance += uOwnSpan;'
        )}`;
      };
      m.customProgramCacheKey = () => 'fresh';
    });
    stage.settle();
    sameAsThree(stage, 4);
    live[2].value = 0.9;
    lamp.visible = true;
    stage.settle();
    sameAsThree(stage, 4);
    stage.pack.dispose();
  });

  it.each<[string, number, (shader: T.WebGLProgramParametersWithUniforms) => void]>([
    [
      "reads one of three's matrices in the other stage",
      0,
      (shader) => {
        shader.fragmentShader = `uniform mat4 modelMatrix;\n${shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance += modelMatrix[ 3 ].xyz;'
        )}`;
      },
    ],
    [
      'reads a value of the material there',
      0,
      (shader) => {
        shader.vertexShader = `uniform float roughness;\n${shader.vertexShader.replace(
          '#include <begin_vertex>',
          '$&\ntransformed *= roughness;'
        )}`;
      },
    ],
    [
      "puts its own in place of one of three's",
      0,
      ({ uniforms }) => void (uniforms.fogNear = clock),
    ],
    [
      'counts instances',
      0,
      (shader) => {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          '$&\ntransformed.x += float( gl_InstanceID );'
        );
      },
    ],
    ['only says the same again', 5, () => {}],
  ])('packs a hook that %s: %i of 5', (_, packable, hook) => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    peers(stage, 5, (m) => {
      m.onBeforeCompile = hook;
      m.customProgramCacheKey = () => 'curious';
    });
    stage.settle();
    sameAsThree(stage, packable);
    const { packed, programs } = stage.pack.status();
    expect(packed).toBe(packable);
    expect(programs.failed).toHaveLength(packable ? 0 : 1);
    stage.pack.dispose();
  });

  it('shares no class between hooks that gave different things under one key', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    // Neither can be changed between two draws: one for all, or a class for each.
    const cube = (size: number) => {
      const sky = new T.CubeTexture(Array.from({ length: 6 }, () => texture(size)));
      sky.needsUpdate = true;
      return sky;
    };
    const cubes = [cube(2), cube(4)].map((value) => ({ value }));
    let i = 0;
    peers(stage, 8, (m) => {
      const own = cubes[i++ % 2];
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uOwnSky = own;
        shader.fragmentShader = `uniform samplerCube uOwnSky;\n${shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance += textureCube( uOwnSky, vNormal ).rgb;'
        )}`;
      };
      m.customProgramCacheKey = () => 'sky';
    });
    stage.settle();
    sameAsThree(stage, 8);
    expect(stage.pack.status()).toMatchObject({ classes: 2, proxies: 2 });
    cubes[0].value = cube(8);
    sameAsThree(stage, 4);
    stage.pack.dispose();
  });

  it('copies whatever a hook reads of a shape, and leaves what it cannot copy', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const [first, ...row] = strangers(stage, 7);
    const shape = first.mesh.geometry;
    const variant = (change: (g: T.BufferGeometry) => void) => {
      const geometry = shape.clone();
      change(geometry);
      return geometry;
    };
    const { count } = shape.attributes.position;
    row[0].mesh.geometry = variant((g) => g.deleteAttribute('ownGlow'));
    row[1].mesh.geometry = variant((g) =>
      g.setAttribute('ownGlow', new T.BufferAttribute(new Uint8Array(count), 1, true))
    );
    row[2].mesh.geometry = variant((g) =>
      g.setAttribute('ownGlow', new T.InstancedBufferAttribute(new Float32Array(count), 1))
    );
    stage.settle();
    sameAsThree(stage, 5);
    // Nobody knows how long the first of these would be, and the last is for a set.
    expect([0, 2].map((i) => stage.pack.why(row[i].mesh))).toEqual(['layout', 'layout']);
    expect(stage.pack.status()).toMatchObject({ packed: 5, refused: { layout: 2 } });
    const { ownGlow } = shape.attributes;
    ownGlow.setX(2, 0.123);
    ownGlow.needsUpdate = true;
    sameAsThree(stage, 1);
    stage.settle();
    sameAsThree(stage, 5);
    stage.pack.dispose();
  });

  it('copies what a model file keeps in one buffer, and sees when that changes', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const { next } = seeded(5);
    const vertexColors = true;
    const plain = withOwn(new T.BoxGeometry(), next).setAttribute(
      'color',
      new T.Float32BufferAttribute(Array.from({ length: 24 * 4 }, next), 4)
    );
    const [one, two] = [laced(plain), laced(plain, true)];
    let i = 0;
    const row: T.Mesh[] = peers(stage, 8, (m) => {
      Object.assign(m, { vertexColors, map: texture(3) });
      if (i++ % 4 === 3) (m.map as T.Texture).channel = 1;
    });
    row.forEach((mesh, k) => (mesh.geometry = [plain, one, two, one][k % 4]));
    stage.settle();
    sameAsThree(stage, 8);
    // Side by side in one chunk, and so in one layout.
    expect(stage.pack.status()).toMatchObject({ classes: 1, chunks: 1, packed: 8, refused: {} });
    // By way of either of its attributes: they share what tells of a change.
    const { uv, position } = one.attributes as Record<string, T.InterleavedBufferAttribute>;
    position.setX(3, 0.123);
    uv.needsUpdate = true;
    sameAsThree(stage, 4);
    expect(stage.pack.status().packed).toBe(4);
    stage.settle();
    sameAsThree(stage, 8);
    // One for each of a set, and one whose numbers are gone, three alone can draw.
    const { count } = position;
    const own = new T.InstancedInterleavedBuffer(new Float32Array(count * 2), 2);
    const gone = laced(plain);
    row[1].geometry = laced(plain).setAttribute('uv', new T.InterleavedBufferAttribute(own, 2, 0));
    row[2].geometry = gone;
    // Gone while it waits to be merged.
    for (let k = 0; k < 90 && stage.pack.why(row[2]) !== 'waiting'; k++) stage.settle(1);
    expect(stage.pack.why(row[2])).toBe('waiting');
    (gone.attributes.uv as T.InterleavedBufferAttribute).data.array = null as never;
    stage.settle();
    expect([1, 2].map((k) => stage.pack.why(row[k]))).toEqual(['layout', 'layout']);
    expect(stage.pack.status().packed).toBe(6);
    stage.pack.dispose();
  });

  it('lays a map out by whichever coordinates it asks for', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const { next } = seeded(3);
    const shape = withOwn(new T.BoxGeometry(), next) as T.BoxGeometry;
    const [atlas, other] = [texture(4), texture(5)];
    atlas.channel = other.channel = 1;
    const maps = { map: texture(), normalMap: atlas };
    const row = peers(stage, 13, (m) => void Object.assign(m, maps));
    for (const mesh of row) mesh.geometry = shape;
    row.slice(3, 6).forEach(({ material }) => Object.assign(material, { map: atlas }));
    row.slice(6, 9).forEach(({ material }) => Object.assign(material, { normalMap: other }));
    // Both by the first coordinates, and by either the other way round.
    const flat = { normalMap: texture() };
    row.slice(9, 11).forEach(({ material }) => Object.assign(material, flat));
    row.slice(11).forEach(({ material }) => Object.assign(material, flat, { map: atlas }));
    // It has no such coordinates: all its corners lie at one point of the map.
    const bare = new T.Mesh(box, row[0].material);
    stage.scene.add(bare);
    // Light that is baked is of the class itself, and laid out by what its map says.
    const baked = { map: atlas, lightMap: atlas };
    for (const mesh of peers(stage, 2, (m) => void Object.assign(m, baked))) {
      mesh.geometry = shape;
      mesh.position.y = 3;
      mesh.visible = false;
      row.push(mesh);
    }
    stage.settle();
    sameAsThree(stage, 14);
    // Three layouts: where both maps lie by the same coordinates it is one, whichever those are.
    expect(stage.pack.status()).toMatchObject({ classes: 3, looks: 5, refused: {} });
    // Read by three only when it next picks a program: so here.
    atlas.channel = 0;
    sameAsThree(stage, 14);
    for (const { material } of row) material.needsUpdate = true;
    sameAsThree(stage, 0);
    stage.settle();
    sameAsThree(stage, 14);
    atlas.channel = 1;
    for (const { material } of row) material.needsUpdate = true;
    for (const mesh of row) mesh.visible = true;
    stage.settle();
    sameAsThree(stage, 16);
    stage.pack.dispose();
  });

  /** A box with colours of its own, whole numbers or not. */
  function painted(
    kind: typeof Float32Array | typeof Uint8Array | typeof Uint16Array,
    size: number
  ) {
    const { next } = seeded(size);
    const geometry = box.clone();
    const most = { Float32Array: 1, Uint8Array: 255, Uint16Array: 65_535 }[kind.name] as number;
    const values = new kind(geometry.attributes.position.count * size).map(() => next() * most);
    return geometry.setAttribute('color', new T.BufferAttribute(values, size, most > 1));
  }

  /** One of each that three gives a program of its own, for a map, a colour, a side or a set. */
  function motley<M extends T.Material>(
    stage: Stage,
    make: (look: Look) => M,
    looks: [Look, T.BufferGeometry?][]
  ) {
    const row = looks.map(([look, geometry = box], i) => {
      const mesh = new T.Mesh(geometry, make(look));
      mesh.position.x = i - looks.length / 2;
      stage.scene.add(mesh);
      return mesh;
    });
    const sets = [0, 1].map((tinted) => {
      const set = new T.InstancedMesh(box, make({}), 2);
      for (let i = 0; i < 2; i++) {
        set.setMatrixAt(i, new T.Matrix4().makeTranslation(i, 3 + tinted, 0));
        if (tinted) set.setColorAt(i, new T.Color('#446688'));
      }
      stage.scene.add(set);
      return set;
    });
    return [...row, ...sets];
  }
  const vertexColors = true;
  const colourings: [Look, T.BufferGeometry?][] = [
    // Asked for and not there, there and not asked for, and in every form they come in.
    [{ vertexColors }],
    [{}, painted(Float32Array, 3)],
    [{ vertexColors }, painted(Float32Array, 3)],
    [{ vertexColors }, painted(Float32Array, 4)],
    [{ vertexColors }, painted(Uint8Array, 3)],
    [{ vertexColors }, painted(Uint8Array, 4)],
    [{ vertexColors }, painted(Uint16Array, 4)],
  ];

  it('serves with one program what three gives a program each', () => {
    const stage = createStage();
    const { scene, pack, renderer } = stage;
    scene.add(new T.DirectionalLight());
    scene.environment = environmentMap();
    const second = texture(6);
    second.channel = 1;
    const folding = LOOKS.filter((name) => !/bump|alpha/.test(name));
    const row = motley(stage, (look) => new T.MeshStandardMaterial(look), [
      [{}],
      ...folding.map((name, i): [Look] => [{ [name]: texture(2 + i) }]),
      [Object.fromEntries(folding.map((name, i) => [name, texture(9 + i)]))],
      [{ map: second, normalMap: second }, withOwn(new T.BoxGeometry(), seeded(4).next)],
      ...colourings,
      [{ side: T.DoubleSide }],
      [{ side: T.BackSide }],
      [{ side: T.BackSide, normalMap: texture(4) }],
      [{ side: T.BackSide }],
      [{ envMap: environmentMap(), envMapRotation: new T.Euler(0, 1, 0) }],
      [offset('strong')],
    ]);
    // Seen through a mirror, one of them from behind.
    row[1].scale.x = row[row.length - 5].scale.x = -1;
    stage.settle();
    sameAsThree(stage, row.length);
    const programOf = ({ material }: T.Mesh) =>
      (renderer.properties.get(material) as { currentProgram: unknown }).currentProgram;
    expect(new Set(row.map(programOf)).size).toBeGreaterThan(14);
    const together = { classes: 1, shaders: 1, proxies: 1, packed: row.length, refused: {} };
    expect(pack.status()).toMatchObject(together);
    // On the canvas tones are mapped for all but two of them, and elsewhere for none.
    renderer.toneMapping = T.NeutralToneMapping;
    for (const { material } of row.slice(4, 6)) material.toneMapped = false;
    stage.settle(400);
    sameAsThree(stage, row.length);
    expect(pack.status()).toMatchObject({ shaders: 2, packed: row.length });
    const target = new T.WebGLRenderTarget(640, 360);
    renderer.setRenderTarget(target);
    stage.settle(400);
    sameAsThree(stage, row.length);
    expect(pack.status()).toMatchObject({ shaders: 1, proxies: 1, packed: row.length });
    // But how large its surroundings are is written into a program.
    for (const { material } of row.slice(0, 2)) material.envMap = environmentMap(32);
    stage.settle();
    sameAsThree(stage, row.length);
    expect(pack.status()).toMatchObject({ shaders: 2, proxies: 2, packed: row.length });
    pack.dispose();
    target.dispose();
  });

  it('cuts out of clear draws what each asks for, by one program', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const row = motley(
      stage,
      (look) => new T.MeshStandardMaterial({ transparent: true, ...look }),
      [[{ alphaTest: 0.5 }], [{}], [{ map: texture(), alphaTest: 0.2 }], [{ map: texture() }]]
    );
    // Apart on screen, so that all may go together, in turn with and without one.
    row.forEach((mesh, i) => mesh.position.set((i - 3) * 5, 0, i));
    stage.settle();
    sameAsThree(stage, row.length);
    const together = { classes: 1, shaders: 1, proxies: 1, packed: row.length };
    expect(stage.pack.status()).toMatchObject(together);
    // One gains a cut-off and one loses it, which three compiles for at once.
    row[1].material.alphaTest = 0.3;
    row[2].material.alphaTest = 0;
    stage.settle();
    sameAsThree(stage, row.length);
    expect(stage.pack.status()).toMatchObject(together);
    stage.pack.dispose();
    // Not of what is solid, which would hide nothing until it is shaded; nor where a cut-off
    // softens an edge; nor under a hook that may ask for one.
    const keyOf = (look: Look, cut: number) =>
      materialKey(new T.MeshStandardMaterial({ ...look, alphaTest: cut }), [], FOLDED);
    const hooked = { transparent: true, onBeforeCompile: () => {} };
    expect(keyOf({ transparent: true }, 0)).toBe(keyOf({ transparent: true }, 0.5));
    for (const look of [{}, { transparent: true, alphaToCoverage: true }, hooked])
      expect(keyOf(look, 0)).not.toBe(keyOf(look, 0.5));
  });

  it('looks for the shadow on each as far off it as its own program would', () => {
    const stage = createStage();
    const { scene, pack, renderer } = stage;
    const sun = new T.DirectionalLight();
    renderer.shadowMap.enabled = sun.castShadow = true;
    scene.add(sun);
    const looks = [T.FrontSide, T.BackSide, T.DoubleSide].flatMap((side): [Look][] => [
      [{ side }],
      [{ side, map: texture(4) }],
      [{ side, alphaTest: 0.5 }],
    ]);
    const row = motley(stage, (look) => new T.MeshStandardMaterial(look), looks);
    // Glass that three draws twice, for each side by itself, and glass that it draws once.
    const clear = lenses(stage, 2);
    clear.forEach(({ material }, i) =>
      Object.assign(material, { side: T.DoubleSide, forceSinglePass: i > 0 })
    );
    const all = [...row, ...clear];
    for (const mesh of all) mesh.receiveShadow = true;
    stage.settle();
    sameAsThree(stage, all.length);
    expect(pack.status()).toMatchObject({ classes: 3, packed: all.length });
    const { packed } = stage.compare();
    const shares = packed.order.map(({ text }) => / share=(\S+)/.exec(text)?.[1]);
    for (const whole of [true, false])
      expect(shares.some((share) => (share === '1.0') === whole)).toBe(true);
    expect(shares.some((share) => share?.includes(SHADOW_EDGE_NEAR.share.toFixed(3)))).toBe(true);
    pack.dispose();
  });

  it('draws together what no light falls on, whatever the lights do', () => {
    const stage = createStage();
    const { scene, pack } = stage;
    const lamp = new T.PointLight();
    lamp.visible = false;
    scene.add(new T.DirectionalLight(), lamp);
    const make = (look: Look) => new T.MeshBasicMaterial(look as T.MeshBasicMaterialParameters);
    const row = motley(stage, make, [
      [{}],
      [{ map: texture(4) }],
      [{ map: texture(5) }],
      ...colourings,
    ]);
    // Three blends in four ways of its own, two of them only for colours that come multiplied.
    const ways = [T.NormalBlending, T.AdditiveBlending, T.SubtractiveBlending, T.MultiplyBlending];
    const clear = ways.flatMap((blending, k) =>
      [0, 1].map((i) => {
        const premultipliedAlpha = k > 1;
        const mesh = new T.Mesh(box, make({ transparent: true, blending, premultipliedAlpha }));
        // Each further away than the last: at one depth three goes by their numbers.
        mesh.position.set(k * 3 + i * 1.5 - 5, 8, -k - i / 2);
        mesh.scale.setScalar(0.3);
        scene.add(mesh);
        return mesh;
      })
    );
    const all = row.length + clear.length;
    stage.settle();
    sameAsThree(stage, all);
    expect(pack.status()).toMatchObject({ classes: 5, shaders: 5, packed: all, refused: {} });
    lamp.visible = true;
    sameAsThree(stage, all);
    pack.dispose();
  });

  it('takes for one what two hooks make alike, unless they ask what folding hides', () => {
    for (const [asks, other, n] of [
      [false, 0.1, 1],
      [false, 0.2, 2],
      [true, 0.1, 4],
    ] as const) {
      const stage = createStage();
      stage.scene.add(new T.DirectionalLight());
      let i = 0;
      peers(stage, 8, (m) => {
        const k = i++;
        if (k % 2) m.map = texture(3 + k);
        m.onBeforeCompile = (shader) => {
          const glow = `totalEmissiveRadiance += ${k < 4 ? 0.1 : other};`;
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            asks ? `#ifdef USE_MAP\n${glow}\n#endif` : glow
          );
        };
        m.customProgramCacheKey = () => (k < 4 ? 'one name' : 'another');
      });
      stage.settle();
      sameAsThree(stage, 8);
      expect(stage.pack.status()).toMatchObject({ classes: n, shaders: n, packed: 8 });
      stage.pack.dispose();
    }
  });

  it.each([0, 1])("folds hooks under the town's lamps (their lights in rows: %i)", (rows) => {
    setVisualTerm('routeLightRows', rows);
    // Of its materials most are wrapped once this is loaded, and by day no light has a cone.
    CIVIC_SHADOW_ATLAS.value = texture(4);
    const stage = createStage();
    const cone = new T.SpotLight();
    cone.visible = false;
    stage.scene.add(new T.DirectionalLight(), new T.PointLight(), cone);
    let i = 0;
    let asked = 0;
    peers(stage, 8, (m) => {
      const k = i++;
      if (k % 2) m.map = texture(3 + k);
      if (k % 4 > 1) m.normalMap = texture(5 + k);
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uOwnSpan = { value: k / 8 };
        shader.uniforms.uUnread = {
          get value() {
            return asked++;
          },
        };
        shader.fragmentShader = `uniform float uOwnSpan;\n${shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance += uOwnSpan;'
        )}`;
      };
      m.customProgramCacheKey = () => `town ${k % 3}`;
      expect(applyCivicLampShadows(m)).toBe(true);
    });
    expect(!!rowSuffix()).toBe(rows > 0);
    for (const lit of [false, true]) {
      cone.visible = lit;
      stage.settle();
      sameAsThree(stage, 8);
      const hooks = { folds: 8 };
      expect(stage.pack.status()).toMatchObject({ classes: 1, shaders: 1, packed: 8, hooks });
    }
    // What no program reads costs nothing.
    const before = asked;
    stage.settle(3);
    expect(asked).toBe(before);
    stage.pack.dispose();
  });

  it.each<[string, string, number, Look]>([
    // Only what three makes of the matrix is known to be right turned over.
    ['reads the normal matrix, seen from behind', 'normalMatrix[ 0 ]', 2, { side: T.BackSide }],
    ['reads only the normal, seen from behind', 'objectNormal', 1, { side: T.BackSide }],
  ])('folds no hook that %s', (_, term, shaders, look) => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    let i = 0;
    peers(stage, 8, (m) => {
      if (i++ % 2) Object.assign(m, look);
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `$&\ntransformed += 0.1 * ${term};`
        );
      };
      m.customProgramCacheKey = () => 'leaning';
    });
    stage.settle();
    sameAsThree(stage, 8);
    expect(stage.pack.status()).toMatchObject({ shaders, packed: 8 });
    stage.pack.dispose();
  });

  it('leaves to three what it draws by two programs that cannot be one', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    for (const { material: m } of lenses(stage, 4)) {
      m.side = T.DoubleSide;
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader += '\n#ifdef DOUBLE_SIDED\n#define BOTH\n#endif\n';
      };
      m.customProgramCacheKey = () => 'both';
    }
    stage.settle();
    sameAsThree(stage, 0);
    expect(stage.pack.status().refused).toEqual({ state: 4 });
    stage.pack.dispose();
  });

  it('leaves to three a hook that reads the normal matrix where three draws each side in turn', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    for (const { material: m } of lenses(stage, 4)) {
      m.side = T.DoubleSide;
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          '$&\ntransformed += 0.1 * normalMatrix[ 0 ];'
        );
      };
      m.customProgramCacheKey = () => 'leaning';
    }
    stage.settle();
    sameAsThree(stage, 0);
    expect(stage.pack.status().refused).toEqual({ state: 4 });
    stage.pack.dispose();
  });

  it('has room for every draw of what is drawn twice', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const n = 480;
    lenses(stage, n).forEach((mesh, i) => {
      mesh.material.side = T.DoubleSide;
      mesh.position.set((i % 24) - 12, Math.floor(i / 24) / 2, -i / 100);
      mesh.scale.setScalar(0.05);
    });
    stage.settle();
    const { packed, plain } = stage.compare();
    expect(packed.draws).toEqual(plain.draws);
    expect(stage.pack.status()).toMatchObject({ packed: n, proxies: 1, looks: 2 * n });
    stage.pack.dispose();
  });

  it('gives back their own programs to those whose shared one does not link', () => {
    const stage = createStage({
      failLink: ({ uniforms }) =>
        ['millPackFrame', 'map', 'roughnessMap'].every((name) => uniforms.has(name)),
    });
    stage.scene.add(new T.DirectionalLight());
    let i = 0;
    peers(stage, 8, (m) => void (m[i++ % 2 ? 'map' : 'roughnessMap'] = texture(2 + i)));
    stage.settle(400);
    sameAsThree(stage, 8);
    expect(stage.pack.status()).toMatchObject({
      shaders: 2,
      packed: 8,
      programs: { failed: ['recorded failure'] },
    });
    stage.pack.dispose();
  });

  it('draws a shape too large to copy from its own buffers', () => {
    const stage = createStage();
    const { scene, pack, renderer } = stage;
    scene.add(new T.DirectionalLight());
    const { next } = seeded(6);
    const grid = new T.PlaneGeometry(2, 2, 256, 256);
    const { count } = grid.attributes.position;
    grid.setDrawRange(600, 3_000);
    // Of these the class wants four numbers each, and copies them.
    grid.setAttribute(
      'color',
      new T.Float32BufferAttribute(Array.from({ length: count * 3 }, next), 3)
    );
    const loose = grid.toNonIndexed();
    const row: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = peers(stage, 6);
    row[1].geometry = row[2].geometry = grid;
    row[2].material.vertexColors = true;
    row[3].geometry = loose;
    stage.settle();
    sameAsThree(stage, 6);
    expect(pack.status()).toMatchObject({ classes: 1, chunks: 4, vertices: 24 });
    const { opaque } = renderer.renderLists.get(scene, 0);
    expect(opaque).toHaveLength(6);
    // Out of a buffer they share all its attributes are copied: one layout for the class.
    row[4].geometry = laced(grid);
    row[4].geometry.setDrawRange(600, 3_000);
    stage.settle();
    sameAsThree(stage, 6);
    expect(pack.status()).toMatchObject({ classes: 1, chunks: 5, vertices: 24 + count });
    // Its buffers outlive the pack.
    pack.dispose();
    const made = vi.spyOn(stage.gl.context, 'createBuffer');
    stage.draw();
    expect(made).not.toHaveBeenCalled();
  });

  it('draws of a paged merge what is in view, and leaves what has other hooks', () => {
    const stage = createStage();
    const { scene, pack, renderer, camera } = stage;
    scene.add(new T.DirectionalLight());
    const strips = [0, 1, 2].map((i) => {
      const strip = new T.Mesh(
        new T.PlaneGeometry(400, 2, 160, 4).translate(0, i * 3, 0),
        new T.MeshStandardMaterial()
      );
      if (i < 2) pageStaticMerge(strip, 0, 128);
      else strip.onBeforeRender = () => {};
      scene.add(strip);
      return strip;
    });
    stage.settle();
    for (const x of [30, 90, -150]) {
      camera.position.x = x;
      sameAsThree(stage, 2);
      expect(renderer.info.render.triangles).toBeLessThan(3 * 160 * 4 * 2);
    }
    expect(strips.map(pack.why)).toEqual(['packed', 'packed', 'object']);
    // Whole again for whoever draws it next.
    stage.settle(1);
    expect(strips[0].geometry.drawRange).toEqual({ start: 0, count: Infinity });
    strips[0].onAfterRender = () => {};
    sameAsThree(stage, 1);
    pack.dispose();
  });

  it('draws clear surfaces with two sides as often as three does, the far side first', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const row = lenses(stage, 6);
    row.forEach(({ material }, i) =>
      Object.assign(material, { side: T.DoubleSide, forceSinglePass: i % 2 > 0, needsUpdate: true })
    );
    // Seen over one another, and one of them through a mirror.
    for (const mesh of row) mesh.scale.setScalar(3);
    row[4].scale.x = -3;
    stage.settle();
    const { packed, plain } = stage.compare();
    expect(plain.order).toHaveLength(9);
    // All in one group, so in the same order too.
    expect(told(packed)).toEqual(told(plain));
    // Two that follow each other and are drawn once are one run; no two of the others.
    expect(stage.pack.status()).toMatchObject({ packed: 6, classes: 1, proxies: 1, looks: 9 });
    // Three compiles for each side every time. Told to stop, it is left with one of the two.
    row[1].material.forceSinglePass = false;
    sameAsThree(stage, 6);
    row[2].material.forceSinglePass = true;
    sameAsThree(stage, 5);
    row[2].material.needsUpdate = true;
    stage.settle();
    sameAsThree(stage, 6);
    // So a change that others would need a version for shows at once.
    row[0].material.dithering = row[4].material.dithering = true;
    sameAsThree(stage, 4);
    stage.settle();
    sameAsThree(stage, 6);
    // Its relief is turned over for the far side, and there is one of it to a material.
    row[0].material.normalMap = texture();
    row[0].material.needsUpdate = true;
    stage.settle();
    sameAsThree(stage, 5);
    expect(stage.pack.why(row[0])).toBe('state');
    stage.pack.dispose();
  });

  it('carries the finish of merged meshes with their vertices', () => {
    const stage = createStage();
    const { next } = seeded(5);
    const shapes = [new T.BoxGeometry(), new T.SphereGeometry(1, 6, 5)];
    for (const shape of shapes) withStream(shape, next);
    const add = (geometry: T.BufferGeometry, i: number) => {
      const mesh = new T.Mesh(geometry, streamed(profiles[i % 4]));
      mesh.position.x = i - 4;
      stage.scene.add(mesh);
      return mesh;
    };
    for (let i = 0; i < 8; i++) add(shapes[i % 2], i);
    // Its material reads a stream this shape does not have: noughts, to the shader.
    const bare = new T.BoxGeometry();
    bare.setAttribute('color', shapes[0].attributes.color);
    add(bare, 8);
    expect(stage.gl.provoking()).toBe('last');
    stage.settle();
    expect(stage.gl.provoking()).toBe('first');
    sameAsThree(stage, 9);
    expect(stage.pack.status()).toMatchObject({ packed: 9, refused: {} });
    const { millFinish } = shapes[0].attributes;
    millFinish.setY(3, 0.123);
    millFinish.needsUpdate = true;
    sameAsThree(stage, 5);
    // Another stream, at the version the first was read at.
    const other = shapes[1].attributes.millFinish.clone();
    other.setX(2, 0.456);
    shapes[1].setAttribute('millFinish', other);
    sameAsThree(stage, 1);
    stage.settle();
    sameAsThree(stage, 9);
  });

  it('says what it drew together, and why it left the rest alone', () => {
    const stage = createStage();
    const { scene, pack } = stage;
    scene.add(new T.DirectionalLight());
    const row = peers(stage, 5);
    const hooked = peers(stage, 1, (m) => void (m.onBeforeRender = () => {}))[0];
    const single = peers(stage, 1, (m) => void (m.flatShading = true))[0];
    const [away] = peers(stage, 1);
    away.position.x = 1e4;
    const [divided] = peers(stage, 1);
    stage.settle();
    // For now three alone can draw it.
    divided.matrixWorldAutoUpdate = false;
    divided.matrixWorld.elements[15] = 2;
    stage.settle(1);
    const [part, ...others] = pack.parts();
    expect(others).toEqual([]);
    const { opaque } = stage.renderer.renderLists.get(scene, 0);
    expect(opaque.map(({ id }) => id)).toContain(part.id);
    expect([...part.objects].sort()).toEqual(row.map(({ id }) => id).sort());
    expect(row.map((mesh) => pack.why(mesh))).toEqual(row.map(() => 'packed'));
    expect([hooked, single, away].map((mesh) => pack.why(mesh))).toEqual([
      'hook',
      'waiting',
      'unmet',
    ]);
    expect(pack.status().refused).toEqual({ hook: 1 });
    row[0].onBeforeRender = () => {};
    stage.settle(1);
    expect(pack.why(row[0])).toBe('object');
    expect(pack.status().refused).toEqual({ hook: 1, object: 1 });
  });

  it('leaves its materials the hidden class they share', () => {
    // As the prototype of something each would get its own, and every read three
    // makes of a material would then be slow.
    setFlagsFromString('--allow-natives-syntax');
    const alike = new Function('a', 'b', 'return %HaveSameMap(a, b)');
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const [first, ...others] = peers(stage, 4, (m) => void (m.roughness = 0.5));
    const { userData } = first.material;
    stage.settle();
    sameAsThree(stage, 4);
    expect(others.map(({ material }) => alike(first.material, material))).toEqual([
      true,
      true,
      true,
    ]);
    expect(first.material.userData).toBe(userData);
  });

  it('submits a class on both sides of paint, and leaves alone what lies between', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const paint = () => peers(stage, 1, (m) => void (m.depthWrite = false))[0];
    const shows = (packed: number, proxies: number, aside: number) => {
      sameAsThree(stage, packed);
      expect(stage.pack.status()).toMatchObject({ packed, proxies, aside });
    };
    peers(stage, 3);
    const first = paint();
    const [between] = peers(stage, 1);
    const second = paint();
    const [last] = peers(stage, 2);
    stage.settle();
    // Under one program with the rest, each paint needs no more company than that.
    shows(7, 4, 1);
    // Alone on its side, a member still needs no state of its own.
    last.visible = false;
    shows(6, 4, 1);
    last.visible = true;
    // Out of the way, it no longer keeps the second from being laid with the first.
    between.position.y = 9;
    shows(7, 3, 1);
    between.position.y = 0;
    first.visible = false;
    shows(7, 3, 0);
    second.visible = false;
    shows(6, 1, 0);
    // Both back: what lies between them was taken already, so three draws them this once.
    first.visible = second.visible = true;
    shows(5, 2, 1);
    shows(7, 4, 1);
    stage.pack.dispose();
  });

  /** The numbers three has these under, one list to a submission or a draw of its own, in turn. */
  function turnsAmong(stage: Stage, row: T.Mesh[]): string {
    const { renderer, scene, pack } = stage;
    setVisualTerm('drawPack', 1);
    pack.update(stage.camera);
    stage.draw();
    const names = new Map(row.map((mesh) => [idOf(mesh), mesh.name]));
    return turnsOf(renderer, scene, pack)
      .map(({ numbers }) => numbers.map((number) => names.get(number)).sort())
      .map((together) => together.join('+'))
      .join(' ');
  }
  /** One mesh for each word, numbered in turn, and met by the pack from the last to the first. */
  function line(stage: Stage, words: string): T.Mesh[] {
    stage.scene.add(new T.DirectionalLight());
    const row = words.split(' ').map((name) => {
      const [mesh] = peers(stage, 1, (m) => {
        // Of two classes, paint of a third, and what three keeps.
        m.flatShading = name[0] === 'b';
        m.depthWrite = !/[pq]/.test(name);
        if (/[lqz]/.test(name)) m.onBeforeRender = () => {};
      });
      mesh.name = name;
      return mesh;
    });
    stage.scene.children.reverse();
    return row;
  }

  it('stands a class where three has the first of it, whichever it met first', () => {
    const stage = createStage();
    const row = line(stage, 'l1 a1 l2 b1 a2 l3 b2 a3 b3 l4');
    const [, first, second] = row;
    stage.settle();
    expect(turnsAmong(stage, row)).toBe('l1 a1+a2+a3 l2 b1+b2+b3 l3 l4');
    sameAsThree(stage, 6);
    // Out of view it keeps the others' place: that must not change with the view.
    first.visible = false;
    expect(turnsAmong(stage, row)).toBe('l1 a2+a3 l2 b1+b2+b3 l3 l4');
    first.visible = true;
    // Once it is another's, they have the place of the next.
    first.material = second.material;
    stage.settle(4);
    expect(turnsAmong(stage, row)).toBe('l1 l2 l2 b1+b2+b3 a2+a3 l3 l4');
    // Without it they come after all that is left to three, by the class met first.
    setVisualTerm('drawPlace', 0);
    expect(turnsAmong(stage, row)).toBe('l1 l2 l2 l3 l4 b1+b2+b3 a2+a3');
    stage.pack.dispose();
  });

  it.each(['p', 'q'])('stands each side of paint where three has the first of it (%s)', (paint) => {
    const stage = createStage();
    const row = line(stage, `z a1 l1 a2 ${paint}1 l2 a3 ${paint}2 l3 a4 l4`);
    const named = (name: string) => row.find((mesh) => mesh.name === name) as T.Mesh;
    const [early, late] = [named(`${paint}1`), named(`${paint}2`)];
    const shows = (turns: string) => {
      // What was taken before three listed the paint is given back that once.
      turnsAmong(stage, row);
      expect(turnsAmong(stage, row)).toBe(turns);
      sameAsThree(stage, 4);
    };
    named('z').renderOrder = 1;
    late.visible = false;
    stage.settle();
    shows(`a1+a2 l1 ${paint}1 l2 a3+a4 l3 l4 z`);
    expect(stage.pack.status().packed).toBe(paint === 'p' ? 5 : 4);
    [early.visible, late.visible] = [false, true];
    shows(`a1+a2+a3 l1 l2 ${paint}2 l3 a4 l4 z`);
    late.visible = false;
    shows('a1+a2+a3+a4 l1 l2 l3 l4 z');
    stage.pack.dispose();
  });

  it('merges neighbours by number when one buffer cannot hold a class', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    // Three of these fit, and none of them is so large as to go alone.
    const shape = new T.SphereGeometry(1, 60, 57).toNonIndexed();
    const row = peers(stage, 7);
    for (const mesh of row as T.Mesh[]) mesh.geometry = shape.clone();
    const mixed = [3, 0, 5, 1, 6, 4, 2].map((i) => row[i]);
    stage.scene.remove(...row).add(...mixed);
    stage.settle();
    const { packed } = stage.pack.status();
    expect(packed).toBe(7);
    const groups = stage.pack
      .parts()
      .map(({ objects }) => objects.map((id) => row.findIndex((mesh) => mesh.id === id)).sort());
    expect(groups.sort((a, b) => a[0] - b[0])).toEqual([[0, 1, 2], [3, 4, 5], [6]]);
    stage.pack.dispose();
  });

  it('lays paint in the order three would, wherever two of it touch', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    peers(stage, 4);
    // Two finishes in turn, which one program cannot serve, side by side on the ground,
    // and before them something that the pack leaves to three.
    const flat = new T.BoxGeometry(0.6, 0.1, 0.6);
    let i = 0;
    const [stranger] = peers(stage, 1, (m) => {
      m.depthWrite = false;
      m.stencilWrite = true;
    });
    stranger.renderOrder = 10;
    stranger.position.y = 9;
    const row = peers(stage, 8, (m) => {
      m.depthWrite = false;
      m.flatShading = i++ % 2 > 0;
    });
    for (const mesh of row) {
      mesh.geometry = flat;
      mesh.renderOrder = 10;
      mesh.position.x *= 2.5;
    }
    // Numbered after all of them, and drawn over them.
    const [over] = peers(stage, 1, (m) => void (m.dithering = true));
    over.renderOrder = 10;
    over.scale.set(30, 0.1, 0.1);
    stage.settle();
    const kinds = () => stage.pack.parts().map(({ objects }) => objects.length);
    sameAsThree(stage, 12);
    expect(kinds().sort()).toEqual([4, 4, 4]);
    expect(stage.pack.status()).toMatchObject({ classes: 3 + 1, aside: 0 });
    // The third is stretched over all beside it: before it the first two, after it the rest.
    row[2].scale.x = 60;
    sameAsThree(stage, 12);
    expect(kinds().sort()).toEqual([1, 1, 3, 3, 4]);
    // One that no chunk can draw for now stands where it did, and nothing passes it.
    row[2].scale.x = 1;
    row[3].matrixWorldAutoUpdate = false;
    row[3].matrixWorld.elements[15] = 2;
    sameAsThree(stage, 11);
    stage.pack.dispose();
  });

  /** Small clear boxes of one class in a row, each further away than the one before. */
  function lenses(stage: Stage, n: number) {
    return peers(stage, n, (m) => void (m.transparent = true)).map((mesh, i) => {
      mesh.position.set(i * 2 - n, 6, -i);
      mesh.scale.setScalar(0.2);
      return mesh;
    });
  }
  /** Something clear that is of no class. */
  function pane(stage: Stage, material: T.Material = new T.MeshLambertMaterial()) {
    const mesh = new T.Mesh(box, Object.assign(material, { transparent: true, opacity: 0.5 }));
    mesh.position.set(0, 6, -2.5);
    stage.scene.add(mesh);
    return mesh;
  }

  it('joins clear draws only past those they cannot touch', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const row = lenses(stage, 6);
    const between = pane(stage);
    const shows = (packed: number, proxies: number, aside: number) => {
      sameAsThree(stage, packed);
      expect(stage.pack.status()).toMatchObject({ packed, proxies, aside });
    };
    // Off to one side it may be passed.
    between.position.y = 0;
    stage.settle();
    shows(6, 1, 0);
    // Over the whole row, three beyond it and three before it.
    between.position.y = 6;
    between.scale.set(20, 1, 0.1);
    shows(6, 2, 0);
    // Over the nearest two alone: the others need not wait for it.
    between.scale.set(4, 1, 0.1);
    between.position.x = row[0].position.x + 0.5;
    shows(6, 2, 0);
    // One of them moved away joins the far ones. The last by itself saves a state still.
    row[1].position.y = 9;
    shows(6, 2, 0);
    expect(stage.pack.parts().map(({ objects }) => objects.length)).toEqual([5, 1]);
    stage.pack.dispose();
  });

  it('stands where the first of its members stood, whatever else is there', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    // Three sorts by the centre of the bounds, and here that is not the origin.
    const ahead = new T.BoxGeometry().translate(0, 0, 5);
    const row = lenses(stage, 6);
    for (const mesh of row) mesh.geometry = ahead;
    const between = pane(stage);
    between.position.z = -1.5;
    between.scale.set(20, 1, 0.1);
    stage.settle();
    sameAsThree(stage, 6);
    expect(stage.pack.status()).toMatchObject({ proxies: 2, aside: 0 });
    // At exactly the depth of the third, which is the first of the nearer group.
    const twin = pane(stage);
    twin.geometry = ahead;
    twin.position.copy(row[2].position);
    twin.scale.copy(row[2].scale);
    stage.settle(4);
    sameAsThree(stage, 6);
    expect(stage.pack.status()).toMatchObject({ proxies: 2, aside: 0 });
    stage.pack.dispose();
  });

  it('draws clear objects in one place by their numbers, as three does', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const under = pane(stage);
    const row = lenses(stage, 2);
    const amid = pane(stage);
    row.push(...lenses(stage, 2));
    const over = pane(stage);
    for (const mesh of [under, ...row, amid, over]) {
      mesh.position.set(0, 6, 0);
      mesh.scale.setScalar(1);
    }
    stage.settle();
    sameAsThree(stage, 4);
    expect(stage.pack.status()).toMatchObject({ proxies: 2, aside: 0 });
    // With nothing of three's own between them any more.
    amid.visible = false;
    sameAsThree(stage, 4);
    expect(stage.pack.status()).toMatchObject({ proxies: 1, aside: 0 });
    // A group's order comes before that of its members, and theirs before their number.
    const group = new T.Group();
    group.renderOrder = -1;
    stage.scene.add(group.add(row[3]));
    row[0].renderOrder = 1;
    sameAsThree(stage, 2);
    // Three draws the two that changed: one until it is met again, and one for as long as
    // it is in that group.
    const whys = () => row.map((mesh) => stage.pack.why(mesh));
    expect(whys()).toEqual(['object', 'packed', 'packed', 'object']);
    stage.settle();
    sameAsThree(stage, 3);
    expect(whys()).toEqual(['packed', 'packed', 'packed', 'object']);
    stage.pack.dispose();
  });

  it('draws clear members that overlap from back to front', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    for (const mesh of lenses(stage, 5)) mesh.scale.setScalar(4);
    stage.settle();
    sameAsThree(stage, 5);
    expect(stage.pack.status().proxies).toBe(1);
    stage.pack.dispose();
  });

  it.each<[string, (g: T.BufferGeometry) => T.BufferGeometry]>([
    ['with a buffer for each attribute', (g) => g],
    ['with one for all', laced],
  ])('follows a clear draw that grows, moves or gains copies (%s)', (_, shaped) => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    lenses(stage, 6);
    const wide = shaped(new T.BoxGeometry(20, 1, 0.1));
    const mesh: T.Mesh = pane(stage);
    mesh.geometry = wide;
    const set = new T.InstancedMesh(box, mesh.material, 2);
    set.position.set(0, 0, -2.5);
    set.count = 1;
    set.setMatrixAt(0, new T.Matrix4());
    set.setMatrixAt(1, new T.Matrix4().makeScale(20, 1, 0.1).setPosition(0, 6, 0));
    stage.scene.add(set);
    const over = (yes: boolean) => {
      stage.settle(4);
      sameAsThree(stage, 6);
      expect(stage.pack.status().proxies).toBe(yes ? 2 : 1);
    };
    stage.settle();
    over(true);
    // Its bounding sphere is left as it was: only the numbers tell.
    const lift = (by: number) => {
      wide.translate(0, by, 0);
      wide.boundingSphere?.center.setY(0);
      sameAsThree(stage, 6);
    };
    lift(-6);
    over(false);
    lift(6);
    over(true);
    lift(-6);
    over(false);
    set.count = 2;
    sameAsThree(stage, 6);
    over(true);
    // Fewer of them when they are measured than when they were noted, and then all again.
    for (const counts of [
      [2, 2, 1, 2],
      [2, 1, 2],
    ]) {
      set.instanceMatrix.needsUpdate = true;
      for (const count of counts) {
        set.count = count;
        sameAsThree(stage, 6);
      }
    }
    set.setMatrixAt(1, new T.Matrix4());
    set.instanceMatrix.needsUpdate = true;
    sameAsThree(stage, 6);
    over(false);
    stage.pack.dispose();
  });

  it('measures a clear draw afresh once it has another material', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    lenses(stage, 6);
    const mesh = pane(stage);
    mesh.position.y = 0;
    stage.settle();
    sameAsThree(stage, 6);
    expect(stage.pack.status().proxies).toBe(1);
    // At the same version, but nobody knows where this one puts its vertices.
    mesh.material = new T.MeshBasicMaterial({ transparent: true, opacity: 0.5 });
    mesh.material.onBeforeCompile = () => {};
    stage.settle(4);
    sameAsThree(stage, 6);
    expect(stage.pack.status().proxies).toBe(2);
    stage.pack.dispose();
  });

  it('gives the occlusion masks what they would have had', () => {
    const stage = createStage();
    const { scene, camera, renderer, pack } = stage;
    scene.add(new T.DirectionalLight());
    const row = lenses(stage, 9);
    // The masks read these by what stands above them, and this one by a mark of its own.
    const host = new T.Mesh(box, new T.MeshStandardMaterial());
    host.position.y = -3;
    scene.add(host);
    for (const mesh of row.slice(0, 3)) host.attach(mesh);
    row[3].userData.treatAsOpaque = true;
    const target = () => new T.WebGLRenderTarget(64, 64);
    const beauty = target();
    const pass = {
      scene,
      camera,
      needsDepthTexture: true,
      depthTexture: new T.DepthTexture(64, 64),
      transparencyRenderTargetDWFalse: target(),
      transparencyRenderTargetDWTrue: target(),
      depthCopyPass: {
        material: {
          uniforms: { depthTexture: { value: null }, reverseDepthBuffer: { value: false } },
        },
        render() {},
      },
      renderTransparency: (_: T.WebGLRenderer) => {},
    };
    renderer.info.autoReset = false;
    /** Triangles in the masks after a frame of either arm. */
    const masked = (on: number) => {
      setVisualTerm('drawPack', on);
      renderer.setRenderTarget(beauty);
      pack.update(on ? camera : null);
      renderer.render(scene, camera);
      const release = reuseBeautyTransforms(pass as never);
      const { triangles } = renderer.info.render;
      pass.renderTransparency(renderer);
      release?.();
      return renderer.info.render.triangles - triangles;
    };
    renderer.setRenderTarget(beauty);
    stage.settle();
    expect(pack.status()).toMatchObject({ packed: 5, refused: { masked: 4 } });
    const marked = masked(1);
    expect(pack.status().packed).toBe(5);
    expect(marked).toBeGreaterThan(0);
    expect(marked).toBe(masked(0));
    // Marked since, one more; and one mark for draws that are not clear.
    row[4].userData.treatAsOpaque = true;
    expect(masked(1)).toBe(masked(0));
    masked(1);
    expect(pack.status().packed).toBe(4);
    host.userData.cannotReceiveAO = true;
    const solid = peers(stage, 4);
    solid[0].userData.cannotReceiveAO = true;
    solid[1].userData.treatAsOpaque = true;
    host.attach(solid[2]);
    stage.settle();
    expect(pack.status().packed).toBe(7);
    pack.dispose();
  });

  it('leaves to three a change that three has yet to compile for', () => {
    const stage = createStage();
    const lamp = new T.PointLight();
    lamp.visible = false;
    stage.scene.add(new T.DirectionalLight(), lamp);
    const row = lenses(stage, 6);
    stage.settle();
    sameAsThree(stage, 6);
    // To the other list at once, by the program it had.
    for (const { material } of row.slice(3)) material.transparent = false;
    for (const { material } of row.slice(0, 3)) material.flatShading = true;
    sameAsThree(stage, 0);
    stage.settle();
    sameAsThree(stage, 0);
    expect(stage.pack.status()).toMatchObject({ classes: 1, evicted: { material: 6 } });
    // Read whole with an ordinary change, these would be taken for flat already.
    for (const { material } of row.slice(0, 3)) material.depthWrite = false;
    sameAsThree(stage, 0);
    stage.settle();
    sameAsThree(stage, 0);
    // Other lights, and three looks again.
    lamp.visible = true;
    sameAsThree(stage, 0);
    stage.settle(700);
    sameAsThree(stage, 6);
    stage.pack.dispose();
  });

  type Look = Partial<T.MeshStandardMaterial>;

  /** The same draws from both, and this many of them from the pack. */
  function agree({ draw, pack }: Pick<Rig<unknown>, 'draw' | 'pack'>, packedNow: number) {
    const { packed, plain } = draw();
    expect(packed.draws).toEqual(plain.draws);
    sameBeneath(packed.order, plain.order);
    expect(pack.status().packed).toBe(packedNow);
  }

  /** Five of one class under a sun, beside a lamp and an ambient light that are off. */
  function five(stage: Stage) {
    const sun = new T.DirectionalLight();
    const lamp = new T.PointLight();
    const ambient = new T.AmbientLight();
    lamp.visible = ambient.visible = false;
    stage.scene.add(sun, lamp, ambient);
    const row = peers(stage, 5);
    const all = (look: Look) => {
      for (const { material } of row) Object.assign(material, look);
    };
    return { sun, lamp, ambient, row, all };
  }

  it('tells apart what three has read and what it has not while a program compiles', () => {
    const rig = twins(five, { compilePolls: 3 });
    rig.run(150);
    agree(rig, 5);
    rig.both(({ lamp }) => void (lamp.visible = true));
    agree(rig, 0);
    // Three read them for the lamp a frame ago, and does not look again.
    rig.both(({ all }) => all({ flatShading: true }));
    agree(rig, 0);
    rig.run(150);
    agree(rig, 0);
    rig.both(({ all }) => all({ needsUpdate: true }));
    rig.run(700);
    agree(rig, 5);
  });

  it.each<[string, Look, (stage: Stage, row: T.Mesh[]) => void]>([
    [
      'another fog of the same kind',
      { flatShading: true },
      ({ scene }) => void (scene.fog = new T.Fog('#ccd', 10, 200)),
    ],
    [
      'another environment of the same size',
      { flatShading: true },
      ({ scene }) => void (scene.environment = environmentMap()),
    ],
    [
      'a set that shares the material',
      { flatShading: true },
      ({ scene }, row) => {
        for (const { material } of row) scene.add(new T.InstancedMesh(box, material, 1));
      },
    ],
    [
      'the same, when it gains a first map',
      { map: texture() },
      ({ scene }, row) => {
        for (const { material } of row) scene.add(new T.InstancedMesh(box, material, 1));
      },
    ],
    [
      'a material thrown away and used again',
      { flatShading: true },
      (_, row) => {
        for (const { material } of row) (material as T.Material).dispose();
      },
    ],
  ])('leaves a change without a version to three, which may read it for %s', (_, look, why) => {
    const rig = twins((stage) => {
      stage.scene.fog = new T.Fog('#ccd', 10, 200);
      stage.scene.environment = environmentMap();
      return five(stage);
    });
    rig.run(150);
    agree(rig, 5);
    rig.both(({ all }) => all(look));
    agree(rig, 0);
    rig.both(({ row }, stage) => why(stage, row));
    agree(rig, 0);
    rig.run(150);
    agree(rig, 0);
  });

  it('compares a finish whole in turn, and at once while it keeps changing', () => {
    setVisualTerm('drawTurns', 1);
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const row = peers(stage, 8);
    stage.settle();
    const same = () => {
      const { packed, plain } = stage.compare();
      return packed.draws.join() === plain.draws.join();
    };
    /** Frames until a change is seen. */
    const late = (change: (m: T.MeshStandardMaterial, i: number) => void) =>
      row.map(({ material }, i) => {
        change(material, i);
        for (let n = 0; ; n++) if (same() || n > 9) return n;
      });
    // Its colours and its light, and whatever comes with a version: on every frame.
    const never = [0, 0, 0, 0, 0, 0, 0, 0];
    expect(late((m) => void m.color.setHex(0x336699))).toEqual(never);
    expect(late((m) => void (m.emissiveIntensity = 0.5))).toEqual(never);
    expect(late((m) => void m.emissive.setHex(0x111111))).toEqual(never);
    expect(late((m, i) => void (m.opacity = 0.1 * i))).toEqual(never);
    expect(late(() => void (stage.scene.environmentIntensity += 0.1))).toEqual(never);
    expect(late((m) => void Object.assign(m, { metalness: 0.2, needsUpdate: true }))).toEqual(
      never
    );
    // The rest when its turn comes. All have had one before the fourth frame.
    const first = late((m, i) => {
      stage.settle(i);
      m.roughness += 0.01;
    });
    expect([...new Set(first)].sort()).toEqual([0, 1, 2, 3]);
    // Then it is watched, whatever changes next: a finish, a side, or paint over it.
    expect(late((m) => void (m.roughness += 0.01))).toEqual(never);
    expect(late((m) => void (m.metalness += 0.01))).toEqual(never);
    // For as long as that goes on, and ten seconds more.
    stage.settle(590);
    expect(late((m) => void (m.roughness += 0.01))).toEqual(never);
    stage.settle(610);
    expect(Math.max(...late((m) => void (m.roughness += 0.01)))).toBeGreaterThan(0);
    // So is one whose side changes without a version, and it leaves its class.
    const { packed } = stage.pack.status();
    stage.settle(610);
    row[2].material.side = T.DoubleSide;
    stage.settle(4);
    expect(stage.pack.status().packed).toBe(packed - 1);
    expect(same()).toBe(true);
    stage.pack.dispose();
  });

  it('reads nothing afresh for what makes three read nothing', () => {
    const rig = twins((stage) => {
      const world = five(stage);
      stage.renderer.shadowMap.enabled = world.sun.castShadow = true;
      return world;
    });
    rig.run(150);
    agree(rig, 5);
    // An ambient light is one number more, in the programs there are.
    rig.both(({ ambient }) => void (ambient.visible = true));
    agree(rig, 5);
    rig.both(({ ambient, all }) => {
      ambient.visible = false;
      all({ flatShading: true });
    });
    rig.run(4);
    rig.both(({ ambient }) => void (ambient.visible = true));
    rig.run(700);
    agree(rig, 0);
    rig.both(({ all }) => all({ needsUpdate: true }));
    rig.run(700);
    agree(rig, 5);
    // The shadow map three asks about only as it picks a program: for the newcomer.
    rig.both((_, { renderer }) => void (renderer.shadowMap.enabled = false));
    agree(rig, 5);
    rig.both((_, stage) => void peers(stage, 1, (m) => void (m.flatShading = true)));
    rig.run(150);
    agree(rig, 5);
    // And for all of them under other lights.
    rig.both(({ lamp }) => void (lamp.visible = true));
    rig.run(700);
    agree(rig, 6);
  });

  it('reads whatever comes back into view as three then does', () => {
    const rig = twins((stage) => {
      const world = five(stage);
      stage.renderer.shadowMap.enabled = world.sun.castShadow = true;
      return world;
    });
    const show = (visible: boolean) =>
      rig.both(({ row }) => {
        for (const mesh of row) mesh.visible = visible;
      });
    const light = (visible: boolean) => {
      rig.both(({ lamp }) => void (lamp.visible = visible));
      rig.run(2);
    };
    // A program for either light.
    rig.run(150);
    light(true);
    rig.run(150);
    agree(rig, 5);
    // The lights changed and changed back meanwhile, so three takes the new shading at once.
    show(false);
    light(false);
    light(true);
    rig.both(({ all }) => all({ flatShading: true }));
    show(true);
    agree(rig, 0);
    rig.run(150);
    agree(rig, 5);
    // And now it takes the shadow map as it finds it, which their program was not made for.
    show(false);
    light(false);
    light(true);
    rig.both((_, { renderer }) => void (renderer.shadowMap.enabled = false));
    show(true);
    agree(rig, 0);
  });

  it('remembers what three read of a draw it no longer packs', () => {
    const rig = twins(five);
    rig.run(150);
    agree(rig, 5);
    rig.both(({ all }) => all({ flatShading: true }));
    agree(rig, 0);
    // Three reads them flat for the lamp, and keeps to that when they turn smooth again.
    rig.both(({ lamp }) => void (lamp.visible = true));
    agree(rig, 0);
    rig.both(({ all }) => all({ flatShading: false }));
    rig.run(700);
    agree(rig, 0);
  });

  it('compiles nothing under a shadow map three has not looked at', () => {
    const rig = twins((stage) => {
      const world = five(stage);
      stage.renderer.shadowMap.enabled = world.sun.castShadow = true;
      return world;
    });
    rig.run(2);
    rig.both((_, { renderer }) => void (renderer.shadowMap.enabled = false));
    rig.run(150);
    agree(rig, 0);
    rig.both(({ lamp }) => void (lamp.visible = true));
    rig.run(150);
    agree(rig, 5);
  });

  it.each([
    ['starts elsewhere', 12, 12],
    ['ends elsewhere', 6, 6],
  ])('sees at once that the drawn range of a geometry %s', (_, start, count) => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const row = peers(stage, 5);
    for (const mesh of row) {
      mesh.geometry = box.clone();
      mesh.geometry.setDrawRange(6, 12);
    }
    stage.settle();
    sameAsThree(stage, 5);
    row[0].geometry.setDrawRange(start, count);
    sameAsThree(stage, 4);
    stage.pack.dispose();
  });

  it('reads afresh what a hook lights inside the render', () => {
    const rig = twins(five);
    for (const visible of [true, false]) {
      rig.both(({ lamp }) => void (lamp.visible = visible));
      rig.run(150);
    }
    agree(rig, 5);
    rig.both(({ all, lamp }, { scene }) => {
      all({ flatShading: true });
      scene.onBeforeRender = () => void (lamp.visible = true);
    });
    agree(rig, 0);
    // Three made them flat in that one frame, and has no reason to look again.
    rig.both(({ all }, { scene }) => {
      all({ flatShading: false });
      scene.onBeforeRender = () => {};
    });
    rig.run(150);
    agree(rig, 0);
  });

  it('notices whatever three may pick a program by, once three does', () => {
    /** Another value of the same kind, or null for what the pack need not follow. */
    function other(name: string, value: unknown): unknown {
      if (name === 'envMap') return environmentMap();
      if (value !== null && typeof value === 'object')
        return 'isTexture' in value
          ? texture(3)
          : name === 'envMapRotation'
            ? new T.Euler(1)
            : null;
      if (typeof value === 'boolean') return !value;
      if (typeof value === 'number') return value + 1;
      if (/Map$/.test(name)) return texture(3);
      // (Not another than the default: three then gives that to all it compiles later.)
      return name === 'precision' ? 'highp' : name === 'clippingPlanes' ? [] : null;
    }
    const [map, envMap] = [texture(), environmentMap()];
    const base = () =>
      new T.MeshStandardMaterial({
        map,
        normalMap: map,
        lightMap: map,
        envMap,
        polygonOffset: true,
      });
    // Every field in which two materials may not share a class. (An unseen one three leaves out.)
    const fields = Object.keys(base()).filter((name) => {
      const m = base();
      const value = other(name, m[name as 'map']);
      if (value === null || name === 'visible') return false;
      Object.assign(m, { [name]: value });
      return refuseMaterial(m) !== null || materialKey(m) !== materialKey(base());
    });
    expect(fields.length).toBeGreaterThan(30);
    // Those a class may change between two draws, and those one program can serve besides.
    const alike = (level: number) =>
      fields.filter((name) => {
        const m = Object.assign(base(), { [name]: other(name, base()[name as 'map']) });
        return !refuseMaterial(m) && materialKey(m, [], level) === materialKey(base(), [], level);
      });
    const looks = ['map', 'normalMap', ...['', 'Factor', 'Units'].map((n) => `polygonOffset${n}`)];
    // Another class, but no other program.
    const paint = 'depthWrite';
    expect(alike(PROGRAM).sort()).toEqual([paint, ...looks]);
    const folds = ['aoMap', 'emissiveMap', 'envMap', 'envMapRotation', 'metalnessMap'];
    folds.push('roughnessMap', 'side', 'toneMapped', 'vertexColors');
    expect(alike(FOLDED).sort()).toEqual([paint, ...looks, ...folds].sort());
    const rig = twins((stage) => {
      const lamp = new T.PointLight();
      lamp.visible = false;
      stage.scene.add(new T.DirectionalLight(), lamp);
      const make = () =>
        [...fields, 'defines', ''].map((_, i) => {
          const mesh = new T.Mesh(box, base());
          mesh.position.x = (i - fields.length / 2) / 2;
          stage.scene.add(mesh);
          return mesh.material;
        });
      return { lamp, materials: make() };
    });
    const all = fields.length + 2;
    rig.run(150);
    agree(rig, all);
    rig.both(({ lamp }) => void (lamp.visible = true));
    rig.run(150);
    agree(rig, all);
    rig.both(({ lamp, materials }) => {
      fields.forEach((name, i) => {
        const m = materials[i];
        Object.assign(m, { [name]: other(name, m[name as 'map']) });
      });
      // In place, as a hook might.
      Object.assign(materials[fields.length].defines ?? {}, { EXTRA: 1 });
      lamp.visible = false;
    });
    // Its program for the day is ready, and only these still answer to it. (Colours are
    // copied afresh, and on the canvas tones are mapped for one and not for the other.
    // One is numbered between two draws that depend on their order.)
    const left = looks.length + folds.length - 2 + 1;
    agree(rig, left - 1);
    expect(rig.pack.status().aside).toBe(1);
    expect(rig.pack.status().evicted.material).toBe(all - left);
    rig.run(150);
    agree(rig, rig.pack.status().packed);
  });

  it('blends a clear member as three does once its colour comes multiplied', () => {
    const rig = twins((stage) => {
      stage.scene.add(new T.DirectionalLight());
      return lenses(stage, 6);
    });
    rig.run(150);
    agree(rig, 6);
    rig.both((row) => void (row[2].material.premultipliedAlpha = true));
    agree(rig, 5);
  });

  it.each<[string, Look, (m: T.MeshStandardMaterial) => Look]>([
    ['the other side', {}, () => ({ side: T.BackSide })],
    ['one more map', {}, (m) => ({ roughnessMap: m.map })],
    ['one map fewer', {}, () => ({ map: null })],
    ['no more light added', { blending: T.AdditiveBlending }, () => ({ blending: 1 })],
    ['no coverage from alpha', { alphaToCoverage: true }, () => ({ alphaToCoverage: false })],
  ])('shows %s as three does, before three compiles for it and after', (_, first, then) => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const shared = texture();
    const row = peers(
      stage,
      4,
      (m) => void Object.assign(m, { map: shared, normalMap: shared }, first)
    );
    stage.settle();
    sameAsThree(stage, 'blending' in first ? 0 : 4);
    for (const { material } of row) Object.assign(material, then(material));
    sameAsThree(stage, 0);
    stage.settle(700);
    sameAsThree(stage, 0);
    expect(stage.pack.status().packed).toBe(0);
    for (const { material } of row) material.needsUpdate = true;
    sameAsThree(stage, 0);
    stage.settle(700);
    sameAsThree(stage, 4);
    stage.pack.dispose();
  });

  it.each<[string, (stage: Stage) => void]>([
    [
      'another shader',
      (stage) => {
        const m = new T.MeshBasicMaterial();
        m.onBeforeCompile = () => {};
        pane(stage, m).position.y = 0;
      },
    ],
    ['a hook of its own', (stage) => void (pane(stage).onBeforeRender = () => {})],
    [
      'an end behind the eye',
      (stage) => {
        // From beyond the row on its right, across it, to behind the eye on its left:
        // there a projection turns over, and both ends come out on the right.
        const mesh = pane(stage);
        mesh.position.set(2.5, 6, -2.5);
        mesh.rotation.y = Math.atan2(-25, 105);
        mesh.scale.set(0.1, 0.1, 108);
      },
    ],
    [
      'points',
      (stage) => {
        const material = new T.PointsMaterial({ transparent: true });
        const points = new T.Points(box, material);
        points.position.set(0, 0, -2.5);
        stage.scene.add(points);
      },
    ],
  ])('passes no clear draw with %s, wherever it is', (_, add) => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    lenses(stage, 6);
    add(stage);
    stage.settle();
    expect(stage.pack.status()).toMatchObject({ packed: 6, proxies: 2 });
    sameAsThree(stage, 6);
    stage.pack.dispose();
  });

  const some = seeded(5);
  /** Instance values no other set has, at the version a first set of them is read at. */
  function rowsFrom(size: number, count: number) {
    const rows = new T.InstancedBufferAttribute(new Float32Array(size * count), size);
    const m = new T.Matrix4();
    for (let i = 0; i < count; i++)
      (size === 16
        ? m.makeTranslation(some.next(), some.next(), some.next())
        : new T.Color(some.next(), some.next(), some.next())
      ).toArray(rows.array, i * size);
    return rows;
  }

  /** The same, each a set of instances, no two alike. */
  function peerSets(stage: Stage, n: number, size: number, lift = 0) {
    return peers(stage, n).map((mesh, k) => {
      const set = new T.InstancedMesh(box, mesh.material, size);
      for (let i = 0; i < size; i++)
        set.setMatrixAt(i, new T.Matrix4().makeTranslation(i / size, lift + k / n, -i));
      mesh.removeFromParent();
      stage.scene.add(set);
      return set;
    });
  }

  /** The objects three binds state for in one frame with the pack on. */
  function boundIn(stage: Stage): Set<T.Object3D> {
    const bound = new Set<T.Object3D>();
    const { renderer } = stage;
    const direct = renderer.renderBufferDirect;
    renderer.renderBufferDirect = (...args) => {
      bound.add(args[4]);
      direct.apply(renderer, args);
    };
    stage.settle(1);
    renderer.renderBufferDirect = direct;
    return bound;
  }

  it('binds nothing for a set of no instances, once its program is current', () => {
    const stage = createStage();
    const lamp = new T.PointLight();
    stage.scene.add(new T.DirectionalLight(), lamp);
    const sets = peerSets(stage, 4, 2);
    sets[1].material.transparent = true;
    sets[2].onBeforeRender = () => {};
    for (const set of sets) set.count = 0;
    // As a stand-in that is only there to cast a shadow.
    sets[3].count = 2;
    Object.assign(sets[3].material, { colorWrite: false, depthWrite: false });
    stage.settle(4);
    const shown = () => {
      const bound = boundIn(stage);
      return sets.map((set) => bound.has(set));
    };
    expect(shown()).toEqual([false, false, true, false]);
    expect(stage.pack.status().idle).toBe(3);
    // Other light counts, another program: compiled now, as three would, not when it fills.
    lamp.visible = false;
    expect(shown()).toEqual([true, true, true, true]);
    expect(shown()).toEqual([false, false, true, false]);
    // So for whatever else three would have prepared, and once each time.
    const map = texture();
    for (const change of [
      () => void (sets[0].material.needsUpdate = true),
      () => void Object.assign(sets[0].material, { map, needsUpdate: true }),
      () => void (map.needsUpdate = true),
      () => void sets[0].setColorAt(0, new T.Color()),
      () => void (sets[0].material = new T.MeshStandardMaterial({ map })),
      // To all appearances the same again, but three has never seen this one.
      () => void (sets[0].material = new T.MeshStandardMaterial({ map })),
      () => void (sets[0].geometry = new T.BoxGeometry()),
    ]) {
      change();
      expect(shown()).toEqual([true, false, true, false]);
      expect(shown()).toEqual([false, false, true, false]);
    }
    sets[0].count = 1;
    expect(shown()).toEqual([true, false, true, false]);
    sets[3].visible = false;
    sameAsThree(stage, 0);
    stage.pack.dispose();
  });

  it.each<[string, (set: T.InstancedMesh) => void]>([
    ['other places', (set) => void (set.instanceMatrix = rowsFrom(16, set.instanceMatrix.count))],
    ['other tints', (set) => void (set.instanceColor = rowsFrom(3, set.instanceMatrix.count))],
    ['no tint', (set) => void (set.instanceColor = null)],
    ['fewer', (set) => void (set.count = 1)],
    ['none', (set) => void (set.count = 0)],
  ])('shows a set with %s at once', (what, change) => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const sets = peerSets(stage, 4, 3);
    for (const set of sets) set.instanceColor = rowsFrom(3, 3);
    stage.settle();
    sameAsThree(stage, 4);
    change(sets[0]);
    sameAsThree(stage, what === 'fewer' ? 4 : 3);
    stage.pack.dispose();
  });

  it('keeps a small set that never rests, and sends its instances once a frame', () => {
    const stage = createStage();
    const { scene, pack } = stage;
    scene.add(new T.DirectionalLight());
    // Three of the most that are copied on every frame, three of one more, and three clear ones.
    const [small, large, film] = [256, 257, 4].map((size, i) => peerSets(stage, 3, size, i * 4));
    for (const { material } of film) material.transparent = true;
    const movers = [small[0], large[0], film[0]];
    const sent = movers.map(({ instanceMatrix }) => {
      const count = { value: 0 };
      instanceMatrix.onUpload(() => count.value++);
      return count;
    });
    const m = new T.Matrix4();
    let frame = 0;
    const move = () => {
      frame++;
      for (const set of movers) {
        set.setMatrixAt(1, m.makeTranslation(0, frame / 100, 0));
        set.setColorAt(1, new T.Color().setHSL(frame / 100, 1, 0.5));
        for (const rows of [set.instanceMatrix, set.instanceColor])
          if (rows) rows.needsUpdate = true;
      }
    };
    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        move();
        stage.settle(1);
      }
    };
    run(400);
    expect(pack.status()).toMatchObject({ packed: 8, refused: { moving: 1 } });
    for (const count of sent) count.value = 0;
    run(10);
    // What is clear three has listed, and sent, before it is anyone's turn to ask.
    expect(sent.map(({ value }) => value)).toEqual([0, 10, 10]);
    for (let i = 0; i < 5; i++) {
      move();
      sameAsThree(stage, 8);
    }
    pack.dispose();
  });

  it('sends every instance of a set that crosses from one table row to the next', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    peerSets(stage, 3, 200);
    stage.settle();
    sameAsThree(stage, 3);
    stage.pack.dispose();
  });

  it('gives no two sets the same rows, whatever was given back before', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    peerSets(stage, 3, 4);
    stage.settle();
    // One more: the class is merged afresh and its first rows are free again.
    peerSets(stage, 1, 4);
    stage.settle();
    for (const side of [T.BackSide, T.DoubleSide])
      for (const set of peerSets(stage, 3, 4, side)) set.material.side = side;
    stage.settle();
    sameAsThree(stage, 10);
    stage.pack.dispose();
  });

  it('tints instances that were first coloured while they waited', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const sets = peerSets(stage, 4, 2);
    stage.settle(8);
    expect(stage.pack.status()).toMatchObject({ waiting: 4, chunks: 0 });
    sets[0].setColorAt(0, new T.Color('red'));
    sets[0].setColorAt(1, new T.Color('blue'));
    stage.settle();
    sameAsThree(stage, 3);
    stage.pack.dispose();
  });

  it('moves a waiting object to the class its material now belongs to', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const treated = (m: T.MeshStandardMaterial) => void applyWorldSurface(m, 'metal');
    const [late] = peers(stage, 1);
    peers(stage, 4, treated);
    stage.settle();
    expect(stage.pack.status()).toMatchObject({ waiting: 1, packed: 4 });
    treated(late.material);
    stage.settle();
    expect(stage.pack.status().waiting).toBe(0);
    sameAsThree(stage, 5);
    stage.pack.dispose();
  });

  it('reads a material whole again whenever three would', () => {
    const stage = createStage();
    const lamp = new T.PointLight();
    stage.scene.add(new T.DirectionalLight(), lamp);
    const [first] = peers(stage, 5);
    stage.settle();
    lamp.visible = false;
    stage.settle();
    sameAsThree(stage, 5);
    // Without a version bump three goes on with the program it has, so it draws this one...
    first.material.flatShading = true;
    sameAsThree(stage, 4);
    // ...until the lights have changed, even if they have since changed back.
    first.visible = false;
    for (const visible of [true, false]) {
      lamp.visible = visible;
      stage.settle(2);
    }
    first.visible = true;
    sameAsThree(stage, 4);
    stage.pack.dispose();
  });

  it('lets go of a class nothing has belonged to for a while', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const gone = peers(stage, 5);
    peers(stage, 4, (m) => void (m.flatShading = true));
    stage.settle();
    expect(stage.pack.status()).toMatchObject({ classes: 2, chunks: 2, packed: 9 });
    for (const mesh of gone) mesh.removeFromParent();
    stage.settle(950);
    expect(stage.pack.status()).toMatchObject({ classes: 2, chunks: 1, packed: 4 });
    stage.settle(950);
    expect(stage.pack.status()).toMatchObject({ classes: 1, chunks: 1, packed: 4 });
    peers(stage, 5);
    stage.settle();
    sameAsThree(stage, 9);
    stage.pack.dispose();
  });

  it('compiles nothing for lights or fog that a hook changes inside the render', () => {
    const stage = createStage();
    const { scene, renderer } = stage;
    scene.add(new T.DirectionalLight());
    const fog = (scene.fog = new T.Fog('#ccd', 10, 200));
    peers(stage, 6);
    stage.settle();
    expect(stage.pack.status().packed).toBe(6);
    scene.onBeforeRender = () => void (scene.fog = null);
    scene.onAfterRender = () => void (scene.fog = fog);
    const compile = vi.spyOn(renderer, 'compile');
    stage.settle();
    expect(compile).not.toHaveBeenCalled();
    sameAsThree(stage, 0);
    stage.pack.dispose();
  });

  it('counts one frame per update, whatever else renders the same view', () => {
    const stage = createStage();
    const { scene, camera, renderer, pack } = stage;
    furnish(stage, 17);
    // So many classes take longer than most scenes here.
    stage.settle(400);
    const { packed, signature } = pack.status();
    expect(packed).toBeGreaterThan(20);
    /** The frame, then a mask as ambient occlusion draws it: no opaque object, same view. */
    const frame = () => {
      pack.update(camera);
      renderer.render(scene, camera);
      const shown = scene.children.filter((o) => !('isLight' in o) && o.visible);
      for (const object of shown) object.visible = false;
      const mask = stage.draw();
      for (const object of shown) object.visible = true;
      return mask;
    };
    setVisualTerm('drawPack', 1);
    expect(frame().draws).toEqual([]);
    expect(pack.status().packed).toBe(packed);
    // A light that mounts later is still noticed, so the stall it causes is over at once.
    scene.add(new T.PointLight());
    for (let i = 0; i < 4; i++) frame();
    expect(pack.status().signature).not.toBe(signature);
    const { evicted } = pack.status();
    for (let i = 0; i < 160; i++) frame();
    expect(pack.status().packed).toBe(packed);
    expect(pack.status().evicted).toEqual(evicted);
    pack.dispose();
  });

  it.each([1, 0])('hides behind the mill front what three would (taken early: %i)', (gate) => {
    setVisualTerm('drawGate', gate);
    const stage = createStage();
    const { scene, camera, renderer } = stage;
    const release = installCasterCache(renderer);
    const views = batchLightBlocks(renderer);
    scene.add(new T.DirectionalLight());
    camera.position.set(0, 9, 104);
    camera.lookAt(0, 3, 50);
    camera.updateMatrixWorld();
    const walls = peers(stage, 3);
    walls.forEach((wall, i) => {
      wall.geometry = new T.BoxGeometry(60, 30, 1);
      wall.position.set(0, 10, 50 - i * 2);
      wall.userData.staticBatch = true;
    });
    for (const mesh of peers(stage, 12)) mesh.position.set(mesh.position.x, 3, 20);
    for (const mesh of peers(stage, 4)) mesh.position.set(mesh.position.x, 3, 60);
    const frame = (on: number) => {
      setVisualTerm('drawPack', on);
      views.update(camera, false);
      stage.pack.update(on ? camera : null);
      return stage.draw();
    };
    for (let i = 0; i < 160; i++) {
      // Seen from the side for a while: everything has to be met to be packed.
      camera.position.x = i < 120 ? 90 : 0;
      camera.lookAt(0, 3, 50);
      frame(1);
    }
    const packed = frame(1);
    expect(stage.pack.status().taken).toBe(gate * 5);
    const plain = frame(0);
    // One wall and what stands before it, of nineteen meshes in view.
    expect(plain.draws).toHaveLength(5);
    expect(packed.draws).toEqual(plain.draws);
    expect(packed.submissions).toBe(1);
    stage.pack.dispose();
    views.dispose();
    release();
  });

  it('leaves the ordinary draws in place until a program is ready, and if it never is', () => {
    for (const failing of [false, true]) {
      const stage = createStage({
        compilePolls: failing ? 0 : 1e6,
        failLink: (program) => failing && program.uniforms.has('millPackFrame'),
      });
      furnish(stage, 7);
      // They fail one after the other, a shared one first and then each in its own right.
      stage.settle(failing ? 400 : 160);
      const { packed, plain } = stage.compare();
      expect(packed.draws).toEqual(plain.draws);
      expect(packed.submissions).toBe(plain.submissions);
      const { programs } = stage.pack.status();
      expect(programs.failed.length > 0).toBe(failing);
      expect(programs.pending > 0).toBe(!failing);
      stage.pack.dispose();
    }
  });

  it('never draws a light state whose program turns out not to link', () => {
    const stage = createStage({
      compilePolls: 3,
      failLink: ({ uniforms, fragment }) =>
        uniforms.has('millPackFrame') && fragment.includes('pointLights[ 1 ]'),
    });
    const lamp = new T.PointLight();
    lamp.visible = false;
    stage.scene.add(new T.DirectionalLight(), lamp);
    peers(stage, 4);
    stage.settle();
    sameAsThree(stage, 4);
    // Off again while its program compiles, so another is drawn in the meantime.
    for (const [visible, frames] of [
      [true, 2],
      [false, 2],
      [true, 40],
    ] as const) {
      lamp.visible = visible;
      stage.settle(frames);
    }
    expect(stage.pack.status()).toMatchObject({
      packed: 0,
      programs: { failed: ['recorded failure'] },
    });
    sameAsThree(stage, 0);
    stage.pack.dispose();
  });

  it('gives everything back when a shader is not the one it knows', () => {
    const lights = T.ShaderChunk.lights_pars_begin;
    const stage = createStage();
    const { meshes, standard } = furnish(stage, 21);
    // These have no part in that.
    for (const mesh of meshes)
      if (mesh.material instanceof T.MeshBasicMaterial) [mesh.material] = standard;
    try {
      T.ShaderChunk.lights_pars_begin = lights.replace('uniform bool receiveShadow;', '');
      stage.settle(600);
    } finally {
      T.ShaderChunk.lights_pars_begin = lights;
    }
    const { programs, chunks, vertices, materials, waiting } = stage.pack.status();
    expect(new Set(programs.failed)).toEqual(new Set(['shader anchors']));
    expect({ chunks, vertices }).toEqual({ chunks: 0, vertices: 0 });
    // One row each for the few that never had company enough to be merged.
    expect(materials).toBeLessThanOrEqual(waiting);
    const { packed, plain } = stage.compare();
    expect(packed.draws).toEqual(plain.draws);
    stage.pack.dispose();
  });

  it('stands aside for other views, nested renders and a walk, and leaves no trace', () => {
    const stage = createStage();
    const { scene, camera, renderer, pack } = stage;
    furnish(stage, 11);
    stage.settle();
    expect(pack.status().packed).toBeGreaterThan(20);
    const children = [...scene.children];

    // On foot the caller passes null and every draw is three's own.
    pack.update(null);
    const alone = stage.draw();
    setVisualTerm('drawPack', 0);
    const plainly = stage.draw();
    expect(told(alone)).toEqual(told(plainly));
    expect(alone.submissions).toBe(plainly.submissions);
    setVisualTerm('drawPack', 1);

    // Another camera, and the same camera inside another scene's render.
    pack.update(camera);
    const other = camera.clone();
    renderer.render(scene, other);
    expect(scene.children).toEqual(children);
    const outer = new T.Scene();
    let nested: ReturnType<typeof stage.draw> | undefined;
    outer.onBeforeRender = () => void (nested ??= stage.draw());
    renderer.render(outer, camera);
    setVisualTerm('drawPack', 0);
    expect(nested?.draws).toEqual(stage.draw().draws);
    setVisualTerm('drawPack', 1);

    const { packed, plain } = stage.compare();
    expect(packed.draws).toEqual(plain.draws);
    expect(packed.submissions).toBeLessThan(plain.submissions - 20);
    pack.dispose();
  });

  it('has three walk a short list, and puts the scene back as it was', () => {
    const stage = createStage();
    const { scene, camera, renderer, pack } = stage;
    const { group } = furnish(stage, 17);
    let bone: T.Object3D = group;
    for (let i = 0; i < 40; i++) {
      const next = new T.Bone();
      bone.add(next);
      bone = next;
    }
    bone.add(new T.Mesh(box, new T.MeshStandardMaterial()));
    stage.settle();
    const { children } = scene;
    const copy = [...children];
    // Asked about its layers, it was walked through.
    let asked = 0;
    bone.layers.test = () => ++asked > 0;
    stage.settle(2);
    expect(asked).toBe(0);
    expect(pack.status().front).toMatchObject({ nodes: 43, rested: 0 });
    setVisualTerm('sceneFront', 0);
    stage.settle(2);
    expect(asked).toBe(2);
    setVisualTerm('sceneFront', 1);

    // The scene's own hook runs first: what it hides is hidden, and it may render too.
    const eye = camera.clone();
    eye.position.x += 9;
    let calls = 0;
    let within = false;
    const hook = () => {
      if (within) return;
      within = true;
      group.visible = (calls++ >> 1) % 2 === 0;
      const target = renderer.getRenderTarget();
      renderer.setRenderTarget(aside);
      renderer.render(scene, eye);
      renderer.setRenderTarget(target);
      within = false;
    };
    const aside = new T.WebGLRenderTarget(32, 32);
    scene.onBeforeRender = hook;
    for (let i = 0; i < 4; i++) {
      sameAsThree(stage, 20);
      expect(scene.children).toBe(children);
      expect(scene.onBeforeRender).toBe(hook);
    }
    expect(calls).toBe(8);
    expect(children).toEqual(copy);
    pack.dispose();
  });

  it('never draws twice after a render that threw', () => {
    const stage = createStage();
    const { scene, camera, renderer } = stage;
    furnish(stage, 13);
    stage.settle();
    const own = scene.children;
    const children = [...own];
    // Three stays a list level down from here on, over whatever that frame held.
    const trouble = () => {
      throw new Error('mid-frame');
    };
    const last = new T.Mesh(box, new T.MeshBasicMaterial());
    for (const [value, before] of [
      [0, false],
      [1, false],
      [1, true],
    ] as const) {
      // Once all is drawn, or while three still walks the scene.
      if (before) last.intersectsFrustum = trouble;
      else scene.onAfterRender = trouble;
      if (before) scene.add(last);
      setVisualTerm('drawPack', value);
      stage.pack.update(camera);
      expect(() => renderer.render(scene, camera)).toThrow('mid-frame');
      if (before) scene.remove(last);
      expect(scene.children).toBe(own);
      expect(own).toEqual(children);
      scene.onAfterRender = () => {};
      const { packed, plain } = stage.compare();
      expect(packed.draws).toEqual(plain.draws);
    }
    stage.pack.dispose();
  });

  it('shows the shadow pass every caster and none of its own meshes', () => {
    const casts: string[][] = [[], []];
    let arm = 0;
    const stage = createStage({
      onDraw(draw) {
        if (draw.count && draw.framebuffer) casts[arm].push(`${draw.first}:${draw.count}`);
      },
    });
    const world = furnish(stage, 5);
    stage.renderer.shadowMap.enabled = true;
    world.sun.castShadow = true;
    Object.assign(world.sun.shadow.camera, { left: -30, right: 30, bottom: -30, top: 30 });
    world.sun.shadow.camera.near = -60;
    for (const mesh of world.meshes) mesh.castShadow = true;
    stage.settle();
    expect(stage.pack.status().packed).toBeGreaterThan(20);
    casts[0] = [];
    for (arm = 0; arm < 2; arm++) {
      setVisualTerm('drawPack', 1 - arm);
      stage.pack.update(stage.camera);
      stage.renderer.render(stage.scene, stage.camera);
    }
    expect(casts[0].length).toBeGreaterThan(20);
    expect(casts[0]).toEqual(casts[1]);
    stage.pack.dispose();
  });

  it('packs again after the light count changes, without a wrong frame between', () => {
    const stage = createStage({ compilePolls: 3 });
    const { lamp } = furnish(stage, 3);
    // Its programs link one after another.
    stage.settle(320);
    const day = stage.pack.status().packed;
    expect(day).toBeGreaterThan(20);
    lamp.visible = true;
    const first = stage.compare();
    expect(first.packed.draws).toEqual(first.plain.draws);
    expect(first.packed.submissions).toBe(first.plain.submissions);
    stage.settle();
    expect(stage.pack.status().packed).toBe(day);
    const linked = stage.gl.calls.linked;
    // Back in a state it has drawn before, it packs on the first frame.
    for (const visible of [false, true, false]) {
      lamp.visible = visible;
      const back = stage.compare();
      expect(back.packed.draws).toEqual(back.plain.draws);
      expect(stage.pack.status().packed).toBe(day);
    }
    expect(stage.gl.calls.linked).toBe(linked);
    expect(stage.pack.status().evicted['program drift']).toBeUndefined();
    stage.pack.dispose();
  });

  it('keeps the GPU timer outside it, and gives everything back', () => {
    const stage = createStage();
    const { renderer, pack } = stage;
    furnish(stage, 9);
    const native = renderer.render;
    stage.settle(1);
    const wrapped = renderer.render;
    expect(wrapped).not.toBe(native);
    const timer = vi.fn((scene: T.Object3D, camera: T.Camera) =>
      wrapped.call(renderer, scene, camera)
    );
    renderer.render = timer;
    setVisualTerm('drawPack', 0);
    setVisualTerm('drawPack', 1);
    stage.settle();
    expect(renderer.render).toBe(timer);
    expect(pack.status().packed).toBeGreaterThan(20);
    renderer.render = wrapped;
    const { geometries } = renderer.info.memory;
    pack.dispose();
    expect(renderer.render).toBe(native);
    expect(renderer.info.memory.geometries).toBeLessThan(geometries);
    stage.draw();
  });

  it('asks each frame whether it may begin, and does nothing until then', () => {
    const { renderer, scene, camera, pack: other } = createStage();
    other.dispose();
    scene.add(new T.DirectionalLight());
    let allowed = false;
    const start = vi.fn(() => allowed);
    const pack = createDrawPack(renderer, scene, start);
    setVisualTerm('drawPack', 1);
    const { programs, memory } = renderer.info;
    const frame = () => {
      pack.update(camera);
      renderer.render(scene, camera);
    };
    for (let i = 0; i < 50; i++) frame();
    expect(start).toHaveBeenCalledTimes(50);
    const held = [programs?.length, memory.geometries, memory.textures];
    expect(held).toEqual([0, 0, 0]);
    allowed = true;
    for (let i = 0; i < 5; i++) frame();
    expect(start).toHaveBeenCalledTimes(51);
    pack.dispose();
  });

  it('does nothing without the multi-draw extension', () => {
    const stage = createStage({ multiDraw: false });
    furnish(stage, 2);
    const native = stage.renderer.render;
    stage.settle(40);
    expect(stage.renderer.render).toBe(native);
    expect(stage.pack.status().installed).toBe(false);
  });

  it('builds again after a lost context', () => {
    const stage = createStage();
    furnish(stage, 4);
    stage.settle();
    const before = stage.pack.status().packed;
    expect(before).toBeGreaterThan(20);
    stage.gl.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(stage.pack.status().packed).toBe(0);
    stage.settle();
    expect(stage.pack.status().packed).toBe(before);
    const { packed, plain } = stage.compare();
    expect(packed.draws).toEqual(plain.draws);
    stage.pack.dispose();
  });

  it('keeps paint on top after a render that threw', () => {
    const stage = createStage();
    const { scene, camera, renderer, pack } = stage;
    scene.add(new T.DirectionalLight());
    const floors = peers(stage, 4);
    const [paint] = peers(stage, 1, (m) => {
      m.depthWrite = false;
      m.onBeforeRender = () => {};
    });
    paint.position.copy(floors[1].position);
    stage.settle();
    sameAsThree(stage, 4);
    scene.onAfterRender = () => {
      throw new Error('mid-frame');
    };
    setVisualTerm('drawPack', 1);
    pack.update(camera);
    expect(() => renderer.render(scene, camera)).toThrow('mid-frame');
    scene.onAfterRender = () => {};
    // And for good: a hundred frames later still.
    stage.settle(100);
    sameAsThree(stage, 4);
    pack.dispose();
  });

  it('leaves an object as quick to read as it was', () => {
    setFlagsFromString('--allow-natives-syntax');
    const quick = new Function('a', 'return %HasFastProperties(a)');
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    const row = peers(stage, 4);
    stage.settle();
    expect(row.map((mesh) => quick(mesh))).toEqual([true, true, true, true]);
    stage.pack.dispose();
    expect(row.map((mesh) => quick(mesh))).toEqual([true, true, true, true]);
    expect(row.every((mesh) => mesh.intersectsFrustum === T.Mesh.prototype.intersectsFrustum)).toBe(
      true
    );
  });

  it('does nothing while the context is lost', () => {
    const stage = createStage();
    stage.scene.add(new T.DirectionalLight());
    peers(stage, 4);
    stage.settle(35);
    const gl = stage.renderer.getContext() as unknown as { isContextLost(): boolean };
    Object.defineProperty(gl, 'isContextLost', { value: () => true, configurable: true });
    const { linked } = stage.gl.calls;
    setVisualTerm('drawPack', 1);
    for (let i = 0; i < 100; i++) stage.pack.update(stage.camera);
    expect(gl.isContextLost()).toBe(true);
    expect(stage.gl.calls.linked).toBe(linked);
    stage.pack.dispose();
  });
});
