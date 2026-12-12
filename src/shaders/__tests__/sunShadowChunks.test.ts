import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  encodeShadowMode,
  installSunShadowChunks,
  patchShadowParsFragment,
  SHADOW_EDGE,
  STOCK_FILTER_MODE,
  patchShadowParsVertex,
  patchShadowVertex,
  TENT_MAX_RADIUS,
} from '../sunShadowChunks';

// Untouched copies: the module may already have installed into THREE.ShaderChunk.
const STOCK = {
  parsVertex: THREE.ShaderChunk.shadowmap_pars_vertex,
  vertex: THREE.ShaderChunk.shadowmap_vertex,
  parsFragment: THREE.ShaderChunk.shadowmap_pars_fragment,
};

describe('sun shadow chunks', () => {
  it('patches the installed three chunks (a renamed anchor throws, never a silent no-op)', () => {
    expect(patchShadowParsVertex(STOCK.parsVertex)).toContain('varying vec3 shdInnerCoord;');
    const vertex = patchShadowVertex(STOCK.vertex);
    expect(vertex).toContain('shdStripStash( directionalShadowMatrix[ i ] ) * shadowWorldPosition');
    expect(vertex).toContain('shdInnerCoord = vec3(');
    // The stock directional multiply, which would read the stash row as w, is gone.
    expect(vertex).not.toContain('= directionalShadowMatrix[ i ] * shadowWorldPosition');
    const fragment = patchShadowParsFragment(STOCK.parsFragment);
    expect(fragment).toContain('float shdPCF(');
    expect(fragment).toContain('float shdStockPCF(');
    expect(fragment.match(/float getShadow\( sampler2DShadow/g)).toHaveLength(1);
    // VSM and BASIC paths, and the renderer's PCF contract, are untouched.
    expect(fragment).toContain('SHADOWMAP_TYPE_PCF');
    expect(fragment).toContain('#elif defined( SHADOWMAP_TYPE_VSM )');
  });

  it('keeps the directional loop unrollable and the point loop intact', () => {
    const vertex = patchShadowVertex(STOCK.vertex);
    expect(vertex.match(/#pragma unroll_loop_start/g)).toHaveLength(
      STOCK.vertex.match(/#pragma unroll_loop_start/g)?.length ?? 0
    );
    expect(vertex).toContain(
      'vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;'
    );
  });

  it('is idempotent', () => {
    installSunShadowChunks();
    const once = {
      a: THREE.ShaderChunk.shadowmap_pars_vertex,
      b: THREE.ShaderChunk.shadowmap_vertex,
      c: THREE.ShaderChunk.shadowmap_pars_fragment,
    };
    installSunShadowChunks();
    expect(THREE.ShaderChunk.shadowmap_pars_vertex).toBe(once.a);
    expect(THREE.ShaderChunk.shadowmap_vertex).toBe(once.b);
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toBe(once.c);
  });

  it('sizes the atlas from the bound texture, never the square directional uniform', () => {
    // three binds a DirectionalLight's `shadowMapSize` to `shadow.mapSize`, the
    // square tile, so an atlas test or a texel size read from it is always wrong
    // for the 2 x 1 atlas (the inner cascade was drawn and never read).
    const fragment = patchShadowParsFragment(STOCK.parsFragment);
    const start = fragment.indexOf('float getShadow( sampler2DShadow');
    const body = fragment.slice(fragment.indexOf('{', start), fragment.indexOf('#elif', start));
    expect(body).toContain('vec2 shdMapSize = vec2( textureSize( shadowMap, 0 ) );');
    expect(body).toMatch(/bool atlas = [^;]*shdMapSize\.x > 1\.5 \* shdMapSize\.y;/);
    expect(body).not.toContain('shadowMapSize');
    expect(body.match(/shdPCF\(/g)).toHaveLength(3);
    expect(body.match(/shdPCF\([^;]*shdMapSize, shadowRadius, stock \)/g)).toHaveLength(3);
  });

  it('keeps the tent at one texel and hands wide radii to the stock disc', () => {
    const fragment = patchShadowParsFragment(STOCK.parsFragment);
    expect(fragment).toContain(
      `if ( stock || shadowRadius > ${TENT_MAX_RADIUS.toFixed(4)} ) return shdStockPCF(`
    );
    // A spread tent leaves gaps between its 2 x 2 hardware footprints.
    expect(fragment).not.toContain('spread');
    // The stock disc scales per axis, so the 2:1 atlas gets round taps.
    expect(fragment).toContain('vec2 radius = shadowRadius * texelSize;');
  });

  it('declares every varying it writes on both sides', () => {
    installSunShadowChunks();
    for (const name of ['shdInnerCoord', 'shdShadowMode', 'shdShadowEdge']) {
      expect(THREE.ShaderChunk.shadowmap_pars_vertex).toContain(name);
      expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain(name);
    }
  });

  it('carries the edge strength in the fraction of the mode, and the stock filter ignores it', () => {
    expect(encodeShadowMode(true, 0)).toBe(1);
    expect(encodeShadowMode(true, 1)).toBe(1.5);
    expect(encodeShadowMode(false, 1)).toBe(STOCK_FILTER_MODE);
    // The integer tests in the vertex stage still read "smooth" and "stock".
    expect(encodeShadowMode(true, 1)).toBeLessThan(2);
    expect(encodeShadowMode(true, Number.NaN)).toBe(1);
    const vertex = patchShadowVertex(STOCK.vertex);
    expect(vertex).toContain('shdShadowEdge = fract( shdStash.w ) * 2.0;');
    const fragment = patchShadowParsFragment(STOCK.parsFragment);
    expect(fragment).toContain(
      `if ( ! stock ) shadow = mix( shadow, smoothstep( ${SHADOW_EDGE.lo.toFixed(4)}, ${SHADOW_EDGE.hi.toFixed(4)}, shadow ), shdEdge );`
    );
    // Before the intensity mix, so shadow.intensity still scales the result.
    expect(fragment.indexOf('if ( ! stock ) shadow = mix(')).toBeLessThan(
      fragment.indexOf('return mix( 1.0, shadow, shadowIntensity );')
    );
  });
});
