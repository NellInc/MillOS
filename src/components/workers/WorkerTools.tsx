/**
 * Worker tool accessory components
 */

import React from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { artOn } from '../../runtime/artSwitches';
import { heldClipboard } from './heldClipboard';
import { SHARED_WORKER_MATERIALS } from './SharedWorkerMaterials';
import type { ToolType } from './workerTypes';

/** Only the three reproduced floating supports. Other tools keep their mounts. */
export const isWorkerHandheldTool = (tool: ToolType) =>
  tool === 'clipboard' || tool === 'tablet' || tool === 'sample-kit';

/** Palm bases do not move under the distal-finger overlay. Measure once per rig.
 * Working if both actual bodies keep the same support through every wrist pose.
 */
export function workerPalmInWrist(model: THREE.Object3D): THREE.Vector3 | null {
  const wrist = model.getObjectByName('WristL'),
    first = model.getObjectByName('Middle1L'),
    second = model.getObjectByName('Middle2L');
  if (!wrist || !first || !second) return null;
  model.updateWorldMatrix(true, true);
  const palm = first
    .getWorldPosition(new THREE.Vector3())
    .lerp(second.getWorldPosition(new THREE.Vector3()), 0.5);
  return wrist.worldToLocal(palm);
}

/** Authored, cached tool silhouettes. Working if the jaw is physically open,
 * the spade tapers to its old tip, and loaves sit on the existing tray surface.
 * No new draw, texture, material family or per-frame work is introduced.
 */
export function createWorkerWrenchHead() {
  const s = new THREE.Shape();
  s.moveTo(-0.02, -0.015);
  s.quadraticCurveTo(-0.025, -0.015, -0.025, -0.01);
  s.lineTo(-0.025, 0.015);
  s.lineTo(-0.014, 0.015);
  s.lineTo(-0.012, -0.003);
  s.lineTo(0.012, -0.003);
  s.lineTo(0.014, 0.015);
  s.lineTo(0.025, 0.015);
  s.lineTo(0.025, -0.01);
  s.quadraticCurveTo(0.025, -0.015, 0.02, -0.015);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.012,
    bevelEnabled: false,
    curveSegments: 3,
  }).translate(0, 0, -0.006);
}
export function createWorkerTrowelBlade() {
  const s = new THREE.Shape();
  s.moveTo(-0.008, 0.0575);
  s.quadraticCurveTo(-0.025, 0.07, -0.023, 0.09);
  s.quadraticCurveTo(-0.017, 0.119, 0, 0.1325);
  s.quadraticCurveTo(0.017, 0.119, 0.023, 0.09);
  s.quadraticCurveTo(0.025, 0.07, 0.008, 0.0575);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.0072,
    bevelEnabled: false,
    curveSegments: 4,
  }).translate(0, 0, -0.0036);
}
export function createWorkerLoafGeometry() {
  const base = Math.cos(Math.PI * 0.7);
  const dome = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.7)
    .translate(0, -base, 0)
    .scale(0.024, 0.04 / (1 - base), 0.065);
  const bottom = new THREE.CircleGeometry(Math.sqrt(1 - base * base), 24)
    .rotateX(Math.PI / 2)
    .scale(0.024, 1, 0.065);
  const g = mergeGeometries([dome, bottom]);
  dome.dispose();
  bottom.dispose();
  if (!g) throw new Error('Worker loaf requires matching closed surfaces');
  const p = g.getAttribute('position'),
    colors = new Float32Array(p.count * 3);
  const crust = new THREE.Color('#bd8547'),
    score = new THREE.Color('#e8c797'),
    c = crust.clone();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const cut =
      Math.max(...[-0.029, 0, 0.029].map((at) => Math.exp(-(((z - at - x * 0.4) / 0.005) ** 2)))) *
      THREE.MathUtils.smoothstep(y, 0.019, 0.034);
    p.setY(i, Math.max(0, y - cut * 0.0012));
    c.copy(crust)
      .multiplyScalar(0.88 + y * 4)
      .lerp(score, cut * 0.65)
      .toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Closed, eased fittings built once, in the existing tool-local metres.
 * Working if the paper clamp meets the sheet and no new accessory draw is needed.
 */
export function createWorkerClipboardClip() {
  const parts = [
    // Hinge bar 1 mm proud of the board top (the clip mounts at y 0.07); at
    // 0.007 its top lay on the board's top face.
    new RoundedBoxGeometry(0.04, 0.006, 0.02, 1, 0.002).translate(0, 0.008, 0),
    new RoundedBoxGeometry(0.036, 0.026, 0.004, 1, 0.001).translate(0, -0.011, 0.0015),
    new RoundedBoxGeometry(0.036, 0.01, 0.004, 1, 0.001).translate(0, 0.003, -0.006),
  ];
  const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const geometry = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((part) => part.dispose());
  if (!geometry) throw new Error('Clipboard clip requires matching attributes');
  return geometry;
}
export function createWorkerRadioBody() {
  const parts: THREE.BufferGeometry[] = [new RoundedBoxGeometry(0.04, 0.1, 0.025, 1, 0.006)];
  for (const y of [-0.024, -0.016, -0.008, 0.0])
    parts.push(new THREE.BoxGeometry(0.024, 0.0025, 0.003).translate(0, y, 0.013));
  parts.push(
    // Status LCD readout bezel above the speaker grille
    new THREE.BoxGeometry(0.026, 0.016, 0.0022).translate(0, 0.024, 0.0128),
    // Twin top rotary channel/volume knobs & side PTT ridge
    new THREE.CylinderGeometry(0.0042, 0.0045, 0.012, 8).translate(-0.009, 0.053, 0),
    new THREE.CylinderGeometry(0.0036, 0.0039, 0.01, 8).translate(0.004, 0.052, 0),
    new THREE.BoxGeometry(0.0035, 0.024, 0.009).translate(-0.021, 0.012, 0)
  );
  const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const geometry = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((part) => part.dispose());
  if (!geometry) throw new Error('Radio fittings require matching attributes');
  return geometry;
}
/** Real inner wall/base, with the unchanged .07m height and .012m outer radius.
 * Working if the centre ray reaches the recessed base and caps still meet the lip.
 */
export function createWorkerSampleVial() {
  return new THREE.LatheGeometry(
    [
      [0, -0.035],
      [0.01, -0.035],
      [0.012, -0.032],
      [0.012, 0.033],
      [0.011, 0.035],
      [0.009, 0.035],
      [0.009, -0.028],
      [0, -0.028],
    ].map((p) => new THREE.Vector2(...p)),
    12
  );
}
export function createWorkerSampleScoop() {
  const section = new THREE.Shape();
  section.moveTo(-0.0125, 0.005);
  section.lineTo(-0.0125, -0.001);
  section.quadraticCurveTo(-0.0125, -0.005, -0.007, -0.005);
  section.lineTo(0.007, -0.005);
  section.quadraticCurveTo(0.0125, -0.005, 0.0125, -0.001);
  section.lineTo(0.0125, 0.005);
  section.lineTo(0.009, 0.005);
  section.lineTo(0.009, -0.001);
  section.lineTo(-0.009, -0.001);
  section.lineTo(-0.009, 0.005);
  section.closePath();
  const parts = [
    new THREE.ExtrudeGeometry(section, { depth: 0.04, bevelEnabled: false, curveSegments: 3 })
      .rotateX(Math.PI / 2)
      .translate(0, 0.045, 0),
    new RoundedBoxGeometry(0.009, 0.052, 0.006, 1, 0.002).translate(0, -0.019, -0.001),
    new THREE.BoxGeometry(0.025, 0.004, 0.01).translate(0, 0.005, 0),
  ];
  const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const geometry = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((part) => part.dispose());
  if (!geometry) throw new Error('Sample scoop requires matching attributes');
  return geometry;
}

export function createWorkerWrenchHandle() {
  // Forged I-beam combination spanner shank with closed 12-point ring box-end at bottom.
  const ring = new THREE.Shape();
  ring.absarc(0, -0.072, 0.016, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, -0.072, 0.0085, 0, Math.PI * 2, true);
  ring.holes.push(hole);
  const parts: THREE.BufferGeometry[] = [
    new RoundedBoxGeometry(0.018, 0.132, 0.0065, 1, 0.0015),
    new RoundedBoxGeometry(0.0045, 0.128, 0.0115, 1, 0.001).translate(-0.009, 0, 0),
    new RoundedBoxGeometry(0.0045, 0.128, 0.0115, 1, 0.001).translate(0.009, 0, 0),
    new THREE.ExtrudeGeometry(ring, {
      depth: 0.011,
      bevelEnabled: false,
      curveSegments: 12,
    }).translate(0, 0, -0.0055),
  ];
  const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const geometry = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((part) => part.dispose());
  if (!geometry) throw new Error('Wrench handle requires matching attributes');
  return geometry;
}

function createTurnedToolHandle(length: number, radius: number) {
  const half = length / 2;
  return new THREE.LatheGeometry(
    [
      [0, -half],
      [radius * 0.72, -half],
      [radius * 0.96, -half + length * 0.12],
      [radius * 1.04, -half + length * 0.45],
      [radius * 0.86, half - length * 0.2],
      [radius * 0.95, half - length * 0.12],
      [radius * 0.74, half],
      [0, half],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    12
  );
}

function createBreadProofingTray() {
  // Baker's wooden proofing tray with exact deck top at y = 0.0125 (matching
  // sampleKit.tray so all 3 scored loaves seat cleanly) plus raised perimeter lip
  // and recessed side carry rails.
  const parts: THREE.BufferGeometry[] = [
    new RoundedBoxGeometry(0.38, 0.025, 0.24, 1, 0.004),
    new RoundedBoxGeometry(0.38, 0.014, 0.016, 1, 0.002).translate(0, 0.018, 0.112),
    new RoundedBoxGeometry(0.38, 0.014, 0.016, 1, 0.002).translate(0, 0.018, -0.112),
    new RoundedBoxGeometry(0.016, 0.02, 0.22, 1, 0.002).translate(-0.182, 0.02, 0),
    new RoundedBoxGeometry(0.016, 0.02, 0.22, 1, 0.002).translate(0.182, 0.02, 0),
  ];
  const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const geometry = mergeGeometries(plain);
  new Set([...parts, ...plain]).forEach((part) => part.dispose());
  if (!geometry) throw new Error('Bread proofing tray requires matching attributes');
  return geometry;
}

// The corners and the green screen markings move rigidly with the wrist.
// Bake their offsets once so each material takes one draw per tablet.
function tabletParts(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Tablet fittings require matching attributes');
  return merged;
}

// === SHARED TOOL GEOMETRIES (module-level cache) ===
// These geometries are created once and shared across all workers to reduce memory and creation overhead
export const WORKER_TOOL_GEOMETRIES = {
  clipboard: {
    board: new RoundedBoxGeometry(0.12, 0.16, 0.015, 1, 0.003),
    clip: createWorkerClipboardClip(),
    paper: new THREE.BoxGeometry(0.1, 0.12, 0.002),
    line: new THREE.BoxGeometry(0.07, 0.008, 0.001),
    pen: new THREE.CylinderGeometry(0.0032, 0.0026, 0.092, 8),
  },
  tablet: {
    body: new RoundedBoxGeometry(0.1, 0.14, 0.01, 1, 0.004),
    screen: new RoundedBoxGeometry(0.085, 0.12, 0.002, 1, 0.0008),
    greenMarks: tabletParts([
      new THREE.BoxGeometry(0.06, 0.004, 0.001).translate(0, 0.02, 0.008),
      new THREE.BoxGeometry(0.014, 0.032 * 0.65, 0.001).translate(-0.022, -0.0376, 0.0078),
      new THREE.BoxGeometry(0.014, 0.032 * 0.8, 0.001).translate(0.022, -0.0352, 0.0078),
    ]),
    header: new THREE.BoxGeometry(0.076, 0.014, 0.001),
    bar: new THREE.BoxGeometry(0.014, 0.032, 0.001),
    bumpers: tabletParts(
      [-0.064, 0.064].flatMap((y) =>
        [-0.044, 0.044].map((x) =>
          new RoundedBoxGeometry(0.016, 0.016, 0.0115, 1, 0.003).translate(x, y, 0)
        )
      )
    ),
  },
  radio: {
    body: createWorkerRadioBody(),
    antenna: new THREE.CylinderGeometry(0.0024, 0.0042, 0.064, 8),
    led: new THREE.SphereGeometry(0.004, 8, 8),
  },
  wrench: {
    handle: createWorkerWrenchHandle(),
    head: createWorkerWrenchHead(),
    grip: new RoundedBoxGeometry(0.026, 0.056, 0.0155, 2, 0.004),
  },
  trowel: {
    handle: createTurnedToolHandle(0.125, 0.0145),
    blade: createWorkerTrowelBlade(),
  },
  bread: {
    tray: createBreadProofingTray(),
    loaf: createWorkerLoafGeometry(),
  },
  magnifier: {
    handle: createTurnedToolHandle(0.085, 0.014),
    ring: new THREE.TorusGeometry(0.035, 0.0065, 10, 28),
    lens: new THREE.SphereGeometry(0.032, 20, 10).scale(1, 1, 0.16),
  },
  sampleKit: {
    tray: new RoundedBoxGeometry(0.16, 0.025, 0.1, 1, 0.004),
    vial: createWorkerSampleVial(),
    cap: new THREE.LatheGeometry(
      [
        [0, -0.006],
        [0.012, -0.006],
        [0.014, -0.003],
        [0.014, 0.004],
        [0.012, 0.006],
        [0, 0.006],
      ].map((p) => new THREE.Vector2(...p)),
      10
    ),
    scoop: createWorkerSampleScoop(),
  },
};

/** A real panel edge or tray underside, fitted to the same measured palm used
 * by the existing work overlay. All values are wrist-local, cached by the owner.
 * Working if tool support stays within 8mm of the palm with no per-frame search.
 */
export function createWorkerHandheldMount(model: THREE.Object3D, tool: ToolType) {
  if (!isWorkerHandheldTool(tool)) return null;
  const palm = workerPalmInWrist(model);
  if (!palm) return null;
  const geometry =
    tool === 'clipboard'
      ? WORKER_TOOL_GEOMETRIES.clipboard.board
      : tool === 'tablet'
        ? WORKER_TOOL_GEOMETRIES.tablet.body
        : WORKER_TOOL_GEOMETRIES.sampleKit.tray;
  geometry.computeBoundingBox();
  const support =
    tool === 'sample-kit'
      ? new THREE.Vector3(0, geometry.boundingBox!.min.y, 0)
      : new THREE.Vector3(geometry.boundingBox!.min.x + 0.012, -0.035, 0);
  const rotation: THREE.EulerTuple = [
    tool === 'sample-kit' ? -Math.PI / 2 : -0.7,
    tool === 'sample-kit' ? 0 : Math.PI,
    0,
  ];
  const offset = support.multiplyScalar(0.88).applyEuler(new THREE.Euler(...rotation));
  const position = palm
    .add(new THREE.Vector3(0, 0, -0.008))
    .sub(offset)
    .toArray();
  return { position, rotation, scale: [0.88, 0.88, 0.88] as THREE.Vector3Tuple };
}

const Clipboard: React.FC = React.memo(() =>
  artOn('endYard') ? <HeldClipboard /> : <ClipboardInParts />
);
Clipboard.displayName = 'Clipboard';

/** The same clipboard in one draw (endYard): there are a dozen about, and each cost nine. */
const HeldClipboard: React.FC = () => {
  const { geometry, material } = heldClipboard(WORKER_TOOL_GEOMETRIES.clipboard);
  return (
    <mesh name="held-clipboard-assembly" geometry={geometry} material={material} dispose={null} />
  );
};

// ART endYard: goes when endYard is on for good.
const ClipboardInParts: React.FC = () => (
  <group name="held-clipboard-assembly">
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.clipboard.board}
      material={SHARED_WORKER_MATERIALS.clipboardBrown}
    />
    <mesh
      position={[0, 0.07, 0.01]}
      geometry={WORKER_TOOL_GEOMETRIES.clipboard.clip}
      material={SHARED_WORKER_MATERIALS.chrome}
    />
    <mesh
      position={[0, -0.01, 0.0085]}
      geometry={WORKER_TOOL_GEOMETRIES.clipboard.paper}
      material={SHARED_WORKER_MATERIALS.white}
    />
    {[
      { y: 0.032, sx: 0.92 },
      { y: 0.008, sx: 1.0 },
      { y: -0.016, sx: 0.78 },
      { y: -0.04, sx: 0.62 },
    ].map(({ y, sx }, i) => (
      <mesh
        key={i}
        position={[-0.035 * (1 - sx), y, 0.01]}
        scale={[sx, 1, 1]}
        geometry={WORKER_TOOL_GEOMETRIES.clipboard.line}
        material={i === 0 ? SHARED_WORKER_MATERIALS.darkGray : SHARED_WORKER_MATERIALS.mediumGray}
      />
    ))}
    <mesh
      position={[0.048, -0.004, 0.011]}
      rotation={[0, 0, -0.06]}
      geometry={WORKER_TOOL_GEOMETRIES.clipboard.pen}
      material={SHARED_WORKER_MATERIALS.darkGray}
    />
  </group>
);

const Tablet: React.FC = React.memo(() => (
  <group name="held-tablet-assembly">
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.tablet.body}
      material={SHARED_WORKER_MATERIALS.darkGray}
    />
    <mesh
      position={[0, 0, 0.006]}
      geometry={WORKER_TOOL_GEOMETRIES.tablet.screen}
      material={SHARED_WORKER_MATERIALS.screenBlue}
    />
    <mesh
      position={[0, 0.044, 0.0076]}
      geometry={WORKER_TOOL_GEOMETRIES.tablet.header}
      material={SHARED_WORKER_MATERIALS.white}
    />
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.tablet.greenMarks}
      material={SHARED_WORKER_MATERIALS.safetyGreen}
    />
    <mesh
      position={[0, -0.032, 0.0078]}
      geometry={WORKER_TOOL_GEOMETRIES.tablet.bar}
      material={SHARED_WORKER_MATERIALS.safetyGreenBright}
    />
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.tablet.bumpers}
      material={SHARED_WORKER_MATERIALS.mediumGray}
    />
  </group>
));
Tablet.displayName = 'Tablet';

const RadioWalkieTalkie: React.FC = React.memo(() => (
  <group position={[0.04, 0, 0.03]} rotation={[0.2, 0.3, 0]}>
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.radio.body}
      material={SHARED_WORKER_MATERIALS.darkGray}
    />
    <mesh
      position={[0.01, 0.072, 0]}
      geometry={WORKER_TOOL_GEOMETRIES.radio.antenna}
      material={SHARED_WORKER_MATERIALS.mediumGray}
    />
    <mesh
      position={[0, 0.04, 0.014]}
      geometry={WORKER_TOOL_GEOMETRIES.radio.led}
      material={SHARED_WORKER_MATERIALS.safetyGreenBright}
    />
  </group>
));
RadioWalkieTalkie.displayName = 'RadioWalkieTalkie';

const Wrench: React.FC = React.memo(() => (
  <group position={[0.02, -0.04, 0.02]} rotation={[0, 0.5, -0.3]}>
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.wrench.handle}
      material={SHARED_WORKER_MATERIALS.chromeShiny}
    />
    <mesh
      position={[0, 0.08, 0]}
      geometry={WORKER_TOOL_GEOMETRIES.wrench.head}
      material={SHARED_WORKER_MATERIALS.chromeShiny}
    />
    <mesh
      position={[0, -0.032, 0]}
      geometry={WORKER_TOOL_GEOMETRIES.wrench.grip}
      material={SHARED_WORKER_MATERIALS.handleRed}
    />
  </group>
));
Wrench.displayName = 'Wrench';

const Magnifier: React.FC = React.memo(() => (
  <group position={[0.05, 0, 0.04]} rotation={[0.3, 0.2, 0]}>
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.magnifier.handle}
      material={SHARED_WORKER_MATERIALS.darkGray}
    />
    <mesh
      position={[0, 0.06, 0]}
      rotation={[Math.PI / 2, 0, 0]}
      geometry={WORKER_TOOL_GEOMETRIES.magnifier.ring}
      material={SHARED_WORKER_MATERIALS.chrome}
    />
    <mesh
      position={[0, 0.06, 0]}
      rotation={[Math.PI / 2, 0, 0]}
      geometry={WORKER_TOOL_GEOMETRIES.magnifier.lens}
      material={SHARED_WORKER_MATERIALS.lensBlue}
    />
  </group>
));
Magnifier.displayName = 'Magnifier';

const SampleKit: React.FC = React.memo(() => (
  <group name="held-sample-kit-assembly">
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.sampleKit.tray}
      material={SHARED_WORKER_MATERIALS.offWhite}
    />
    {[-0.045, 0, 0.045].map((x) => (
      <group key={x} position={[x, 0.045, 0]}>
        <mesh
          geometry={WORKER_TOOL_GEOMETRIES.sampleKit.vial}
          material={SHARED_WORKER_MATERIALS.sampleGlass}
        />
        <mesh
          position={[0, 0.041, 0]}
          geometry={WORKER_TOOL_GEOMETRIES.sampleKit.cap}
          material={SHARED_WORKER_MATERIALS.sampleCap}
        />
      </group>
    ))}
    <mesh
      position={[0.07, 0.04, 0]}
      rotation={[0, 0, -0.35]}
      geometry={WORKER_TOOL_GEOMETRIES.sampleKit.scoop}
      material={SHARED_WORKER_MATERIALS.chrome}
    />
  </group>
));
SampleKit.displayName = 'SampleKit';

const Trowel: React.FC = () => (
  <group rotation={[Math.atan2(0.6, -0.8), 0, 0]}>
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.trowel.handle}
      material={SHARED_WORKER_MATERIALS.clipboardBrown}
    />
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.trowel.blade}
      material={SHARED_WORKER_MATERIALS.chrome}
    />
  </group>
);
const breadMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
const BreadTray: React.FC = () => (
  <group>
    <mesh
      geometry={WORKER_TOOL_GEOMETRIES.bread.tray}
      material={SHARED_WORKER_MATERIALS.clipboardBrown}
    />
    {[-0.07, 0, 0.07].map((x) => (
      <mesh
        key={x}
        position={[x, 0.0125, 0]}
        geometry={WORKER_TOOL_GEOMETRIES.bread.loaf}
        material={breadMaterial}
      />
    ))}
  </group>
);

export const ToolAccessory: React.FC<{ tool: ToolType }> = React.memo(({ tool }) => {
  switch (tool) {
    case 'trowel':
      return <Trowel />;
    case 'bread-tray':
      return <BreadTray />;
    case 'clipboard':
      return <Clipboard />;
    case 'tablet':
      return <Tablet />;
    case 'radio':
      return <RadioWalkieTalkie />;
    case 'wrench':
      return <Wrench />;
    case 'magnifier':
      return <Magnifier />;
    case 'sample-kit':
      return <SampleKit />;
    default:
      return null;
  }
});
ToolAccessory.displayName = 'ToolAccessory';
