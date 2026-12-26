import { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PERSONNEL_DOOR, PERSONNEL_DOORS } from '../../constants/accessibilityLayout';
import { PROCESS_GALLERY_POST_X, SITE_LAYOUT } from '../../constants/siteLayout';
import { getSpoutRiserX } from '../flow/spoutRoutes';
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../../constants/renderLayers';
import { millFrontageMaps } from '../../textures/brick';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { addRoofLanterns, type MillRoof } from './millLanterns';
import { addRoofDustPlant, addSifterDuct } from './roofDustPlant';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { applyWorldSurface } from '../../utils/worldSurface';
import { artOn } from '../../runtime/artSwitches';
import { useArtSwitch } from '../../runtime/useArtSwitch';
import { gableHouse, healSlivers, ridgeBed, roofBedAt } from './frontageRepairs';
import { BELFRY_RISE, openBelfry } from './belfry';
import { MillBell } from './MillBell';
import { StackVapour } from './StackVapour';
import { addFrontPorch, PORCH_LANTERNS } from '../entrance/frontPorch';
import { FRONT_DOOR } from '../../constants/frontEntrance';
import { hallBrickMap, hallBrickMaterial, hallBrickTile, lifeSizeBrick } from './hallMasonry';
import { pierWork, wallCourse } from './millBrickwork';
import { GoodShift } from '../goodShift/GoodShift';
import { millFlagpole } from '../goodShift/millFlag';
import { towerLouvre, towerPiers } from './clockTower';
import { addHallWalls, frontagePostFoot, yardLight } from './hallWalls';
import { shownHour } from '../../runtime/openingHour';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import { clearOfSetts } from './windowSpill';
import { lanternGlowMaterial } from './lanternGlow';
import { HALL_FILL_UNDO } from '../../shaders/interiorLighting';
import { afterDark, HALL_AFTER_DARK } from '../../shaders/hallAfterDark';
import { SURFACE_WETNESS } from '../../shaders/surfaceWetness';
import { LOW_SUN_BRICK, LOW_SUN_STONE, lowSunOn } from './lowSunWalls';

const stone = '#decba9',
  ashlar = '#a69a86',
  coal = '#182e35',
  steel = '#31505a',
  copper = '#39776f',
  brass = '#d29648',
  slate = '#354957';
const bounds = SITE_LAYOUT.factory.bounds;
const eave = bounds.maxY;
export const CLOCK_AT = [0, eave + 5.42, bounds.maxZ + 1.206] as const;
const ring = (outer: number, inner: number, x: number, y: number, z: number) =>
  new THREE.RingGeometry(inner, outer, 48).translate(x, y, z);

// One running bond at true scale on all four elevations. The second UV set
// locates the warm wall wash below each of the small cornice luminaires.
function masonrySurface(g: THREE.BufferGeometry) {
  const [across, up] = hallBrickTile();
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv'),
    n = g.getAttribute('normal');
  const wash = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const width = Math.max(0.01, box.max.x - box.min.x),
    height = Math.max(0.01, box.max.y - box.min.y);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const side = Math.abs(n.getX(i)) > 0.7;
    uv.setXY(i, (side ? z : x) / across, (Math.abs(n.getY(i)) > 0.7 ? z : y) / up);
    if (n.getZ(i) > 0.7) wash.setXY(i, (x - box.min.x) / width, (y - box.min.y) / height);
  }
  g.setAttribute('uv1', wash);
}

function wallWash() {
  const size = 64,
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5,
        v = 1 - (y + 0.5) / size;
      const radius = 0.085 + 0.6 * v;
      const intensity = Math.exp((-u * u) / (radius * radius) - v * 4.2);
      const index = 4 * (y * size + x);
      data[index] = data[index + 1] = data[index + 2] = Math.round(intensity * 255);
      data[index + 3] = 255;
    }
  const t = createLinearDataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.channel = 1;
  return t;
}

// ART finBrick: goes when finBrick is on for good (`pierWork` stands there then).
function pier(b: PlotGeometry, t: PlotGeometry, lit: PlotGeometry, x: number, corner: boolean) {
  const w = corner ? 1.55 : 1.34;
  // At pavement height this is a facing on the existing wall. All projecting
  // capitals and springers start well above the head of the service doors.
  b.box([w, eave - 0.65, 0.39], [x, (eave + 0.65) / 2, 0.331], corner ? '#fff4ec' : '#f4e5dc');
  t.box([w + 0.14, 0.85, 0.446], [x, 0.425, 0.315], ashlar);
  for (const y of [1, 8.85, 16.54, 20.27, 21.96]) {
    const depth = y < 3 ? 0.52 : 1.06;
    t.box([w + 0.26, 0.26, depth], [x, y, depth * 0.5 + 0.105], stone);
    t.box([w + 0.13, 0.115, depth * 0.9], [x, y - 0.188, depth * 0.45 + 0.101], ashlar);
  }
  for (const s of [-1, 1]) {
    // Leave a reveal at the springing of the four end arches.
    t.box(
      [0.104, 18.94, 0.106],
      [x + s * (w / 2 - (corner ? 0.122 : 0.104)), 10.72, 0.567],
      ashlar
    );
    t.box([0.162, 2.83, 0.267], [x + s * (w / 2 - 0.13), 18.392, 0.695], stone);
  }
  t.box([w + 0.42, 0.312, 1.38], [x, 22.23, 0.58], coal);
  t.box([w + 0.22, 0.211, 1.17], [x, 22.481, 0.568], copper);
  t.box([0.76, 0.18, 0.49], [x, 20.053, 0.789], coal);
  lit.box([0.68, 0.106, 0.18], [x, 19.934, 0.853], stone);
  // The lower shoes carry a second downlight for the ground floor.
  t.box([0.683, 0.268, 0.426], [x, 8.5, 0.698], steel);
  lit.box([0.562, 0.095, 0.215], [x, 8.351, 0.766], stone);
}

// Bend one continuous section around the ellipse. Offset along its normal,
// not along a scaled radius: a reveal stays the same width at the springing
// as it is at the crown. The front fillet shares the exact same stations.
function archStrip(
  x: number,
  y: number,
  z: number,
  radius: number,
  rise: number,
  width: number,
  depth: number,
  offset = 0
) {
  const steps = radius < 3 ? 12 : radius < 7 ? 16 : radius < 12 ? 24 : 32;
  const g = depth
    ? new THREE.BoxGeometry(1, width, depth, steps)
    : new THREE.PlaneGeometry(1, width, steps);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = (p.getX(i) + 0.5) * Math.PI;
    const c = -Math.cos(a),
      s = Math.sin(a);
    const d = (p.getY(i) + offset) / Math.hypot(rise * c, radius * s);
    p.setXYZ(i, x + c * (radius + d * rise), y + s * (rise + d * radius), z + p.getZ(i));
  }
  g.computeVertexNormals();
  return g;
}

// The spokes are structural. The small inner fan is opal glass; the rest
// is open in front of the hall glazing, including the whole working level.
function fanlight(
  t: PlotGeometry,
  lit: PlotGeometry,
  x: number,
  y: number,
  r: number,
  rise: number,
  dock = false
) {
  const z = dock ? 0.951 : 0.725;
  t.box([2 * r + 0.06, 0.216, 0.276], [x, y - 0.037, z], steel);
  t.box([2 * r, 0.055, 0.12], [x, y - 0.105, z + 0.104], brass);
  // Over the docks keep a wide open arch around both faces of the signs.
  const spans = dock ? 16 : 12;
  const a = dock ? 7.244 : 1.86,
    b = dock ? 3.429 : 1.29;
  if (!dock) {
    lit.add(
      new THREE.CircleGeometry(1, 24, 0, Math.PI).scale(a, b, 1).translate(x, y, z - 0.085),
      stone
    );
    t.add(archStrip(x, y, z + 0.094, r * 0.65, rise * 0.65, 0.125, 0.079), copper);
    t.add(
      new THREE.CylinderGeometry(0.315, 0.339, 0.152, 16)
        .rotateX(Math.PI / 2)
        .translate(x, y, z + 0.128),
      brass
    );
    t.add(new THREE.CircleGeometry(0.19, 12).translate(x, y, z + 0.216), steel);
  }
  for (let i = 1; i < spans; i++) {
    const angle = (Math.PI * i) / spans,
      c = Math.cos(angle),
      s = Math.sin(angle);
    const inner = dock || i % 2 ? 1 / Math.hypot((r * c) / a, (rise * s) / b) : 0;
    t.beam(
      [x + inner * r * c, y + inner * rise * s, z],
      [x + r * c, y + rise * s, z],
      i === spans / 2 ? 0.179 : 0.124,
      i % 2 ? copper : steel
    );
  }
  t.add(archStrip(x, y, z + 0.01, a, b, 0.205, 0.176), coal);
  t.add(archStrip(x, y, z + 0.105, a, b, 0.079, 0), brass);
}

function arcade(t: PlotGeometry, lit: PlotGeometry, x: number, width: number, low: boolean) {
  const h = low ? 6.31 : 16.47,
    rise = low ? 2.35 : 3.69;
  const shape = new THREE.Shape(),
    r = width * 0.5;
  // Rise of a segmental arch, with an open soffit so the working floor stays visible.
  const lift = (u: number) => rise * Math.sqrt(Math.max(0, 1 - u * u));
  shape.moveTo(-r, 0);
  for (let i = 1; i <= 24; i++) {
    const a = Math.PI * (i / 24 - 1);
    shape.lineTo(r * Math.cos(a), -rise * Math.sin(a));
  }
  shape.lineTo(r, rise + 0.21);
  shape.lineTo(-r, rise + 0.21);
  shape.closePath();
  t.add(
    new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false }).translate(x, h, 0.421),
    steel
  );
  t.add(archStrip(x, h, 0.773, r, rise, low ? 0.19 : 0.31, 0.267), low ? copper : stone);
  t.add(archStrip(x, h, 0.918, r, rise, 0.068, 0, low ? 0.049 : 0.106), brass);
  if (!low) fanlight(t, lit, x, h, r, rise);
  for (const s of [-1, 1]) {
    for (const f of [0.68, 0.8, 0.92]) {
      const bottom = h + lift(f) + 0.23,
        top = h + rise + 0.224;
      t.box([0.105, top - bottom, 0.104], [x + s * f * r, (top + bottom) / 2, 0.703], copper);
    }
  }
  t.box([0.58, 0.67, 0.48], [x, h + rise, 0.684], low ? steel : stone);
  lit.box([0.326, 0.148, 0.112], [x, h + rise - 0.197, 0.937], stone);
}

// A ventilated Dutch gable over the end of a bay. The roof returns to the
// existing pitched deck, outside the six central roof-light wells.
function gable(
  b: PlotGeometry,
  t: PlotGeometry,
  lit: PlotGeometry,
  x: number,
  depth: number,
  looks: FrontageLooks
) {
  const profile = new THREE.Shape();
  profile.moveTo(-9.23, -0.49);
  for (let j = -5; j <= 5; j++) {
    const y = 0.645 + (5 - Math.abs(j)) * 0.783;
    profile.lineTo((j - 0.5) * 1.676, y);
    profile.lineTo((j + 0.5) * 1.676, y);
    t.box([1.774, 0.213, 0.932], [x + j * 1.676, eave + y + 0.113, 0.462], stone);
    t.box([1.792, 0.089, 0.979], [x + j * 1.676, eave + y + 0.257, 0.459], slate);
  }
  profile.lineTo(9.23, -0.49);
  profile.closePath();
  const face = new THREE.ExtrudeGeometry(profile, { depth: 0.635, bevelEnabled: false });
  // ART A2gables: the face as triangulated goes when A2gables is on for good.
  b.add((looks.whole ? healSlivers(face) : face).translate(x, eave, 0.165), '#f6e5d1');
  const wall = new THREE.Shape([
    new THREE.Vector2(-8.94, -0.56),
    new THREE.Vector2(8.94, -0.56),
    new THREE.Vector2(8.94, 0.302),
    new THREE.Vector2(0, 3.524),
    new THREE.Vector2(-8.94, 0.302),
  ]);
  // ART A6: the house down to the eave goes when A6 is on for good.
  b.add(
    looks.lifted
      ? gableHouse(
          wall.getPoints().map((q) => [q.x, q.y + eave] as const),
          x,
          0.252 - depth,
          0.031,
          depth > 6,
          bounds.maxX
        )
      : new THREE.ExtrudeGeometry(wall, { depth: depth - 0.221, bevelEnabled: false }).translate(
          x,
          eave,
          0.252 - depth
        ),
    '#d7c4bb'
  );
  for (const s of [-1, 1]) {
    t.add(
      // With A6 the foot of the slates stops in the deck too, 16 cm up the slope.
      new THREE.BoxGeometry(looks.lifted ? 9.449 : 9.609, 0.243, depth)
        .rotateZ(-s * 0.345)
        .translate(
          x + s * (looks.lifted ? 4.3747 : 4.45),
          eave + (looks.lifted ? 1.977 : 1.95),
          -depth * 0.5 + 0.18
        ),
      slate
    );
    t.beam([x, eave + 4.03, 0.853], [x + s * 8.85, eave + 0.41, 0.853], 0.137, stone);
    for (let i = 1; i < 6; i++) {
      const z = 0.17 - (depth * i) / 6;
      t.beam([x, eave + 3.716, z], [x + s * 8.916, eave + 0.501, z], 0.086, steel);
    }
  }
  t.box([0.234, 0.21, depth], [x, eave + 3.611, 0.17 - depth * 0.5], copper);
  t.add(new THREE.CircleGeometry(1.302, 36).translate(x, eave + 1.815, 0.826), coal);
  t.add(ring(1.315, 1.098, x, eave + 1.815, 0.88), stone);
  t.add(ring(1.057, 0.975, x, eave + 1.815, 0.905), brass);
  lit.add(new THREE.CircleGeometry(0.966, 32).translate(x, eave + 1.815, 0.854), stone);
  for (let j = -3; j <= 3; j++) {
    const y = j * 0.246;
    t.box([2 * Math.sqrt(0.966 ** 2 - y * y), 0.145, 0.127], [x, eave + 1.815 + y, 0.982], steel);
  }
}

// The four hips carry an octagonal clock lantern. Rolled copper seams
// pick out the slopes against the sky even when the glass is unlit.
function clockLantern(
  t: PlotGeometry,
  lit: PlotGeometry,
  z: number,
  bell = false,
  flagpole = false
) {
  const seat = 31.408,
    deck = 34.792;
  // Open for its bell (F9), the lantern stands taller, or the yard would see no bell.
  const up = bell ? BELFRY_RISE : 0;
  const verdigris = '#497f78';
  const roof = new THREE.CylinderGeometry(2.894, 7.18, deck - seat, 4, 1, false, Math.PI / 4)
    .scale(1, 1, 1.07)
    .translate(0, (seat + deck) / 2, z);
  t.add(roof, slate);
  for (const s of [-1, 1]) {
    for (const q of [-1, 1])
      t.beam([s * 5.071, seat, z + q * 5.435], [s * 2.053, deck, z + q * 2.193], 0.176, copper);
    for (let j = -2; j <= 2; j++) {
      t.beam([j * 1.684, seat, z + s * 5.431], [j * 0.676, deck, z + s * 2.19], 0.082, verdigris);
      t.beam([s * 5.074, seat, z + j * 1.798], [s * 2.049, deck, z + j * 0.721], 0.082, verdigris);
    }
  }
  t.box([4.877, 0.26, 5.163], [0, deck + 0.067, z], coal);
  function collar(y: number, height: number, r: number, top: number, colour: string) {
    t.add(
      new THREE.CylinderGeometry(top, r, height, 8, 1, false, Math.PI / 8).translate(
        0,
        y + height / 2,
        z
      ),
      colour
    );
  }
  collar(34.963, 0.56, 2.256, 2.16, copper);
  collar(35.229, 0.115, 2.321, 2.29, brass);
  collar(35.502, 0.271, 2.413, 2.346, coal);
  if (bell) openBelfry(t, lit, z);
  else
    // ART F9: the glazed lantern goes when F9 is on for good, with its bars below.
    lit.add(
      new THREE.CylinderGeometry(1.996, 1.996, 2.454, 8, 1, true, Math.PI / 8).translate(
        0,
        36.975,
        z
      ),
      stone
    );
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      corner = a + Math.PI / 8;
    const post = (r: number, y: number, at: number) =>
      [r * Math.sin(at), y, z + r * Math.cos(at)] as const;
    t.box(
      [0.208, 2.58 + up, 0.246],
      post(2.026, 36.994 + up / 2, corner),
      bell ? stone : steel,
      corner
    );
    if (!bell) t.box([0.119, 2.44, 0.098], post(1.884, 36.973, a), copper, a);
    for (const y of [35.925, 38.058 + up])
      t.box([0.326, 0.236, 0.313], post(2.046, y, corner), brass, corner);
    if (!bell) t.box([1.57, 0.124, 0.14], post(1.918, 37.551, a), steel, a);
  }
  collar(38.179 + up, 0.31, 2.268, 2.51, coal);
  collar(38.461 + up, 0.166, 2.568, 2.522, brass);
  collar(38.592 + up, 0.159, 2.828, 2.708, copper);
  // Bell-cast roof, with the eave kicked out over the lights.
  const crown = [
    [2.747, 38.708 + up],
    [2.155, 38.977 + up],
    [1.873, 39.378 + up],
    [1.677, 40.053 + up],
    [1.402, 40.633 + up],
    [0.855, 41.108 + up],
    [0.394, 41.278 + up],
  ] as const;
  const shell = new THREE.LatheGeometry(
    crown.map(([r, y]) => new THREE.Vector2(r, y)),
    8,
    Math.PI / 8
  );
  t.add(shell.translate(0, 0, z), verdigris);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * Math.PI) / 4;
    for (let j = 1; j < crown.length; j++) {
      const [r0, y0] = crown[j - 1],
        [r1, y1] = crown[j];
      t.beam(
        [r0 * Math.sin(a), y0, z + r0 * Math.cos(a)],
        [r1 * Math.sin(a), y1, z + r1 * Math.cos(a)],
        0.083,
        steel
      );
    }
  }
  collar(41.238 + up, 0.333, 0.537, 0.409, coal);
  collar(41.53 + up, 0.132, 0.477, 0.445, brass);
  if (flagpole) millFlagpole(t, z, up);
  // ART C14: the spike goes when C14 is on for good.
  else t.add(new THREE.CylinderGeometry(0.044, 0.11, 2.098, 8).translate(0, 42.596 + up, z), brass);
  t.add(new THREE.SphereGeometry(0.358, 12, 7).translate(0, 41.966 + up, z), brass);
}

function clockhouse(
  b: PlotGeometry,
  t: PlotGeometry,
  lit: PlotGeometry,
  lifted: boolean,
  bell?: boolean,
  louvred?: boolean,
  flagpole?: boolean
) {
  // A lantern above the shipping gable, with the clock carried clear of
  // the truck opening on the same pair of flanking masonry piers.
  const [, cy] = CLOCK_AT;
  const centre = -3.78;
  // Its front stands on the wall; with A6 the rest starts inside the roof deck.
  const [deck, crown] = [ridgeBed(4.33), eave + 9.042];
  if (lifted) {
    b.box([8.66, 9.14, 0.835], [0, eave + 4.472, 0.5175], '#fae8d7');
    b.box([8.66, crown - deck, 8.595], [0, (crown + deck) / 2, -4.1975], '#fae8d7');
  } else b.box([8.66, 9.14, 9.43], [0, eave + 4.472, centre], '#fae8d7'); // ART A6: goes
  for (const s of [-1, 1]) {
    t.box([0.541, 8.708, 0.429], [s * 3.938, 26.318, 1.13], stone);
    const quoin = lifted ? roofBedAt(3.921) : 22.124;
    t.box([0.582, 30.586 - quoin, 0.54], [s * 3.921, (30.586 + quoin) / 2, centre - 4.687], ashlar);
    for (let j = -1; j <= 1; j++) {
      const z = centre + j * 2.48;
      t.box([0.131, 4.48, 1.837], [s * 4.367, cy, z], coal);
      if (louvred) towerLouvre(t, s, cy, z);
      else {
        // ART finYard: goes when finYard is on for good, with the lit head and its bars below.
        lit.box([0.077, 4.142, 1.593], [s * 4.45, cy, z], stone);
        for (let i = -2; i <= 2; i++)
          t.box([0.164, 0.113, 1.756], [s * 4.489, cy + i * 0.759, z], steel);
        t.box([0.169, 4.222, 0.111], [s * 4.523, cy, z], steel);
      }
      t.box([0.212, 0.237, 2.037], [s * 4.428, cy - 2.26, z], stone);
      // The arched heads sit on the old glazing bars and return to the brick.
      const headY = cy + 2.023;
      const hood = new THREE.Shape();
      hood.absarc(0, 0, 0.97, 0, Math.PI, false);
      t.add(
        new THREE.ExtrudeGeometry(hood, { depth: 0.139, bevelEnabled: false, curveSegments: 8 })
          .rotateY((s * Math.PI) / 2)
          .translate(s * 4.299, headY, z),
        coal
      );
      t.add(
        new THREE.RingGeometry(0.777, 0.99, 16, 1, 0, Math.PI)
          .rotateY((s * Math.PI) / 2)
          .translate(s * 4.464, headY, z),
        stone
      );
      if (louvred) continue;
      lit.add(
        new THREE.CircleGeometry(0.797, 16, 0, Math.PI)
          .rotateY((s * Math.PI) / 2)
          .translate(s * 4.452, headY, z),
        stone
      );
      t.box([0.18, 0.754, 0.094], [s * 4.497, headY + 0.38, z], steel);
      t.box([0.212, 0.165, 1.898], [s * 4.526, headY, z], steel);
    }
    t.beam([s * 4.13, eave + 2.675, 0.625], [s * 16.078, eave + 0.23, 0.625], 0.428, stone);
    t.beam([s * 4.16, eave + 0.25, 0.597], [s * 16.071, eave + 0.25, 0.597], 0.242, steel);
    for (let i = 0; i < 6; i++) {
      const x = 4.49 + 1.95 * i;
      const h = 2.405 - 0.204 * (x - 4.13);
      t.beam([s * x, eave + 0.27, 0.597], [s * (x + 1.64), eave + h, 0.597], 0.148, copper);
    }
  }
  for (const [y, w, colour] of [
    [22.64, 9.15, ashlar],
    [22.98, 9.38, stone],
    [30.672, 9.312, stone],
    [31.022, 9.96, steel],
    [31.304, 10.22, copper],
  ] as const)
    if (lifted && y < deck)
      t.box(
        [w, 0.326, (w + 0.71) / 2 + centre - 0.1],
        [0, y, (w + 0.71) / 4 + centre / 2 + 0.05],
        colour
      );
    else t.box([w, 0.326, w + 0.71], [0, y, centre], colour);
  clockLantern(t, lit, centre, bell, flagpole);
  // A wheel of lights faces the grain intake. Its casing beds into the
  // rear wall so the concentric reveals have a solid return in side views.
  const back = centre - 4.716;
  t.add(
    new THREE.CylinderGeometry(3.286, 3.28, 0.387, 40)
      .rotateX(Math.PI / 2)
      .translate(0, cy, back - 0.134),
    stone
  );
  t.add(new THREE.CircleGeometry(3.074, 40).rotateY(Math.PI).translate(0, cy, back - 0.357), coal);
  lit.add(
    new THREE.CircleGeometry(2.806, 40).rotateY(Math.PI).translate(0, cy, back - 0.386),
    stone
  );
  for (let i = 0; i < 8; i++)
    t.add(
      new THREE.BoxGeometry(i % 2 ? 0.118 : 0.193, 5.652, 0.121)
        .rotateZ((i * Math.PI) / 8)
        .translate(0, cy, back - 0.444),
      steel
    );
  t.add(
    new THREE.RingGeometry(1.733, 1.917, 32).rotateY(Math.PI).translate(0, cy, back - 0.532),
    copper
  );
  t.add(new THREE.CircleGeometry(0.65, 24).rotateY(Math.PI).translate(0, cy, back - 0.53), brass);
  t.add(new THREE.CircleGeometry(0.442, 24).rotateY(Math.PI).translate(0, cy, back - 0.548), coal);
  t.add(
    new THREE.CylinderGeometry(3.21, 3.23, 0.163, 48).rotateX(Math.PI / 2).translate(0, cy, 0.901),
    ashlar
  );
  t.add(new THREE.CircleGeometry(3.08, 64).translate(0, cy, 0.995), coal);
  t.add(ring(3.287, 3.067, 0, cy, 1.012), stone);
  t.add(ring(2.993, 2.863, 0, cy, 1.09), brass);
  t.add(ring(2.784, 2.687, 0, cy, 1.141), coal);
  lit.add(new THREE.CircleGeometry(2.702, 64).translate(0, cy, 1.105), stone);
  t.add(ring(2.006, 1.965, 0, cy, 1.136), brass);
  for (let i = 0; i < 60; i++) {
    const major = i % 5 === 0;
    t.add(
      new THREE.PlaneGeometry(major ? 0.182 : 0.066, major ? 0.522 : 0.147)
        .translate(0, major ? 2.24 : 2.434, 0)
        .rotateZ((i * Math.PI) / 30)
        .translate(0, cy, 1.166),
      coal
    );
  }
  t.add(
    new THREE.CylinderGeometry(0.232, 0.273, 0.353, 20)
      .rotateX(Math.PI / 2)
      .translate(0, cy, 1.326),
    brass
  );
}

/** Which of the art report's changes the frontage is built with. */
export interface FrontageLooks {
  /** A2gables: gable faces with no broken triangles. */
  whole: boolean;
  /** A6: the brick behind the gables starts at the roof. */
  lifted: boolean;
  /** B15: solid walls at the back and on the west side, and a base under the glass. */
  walls: boolean;
  /** B16: the windows' light on the ground is left to the ground. */
  shapes?: boolean;
  /** F9: the lantern stands open round a bell. */
  bell?: boolean;
  /** B23: the front's door for people stands in a brick porch. */
  porch?: boolean;
  /** finBrick: bricks of life size, and one brick, band and foot round every corner. */
  life?: boolean;
  /** B21: the sifters' dust collectors, fan house and stack on the west side of the roof. */
  dust?: boolean;
  /** finYard: the clock tower on two piers, louvres in its sides, no discs of light before it. */
  tower?: boolean;
  /** C14: a flagpole in place of the spike on the clock tower's crown. */
  flagpole?: boolean;
}
const looksNow = (): FrontageLooks => ({
  whole: artOn('A2gables'),
  lifted: artOn('A6'),
  walls: artOn('B15'),
  shapes: artOn('B16'),
  bell: artOn('F9'),
  porch: artOn('B23'),
  life: artOn('finBrick'),
  dust: artOn('B21'),
  tower: artOn('finYard'),
  flagpole: artOn('C14'),
});

// All projections use one local convention: outward is +Z, zero at the
// original wall. Turn and merge the four faces once, never in the render loop.
export function buildMillFrontage(roof?: MillRoof, looks: FrontageLooks = looksNow()) {
  const brick = new PlotGeometry(),
    trim = new PlotGeometry(),
    lamps = new PlotGeometry();
  for (const [angle, dock] of [
    [0, true],
    [Math.PI, true],
    [-Math.PI / 2, false],
    [Math.PI / 2, false],
  ] as const) {
    const b = new PlotGeometry(),
      t = new PlotGeometry(),
      lit = new PlotGeometry();
    /** Brick no cornice lamp hangs over (ART finYard). */
    const unlit: THREE.BufferGeometry[] = [];
    const reach = dock ? bounds.maxZ : bounds.maxX;
    const half = dock ? bounds.maxX : bounds.maxZ;
    const xs = dock ? [-39.5, -20, -16.4, 16.4, 20, 39.5] : [-49.53, -30, -10, 10, 30, 49.53];
    const bonded = looks.life ? xs.map((x) => pierWork(b, t, lit, x, half, eave, dock)) : [];
    if (!looks.life) for (const x of xs) pier(b, t, lit, x, Math.abs(x) > half - 1);
    const bays = dock ? [-30, 30] : [-40, -20, 0, 20, 40];
    for (const x of bays) {
      const edge = Math.abs(x) > half - 11;
      const mid = edge ? x - Math.sign(x) * 0.239 : x;
      const w = edge ? 18.237 : 18.927;
      arcade(t, lit, mid, w, false);
      arcade(t, lit, mid, w, true);
      t.box([w + 0.4, 0.382, 0.485], [mid, 8.823, 0.588], steel);
      t.box([w + 0.48, 0.128, 0.573], [mid, 9.055, 0.601], stone);
      for (const sign of [-1, 1]) {
        const along = mid + sign * w * 0.373;
        t.box([0.202, 7.37, 0.274], [along, 12.784, 0.582], steel);
        // The rear elevation reverses local X. Terminate the mullion on
        // the canopy above each step-free landing, clear of the open leaf.
        const portal =
          dock &&
          PERSONNEL_DOORS.find(
            (door) =>
              door.wallZ === reach * Math.cos(angle) &&
              Math.abs(door.x * door.outward - along) < PERSONNEL_DOOR.landing.width / 2 + 0.103
          );
        const porch = looks.porch && looks.walls && angle === 0 && portal;
        const bottom = porch
          ? FRONT_DOOR.porch.top - 0.9 // inside the porch's gable
          : portal
            ? PERSONNEL_DOOR.openingTop + 0.463
            : looks.walls
              ? frontagePostFoot(angle)
              : 0.858;
        t.box([0.205, 8.508 - bottom, 0.246], [along, (8.508 + bottom) / 2, 0.559], steel);
        // ART B23: the front's own steel canopy goes when B23 is on for good.
        if (portal && !porch) {
          const u = portal.x * portal.outward;
          const canopy = PERSONNEL_DOOR.landing.width + 0.34;
          t.box([canopy, 0.234, 1.681], [u, bottom - 0.117, 1.091], steel);
          t.box([canopy + 0.086, 0.095, 1.713], [u, bottom - 0.021, 1.099], copper);
          lit.box([1.281, 0.062, 0.188], [u, bottom - 0.258, 1.712], stone);
        }
      }
      if (dock || Math.abs(x) === 20) gable(b, t, lit, mid, dock ? 6.872 : 5.78, looks);
    }
    if (looks.life) {
      wallCourse(t, half, [20.731, 21.553], [0.2635, 0.6205], copper);
      wallCourse(t, half, [21.827, 22.037], [0.194, 1.086], stone);
      wallCourse(t, half, [20.414, 20.648], [0.405, 1.001], coal);
    } else {
      // ART finBrick: goes when finBrick is on for good.
      t.box([half * 2, 0.822, 0.357], [0, 21.142, 0.442], copper);
      t.box([half * 2 + 0.207, 0.21, 0.892], [0, 21.932, 0.64], stone);
      t.box([half * 2, 0.234, 0.596], [0, 20.531, 0.703], coal);
    }
    for (let i = -half + 1; i < half; i += 2)
      t.box([0.327, 0.363, 0.597], [i, 21.651, 0.713], ashlar);
    if (dock) {
      t.box([32.78, 0.469, 0.467], [0, 14.567, 0.595], steel);
      t.box([32.25, 0.178, 0.504], [0, 14.878, 0.638], stone);
      t.box([32.33, 0.377, 0.625], [0, 19.957, 0.638], steel);
      for (const s of [-1, 1]) {
        t.beam([s * 15.871, 14.988, 0.618], [s * 11.774, 19.804, 0.618], 0.338, steel);
        t.beam([s * 15.847, 17.552, 0.636], [s * 13.984, 19.819, 0.636], 0.217, copper);
        t.box([0.275, 4.882, 0.422], [s * 7.443, 17.382, 0.566], steel);
      }
      t.add(archStrip(0, 15.071, 0.959, 15.704, 4.758, 0.291, 0.271), stone);
      fanlight(t, lit, 0, 15.071, 15.704, 4.758, true);
      if (angle === 0) {
        clockhouse(b, t, lit, looks.lifted, looks.bell, looks.tower, looks.flagpole);
        if (looks.tower) unlit.push(...towerPiers(b, t));
        t.box([12.586, 2.97, 0.374], [-30, 21.206, 0.975], coal);
        t.box([12.205, 2.717, 0.096], [-30, 21.206, 1.205], brass);
      }
    }
    b.parts.forEach(masonrySurface);
    for (const g of unlit) (g.getAttribute('uv1').array as Float32Array).fill(0);
    for (const bond of bonded) bond();
    const porch = looks.porch && looks.walls && angle === 0;
    if (looks.walls) addHallWalls(angle, b, t, porch);
    if (porch) addFrontPorch(b, t, lit);
    for (const [from, to] of [
      [b, brick],
      [t, trim],
      [lit, lamps],
    ])
      for (const part of from.parts) to.parts.push(part.translate(0, 0, reach).rotateY(angle));
  }
  if (looks.dust) {
    const house = new PlotGeometry();
    addRoofDustPlant(trim, house, lamps);
    for (const part of house.parts) {
      masonrySurface(part);
      // No cornice lamp hangs over it, so no lamp washes its brick.
      (part.getAttribute('uv1').array as Float32Array).fill(0);
      brick.parts.push(part);
    }
  }
  // The lantern joinery shares this permanent shadow batch, independent
  // of batten LOD. Glass stays in its own single non-casting submission.
  const glazing = roof ? addRoofLanterns(trim, lamps, roof) : undefined;
  return {
    ...(glazing ? { glazing } : {}),
    brick: brick.finish(),
    trim: trim.finish({ keepIndices: true }),
    lamps: lamps.finish({ keepIndices: true }),
    spill: buildWindowSpill(looks.walls, looks.shapes, looks.porch && looks.walls, looks.tower),
  };
}

// Direct spill from the glazed bays. Project the mullions at the wall, then
// widen their penumbra across the paving. One additive mesh, no point lights.
// The falloff is baked at construction; the exterior dimmer drives the batch.
// ART B16: the light on the ground is worked out in the ground's own light instead
// (`shaders/hallLightPlan.ts`), and only the halos stay here.
function buildWindowSpill(walls: boolean, shapes = false, porch = false, tower = false) {
  const pos: number[] = [],
    col: number[] = [],
    index: number[] = [];
  const project = (yaw: number, u: number, y: number, v: number, a: number) => {
    pos.push(u * Math.cos(yaw) + v * Math.sin(yaw), y, v * Math.cos(yaw) - u * Math.sin(yaw));
    col.push(1, 0.595, 0.238, a);
  };
  function glow(
    yaw: number,
    u: number,
    y: number,
    v: number,
    rx: number,
    ry: number,
    amount: number
  ) {
    const start = pos.length / 3;
    project(yaw, u, y, v, amount);
    for (let i = 0; i < 20; i++) {
      const a = (i * Math.PI) / 10;
      project(yaw, u + rx * Math.cos(a), y + ry * Math.sin(a), v, 0);
      index.push(start, start + i + 1, start + ((i + 1) % 20) + 1);
    }
  }
  for (const yaw of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
    const end = Math.abs(Math.cos(yaw)) > 0.5,
      reach = end ? bounds.maxZ : bounds.maxX;
    const bays = end ? [-30, 30] : [-40, -20, 0, 20, 40];
    for (const x of bays) {
      const depths = [0.44, 1.2, 1.85, 3.2, 5.1, 8.6, 13.7, 18];
      const start = pos.length / 3,
        across = 40;
      // ART B16: goes when B16 is on for good.
      for (const [j, z] of shapes ? [] : depths.entries())
        for (let k = 0; k <= across; k++) {
          const ratio = k / across,
            f = ratio * 2 - 1;
          const gate = THREE.MathUtils.smoothstep(1 - Math.abs(f), 0, 0.26);
          const opening = 1 - Math.exp(-z * 0.78);
          const pane = 1 - Math.pow(Math.cos(ratio * Math.PI * 8), 8) * 0.66 * Math.exp(-z * 0.34);
          const apron = 0.057 + 0.165 * Math.exp(-z * 0.45);
          const lit = walls ? yardLight(yaw, x + f * (10.15 + 0.46 * z), z) : 1;
          const falloff = lit * (1 - THREE.MathUtils.smoothstep(z, 2, 18));
          project(
            yaw,
            x + f * (10.15 + 0.46 * z),
            EXTERIOR_LAYERS.ground,
            reach + z,
            gate * opening * pane * apron * falloff
          );
          if (k && j) {
            const a = start + j * (across + 1) + k;
            index.push(a - across - 2, a - 1, a, a - across - 2, a, a - across - 1);
          }
        }
      for (const side of [-1, 1])
        glow(yaw, x + side * 9.72, 19.87, reach + 1.12, 1.518, 2.171, 0.078);
      glow(yaw, x, 8.46, reach + 1.19, 1.672, 1.21, 0.117);
    }
  }
  if (porch) {
    // The porch lamps' halos, and the light that falls on the doorstep.
    for (const [u, y, v] of PORCH_LANTERNS) glow(0, u, y, bounds.maxZ + v + 0.12, 0.62, 0.62, 0.2);
    const start = pos.length / 3;
    const [u, v] = [FRONT_DOOR.x, bounds.maxZ + 1.7];
    project(0, u, 0.012, v, 0.22);
    for (const [r, a] of [
      [0.45, 0.13],
      [1, 0],
    ])
      for (let i = 0; i < 24; i++) {
        const turn = (i * Math.PI) / 12;
        project(0, u + 2.9 * r * Math.cos(turn), 0.012, v + 2.6 * r * Math.sin(turn), a);
        const [k, next] = [start + 1 + i, start + 1 + ((i + 1) % 24)];
        if (r < 1) index.push(start, next, k);
        else index.push(k, next, next + 24, k, next + 24, k + 24);
      }
  }
  // ART finYard: both discs go when finYard is on for good. From the side they lay beside the tower.
  if (!tower) {
    glow(0, 0, CLOCK_AT[1], CLOCK_AT[2] + 0.29, 5.05, 5.05, 0.074);
    glow(0, 0, 36.975, bounds.maxZ - 1.411, 4.089, 3.68, 0.094);
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return g;
}

// Leaf pointers and counterweights in the plane of the clock. Both pivots
// stay at the dial centre; the brass cap covers the two moving bearings.
function clockPointer(length: number, width: number) {
  const outline = new THREE.Shape();
  outline.moveTo(0, length);
  for (const [x, y] of [
    [-1, 0.69],
    [-0.35, 0.49],
    [-0.51, 0.1],
    [-0.29, -0.237],
    [-0.71, -0.344],
    [0, -0.432],
    [0.71, -0.344],
    [0.29, -0.237],
    [0.51, 0.1],
    [0.35, 0.49],
    [1, 0.69],
  ] as const)
    outline.lineTo(width * x, length * y);
  outline.closePath();
  return outline;
}
// ART endView: broader, as on a tower that is read from the road. The thin ones were lost in the
// evening, when the sun falls straight on the dial.
const BOLD_HANDS = artOn('endView');
const hourPointer = clockPointer(1.692, BOLD_HANDS ? 0.4 : 0.232);
const minutePointer = clockPointer(2.45, BOLD_HANDS ? 0.29 : 0.159);

const noPick = () => {};
const NIGHT_HALL = artOn('endNight');
const spill = new THREE.MeshBasicMaterial({
  vertexColors: true,
  blending: THREE.AdditiveBlending,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: POLYGON_OFFSET.exteriorOverlay.factor,
  polygonOffsetUnits: POLYGON_OFFSET.exteriorOverlay.units,
});
// ART D20: `spill` itself goes when D20 is on for good. The setts light themselves.
const spillOffSetts = clearOfSetts(spill);
const wash = wallWash();
const masonry = new THREE.MeshStandardMaterial({
  ...millFrontageMaps(),
  ...(artOn('B15') && { map: hallBrickMap() }), // ART B15: the darkest bricks lifted.
  normalScale: new THREE.Vector2(0.79, 0.79),
  emissiveMap: wash,
  emissive: '#ffc083',
  vertexColors: true,
  roughness: 0.856,
});
const trimPaint = (finish: { reliefMetres?: number } = {}) =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.515, metalness: 0.112 }),
    'painted',
    finish
  );
const painted = trimPaint();

/** What rain takes from the brick and from the stone and paint: soaked, they are this much darker. */
const RAIN_DARKENS = { brick: 0.34, trim: 0.2 } as const;
let lifeSize: ReturnType<typeof lifeSizeFrontage> | undefined;
/**
 * The frontage in bricks of life size. The lamps' wash falls ON the brick, as light:
 * added over it, as it was, it painted the wall orange whatever the brick's own colour.
 */
function lifeSizeFrontage() {
  const lamplight = wallWash();
  const data = lamplight.image.data as Uint8Array;
  for (let i = 0; i < data.length; i += 4) {
    data[i + 1] = Math.round(data[i + 1] * 0.78);
    data[i + 2] = Math.round(data[i + 2] * 0.5);
  }
  return {
    brick: lifeSizeBrick('mill-brick', { lightMap: lamplight, lightMapIntensity: 0 }),
    // The gallery indoors shares `painted`, and no rain falls there. Out here the low sun is
    // mirrored in the girders, which are flat plate: swells would break it into blotches.
    trim: trimPaint({ reliefMetres: 0.003 }),
  };
}
const lens = new THREE.MeshStandardMaterial({
  color: '#fff3c8',
  roughness: 0.44,
  emissive: '#ffe4a2',
});
const lanternGlow = lanternGlowMaterial();
const hands = new THREE.MeshStandardMaterial({ color: coal, roughness: 0.71 });

/**
 * The gallery's floor from below (finMills): iron plates, each joint under a riveted
 * strap. The joists cross the long straps; the short ones stand clear of the throats.
 */
function deckSeams(g: PlotGeometry, under: number, z: number) {
  const strap = '#39464a';
  const rivet = new THREE.ConeGeometry(0.028, 0.02, 4, 1, true)
    .rotateX(Math.PI)
    .translate(0, under - 0.024, 0);
  const joint = (x: number, at: number, wide: number, deep: number) => {
    g.box([wide, 0.024, deep], [x, under - 0.004, at], strap);
    const long = wide > deep;
    const count = Math.floor(Math.max(wide, deep) / 0.72);
    for (let i = 0; i < count; i++) {
      const along = (i - (count - 1) / 2) * 0.72;
      for (const s of [-0.05, 0.05])
        g.add(
          rivet.clone().translate(x + (long ? along : s), 0, at + (long ? s : along)),
          '#66767a'
        );
    }
  };
  for (const s of [-1, 1]) {
    for (const across of [1.55, 3.1]) joint(0, z + s * across, 42.8, 0.17);
    for (const x of [-17.5, -12.5, -7.5, 0, 7.5, 12.5, 17.5]) joint(x, z + s * 2.325, 0.17, 1.38);
    for (const x of [-18.6, -13.6, -8.6, -3.6, 3.6, 8.6, 13.6, 18.6])
      joint(x, z + s * 3.86, 0.17, 1.35);
  }
  rivet.dispose();
}

/**
 * The gallery post's head (finMills): boxed in like its shaft and splayed to the knees on
 * either side. Its bare flanges, square to the light, shone as two blank white strips.
 */
function galleryHead() {
  const plan = [
    [0.3, 0.08],
    [0.2, 0.2],
    [-0.2, 0.2],
    [-0.3, 0.08],
    [-0.3, -0.08],
    [-0.2, -0.2],
    [0.2, -0.2],
    [0.3, -0.08],
  ].map(([x, z]) => new THREE.Vector2(x, z));
  return new THREE.ExtrudeGeometry(new THREE.Shape(plan), { depth: 2.0, bevelEnabled: false })
    .rotateX(-Math.PI / 2)
    .translate(0, -0.93, 0);
}

// Cast knees and fluted capitals on the original gallery posts. The north
// girder has three short brackets where the flour spouts pass under its lip.
export function buildGalleryCastings() {
  const frame = new PlotGeometry(),
    lamps = new PlotGeometry();
  const z = SITE_LAYOUT.factory.zones.sifting;
  const cap = SITE_LAYOUT.datum.mezzanine - 0.15 - 0.16 - 0.7;
  const risers = SITE_LAYOUT.machines.sifters.map((s) => getSpoutRiserX(s.position[0]));
  const knee = new THREE.Shape();
  knee.moveTo(0, 0);
  knee.lineTo(2.15, 0);
  knee.lineTo(2.15, -0.115);
  knee.absarc(2.15, -2.115, 2, Math.PI / 2, Math.PI, false);
  knee.lineTo(0, -2.115);
  knee.closePath();
  const hole = new THREE.Path();
  hole.absarc(0.5, -0.47, 0.193, 0, Math.PI * 2, true);
  knee.holes.push(hole);
  const cast = new THREE.ExtrudeGeometry(knee, {
    depth: 0.16,
    bevelEnabled: false,
    curveSegments: 8,
  }).translate(0, 0, -0.08);
  const edging = new THREE.TorusGeometry(2.014, 0.048, 4, 12, Math.PI / 2)
    .rotateZ(Math.PI / 2)
    .translate(2.15, -2.115, 0);
  const bead = new THREE.TorusGeometry(0.213, 0.027, 4, 16).translate(0.5, -0.47, 0);
  // ART finMills: goes when finMills is on for good.
  const mills = artOn('finMills');
  const head = galleryHead();
  for (const side of [-1, 1]) {
    const line = z + side * 4.8;
    const face = line + side * 0.197;
    // Each run closes against the end posts. Nothing reaches past the
    // original slab or projects into the aisle at head height.
    frame.box([43, 0.49, 0.13], [0, cap + 0.36, face], steel);
    for (const dy of [0.126, 0.602]) {
      frame.box([43, 0.066, 0.16], [0, cap + dy, face], copper);
      frame.box([43, 0.035, 0.034], [0, cap + dy, face + side * 0.09], stone);
    }
    frame.box([43, 0.164, 0.065], [0, cap + 0.77, line + side * 0.685], coal);
    frame.box([43, 0.048, 0.082], [0, cap + 0.815, line + side * 0.696], brass);
    for (const x of PROCESS_GALLERY_POST_X) {
      for (const dir of [-1, 1]) {
        if (Math.abs(x + dir * 2.35) > 21.5) continue;
        const offset = x + dir * 0.167;
        if (side < 0 && risers.some((r) => (r - x) * dir > 0 && (r - x) * dir < 2.35)) {
          frame.beam(
            [offset, cap - 1.13, line],
            [x + dir * 0.494, cap - 0.039, line],
            0.127,
            steel
          );
          continue;
        }
        const turn = dir === 1 ? 0 : Math.PI;
        frame.add(cast.clone().rotateY(turn).translate(offset, cap, line), steel);
        for (const g of [edging, bead]) {
          for (const dz of [-0.08, 0.08])
            frame.add(
              g
                .clone()
                .rotateY(turn)
                .translate(offset, cap, line + dz),
              g === bead ? brass : copper
            );
        }
      }
      for (const f of [-1, 1]) {
        frame.box([0.22, 5.61, 0.08], [x, 3.06, line + f * 0.09], steel);
        frame.box([0.045, 4.75, 0.062], [x, 3.27, line + f * 0.144], copper);
      }
      for (const y of [0.22, 0.68, cap - 2.1, cap - 1.88, cap - 0.18]) {
        frame.rolled([0.47, 0.118, 0.47], [x, y, line], steel, 0.028);
        frame.box([0.417, 0.041, 0.417], [x, y + 0.078, line], brass);
      }
      if (mills) {
        frame.add(head.clone().translate(x, cap - 0.95, line), steel);
        for (const f of [-1, 1])
          frame.box([0.045, 1.44, 0.062], [x, cap - 0.99, line + f * 0.194], copper);
      }
      frame.rolled([0.74, 0.523, 0.15], [x, cap + 0.36, face + side * 0.114], copper, 0.031);
      for (const dx of [-0.215, 0.215])
        for (const dy of [0.235, 0.485]) {
          frame.round([x + dx, cap + dy, face + side * 0.198], [0.056, 0.056, 0.042], brass);
        }
    }
    for (const x of [-15, -5, 5, 15]) {
      frame.rolled([3.48, 0.394, 0.21], [x, cap + 0.344, face + side * 0.122], coal, 0.044);
      lamps.box([3.11, 0.175, 0.091], [x, cap + 0.326, face + side * 0.252], stone);
      for (const dx of [-1.054, 0, 1.054])
        frame.box([0.055, 0.246, 0.123], [x + dx, cap + 0.326, face + side * 0.25], brass);
    }
  }
  if (mills) deckSeams(frame, cap + 0.7, z);
  if (artOn('B21'))
    addSifterDuct(
      frame,
      SITE_LAYOUT.machines.sifters.map((s) => s.position[0])
    );
  cast.dispose();
  edging.dispose();
  bead.dispose();
  head.dispose();
  return { castings: frame.finish(), lenses: lamps.finish() };
}

export function GalleryCastings({ glow }: { glow: THREE.Material }) {
  const { castings, lenses } = useMemo(buildGalleryCastings, []);
  useEffect(
    () => () => {
      castings.dispose();
      lenses.dispose();
    },
    [castings, lenses]
  );
  return (
    <>
      <mesh
        name="gallery-cast-knees"
        geometry={castings}
        material={painted}
        receiveShadow
        castShadow
        raycast={noPick}
      />
      <mesh name="gallery-task-lamps" geometry={lenses} material={glow} raycast={noPick} />
    </>
  );
}

export function MillFrontage({
  roof,
  glass,
}: {
  roof: MillRoof;
  glass: THREE.MeshStandardMaterial;
}) {
  const whole = useArtSwitch('A2gables'),
    lifted = useArtSwitch('A6'),
    walls = useArtSwitch('B15'),
    lantern = useArtSwitch('B16'),
    bell = useArtSwitch('F9'),
    porch = useArtSwitch('B23'),
    planned = useArtSwitch('B22') || lantern,
    life = useArtSwitch('finBrick'),
    dust = useArtSwitch('B21'),
    tower = useArtSwitch('finYard'),
    flagpole = useArtSwitch('C14'),
    spilt = useArtSwitch('D20') ? spillOffSetts : spill;
  const g = useMemo(
    () =>
      buildMillFrontage(roof, {
        whole,
        lifted,
        walls,
        shapes: lantern,
        bell,
        porch,
        life,
        dust,
        tower,
        flagpole,
      }),
    [roof, whole, lifted, walls, lantern, bell, porch, life, dust, tower, flagpole]
  );
  const outside = life ? (lifeSize ??= lifeSizeFrontage()) : null;
  const hours = useRef<THREE.Group>(null),
    minutes = useRef<THREE.Group>(null);
  useEffect(
    () => () => {
      for (const item of Object.values(g)) item.dispose();
    },
    [g]
  );
  useFrame(() => {
    const time = shownHour(useGameSimulationStore.getState().gameTime);
    if (hours.current && minutes.current) {
      hours.current.rotation.z = (-time * Math.PI) / 6;
      minutes.current.rotation.z = -(time % 1) * Math.PI * 2;
    }
    spilt.opacity = EXTERIOR_LAMP_LEVEL.value;
    spilt.visible = spilt.opacity > 0.001;
    lens.emissiveIntensity = EXTERIOR_LAMP_LEVEL.value * 1.66;
    masonry.emissiveIntensity = EXTERIOR_LAMP_LEVEL.value * 0.846;
    if (life) {
      const { brick, trim } = (lifeSize ??= lifeSizeFrontage());
      brick.lightMapIntensity = EXTERIOR_LAMP_LEVEL.value * 6.5;
      const soaked = 1 - RAIN_DARKENS.brick * SURFACE_WETNESS.value;
      lowSunOn(brick.color.setScalar(soaked), LOW_SUN_BRICK);
      hallBrickMaterial().color.copy(brick.color);
      lowSunOn(trim.color.setScalar(1 - RAIN_DARKENS.trim * SURFACE_WETNESS.value), LOW_SUN_STONE);
    }
    lanternGlow.visible = spilt.visible;
    HALL_FILL_UNDO.key.y = planned ? EXTERIOR_LAMP_LEVEL.value : 0;
    if (NIGHT_HALL) HALL_AFTER_DARK.value = afterDark(time) * EXTERIOR_LAMP_LEVEL.value;
  });
  return (
    <group name="mill-frontage">
      {g.glazing && <mesh geometry={g.glazing} material={glass} raycast={noPick} />}
      {g.glazing && lantern && (
        <mesh
          name="roof-lantern-glow"
          geometry={g.glazing}
          material={lanternGlow}
          raycast={noPick}
        />
      )}
      <mesh
        geometry={g.brick}
        material={outside ? outside.brick : masonry}
        castShadow
        receiveShadow
        raycast={noPick}
      />
      <mesh
        geometry={g.trim}
        material={outside ? outside.trim : painted}
        castShadow
        receiveShadow
        raycast={noPick}
      />
      <mesh geometry={g.spill} material={spilt} raycast={noPick} />
      <mesh geometry={g.lamps} material={lens} raycast={noPick} />
      {bell && <MillBell />}
      {flagpole && <GoodShift />}
      {dust && <StackVapour />}
      <group position={CLOCK_AT} name="mill-clock">
        <group ref={hours}>
          <mesh position={[0, 0, 0.011]} material={hands} raycast={noPick}>
            <extrudeGeometry args={[hourPointer, { depth: 0.055, bevelEnabled: false }]} />
          </mesh>
        </group>
        <group ref={minutes}>
          <mesh position={[0, 0, 0.096]} material={hands} raycast={noPick}>
            <extrudeGeometry args={[minutePointer, { depth: 0.055, bevelEnabled: false }]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
