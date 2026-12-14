import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import type { BoxInstance } from './OptimizedFactoryInfrastructure';

export interface MillRoof {
  readonly lights: readonly BoxInstance[];
  readonly ridgeY: number;
}

const iron = '#193840',
  bronze = '#c9924c',
  enamel = '#ead7ad',
  copper = '#418578';
type Point = readonly [number, number];

// A light stands on the existing sloped kerb. The two lines of lower
// glazing bars become ties, with posts over their four intersections.
// The flat centre facet admits the sun directly down the middle.
function lantern(
  frame: PlotGeometry,
  lamps: PlotGeometry,
  glass: PlotGeometry,
  light: BoxInstance
) {
  const {
    position,
    scale: [width, , depth],
    rotation,
  } = light;
  const w = width / 2,
    d = depth / 2,
    seat = -0.054,
    crown = 3.96;
  const section: Point[] = [
    [-w, seat],
    [-w / 3, crown],
    [w / 3, crown],
    [w, seat],
  ];
  const first = [frame.parts.length, lamps.parts.length, glass.parts.length];
  const end = new THREE.Shape(section.map(([x, y]) => new THREE.Vector2(x, y)));
  for (let j = 1; j < section.length; j++) {
    const [x, y] = section[j - 1],
      [u, v] = section[j];
    const span = Math.hypot(u - x, v - y),
      roll = Math.atan2(v - y, u - x);
    const place = (g: THREE.BufferGeometry, z: number) =>
      g.rotateZ(roll).translate((x + u) / 2, (y + v) / 2, z);
    glass.add(
      place(new THREE.PlaneGeometry(span, depth).rotateX(-Math.PI / 2), 0),
      j === 2 ? '#f6ffff' : '#b5e2ef'
    );
    for (const z of [-d, -d / 3, d / 3, d]) {
      const edge = Math.abs(z) === d;
      frame.add(
        place(new THREE.BoxGeometry(span + 0.04, edge ? 0.146 : 0.071, edge ? 0.128 : 0.073), z),
        edge ? iron : copper
      );
    }
  }
  for (const s of [-1, 1]) {
    // The kerbs are the sills. The copper drip edges meet the iron
    // returns without an extra opaque square frame across the opening.
    frame.box([0.204, 0.114, depth + 0.37], [s * (w + 0.058), seat + 0.008, 0], iron);
    frame.box([0.122, 0.126, depth + 0.36], [(s * w) / 3, crown, 0], iron);
    frame.box([0.075, 0.058, depth + 0.432], [(s * w) / 3, crown + 0.086, 0], bronze);
    for (const z of [-d / 3, d / 3]) {
      frame.box([0.063, crown + 0.061, 0.062], [(s * w) / 3, (crown - 0.061) / 2, z], iron);
    }
    // Flush linear fittings on the underside of each upper rail. Use the
    // same dusk dimmer as the clock and no additional lights or passes.
    for (const z of [(-2 * d) / 3, 0, (2 * d) / 3])
      lamps.box([0.11, 0.069, 1.84], [(s * w) / 3, crown - 0.095, z], enamel);

    const z = s * d;
    glass.add(
      new THREE.ShapeGeometry(end).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, z),
      '#d9ede3'
    );
    frame.box([width - 0.088, 0.112, 0.183], [0, seat + 0.009, z + s * 0.081], copper);
    // Cast fanlights: broad ivory ribs outside the glass, a brass oculus
    // and a central mullion standing on the kerb.
    frame.box([0.122, 1.169, 0.12], [0, 0.513, z + s * 0.056], iron);
    for (const x of [-w / 3, w / 3]) {
      frame.beam(
        [2 * x, (crown + seat) / 2, z + s * 0.086],
        [0, 1.09, z + s * 0.086],
        0.082,
        enamel
      );
      frame.beam([x, crown, z + s * 0.086], [0, 1.09, z + s * 0.086], 0.082, enamel);
    }
    frame.add(
      new THREE.CylinderGeometry(0.551, 0.551, 0.114, 16, 1, true)
        .rotateX(Math.PI / 2)
        .translate(0, 1.09, z + s * 0.136),
      bronze
    );
    frame.add(
      new THREE.RingGeometry(0.392, 0.551, 16)
        .rotateY(s > 0 ? 0 : Math.PI)
        .translate(0, 1.09, z + s * 0.193),
      bronze
    );
    lamps.add(
      new THREE.CircleGeometry(0.392, 16)
        .rotateY(s > 0 ? 0 : Math.PI)
        .translate(0, 1.09, z + s * 0.193),
      enamel
    );
  }
  // Lay out X along the raked kerb but raise the posts plumb. Rotating
  // the entire lantern would leave the crown 17 cm off its lower ties.
  const angle = rotation?.[2] ?? 0;
  const placeOnDeck = new THREE.Matrix4().set(
    Math.cos(angle),
    0,
    0,
    position[0],
    Math.sin(angle),
    1,
    0,
    position[1],
    0,
    0,
    1,
    position[2],
    0,
    0,
    0,
    1
  );
  [frame, lamps, glass].forEach((plot, k) => {
    for (let i = first[k]; i < plot.parts.length; i++) plot.parts[i].applyMatrix4(placeOnDeck);
  });
}

// Three louvred rain caps on the ridge. The deck is continuous under
// their ventilated cavities. Leave the plant lanes and clockhouse clear.
function ridgeCaps(t: PlotGeometry, y: number) {
  for (const z of [-26, 0, 26]) {
    const span = z === 0 ? 23.5 : 18.9;
    t.box([4.3, 0.512, span], [0, y + 0.126, z], iron);
    t.box([3.93, 1.274, span - 0.221], [0, y + 0.971, z], '#14232b');
    for (const s of [-1, 1]) {
      for (let row = 0; row < 4; row++)
        t.add(
          new THREE.BoxGeometry(0.34, 0.103, span - 0.066)
            .rotateZ(-s * 0.41)
            .translate(s * 2.04, y + 0.525 + row * 0.267, z),
          row === 0 ? bronze : '#586c6c'
        );
      for (let i = -3; i <= 3; i++)
        t.box([0.215, 1.394, 0.194], [s * 2.136, y + 0.943, z + (i * (span - 0.246)) / 6], enamel);
      // Folded copper hoods. Seams run with the fall of each sheet.
      t.add(
        new THREE.BoxGeometry(2.806, 0.17, span + 0.623)
          .rotateZ(-s * 0.472)
          .translate(s * 1.231, y + 2.184, z),
        copper
      );
      t.box([0.195, 0.234, span + 0.76], [s * 2.466, y + 1.552, z], iron);
      for (let i = -5; i <= 5; i++)
        t.add(
          new THREE.BoxGeometry(2.725, 0.074, 0.079)
            .rotateZ(-s * 0.472)
            .translate(s * 1.292, y + 2.274, z + (i * span) / 10),
          iron
        );
      const gable = new THREE.Shape();
      gable.moveTo(-2.089, 0.23);
      gable.lineTo(2.089, 0.23);
      gable.lineTo(2.089, 1.68);
      gable.lineTo(0, 2.76);
      gable.lineTo(-2.089, 1.68);
      gable.closePath();
      t.add(
        new THREE.ShapeGeometry(gable)
          .rotateY(s > 0 ? 0 : Math.PI)
          .translate(0, y, z + s * (span / 2 - 0.042)),
        copper
      );
      t.add(
        new THREE.CylinderGeometry(0.66, 0.66, 0.058, 14, 1, true)
          .rotateX(Math.PI / 2)
          .translate(0, y + 1.393, z + s * (span / 2 - 0.02)),
        enamel
      );
      t.add(
        new THREE.RingGeometry(0.498, 0.66, 14)
          .rotateY(s > 0 ? 0 : Math.PI)
          .translate(0, y + 1.393, z + s * (span / 2 + 0.009)),
        enamel
      );
      t.add(
        new THREE.CircleGeometry(0.498, 14)
          .rotateY(s > 0 ? 0 : Math.PI)
          .translate(0, y + 1.393, z + s * (span / 2 + 0.009)),
        iron
      );
      for (const lift of [-0.21, 0, 0.21])
        t.box(
          [lift === 0 ? 0.96 : 0.81, 0.065, 0.059],
          [0, y + 1.393 + lift, z + s * (span / 2 + 0.032)],
          copper
        );
    }
    t.box([0.235, 0.216, span + 0.859], [0, y + 2.836, z], bronze);
  }
}

export function addRoofLanterns(frame: PlotGeometry, lamps: PlotGeometry, roof: MillRoof) {
  const glass = new PlotGeometry();
  for (const light of roof.lights) lantern(frame, lamps, glass, light);
  ridgeCaps(frame, roof.ridgeY);
  return glass.finish();
}
