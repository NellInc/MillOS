import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  GALLERY_DECK_TOP as TOP,
  LIFT_HALF_ENTRY as HALF,
  LIFT_X,
  LIFT_Z,
  LIFT_WELL,
} from '../../constants/galleryLayout';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { galleryLift } from '../../stores/galleryLift';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { applyWorldSurface } from '../../utils/worldSurface';

const enamel = '#20555b',
  shadow = '#102c34',
  malachite = '#38827c',
  brass = '#dd9e4b',
  cream = '#f1d6a0',
  iron = '#4a626a',
  ochre = '#efb541',
  rubber = '#17242a';
const height = LIFT_WELL.maxY;
const end = 1.48,
  inner = 1.28;

// Cast station headers, direction chevrons and a reachable call plate.
// The clear width between the returns is the same on both floors.
function landing(g: PlotGeometry, lamps: PlotGeometry, side: number) {
  const y = side === 1 ? TOP : 0,
    z = side * end,
    f = side * 1.565;
  for (const d of [-1, 1]) {
    g.rolled([0.69, 2.37, 0.054], [d * 1.025, y + 1.185, f], enamel, 0.015);
    g.rolled([0.56, 2.16, 0.025], [d * 1.034, y + 1.165, f + side * 0.036], shadow, 0.01);
    for (const offset of [-0.185, -0.12, 0.12, 0.185])
      g.box([0.024, 1.96, 0.022], [d * 1.034 + offset, y + 1.16, f + side * 0.055], malachite);
    g.box([0.06, 2.34, 0.04], [d * (HALF + 0.03), y + 1.17, f + side * 0.045], brass);
    g.box([0.08, 2.32, 0.083], [d * 0.724, y + 1.16, z - side * 0.089], shadow);
    if (side === 1) g.box([0.083, 1.21, 0.27], [d * 0.729, y + 0.605, 1.689], enamel);
  }
  g.rolled([2.83, 0.57, 0.215], [0, y + 2.58, z], enamel, 0.038);
  g.rolled([2.23, 0.43, 0.06], [0, y + 2.62, f + side * 0.024], shadow, 0.025);
  for (const d of [-1, 1]) {
    for (let j = 0; j < 3; j++)
      g.box(
        [0.64 - 0.09 * j, 0.025, 0.033],
        [d * (0.68 - 0.045 * j), y + 2.69 - j * 0.069, f + side * 0.062],
        j === 0 ? cream : brass
      );
    for (const offset of [-0.07, 0.07])
      lamps.beam(
        [d * 0.135, y + 2.62 + offset + side * 0.051, f + side * 0.081],
        [0, y + 2.62 + offset - side * 0.051, f + side * 0.081],
        0.043,
        cream
      );
  }
  // Backlit enamel wheelchair roundel on the call post.
  const px = -side * 1.03,
    pz = f + side * 0.091;
  g.rolled([0.34, 0.69, 0.065], [px, y + 1.16, pz], brass, 0.019);
  g.box([0.297, 0.639, 0.023], [px, y + 1.16, pz + side * 0.038], shadow);
  const face = pz + side * 0.057;
  const wheel = new THREE.TorusGeometry(0.077, 0.012, 5, 22, Math.PI * 1.54)
    .rotateZ(2.03)
    .translate(px - 0.012, y + 1.234, face);
  g.add(wheel, cream);
  g.round([px - 0.039, y + 1.399, face], [0.032, 0.032, 0.012], cream);
  g.beam([px - 0.04, y + 1.35, face], [px - 0.024, y + 1.25, face], 0.026, cream);
  g.box([0.096, 0.023, 0.024], [px + 0.012, y + 1.255, face], cream);
  g.beam([px + 0.047, y + 1.26, face], [px + 0.099, y + 1.16, face], 0.025, cream);
  lamps.add(
    new THREE.CylinderGeometry(0.062, 0.062, 0.021, 18)
      .rotateX(Math.PI / 2)
      .translate(px, y + 0.978, face),
    cream
  );
  lamps.box([1.37, 0.042, 0.045], [0, y + 2.322, f + side * 0.026], cream);
  g.box([1.36, 0.008, 0.32], [0, y + 0.004, side * 1.46], iron);
  for (let n = -5; n <= 5; n++)
    g.box([0.056, 0.012, 0.082], [n * 0.12, y + 0.006, side * 1.553], ochre, -0.38);
}

// The tower is a single piece of steelwork. Joined glazed bays leave the
// car and its opposing balance visible from the roller aisle.
export function buildLift() {
  const fixed = new PlotGeometry(),
    glass = new PlotGeometry(),
    lamps = new PlotGeometry();
  const car = new PlotGeometry(),
    door = new PlotGeometry(),
    weight = new PlotGeometry();
  for (const side of [-1, 1]) {
    landing(fixed, lamps, side);
    const x = side * 1.335;
    for (const d of [-1, 1]) {
      fixed.rolled([0.165, height, 0.165], [x, height / 2, d * 1.344], enamel, 0.023);
      fixed.box([0.045, height - 0.16, 0.045], [x + side * 0.072, height / 2, d * 1.344], brass);
      for (const level of [0.14, TOP - 0.16, TOP + 0.16, height - 0.19])
        fixed.rolled([0.195, 0.23, 0.205], [x, level, d * 1.344], iron, 0.021);
    }
    fixed.box([0.078, height - 0.28, 0.108], [side * 1.23, height / 2, 0], iron);
    fixed.box([0.115, height - 0.3, 0.12], [x, height / 2, 0], enamel);
    for (const level of [0.085, 2.91, 5.88, TOP - 0.09, TOP + 2.91, height - 0.105]) {
      fixed.rolled([0.135, 0.146, 2.69], [x, level, 0], enamel, 0.018);
      fixed.box([0.055, 0.024, 2.56], [x + side * 0.054, level + 0.027, 0], brass);
      for (const d of [-1, 1])
        fixed.round([x + side * 0.083, level, d * 1.17], [0.028, 0.028, 0.028], cream);
    }
    glass.box([0.018, height - 0.25, 2.6], [side * 1.33, height / 2, 0], '#92c4c4');
    // Screens close the non-landing sections of both end faces.
    const bottom = side === 1 ? 0 : 2.88,
      top = side === 1 ? TOP : height - 0.12;
    glass.box([2.69, top - bottom, 0.018], [0, (top + bottom) / 2, side * end], '#86afb5');
    for (const d of [-1, 1])
      fixed.box([0.048, top - bottom, 0.071], [d * 0.71, (top + bottom) / 2, side * end], enamel);
    for (let i = 0; i < 3; i++) {
      const lo = bottom + ((top - bottom) * i) / 3,
        hi = bottom + ((top - bottom) * (i + 1)) / 3;
      fixed.box([2.76, 0.115, 0.115], [0, hi - 0.065, side * end], enamel);
      for (const d of [-1, 1])
        fixed.beam(
          [d * 1.311, lo + 0.03, side * 1.508],
          [0, hi - 0.067, side * 1.508],
          0.052,
          malachite
        );
    }
    // Brushed cab liners, return rails and a slatted oak kick strip.
    car.rolled([0.126, 0.91, 2.39], [side * 1.027, 0.49, 0], enamel, 0.024);
    car.box([0.105, 0.164, 2.41], [side * 1.02, 2.207, 0], malachite);
    car.box([0.04, 0.58, 2.24], [side * 0.959, 0.48, 0], '#8d5533');
    for (let i = -7; i <= 7; i++)
      car.box([0.013, 0.56, 0.012], [side * 0.937, 0.48, i * 0.15], shadow);
    for (const d of [-1, 1]) {
      car.box([0.103, 2.36, 0.106], [side * 1.01, 1.18, d * 1.121], enamel);
      car.box([0.17, 0.043, 0.04], [side * 0.92, 0.885, d * 0.97], iron);
    }
    car.add(
      new THREE.CylinderGeometry(0.026, 0.026, 2.03, 10)
        .rotateX(Math.PI / 2)
        .translate(side * 0.838, 0.885, 0),
      cream
    );
    car.box([1.98, 0.13, 0.134], [0, 2.276, side * 1.156], iron);
    car.box([0.025, 0.06, 2.24], [side * 0.935, 2.16, 0], cream);
    door.box([0.052, 2.29, 0.047], [side * (HALF / 2 - 0.026), 1.155, 0], enamel);
    door.box([0.015, 2.25, 0.064], [side * (HALF / 2 - 0.028), 1.155, 0], brass);
  }
  for (let i = 0; i <= 4; i++) {
    door.beam([-0.285, 0.81 + i * 0.199, 0], [0.285, 1.06 + i * 0.199, 0], 0.018, iron);
    door.beam([-0.285, 1.06 + i * 0.199, 0], [0.285, 0.81 + i * 0.199, 0], 0.018, iron);
  }
  for (const z of [-0.42, 0.42]) {
    fixed.add(
      new THREE.CylinderGeometry(0.315, 0.315, 0.088, 20)
        .rotateX(Math.PI / 2)
        .translate(0.871, height - 0.592, z),
      shadow
    );
    fixed.add(
      new THREE.CylinderGeometry(0.238, 0.238, 0.114, 20)
        .rotateX(Math.PI / 2)
        .translate(0.871, height - 0.592, z),
      malachite
    );
    fixed.add(
      new THREE.CylinderGeometry(0.072, 0.072, 0.187, 12)
        .rotateX(Math.PI / 2)
        .translate(0.871, height - 0.592, z),
      brass
    );
    fixed.box([0.102, 0.52, 0.12], [0.871, height - 0.34, z], iron);
  }
  fixed.rolled([2.82, 0.215, 3.09], [0, height - 0.11, 0], enamel, 0.044);
  fixed.box([2.78, 0.043, 3.01], [0, height - 0.24, 0], brass);
  fixed.box([1.43, 0.14, 0.13], [0, TOP - 0.07, 1.548], iron);
  // Join level with the deck without cutting through its cast edge.
  fixed.box([1.43, 0.006, 0.093], [0, TOP - 0.003, 1.6135], iron);
  car.rolled([2.21, 0.116, 2.69], [0, -0.054, 0], rubber, 0.02);
  car.box([1.935, 0.012, 2.54], [0, 0.006, 0], iron);
  car.rolled([2.22, 0.177, 2.68], [0, 2.426, 0], enamel, 0.038);
  car.box([1.9, 0.06, 2.15], [0, 2.331, 0], cream);
  for (const z of [-0.77, 0, 0.77]) car.box([1.91, 0.036, 0.066], [0, 2.286, z], iron);
  weight.rolled([0.136, 1.16, 0.85], [1.173, 0.72, 0], iron, 0.024);
  for (let i = 0; i < 7; i++)
    weight.box([0.167, 0.079, 0.89], [1.168, 0.293 + i * 0.141, 0], i === 6 ? ochre : shadow);
  for (const z of [-0.42, 0.42]) fixed.box([0.035, height, 0.035], [1.199, height / 2, z], brass);
  for (const y of [0.406, 2.077]) {
    const h = y > 1 ? 0.418 : 0.796;
    door.rolled([HALF - 0.092, h, 0.041], [0, y, 0], enamel, 0.012);
    door.rolled([HALF - 0.2, h - 0.102, 0.062], [0, y, 0], malachite, 0.016);
  }
  door.box([HALF, 0.062, 0.073], [0, 0.802, 0], brass);
  door.box([HALF, 0.046, 0.071], [0, 1.865, 0], brass);
  return {
    frame: fixed.finish({ keepIndices: true }),
    panes: glass.finish(),
    light: lamps.finish(),
    cabin: car.finish({ keepIndices: true }),
    leaf: door.finish({ keepIndices: true }),
    balance: weight.finish({ keepIndices: true }),
  };
}

// Eight matched sliding leaves (car and landing at both ends) share a
// single draw. The only moving rigid assemblies are the car and its balance.
const structure = buildLift();
const paint = (objectSpace: 0 | 1) =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.43,
      metalness: 0.31,
    }),
    'painted',
    { objectSpace, indoorBounce: 0.85 }
  );
const fixedFinish = paint(0),
  movingFinish = paint(1);
const paneFinish = new THREE.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.16,
  roughness: 0.17,
  transparent: true,
  depthWrite: false,
  opacity: 0.135,
});
const lampFinish = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const cable = new THREE.BoxGeometry(0.024, 1, 0.024);
const cableFinish = new THREE.MeshStandardMaterial({
  color: iron,
  roughness: 0.45,
  metalness: 0.51,
});
const set = new THREE.Matrix4();
export function positionLiftDoors(
  doors: THREE.InstancedMesh,
  y: number,
  lower: number,
  upper: number
) {
  for (let i = 0; i < 8; i++) {
    const side = i & 2 ? 1 : -1;
    const slide = i & 1 ? 1 : -1;
    const landing = i < 4;
    const opens = side === 1 ? upper : lower;
    const floor = landing ? (side === 1 ? TOP : 0) : y;
    doors.setMatrixAt(
      i,
      set.makeTranslation(
        slide * (HALF / 2 + opens * (HALF + 0.006)),
        floor,
        side * (landing ? end : inner)
      )
    );
  }
  doors.instanceMatrix.needsUpdate = true;
}

export function GalleryLift() {
  const car = useRef<THREE.Mesh>(null),
    balance = useRef<THREE.Mesh>(null);
  const doors = useRef<THREE.InstancedMesh>(null),
    falls = useRef<THREE.InstancedMesh>(null);
  const reduced = useReducedMotion();
  const drill = useGameSimulationStore((state) => state.drillMetrics.active);
  const last = useRef(-1);
  useLayoutEffect(() => {
    galleryLift.reduced = reduced;
    galleryLift.drill = drill;
  }, [reduced, drill]);
  useLayoutEffect(() => {
    galleryLift.installed = true;
    // The short falls at the crown alone would produce a stale cull bound.
    if (falls.current)
      falls.current.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(0.9, height / 2, 0),
        height / 2
      );
    if (doors.current)
      doors.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5.6, 0), 6.1);
    return () => {
      galleryLift.installed = false;
      galleryLift.reset();
    };
  }, []);

  useFrame(() => {
    const { height: y, lower, upper } = galleryLift;
    if (!car.current || !doors.current || !balance.current || !falls.current) return;
    if (!galleryLift.moving && last.current === y) return;
    last.current = galleryLift.moving ? -1 : y;
    car.current.position.y = y;
    balance.current.position.y = TOP - y;
    positionLiftDoors(doors.current, y, lower, upper);
    const top = height - 0.592;
    for (let i = 0; i < 4; i++) {
      const onCar = i < 2;
      const low = onCar ? y + 2.51 : TOP - y + 1.28;
      falls.current.setMatrixAt(
        i,
        set
          .makeScale(1, top - low, 1)
          .setPosition(onCar ? 0.556 : 1.186, (top + low) / 2, (i % 2 ? 1 : -1) * 0.42)
      );
    }
    falls.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="sifter-gallery-lift" position={[LIFT_X, 0, LIFT_Z]} dispose={null}>
      <mesh
        name="lift-cast-steel"
        geometry={structure.frame}
        material={fixedFinish}
        castShadow
        receiveShadow
      />
      <mesh name="lift-glazing" geometry={structure.panes} material={paneFinish} />
      <mesh name="lift-station-lights" geometry={structure.light} material={lampFinish} />
      <mesh
        ref={car}
        name="lift-car"
        geometry={structure.cabin}
        material={movingFinish}
        castShadow
        receiveShadow
      />
      <mesh
        ref={balance}
        name="lift-balance"
        geometry={structure.balance}
        material={movingFinish}
        receiveShadow
      />
      <instancedMesh
        ref={doors}
        name="lift-gates"
        args={[structure.leaf, movingFinish, 8]}
        castShadow
        receiveShadow
      />
      <instancedMesh ref={falls} name="lift-ropes" args={[cable, cableFinish, 4]} />
    </group>
  );
}
