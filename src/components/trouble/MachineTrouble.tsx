import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { plantTimeScale } from '../../simulation/pace';
import { getMachineOperationalState } from '../../simulation/machineMotion';
import { useBreakdownStore, type BreakdownType } from '../../stores/breakdownStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useMaterialFlowStore } from '../../stores/materialFlowStore';
import { useProductionStore } from '../../stores/productionStore';
import { MachineType, type MachineData } from '../../types';
import { applyWorldSurface } from '../../utils/worldSurface';
import { MACHINE_MATERIALS } from '../machines/machineSurfaces';
import { clearMachineJolts, machineSway } from './machineSway';
import {
  BEARING_SMOKE,
  BELT_SMOKE,
  doorSource,
  POURS,
  pourSource,
  YARD_SMOKE,
  type DoorSource,
  type PourSource,
} from './doorPlumes';
import {
  FLOUR_DUST,
  FLOUR_FALL,
  GRAIN_DUST,
  MEAL_DUST,
  plumeSource,
  type PlumeSource,
} from './plume';
import { Plumes } from './Plumes';
import { createLensGeometry, LENS_COLOURS, LENS_PAINT, LENS_Y } from './stackLamp';
import { troubleAnchors, type TroubleAnchors } from './troubleAnchors';
import {
  COVER_SIZE,
  createCoverGeometry,
  createHatchGeometry,
  createSpillGeometry,
  createTongueGeometry,
  HATCH,
  HINGE,
  SPILL_SEAT,
} from './troubleGeometry';
import {
  createScreenPagesGeometry,
  PAGE_COLUMNS,
  PAGE_PANE,
  PAGE_ROWS,
  pageCell,
  screenPageMaterial,
} from './troubleScreens';
import {
  createTroubleRun,
  settleTrouble,
  stepTrouble,
  troubleBlink,
  troubleSeed,
  troubleShows,
  troubleSigns,
  type TroubleRun,
  type TroubleSigns,
} from './troubleState';

type Mount = RefObject<THREE.InstancedMesh | null>;

interface Case {
  readonly id: string;
  readonly type: MachineType;
  readonly at: readonly [number, number, number];
  readonly anchors: TroubleAnchors | null;
  readonly seed: number;
  readonly run: TroubleRun;
  readonly smoke: DoorSource;
  readonly pour: PourSource;
  readonly dust: PlumeSource;
  readonly fall: PlumeSource | null;
  look: TroubleSigns;
  cause: BreakdownType | null;
  /** The screen's page and the lamp also know a line that is only waiting. */
  waiting: boolean;
}

/** Shapes and paint are made on the first trouble-capable mount, and kept. */
let kit: ReturnType<typeof makeKit> | null = null;
const makeKit = () => ({
  cover: createCoverGeometry(),
  hatch: createHatchGeometry(),
  spill: createSpillGeometry(),
  tongue: createTongueGeometry(),
  lens: createLensGeometry(),
  loose: applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'spilled-stock',
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    'masonry',
    { indoorBounce: 0.85 }
  ),
});

const STOCK: Readonly<Record<TroubleAnchors['stock'], THREE.Color>> = {
  meal: new THREE.Color('#d9b26c'),
  flour: new THREE.Color('#f1ead9'),
  grain: new THREE.Color('#d2a04c'),
};

const DUST = { meal: MEAL_DUST, flour: FLOUR_DUST, grain: GRAIN_DUST } as const;

/** The lower lip of the mouth, from its middle, m. */
const LIP = 0.03 - HATCH.height / 2;

const _object = new THREE.Object3D();
const _seat = new THREE.Matrix4();
const _corner = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _facing = new THREE.Matrix4();

function readLook(entry: Case): void {
  const machines = useProductionStore.getState().machines;
  let status = 'running';
  for (let i = 0; i < machines.length; i++)
    if (machines[i].id === entry.id) {
      status = machines[i].status;
      break;
    }
  const { activeBreakdowns, workOrders } = useBreakdownStore.getState();
  let cause: BreakdownType | null = null;
  let phase = null;
  for (let i = 0; i < activeBreakdowns.length; i++)
    if (activeBreakdowns[i].machineId === entry.id) cause = activeBreakdowns[i].type;
  for (let i = 0; i < workOrders.length; i++) {
    const order = workOrders[i];
    if (order.machineId !== entry.id || order.phase === 'returned_to_service') continue;
    phase = order.phase;
    cause ??= order.cause;
  }
  entry.look = troubleSigns(status, cause, phase);
  entry.cause = cause;
}

function makeCase(machine: MachineData): Case {
  const anchors = troubleAnchors(machine.type, machine.id);
  const seed = troubleSeed(machine.id);
  const at = machine.position;
  const smoke = doorSource(BEARING_SMOKE, seed);
  const pour = pourSource(POURS[anchors?.stock ?? 'meal'], seed);
  const dust = plumeSource(DUST[anchors?.stock ?? 'meal'], seed * 0.7 + 0.2);
  const fall = anchors?.fall ? plumeSource(FLOUR_FALL, seed) : null;
  if (anchors) {
    const { at: mouth, yaw } = anchors.hatch;
    [smoke.leanX, smoke.leanZ] = anchors.lean;
    for (const plume of [smoke, dust, pour]) {
      plume.x = at[0] + mouth[0];
      plume.y = at[1] + mouth[1];
      plume.z = at[2] + mouth[2];
      plume.yaw = yaw;
    }
    // Over the lip, and down on to the heap.
    pour.y += LIP;
    pour.drop = pour.y - at[1] - anchors.spill.at[1] - 0.2;
    if (fall && anchors.fall) {
      fall.x = at[0] + anchors.fall.from[0];
      fall.y = at[1] + anchors.fall.from[1];
      fall.z = at[2] + anchors.fall.from[2];
    }
  }
  const entry: Case = {
    id: machine.id,
    type: machine.type,
    at: [at[0], at[1], at[2]],
    anchors,
    seed,
    run: createTroubleRun(),
    smoke,
    pour,
    dust,
    fall,
    look: troubleSigns(machine.status),
    cause: null,
    waiting: false,
  };
  readLook(entry);
  // Found in trouble, it is already well into it: nothing starts because somebody looked.
  settleTrouble(entry.run, entry.look);
  return entry;
}

/** Point a plume at its machine's run. */
function feedPlume(plume: PlumeSource, run: TroubleRun, strength: number, dust: boolean) {
  plume.time = run.time;
  plume.strength = strength;
  plume.from = dust ? run.dustFrom : run.smokeFrom;
  plume.to = dust ? run.dustTo : run.smokeTo;
}

export interface MachineTroubleProps {
  readonly machines: readonly MachineData[];
  /** The lamps' seats, one per machine in the same order. */
  readonly seats: Mount;
  readonly mills: Mount;
  readonly sifters: Mount;
  readonly packers: Mount;
  /** The machine whose casing is open for inspection: its signs come off with it. */
  readonly inspectionId: string | null;
}

/**
 * TROUBLE YOU CAN SEE (B5): what a faulty machine does and shows.
 *
 * It shakes, smokes, sheds its cover and spills its stock; its stack lamp and
 * its own screen change; and all of it clears as the repair goes on. One owner
 * for every machine, so any number in trouble cost the same handful of draws
 * (the opening, the cover, the spill, the running stock, the plumes and the
 * screen pages), and none of those is drawn while the line runs well.
 */
export function MachineTrouble({
  machines,
  seats,
  mills,
  sifters,
  packers,
  inspectionId,
}: MachineTroubleProps) {
  const still = useReducedMotion();
  const kept = useRef(new Map<string, Case>());
  const cases = useMemo(
    () =>
      machines.map((machine) => {
        const old = kept.current.get(machine.id);
        if (
          old &&
          old.at[0] === machine.position[0] &&
          old.at[1] === machine.position[1] &&
          old.at[2] === machine.position[2]
        )
          return old;
        const made = makeCase(machine);
        kept.current.set(machine.id, made);
        return made;
      }),
    [machines]
  );
  const sources = useMemo(
    () =>
      cases.flatMap(({ smoke, pour, dust, fall }) =>
        fall ? [smoke, pour, dust, fall] : [smoke, pour, dust]
      ),
    [cases]
  );
  const { cover, hatch, spill, tongue, lens, loose } = (kit ??= makeKit());
  const screens = useMemo(() => {
    const slots: { entry: Case; mount: Mount; index: number }[] = [];
    for (const [type, mount] of [
      [MachineType.ROLLER_MILL, mills],
      [MachineType.PLANSIFTER, sifters],
      [MachineType.PACKER, packers],
    ] as const)
      cases
        .filter((entry) => entry.type === type)
        .forEach((entry, index) => slots.push({ entry, mount, index }));
    return slots;
  }, [cases, mills, sifters, packers]);
  const pages = useMemo(() => createScreenPagesGeometry(screens.length), [screens.length]);
  useEffect(() => () => pages.dispose(), [pages]);
  useEffect(() => clearMachineJolts, []);

  const hatchRef = useRef<THREE.InstancedMesh>(null);
  const coverRef = useRef<THREE.InstancedMesh>(null);
  const spillRef = useRef<THREE.InstancedMesh>(null);
  const tongueRef = useRef<THREE.InstancedMesh>(null);
  const lensRef = useRef<THREE.InstancedMesh>(null);
  const pagesRef = useRef<THREE.Mesh>(null);
  const waitBeat = useRef(0);
  /** A held plant holds its signs lit: a lamp must not stop on its dark beat. */
  const steady = useRef(false);
  const lampState = useRef({ seats: -1, shown: new Int8Array(0) });

  // Before the machines write their poses (-1), so a jolt shows in the frame it belongs to.
  useFrame((_, delta) => {
    const held = plantTimeScale(useGameSimulationStore.getState().gameSpeed) <= 0;
    steady.current = held || still;
    const buffers =
      waitBeat.current++ % 12 === 0 ? useMaterialFlowStore.getState().machineBuffers : null;
    for (let i = 0; i < cases.length; i++) {
      const entry = cases[i];
      const before = entry.look;
      readLook(entry);
      const { run, look } = entry;
      // While the plant is held nothing can grow, so a change is shown whole.
      if (held && look !== before) settleTrouble(run, look);
      else stepTrouble(run, look, held ? 0 : delta, entry.seed, still);
      const sway = machineSway(entry.id);
      sway.joltX = run.joltX;
      sway.joltY = run.joltY;
      sway.joltZ = run.joltZ;
      if (buffers) {
        const state = getMachineOperationalState('running', buffers.get(entry.id));
        entry.waiting = state === 'blocked' || state === 'starved';
      }
    }
  }, -2);

  // After them, so that everything fixed to a casing rides on this frame's pose.
  useFrame(() => {
    let mouths = 0;
    let covers = 0;
    let spills = 0;
    let tongues = 0;
    for (let i = 0; i < cases.length; i++) {
      const { id, anchors, run, look, at, smoke, pour, dust, fall, cause } = cases[i];
      const open = id === inspectionId;
      const busy = !open && !!anchors;
      smoke.style =
        anchors?.stock === 'grain'
          ? YARD_SMOKE
          : cause === 'overheating'
            ? BEARING_SMOKE
            : BELT_SMOKE;
      feedPlume(smoke, run, busy ? run.smoke : 0, false);
      pour.time = run.time;
      pour.strength = 0;
      feedPlume(dust, run, busy ? run.dust : 0, true);
      // Flour falls through the deck whenever the sifter is losing it.
      if (fall) feedPlume(fall, run, busy ? run.dust : 0, true);
      if (!busy || (!troubleShows(look) && run.spill <= 0)) continue;
      const sway = machineSway(id);
      const { hatch: mouth, spill: floor } = anchors;
      const reach = floor.radius * Math.sqrt(Math.min(1, run.spill));
      if (reach > 0.05 && spillRef.current) {
        _object.rotation.set(0, cases[i].seed * 6.28, 0);
        _object.position.set(
          at[0] + floor.at[0],
          at[1] + floor.at[1] + SPILL_SEAT * reach,
          at[2] + floor.at[2]
        );
        _object.scale.set(reach, reach, reach);
        _object.updateMatrix();
        spillRef.current.setMatrixAt(spills, _object.matrix);
        spillRef.current.setColorAt(spills++, STOCK[anchors.stock]);
        if (anchors.fall) {
          const wide = anchors.fall.radius * Math.sqrt(Math.min(1, run.spill * 1.3));
          _object.position.set(
            at[0] + anchors.fall.from[0],
            at[1] + anchors.fall.floor + SPILL_SEAT * wide * 0.7,
            at[2] + anchors.fall.from[2]
          );
          _object.scale.set(wide, wide * 0.7, wide);
          _object.updateMatrix();
          spillRef.current.setMatrixAt(spills, _object.matrix);
          spillRef.current.setColorAt(spills++, STOCK[anchors.stock]);
        }
      }
      if (look.cover === 'shut') continue;
      const mx = at[0] + mouth.at[0] + sway.x;
      const my = at[1] + mouth.at[1] + sway.y;
      const mz = at[2] + mouth.at[2] + sway.z;
      const c = Math.cos(mouth.yaw);
      const s = Math.sin(mouth.yaw);
      _object.scale.setScalar(1);
      _object.rotation.order = 'YXZ';
      _object.position.set(mx, my, mz);
      _object.rotation.set(0, mouth.yaw, 0);
      _object.updateMatrix();
      hatchRef.current?.setMatrixAt(mouths++, _object.matrix);
      if (look.cover === 'off') {
        // Taken down for the repair, and stood against the casing beside the opening.
        const aside = HATCH.width / 2 + COVER_SIZE[0] * 0.62 + HINGE[0];
        _object.position.set(
          mx + aside * c + 0.02 * s,
          at[1] + floor.at[1] + COVER_SIZE[1] / 2 + HINGE[1] - 0.012,
          mz - aside * s + 0.02 * c
        );
        _object.rotation.set(-0.16, mouth.yaw, 0);
      } else {
        _object.position.set(
          mx + HINGE[0] * c + 0.034 * s,
          my + HINGE[1],
          mz - HINGE[0] * s + 0.034 * c
        );
        // Upright about its hinges, a degree down on the free side.
        _object.rotation.set(0, mouth.yaw - run.swing, -0.02 * run.lean);
      }
      _object.updateMatrix();
      coverRef.current?.setMatrixAt(covers++, _object.matrix);
      if (look.cover !== 'off' && run.spill > 0.25) {
        const lip = my + LIP;
        const foot = at[1] + floor.at[1] + 0.16 * reach;
        _object.position.set(mx + 0.02 * s, lip, mz + 0.02 * c);
        _object.rotation.set(0, mouth.yaw, 0);
        const flow = Math.min(1, run.spill);
        // Never the same width twice, as long as it runs.
        const waver = 1 + 0.05 * Math.sin(run.time * 11) + 0.04 * Math.sin(run.time * 17.3);
        _object.scale.set((0.6 + 0.5 * flow) * waver, Math.max(0.05, lip - foot), 1.5);
        pour.strength = flow;
        _object.updateMatrix();
        tongueRef.current?.setMatrixAt(tongues, _object.matrix);
        tongueRef.current?.setColorAt(tongues++, STOCK[anchors.stock]);
      }
    }
    _object.rotation.order = 'XYZ';
    finish(hatchRef.current, mouths);
    finish(coverRef.current, covers);
    finish(spillRef.current, spills, true);
    finish(tongueRef.current, tongues, true);
    lightLamps();
    turnPages();
  }, -0.5);

  function lightLamps() {
    const lenses = lensRef.current;
    const seat = seats.current;
    if (!lenses || !seat) return;
    const state = lampState.current;
    if (state.shown.length !== cases.length) {
      state.shown = lampsUnlit(cases.length);
      state.seats = -1;
    }
    let turned = false;
    for (let i = 0; i < cases.length; i++) {
      const { look, waiting, run, seed } = cases[i];
      const lamp = LENS_COLOURS.indexOf(look.lamp === 'green' && waiting ? 'amber' : look.lamp);
      const lit = look.flash && !steady.current && !troubleBlink(run.time, seed) ? -1 : lamp;
      if (state.shown[i] === lit) continue;
      state.shown[i] = lit;
      turned = true;
      for (let k = 0; k < 3; k++)
        lenses.setColorAt(i * 3 + k, LENS_PAINT[LENS_COLOURS[k]][k === lit ? 'on' : 'off']);
    }
    if (turned && lenses.instanceColor) lenses.instanceColor.needsUpdate = true;
    // The poles are the machines' own to move, hide and seat; the lenses follow them.
    if (seat.instanceMatrix.version === state.seats) return;
    state.seats = seat.instanceMatrix.version;
    for (let i = 0; i < cases.length; i++) {
      seat.getMatrixAt(i, _seat);
      const e = _seat.elements;
      const there = e[0] !== 0 && e[5] !== 0 ? 1 : 0;
      for (let k = 0; k < 3; k++) {
        _object.position.set(e[12], e[13] + LENS_Y[k], e[14]);
        _object.rotation.set(0, 0, 0);
        _object.scale.setScalar(there);
        _object.updateMatrix();
        lenses.setMatrixAt(i * 3 + k, _object.matrix);
      }
    }
    lenses.instanceMatrix.needsUpdate = true;
  }

  function turnPages() {
    const sheet = pagesRef.current;
    if (!sheet) return;
    const position = pages.attributes.position as THREE.BufferAttribute;
    const normal = pages.attributes.normal as THREE.BufferAttribute;
    const uv = pages.attributes.uv as THREE.BufferAttribute;
    let quads = 0;
    for (let i = 0; i < screens.length; i++) {
      const { entry, mount, index } = screens[i];
      const { look, run, seed, waiting, id } = entry;
      if (id === inspectionId) continue;
      const page = look.page === 'process' && waiting ? 'stopped' : look.page;
      const cell = pageCell(page, !look.flash || steady.current || troubleBlink(run.time, seed));
      const batch = mount.current;
      if (!cell || !batch || !batch.visible || index >= batch.count) continue;
      batch.getMatrixAt(index, _facing);
      if (_facing.elements[0] === 0) continue;
      _normal.setFromMatrixColumn(_facing, 2).normalize();
      for (let k = 0; k < 4; k++) {
        const right = k === 1 || k === 2 ? 1 : 0;
        const high = k > 1 ? 1 : 0;
        _corner
          .set((right * 2 - 1) * PAGE_PANE.halfW, (high * 2 - 1) * PAGE_PANE.halfH, PAGE_PANE.z)
          .applyMatrix4(_facing);
        const n = quads * 4 + k;
        position.setXYZ(n, _corner.x, _corner.y, _corner.z);
        normal.setXYZ(n, _normal.x, _normal.y, _normal.z);
        uv.setXY(n, (cell[0] + right) / PAGE_COLUMNS, (cell[1] + high) / PAGE_ROWS);
      }
      quads++;
    }
    sheet.visible = quads > 0;
    pages.setDrawRange(0, quads * 6);
    if (quads === 0) return;
    position.needsUpdate = normal.needsUpdate = uv.needsUpdate = true;
    screenPageMaterial().emissiveIntensity = MACHINE_MATERIALS.screen.emissiveIntensity;
  }

  const count = Math.max(1, cases.length);
  useLayoutEffect(() => {
    // Made with the meshes: colour added at the first spill would need a new program then.
    for (const mesh of [spillRef.current, tongueRef.current]) mesh?.setColorAt(0, STOCK.meal);
  }, [count]);
  return (
    <group name="machine-trouble" dispose={null}>
      <instancedMesh
        name="machine-status-lenses"
        ref={lensRef}
        args={[lens, MACHINE_MATERIALS.beacon, count * 3]}
        frustumCulled={false}
      />
      <instancedMesh
        name="trouble-hatches"
        ref={hatchRef}
        args={[hatch, MACHINE_MATERIALS.packerGuardPost, count]}
        visible={false}
        frustumCulled={false}
        receiveShadow
        raycast={() => null}
      />
      <instancedMesh
        name="trouble-covers"
        ref={coverRef}
        args={[cover, MACHINE_MATERIALS.packerGuardPost, count]}
        visible={false}
        frustumCulled={false}
        castShadow
        receiveShadow
        raycast={() => null}
      />
      <instancedMesh
        name="trouble-spills"
        ref={spillRef}
        args={[spill, loose, count * 2]}
        visible={false}
        frustumCulled={false}
        receiveShadow
        raycast={() => null}
      />
      <instancedMesh
        name="trouble-tongues"
        ref={tongueRef}
        args={[tongue, loose, count]}
        visible={false}
        frustumCulled={false}
        receiveShadow
        raycast={() => null}
      />
      <mesh
        name="trouble-screens"
        ref={pagesRef}
        geometry={pages}
        material={screenPageMaterial()}
        visible={false}
        frustumCulled={false}
        raycast={() => null}
      />
      <Plumes name="trouble-plumes" sources={sources} capacity={620} />
    </group>
  );
}

/** No lens shows anything yet: -2 is neither a colour nor the dark between blinks. */
const lampsUnlit = (machines: number) => new Int8Array(machines).fill(-2);

function finish(mesh: THREE.InstancedMesh | null, count: number, coloured = false): void {
  if (!mesh) return;
  mesh.count = count;
  mesh.visible = count > 0;
  if (count === 0) return;
  mesh.instanceMatrix.needsUpdate = true;
  if (coloured && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
