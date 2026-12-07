import * as THREE from 'three';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { FACILITY_DECK_TOP } from '../facilities/facilityLayout';
import { applyWorldSurface } from '../../utils/worldSurface';

const UNIT_PLANE = new THREE.PlaneGeometry(1, 1, 1, 1);

// ============================================================================
// Wave DL (Round 126) Verified Anchor Coordinates & Orientations
// ============================================================================
// Target 1: Welfare Block Rooftop Plant Gallery (`y = FACILITY_DECK_TOP = 3.15 m`)
// Camera pose: pos [-20.0, 4.2, -32.0] -> target [-8.0, 2.0, -22.0]
// Strictly inside Welfare parapet inner deck (`x in [-24.925, -10.675]`, `z in [-36.525, -28.675]`),
// clear of existing AHU (`x in [-18.45, -16.15]`, `z in [-32.55, -31.05]`),
// existing duct (`x in [-21.0, -13.2]`, `z in [-32.0, -31.55]`), and <= 4.08 m height cap.
const ROOF_DECK_Y = FACILITY_DECK_TOP; // 3.15 m
const CHILLER_X = -14.55;
const CHILLER_Z = -30.45;
const GOOSENECK_X = -11.8;
const GOOSENECK_Z = -30.45;
const WALKWAY_Z = -29.55;
const CABLE_TRAY_Z = -30.88;
const BMS_PEDESTAL_X = -12.65;
const BMS_PEDESTAL_Z = -29.22;
const BMS_PEDESTAL_YAW = -Math.PI / 2; // orthogonal to Welfare rooftop parapet and walkway
const BMS_SCREEN_TILT = -0.32; // tilts upper SCADA display toward operator/camera

// ============================================================================
// SSR-Safe Dielectric CanvasTexture Helpers
// ============================================================================

function createChillerPlaqueTexture(): THREE.CanvasTexture | null {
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
  ctx.fillText('CH-01 · WELFARE HVAC', 24, 42, 430);

  ctx.fillStyle = '#1f8a4c';
  ctx.fillRect(486, 18, 130, 46);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = '800 24px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('ONLINE', 551, 41, 114);

  ctx.fillStyle = '#d4e4e8';
  ctx.textAlign = 'left';
  ctx.font = '700 24px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('TWIN-FAN CONDENSER SKID · R-410A', 24, 134, 592);

  ctx.fillStyle = '#92b8c0';
  ctx.font = '700 20px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('400V 3-PH  |  18.5 KW  |  SUPPLY 7.2 C  |  RETURN 12.4 C', 24, 182, 592);

  ctx.fillStyle = '#eab308';
  ctx.font = '800 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('ISOLATE AT BMS PEDESTAL BEFORE SERVICING', 24, 224, 592);

  ctx.strokeStyle = '#3b646f';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 632, 248);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createBmsScadaTexture(): THREE.CanvasTexture | null {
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
  ctx.fillText('WELFARE ROOF BMS · HVAC', 20, 34, 420);

  ctx.fillStyle = '#1e8e4e';
  ctx.fillRect(488, 14, 132, 40);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = '800 22px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('AUTO', 554, 34, 118);

  ctx.fillStyle = '#132731';
  ctx.fillRect(20, 92, 600, 92);
  ctx.strokeStyle = '#2d6872';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 92, 600, 92);

  ctx.fillStyle = '#92c5cb';
  ctx.textAlign = 'left';
  ctx.font = '700 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('ACTIVE CLIMATE LOOP · SETPOINT TRACKING', 36, 118, 560);
  ctx.fillStyle = '#57e3a8';
  ctx.font = '800 32px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('AHU-01 / CH-01 · 21.0 C · AUTO', 36, 156, 568);

  const cards: readonly {
    readonly label: string;
    readonly value: string;
    readonly color: string;
  }[] = [
    { label: 'SUPPLY AIR', value: '19.8 C', color: '#38bdf8' },
    { label: 'DAMPER POS', value: '68% OPEN', color: '#eab308' },
    { label: 'COND FANS', value: '1140 RPM', color: '#57e3a8' },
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
  ctx.fillText('400V FEED OK  |  FILTER DP 84 PA  |  NO FAULTS ACTIVE', 34, 346, 570);

  ctx.strokeStyle = '#2f5d66';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 634, 378);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createWelfareRoofPlantCraftGeometries(): {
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
  // (`x in [-18.20, -11.10]`, centered at `x = -14.65, z = -29.55`, `y = 3.15..3.18`)
  // -------------------------------------------------------------------------
  {
    const wx = -14.65;
    const wz = WALKWAY_Z;
    const wLen = 7.1;
    // Rubber isolation feet along perimeter (`y = y0..y0+0.010`)
    for (let i = 0; i <= 7; i += 1) {
      const fx = -18.0 + i * 0.96;
      m.box([0.16, 0.012, 0.8], [fx, y0 + 0.006, wz], rubberBlack);
    }
    // Non-coplanar yellow perimeter border (`y0..y0+0.016`) + charcoal deck (`y0+0.004..y0+0.022`)
    m.box([wLen, 0.016, 0.82], [wx, y0 + 0.008, wz], paintYellow);
    m.box([wLen - 0.16, 0.018, 0.66], [wx, y0 + 0.013, wz], matCharcoal);
    // Galvanized longitudinal stiffener rails (`y0+0.020..y0+0.028`)
    for (const dz of [-0.26, 0, 0.26] as const) {
      h.box([wLen - 0.22, 0.008, 0.036], [wx, y0 + 0.024, wz + dz], galv);
    }
    // Transverse serrated anti-slip grating cross-bars (`29` bars across X)
    for (let i = 0; i < 29; i += 1) {
      const gx = -18.02 + i * 0.24;
      h.box([0.048, 0.009, 0.6], [gx, y0 + 0.026, wz], galvBright);
    }
  }

  // -------------------------------------------------------------------------
  // 1b. Mill-Teal & Brushed-Steel HVAC Chiller / Condenser Twin-Fan Skid
  // (`CH-01 · WELFARE`, centered at `[-14.55, 3.15, -30.45]`, height `0.76 m` -> `y = 3.91 m`)
  // -------------------------------------------------------------------------
  {
    const cx = CHILLER_X;
    const cz = CHILLER_Z;
    // Rubber anti-vibration isolation rails + heavy bolted dark-steel skid base (`y0..y0+0.09`)
    for (const dz of [-0.28, 0.28] as const) {
      m.box([1.72, 0.028, 0.1], [cx, y0 + 0.014, cz + dz], rubberBlack);
    }
    h.box([1.68, 0.068, 0.64], [cx, y0 + 0.062, cz], steelDark);
    for (const dx of [-0.78, 0.78] as const) {
      for (const dz of [-0.27, 0.27] as const) {
        h.box([0.14, 0.074, 0.12], [cx + dx, y0 + 0.066, cz + dz], safetyYellow);
      }
    }

    // Main double-bay condenser cabinet (`y0+0.096..y0+0.696`, top `3.846 m`)
    h.box([1.6, 0.6, 0.58], [cx, y0 + 0.396, cz], stainless);
    // Mill-teal corner pilasters & top perimeter fascia band
    for (const dx of [-0.78, 0.78] as const) {
      for (const dz of [-0.275, 0.275] as const) {
        h.box([0.09, 0.612, 0.076], [cx + dx, y0 + 0.396, cz + dz], millTeal);
      }
    }
    h.box([1.64, 0.072, 0.61], [cx, y0 + 0.67, cz], millTeal);
    h.box([1.64, 0.056, 0.61], [cx, y0 + 0.122, cz], millTealDark);

    // Recessed louvered finned condenser coils on south (-Z, camera-facing) & north (+Z) bays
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
    // Center service access door panel on south (-Z) fascia & west (-X) plaque backing
    h.box([0.44, 0.42, 0.02], [cx, y0 + 0.39, cz - 0.294], millTeal);
    h.box([0.028, 0.1, 0.02], [cx + 0.16, y0 + 0.39, cz - 0.308], stainlessBright);
    // West (-X) recessed louvered service grille lower + upper nameplate frame (camera-facing)
    h.box([0.024, 0.2, 0.46], [cx - 0.806, y0 + 0.22, cz], steelDark);
    for (let f = 0; f < 4; f += 1) {
      h.box([0.018, 0.016, 0.42], [cx - 0.818, y0 + 0.155 + f * 0.042, cz], galvBright);
    }
    h.box([0.024, 0.24, 0.6], [cx - 0.806, y0 + 0.54, cz], steelDark);
    // South (-Z) plaque backing frame above center service panel
    h.box([0.72, 0.27, 0.024], [cx, y0 + 0.46, cz - 0.3], steelDark);

    // Twin dark circular top fan shrouds (`r = 0.245`, `y0+0.70..y0+0.76` -> top `3.91 m`)
    for (const fx of [-0.38, 0.38] as const) {
      const fanX = cx + fx;
      // Outer shroud ring collar + inner dark fan well
      h.add(
        new THREE.CylinderGeometry(0.248, 0.258, 0.064, 20).translate(fanX, y0 + 0.728, cz),
        steelDark
      );
      h.add(
        new THREE.CylinderGeometry(0.215, 0.215, 0.036, 18).translate(fanX, y0 + 0.716, cz),
        hmiDark
      );
      // Center fan motor hub + 4 pitched blades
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
      // Protective concentric grille ring & crossed steel guard bars (`y0+0.758`)
      h.add(
        new THREE.TorusGeometry(0.145, 0.008, 6, 18)
          .rotateX(Math.PI / 2)
          .translate(fanX, y0 + 0.758, cz),
        stainlessBright
      );
      h.box([0.46, 0.01, 0.014], [fanX, y0 + 0.76, cz], steelFrame);
      h.box([0.014, 0.01, 0.46], [fanX, y0 + 0.76, cz], steelFrame);
    }

    // Insulated copper refrigerant supply/return pipe loop along camera-facing south-east flank
    // with brass isolation gate valves, handwheels & Bourdon dial pressure gauge
    const pipeBaseX = cx + 0.8;
    for (const [py, pz, insul] of [
      [y0 + 0.28, cz - 0.2, true],
      [y0 + 0.44, cz - 0.2, false],
    ] as const) {
      // Horizontal stub out of east flank + elbow turning along -Z face
      h.add(
        new THREE.CylinderGeometry(0.022, 0.022, 0.26, 10)
          .rotateZ(Math.PI / 2)
          .translate(pipeBaseX + 0.13, py, pz),
        copper
      );
      if (insul) {
        m.add(
          new THREE.CylinderGeometry(0.032, 0.032, 0.15, 10)
            .rotateZ(Math.PI / 2)
            .translate(pipeBaseX + 0.12, py, pz),
          insulationDark
        );
      }
      // Vertical drop into skid header
      h.add(
        new THREE.CylinderGeometry(0.02, 0.02, py - (y0 + 0.09), 10).translate(
          pipeBaseX + 0.24,
          (py + y0 + 0.09) * 0.5,
          pz
        ),
        copper
      );
      // Antique-brass isolation valve body & spoked handwheel facing camera (-Z)
      h.box([0.064, 0.06, 0.064], [pipeBaseX + 0.18, py, pz], brass);
      h.add(
        new THREE.CylinderGeometry(0.012, 0.012, 0.075, 8)
          .rotateX(Math.PI / 2)
          .translate(pipeBaseX + 0.18, py, pz - 0.052),
        brass
      );
      h.add(
        new THREE.TorusGeometry(0.044, 0.01, 6, 14).translate(pipeBaseX + 0.18, py, pz - 0.088),
        insul ? dangerRed : brass
      );
    }
    // Upright Bourdon refrigerant dial pressure gauge facing camera (-X/-Z)
    const gx = pipeBaseX + 0.14;
    const gy = y0 + 0.6;
    const gz = cz - 0.2;
    h.add(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8).translate(gx, gy - 0.09, gz), brass);
    h.add(
      new THREE.CylinderGeometry(0.064, 0.064, 0.036, 16)
        .rotateX(Math.PI / 2)
        .rotateY(-0.55)
        .translate(gx, gy, gz),
      steelDark
    );
    m.add(
      new THREE.CylinderGeometry(0.052, 0.052, 0.01, 16)
        .rotateX(Math.PI / 2)
        .rotateY(-0.55)
        .translate(gx - 0.012, gy, gz - 0.018),
      paperWhite
    );
    h.add(
      new THREE.BoxGeometry(0.04, 0.009, 0.008)
        .rotateZ(0.45)
        .rotateY(-0.55)
        .translate(gx - 0.018, gy + 0.004, gz - 0.025),
      dangerRed
    );
  }

  // -------------------------------------------------------------------------
  // 1c. Galvanized Insulated Rectangular Supply/Return Duct Trunk, Motorized
  // Damper Actuator, Rubber-Block Unistrut Sleepers & Roof-Curb Gooseneck
  // -------------------------------------------------------------------------
  {
    const dz = CHILLER_Z;
    // West tie-in duct stub from existing AHU north wall (`x = -16.10, z = -31.05`)
    // elbowing cleanly into chiller west inlet (`x = -15.39, z = -30.45`, clear below plaque)
    h.box([0.28, 0.22, 0.62], [-16.1, y0 + 0.24, -30.74], galv);
    h.box([0.32, 0.26, 0.042], [-16.1, y0 + 0.24, -31.03], steelFrame);
    h.box([0.74, 0.22, 0.28], [-15.74, y0 + 0.24, dz], galv);
    h.box([0.042, 0.26, 0.32], [-15.42, y0 + 0.24, dz], steelFrame);
    // Rubber-block Unistrut sleeper under west duct elbow
    m.box([0.24, 0.08, 0.42], [-15.82, y0 + 0.04, dz], rubberBlack);
    h.box([0.07, 0.052, 0.44], [-15.82, y0 + 0.104, dz], galvBright);

    // East main insulated galvanized duct trunk (`x in [-13.71, -11.80]`, `z = -30.45`)
    h.box([1.92, 0.32, 0.36], [-12.75, y0 + 0.3, dz], galv);
    // Proud bolted galvanized transverse flange collars along duct trunk
    for (const fx of [-13.68, -13.22, -12.75, -12.28, -11.96] as const) {
      h.box([0.042, 0.37, 0.41], [fx, y0 + 0.3, dz], steelFrame);
    }
    // Three pairs of black rubber-block Unistrut sleepers seated solidly on deck (`y0 = 3.15`)
    for (const sx of [-13.38, -12.68, -12.16] as const) {
      m.box([0.2, 0.09, 0.48], [sx, y0 + 0.045, dz], rubberBlack);
      h.box([0.064, 0.056, 0.5], [sx, y0 + 0.114, dz], galvBright);
      for (const sd of [-0.21, 0.21] as const) {
        h.box([0.026, 0.24, 0.026], [sx, y0 + 0.24, dz + sd], steelDark);
      }
    }

    // Safety-yellow motorized damper actuator on camera-facing `-Z` duct cheek (`x = -12.75`)
    const ax = -12.75;
    h.box([0.24, 0.24, 0.024], [ax, y0 + 0.31, dz - 0.192], steelDark);
    h.box([0.16, 0.18, 0.1], [ax, y0 + 0.34, dz - 0.252], safetyYellow);
    h.box([0.12, 0.04, 0.016], [ax, y0 + 0.39, dz - 0.308], steelDark);
    h.add(
      new THREE.CylinderGeometry(0.022, 0.022, 0.06, 10)
        .rotateX(Math.PI / 2)
        .translate(ax, y0 + 0.29, dz - 0.318),
      stainlessBright
    );
    h.beam([ax, y0 + 0.24, dz - 0.26], [ax, y0 + 0.12, CABLE_TRAY_Z], 0.022, cableDark);

    // Flanged Roof-Curb Gooseneck Penetration (`[-11.80, 3.15, -30.45]`, top `3.98 m <= 4.08 m`)
    const gx = GOOSENECK_X;
    const gz = GOOSENECK_Z;
    // Flashing roof curb & bolted base flange (`y0..y0+0.22`)
    h.box([0.56, 0.05, 0.56], [gx, y0 + 0.025, gz], steelDark);
    h.box([0.48, 0.2, 0.48], [gx, y0 + 0.14, gz], steelFrame);
    h.box([0.52, 0.042, 0.52], [gx, y0 + 0.24, gz], galvBright);
    // Vertical insulated riser duct (`y0+0.26..y0+0.64`)
    h.box([0.38, 0.38, 0.38], [gx, y0 + 0.45, gz], galv);
    h.box([0.42, 0.04, 0.42], [gx, y0 + 0.62, gz], steelFrame);
    // Segmented curved gooseneck hood opening west (-X) toward camera (`top y0+0.83 = 3.98 m`)
    h.box([0.56, 0.21, 0.4], [gx - 0.09, y0 + 0.725, gz], galvBright);
    h.box([0.28, 0.24, 0.4], [gx - 0.27, y0 + 0.62, gz], galv);
    // Dark weather-louvered intake mouth on west underside
    h.box([0.24, 0.03, 0.34], [gx - 0.27, y0 + 0.495, gz], steelDark);
    h.box([0.04, 0.26, 0.42], [gx - 0.41, y0 + 0.62, gz], steelFrame);
  }

  // -------------------------------------------------------------------------
  // 1d. Galvanized Slotted Electrical Cable Tray & Conduit Run (`z = -30.88`)
  // + Amber `400V HVAC` Marker Tags + Low Condensate Pipe Bridge
  // -------------------------------------------------------------------------
  {
    const tz = CABLE_TRAY_Z;
    const trayLen = 4.75; // x in [-16.10, -11.35]
    const trayCx = -13.725;
    // Rubber-block sleepers every ~0.92 m seated solidly on roof deck
    for (let i = 0; i < 6; i += 1) {
      const sx = -15.95 + i * 0.89;
      m.box([0.14, 0.068, 0.24], [sx, y0 + 0.034, tz], rubberBlack);
    }
    // Galvanized side channel rails & ladder rungs (`y0+0.07..y0+0.13`)
    for (const dz of [-0.088, 0.088] as const) {
      h.box([trayLen, 0.056, 0.018], [trayCx, y0 + 0.096, tz + dz], galvBright);
    }
    for (let i = 0; i < 18; i += 1) {
      const rx = -15.98 + i * 0.27;
      h.box([0.032, 0.014, 0.16], [rx, y0 + 0.075, tz], galv);
    }
    // Twin black armored 400V HVAC cables laid neatly inside the tray
    for (const dz of [-0.035, 0.035] as const) {
      m.add(
        new THREE.CylinderGeometry(0.016, 0.016, trayLen - 0.08, 8)
          .rotateZ(Math.PI / 2)
          .translate(trayCx, y0 + 0.098, tz + dz),
        cableDark
      );
    }
    // Three proud amber `400V HVAC` cable-tray warning marker tags
    for (const mx of [-15.55, -13.85, -12.15] as const) {
      h.box([0.24, 0.064, 0.016], [mx, y0 + 0.102, tz - 0.104], beaconAmber);
      h.box([0.18, 0.022, 0.012], [mx, y0 + 0.102, tz - 0.114], steelDark);
    }
    // Galvanized conduit branch running cleanly north to BMS Pedestal (`x = -12.65`)
    h.add(
      new THREE.CylinderGeometry(0.016, 0.016, 1.62, 8)
        .rotateX(Math.PI / 2)
        .translate(BMS_PEDESTAL_X, y0 + 0.028, (tz + BMS_PEDESTAL_Z) * 0.5),
      galvBright
    );

    // Low condensate drain & pipe-bridge manifold in near-right foreground (`x in [-17.65, -15.45]`, `z = -30.52`)
    for (const sx of [-17.45, -16.65] as const) {
      m.box([0.14, 0.06, 0.22], [sx, y0 + 0.03, -30.52], rubberBlack);
      h.box([0.05, 0.04, 0.24], [sx, y0 + 0.076, -30.52], galv);
    }
    h.add(
      new THREE.CylinderGeometry(0.022, 0.022, 2.2, 10)
        .rotateZ(Math.PI / 2)
        .translate(-16.55, y0 + 0.115, -30.52),
      copper
    );
    h.box([0.065, 0.065, 0.065], [-16.95, y0 + 0.115, -30.52], brass);
    h.add(
      new THREE.TorusGeometry(0.038, 0.009, 6, 12)
        .rotateX(Math.PI / 2)
        .translate(-16.95, y0 + 0.175, -30.52),
      dangerRed
    );
  }

  // -------------------------------------------------------------------------
  // 1e. Brushed-Steel & Mill-Teal HVAC BMS Control & Isolator Pedestal
  // (`[-12.65, 3.15, -29.22]`, height `0.90 m` -> `y = 4.05 m <= 4.08 m`)
  // + Adjacent Deck Pad with Compact Red CO2 Extinguisher & Yellow LOTO Toolbox
  // -------------------------------------------------------------------------
  {
    const px = BMS_PEDESTAL_X;
    const pz = BMS_PEDESTAL_Z;
    const yaw = BMS_PEDESTAL_YAW;
    const addPed = (geo: THREE.BufferGeometry, colour: string, target: PlotGeometry = h) => {
      target.add(geo.rotateY(yaw).translate(px, y0, pz), colour);
    };

    // Bolted steel baseplate + 4 hex anchor bolts + upright pedestal column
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

    // Mill-teal NEMA BMS enclosure (`y = 0.38..0.85`) + dark-slate sloped drip hood (`y = 0.85..0.90`)
    addPed(new THREE.BoxGeometry(0.52, 0.47, 0.28).translate(0, 0.615, -0.02), millTeal);
    addPed(new THREE.BoxGeometry(0.56, 0.048, 0.33).translate(0, 0.874, -0.01), steelDark);
    // Brushed-stainless vertical edge trim rails
    for (const ex of [-0.255, 0.255] as const) {
      addPed(
        new THREE.BoxGeometry(0.022, 0.45, 0.032).translate(ex, 0.615, 0.118),
        stainlessBright
      );
    }

    // Tilted upper SCADA screen bezel (`local y = 0.72, z = 0.132`, tilted by `BMS_SCREEN_TILT`)
    addPed(
      new THREE.BoxGeometry(0.4, 0.24, 0.022).rotateX(BMS_SCREEN_TILT).translate(0, 0.72, 0.132),
      hmiDark
    );

    // Lower front control apron (`y = 0.47`): green/amber pilot lamps + red rotary isolator switch
    addPed(new THREE.BoxGeometry(0.44, 0.15, 0.018).translate(0, 0.48, 0.128), stainless);
    // Green AUTO & amber DEFROST pilot lamps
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
    // Red rotary disconnect switch mounted on bold safety-yellow escutcheon plate
    addPed(new THREE.BoxGeometry(0.11, 0.11, 0.018).translate(0.11, 0.48, 0.144), safetyYellow);
    addPed(
      new THREE.BoxGeometry(0.078, 0.024, 0.036).rotateZ(0.55).translate(0.11, 0.48, 0.166),
      dangerRed
    );

    // Adjacent compact yellow-bordered deck pad (`[-13.42, 3.15, -29.06]`) holding
    // a compact red CO2 extinguisher & safety-yellow LOTO maintenance toolbox
    const padX = -13.42;
    const padZ = -29.06;
    m.box([0.78, 0.012, 0.42], [padX, y0 + 0.006, padZ], paintYellow);
    m.box([0.68, 0.016, 0.32], [padX, y0 + 0.01, padZ], matCharcoal);

    // Compact red CO2 extinguisher in bolted floor cradle (`x = -13.60, z = -29.06`, top `3.78 m`)
    const exX = -13.6;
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
    h.box([0.095, 0.02, 0.024], [exX - 0.03, y0 + 0.635, padZ], brass);
    h.beam(
      [exX + 0.025, y0 + 0.6, padZ - 0.03],
      [exX + 0.075, y0 + 0.45, padZ - 0.095],
      0.018,
      rubberBlack
    );
    h.add(
      new THREE.CylinderGeometry(0.018, 0.044, 0.11, 10).translate(
        exX + 0.075,
        y0 + 0.38,
        padZ - 0.102
      ),
      rubberBlack
    );

    // Safety-yellow LOTO maintenance toolbox (`x = -13.22, z = -29.06`, top `3.42 m`)
    const tbX = -13.22;
    h.box([0.36, 0.17, 0.21], [tbX, y0 + 0.102, padZ], safetyYellow, 0.14);
    h.box([0.37, 0.045, 0.22], [tbX, y0 + 0.205, padZ], safetyYellow, 0.14);
    h.box([0.376, 0.016, 0.226], [tbX, y0 + 0.184, padZ], steelDark, 0.14);
    // Twin dark latches on camera-facing `-Z` flank + top grip handle
    for (const lx of [-0.1, 0.1] as const) {
      h.box(
        [0.036, 0.052, 0.018],
        [tbX + lx * Math.cos(0.14), y0 + 0.178, padZ - 0.114 - lx * Math.sin(0.14)],
        steelDark,
        0.14
      );
    }
    h.box([0.14, 0.02, 0.024], [tbX, y0 + 0.262, padZ], rubberBlack, 0.14);
    for (const lx of [-0.064, 0.064] as const) {
      h.box(
        [0.02, 0.044, 0.02],
        [tbX + lx * Math.cos(0.14), y0 + 0.24, padZ - lx * Math.sin(0.14)],
        steelDark,
        0.14
      );
    }
  }

  const matte = m.finish();
  matte.name = 'wave-dl-welfare-roof-matte-craft';
  const hardware = h.finish();
  hardware.name = 'wave-dl-welfare-roof-hardware-craft';
  return { matte, hardware };
}

// ============================================================================
// Module-Level Shared Geometries & Strictly Dielectric Materials
// ============================================================================

const WELFARE_ROOF_CRAFT = createWelfareRoofPlantCraftGeometries();

const WAVE_DL_MATTE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'wave-dl-matte-material',
    vertexColors: true,
    roughness: 0.74,
    metalness: 0,
  }),
  'masonry',
  { indoorBounce: 0.85, lichen: 0, datum: FACILITY_DECK_TOP }
);

const WAVE_DL_HARDWARE_MATERIAL = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'wave-dl-hardware-material',
    vertexColors: true,
    roughness: 0.4,
    metalness: 0,
    envMapIntensity: 1.08,
  }),
  'painted',
  { indoorBounce: 0.85, datum: FACILITY_DECK_TOP }
);

const CHILLER_PLAQUE_TEXTURE = createChillerPlaqueTexture();
const CHILLER_PLAQUE_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'wave-dl-chiller-plaque',
  color: CHILLER_PLAQUE_TEXTURE ? '#ffffff' : '#195e66',
  map: CHILLER_PLAQUE_TEXTURE,
  roughness: 0.36,
  metalness: 0,
});

const BMS_SCADA_TEXTURE = createBmsScadaTexture();
const BMS_SCADA_MATERIAL = new THREE.MeshStandardMaterial({
  name: 'wave-dl-bms-scada-screen',
  color: BMS_SCADA_TEXTURE ? '#ffffff' : '#0d1a21',
  map: BMS_SCADA_TEXTURE,
  roughness: 0.16,
  metalness: 0,
});

// ============================================================================
// Exported Modular Assemblies
// ============================================================================

/**
 * Target 1 (`r126-interior-zone1-silos-west-face`):
 * Welfare Block Rooftop Plant Gallery seated flush on `FACILITY_DECK_TOP = 3.15 m`
 * with max elevation `4.05 m` (`<= 4.08 m` cap):
 * - Yellow-bordered charcoal anti-slip rooftop service walkway grating
 * - Mill-teal & brushed-steel `CH-01 · WELFARE HVAC` twin-fan condenser chiller skid
 * - Galvanized insulated rectangular supply/return duct trunk, motorized damper & gooseneck
 * - Galvanized slotted electrical cable tray with amber `400V HVAC` marker tags
 * - Brushed-steel & mill-teal HVAC BMS pedestal (`AHU-01 / CH-01 · 21.0 C · AUTO`),
 *   red CO2 fire extinguisher, and safety-yellow LOTO toolbox
 */
export function WelfareRoofPlantGalleryCraft() {
  const bmsScreenProud = 0.017; // 6 mm proud of bezel half-thickness (0.011)

  return (
    <group name="wave-dl-welfare-roof-plant-gallery" dispose={null}>
      <mesh
        name="wave-dl-welfare-roof-matte"
        geometry={WELFARE_ROOF_CRAFT.matte}
        material={WAVE_DL_MATTE_MATERIAL}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="wave-dl-welfare-roof-hardware"
        geometry={WELFARE_ROOF_CRAFT.hardware}
        material={WAVE_DL_HARDWARE_MATERIAL}
        receiveShadow
        dispose={null}
      />

      {/* Chiller west (-X) & south (-Z) `CH-01 · WELFARE HVAC` plaques (6 mm proud) */}
      <mesh
        name="wave-dl-chiller-plaque-west"
        geometry={UNIT_PLANE}
        material={CHILLER_PLAQUE_MATERIAL}
        position={[CHILLER_X - 0.824, ROOF_DECK_Y + 0.54, CHILLER_Z]}
        rotation={[0, -Math.PI / 2, 0]}
        scale={[0.56, 0.21, 1]}
        receiveShadow
        dispose={null}
      />
      <mesh
        name="wave-dl-chiller-plaque-south"
        geometry={UNIT_PLANE}
        material={CHILLER_PLAQUE_MATERIAL}
        position={[CHILLER_X, ROOF_DECK_Y + 0.46, CHILLER_Z - 0.318]}
        rotation={[0, Math.PI, 0]}
        scale={[0.68, 0.24, 1]}
        receiveShadow
        dispose={null}
      />

      {/* HVAC BMS Control & Isolator Pedestal backlit SCADA screen (6 mm proud) */}
      <group
        position={[BMS_PEDESTAL_X, ROOF_DECK_Y, BMS_PEDESTAL_Z]}
        rotation={[0, BMS_PEDESTAL_YAW, 0]}
      >
        <mesh
          name="wave-dl-bms-scada-screen"
          geometry={UNIT_PLANE}
          material={BMS_SCADA_MATERIAL}
          position={[
            0,
            0.72 - bmsScreenProud * Math.sin(BMS_SCREEN_TILT),
            0.132 + bmsScreenProud * Math.cos(BMS_SCREEN_TILT),
          ]}
          rotation={[BMS_SCREEN_TILT, 0, 0]}
          scale={[0.36, 0.21, 1]}
          receiveShadow
          dispose={null}
        />
      </group>
    </group>
  );
}
