import * as THREE from 'three';
import { useMemo, useEffect } from 'react';
import { castleWorldPosition, castleApproachVertexHeight } from '../../utils/castleNavigation';
import { getTerrainGridSegments } from '../terrain/terrainTypes';
import { sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import { sampleSceneryGroundHeight } from '../environment/foothillGround';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  CASTLE_STEPS,
  CASTLE_APPROACH,
  CASTLE_ACCESS_LANTERNS,
  CASTLE_ACCESS_LIGHT,
  CASTLE_STAIR_X,
  CASTLE_STAIR_WIDTH,
  CASTLE_ROCK_SINK,
} from '../../constants/castleAccess';
import { CASTLE_COURT_BUILT, TERRACE_GATE_Z } from '../../constants/castleCourt';
import { useGraphicsStore } from '../../stores/graphicsStore';
import {
  ExteriorLampPool,
  ExteriorPointLight,
  EXTERIOR_LAMP_LENS_MATERIAL,
} from '../exterior/ExteriorLighting';
import { GardenPlot as PlotGeometry } from '../garden/gardenPlot';
import { applyWorldSurface } from '../../utils/worldSurface';

/** Keeps the stair-top lantern warm without clipping the adjacent limestone pier. */
const CASTLE_GATE_LIGHT_GAIN = { value: 0.36 };

/** Closed stone support with a top triangulated identically to walking. */
export function createCastleApproachGeometry(segments: number): THREE.BufferGeometry {
  const a = CASTLE_APPROACH,
    vertices: number[] = [],
    faces: number[] = [];
  for (let row = 0; row <= a.rows; row++) {
    const z = a.minZ + (row * (a.maxZ - a.minZ)) / a.rows;
    for (let column = 0; column <= a.columns; column++) {
      const x = CASTLE_STAIR_X - CASTLE_STAIR_WIDTH / 2 + (column * CASTLE_STAIR_WIDTH) / a.columns;
      const top = castleApproachVertexHeight(x, z, segments);
      vertices.push(x, top, z);
    }
  }
  const topCount = vertices.length / 3;
  for (let i = 0; i < topCount; i++) {
    const x = vertices[i * 3],
      z = vertices[i * 3 + 2];
    const [wx, , wz] = castleWorldPosition(x, 0, z);
    const castle = SITE_LAYOUT.landmarks.castle;
    const ground =
      (SITE_LAYOUT.datum.terrain +
        sampleTerrainGroundHeight(wx, wz, segments) -
        castle.position[1]) /
        castle.scale +
      CASTLE_ROCK_SINK;
    vertices.push(x, Math.min(vertices[i * 3 + 1] - 0.15, ground - 0.25), z);
  }
  for (let row = 0; row < a.rows; row++)
    for (let column = 0; column < a.columns; column++) {
      const i = row * (a.columns + 1) + column,
        next = i + a.columns + 1;
      faces.push(i, next, i + 1, i + 1, next, next + 1);
      faces.push(
        i + topCount,
        i + 1 + topCount,
        next + topCount,
        i + 1 + topCount,
        next + 1 + topCount,
        next + topCount
      );
    }
  const side = (i: number, j: number) =>
    faces.push(i, j, i + topCount, j, j + topCount, i + topCount);
  for (let column = 0; column < a.columns; column++) {
    side(column + 1, column);
    const far = a.rows * (a.columns + 1) + column;
    side(far, far + 1);
  }
  for (let row = 0; row < a.rows; row++) {
    const i = row * (a.columns + 1),
      j = i + a.columns;
    side(i, i + a.columns + 1);
    side(j + a.columns + 1, j);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  // Box/extruded stair parts carry UVs even though this shared finish does not
  // sample them. Keep the merge layout without allocating a texture.
  geometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((vertices.length / 3) * 2), 2)
  );
  return geometry;
}

// One draw for the treads and the two stone cheek walls. Shared by the delivered
// palace and its fallback, so loading failure cannot remove the walking route.
export function createCastleStepsGeometry(segments = 128): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [createCastleApproachGeometry(segments)];
  for (const { minZ, maxZ, height } of CASTLE_STEPS) {
    parts.push(
      new THREE.BoxGeometry(CASTLE_STAIR_WIDTH, height, maxZ - minZ).translate(
        CASTLE_STAIR_X,
        height / 2,
        (minZ + maxZ) / 2
      )
    );
  }
  // Smooth parapet caps follow each flight; the resting landing is horizontal.
  const profile = new THREE.Shape();
  profile.moveTo(15.7, 0);
  profile.lineTo(24.7, 0);
  profile.lineTo(24.7, 1.005);
  profile.lineTo(21.1, 2.38);
  profile.lineTo(20.2, 2.38);
  profile.lineTo(16.6, 3.88);
  profile.lineTo(15.7, 3.88);
  profile.closePath();
  // ART F5: the cheeks start below the ways through to the terrace and to the ramp's landing.
  const short = new THREE.Shape();
  short.moveTo(TERRACE_GATE_Z, 0);
  short.lineTo(24.7, 0);
  short.lineTo(24.7, 1.005);
  short.lineTo(21.1, 2.38);
  short.lineTo(20.2, 2.38);
  short.lineTo(TERRACE_GATE_Z, cheekTopY(TERRACE_GATE_Z));
  short.closePath();
  for (const side of [-1, 1]) {
    const outline = CASTLE_COURT_BUILT ? short : profile;
    const cheek = new THREE.ExtrudeGeometry(outline, { depth: 0.2, bevelEnabled: false, steps: 1 });
    // profile x becomes local z, extrusion becomes local x.
    cheek.rotateY(-Math.PI / 2);
    cheek.translate(CASTLE_STAIR_X + side * (CASTLE_STAIR_WIDTH / 2) + (side > 0 ? 0.2 : 0), 0, 0);
    parts.push(cheek);
  }
  const nonIndexed = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(nonIndexed);
  for (const part of new Set([...parts, ...nonIndexed])) part.dispose();
  return merged;
}
const MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({ color: '#dce5e9', roughness: 0.8 }),
  'masonry',
  { lichen: 0.08, weatherWet: true }
);

const LANTERN_GEOMETRY = (() => {
  const g = new PlotGeometry();
  const iron = '#324140';
  const ironDark = '#253130';
  const ironAccent = '#495d59';
  const brass = '#9e8452';
  for (const [x, y, z] of CASTLE_ACCESS_LANTERNS) {
    // Stepped wrought-iron plinth collar seated flush on the cheek wall parapet cap (y - 0.72),
    // with a recessed wall-clamp bracket extending cleanly down the outer cheek face.
    g.box([0.22, 0.24, 0.22], [x, y - 0.84, z], ironDark);
    g.box([0.26, 0.065, 0.26], [x, y - 0.695, z], ironDark);
    g.box([0.19, 0.065, 0.19], [x, y - 0.635, z], iron);
    // Fluted/octagonal cast-iron post shaft with mid-collar moulding.
    g.add(new THREE.CylinderGeometry(0.058, 0.072, 0.42, 8).translate(x, y - 0.43, z), iron);
    g.add(new THREE.CylinderGeometry(0.084, 0.084, 0.04, 8).translate(x, y - 0.48, z), ironAccent);
    // Scrolled bracket cradle below the lower lantern gallery.
    for (const [dx, dz] of [
      [-0.12, 0],
      [0.12, 0],
      [0, -0.12],
      [0, 0.12],
    ]) {
      g.box(
        [dx !== 0 ? 0.16 : 0.032, 0.036, dz !== 0 ? 0.16 : 0.032],
        [x + dx, y - 0.31, z + dz],
        ironDark
      );
      g.box([0.038, 0.12, 0.038], [x + dx * 1.15, y - 0.35, z + dz * 1.15], iron);
    }
    // Lower stepped cornice gallery and upper eave collar.
    g.box([0.38, 0.045, 0.38], [x, y - 0.265, z], ironDark);
    g.box([0.46, 0.05, 0.46], [x, y - 0.225, z], iron);
    g.box([0.46, 0.05, 0.46], [x, y + 0.23, z], iron);
    // Corner mullions + subtle mid-glazing crossbars (3 mm proud of 0.34 lens).
    for (const side of [-1, 1]) {
      for (const edge of [-1, 1]) {
        g.box([0.044, 0.47, 0.044], [x + side * 0.19, y, z + edge * 0.19], iron);
        g.add(
          new THREE.CylinderGeometry(0.022, 0.026, 0.045, 6).translate(
            x + side * 0.19,
            y + 0.265,
            z + edge * 0.19
          ),
          ironAccent
        );
      }
      g.box([0.36, 0.018, 0.014], [x, y, z + side * 0.18], ironDark);
      g.box([0.014, 0.018, 0.36], [x + side * 0.18, y, z], ironDark);
    }
    // Stepped hipped pagoda hood cap and decorative brass-tipped spire finial.
    g.box([0.54, 0.04, 0.54], [x, y + 0.265, z], ironDark);
    g.add(
      new THREE.CylinderGeometry(0.16, 0.34, 0.14, 4)
        .rotateY(Math.PI / 4)
        .translate(x, y + 0.35, z),
      iron
    );
    g.add(
      new THREE.CylinderGeometry(0.095, 0.115, 0.065, 8).translate(x, y + 0.445, z),
      ironAccent
    );
    g.add(new THREE.CylinderGeometry(0.018, 0.07, 0.11, 8).translate(x, y + 0.53, z), ironDark);
    g.add(new THREE.SphereGeometry(0.032, 8, 6).translate(x, y + 0.59, z), brass);
  }
  return g.finish();
})();
const LANTERN_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.06,
    envMapIntensity: 1.05,
  }),
  'painted',
  { weatherWet: true }
);
const LENS_GEOMETRY = new THREE.BoxGeometry(0.34, 0.42, 0.34);

const APPROACH_BOLLARD_Z = 27.78;
const APPROACH_BOLLARD_XS = [5.39, 9.01] as const;

function cheekTopY(z: number): number {
  if (z <= 16.6) return 3.88;
  if (z <= 20.2) return 3.88 + ((z - 16.6) / (20.2 - 16.6)) * (2.38 - 3.88);
  if (z <= 21.1) return 2.38;
  return 2.38 + ((z - 21.1) / (24.7 - 21.1)) * (1.005 - 2.38);
}

function addSlopedPrism(
  b: PlotGeometry,
  cx: number,
  width: number,
  zA: number,
  zB: number,
  yBotA: number,
  yBotB: number,
  yTopA: number,
  yTopB: number,
  colour: string,
  topWidthScale = 1
): void {
  const swap = zA > zB;
  const z0 = swap ? zB : zA;
  const z1 = swap ? zA : zB;
  const yb0 = swap ? yBotB : yBotA;
  const yb1 = swap ? yBotA : yBotB;
  const yt0 = swap ? yTopB : yTopA;
  const yt1 = swap ? yTopA : yTopB;
  const depth = z1 - z0;
  const g = new THREE.BoxGeometry(width, 1, depth);
  const pos = g.getAttribute('position');
  const zMid = (z0 + z1) / 2;
  for (let i = 0; i < pos.count; i += 1) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = (vz + depth / 2) / depth;
    const yBot = yb0 + (yb1 - yb0) * t;
    const yTop = yt0 + (yt1 - yt0) * t;
    pos.setXYZ(i, (vy > 0 ? vx * topWidthScale : vx) + cx, vy > 0 ? yTop : yBot, vz + zMid);
  }
  g.computeVertexNormals();
  b.add(g, colour);
}

function addChamferedCap(
  b: PlotGeometry,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  yBot: number,
  yTop: number,
  topScale: number,
  colour: string
): void {
  const g = new THREE.BoxGeometry(width, yTop - yBot, depth);
  const pos = g.getAttribute('position');
  const yMid = (yBot + yTop) / 2;
  for (let i = 0; i < pos.count; i += 1) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const s = vy > 0 ? topScale : 1;
    pos.setXYZ(i, vx * s + cx, vy + yMid, vz * s + cz);
  }
  g.computeVertexNormals();
  b.add(g, colour);
}

/** Sibling dielectric stairway craft assembly: chamfered parapet copings, twin foot-of-stair
 * heraldic newel piers, forged iron & bronze double-flight handrails, balanced landing urns,
 * approach ramp dressed-limestone kerbs, bollard lanterns, and terrain-conforming alpine rockeries.
 * All geometry remains strictly outside the 3.3 m stair walking corridor (x <= 5.55 or x >= 8.85).
 */
export function createCastleStairwayCraftGeometry(segments = 128): THREE.BufferGeometry {
  const b = new PlotGeometry();
  const castle = SITE_LAYOUT.landmarks.castle;
  const localFoothillY = (x: number, z: number): number => {
    const [wx, , wz] = castleWorldPosition(x, 0, z);
    return (
      (sampleSceneryGroundHeight(wx, wz, segments) - castle.position[1]) / castle.scale +
      CASTLE_ROCK_SINK
    );
  };

  const stoneLight = '#e4eaee';
  const stoneMid = '#d2dbe0';
  const stoneAshlar = '#c6cfd5';
  const stoneDark = '#b4c0c7';
  const ironDark = '#253130';
  const ironMid = '#364645';
  const bronzeGold = '#c49a3f';
  const shieldBlue = '#1d4f8a';
  const soilDark = '#463426';
  const leafDark = '#2d5732';
  const leafMid = '#437345';
  const leafBright = '#5e7d54';
  const lavenderDark = '#7861a8';
  const lavenderLight = '#a28cd0';
  const roseCrimson = '#b83232';
  const roseBlush = '#d98a92';
  const edelweissCream = '#efe9d8';
  const edelweissGold = '#d6b04a';

  // 1. Carved Chamfered Limestone Parapet Coping Stones atop both cheek walls.
  // Centered at x = 5.42 (left, [5.29, 5.55]) and x = 8.98 (right, [8.85, 9.11]) so the 0.26 m
  // coping stays strictly outside the 3.3 m tread corridor with a 0.06 m outer drip overhang.
  const addCopingCourse = (cx: number, zStart: number, zEnd: number, blockCount: number) => {
    const joint = blockCount > 1 ? 0.01 : 0;
    const totalSpan = zEnd - zStart;
    const blockLen = (totalSpan - joint * (blockCount - 1)) / blockCount;
    for (let i = 0; i < blockCount; i += 1) {
      const za = zStart + i * (blockLen + joint);
      const zb = za + blockLen;
      const ya = cheekTopY(za);
      const yb = cheekTopY(zb);
      const bedTone = i % 2 === 0 ? stoneMid : stoneAshlar;
      // Lower bed-moulding skirt (0.004 m proud of cheek extrusion, zero z-fighting)
      addSlopedPrism(b, cx, 0.26, za, zb, ya + 0.004, yb + 0.004, ya + 0.042, yb + 0.042, bedTone);
      // Upper chamfered limestone cap (embedded 4 mm vertically, inset 16 mm in X and 4 mm in Z)
      const cza = za + 0.004;
      const czb = zb - 0.004;
      const cya = cheekTopY(cza);
      const cyb = cheekTopY(czb);
      addSlopedPrism(
        b,
        cx,
        0.228,
        cza,
        czb,
        cya + 0.038,
        cyb + 0.038,
        cya + 0.076,
        cyb + 0.076,
        stoneLight,
        0.86
      );
      if (i < blockCount - 1) {
        const jza = zb - 0.003;
        const jzb = zb + joint + 0.003;
        const jya = cheekTopY(jza);
        const jyb = cheekTopY(jzb);
        addSlopedPrism(
          b,
          cx,
          0.2,
          jza,
          jzb,
          jya + 0.008,
          jyb + 0.008,
          jya + 0.034,
          jyb + 0.034,
          stoneDark
        );
      }
    }
  };

  for (const cx of [5.42, 8.98] as const) {
    const open = CASTLE_COURT_BUILT;
    // Upper landing behind existing top archway newel pedestals (z = 15.76..16.41)
    if (!open) addCopingCourse(cx, 15.76, 16.41, 1);
    // Upper sloped flight (z = 16.665..20.195)
    addCopingCourse(cx, open ? TERRACE_GATE_Z + 0.34 : 16.665, 20.195, 5);
    // Horizontal mid-landing (z = 20.205..21.095)
    addCopingCourse(cx, 20.205, 21.095, 1);
    // Lower sloped flight meeting foot-of-stair newel pier (z = 21.105..24.645)
    addCopingCourse(cx, 21.105, 24.645, 5);
  }

  // 2. Twin Stepped Limestone Foot-of-Stair Newel Piers (z = 24.78, x = 5.38 & 9.02).
  // Seated solidly below y = 0 and into the foothill slope, with recessed Bavarian cobalt-and-gold
  // diamond escutcheon shield (staggered >= 4 mm) and turned stone ball-and-collar finial.
  const newelZ = 24.78;
  for (const nx of [5.38, 9.02] as const) {
    const footY = Math.min(0, localFoothillY(nx, newelZ) - 0.45);
    const plinthH = 0.26 - footY;
    b.box([0.32, plinthH, 0.32], [nx, footY + plinthH / 2, newelZ], stoneDark);
    b.box([0.29, 0.105, 0.29], [nx, 0.3075, newelZ], stoneMid);
    b.box([0.26, 0.805, 0.26], [nx, 0.7575, newelZ], stoneLight);
    b.box([0.278, 0.05, 0.278], [nx, 0.465, newelZ], stoneMid);
    // Recessed Bavarian cobalt-and-gold diamond escutcheon shield on front +Z face
    b.box([0.18, 0.26, 0.02], [nx, 0.8, newelZ + 0.135], stoneDark);
    b.box([0.14, 0.21, 0.014], [nx, 0.8, newelZ + 0.142], shieldBlue);
    b.box([0.146, 0.028, 0.014], [nx, 0.89, newelZ + 0.147], bronzeGold);
    b.add(
      new THREE.BoxGeometry(0.064, 0.064, 0.014)
        .rotateZ(Math.PI / 4)
        .translate(nx, 0.785, newelZ + 0.147),
      bronzeGold
    );
    b.add(
      new THREE.BoxGeometry(0.028, 0.028, 0.008)
        .rotateZ(Math.PI / 4)
        .translate(nx, 0.785, newelZ + 0.155),
      shieldBlue
    );
    // Necking collar, chamfered cornice cap, and turned stone ball-and-collar finial
    b.box([0.286, 0.065, 0.286], [nx, 1.1875, newelZ], stoneMid);
    addChamferedCap(b, nx, newelZ, 0.33, 0.33, 1.215, 1.3, 0.9, stoneLight);
    b.box([0.2, 0.045, 0.2], [nx, 1.3175, newelZ], stoneMid);
    b.add(
      new THREE.CylinderGeometry(0.056, 0.082, 0.065, 8).translate(nx, 1.3675, newelZ),
      stoneDark
    );
    b.add(
      new THREE.CylinderGeometry(0.066, 0.066, 0.024, 8).translate(nx, 1.405, newelZ),
      bronzeGold
    );
    b.add(new THREE.IcosahedronGeometry(0.102, 0).translate(nx, 1.515, newelZ), stoneLight);
    b.add(
      new THREE.CylinderGeometry(0.044, 0.056, 0.032, 8).translate(nx, 1.622, newelZ),
      bronzeGold
    );
    b.add(
      new THREE.OctahedronGeometry(0.036, 0).scale(0.85, 1.45, 0.85).translate(nx, 1.668, newelZ),
      bronzeGold
    );
  }

  // 3. Forged Dark-Iron & Gilded-Bronze Double-Flight Stair Handrails.
  // Mounted along inner cheek top edge (x = 5.524 & 8.876, keeping all flanges <= 5.55 / >= 8.85).
  const handrailFlights: readonly {
    zStart: number;
    zEnd: number;
    posts: readonly number[];
  }[] = [
    { zStart: 24.45, zEnd: 21.15, posts: [24.36, 23.3, 22.24, 21.24] },
    { zStart: 20.15, zEnd: 16.69, posts: [20.06, 18.96, 17.86, 16.78] },
  ];
  for (const rx of [5.524, 8.876] as const) {
    for (const full of handrailFlights) {
      // ART F5: the upper rail starts below the gate pier.
      const flight =
        CASTLE_COURT_BUILT && full.zEnd < 17
          ? { zStart: full.zStart, zEnd: 17.36, posts: [20.06, 18.96, 17.86, 17.44] }
          : full;
      const yCap = (z: number) => cheekTopY(z) + 0.076;
      const yRail = (z: number) => yCap(z) + 0.26;
      // Sloped forged dark-iron main handrail bar
      addSlopedPrism(
        b,
        rx,
        0.042,
        flight.zEnd,
        flight.zStart,
        yRail(flight.zEnd) - 0.018,
        yRail(flight.zStart) - 0.018,
        yRail(flight.zEnd) + 0.018,
        yRail(flight.zStart) + 0.018,
        ironDark
      );
      // Moulded upper grip bead (inset 8 mm in X, 4 mm in Z, proud 8 mm on top)
      addSlopedPrism(
        b,
        rx,
        0.026,
        flight.zEnd + 0.004,
        flight.zStart - 0.004,
        yRail(flight.zEnd + 0.004) + 0.012,
        yRail(flight.zStart - 0.004) + 0.012,
        yRail(flight.zEnd + 0.004) + 0.026,
        yRail(flight.zStart - 0.004) + 0.026,
        ironMid
      );
      // Lower parallel forged sub-rail tying the stanchions together
      const firstPost = flight.posts[0];
      const lastPost = flight.posts[flight.posts.length - 1];
      addSlopedPrism(
        b,
        rx,
        0.02,
        lastPost,
        firstPost,
        yRail(lastPost) - 0.124,
        yRail(firstPost) - 0.124,
        yRail(lastPost) - 0.106,
        yRail(firstPost) - 0.106,
        ironDark
      );
      // Turned dark-iron stanchion posts with warm gilded-bronze collar rings
      for (const pz of flight.posts) {
        const capY = yCap(pz);
        const railY = yRail(pz);
        b.add(
          new THREE.CylinderGeometry(0.024, 0.025, 0.024, 8).translate(rx, capY + 0.008, pz),
          ironDark
        );
        b.add(
          new THREE.CylinderGeometry(0.015, 0.019, 0.255, 8).translate(rx, capY + 0.131, pz),
          ironDark
        );
        b.add(
          new THREE.CylinderGeometry(0.023, 0.023, 0.022, 8).translate(rx, capY + 0.065, pz),
          bronzeGold
        );
        b.add(
          new THREE.CylinderGeometry(0.023, 0.023, 0.022, 8).translate(rx, railY - 0.052, pz),
          bronzeGold
        );
        b.box([0.034, 0.022, 0.048], [rx, railY - 0.014, pz], ironMid);
      }
      // Scrolled volute end-caps with faceted gilded-bronze boss tips at both ends of each flight
      for (const [ez, dir] of [
        [flight.zStart, 1],
        [flight.zEnd, -1],
      ] as const) {
        const ey = yRail(ez);
        const midZ = ez + dir * 0.055;
        const tipZ = ez + dir * 0.072;
        b.beam([rx, ey, ez], [rx, ey - 0.032, midZ], 0.026, ironDark);
        b.beam([rx, ey - 0.032, midZ], [rx, ey - 0.072, tipZ], 0.024, ironDark);
        b.beam([rx, ey - 0.072, tipZ], [rx, ey - 0.088, ez + dir * 0.035], 0.022, ironDark);
        b.add(
          new THREE.DodecahedronGeometry(0.022, 0).translate(rx, ey - 0.084, ez + dir * 0.03),
          bronzeGold
        );
      }
    }
  }

  // 4. Balanced Mid-Landing & Upper-Landing Carved Stone Alpine Urns.
  // Diagonal counterparts to the existing lanterns at [9.05, 3.1, 20.65] & [5.35, 4.6, 16.15]:
  // LEFT mid-landing [5.38, 2.452, 20.65] and RIGHT upper-landing [9.02, 3.952, 16.15].
  const urnPlacements: readonly { x: number; baseY: number; z: number; seed: number }[] = [
    // ART F5: over against the lantern, which has gone left.
    { x: CASTLE_COURT_BUILT ? 9.02 : 5.38, baseY: 2.452, z: 20.65, seed: 0 },
    { x: 9.02, baseY: 3.952, z: 16.15, seed: 1 },
  ];
  for (const { x: ux, baseY, z: uz, seed } of urnPlacements) {
    if (CASTLE_COURT_BUILT && seed) continue; // ART F5: the way through is here
    // Stepped limestone pedestal plinth & fluted urn vessel (max radius 0.166 m)
    b.box([0.25, 0.055, 0.25], [ux, baseY + 0.0275, uz], stoneDark);
    b.box([0.21, 0.045, 0.21], [ux, baseY + 0.0725, uz], stoneMid);
    b.add(
      new THREE.CylinderGeometry(0.068, 0.088, 0.145, 8).translate(ux, baseY + 0.1625, uz),
      stoneLight
    );
    b.add(
      new THREE.CylinderGeometry(0.084, 0.084, 0.026, 8).translate(ux, baseY + 0.225, uz),
      stoneDark
    );
    b.add(
      new THREE.CylinderGeometry(0.145, 0.072, 0.145, 10).translate(ux, baseY + 0.2975, uz),
      stoneMid
    );
    b.add(
      new THREE.CylinderGeometry(0.155, 0.142, 0.115, 10).translate(ux, baseY + 0.4225, uz),
      stoneLight
    );
    b.add(
      new THREE.CylinderGeometry(0.166, 0.156, 0.038, 10).translate(ux, baseY + 0.494, uz),
      stoneLight
    );
    // Vertical carved flutes around the urn calyx
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      b.add(
        new THREE.BoxGeometry(0.018, 0.165, 0.018)
          .rotateY(-a)
          .translate(ux + Math.cos(a) * 0.136, baseY + 0.38, uz + Math.sin(a) * 0.136),
        stoneDark
      );
    }
    // Proud dark alpine humus mound inside rim
    b.add(
      new THREE.CylinderGeometry(0.136, 0.126, 0.036, 8).translate(ux, baseY + 0.508, uz),
      soilDark
    );
    // Multi-cluster faceted rosemary/boxwood foliage (DodecahedronGeometry, no smooth spheres)
    b.add(
      new THREE.DodecahedronGeometry(0.092, 0)
        .scale(1.12, 0.88, 1.12)
        .rotateY(seed * 0.9)
        .translate(ux, baseY + 0.59, uz),
      leafDark
    );
    const crownClusters: readonly [number, number, number, number, string][] = [
      [-0.068, 0.57, -0.055, 0.068, leafMid],
      [0.068, 0.565, -0.05, 0.066, leafBright],
      [-0.062, 0.565, 0.062, 0.068, leafBright],
      [0.064, 0.57, 0.058, 0.066, leafMid],
      [0, 0.65, 0.012, 0.064, leafMid],
    ];
    for (let i = 0; i < crownClusters.length; i += 1) {
      const [dx, dy, dz, r, col] = crownClusters[i];
      b.add(
        new THREE.DodecahedronGeometry(r, 0)
          .scale(1.08, 0.84, 1.08)
          .rotateY(i * 0.8 + seed)
          .translate(ux + dx, baseY + dy, uz + dz),
        col
      );
    }
    // Slender 5-sided alpine lavender spikes on stems
    const lavenderOffsets: readonly [number, number, number, number][] = [
      [-0.05, -0.04, -0.1, 0.12],
      [0.045, -0.05, 0.09, 0.1],
      [-0.04, 0.055, -0.08, -0.11],
      [0.052, 0.045, 0.1, -0.1],
      [0, 0.005, 0.02, -0.03],
    ];
    for (let i = 0; i < lavenderOffsets.length; i += 1) {
      const [dx, dz, tiltZ, tiltX] = lavenderOffsets[i];
      b.add(
        new THREE.CylinderGeometry(0.008, 0.01, 0.11, 5)
          .rotateZ(tiltZ)
          .rotateX(tiltX)
          .translate(ux + dx, baseY + 0.65, uz + dz),
        leafMid
      );
      b.add(
        new THREE.ConeGeometry(0.022, 0.21, 5)
          .rotateZ(tiltZ)
          .rotateX(tiltX)
          .translate(ux + dx - tiltZ * 0.12, baseY + 0.785, uz + dz + tiltX * 0.12),
        (i + seed) % 2 === 0 ? lavenderDark : lavenderLight
      );
    }
    // Faceted crimson & blush alpine roses tucked around the foliage crown
    const roseOffsets: readonly [number, number, number, number][] = [
      [-0.075, 0.615, 0.03, 0.036],
      [0.075, 0.61, 0.035, 0.034],
      [-0.02, 0.625, 0.085, 0.035],
      [0.035, 0.62, -0.082, 0.034],
      [-0.055, 0.635, -0.065, 0.032],
      [0.045, 0.665, 0.02, 0.031],
    ];
    for (let i = 0; i < roseOffsets.length; i += 1) {
      const [dx, dy, dz, r] = roseOffsets[i];
      b.add(
        new THREE.DodecahedronGeometry(r, 0)
          .rotateY(i * 1.1 + seed)
          .translate(ux + dx, baseY + dy, uz + dz),
        (i + seed) % 2 === 0 ? roseCrimson : roseBlush
      );
    }
  }

  // 5A. Lower Approach-Ramp Dressed-Limestone Border Kerbs (z = 24.95..27.61, x = 5.42 & 8.98).
  // Sample castleApproachVertexHeight along each edge and seat cleanly down to y - 0.35.
  const kerbCount = 6;
  const kerbStartZ = 24.95;
  const kerbEndZ = 27.61;
  const kerbJoint = 0.008;
  const kerbLen = (kerbEndZ - kerbStartZ - kerbJoint * (kerbCount - 1)) / kerbCount;
  for (const edgeX of [5.42, 8.98] as const) {
    for (let i = 0; i < kerbCount; i += 1) {
      const za = kerbStartZ + i * (kerbLen + kerbJoint);
      const zb = za + kerbLen;
      const ha = castleApproachVertexHeight(edgeX, za, segments);
      const hb = castleApproachVertexHeight(edgeX, zb, segments);
      const ga = localFoothillY(edgeX, za);
      const gb = localFoothillY(edgeX, zb);
      const botA = Math.min(ha - 0.35, ga - 0.35);
      const botB = Math.min(hb - 0.35, gb - 0.35);
      const topA = ha + 0.14;
      const topB = hb + 0.14;
      addSlopedPrism(
        b,
        edgeX,
        0.26,
        za,
        zb,
        botA,
        botB,
        topA,
        topB,
        i % 2 === 0 ? stoneMid : stoneAshlar
      );
      // Chamfered limestone kerb coping cap (embedded 4 mm, inset 16 mm in X & 4 mm in Z)
      const cza = za + 0.004;
      const czb = zb - 0.004;
      const cha = castleApproachVertexHeight(edgeX, cza, segments);
      const chb = castleApproachVertexHeight(edgeX, czb, segments);
      addSlopedPrism(
        b,
        edgeX,
        0.228,
        cza,
        czb,
        cha + 0.136,
        chb + 0.136,
        cha + 0.178,
        chb + 0.178,
        stoneLight,
        0.86
      );
      if (i < kerbCount - 1) {
        const jza = zb - 0.003;
        const jzb = zb + kerbJoint + 0.003;
        const jha = castleApproachVertexHeight(edgeX, jza, segments);
        const jhb = castleApproachVertexHeight(edgeX, jzb, segments);
        addSlopedPrism(
          b,
          edgeX,
          0.2,
          jza,
          jzb,
          Math.min(jha - 0.32, localFoothillY(edgeX, jza) - 0.32),
          Math.min(jhb - 0.32, localFoothillY(edgeX, jzb) - 0.32),
          jha + 0.128,
          jhb + 0.128,
          stoneDark
        );
      }
    }
  }

  // 5B. Twin Low Carved Foot-of-Ramp Bollard Piers (z = 27.78) with Forged Dark-Iron
  // Dusk Approach Lantern Heads (paired with merged approachLens mesh, zero new punctual lights).
  for (const bx of APPROACH_BOLLARD_XS) {
    const bz = APPROACH_BOLLARD_Z;
    const rampY = castleApproachVertexHeight(bx, bz, segments);
    const hillY = localFoothillY(bx, bz);
    const footY = Math.min(rampY - 0.4, hillY - 0.45);
    const plinthTop = rampY + 0.16;
    const plinthH = plinthTop - footY;
    b.box([0.31, plinthH, 0.31], [bx, footY + plinthH / 2, bz], stoneDark);
    b.box([0.27, 0.065, 0.27], [bx, rampY + 0.1875, bz], stoneMid);
    b.box([0.23, 0.345, 0.23], [bx, rampY + 0.3875, bz], stoneLight);
    // Miniature Bavarian heraldic lozenge emblem on front +Z face (staggered >= 4 mm)
    b.box([0.115, 0.13, 0.016], [bx, rampY + 0.39, bz + 0.115], stoneDark);
    b.add(
      new THREE.BoxGeometry(0.062, 0.062, 0.01)
        .rotateZ(Math.PI / 4)
        .translate(bx, rampY + 0.39, bz + 0.123),
      shieldBlue
    );
    b.add(
      new THREE.BoxGeometry(0.028, 0.028, 0.008)
        .rotateZ(Math.PI / 4)
        .translate(bx, rampY + 0.39, bz + 0.129),
      bronzeGold
    );
    // Chamfered limestone bollard cap
    addChamferedCap(b, bx, bz, 0.29, 0.29, rampY + 0.555, rampY + 0.635, 0.86, stoneLight);
    // Forged dark-iron dusk approach lantern head
    b.box([0.18, 0.04, 0.18], [bx, rampY + 0.65, bz], ironDark);
    b.add(
      new THREE.CylinderGeometry(0.042, 0.056, 0.085, 8).translate(bx, rampY + 0.705, bz),
      ironMid
    );
    b.add(
      new THREE.CylinderGeometry(0.056, 0.056, 0.018, 8).translate(bx, rampY + 0.72, bz),
      bronzeGold
    );
    b.box([0.22, 0.028, 0.22], [bx, rampY + 0.755, bz], ironDark);
    for (const sx of [-0.082, 0.082] as const) {
      for (const sz of [-0.082, 0.082] as const) {
        b.box([0.022, 0.22, 0.022], [bx + sx, rampY + 0.875, bz + sz], ironDark);
      }
    }
    b.box([0.25, 0.03, 0.25], [bx, rampY + 0.985, bz], ironDark);
    b.add(
      new THREE.CylinderGeometry(0.055, 0.155, 0.085, 4)
        .rotateY(Math.PI / 4)
        .translate(bx, rampY + 1.038, bz),
      ironMid
    );
    b.add(
      new THREE.OctahedronGeometry(0.026, 0)
        .scale(0.85, 1.4, 0.85)
        .translate(bx, rampY + 1.095, bz),
      bronzeGold
    );
  }

  // 5C. Two Terrain-Conforming Alpine Stone Rockery Pockets outside the ramp kerbs
  // (x = 4.85 & 9.55, z = 25.8..27.4) with faceted thyme, lavender spikes, and edelweiss blooms.
  const rockeryTones = [stoneMid, stoneAshlar, stoneDark, stoneLight] as const;
  for (let sideIdx = 0; sideIdx < 2; sideIdx += 1) {
    const px = sideIdx === 0 ? 4.85 : 9.55;
    const pz = 26.6;
    const outSign = sideIdx === 0 ? -1 : 1;
    // Terrain-conforming raised alpine soil pocket
    const soilGeo = new THREE.BoxGeometry(0.62, 0.34, 1.32, 4, 1, 6).translate(px, -0.04, pz);
    const sPos = soilGeo.getAttribute('position');
    for (let i = 0; i < sPos.count; i += 1) {
      sPos.setY(i, sPos.getY(i) + localFoothillY(sPos.getX(i), sPos.getZ(i)));
    }
    soilGeo.computeVertexNormals();
    b.add(soilGeo, soilDark);

    // Ring of faceted alpine limestone boulders deeply seated into the foothill slope
    const boulderLayout: readonly [number, number, number, number, number][] = [
      [outSign * 0.34, -0.68, 0.16, 1.15, 0.72],
      [outSign * 0.37, -0.28, 0.175, 1.1, 0.78],
      [outSign * 0.36, 0.16, 0.165, 1.18, 0.74],
      [outSign * 0.32, 0.58, 0.17, 1.12, 0.76],
      [outSign * 0.05, 0.74, 0.165, 1.22, 0.7],
      [-outSign * 0.24, 0.66, 0.15, 1.14, 0.72],
      [outSign * 0.06, -0.74, 0.16, 1.2, 0.72],
      [-outSign * 0.22, -0.64, 0.145, 1.12, 0.7],
      [outSign * 0.14, -0.05, 0.135, 1.15, 0.68],
    ];
    for (let i = 0; i < boulderLayout.length; i += 1) {
      const [dx, dz, r, sx, sy] = boulderLayout[i];
      const rx = px + dx;
      const rz = pz + dz;
      const gy = localFoothillY(rx, rz);
      b.add(
        new THREE.DodecahedronGeometry(r, 0)
          .scale(sx, sy, 1.05)
          .rotateY(i * 0.95 + sideIdx * 1.4)
          .translate(rx, gy + 0.06, rz),
        rockeryTones[(i + sideIdx) % rockeryTones.length]
      );
    }

    // Layered faceted thyme cushions
    const thymeSpots: readonly [number, number, number, string][] = [
      [-outSign * 0.08, -0.46, 0.165, leafDark],
      [outSign * 0.08, -0.22, 0.15, leafMid],
      [-outSign * 0.12, 0.04, 0.17, leafDark],
      [outSign * 0.1, 0.28, 0.155, leafMid],
      [-outSign * 0.06, 0.48, 0.16, leafBright],
      [outSign * 0.16, -0.44, 0.135, leafBright],
    ];
    for (let i = 0; i < thymeSpots.length; i += 1) {
      const [dx, dz, r, col] = thymeSpots[i];
      const tx = px + dx;
      const tz = pz + dz;
      const gy = localFoothillY(tx, tz);
      b.add(
        new THREE.DodecahedronGeometry(r, 0)
          .scale(1.22, 0.58, 1.14)
          .rotateY(i * 0.8 + sideIdx)
          .translate(tx, gy + 0.15, tz),
        col
      );
      b.add(
        new THREE.DodecahedronGeometry(r * 0.64, 0)
          .scale(1.15, 0.62, 1.1)
          .rotateY(i * 1.3 + sideIdx)
          .translate(tx + (i % 2 ? 0.04 : -0.04), gy + 0.215, tz + (i % 2 ? -0.03 : 0.03)),
        i % 2 === 0 ? leafBright : leafMid
      );
    }

    // Slender 5-sided alpine lavender spikes
    const rockeryLavender: readonly [number, number, number][] = [
      [-outSign * 0.16, -0.38, -0.08],
      [-outSign * 0.12, -0.14, 0.07],
      [-outSign * 0.17, 0.12, -0.09],
      [-outSign * 0.1, 0.34, 0.08],
      [outSign * 0.02, -0.26, 0.05],
      [outSign * 0.04, 0.18, -0.06],
      [-outSign * 0.04, 0.52, 0.09],
    ];
    for (let i = 0; i < rockeryLavender.length; i += 1) {
      const [dx, dz, tilt] = rockeryLavender[i];
      const lx = px + dx;
      const lz = pz + dz;
      const gy = localFoothillY(lx, lz);
      b.add(
        new THREE.CylinderGeometry(0.01, 0.014, 0.14, 5).rotateZ(tilt).translate(lx, gy + 0.22, lz),
        leafMid
      );
      b.add(
        new THREE.ConeGeometry(0.032, 0.24, 5)
          .rotateZ(tilt)
          .translate(lx - tilt * 0.12, gy + 0.37, lz),
        (i + sideIdx) % 2 === 0 ? lavenderDark : lavenderLight
      );
    }

    // Crisp alpine edelweiss star blooms (cream faceted petals + proud golden heart)
    const edelweissSpots: readonly [number, number][] = [
      [outSign * 0.18, -0.48],
      [outSign * 0.2, -0.08],
      [outSign * 0.17, 0.32],
      [outSign * 0.02, 0.56],
      [-outSign * 0.1, -0.52],
      [outSign * 0.14, 0.52],
    ];
    for (let i = 0; i < edelweissSpots.length; i += 1) {
      const [dx, dz] = edelweissSpots[i];
      const ex = px + dx;
      const ez = pz + dz;
      const gy = localFoothillY(ex, ez);
      b.add(
        new THREE.DodecahedronGeometry(0.044, 0)
          .scale(1.15, 0.52, 1.15)
          .rotateY(i * 0.75 + sideIdx)
          .translate(ex, gy + 0.215, ez),
        edelweissCream
      );
      b.add(new THREE.DodecahedronGeometry(0.02, 0).translate(ex, gy + 0.242, ez), edelweissGold);
    }
  }

  const finished = b.finish();
  finished.name = 'castle-stairway-craft';
  return finished;
}

function createCastleApproachLensGeometry(segments = 128): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const bx of APPROACH_BOLLARD_XS) {
    const rampY = castleApproachVertexHeight(bx, APPROACH_BOLLARD_Z, segments);
    const lens = new THREE.BoxGeometry(0.136, 0.185, 0.136).translate(
      bx,
      rampY + 0.875,
      APPROACH_BOLLARD_Z
    );
    parts.push(lens.index ? lens.toNonIndexed() : lens);
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Castle approach lantern lens geometry must merge cleanly');
  merged.name = 'castle-approach-lantern-lenses';
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export const CASTLE_STAIR_CRAFT_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0,
  }),
  'masonry',
  { lichen: 0.08, weatherWet: true }
);

export function CastleSteps() {
  const quality = useGraphicsStore((s) => s.graphics.quality);
  const segments = getTerrainGridSegments(quality);
  const geometry = useMemo(() => createCastleStepsGeometry(segments), [segments]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const craftGeometry = useMemo(() => createCastleStairwayCraftGeometry(segments), [segments]);
  useEffect(() => () => craftGeometry.dispose(), [craftGeometry]);
  const approachLensGeometry = useMemo(
    () => createCastleApproachLensGeometry(segments),
    [segments]
  );
  useEffect(() => () => approachLensGeometry.dispose(), [approachLensGeometry]);
  const approachPools = useMemo(
    () =>
      [5.88, 8.52].map((px) => {
        const pz = 27.62;
        const py = castleApproachVertexHeight(px, pz, segments);
        const yNear = castleApproachVertexHeight(px, pz - 0.3, segments);
        const yFar = castleApproachVertexHeight(px, pz + 0.3, segments);
        return { px, py, pz, pitchX: -Math.atan2(yFar - yNear, 0.6) };
      }),
    [segments]
  );
  const realLight = useGraphicsStore(
    (s) =>
      s.graphics.quality !== 'low' &&
      !s.graphics.perfDebug.disableLightingPolish &&
      !s.graphics.perfDebug.disablePunctualLights
  );
  return (
    <group position={[0, -CASTLE_ROCK_SINK, 0]}>
      <mesh
        name="castle-access-stairs"
        geometry={geometry}
        material={MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="castle-stairway-craft"
        geometry={craftGeometry}
        material={CASTLE_STAIR_CRAFT_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <group name="castle-access-lanterns">
        <mesh
          geometry={LANTERN_GEOMETRY}
          material={LANTERN_MATERIAL}
          castShadow
          receiveShadow
          dispose={null}
        />
        {CASTLE_ACCESS_LANTERNS.map((p, i) => (
          <mesh
            key={i}
            position={[...p]}
            geometry={LENS_GEOMETRY}
            material={EXTERIOR_LAMP_LENS_MATERIAL}
            dispose={null}
          />
        ))}
        <mesh
          name="castle-approach-lantern-lenses"
          geometry={approachLensGeometry}
          material={EXTERIOR_LAMP_LENS_MATERIAL}
          userData={{ noStaticBatch: true }}
          dispose={null}
        />
        <group position={[CASTLE_STAIR_X, 1.7, 20.65]} scale={[1, 1, 0.28]}>
          <ExteriorLampPool radius={1.4} />
        </group>
        <group position={[CASTLE_STAIR_X, 3.2, 16.15]} scale={[1, 1, 0.28]}>
          <ExteriorLampPool radius={1.4} />
        </group>
        {approachPools.map(({ px, py, pz, pitchX }, i) => (
          <group key={i} position={[px, py, pz]} rotation={[pitchX, 0, 0]}>
            <ExteriorLampPool radius={0.95} />
          </group>
        ))}
        {/* The same single source, mounted at the upper optic, reaches both flights
            and the gateway paving. Low keeps lens/pools; both isolation flags work. */}
        {realLight && (
          <ExteriorPointLight
            name="castle-access-light"
            position={[...CASTLE_ACCESS_LIGHT.position]}
            intensity={CASTLE_ACCESS_LIGHT.intensity}
            distance={CASTLE_ACCESS_LIGHT.distance}
            gain={CASTLE_GATE_LIGHT_GAIN}
            color="#ffc272"
          />
        )}
      </group>
    </group>
  );
}
