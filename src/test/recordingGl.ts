/**
 * A WebGL2 context that draws nothing and remembers what each draw would read.
 *
 * It lets a test run three's real renderer, shader assembly and state caches
 * included, and then ask of every submission: which program, which uniform
 * values, which vertices, which textures, which cull and offset state. It knows
 * only what those questions need: a uniform counts as active if its declaration
 * survives the preprocessor, an attribute if something else names it too, structs
 * (the lights) are skipped, and only float RGBA textures keep their texels.
 *
 * It is stricter than a real context in one way: a uniform set for a program
 * that is not in use throws, where GL would raise INVALID_OPERATION and carry on.
 */

const UNIFORM_TYPES: Record<string, number> = {
  float: 0x1406,
  vec2: 0x8b50,
  vec3: 0x8b51,
  vec4: 0x8b52,
  mat2: 0x8b5a,
  mat3: 0x8b5b,
  mat4: 0x8b5c,
  int: 0x1404,
  bool: 0x8b56,
  uint: 0x1405,
  sampler2D: 0x8b5e,
  sampler2DShadow: 0x8b62,
  samplerCube: 0x8b60,
  samplerCubeShadow: 0x8dc5,
  sampler2DArray: 0x8dc1,
  sampler2DArrayShadow: 0x8dc4,
  sampler3D: 0x8b5f,
};
const COMPLETION_STATUS_KHR = 0x91b1;

export interface GlTexture {
  id: number;
  width: number;
  height: number;
  texels: Float32Array | null;
  /** The first four numbers of what was last written at its corner, whatever its format. */
  corner: number[];
}
export interface GlBuffer {
  data: (ArrayLike<number> & ArrayBufferView) | null;
  /** Unique to these contents: every write takes a new one. */
  stamp: number;
}
interface Pointer {
  buffer: GlBuffer;
  size: number;
  stride: number;
  offset: number;
  normalized: boolean;
}
export interface GlProgram {
  vertex: string;
  fragment: string;
  /** Macros defined at the end of the fragment stage. */
  defines: Set<string>;
  uniforms: Map<string, { type: number; size: number }>;
  attributes: Map<string, number>;
  values: Map<string, number | number[]>;
  polls: number;
}
export interface GlDraw {
  program: GlProgram;
  elements: GlBuffer | null;
  pointers: (Pointer | undefined)[];
  first: number;
  count: number;
  instances: number;
  /** `gl_DrawID`, or -1 for a draw that is not part of a multi-draw. */
  drawId: number;
  framebuffer: unknown;
}

/** `defined`, comparisons and arithmetic on integers: all that three's chunks use. */
function evaluate(text: string, defines: Map<string, string>): number {
  const expanded = text
    .replace(/defined\s*(?:\(\s*(\w+)\s*\)|(\w+))/g, (_, a, b) => (defines.has(a ?? b) ? '1' : '0'))
    .replace(/\b[A-Za-z_]\w*\b/g, (name) => {
      const value = defines.get(name);
      return value !== undefined && /^\s*\(?\s*-?\d+\s*\)?\s*$/.test(value) ? value : '0';
    });
  const tokens = expanded.match(/\d+|\|\||&&|[=!<>]=|[-+*/%!()<>]/g) ?? [];
  let at = 0;
  const levels: Record<string, (a: number, b: number) => number>[] = [
    { '||': (a, b) => Number(a || b ? 1 : 0) },
    { '&&': (a, b) => Number(a && b ? 1 : 0) },
    { '==': (a, b) => Number(a === b), '!=': (a, b) => Number(a !== b) },
    {
      '<': (a, b) => Number(a < b),
      '>': (a, b) => Number(a > b),
      '<=': (a, b) => Number(a <= b),
      '>=': (a, b) => Number(a >= b),
    },
    { '+': (a, b) => a + b, '-': (a, b) => a - b },
    { '*': (a, b) => a * b, '/': (a, b) => Math.trunc(a / b), '%': (a, b) => a % b },
  ];
  function parse(level: number): number {
    if (level === levels.length) {
      const token = tokens[at++];
      if (token === '!') return parse(level) ? 0 : 1;
      if (token === '-') return -parse(level);
      if (token !== '(') return Number(token ?? 0);
      const inner = parse(0);
      at++;
      return inner;
    }
    let value = parse(level + 1);
    while (levels[level][tokens[at]]) value = levels[level][tokens[at++]](value, parse(level + 1));
    return value;
  }
  return parse(0);
}

/** Just enough preprocessor to know which declarations survive. */
export function preprocessGlsl(source: string): {
  text: string;
  defines: Map<string, string>;
  /** What the macros say, those that take arguments too. */
  macros: string;
} {
  const defines = new Map<string, string>();
  const macros: string[] = [];
  const stack: { live: boolean; taken: boolean; outer: boolean }[] = [];
  const text: string[] = [];
  for (const line of source.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')) {
    const plain = line.replace(/\/\/.*$/, '');
    const directive = plain.match(/^\s*#\s*(\w+)\s*(.*?)\s*$/);
    const top = stack[stack.length - 1];
    const live = !top || top.live;
    if (!directive) {
      if (live) text.push(plain);
      continue;
    }
    const [, word, rest] = directive;
    if (word === 'if' || word === 'ifdef' || word === 'ifndef') {
      const holds =
        live &&
        (word === 'if' ? evaluate(rest, defines) !== 0 : defines.has(rest) === (word === 'ifdef'));
      stack.push({ live: holds, taken: holds, outer: live });
    } else if (word === 'elif' || word === 'else') {
      const holds = top.outer && !top.taken && (word === 'else' || evaluate(rest, defines) !== 0);
      top.live = holds;
      top.taken ||= holds;
    } else if (word === 'endif') stack.pop();
    else if (live && word === 'define') {
      const [, name, args, value] = rest.match(/^(\w+)(\([^)]*\))?\s*(.*)$/) as RegExpMatchArray;
      defines.set(name, args ? '' : value);
      macros.push(value);
    } else if (live && word === 'undef') defines.delete(rest);
  }
  if (stack.length) throw new Error('unbalanced #if');
  return { text: text.join('\n'), defines, macros: macros.join('\n') };
}

/** How often each name stands for what is declared outside: not where a function has its own. */
function countNames(text: string): Map<string, number> {
  const named = new Map<string, number>();
  let depth = 0;
  let open = false;
  let own: string[] = [];
  for (const [token] of text.matchAll(/[A-Za-z_]\w*|[(){};]/g)) {
    if (token === '{') depth++;
    else if (token === '}') depth--;
    else if (!depth && token === '(') open = true;
    else if (!depth && token === ')') open = false;
    else if (open) own.push(token);
    else if (/\w/.test(token) && !own.includes(token))
      named.set(token, (named.get(token) ?? 0) + 1);
    if (!depth && (token === '}' || token === ';')) own = [];
  }
  return named;
}

function declarations(source: string, keyword: 'uniform' | 'attribute') {
  const { text, defines, macros } = preprocessGlsl(source);
  const pattern = new RegExp(
    `\\b${keyword}\\s+(?:(?:lowp|mediump|highp)\\s+)?(\\w+)\\s+(\\w+)\\s*(?:\\[([^\\]]+)\\])?\\s*;`,
    'g'
  );
  const named = keyword === 'attribute' ? countNames(`${text}\n${macros}`) : null;
  const found = [...text.matchAll(pattern)]
    .map(([, type, name, size]) => ({ type, name, size: size ? evaluate(size, defines) : 0 }))
    // Where a macro has its name, everyone else reads something else.
    .filter(({ name }) => !defines.has(name) && named?.get(name) !== 1);
  return { found, defines };
}

/** One count for all recorders: a stamp may be remembered longer than the recorder it came from. */
let nextId = 1;

export function createRecordingGl(
  options: {
    /** Called for every submission, once per sub-draw of a multi-draw. */
    onDraw?: (draw: GlDraw) => void;
    /** Times a program answers "still compiling" before it is ready. */
    compilePolls?: number;
    /** Programs whose link should fail. */
    failLink?: (program: GlProgram) => boolean;
    multiDraw?: boolean;
  } = {}
) {
  const constants = new Map<string, number>();
  const known: Record<string, number> = {
    TRIANGLES: 4,
    UNSIGNED_BYTE: 0x1401,
    UNSIGNED_SHORT: 0x1403,
    UNSIGNED_INT: 0x1405,
    FLOAT: 0x1406,
  };
  // Spaced out: three adds small offsets to TEXTURE0 and the cube faces.
  let nextConstant = 1 << 20;
  const constant = (name: string): number => {
    let value = constants.get(name) ?? known[name];
    if (value === undefined) value = nextConstant += 4096;
    constants.set(name, value);
    return value;
  };
  const nameOf = (value: number) => [...constants].find(([, v]) => v === value)?.[0];
  const bytesOf = (type: number) => (type === 0x1405 ? 4 : type === 0x1403 ? 2 : 1);

  let program: GlProgram | null = null;
  let array: GlBuffer | null = null;
  const fallback = { elements: null as GlBuffer | null, pointers: [] as (Pointer | undefined)[] };
  let vao = fallback;
  let unit = 0;
  const units = new Map<string, GlTexture | null>();
  const store = new Map<number, number>();
  const state = new Map<string, unknown>();
  const enabled = new Set<string>();
  let framebuffer: unknown = null;
  const calls = { uniform: 0, draw: 0, program: 0, texSubImage2D: 0, linked: 0 };

  const element = constant('ELEMENT_ARRAY_BUFFER');
  const bound = (target: number) => (target === element ? vao.elements : array);
  const texture = (target: number) => units.get(`${unit}:${target}`);

  function draw(first: number, count: number, instances: number, drawId: number, indexed: boolean) {
    calls.draw++;
    if (!program) throw new Error('draw without a program');
    if (indexed && !vao.elements) throw new Error('indexed draw without an index buffer');
    options.onDraw?.({
      program,
      elements: indexed ? vao.elements : null,
      pointers: vao.pointers,
      first,
      count,
      instances,
      drawId,
      framebuffer,
    });
  }

  function setUniform(
    location: { program: GlProgram; name: string } | null,
    value: number | number[]
  ) {
    calls.uniform++;
    if (!location) return;
    if (location.program !== program)
      throw new Error(`uniform ${location.name}: program not in use`);
    location.program.values.set(location.name, value);
  }

  const multiDraw = {
    multiDrawElementsWEBGL(
      _mode: number,
      counts: Int32Array,
      c: number,
      type: number,
      offsets: Int32Array,
      o: number,
      n: number
    ) {
      for (let i = 0; i < n; i++) draw(offsets[o + i] / bytesOf(type), counts[c + i], 1, i, true);
    },
    multiDrawElementsInstancedWEBGL(
      _mode: number,
      counts: Int32Array,
      c: number,
      type: number,
      offsets: Int32Array,
      o: number,
      instances: Int32Array,
      k: number,
      n: number
    ) {
      for (let i = 0; i < n; i++)
        draw(offsets[o + i] / bytesOf(type), counts[c + i], instances[k + i], i, true);
    },
    multiDrawArraysWEBGL() {},
    multiDrawArraysInstancedWEBGL() {},
  };

  let provoking: 'first' | 'last' = 'last';
  const provokingVertex = {
    FIRST_VERTEX_CONVENTION_WEBGL: 0x8e4d,
    LAST_VERTEX_CONVENTION_WEBGL: 0x8e4e,
    provokingVertexWEBGL: (mode: number) => void (provoking = mode === 0x8e4d ? 'first' : 'last'),
  };

  const methods: Record<string, unknown> = {
    getExtension(name: string) {
      if (name === 'WEBGL_multi_draw') return options.multiDraw === false ? null : multiDraw;
      if (name === 'WEBGL_provoking_vertex') return provokingVertex;
      if (name === 'KHR_parallel_shader_compile') return { COMPLETION_STATUS_KHR };
      return name === 'EXT_color_buffer_float' ? {} : null;
    },
    getContextAttributes: () => ({ alpha: true, antialias: false, depth: true, stencil: false }),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getParameter(value: number) {
      const name = nameOf(value) ?? '';
      if (name === 'VERSION') return 'WebGL 2.0 (recording)';
      if (name === 'SCISSOR_BOX' || name === 'VIEWPORT') return new Int32Array([0, 0, 640, 360]);
      if (/^MAX_.*UNITS$/.test(name)) return 64;
      return name.startsWith('MAX_') ? 4096 : 0;
    },
    getError: () => 0,
    isContextLost: () => false,

    createShader: (type: number) => ({ type, source: '' }),
    shaderSource: (shader: { source: string }, source: string) => (shader.source = source),
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    createProgram: (): GlProgram => ({
      vertex: '',
      fragment: '',
      defines: new Set(),
      uniforms: new Map(),
      attributes: new Map(),
      values: new Map(),
      polls: 0,
    }),
    attachShader(target: GlProgram, shader: { type: number; source: string }) {
      target[shader.type === constant('VERTEX_SHADER') ? 'vertex' : 'fragment'] = shader.source;
    },
    linkProgram(target: GlProgram) {
      calls.linked++;
      const vertex = declarations(target.vertex, 'uniform');
      const fragment = declarations(target.fragment, 'uniform');
      target.defines = new Set(fragment.defines.keys());
      for (const { type, name, size } of [...vertex.found, ...fragment.found])
        if (UNIFORM_TYPES[type]) target.uniforms.set(name, { type: UNIFORM_TYPES[type], size });
      let location = 0;
      for (const { type, name } of declarations(target.vertex, 'attribute').found) {
        target.attributes.set(name, location);
        location += type === 'mat4' ? 4 : 1;
      }
    },
    getProgramInfoLog: (target: GlProgram) =>
      options.failLink?.(target) ? 'recorded failure' : '',
    getProgramParameter(target: GlProgram, value: number) {
      if (value === COMPLETION_STATUS_KHR) return target.polls++ >= (options.compilePolls ?? 0);
      const name = nameOf(value);
      if (name === 'ACTIVE_UNIFORMS') return target.uniforms.size;
      if (name === 'ACTIVE_ATTRIBUTES') return target.attributes.size;
      return name === 'LINK_STATUS' ? !options.failLink?.(target) : true;
    },
    getActiveUniform(target: GlProgram, i: number) {
      const [name, { type, size }] = [...target.uniforms][i];
      return { name: size ? `${name}[0]` : name, type, size: Math.max(size, 1) };
    },
    getUniformLocation(target: GlProgram, name: string) {
      const plain = name.replace(/\[0\]$/, '');
      return target.uniforms.has(plain) ? { program: target, name: plain } : null;
    },
    getActiveAttrib: (target: GlProgram, i: number) => ({
      name: [...target.attributes][i][0],
      type: known.FLOAT,
      size: 1,
    }),
    getAttribLocation: (target: GlProgram, name: string) => target.attributes.get(name) ?? -1,
    useProgram(next: GlProgram | null) {
      calls.program++;
      program = next;
    },

    createBuffer: (): GlBuffer => ({ data: null, stamp: 0 }),
    bindBuffer(target: number, buffer: GlBuffer | null) {
      if (target === element) vao.elements = buffer;
      else array = buffer;
    },
    bufferData(target: number, data: Float32Array | number) {
      const buffer = bound(target);
      if (!buffer) return;
      buffer.data = typeof data === 'number' ? new Float32Array(data / 4) : data.slice();
      buffer.stamp = nextId++;
    },
    bufferSubData(target: number, at: number, data: Float32Array, from = 0, length = data.length) {
      const buffer = bound(target) as GlBuffer;
      const into = buffer.data as Float32Array;
      into.set(data.subarray(from, from + length), at / into.BYTES_PER_ELEMENT);
      buffer.stamp = nextId++;
    },
    createVertexArray: () => ({ elements: null, pointers: [] }),
    bindVertexArray: (next: typeof vao | null) => (vao = next ?? fallback),
    vertexAttribPointer(
      location: number,
      size: number,
      _type: number,
      normalized: boolean,
      stride: number,
      offset: number
    ) {
      vao.pointers[location] = { buffer: array as GlBuffer, size, stride, offset, normalized };
    },

    createTexture: (): GlTexture => ({
      id: nextId++,
      width: 0,
      height: 0,
      texels: null,
      corner: [],
    }),
    activeTexture: (value: number) => (unit = value - constant('TEXTURE0')),
    bindTexture: (target: number, value: GlTexture | null) => units.set(`${unit}:${target}`, value),
    pixelStorei: (name: number, value: number) => store.set(name, value),
    texStorage2D(target: number, _levels: number, format: number, width: number, height: number) {
      const into = texture(target);
      if (!into) return;
      into.width = width;
      into.height = height;
      if (format === constant('RGBA32F')) into.texels = new Float32Array(width * height * 4);
    },
    texSubImage2D(...args: unknown[]) {
      calls.texSubImage2D++;
      const [target, , x, y, width, height] = args as number[];
      const into = texture(target);
      const data = args[8];
      if (into && !x && !y && ArrayBuffer.isView(data))
        into.corner = Array.from((data as Uint8Array).subarray(0, 4));
      if (!into?.texels || !(data instanceof Float32Array)) return;
      const pitch = store.get(constant('UNPACK_ROW_LENGTH')) || width;
      const skipX = store.get(constant('UNPACK_SKIP_PIXELS')) ?? 0;
      const skipY = store.get(constant('UNPACK_SKIP_ROWS')) ?? 0;
      for (let row = 0; row < height; row++) {
        const from = ((skipY + row) * pitch + skipX) * 4;
        into.texels.set(data.subarray(from, from + width * 4), ((y + row) * into.width + x) * 4);
      }
    },

    createFramebuffer: () => ({ id: nextId++ }),
    bindFramebuffer: (_target: number, next: unknown) => (framebuffer = next),
    checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
    enable: (value: number) => enabled.add(nameOf(value) ?? ''),
    disable: (value: number) => enabled.delete(nameOf(value) ?? ''),
    frontFace: (value: number) => state.set('frontFace', nameOf(value)),
    cullFace: (value: number) => state.set('cullFace', nameOf(value)),
    polygonOffset: (factor: number, units: number) => state.set('offset', `${factor},${units}`),
    depthMask: (writes: boolean) => state.set('depthMask', writes),
    blendFunc: (...factors: number[]) => state.set('blend', factors.map(nameOf).join()),
    blendFuncSeparate: (...factors: number[]) => state.set('blend', factors.map(nameOf).join()),

    drawElements: (_mode: number, count: number, type: number, offset: number) =>
      draw(offset / bytesOf(type), count, 1, -1, true),
    drawElementsInstanced: (
      _mode: number,
      count: number,
      type: number,
      offset: number,
      n: number
    ) => draw(offset / bytesOf(type), count, n, -1, true),
    drawArrays: (_mode: number, first: number, count: number) => draw(first, count, 1, -1, false),
    drawArraysInstanced: (_mode: number, first: number, count: number, n: number) =>
      draw(first, count, n, -1, false),
  };
  for (const name of ['1f', '2f', '3f', '4f', '1i', '2i', '3i', '4i', '1ui'])
    methods[`uniform${name}`] = (location: never, ...values: number[]) =>
      setUniform(location, values.length === 1 ? Number(values[0]) : values);
  for (const name of ['1fv', '2fv', '3fv', '4fv', '1iv', '2iv', '3iv', '4iv'])
    methods[`uniform${name}`] = (location: never, value: ArrayLike<number>) =>
      setUniform(location, Array.from(value));
  for (const name of ['2fv', '3fv', '4fv'])
    methods[`uniformMatrix${name}`] = (location: never, _: boolean, value: ArrayLike<number>) =>
      setUniform(location, Array.from(value));

  const canvas = document.createElement('canvas');
  const context = new Proxy(methods, {
    get(target, property) {
      if (typeof property !== 'string') return undefined;
      if (property === 'canvas') return canvas;
      if (property === 'drawingBufferWidth') return 640;
      if (property === 'drawingBufferHeight') return 360;
      if (/^[A-Z][A-Z0-9_]+$/.test(property)) return constant(property);
      return (target[property] ??= () => null);
    },
  }) as unknown as WebGL2RenderingContext;

  return {
    canvas,
    context,
    calls,
    /** The corner of a triangle its `flat` values come from. */
    provoking: () => provoking,
    /** The texture a sampler uniform reads at this moment. */
    sampled(from: GlProgram, name: string, target = 'TEXTURE_2D'): GlTexture | null {
      const slot = from.values.get(name);
      return units.get(`${slot}:${constant(target)}`) ?? null;
    },
    /** Coverage, cull, winding, offset, blend and depth-write state now, as one string. */
    rasterState(): string {
      const offset = enabled.has('POLYGON_OFFSET_FILL') ? state.get('offset') : 'none';
      const cull = enabled.has('CULL_FACE') ? state.get('cullFace') : 'none';
      const covers = enabled.has('SAMPLE_ALPHA_TO_COVERAGE') ? 'coverage ' : '';
      const depth = state.get('depthMask') === false ? 'no-depth' : 'depth';
      const blend = enabled.has('BLEND') ? `${state.get('blend')} true` : 'false';
      return `${covers}${cull} ${state.get('frontFace')} ${offset} ${blend} ${depth}`;
    },
  };
}

/** An attribute as the vertex stage would fetch it, or null when not bound. */
export function fetchAttribute(
  draw: GlDraw,
  name: string,
  index: number,
  column = 0
): number[] | null {
  const location = draw.program.attributes.get(name);
  const pointer = location === undefined ? undefined : draw.pointers[location + column];
  const data = pointer?.buffer?.data;
  if (!pointer || !data) return null;
  const size = data.byteLength / data.length;
  const stride = pointer.stride ? pointer.stride / size : pointer.size;
  const at = pointer.offset / size + index * stride;
  const raw = Array.from({ length: pointer.size }, (_, i) => data[at + i]);
  if (!pointer.normalized) return raw;
  const whole = 2 ** (size * 8 - Number(/^Int/.test(data.constructor.name))) - 1;
  return raw.map((v) => Math.max(v / whole, -1));
}
