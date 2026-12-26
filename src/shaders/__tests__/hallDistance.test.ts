import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT, PROCESS_GALLERY_POST_X } from '../../constants/siteLayout';
import { buildProcessPads } from '../../components/infrastructure/hallDressingLayout';
import { hallDistance, hallDistanceTexture } from '../hallDistance';
import { distanceTerm } from '../distanceFields';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { setVisualTerm } from '../../runtime/visualTerms';
import orbitCache from '../hallOrbit.b64?raw';
import { bindHallReturn } from '../hallReturn';

describe('process hall distance field', () => {
  it('transports the seven real lighting channels once, preserving sky visibility and the original volume', () => {
    const primary = Uint8Array.from(atob(orbitCache.trim()), (c) => c.charCodeAt(0));
    const orbit = new THREE.Data3DTexture(primary, 80, 12, 64);
    const { graphics } = useGraphicsStore.getState();
    try {
      bindHallReturn(orbit);
      useGraphicsStore.setState({
        graphics: { ...graphics, quality: 'medium', enableDistanceFields: true },
      });
      const data = orbit.image.data as Uint8Array;
      const gains = Array<number>(8).fill(0);
      for (let i = 0; i < primary.length; i++) {
        const c = (i % 4) + (i >= primary.length / 2 ? 4 : 0);
        if (data[i] < primary[i] || data[i] - primary[i] > 128)
          throw Error('Unbounded light return');
        gains[c] += data[i] - primary[i];
      }
      expect(gains[7]).toBe(0);
      expect(Math.min(...gains.slice(0, 7))).toBeGreaterThan(0);
      setVisualTerm('sdfBounce', 0);
      expect(orbit.image.data).toBe(primary);
      setVisualTerm('sdfBounce', 1);
      expect(orbit.image.data).toBe(data);
    } finally {
      useGraphicsStore.setState({ graphics });
      setVisualTerm('sdfBounce', 1);
      orbit.dispose();
    }
  }, 30000);
  it('keeps one bounded linear R8 volume for the whole installation', () => {
    const texture = hallDistanceTexture();
    expect(texture).toBe(hallDistanceTexture());
    expect(texture.image.data?.byteLength).toBeLessThan(8 * 1024 * 1024);
    expect(texture.format).toBe(THREE.RedFormat);
    expect(texture.colorSpace).toBe(THREE.NoColorSpace);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
    expect(hallDistance(0, 24, 0)).toBe(4);
    expect(hallDistance(65, 0, 33)).toBe(4);
  });
  it('resolves the pads, machinery, post shafts and thin gallery without sealing the undercroft', () => {
    const { machines, factory, datum } = SITE_LAYOUT;
    for (const row of [machines.rollerMills, machines.packers, machines.sifters])
      for (const {
        position: [x, y, z],
      } of row)
        expect(hallDistance(x, y + 1, z)).toBeLessThan(-0.4);
    const pad = buildProcessPads()[1];
    expect(hallDistance(pad.position[0], 0.08, pad.position[2])).toBeLessThan(0);
    expect(
      hallDistance(pad.position[0], 0.08, pad.position[2] + pad.scale[2] / 2 + 0.5)
    ).toBeCloseTo(0.5, 1);
    const z = factory.zones.sifting;
    for (const x of PROCESS_GALLERY_POST_X) {
      expect(hallDistance(x, 4, z + 4.8)).toBeLessThan(0);
      expect(hallDistance(x, 4, z - 4.8)).toBeLessThan(0);
    }
    expect(hallDistance(5, datum.mezzanine - 0.17, z)).toBeLessThan(0);
    expect(hallDistance(5, 4, z)).toBeGreaterThan(2);
  });
  it('leaves Low intact and lets the probe isolate one stage', () => {
    const { graphics } = useGraphicsStore.getState(),
      term = distanceTerm('sdfWear');
    try {
      useGraphicsStore.setState({
        graphics: { ...graphics, quality: 'low', enableDistanceFields: true },
      });
      expect(term.value).toBe(0);
      useGraphicsStore.setState({
        graphics: { ...graphics, quality: 'medium', enableDistanceFields: true },
      });
      expect(term.value).toBe(1);
      setVisualTerm('sdfWear', 0);
      expect(term.value).toBe(0);
    } finally {
      setVisualTerm('sdfWear', 1);
      useGraphicsStore.setState({ graphics });
    }
  });
});
