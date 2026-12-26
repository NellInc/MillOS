import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { setVisualTerm } from '../../runtime/visualTerms';
import { createRecordingGl, fetchAttribute } from '../../test/recordingGl';
import { createDrawPack } from './drawPack';
import { CAST_TEXELS } from './drawPackShader';
import { installCasterCache, pageStaticMerge } from './passBatches';

describe('small static merges in the shadow map', () => {
  it('are drawn by the pack, and leave the same faces in the map', () => {
    let kept: string[] | null = null;
    let shadowing = false;
    let triangles = 0;
    let packed = 0;
    let raster = '';
    const gl = createRecordingGl({
      onDraw: (draw) => {
        if (!kept || !shadowing || !draw.count) return;
        const { program } = draw;
        let row: (r: number, p: number[]) => number;
        if (program.uniforms.has('millCasts')) {
          packed++;
          const all = gl.sampled(program, 'millCasts')?.texels as Float32Array;
          const at = (Number(program.values.get('millCastFirst')) + draw.drawId) * CAST_TEXELS * 4;
          row = (r, p) =>
            all[at + r * 4] * p[0] +
            all[at + r * 4 + 1] * p[1] +
            all[at + r * 4 + 2] * p[2] +
            all[at + r * 4 + 3];
        } else {
          const m = program.values.get('modelViewMatrix') as number[];
          row = (r, p) => m[r] * p[0] + m[r + 4] * p[1] + m[r + 8] * p[2] + m[r + 12];
        }
        raster = gl.rasterState();
        for (let i = draw.first; i + 2 < draw.first + draw.count; i += 3) {
          triangles++;
          const p = [0, 1, 2].map((k) =>
            fetchAttribute(draw, 'position', draw.elements?.data?.[i + k] ?? i + k)
          ) as number[][];
          const v = p.map((q) => [row(0, q), row(1, q)]);
          const turn =
            (v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[1][1] - v[0][1]) * (v[2][0] - v[0][0]);
          // The side turned away is what a solid casts: clockwise, seen from the sun.
          if (turn < 0) kept.push(p.map((q) => q.map((n) => n.toFixed(5)).join()).join(' '));
        }
      },
    });
    const renderer = new T.WebGLRenderer({ canvas: gl.canvas, context: gl.context as never });
    renderer.shadowMap.enabled = true;
    const native = renderer.shadowMap.render;
    renderer.shadowMap.render = function (...all) {
      shadowing = true;
      try {
        native.apply(this, all);
      } finally {
        shadowing = false;
      }
    };
    installCasterCache(renderer);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    camera.position.set(0, 6, 24);
    const sun = new T.DirectionalLight();
    sun.castShadow = true;
    sun.position.set(8, 20, 6);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
    sun.shadow.camera.updateProjectionMatrix();
    const merge = new T.Mesh(new T.SphereGeometry(2, 16, 12), new T.MeshStandardMaterial());
    merge.castShadow = merge.userData.staticBatch = true;
    pageStaticMerge(merge);
    scene.add(sun, sun.target, merge);
    const pack = createDrawPack(renderer, scene, () => true);
    setVisualTerm('drawPack', 1);
    const frame = (on: boolean) => {
      setVisualTerm('drawCasters', on ? 1 : 0);
      pack.update(camera);
      const found: string[] = (kept = []);
      triangles = packed = 0;
      renderer.render(scene, camera);
      kept = null;
      return { faces: found.sort(), triangles, packed, raster };
    };
    for (let i = 0; i < 12; i++) frame(true);
    const on = frame(true);
    const off = frame(false);
    expect(off.packed).toBe(0);
    expect(off.triangles).toBe(352);
    expect(on.packed).toBe(1);
    expect(on.triangles).toBe(352);
    expect(on.raster).toBe(off.raster);
    expect(on.faces.length).toBeGreaterThan(100);
    expect(on.faces).toEqual(off.faces);
    pack.dispose();
  });
});
