import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';
import { flagBloom } from '../riverLife/waterFlowers';
import { sampleTerrainGroundHeight } from '../terrain/splatMapGenerator';
import { CANAL_OUTLET } from './canalOutletGeometry';
import { lakeEdgeClump } from './lakeEdgePlants';
import { StonyPlot as PlotGeometry } from './shoreStones';

/**
 * Victorian canal weir engineering & embankment craft seated cleanly atop the
 * stone outlet coping (`y = CANAL_OUTLET.wallTop + 0.18 = 1.23 m`) and inner
 * L-bend bank beside `<CanalRiverOutlet />` without altering `CANAL_OUTLET_STONES`:
 * - Twin cast-iron rack-and-pinion sluice gate winch standards (`x = -109.6 / -118.4, z = -124.5`)
 * - Wrought-iron canal weir safety guardrail along the inner L-wall & west weir coping
 * - Red/white ring lifebuoy cabinet & enamel weir warning post on the inner grass corner
 * - Painted masonry canal depth-gauge staff board (`0.5m-2.0m`) on the inner west weir face
 * - Four organic mossy Cotswold boulder, cattail-reed & yellow-flag iris embankment clusters
 * - Two timber-and-iron mooring bollards with coiled hemp line on the east weir coping
 * - Forged Victorian dusk towpath lantern post at the L-bend overlook with shared warm pool.
 */
export function createCanalOutletWeirCraftGeometry(): {
  body: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
  lanternPoolY: number;
  lifebuoyBaseY: number;
} {
  const g = new PlotGeometry();
  const lens = new PlotGeometry();
  const copingY = CANAL_OUTLET.wallTop + 0.18; // 1.23 m (top of outlet coping slabs)
  const bankMinY = (wx: number, wz: number) =>
    SITE_LAYOUT.datum.terrain +
    Math.min(sampleTerrainGroundHeight(wx, wz, 128), sampleTerrainGroundHeight(wx, wz, 64));
  const bankMaxY = (wx: number, wz: number) =>
    SITE_LAYOUT.datum.terrain +
    Math.max(sampleTerrainGroundHeight(wx, wz, 128), sampleTerrainGroundHeight(wx, wz, 64));

  const iron = '#222a2e';
  const ironMid = '#364147';
  const ironRust = '#4a3d33';
  const galv = '#909ba3';
  const brass = '#c49b3c';
  const oak = '#785535';
  const oakDark = '#4b331e';
  const hemp = '#b89e6b';
  const stone = '#a39d8e';
  const stoneCap = '#beb7a4';
  const boulderA = '#797c72';
  const boulderB = '#646a63';
  const mossDeep = '#436234';
  const mossHi = '#567841';
  const reedDark = '#335531';
  const reedLight = '#4a6f3e';
  const cattail = '#543622';
  const irisGold = '#e6bd2e';
  const irisPale = '#f2d452';
  const lavender = '#7b66ad';
  const buoyRed = '#d44620';
  const buoyWhite = '#f0ece2';
  const navy = '#1c354c';
  const hazardYellow = '#e2b122';

  // 1. Twin Victorian Cast-Iron Rack-and-Pinion Sluice Gate Winch Standards on east & west coping
  const winchZ = -124.5;
  for (const [wx, innerDir] of [
    [-109.6, -1],
    [-118.4, 1],
  ] as const) {
    // Bolted cast-iron base soleplate seated flush on stone coping
    g.box([0.56, 0.06, 0.72], [wx, copingY + 0.03, winchZ], iron);
    for (const bx of [-0.21, 0.21] as const) {
      for (const bz of [-0.28, 0.28] as const) {
        g.add(
          new THREE.CylinderGeometry(0.026, 0.026, 0.04, 6).translate(
            wx + bx,
            copingY + 0.075,
            winchZ + bz
          ),
          ironMid
        );
      }
    }
    // Twin tapered cast-iron A-frame pedestal cheeks with diagonal struts & collar
    for (const dz of [-0.21, 0.21] as const) {
      g.box([0.36, 0.14, 0.07], [wx, copingY + 0.13, winchZ + dz], iron);
      g.box([0.28, 0.44, 0.065], [wx, copingY + 0.42, winchZ + dz], ironMid);
      g.box([0.22, 0.42, 0.06], [wx, copingY + 0.85, winchZ + dz], iron);
    }
    // Cross tie-web plates & oak stop-plank bracket beam spanning the standard cheeks
    g.box([0.18, 0.12, 0.42], [wx, copingY + 0.34, winchZ], iron);
    g.box([0.16, 0.12, 0.42], [wx, copingY + 0.74, winchZ], iron);
    g.box([0.38, 0.12, 0.62], [wx + innerDir * 0.14, copingY + 0.16, winchZ], oak);
    g.box([0.4, 0.04, 0.06], [wx + innerDir * 0.14, copingY + 0.23, winchZ - 0.22], iron);
    g.box([0.4, 0.04, 0.06], [wx + innerDir * 0.14, copingY + 0.23, winchZ + 0.22], iron);
    // Cast-iron bevel gearbox head & brass maker boss
    g.box([0.34, 0.28, 0.52], [wx, copingY + 1.18, winchZ], iron);
    g.add(
      new THREE.CylinderGeometry(0.11, 0.11, 0.38, 10)
        .rotateZ(Math.PI / 2)
        .translate(wx, copingY + 1.18, winchZ),
      ironMid
    );
    g.add(
      new THREE.CylinderGeometry(0.075, 0.075, 0.05, 10)
        .rotateX(Math.PI / 2)
        .translate(wx, copingY + 1.18, winchZ - 0.27),
      brass
    );
    // Vertical threaded rising rack spindle & toothed collar rings
    g.add(
      new THREE.CylinderGeometry(0.036, 0.036, 1.74, 10).translate(wx, copingY + 0.93, winchZ),
      galv
    );
    for (let r = 0; r < 6; r += 1) {
      g.add(
        new THREE.CylinderGeometry(0.052, 0.052, 0.025, 10).translate(
          wx,
          copingY + 1.38 + r * 0.07,
          winchZ
        ),
        ironRust
      );
    }
    g.add(new THREE.SphereGeometry(0.052, 8, 6).translate(wx, copingY + 1.83, winchZ), brass);
    // Spoked Victorian cast-iron operating handwheel facing north (-Z) toward viewer
    const wheelZ = winchZ - 0.34;
    const wheelY = copingY + 1.18;
    g.add(
      new THREE.CylinderGeometry(0.048, 0.048, 0.14, 8)
        .rotateX(Math.PI / 2)
        .translate(wx, wheelY, wheelZ + 0.04),
      iron
    );
    g.add(new THREE.TorusGeometry(0.32, 0.028, 8, 18).translate(wx, wheelY, wheelZ), iron);
    for (let sp = 0; sp < 6; sp += 1) {
      const ang = (sp * Math.PI) / 3;
      g.add(
        new THREE.CylinderGeometry(0.014, 0.018, 0.6, 6).rotateZ(ang).translate(wx, wheelY, wheelZ),
        ironMid
      );
    }
    // Turned hardwood crank handle on outer wheel rim
    g.add(
      new THREE.CylinderGeometry(0.02, 0.022, 0.15, 8)
        .rotateX(Math.PI / 2)
        .translate(wx + 0.29, wheelY + 0.12, wheelZ - 0.08),
      oak
    );
    // Inner weir wall cast-iron stop-plank guide channel descending cleanly to waterline
    const guideX = wx + innerDir * 0.43;
    g.box([0.055, 1.04, 0.12], [guideX, 0.68, winchZ - 0.16], iron);
    g.box([0.055, 1.04, 0.12], [guideX, 0.68, winchZ + 0.16], iron);
    g.box([0.045, 0.16, 0.44], [guideX, 1.12, winchZ], oakDark);
  }

  // 2. Wrought-Iron Canal Weir Safety Guardrail seated atop the stone coping (`y = 1.23`)
  // Runs west-to-east along inner L-channel wall (`z = -114.4, x = -139.0..-118.4`) and
  // turns 90 deg north along the west weir coping (`x = -118.4, z = -114.4..-123.6`, clear of winch).
  const addRailPost = (px: number, pz: number) => {
    g.box([0.13, 0.04, 0.13], [px, copingY + 0.02, pz], iron);
    g.box([0.055, 0.96, 0.055], [px, copingY + 0.5, pz], iron);
    g.add(
      new THREE.CylinderGeometry(0.042, 0.042, 0.04, 8).translate(px, copingY + 0.95, pz),
      ironMid
    );
    g.add(new THREE.SphereGeometry(0.044, 8, 6).translate(px, copingY + 1.01, pz), iron);
  };
  const ewStart = -139.0;
  const ewEnd = -118.4;
  const ewZ = -114.4;
  const ewSegs = 11;
  for (let i = 0; i <= ewSegs; i += 1) {
    const px = ewStart + ((ewEnd - ewStart) * i) / ewSegs;
    addRailPost(px, ewZ);
    if (i < ewSegs) {
      const nextX = ewStart + ((ewEnd - ewStart) * (i + 1)) / ewSegs;
      for (const frac of [0.25, 0.5, 0.75] as const) {
        g.box([0.024, 0.76, 0.024], [px + (nextX - px) * frac, copingY + 0.54, ewZ], ironMid);
      }
    }
  }
  const ewLen = ewEnd - ewStart;
  const ewMidX = (ewStart + ewEnd) / 2;
  g.box([ewLen + 0.06, 0.048, 0.062], [ewMidX, copingY + 0.94, ewZ], iron);
  g.box([ewLen, 0.036, 0.042], [ewMidX, copingY + 0.52, ewZ], ironMid);
  g.box([ewLen, 0.032, 0.036], [ewMidX, copingY + 0.16, ewZ], ironMid);

  const nsStart = -114.4;
  const nsEnd = -123.6;
  const nsX = -118.4;
  const nsSegs = 5;
  for (let i = 1; i <= nsSegs; i += 1) {
    const pz = nsStart + ((nsEnd - nsStart) * i) / nsSegs;
    addRailPost(nsX, pz);
    const prevZ = nsStart + ((nsEnd - nsStart) * (i - 1)) / nsSegs;
    for (const frac of [0.25, 0.5, 0.75] as const) {
      g.box([0.024, 0.76, 0.024], [nsX, copingY + 0.54, prevZ + (pz - prevZ) * frac], ironMid);
    }
  }
  const nsLen = Math.abs(nsEnd - nsStart);
  const nsMidZ = (nsStart + nsEnd) / 2;
  g.box([0.062, 0.048, nsLen + 0.06], [nsX, copingY + 0.94, nsMidZ], iron);
  g.box([0.042, 0.036, nsLen], [nsX, copingY + 0.52, nsMidZ], ironMid);
  g.box([0.036, 0.032, nsLen], [nsX, copingY + 0.16, nsMidZ], ironMid);

  // 3. Red/White Ring Lifebuoy Cabinet & Enamel "WEIR / DEEP WATER" Warning Post on inner L-bend grass
  const lcx = -121.35;
  const lcz = -116.15;
  const lcYaw = 2.62; // facing north-northeast toward river & camera overlook
  const lcMinY = bankMinY(lcx, lcz);
  const lcMaxY = bankMaxY(lcx, lcz);
  const lifebuoyBaseY = lcMaxY + 0.12;
  const lcPlinthH = lifebuoyBaseY - (lcMinY - 0.55);
  // Deep-skirted Cotswold stone plinth pad so zero gap ever appears at any terrain quality tier
  g.add(
    new THREE.BoxGeometry(0.92, lcPlinthH, 0.68)
      .rotateY(lcYaw)
      .translate(lcx, lcMinY - 0.55 + lcPlinthH / 2, lcz),
    stone
  );
  g.add(
    new THREE.BoxGeometry(0.98, 0.06, 0.74)
      .rotateY(lcYaw)
      .translate(lcx, lifebuoyBaseY - 0.01, lcz),
    stoneCap
  );
  const addLifebuoyPart = (geom: THREE.BufferGeometry, col: string) => {
    geom.rotateY(lcYaw);
    geom.translate(lcx, lifebuoyBaseY, lcz);
    g.add(geom, col);
  };
  addLifebuoyPart(new THREE.BoxGeometry(0.28, 0.05, 0.28).translate(0, 0.045, 0), iron);
  addLifebuoyPart(new THREE.CylinderGeometry(0.042, 0.048, 1.94, 10).translate(0, 1.0, 0), galv);
  // Navy cabinet backplate & crisp cream header bar
  addLifebuoyPart(new THREE.BoxGeometry(0.88, 0.9, 0.06).translate(0, 1.24, 0.055), navy);
  addLifebuoyPart(new THREE.BoxGeometry(0.92, 0.2, 0.075).translate(0, 1.8, 0.055), buoyWhite);
  addLifebuoyPart(new THREE.BoxGeometry(0.94, 0.04, 0.095).translate(0, 1.92, 0.055), navy);
  // Four-quadrant bright orange-red & white rescue lifebuoy ring hung on galvanized peg
  for (let q = 0; q < 4; q += 1) {
    const seg = new THREE.TorusGeometry(0.3, 0.072, 10, 12, Math.PI / 2);
    seg.rotateZ(q * (Math.PI / 2));
    seg.translate(0, 1.24, 0.145);
    addLifebuoyPart(seg, q % 2 === 0 ? buoyRed : buoyWhite);
  }
  addLifebuoyPart(
    new THREE.CylinderGeometry(0.028, 0.028, 0.14, 8).rotateX(Math.PI / 2).translate(0, 1.5, 0.12),
    galv
  );
  // Lower yellow-and-black enamel hazard warning sign plate below the lifebuoy cabinet
  addLifebuoyPart(new THREE.BoxGeometry(0.68, 0.28, 0.036).translate(0, 0.56, 0.052), iron);
  addLifebuoyPart(new THREE.BoxGeometry(0.62, 0.22, 0.016).translate(0, 0.56, 0.074), hazardYellow);

  // 4. Painted Masonry Canal Depth Gauge Staff Board (`0.5m-2.0m`) mounted 6 mm proud on west weir inner wall
  const gx = -117.98;
  const gz = -122.0;
  g.box([0.028, 0.88, 0.28], [gx, 0.58, gz], navy);
  g.box([0.042, 0.036, 0.32], [gx + 0.004, 1.03, gz], brass);
  for (let gi = 0; gi < 7; gi += 1) {
    const tickY = 0.2 + gi * 0.125;
    g.box(
      [0.014, 0.058, gi % 2 === 0 ? 0.22 : 0.15],
      [gx + 0.018, tickY, gz + (gi % 2 === 0 ? 0 : -0.035)],
      gi % 2 === 0 ? buoyWhite : irisGold
    );
  }

  // 5. Four Organic Cotswold Mossy Embankment Boulder, Cattail-Reed & Yellow-Flag Iris Clusters
  // Seated solidly into the bare green triangle bank between the weir walls and the river.
  const bankClusters: readonly [number, number, number, number][] = [
    [-120.8, -123.5, 1.15, 0],
    [-124.8, -121.6, 1.05, 1],
    [-128.6, -117.8, 1.12, 2],
    [-133.4, -120.4, 1.2, 3],
    [-119.5, -124.6, 0.82, 4],
    [-122.4, -124.4, 0.88, 5],
  ];
  for (const [cx, cz, scale, seed] of bankClusters) {
    const baseY = bankMinY(cx, cz);
    // Primary & companion faceted limestone boulders deeply rooted (-0.42 m) into sloped bank
    g.add(
      new THREE.DodecahedronGeometry(0.46 * scale, 0)
        .scale(1.42, 0.68, 1.12)
        .rotateY(seed * 1.15)
        .translate(cx, baseY + 0.06 * scale - 0.18, cz),
      seed % 2 === 0 ? boulderA : boulderB
    );
    g.add(
      new THREE.DodecahedronGeometry(0.32 * scale, 0)
        .scale(1.25, 0.72, 1.08)
        .rotateY(seed * 0.85 + 0.6)
        .translate(cx + 0.56 * scale, baseY + 0.04 * scale - 0.16, cz - 0.28 * scale),
      seed % 2 === 0 ? boulderB : boulderA
    );
    // Faceted moss cushions clinging to upper boulder shoulders
    g.add(
      new THREE.DodecahedronGeometry(0.24 * scale, 0)
        .scale(1.35, 0.42, 1.1)
        .translate(cx - 0.08 * scale, baseY + 0.26 * scale - 0.12, cz + 0.06 * scale),
      seed % 2 === 0 ? mossDeep : mossHi
    );
    // Faceted waterside sedge foliage tufts (zero smooth spheres)
    for (let f = 0; f < 3; f += 1) {
      const ang = seed * 0.9 + f * 2.1;
      const fx = cx + Math.cos(ang) * 0.62 * scale;
      const fz = cz + Math.sin(ang) * 0.52 * scale;
      const fy = bankMinY(fx, fz);
      g.add(
        new THREE.DodecahedronGeometry(0.18 * scale, 0)
          .scale(1.15, 0.75, 1.1)
          .translate(fx, fy + 0.1 * scale, fz),
        f % 2 === 0 ? reedDark : reedLight
      );
      if (f === 1) {
        g.add(new THREE.ConeGeometry(0.04, 0.28, 5).translate(fx, fy + 0.32 * scale, fz), lavender);
      }
    }
    // Swaying cattail reeds & yellow-flag iris stalks rooted deep (-0.32 m) into the bank
    // ART finWater: the rods go when finWater is on for good.
    const grown = artOn('finWater');
    if (grown) g.parts.push(...lakeEdgeClump(cx, (x, z) => bankMinY(x, z) - 0.06, cz, seed));
    const stalkCount = grown ? 0 : seed < 4 ? 8 : 5;
    for (let s = 0; s < stalkCount; s += 1) {
      const a = seed * 0.7 + (s * Math.PI * 2) / stalkCount;
      const dist = (0.35 + (s % 3) * 0.24) * scale;
      const rx = cx + Math.cos(a) * dist;
      const rz = cz + Math.sin(a) * dist;
      const ry = bankMinY(rx, rz);
      const h = (0.88 + (s % 3) * 0.26) * Math.min(1.1, scale);
      const tiltX = Math.sin(a) * 0.11;
      const tiltZ = Math.cos(a) * 0.11;
      g.add(
        new THREE.CylinderGeometry(0.012, 0.022, h, 5)
          .rotateX(tiltX)
          .rotateZ(tiltZ)
          .translate(rx, ry + h * 0.5 - 0.28, rz),
        s % 2 === 0 ? reedDark : reedLight
      );
      if (s % 3 === 0) {
        // Velvet brown cattail head near top of reed
        g.add(
          new THREE.CylinderGeometry(0.026, 0.026, 0.17, 6)
            .rotateX(tiltX)
            .rotateZ(tiltZ)
            .translate(rx + tiltZ * 0.3, ry + h - 0.42, rz + tiltX * 0.3),
          cattail
        );
      } else if (s % 3 === 1) {
        // Faceted yellow-flag iris bloom
        g.add(
          flagBloom(0.058).translate(rx + tiltZ * 0.22, ry + h - 0.34, rz + tiltX * 0.22),
          s % 2 === 0 ? irisGold : irisPale
        );
      }
    }
  }

  // 6. Two Timber-and-Iron Canal Mooring Bollards with Coiled Hemp Line on east canal coping
  for (const bz of [-111.5, -118.5] as const) {
    const bx = -109.6;
    g.add(
      new THREE.CylinderGeometry(0.24, 0.27, 0.055, 8).translate(bx, copingY + 0.028, bz),
      iron
    );
    g.add(new THREE.CylinderGeometry(0.14, 0.165, 0.56, 8).translate(bx, copingY + 0.33, bz), oak);
    g.add(
      new THREE.CylinderGeometry(0.155, 0.155, 0.06, 8).translate(bx, copingY + 0.54, bz),
      iron
    );
    g.add(
      new THREE.SphereGeometry(0.15, 8, 6).scale(1, 0.42, 1).translate(bx, copingY + 0.62, bz),
      iron
    );
    g.add(
      new THREE.CylinderGeometry(0.022, 0.022, 0.38, 8)
        .rotateX(Math.PI / 2)
        .translate(bx, copingY + 0.44, bz),
      ironMid
    );
    // Tightly wrapped hemp turns around bollard shaft + resting deck coil beside it
    for (let t = 0; t < 2; t += 1) {
      g.add(
        new THREE.TorusGeometry(0.185, 0.026, 6, 14)
          .rotateX(Math.PI / 2)
          .translate(bx, copingY + 0.11 + t * 0.048, bz),
        hemp
      );
    }
    g.add(
      new THREE.TorusGeometry(0.19, 0.024, 6, 14)
        .rotateX(Math.PI / 2)
        .translate(bx, copingY + 0.026, bz - 0.46),
      hemp
    );
    g.add(
      new THREE.TorusGeometry(0.135, 0.022, 6, 12)
        .rotateX(Math.PI / 2)
        .translate(bx, copingY + 0.036, bz - 0.46),
      hemp
    );
  }

  // 7. Tall Forged Victorian Dusk Towpath Lantern Post at the L-bend overlook (`[-119.55, y, -115.45]`)
  const flx = -119.55;
  const flz = -115.45;
  const flMinY = bankMinY(flx, flz);
  const flMaxY = bankMaxY(flx, flz);
  const flTopY = flMaxY + 0.14;
  const flPlinthH = flTopY - (flMinY - 0.55);
  g.box([0.52, flPlinthH, 0.52], [flx, flMinY - 0.55 + flPlinthH / 2, flz], stone);
  g.box([0.58, 0.06, 0.58], [flx, flTopY - 0.02, flz], stoneCap);
  g.add(new THREE.CylinderGeometry(0.14, 0.19, 0.28, 10).translate(flx, flTopY + 0.14, flz), iron);
  g.add(
    new THREE.CylinderGeometry(0.055, 0.085, 2.52, 10).translate(flx, flTopY + 1.52, flz),
    iron
  );
  g.box([0.42, 0.036, 0.036], [flx, flTopY + 2.48, flz], iron);
  g.box([0.34, 0.048, 0.34], [flx, flTopY + 2.8, flz], iron);
  for (const dx of [-0.14, 0.14] as const) {
    for (const dz of [-0.14, 0.14] as const) {
      g.box([0.024, 0.34, 0.024], [flx + dx, flTopY + 2.99, flz + dz], iron);
    }
  }
  g.add(
    new THREE.ConeGeometry(0.25, 0.2, 4).rotateY(Math.PI / 4).translate(flx, flTopY + 3.26, flz),
    iron
  );
  g.add(new THREE.SphereGeometry(0.048, 8, 6).translate(flx, flTopY + 3.39, flz), brass);
  lens.box([0.22, 0.3, 0.22], [flx, flTopY + 2.99, flz], '#ffe6ba');

  const body = g.finish();
  body.name = 'canal-outlet-weir-craft';
  const lensGeometry = lens.finish();
  lensGeometry.name = 'canal-outlet-weir-lens';
  return {
    body,
    lens: lensGeometry,
    lanternPoolY: flMaxY + 0.045,
    lifebuoyBaseY,
  };
}
