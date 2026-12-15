import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useUIStore } from '../../stores/uiStore';
import type { MachineData } from '../../types';
import { ProcessScreen } from '../infrastructure/ProcessScreen';
import type { MachineDevice } from '../infrastructure/processDisplay';

type Mount = RefObject<THREE.InstancedMesh | null>;
type Roster = readonly Pick<MachineData, 'id'>[];
interface Panels {
  machines: { mills: Roster; packers: Roster; sifters: Roster };
  mills: Mount;
  packers: Mount;
  sifters: Mount;
}

// The instances are unit boxes. Keep their rounded black rim and seat a
// single pane 1.8 to 2.4 mm ahead of the front, including on a moving sifter.
const pane = new THREE.PlaneGeometry(0.94, 0.92).translate(0, 0, 0.55);

export function instrumentMounts({ machines, mills, packers, sifters }: Panels) {
  const slots = [
    ...machines.mills.map(({ id }, index) => ({
      device: `mill:${id}` as const,
      index,
      ref: mills,
    })),
    ...machines.packers.map(({ id }, index) => ({
      device: `packer:${id}` as const,
      index,
      ref: packers,
    })),
    ...machines.sifters.map(({ id }, index) => ({
      device: `sifter:${id}` as const,
      index,
      ref: sifters,
    })),
  ];
  const transform = new THREE.Matrix4();
  const normal = new THREE.Vector3();
  const toEye = new THREE.Vector3();
  return (eye: THREE.Vector3, current: MachineDevice | null, result: THREE.Matrix4) => {
    let nearest = Infinity;
    let selected: MachineDevice | null = null;
    for (const { device, ref, index } of slots) {
      const batch = ref.current;
      if (!batch?.visible || index >= batch.count) continue;
      batch.getMatrixAt(index, transform);
      transform.premultiply(batch.matrix);
      toEye.setFromMatrixPosition(transform).sub(eye);
      const distance = toEye.lengthSq();
      // Wake on approach, not on aim. Glancing away or the screen itself
      // swinging across the threshold must not cycle textures and materials.
      if (distance > (current === device ? 4.25 ** 2 : 3.75 ** 2) || distance >= nearest) continue;
      normal.setFromMatrixColumn(transform, 2);
      if (toEye.dot(normal) >= -0.55 * normal.lengthSq()) continue;
      selected = device;
      nearest = distance;
      result.copy(transform);
    }
    return selected;
  };
}

// A seated visitor can be 0.53 m from the roll guard. Return close focus
// before the lift or bus snapshots the lens, not in a later React commit.
export function instrumentFocus(camera: THREE.Camera) {
  let previous: number | null = null;
  return (close: boolean) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    if (close) {
      if (camera.near <= 0.24) return;
      previous = camera.near;
      camera.near = 0.24;
    } else {
      if (previous === null) return;
      const restore = previous;
      previous = null;
      if (camera.near !== 0.24) return;
      camera.near = restore;
    }
    camera.updateProjectionMatrix();
  };
}

function NearInstrument({ machines, mills, packers, sifters }: Panels) {
  const camera = useThree((s) => s.camera);
  const frame = useRef<THREE.Group>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  const locate = useMemo(
    () => instrumentMounts({ machines, mills, packers, sifters }),
    [machines, mills, packers, sifters]
  );
  const [device, setDevice] = useState<MachineDevice | null>(null);
  const pending = useRef<MachineDevice | null>(null);
  const focus = useMemo(() => instrumentFocus(camera), [camera]);
  useLayoutEffect(() => () => focus(false), [focus]);
  useFrame(() => {
    const mount = frame.current;
    if (!mount?.parent) return focus(false);
    mount.parent.worldToLocal(camera.getWorldPosition(eye));
    const next = locate(eye, pending.current, mount.matrix);
    focus(next !== null);
    if (next !== pending.current) {
      pending.current = next;
      setDevice(next);
    }
    // Never show the previous unit's numbers at the new station.
    mount.visible = next !== null && device === next;
    if (mount.visible) mount.updateMatrixWorld(true);
  }, -0.5); // after the case (-1), before the console bank reads the glass (0)

  return (
    <group ref={frame} matrixAutoUpdate={false}>
      {device && <ProcessScreen name={'local-' + device} device={device} geometry={pane} />}
    </group>
  );
}

export function MachineInstrument(props: Panels) {
  const walking = useUIStore((s) => s.fpsMode);
  return walking ? <NearInstrument {...props} /> : null;
}
