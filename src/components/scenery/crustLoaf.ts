import * as THREE from 'three';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { crust, cutSkins, loafSkin, type Baked } from '../village/square/bakedLoaves';

const c = new THREE.Color();

/**
 * A loaf of the square's baker for a mesh that has no picture (endSquare): the same crust and its
 * uneven browning on the corners of a fine skin, and the same cuts, each bent to it. Its size is
 * a real one: a bloomer is 32 cm long and 9 cm high.
 */
export function crustLoaf(
  b: Pick<PlotGeometry, 'add'>,
  kind: Baked,
  at: readonly [number, number, number],
  {
    turn = 0,
    size = 1,
    bake = 0.5,
    tip = 0,
    around = 26,
  }: {
    turn?: number;
    size?: number;
    bake?: number;
    /** Lifts its near end, radians. */
    tip?: number;
    /** Corners round it. Fewer than a dozen is a loaf seen from far off, which shows no cuts. */
    around?: number;
  } = {}
) {
  const lay = (g: THREE.BufferGeometry, colour: (corner: number) => readonly number[]) => {
    g.rotateX(tip)
      .rotateY(turn)
      .scale(size, size, size)
      .translate(...at);
    b.add(g, '#ffffff');
    const { color } = g.attributes;
    for (let i = 0; i < color.count; i++) {
      const [r, green, blue] = colour(i);
      c.setRGB(r / 255, green / 255, blue / 255, THREE.SRGBColorSpace);
      // Longer in the oven is darker, and more so in the green and blue.
      color.setXYZ(i, c.r * (1 - 0.3 * bake), c.g * (1 - 0.42 * bake), c.b * (1 - 0.5 * bake));
    }
  };
  const fine = around >= 12;
  // Where a corner is on the crust's picture comes out as its uv.
  const skin = loafSkin(kind, around, (x, y) => [x, y], fine ? 2 : 1);
  const { uv } = skin.attributes;
  const on = Array.from({ length: uv.count }, (_, i) => crust(kind, uv.getX(i), uv.getY(i), true));
  lay(skin, (i) => on[i]);
  if (fine) for (const { skin: cut, paint } of cutSkins(kind)) lay(cut, (i) => paint[i]);
}
