import { expect, it } from 'vitest';
import * as THREE from 'three';
import { PlotGeometry } from './authoredPlotGeometry';

it('keeps the same triangle corners across mixed indexed and loose parts', () => {
  const make = () => {
    const plot = new PlotGeometry();
    plot.box([2, 3, 4], [0, 1, 2], '#835515');
    plot.round([1, 2, 3], [0.6, 1, 1], '#355825');
    plot.add(new THREE.PlaneGeometry(1, 2), '#abcabc');
    return plot;
  };
  const direct = make().finish({ keepIndices: true });
  const expanded = direct.toNonIndexed();
  const reference = make().finish();
  for (const k of Object.keys(reference.attributes))
    expect(expanded.attributes[k].array).toEqual(reference.attributes[k].array);
  expect(direct.index!.array instanceof Uint16Array).toBe(true);
  direct.dispose();
  expanded.dispose();
  reference.dispose();
});

it('uses wide indices across the primitive restart boundary', () => {
  const p = new PlotGeometry();
  p.add(new THREE.PlaneGeometry(2, 2, 255, 255), '#ffffff');
  p.box([1, 1, 1], [2, 2, 2], '#325174');
  const g = p.finish({ keepIndices: true });
  expect(g.index!.array instanceof Uint32Array).toBe(true);
  expect(g.index!.getX(255 * 255 * 6)).toBe(65536);
  g.dispose();
});
