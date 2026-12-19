import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface } from '../../utils/worldSurface';
import { coachPaper } from './workerPose';
import { lightInCoach } from '../scenery/coachLighting';

// A postal round and a familiar book. The handles and pages are in metres,
// relative to the same lap transform used by the two hand solvers.
function postbag() {
  const b = new PlotGeometry();
  const saddle = '#a24825',
    hide = '#72361e',
    edging = '#522816',
    clasp = '#e3b967';
  b.rolled([0.342, 0.113, 0.224], [0, 0, 0], hide, 0.029);
  b.rolled([0.354, 0.028, 0.195], [0, 0.049, -0.011], saddle, 0.012);
  b.rolled([0.343, 0.076, 0.019], [0, 0.024, 0.108], saddle, 0.008);
  // Two end gussets, brass buckles and a stitched return.
  for (const s of [-1, 1]) {
    for (const y of [-0.029, 0, 0.029])
      b.rolled([0.027, 0.022, 0.168], [s * 0.163, y, 0], edging, 0.006);
    const x = s * 0.118;
    b.box([0.033, 0.008, 0.21], [x, 0.065, -0.002], edging);
    b.rolled([0.034, 0.082, 0.009], [x, 0.02, 0.121], hide, 0.004);
    b.box([0.042, 0.036, 0.006], [x, 0.029, 0.128], clasp);
    b.box([0.031, 0.024, 0.006], [x, 0.029, 0.13], edging);
    b.box([0.005, 0.024, 0.004], [x, 0.023, 0.134], clasp);
    b.round([x, -0.011, 0.126], [0.005, 0.005, 0.003], clasp);
    b.box([0.003, 0.004, 0.173], [s * 0.163, 0.063, -0.01], '#e4a76a');
  }
  // Envelopes, the top one tied with the mill's green cotton.
  for (let i = 0; i < 3; i++)
    b.box(
      [0.165, 0.005, 0.098],
      [0, 0.066 + i * 0.005, 0.012],
      ['#caa77b', '#f5ddad', '#fff3d5'][i],
      (i - 2) * 0.055
    );
  b.box([0.15, 0.002, 0.092], [0, 0.078, 0.014], '#e5ca96');
  b.rolled([0.096, 0.043, 0.004], [0, -0.001, 0.12], clasp, 0.002);
  b.box([0.089, 0.036, 0.004], [0, -0.001, 0.123], edging);
  for (const s of [-1, 1]) b.beam([s * 0.033, 0.01, 0.126], [0, -0.005, 0.126], 0.003, clasp);
  return b;
}

function sketchbook() {
  const b = new PlotGeometry();
  // A small casebound album. The open spread shows the windmill across
  // the left page, grain stalks on the right, a red ribbon at the spine.
  for (const side of [-1, 1]) {
    const first = b.parts.length;
    const x = side * 0.092;
    b.rolled([0.187, 0.012, 0.249], [x, -0.012, 0], '#105555', 0.005);
    b.box([0.178, 0.019, 0.236], [x, 0.002, 0], '#f1cea0');
    b.box([0.18, 0.003, 0.236], [x, 0.013, 0], '#ffefc9');
    b.box([0.159, 0.003, 0.204], [x, 0.015, 0], '#ca9a58');
    b.box([0.152, 0.003, 0.197], [x, 0.017, 0], side < 0 ? '#77b9c2' : '#ffe8b3');
    if (side < 0) {
      b.box([0.152, 0.003, 0.075], [x, 0.019, -0.061], '#c8933f');
      b.add(
        new THREE.CircleGeometry(0.022, 16).rotateX(-Math.PI / 2).translate(x - 0.037, 0.02, 0.061),
        '#ffe8a0'
      );
      b.box([0.049, 0.004, 0.084], [x + 0.011, 0.023, -0.008], '#fff8de');
      b.box([0.056, 0.004, 0.022], [x + 0.011, 0.026, 0.039], '#88381b');
      for (const s of [-1, 1])
        b.beam(
          [x - 0.03, 0.032, 0.022 + s * 0.052],
          [x + 0.052, 0.032, 0.022 - s * 0.052],
          0.008,
          '#383e42'
        );
    } else {
      for (const s of [-1, 0, 1]) {
        const dx = s * 0.036;
        b.beam([x, 0.022, -0.081], [x + dx, 0.022, 0.073], 0.004, '#996123');
        for (let j = 0; j < 5; j++)
          for (const sign of [-1, 1]) {
            const u = x + (0.61 + 0.077 * j) * dx,
              v = 0.008 + j * 0.014;
            b.beam(
              [u, 0.024, v],
              [u + sign * 0.012, 0.024, v + 0.013],
              0.007,
              sign > 0 ? '#eea025' : '#ac661c'
            );
          }
      }
    }
    for (let j = first; j < b.parts.length; j++) {
      const part = b.parts[j],
        pos = part.attributes.position;
      // Press the gold leaf and drawing flat into their sheets.
      for (let n = 0; n < pos.count; n++) {
        const y = pos.getY(n);
        if (y > 0.015) pos.setY(n, 0.015 + (y - 0.015) * 0.23);
      }
      part.rotateZ(side * 0.16);
    }
  }
  b.rolled([0.019, 0.018, 0.246], [0, -0.007, 0], '#1d4543', 0.008);
  b.box([0.008, 0.002, 0.159], [0, 0.017, -0.079], '#cf3023');
  return b;
}

function stamp(b: PlotGeometry) {
  b.box([0.172, 0.003, 0.102], [0, 0, 0], '#fff2cd');
  for (const s of [-1, 1]) b.beam([s * 0.084, 0.002, -0.05], [0, 0.002, 0.01], 0.0019, '#be9361');
  b.box([0.004, 0.004, 0.105], [-0.035, 0.001, 0], '#096d55');
  b.add(new THREE.CylinderGeometry(0.011, 0.011, 0.004, 9).translate(0, 0.003, 0.01), '#a12923');
  b.box([0.026, 0.002, 0.031], [-0.064, -0.002, 0.029], '#294f6d');
  b.box([0.021, 0.002, 0.026], [-0.064, -0.003, 0.029], '#7da49c');
  b.add(
    new THREE.CircleGeometry(0.007, 12).rotateX(Math.PI / 2).translate(-0.064, -0.0041, 0.029),
    '#f3bc53'
  );
}

function leaf(b: PlotGeometry) {
  // Landscape on recto, an oak on verso. The binding, page edge and
  // thumb move as one, independent of elbow motion and bus roll.
  b.box([0.175, 0.001, 0.231], [-0.0875, 0, 0], '#ffe8b7');
  for (const side of [-1, 1]) {
    const box = (x: number, z: number, w: number, h: number, y: number, dye: string) =>
      b.box([w, 0.0006, h], [x, side * y, z], dye);
    box(-0.087, 0, 0.148, 0.19, 0.0008, '#c38d35');
    box(-0.087, 0, 0.141, 0.184, 0.0013, side < 0 ? '#7eafb3' : '#e7a65e');
    box(-0.087, -0.044, 0.141, 0.096, 0.0018, side < 0 ? '#788a42' : '#876634');
    b.add(
      new THREE.CircleGeometry(0.02, 16)
        .rotateX((-side * Math.PI) / 2)
        .translate(-0.122, side * 0.002, 0.053),
      '#fff1af'
    );
    if (side < 0) {
      box(-0.062, 0.009, 0.009, 0.081, 0.0024, '#77582e');
      for (const x of [-1, 1, 0])
        b.add(
          new THREE.CircleGeometry(0.025, 13)
            .rotateX(Math.PI / 2)
            .translate(-0.062 + x * 0.017, -0.0028 - 0.0003 * x, 0.043 - 0.021 * Math.abs(x)),
          '#345436'
        );
    } else {
      box(-0.087, -0.016, 0.104, 0.047, 0.0023, '#2e5647');
      box(-0.087, -0.004, 0.098, 0.017, 0.0028, '#ffedbf');
      for (let j = 0; j < 5; j++) box(-0.127 + j * 0.02, -0.004, 0.015, 0.011, 0.0033, '#463934');
      for (const x of [-0.121, -0.054])
        b.add(
          new THREE.CircleGeometry(0.011, 10).rotateX(-Math.PI / 2).translate(x, 0.003, -0.039),
          '#382e28'
        );
    }
  }
}

let surface: THREE.MeshStandardMaterial | undefined;
export function coachKeepsake(post: boolean) {
  if (!surface) {
    surface = applyWorldSurface(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.71 }),
      'painted'
    );
    lightInCoach(surface);
  }
  const b = post ? postbag() : sketchbook();
  const start = b.parts.reduce((n, g) => n + g.attributes.position.count, 0);
  if (post) stamp(b);
  else leaf(b);
  const geometry = b.finish({ keepIndices: true });
  const position = geometry.getAttribute('position') as THREE.BufferAttribute,
    normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const paper = position.array.slice(start * 3),
    vectors = normal.array.slice(start * 3);
  const mat = new THREE.Matrix4(),
    v = new THREE.Vector3();
  let last = -1;
  function animate(progress: number) {
    if (progress === last) return;
    last = progress;
    coachPaper(mat, post, progress);
    for (let k = 0; k < paper.length; k += 3) {
      v.fromArray(paper, k).applyMatrix4(mat);
      position.setXYZ(start + k / 3, v.x, v.y, v.z);
      v.fromArray(vectors, k).transformDirection(mat);
      normal.setXYZ(start + k / 3, v.x, v.y, v.z);
    }
    for (const a of [position, normal]) {
      a.clearUpdateRanges();
      a.addUpdateRange(start * 3, paper.length);
      a.needsUpdate = true;
    }
  }
  geometry.boundingSphere?.set(v.set(0, 0, 0), 0.41);
  animate(0);
  return { geometry, material: surface, animate };
}
