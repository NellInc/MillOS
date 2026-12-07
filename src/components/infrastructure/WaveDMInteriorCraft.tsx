import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { FACILITY_DECK_TOP } from '../facilities/facilityLayout';
import { applyWorldSurface } from '../../utils/worldSurface';

const UNIT_PLANE = new THREE.PlaneGeometry(1, 1, 1, 1);

// ============================================================================
// Wave DM (Round 127) Verified Anchor Coordinates & Orientations
// ============================================================================
// Target 1: East Office Block Rooftop Plant Gallery (`y = FACILITY_DECK_TOP = 3.15 m`)
// Camera pose: pos [22.0, 4.4, -30.5] -> target [11.0, 3.0, -32.0]
// Strictly inside Office Block parapet inner deck (`x in [10.675, 24.925]`,
// `z in [-34.525, -28.675]`), clear of existing Office AHU (`x in [16.15, 19.05]`,
// `z in [-33.25, -31.45]`), existing ducts (`z <= -32.1`), condenser
// (`x in [22.0, 23.0], z in [-33.9, -33.5]`), rear cable tray (`z <= -33.85`),
// parapet rails (`z = -28.72, x = 10.72`), and <= 4.06 m height cap.
const ROOF_DECK_Y = FACILITY_DECK_TOP; // 3.15 m
const OFFICE_WALKWAY_Z = -29.45; // spans x in [11.30, 19.40]
const HRV_X = 14.3;
const HRV_Z = -30.85;
const OFFICE_GOOSENECK_X = 11.65;
const OFFICE_GOOSENECK_Z = -30.85;
const OFFICE_WEST_TRAY_Z = -30.14;
const OFFICE_EAST_TRAY_Z = -30.86;
const OFFICE_BMS_X = 16.8;
const OFFICE_BMS_Z = -30.25;
const OFFICE_BMS_YAW = Math.PI / 2; // orthogonal to Office rooftop parapet and walkway
const OFFICE_BMS_SCREEN_TILT = -0.32;
const OFFICE_SAFETY_PAD_X = 18.15;
const OFFICE_SAFETY_PAD_Z = -30.32;

// ============================================================================
// SSR-Safe Dielectric CanvasTexture Helpers
// ============================================================================

function createHrvPlaqueTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#14242b';
  ctx.fillRect(0, 0, 640, 256);
  ctx.fillStyle = '#195e66';
  ctx.fillRect(0, 0, 640, 82);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 82, 640, 10);

  ctx.fillStyle = '#f4f7f8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '800 34px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('HRV-02 · OFFICE HVAC', 24, 42, 430);

  ctx.fillStyle = '#1f8a4c';
  ctx.fillRect(486, 18, 130, 46);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = '800 24px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('ONLINE', 551, 41, 114);

  ctx.fillStyle = '#d4e4e8';
  ctx.textAlign = 'left';
  ctx.font = '700 23px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('HEAT-RECOVERY CHILLER & FAN-COIL SKID', 24, 134, 592);

  ctx.fillStyle = '#92b8c0';
  ctx.font = '700 20px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('400V 3-PH  |  12.8 KW  |  SUPPLY 19.4 C  |  RETURN 22.1 C', 24, 182, 592);

  ctx.fillStyle = '#eab308';
  ctx.font = '800 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('ISOLATE AT BMS-02 PEDESTAL BEFORE SERVICING', 24, 224, 592);

  ctx.strokeStyle = '#3b646f';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 632, 248);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createOfficeBmsScadaTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0d1a21';
  ctx.fillRect(0, 0, 640, 384);
  ctx.strokeStyle = '#172e39';
  ctx.lineWidth = 2;
  for (let gx = 40; gx < 640; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 76);
    ctx.lineTo(gx, 360);
    ctx.stroke();
  }
  for (let gy = 100; gy < 360; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(16, gy);
    ctx.lineTo(624, gy);
    ctx.stroke();
  }

  ctx.fillStyle = '#185c64';
  ctx.fillRect(0, 0, 640, 68);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 68, 640, 8);

  ctx.fillStyle = '#f3f7f8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '800 24px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('SOLAR PV & OFFICE BMS-02', 20, 34, 440);

  ctx.fillStyle = '#1e8e4e';
  ctx.fillRect(488, 14, 132, 40);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = '800 22px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('GRID OK', 554, 34, 118);

  ctx.fillStyle = '#132731';
  ctx.fillRect(20, 92, 600, 92);
  ctx.strokeStyle = '#2d6872';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 92, 600, 92);

  ctx.fillStyle = '#92c5cb';
  ctx.textAlign = 'left';
  ctx.font = '700 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('BUILDING ENERGY & CLIMATE CONTROLLER', 36, 118, 560);
  ctx.fillStyle = '#57e3a8';
  ctx.font = '800 29px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('BMS-02 · OFFICE · 20.5 C · 14.2 KW PV', 36, 156, 568);

  const cards: readonly {
    readonly label: string;
    readonly value: string;
    readonly color: string;
  }[] = [
    { label: 'SOLAR PV OUT', value: '14.2 KW', color: '#eab308' },
    { label: 'OFFICE ZONE', value: '20.5 C', color: '#38bdf8' },
    { label: 'HRV-02 EFF', value: '84% REC', color: '#57e3a8' },
  ];
  cards.forEach((card, idx) => {
    const cx = 20 + idx * 204;
    ctx.fillStyle = '#132731';
    ctx.fillRect(cx, 202, 192, 108);
    ctx.strokeStyle = '#26535e';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx, 202, 192, 108);

    ctx.fillStyle = '#9cc0c7';
    ctx.textAlign = 'center';
    ctx.font = '700 16px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(card.label, cx + 96, 232, 174);

    ctx.fillStyle = card.color;
    ctx.font = '800 28px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(card.value, cx + 96, 276, 174);
  });

  ctx.fillStyle = '#142a34';
  ctx.fillRect(20, 326, 600, 40);
  ctx.fillStyle = '#d9eaed';
  ctx.textAlign = 'left';
  ctx.font = '700 17px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('400V BMS BUS OK  |  INVERTER 98.1%  |  CO2 440 PPM', 34, 346, 570);

  ctx.strokeStyle = '#2f5d66';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 634, 378);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createOfficeRoofPlantCraftGeometries(): {
  matte: THREE.BufferGeometry;
  hardware: THREE.BufferGeometry;
} {
  const m = new PlotGeometry();
  const h = new PlotGeometry();
  const y0 = ROOF_DECK_Y;

  // Strictly dielectric matte palette (roughness 0.84, metalness 0)
  const rubberBlack = '#181c20';
  const matCharcoal = '#23282e';
  const paintYellow = '#e2ae24';
  const insulationDark = '#2a3036';
  const paperWhite = '#f4f2ec';
  const cableDark = '#1d2227';

  // Strictly dielectric satin hardware palette (roughness 0.50, metalness 0)
  const steelDark = '#29343c';
  const steelFrame = '#3d4b55';
  const galv = '#94a0a8';
  const galvBright = '#adb8bf';
  const stainless = '#adb8be';
  const stainlessBright = '#c6d0d5';
  const millTeal = '#1f6a72';
  const millTealDark = '#164f56';
  const safetyYellow = '#eab308';
  const dangerRed = '#c62828';
  const beaconGreen = '#22c55e';
  const beaconAmber = '#f59e0b';
  const copper = '#b26b46';
  const brass = '#bc9742';
  const hmiDark = '#141e24';

  // -------------------------------------------------------------------------
  // 1a. Yellow-Bordered Charcoal Anti-Slip Rooftop Service Walkway Grating
  // (`x in [11.30, 19.40]`, center `x = 15.35, z = -29.45`, `y = 3.15..3.181`)
  // -------------------------------------------------------------------------
  {
    const wx = 15.35;
    const wz = OFFICE_WALKWAY_Z;
    const wLen = 8.1;
    // Rubber isolation feet along perimeter (`y = y0..y0+0.012`)
    for (let i = 0; i <= 8; i += 1) {
      const fx = 11.45 + i * 0.975;
      m.box([0.16, 0.012, 0.78], [fx, y0 + 0.006, wz], rubberBlack);
    }
    // Non-coplanar yellow perimeter border (`y0..y0+0.016`) + charcoal deck (`y0+0.004..y0+0.022`)
    m.box([wLen, 0.016, 0.8], [wx, y0 + 0.008, wz], paintYellow);
    m.box([wLen - 0.16, 0.018, 0.64], [wx, y0 + 0.013, wz], matCharcoal);
    // Galvanized longitudinal stiffener rails (`y0+0.020..y0+0.028`)
    for (const dz of [-0.25, 0, 0.25] as const) {
      h.box([wLen - 0.22, 0.008, 0.036], [wx, y0 + 0.024, wz + dz], galv);
    }
    // Transverse serrated anti-slip grating cross-bars (`33` bars across X)
    for (let i = 0; i < 33; i += 1) {
      const gx = 11.48 + i * 0.242;
      h.box([0.048, 0.009, 0.58], [gx, y0 + 0.0265, wz], galvBright);
    }
  }

  // -------------------------------------------------------------------------
  // 1b. Mill-Teal & Brushed-Steel Heat-Recovery Chiller / Fan-Coil Skid
  // (`HRV-02 · OFFICE HVAC` at `[14.30, 3.15, -30.85]`, height `0.76 m` -> `y = 3.915 m`)
  // -------------------------------------------------------------------------
  {
    const cx = HRV_X;
    const cz = HRV_Z;
    // Rubber anti-vibration isolation rails + bolted dark-steel skid base (`y0..y0+0.096`)
    for (const dz of [-0.28, 0.28] as const) {
      m.box([1.72, 0.028, 0.1], [cx, y0 + 0.014, cz + dz], rubberBlack);
    }
    h.box([1.68, 0.068, 0.64], [cx, y0 + 0.062, cz], steelDark);
    for (const dx of [-0.78, 0.78] as const) {
      for (const dz of [-0.27, 0.27] as const) {
        h.box([0.14, 0.074, 0.12], [cx + dx, y0 + 0.066, cz + dz], safetyYellow);
      }
    }

    // Main double-bay brushed-steel cabinet (`y0+0.096..y0+0.696`, top `3.846 m`)
    h.box([1.6, 0.6, 0.58], [cx, y0 + 0.396, cz], stainless);
    // Mill-teal corner pilasters & top/bottom perimeter fascia bands
    for (const dx of [-0.78, 0.78] as const) {
      for (const dz of [-0.275, 0.275] as const) {
        h.box([0.09, 0.612, 0.076], [cx + dx, y0 + 0.396, cz + dz], millTeal);
      }
    }
    h.box([1.64, 0.072, 0.61], [cx, y0 + 0.67, cz], millTeal);
    h.box([1.64, 0.056, 0.61], [cx, y0 + 0.122, cz], millTealDark);

    // Recessed louvered finned condenser coils on north (+Z, camera-facing) & south (-Z) bays
    for (const side of [-1, 1] as const) {
      for (const bayX of [-0.42, 0.42] as const) {
        h.box([0.62, 0.38, 0.024], [cx + bayX, y0 + 0.39, cz + side * 0.292], steelDark);
        for (let f = 0; f < 6; f += 1) {
          h.box(
            [0.56, 0.022, 0.018],
            [cx + bayX, y0 + 0.24 + f * 0.058, cz + side * 0.306],
            galvBright
          );
        }
      }
    }

    // North (+Z) service panel & plaque backing frame (shifted slightly west so copper manifold sits east)
    h.box([0.46, 0.42, 0.02], [cx - 0.16, y0 + 0.39, cz + 0.294], millTeal);
    h.box([0.028, 0.1, 0.02], [cx + 0.02, y0 + 0.39, cz + 0.308], stainlessBright);
    h.box([0.72, 0.27, 0.024], [cx - 0.16, y0 + 0.46, cz + 0.3], steelDark);

    // East (+X, camera-facing) lower louvered intake grille & upper nameplate backing frame
    h.box([0.024, 0.2, 0.46], [cx + 0.806, y0 + 0.22, cz], steelDark);
    for (let f = 0; f < 4; f += 1) {
      h.box([0.018, 0.016, 0.42], [cx + 0.818, y0 + 0.155 + f * 0.042, cz], galvBright);
    }
    h.box([0.024, 0.24, 0.6], [cx + 0.806, y0 + 0.54, cz], steelDark);

    // Twin dark circular top fan cowls (`r = 0.248`, `y0+0.70..y0+0.765` -> top `3.915 m`)
    for (const fx of [-0.38, 0.38] as const) {
      const fanX = cx + fx;
      h.add(
        new THREE.CylinderGeometry(0.248, 0.258, 0.064, 20).translate(fanX, y0 + 0.728, cz),
        steelDark
      );
      h.add(
        new THREE.CylinderGeometry(0.215, 0.215, 0.036, 18).translate(fanX, y0 + 0.716, cz),
        hmiDark
      );
      h.add(
        new THREE.CylinderGeometry(0.056, 0.056, 0.048, 12).translate(fanX, y0 + 0.728, cz),
        steelFrame
      );
      for (let b = 0; b < 4; b += 1) {
        const ang = (b * Math.PI) / 2 + 0.35;
        h.add(
          new THREE.BoxGeometry(0.16, 0.012, 0.052)
            .rotateX(0.26)
            .translate(0.11, 0, 0)
            .rotateY(ang)
            .translate(fanX, y0 + 0.726, cz),
          galv
        );
      }
      // Protective concentric stainless grille ring & crossed steel guard bars
      h.add(
        new THREE.TorusGeometry(0.145, 0.008, 6, 18)
          .rotateX(Math.PI / 2)
          .translate(fanX, y0 + 0.758, cz),
        stainlessBright
      );
      h.box([0.46, 0.01, 0.014], [fanX, y0 + 0.76, cz], steelFrame);
      h.box([0.014, 0.01, 0.46], [fanX, y0 + 0.76, cz], steelFrame);
    }

    // Insulated copper manifolds with brass isolation handwheels & Bourdon dial pressure gauge
    // mounted cleanly along the north-east camera-facing cheek (`x = 14.78..15.04, z = -30.52..-30.40`)
    const manZ = cz + 0.36;
    for (const [py, insul] of [
      [y0 + 0.28, true],
      [y0 + 0.44, false],
    ] as const) {
      // Stub out of north flank + horizontal header run + vertical drop into skid
      h.add(
        new THREE.CylinderGeometry(0.02, 0.02, 0.14, 10)
          .rotateX(Math.PI / 2)
          .translate(cx + 0.46, py, cz + 0.31),
        copper
      );
      h.add(
        new THREE.CylinderGeometry(0.022, 0.022, 0.36, 10)
          .rotateZ(Math.PI / 2)
          .translate(cx + 0.62, py, manZ),
        copper
      );
      if (insul) {
        m.add(
          new THREE.CylinderGeometry(0.032, 0.032, 0.16, 10)
            .rotateZ(Math.PI / 2)
            .translate(cx + 0.56, py, manZ),
          insulationDark
        );
      }
      h.add(
        new THREE.CylinderGeometry(0.02, 0.02, py - (y0 + 0.09), 10).translate(
          cx + 0.78,
          (py + y0 + 0.09) * 0.5,
          manZ
        ),
        copper
      );
      // Antique-brass isolation gate valve body & spoked handwheel facing camera (+X/+Z)
      h.box([0.062, 0.058, 0.062], [cx + 0.68, py, manZ], brass);
      h.add(
        new THREE.CylinderGeometry(0.012, 0.012, 0.072, 8)
          .rotateX(Math.PI / 2)
          .translate(cx + 0.68, py, manZ + 0.05),
        brass
      );
      h.add(
        new THREE.TorusGeometry(0.044, 0.01, 6, 14).translate(cx + 0.68, py, manZ + 0.084),
        insul ? dangerRed : brass
      );
    }
    // Upright Bourdon dial pressure gauge angled toward camera (+X/+Z)
    const gx = cx + 0.6;
    const gy = y0 + 0.6;
    const gz = manZ;
    h.add(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8).translate(gx, gy - 0.09, gz), brass);
    h.add(
      new THREE.CylinderGeometry(0.064, 0.064, 0.036, 16)
        .rotateX(Math.PI / 2)
        .rotateY(0.85)
        .translate(gx, gy, gz),
      steelDark
    );
    m.add(
      new THREE.CylinderGeometry(0.052, 0.052, 0.01, 16)
        .rotateX(Math.PI / 2)
        .rotateY(0.85)
        .translate(gx + 0.016, gy, gz + 0.014),
      paperWhite
    );
    h.add(
      new THREE.BoxGeometry(0.04, 0.009, 0.008)
        .rotateZ(-0.42)
        .rotateY(0.85)
        .translate(gx + 0.022, gy + 0.004, gz + 0.02),
      dangerRed
    );
  }

  // -------------------------------------------------------------------------
  // 1c. Galvanized Insulated Rectangular HVAC Ductwork Manifold, Bolted Flanges,
  // Motorized Damper Actuator, Unistrut Sleepers & Roof-Curb Gooseneck Intake
  // -------------------------------------------------------------------------
  {
    const dz = HRV_Z;
    // West insulated rectangular duct trunk (`x in [11.65, 13.50]`, `z = -30.85`)
    h.box([1.86, 0.32, 0.36], [12.58, y0 + 0.3, dz], galv);
    for (const fx of [11.88, 12.16, 12.58, 13.02, 13.46] as const) {
      h.box([0.042, 0.37, 0.41], [fx, y0 + 0.3, dz], steelFrame);
    }
    // Three pairs of black rubber-block Unistrut sleepers seated solidly on deck (`y0 = 3.15`)
    for (const sx of [12.06, 12.58, 13.18] as const) {
      m.box([0.2, 0.09, 0.48], [sx, y0 + 0.045, dz], rubberBlack);
      h.box([0.064, 0.056, 0.5], [sx, y0 + 0.114, dz], galvBright);
      for (const sd of [-0.21, 0.21] as const) {
        h.box([0.026, 0.24, 0.026], [sx, y0 + 0.24, dz + sd], steelDark);
      }
    }

    // Safety-yellow motorized damper actuator on camera-facing `+Z` duct cheek (`x = 12.58`)
    const ax = 12.58;
    h.box([0.24, 0.24, 0.024], [ax, y0 + 0.31, dz + 0.192], steelDark);
    h.box([0.16, 0.18, 0.1], [ax, y0 + 0.34, dz + 0.252], safetyYellow);
    h.box([0.12, 0.04, 0.016], [ax, y0 + 0.39, dz + 0.308], steelDark);
    h.add(
      new THREE.CylinderGeometry(0.022, 0.022, 0.06, 10)
        .rotateX(Math.PI / 2)
        .translate(ax, y0 + 0.29, dz + 0.318),
      stainlessBright
    );
    h.beam([ax, y0 + 0.24, dz + 0.26], [ax, y0 + 0.11, OFFICE_WEST_TRAY_Z], 0.022, cableDark);

    // Flanged Roof-Curb Gooseneck Intake (`[11.65, 3.15, -30.85]`, top `3.98 m <= 4.06 m`)
    const gx = OFFICE_GOOSENECK_X;
    const gz = OFFICE_GOOSENECK_Z;
    h.box([0.56, 0.05, 0.56], [gx, y0 + 0.025, gz], steelDark);
    h.box([0.48, 0.2, 0.48], [gx, y0 + 0.14, gz], steelFrame);
    h.box([0.52, 0.042, 0.52], [gx, y0 + 0.24, gz], galvBright);
    h.box([0.38, 0.38, 0.38], [gx, y0 + 0.45, gz], galv);
    h.box([0.42, 0.04, 0.42], [gx, y0 + 0.62, gz], steelFrame);
    // Segmented curved gooseneck hood opening east (+X) toward camera (`top y0+0.83 = 3.98 m`)
    h.box([0.56, 0.21, 0.4], [gx + 0.09, y0 + 0.725, gz], galvBright);
    h.box([0.28, 0.24, 0.4], [gx + 0.27, y0 + 0.62, gz], galv);
    h.box([0.24, 0.03, 0.34], [gx + 0.27, y0 + 0.495, gz], steelDark);
    h.box([0.04, 0.26, 0.42], [gx + 0.41, y0 + 0.62, gz], steelFrame);

    // North-east tie-in ductwork manifold connecting HRV east-south outlet into existing
    // Office AHU north intake face (`x = 16.42, z = -31.48`, clear of BMS pedestal `-30.25`)
    const tieZ = -31.02;
    h.box([1.36, 0.24, 0.26], [15.76, y0 + 0.24, tieZ], galv);
    for (const fx of [15.14, 15.72, 16.28] as const) {
      h.box([0.042, 0.28, 0.31], [fx, y0 + 0.24, tieZ], steelFrame);
    }
    // Rubber-block Unistrut sleeper under tie-in duct run (`x = 15.72`)
    m.box([0.2, 0.08, 0.4], [15.72, y0 + 0.04, tieZ], rubberBlack);
    h.box([0.064, 0.046, 0.42], [15.72, y0 + 0.1, tieZ], galvBright);
    // South elbow into Office AHU north intake face (`x = 16.42, z in [-31.48, -30.89]`)
    h.box([0.28, 0.24, 0.58], [16.42, y0 + 0.24, -31.18], galv);
    h.box([0.34, 0.29, 0.044], [16.42, y0 + 0.24, -31.46], steelFrame);
  }

  // -------------------------------------------------------------------------
  // 1d. Galvanized Slotted Electrical Cable Trays & Amber `400V BMS` Tags
  // -------------------------------------------------------------------------
  {
    // West main slotted tray (`x in [12.10, 16.56], z = -30.14`) feeding BMS-02 pedestal
    const tzW = OFFICE_WEST_TRAY_Z;
    const lenW = 4.46;
    const cxW = 14.33;
    for (let i = 0; i < 6; i += 1) {
      const sx = 12.24 + i * 0.84;
      m.box([0.14, 0.064, 0.22], [sx, y0 + 0.032, tzW], rubberBlack);
    }
    for (const dz of [-0.084, 0.084] as const) {
      h.box([lenW, 0.054, 0.018], [cxW, y0 + 0.092, tzW + dz], galvBright);
    }
    for (let i = 0; i < 17; i += 1) {
      const rx = 12.22 + i * 0.264;
      h.box([0.03, 0.014, 0.155], [rx, y0 + 0.072, tzW], galv);
    }
    for (const dz of [-0.034, 0.034] as const) {
      m.add(
        new THREE.CylinderGeometry(0.015, 0.015, lenW - 0.08, 8)
          .rotateZ(Math.PI / 2)
          .translate(cxW, y0 + 0.094, tzW + dz),
        cableDark
      );
    }
    // Three proud amber `400V BMS` conduit marker tags on north (+Z) tray lip
    for (const mx of [12.85, 14.35, 15.85] as const) {
      h.box([0.24, 0.062, 0.016], [mx, y0 + 0.098, tzW + 0.1], beaconAmber);
      h.box([0.18, 0.022, 0.012], [mx, y0 + 0.098, tzW + 0.11], steelDark);
    }

    // East foreground feeder tray (`x in [17.08, 19.95], z = -30.86`) between safety pad & AHU
    const tzE = OFFICE_EAST_TRAY_Z;
    const lenE = 2.87;
    const cxE = 18.515;
    for (let i = 0; i < 4; i += 1) {
      const sx = 17.24 + i * 0.85;
      m.box([0.14, 0.064, 0.22], [sx, y0 + 0.032, tzE], rubberBlack);
    }
    for (const dz of [-0.084, 0.084] as const) {
      h.box([lenE, 0.054, 0.018], [cxE, y0 + 0.092, tzE + dz], galvBright);
    }
    for (let i = 0; i < 11; i += 1) {
      const rx = 17.2 + i * 0.262;
      h.box([0.03, 0.014, 0.155], [rx, y0 + 0.072, tzE], galv);
    }
    for (const dz of [-0.034, 0.034] as const) {
      m.add(
        new THREE.CylinderGeometry(0.015, 0.015, lenE - 0.08, 8)
          .rotateZ(Math.PI / 2)
          .translate(cxE, y0 + 0.094, tzE + dz),
        cableDark
      );
    }
    for (const mx of [17.75, 19.25] as const) {
      h.box([0.24, 0.062, 0.016], [mx, y0 + 0.098, tzE + 0.1], beaconAmber);
      h.box([0.18, 0.022, 0.012], [mx, y0 + 0.098, tzE + 0.11], steelDark);
    }
    // Galvanized conduit branch linking BMS-02 pedestal (`16.80, -30.25`) to east feeder tray
    h.beam(
      [OFFICE_BMS_X + 0.18, y0 + 0.06, OFFICE_BMS_Z - 0.16],
      [17.12, y0 + 0.08, tzE],
      0.02,
      galvBright
    );
  }

  // -------------------------------------------------------------------------
  // 1e. Brushed-Steel & Mill-Teal Solar PV & Building BMS Inverter Pedestal
  // (`BMS-02 · OFFICE · 20.5 C · 14.2 KW PV` at `[16.80, 3.15, -30.25]`,
  // height `0.895 m` -> `y = 4.045 m <= 4.06 m`) + Safety Pad with CO2 & LOTO Toolbox
  // -------------------------------------------------------------------------
  {
    const px = OFFICE_BMS_X;
    const pz = OFFICE_BMS_Z;
    const yaw = OFFICE_BMS_YAW;
    const addPed = (geo: THREE.BufferGeometry, colour: string, target: PlotGeometry = h) => {
      target.add(geo.rotateY(yaw).translate(px, y0, pz), colour);
    };

    // Bolted steel baseplate + 4 stainless hex anchor bolts + upright pedestal column
    addPed(new THREE.BoxGeometry(0.46, 0.036, 0.36).translate(0, 0.018, 0), steelDark);
    for (const bx of [-0.18, 0.18] as const) {
      for (const bz of [-0.13, 0.13] as const) {
        addPed(
          new THREE.CylinderGeometry(0.011, 0.011, 0.022, 6).translate(bx, 0.044, bz),
          stainlessBright
        );
      }
    }
    addPed(new THREE.BoxGeometry(0.18, 0.36, 0.16).translate(0, 0.215, -0.02), steelFrame);

    // Mill-teal NEMA Solar PV / BMS inverter enclosure (`y = 0.38..0.848`) + dark-slate hood (`0.848..0.895`)
    addPed(new THREE.BoxGeometry(0.52, 0.468, 0.28).translate(0, 0.614, -0.02), millTeal);
    addPed(new THREE.BoxGeometry(0.56, 0.047, 0.33).translate(0, 0.871, -0.01), steelDark);
    for (const ex of [-0.255, 0.255] as const) {
      addPed(
        new THREE.BoxGeometry(0.022, 0.448, 0.032).translate(ex, 0.614, 0.118),
        stainlessBright
      );
    }
    // Side finned inverter heat-sink ribs on left/right cheeks
    for (const sx of [-1, 1] as const) {
      for (let r = 0; r < 4; r += 1) {
        addPed(
          new THREE.BoxGeometry(0.016, 0.32, 0.024).translate(
            sx * 0.268,
            0.614,
            -0.105 + r * 0.058
          ),
          steelDark
        );
      }
    }

    // Tilted upper SCADA screen bezel (`local y = 0.72, z = 0.132`, tilted by `OFFICE_BMS_SCREEN_TILT`)
    addPed(
      new THREE.BoxGeometry(0.4, 0.24, 0.022)
        .rotateX(OFFICE_BMS_SCREEN_TILT)
        .translate(0, 0.72, 0.132),
      hmiDark
    );

    // Lower front control apron (`y = 0.48`): green/amber pilot lamps + red rotary disconnect switch
    addPed(new THREE.BoxGeometry(0.44, 0.15, 0.018).translate(0, 0.48, 0.128), stainless);
    addPed(
      new THREE.CylinderGeometry(0.02, 0.02, 0.024, 10)
        .rotateX(Math.PI / 2)
        .translate(-0.14, 0.495, 0.146),
      beaconGreen
    );
    addPed(
      new THREE.CylinderGeometry(0.02, 0.02, 0.024, 10)
        .rotateX(Math.PI / 2)
        .translate(-0.075, 0.495, 0.146),
      beaconAmber
    );
    // Red rotary disconnect switch mounted on safety-yellow escutcheon plate
    addPed(new THREE.BoxGeometry(0.11, 0.11, 0.018).translate(0.11, 0.48, 0.144), safetyYellow);
    addPed(
      new THREE.BoxGeometry(0.078, 0.024, 0.036).rotateZ(0.55).translate(0.11, 0.48, 0.166),
      dangerRed
    );

    // Adjacent yellow-bordered deck safety pad (`[18.15, 3.15, -30.32]`) holding
    // compact crimson CO2 roof extinguisher & safety-yellow LOTO maintenance toolbox
    const padX = OFFICE_SAFETY_PAD_X;
    const padZ = OFFICE_SAFETY_PAD_Z;
    m.box([0.86, 0.012, 0.48], [padX, y0 + 0.006, padZ], paintYellow);
    m.box([0.76, 0.016, 0.38], [padX, y0 + 0.01, padZ], matCharcoal);

    // Compact crimson CO2 extinguisher in bolted dark-steel floor cradle (`x = 17.95`, top `3.79 m`)
    const exX = padX - 0.2;
    h.add(
      new THREE.CylinderGeometry(0.105, 0.105, 0.14, 14).translate(exX, y0 + 0.085, padZ),
      steelDark
    );
    h.add(
      new THREE.CylinderGeometry(0.084, 0.084, 0.46, 14).translate(exX, y0 + 0.32, padZ),
      dangerRed
    );
    m.add(
      new THREE.CylinderGeometry(0.088, 0.088, 0.12, 14).translate(exX, y0 + 0.38, padZ),
      paperWhite
    );
    h.add(
      new THREE.CylinderGeometry(0.032, 0.056, 0.085, 10).translate(exX, y0 + 0.59, padZ),
      steelDark
    );
    h.box([0.095, 0.02, 0.024], [exX + 0.03, y0 + 0.635, padZ], brass);
    h.beam(
      [exX + 0.03, y0 + 0.6, padZ + 0.03],
      [exX + 0.085, y0 + 0.45, padZ + 0.09],
      0.018,
      rubberBlack
    );
    h.add(
      new THREE.CylinderGeometry(0.018, 0.044, 0.11, 10).translate(
        exX + 0.085,
        y0 + 0.38,
        padZ + 0.096
      ),
      rubberBlack
    );

    // Safety-yellow LOTO maintenance toolbox (`x = 18.35`, yaw `-0.18`, top `3.42 m`)
    const tbX = padX + 0.2;
    const tbYaw = -0.18;
    h.box([0.38, 0.17, 0.22], [tbX, y0 + 0.102, padZ], safetyYellow, tbYaw);
    h.box([0.39, 0.045, 0.23], [tbX, y0 + 0.205, padZ], safetyYellow, tbYaw);
    h.box([0.396, 0.016, 0.236], [tbX, y0 + 0.184, padZ], steelDark, tbYaw);
    for (const lx of [-0.1, 0.1] as const) {
      h.box(
        [0.036, 0.052, 0.018],
        [tbX + lx * Math.cos(tbYaw), y0 + 0.178, padZ + 0.118 - lx * Math.sin(tbYaw)],
        steelDark,
        tbYaw
      );
    }
    h.box([0.14, 0.02, 0.024], [tbX, y0 + 0.262, padZ], rubberBlack, tbYaw);
    for (const lx of [-0.064, 0.064] as const) {
      h.box(
        [0.02, 0.044, 0.02],
        [tbX + lx * Math.cos(tbYaw), y0 + 0.24, padZ - lx * Math.sin(tbYaw)],
        steelDark,
        tbYaw
      );
    }
    // Crimson LOTO padlock resting atop toolbox lid
    h.box([0.042, 0.046, 0.024], [tbX + 0.12, y0 + 0.25, padZ + 0.02], dangerRed, tbYaw);
  }

  const matte = m.finish();
  matte.name = 'wave-dm-office-roof-matte-craft';
  const hardware = h.finish();
  hardware.name = 'wave-dm-office-roof-hardware-craft';
  return { matte, hardware };
}

// ============================================================================
// Module-Level Shared Geometries & Strictly Dielectric Materials
// ============================================================================

const OFFICE_ROOF_CRAFT = createOfficeRoofPlantCraftGeometries();

const WAVE_DM_MATTE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'wave-dm-matte-material',
    vertexColors: true,
    roughness: 0.74,
    metalness: 0,
  }),
  'masonry',
  { indoorBounce: 0.85, datum: FACILITY_DECK_TOP, lichen: 0 }
);

const WAVE_DM_HARDWARE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'wave-dm-hardware-material',
    vertexColors: true,
    roughness: 0.4,
    metalness: 0,
    envMapIntensity: 1.08,
  }),
  'painted',
  { indoorBounce: 0.85, datum: FACILITY_DECK_TOP }
);

const HRV_PLAQUE_TEXTURE = createHrvPlaqueTexture();
const HRV_PLAQUE_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'wave-dm-hrv-plaque',
  color: HRV_PLAQUE_TEXTURE ? '#ffffff' : '#195e66',
  map: HRV_PLAQUE_TEXTURE,
  roughness: 0.36,
  metalness: 0,
});

const OFFICE_BMS_SCADA_TEXTURE = createOfficeBmsScadaTexture();
const OFFICE_BMS_SCADA_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'wave-dm-office-bms-scada-screen',
  color: OFFICE_BMS_SCADA_TEXTURE ? '#ffffff' : '#0d1a21',
  map: OFFICE_BMS_SCADA_TEXTURE,
  roughness: 0.16,
  metalness: 0,
});

// ============================================================================
// Exported Modular Assemblies
// ============================================================================

/**
 * Target 1 (`r127-interior-office-roof-plant-deck`):
 * East Office Block Rooftop Plant Gallery seated flush on `FACILITY_DECK_TOP = 3.15 m`
 * with max elevation `4.045 m` (`<= 4.06 m` cap):
 * - Yellow-bordered charcoal anti-slip rooftop service walkway grating (`x in [11.3, 19.4]`)
 * - Mill-teal & brushed-steel `HRV-02 · OFFICE HVAC` heat-recovery chiller / fan-coil skid
 * - Galvanized insulated rectangular HVAC ductwork manifold with bolted flanges,
 *   safety-yellow motorized damper actuator, roof-curb gooseneck & AHU intake tie-in
 * - Brushed-steel & mill-teal Solar PV & Building BMS Inverter Pedestal
 *   (`BMS-02 · OFFICE · 20.5 C · 14.2 KW PV`), safety pad with crimson CO2 extinguisher
 *   & yellow LOTO toolbox, and galvanized slotted cable trays with amber `400V BMS` tags
 */
export function OfficeRoofPlantGalleryCraft() {
  const bmsScreenProud = 0.017; // 6 mm proud of bezel half-thickness (0.011)

  return (
    <group name="wave-dm-office-roof-plant-gallery" dispose={null}>
      <mesh
        name="wave-dm-office-roof-matte"
        geometry={OFFICE_ROOF_CRAFT.matte}
        material={WAVE_DM_MATTE_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="wave-dm-office-roof-hardware"
        geometry={OFFICE_ROOF_CRAFT.hardware}
        material={WAVE_DM_HARDWARE_MATERIAL}
        receiveShadow
        dispose={null}
      />

      {/* HRV-02 east (+X) & north (+Z) camera-facing plaques (6 mm proud of backing frame) */}
      <mesh
        name="wave-dm-hrv-plaque-east"
        geometry={UNIT_PLANE}
        material={HRV_PLAQUE_MATERIAL}
        position={[HRV_X + 0.824, ROOF_DECK_Y + 0.54, HRV_Z]}
        rotation={[0, Math.PI / 2, 0]}
        scale={[0.56, 0.21, 1]}
        receiveShadow
        dispose={null}
      />
      <mesh
        name="wave-dm-hrv-plaque-north"
        geometry={UNIT_PLANE}
        material={HRV_PLAQUE_MATERIAL}
        position={[HRV_X - 0.16, ROOF_DECK_Y + 0.46, HRV_Z + 0.318]}
        scale={[0.68, 0.24, 1]}
        receiveShadow
        dispose={null}
      />

      {/* Solar PV & Building BMS Inverter Pedestal backlit SCADA display (6 mm proud) */}
      <group position={[OFFICE_BMS_X, ROOF_DECK_Y, OFFICE_BMS_Z]} rotation={[0, OFFICE_BMS_YAW, 0]}>
        <mesh
          name="wave-dm-office-bms-scada-screen"
          geometry={UNIT_PLANE}
          material={OFFICE_BMS_SCADA_MATERIAL}
          position={[
            0,
            0.72 - bmsScreenProud * Math.sin(OFFICE_BMS_SCREEN_TILT),
            0.132 + bmsScreenProud * Math.cos(OFFICE_BMS_SCREEN_TILT),
          ]}
          rotation={[OFFICE_BMS_SCREEN_TILT, 0, 0]}
          scale={[0.36, 0.21, 1]}
          receiveShadow
          dispose={null}
        />
      </group>
    </group>
  );
}
