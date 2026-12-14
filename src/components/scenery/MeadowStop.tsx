import * as THREE from 'three';
import { MEADOW_SHELTER } from '../../constants/publicRealmLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface } from '../../utils/worldSurface';
import { EXTERIOR_LAMP_LENS_MATERIAL, ExteriorLampPool } from '../exterior/ExteriorLighting';

const green = '#124338',
  leaf = '#246c59',
  cream = '#fff0bf',
  brass = '#e2aa4d',
  foot = '#192f31';
const { x, z, wing, halfLength: end } = MEADOW_SHELTER;
const crown = (u: number) => 3.075 - 0.215 * (u - 1.35) ** 2;
const span = Array.from({ length: 17 }, (_, i) => -0.31 + (3.32 * i) / 16);

// Cast ribs straddle the curved glass. Their lower flanges are visible
// against the sky from the low seat in the coach.
function rib(b: PlotGeometry, at: number, depth: number, colour: string) {
  const section = new THREE.Shape();
  section.moveTo(span[0], crown(span[0]) + 0.043);
  for (const u of span.slice(1)) section.lineTo(u, crown(u) + 0.043);
  for (let i = span.length - 1; i >= 0; i--) section.lineTo(span[i], crown(span[i]) - 0.072);
  section.closePath();
  b.add(
    new THREE.ExtrudeGeometry(section, { depth, bevelEnabled: false }).translate(
      0,
      0,
      at - depth / 2
    ),
    colour
  );
}

// The brass-rimmed route disc faces the carriageway. Both numerals are
// outlines on the same batch as the ironwork, readable with fonts offline.
function roundel(b: PlotGeometry) {
  const y = 2.45;
  for (const [u, r, d, colour] of [
    [3.085, 0.354, 0.086, brass],
    [3.126, 0.318, 0.029, green],
  ] as const)
    b.add(new THREE.CylinderGeometry(r, r, d, 32).rotateZ(-Math.PI / 2).translate(u, y, 0), colour);
  const four = new THREE.Shape();
  four.moveTo(-0.095, 0.17);
  for (const [u, v] of [
    [-0.033, 0.17],
    [-0.033, -0.038],
    [0.002, -0.038],
    [0.002, -0.092],
    [-0.033, -0.092],
    [-0.033, -0.17],
    [-0.097, -0.17],
    [-0.097, -0.092],
    [-0.224, -0.092],
    [-0.224, -0.036],
  ])
    four.lineTo(u, v);
  const counter = new THREE.Path();
  counter.moveTo(-0.097, 0.066);
  counter.lineTo(-0.097, -0.038);
  counter.lineTo(-0.163, -0.038);
  four.holes.push(counter);
  const two = new THREE.Shape();
  two.moveTo(0.025, 0.079);
  two.bezierCurveTo(0.026, 0.214, 0.227, 0.203, 0.225, 0.078);
  two.bezierCurveTo(0.225, 0.009, 0.151, -0.028, 0.101, -0.111);
  two.lineTo(0.227, -0.111);
  two.lineTo(0.227, -0.17);
  two.lineTo(0.022, -0.17);
  two.lineTo(0.022, -0.118);
  two.bezierCurveTo(0.085, -0.01, 0.161, 0.044, 0.161, 0.08);
  two.bezierCurveTo(0.161, 0.132, 0.083, 0.127, 0.084, 0.079);
  two.closePath();
  b.add(
    new THREE.ExtrudeGeometry([four, two], { depth: 0.01, curveSegments: 8, bevelEnabled: false })
      .rotateY(Math.PI / 2)
      .translate(3.138, y, 0),
    cream
  );
}

export function buildMeadowStop() {
  const b = new PlotGeometry(),
    panes = new PlotGeometry(),
    lamps = new PlotGeometry();
  const hw = end + 0.18;
  const roof = new THREE.PlaneGeometry(3.32, 2 * hw, 16, 1)
    .rotateX(-Math.PI / 2)
    .translate(1.35, 0, 0);
  const p = roof.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, crown(p.getX(i)));
  roof.computeVertexNormals();
  panes.add(roof, '#a1dad4');
  for (const t of [-hw, -end / 2, 0, end / 2, hw])
    rib(b, t, Math.abs(t) > end ? 0.094 : 0.061, Math.abs(t) > end ? leaf : green);
  for (const u of [-0.31, 3.01]) {
    b.rolled([0.117, 0.194, 2 * hw + 0.11], [u, 2.435, 0], green, 0.018);
    b.box([0.124, 0.026, 2 * hw + 0.08], [u, 2.395, 0], brass);
  }
  b.box([0.105, 0.108, 2 * hw], [1.35, 3.094, 0], leaf);
  b.box([0.146, 0.04, 2 * hw - 0.1], [1.35, 3.132, 0], brass);
  roundel(b);

  for (const side of [-1, 1]) {
    const at = side * end;
    // Curved transom with a fan of brass glazing bars.
    b.box([3.26, 0.124, 0.104], [1.35, 2.402, at], green);
    const fan = new THREE.Shape();
    fan.moveTo(-0.31, 2.427);
    for (const u of span) fan.lineTo(u, crown(u));
    fan.lineTo(3.01, 2.427);
    fan.closePath();
    panes.add(new THREE.ShapeGeometry(fan).translate(0, 0, at), '#ffd181');
    rib(b, at, 0.085, green);
    for (const u of [0.08, 0.57, 1.02, 1.68, 2.13, 2.62])
      b.beam([1.35, 2.42, at], [u, crown(u) - 0.04, at], 0.038, brass);
    b.add(
      new THREE.CylinderGeometry(0.119, 0.119, 0.113, 16)
        .rotateX(Math.PI / 2)
        .translate(1.35, 2.456, at),
      brass
    );

    for (const u of [0, wing]) {
      b.add(new THREE.CylinderGeometry(0.049, 0.065, 2.38, 10).translate(u, 1.19, at), green);
      b.box([0.176, 0.157, 0.176], [u, 0.0785, at], foot);
      for (const v of [0.17, 0.53, 2.26, 2.32])
        b.add(new THREE.CylinderGeometry(0.084, 0.077, 0.044, 10).translate(u, v, at), brass);
    }
    // Glazed wind cheek with a low kick plate and a contrasting sight rail.
    b.box([wing - 0.034, 0.42, 0.057], [wing * 0.5, 0.297, at], leaf);
    b.box([wing, 0.066, 0.069], [wing * 0.5, 0.51, at], green);
    b.box([wing, 0.059, 0.051], [wing * 0.5, 1.025, at], brass);
    panes.add(new THREE.PlaneGeometry(wing, 1.86).translate(wing * 0.5, 1.44, at), '#d9efe9');

    const t = (side * end) / 2;
    b.box([0.073, 0.23, 0.073], [1.35, 2.913, t], foot);
    b.add(new THREE.CylinderGeometry(0.084, 0.251, 0.123, 16).translate(1.35, 2.762, t), leaf);
    b.add(new THREE.CylinderGeometry(0.256, 0.256, 0.028, 16).translate(1.35, 2.697, t), brass);
    lamps.add(
      new THREE.SphereGeometry(0.201, 16, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
        .scale(1, 0.62, 1)
        .translate(1.35, 2.694, t),
      cream
    );
  }

  // Four rear lights with warm top panes and chevrons like ears of wheat.
  const bay = end / 2;
  for (const [v, h, d, colour] of [
    [0.2865, 0.413, 0.085, green],
    [0.53, 0.074, 0.111, brass],
    [1.036, 0.045, 0.051, cream],
    [2.025, 0.083, 0.086, green],
    [2.61, 0.138, 0.113, green],
  ] as const)
    b.box([d, h, 2 * end], [0, v, 0], colour);
  for (const t of [-bay, 0, bay]) b.box([0.075, 2.601, 0.071], [0, 1.3005, t], leaf);
  for (let j = 0; j < 4; j++) {
    const t = -end + (j + 0.5) * bay;
    for (const [v, h, tint] of [
      [1.271, 1.49, '#cae1e2'],
      [2.309, 0.536, j % 2 ? '#fab660' : '#99d0a1'],
    ] as const)
      panes.add(new THREE.PlaneGeometry(bay, h).rotateY(Math.PI / 2).translate(0, v, t), tint);
    for (const s of [-1, 1]) {
      b.beam([0, 2.028, t], [0, 2.551, t + s * 0.49], 0.034, brass);
      b.beam([0, 2.568, t], [0, 2.056, t + s * 0.473], 0.03, brass);
    }
  }

  // Cantilevered teak seat to the north only, with two arms. Leave the
  // second half of the room free beside it instead of making a separate pen.
  for (const t of [-2.18, -0.18]) {
    b.box([0.59, 0.056, 0.065], [0.321, 0.396, t], foot);
    b.beam([0.025, 0.136, t], [0.539, 0.392, t], 0.065, green);
    b.beam([0.209, 0.39, t], [0.122, 0.935, t], 0.052, green);
    b.box([0.055, 0.249, 0.067], [0.565, 0.56, t], green);
    b.rolled([0.49, 0.053, 0.071], [0.37, 0.683, t], brass, 0.019);
  }
  for (let i = 0; i < 5; i++) {
    const timber = i % 2 ? '#b36538' : '#d28a4d';
    b.rolled([0.092, 0.051, 2.096], [0.201 + i * 0.106, 0.444, -1.18], timber, 0.013);
    b.rolled([0.053, 0.08, 2.096], [0.225 - i * 0.016, 0.54 + i * 0.096, -1.18], timber, 0.012);
  }
  return { iron: b.finish(), glass: panes.finish(), lens: lamps.finish() };
}

const iron = applyWorldSurface(
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.23 }),
  'painted'
);
const glass = new THREE.MeshStandardMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
  roughness: 0.19,
  metalness: 0.08,
  side: THREE.DoubleSide,
});
glass.forceSinglePass = true;
const shelter = buildMeadowStop();
export function MeadowStop() {
  return (
    <group name="meadow-stop" position={[x, SITE_LAYOUT.datum.terrain, z]} dispose={null}>
      <mesh geometry={shelter.iron} material={iron} castShadow receiveShadow />
      <mesh geometry={shelter.glass} material={glass} receiveShadow />
      <mesh geometry={shelter.lens} material={EXTERIOR_LAMP_LENS_MATERIAL} />
      <group position={[1.35, 0, 0]} scale={[0.72, 1, 1]}>
        <ExteriorLampPool radius={3.18} />
      </group>
    </group>
  );
}
