import { Children, isValidElement, type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { Group, Mesh, Scene, type BufferGeometry } from 'three';
import { instrumentSight } from './instrumentSight';
import { ControlRoom } from './ControlRoom';
import { createBank, ProcessScreen } from './ProcessScreen';
import { useUIStore } from '../../stores/uiStore';
import { readDisplay, type Device } from './processDisplay';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useWalkSubject } from '../../hooks/useWalkLesson';
import { expect, it } from 'vitest';
import { Box3, PerspectiveCamera, Triangle, Vector3 } from 'three';
import { buildControlRoom, roomTarget, cameraKeys } from './ControlRoom';
import { buildProcessGallery } from './OptimizedFactoryInfrastructure';
import {
  CONTROL_ROOM as room,
  GALLERY_DECK_TOP as top,
  walkGallery,
  clearGallery,
} from '../../constants/galleryLayout';
import { galleryLift as lift } from '../../stores/galleryLift';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import {
  activateAimedInteractable,
  registerWorldInteractable,
} from '../../utils/worldInteractables';
import { useRoomConsole, closeWalkSubject, inspectingOnFoot } from '../../hooks/useWalkLesson';

it('keeps the landing, glazing, mullions and console clear of the chair route', () => {
  const { body, glass, lights } = buildControlRoom();
  expect(lights.userData.lenses).toHaveLength(7);
  const box = new Box3(),
    tri = new Triangle();
  const entry = new Box3(
    new Vector3(room.door - 0.89, top + 0.001, 25.25),
    new Vector3(room.door + 0.89, top + 2.2, 25.7)
  );
  for (const rail of buildProcessGallery().rails) {
    expect(
      box
        .setFromCenterAndSize(new Vector3(...rail.position), new Vector3(...rail.scale))
        .intersectsBox(entry)
    ).toBe(false);
  }
  const offset = new Vector3(room.x, top, room.z);
  for (const geo of [body, glass]) {
    const pos = geo.attributes.position,
      index = geo.index!;
    for (let i = 0; i < index.count; i += 3) {
      tri.setFromAttributeAndIndices(pos, index.getX(i), index.getX(i + 1), index.getX(i + 2));
      tri.a.add(offset);
      tri.b.add(offset);
      tri.c.add(offset);
      if (entry.intersectsTriangle(tri)) throw Error('Door obstructed at ' + tri.a.toArray());
    }
  }
  expect(clearGallery(10.75, 26.9, 0.75)).toBe(true);
  expect(clearGallery(10.75, 28.2)).toBe(false);
  expect(clearGallery(11, 25.5)).toBe(false);
  expect(clearGallery(13.5, 27)).toBe(false);
});

it.each([SEATED_EYE, FIRST_PERSON_EYE_HEIGHT])(
  'rides up, reaches SCADA and returns at eye height %s',
  (eye) => {
    const camera = new PerspectiveCamera();
    camera.position.set(16, eye, 9.9);
    const release = registerWorldInteractable(roomTarget());
    lift.installed = true;
    lift.reduced = true;
    const ride = () => {
      lift.carry(camera, eye, 0);
      expect(lift.request()).toBe(true);
      lift.carry(camera, eye, 0.05);
    };
    try {
      ride();
      const run = [
        [16, 15.78],
        [18.5, 15.78],
        [18.5, 23.48],
        [room.door, 23.48],
        [room.door, 26.9],
        [10.75, 26.9],
      ];
      const travel = ([x, z]: number[]) => {
        walkGallery(camera.position, x - camera.position.x, z - camera.position.z);
        expect(camera.position.x).toBeCloseTo(x, 7);
        expect(camera.position.z).toBeCloseTo(z, 7);
        expect(camera.position.y).toBeCloseTo(top + eye);
      };
      run.forEach(travel);
      const aim = roomTarget().centre.sub(camera.position).normalize();
      expect(activateAimedInteractable(camera.position, aim)).toBe(true);
      expect(inspectingOnFoot()).toBe(true);
      closeWalkSubject('controlRoom');
      expect(inspectingOnFoot()).toBe(false);
      run.reverse().forEach(travel);
      ride();
      expect(camera.position.y).toBeCloseTo(eye);
      expect(lift.upstairs).toBe(false);
    } finally {
      release();
      lift.reset();
      lift.installed = false;
      lift.reduced = false;
      useRoomConsole.setState({ open: false });
    }
  }
);

it('opens the real SCADA workspace at the desk and returns input on Escape', async () => {
  const { WalkConsole } = await import('../DeferredOperationalUI');
  const Visitor = () => (useWalkSubject() === 'controlRoom' ? <WalkConsole /> : null);
  const view = render(<Visitor />);
  try {
    lift.upstairs = true;
    act(() => {
      expect(roomTarget().activate()).toBe(true);
    });
    await screen.findByRole('dialog', {}, { timeout: 10000 });
    const tags = document.getElementById('scada-tab-button-tags')!;
    fireEvent.click(tags);
    expect(tags.getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(screen.getByText('Mill CCTV · simulation')).toBeVisible());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(inspectingOnFoot()).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  } finally {
    view.unmount();
    lift.reset();
    useRoomConsole.setState({ open: false });
  }
}, 20000);

// Follow the actual JSX placements, including each yawed lower screen.
// Keep the desk, monitor shrouds and lights live as occluders.
it.each([SEATED_EYE, FIRST_PERSON_EYE_HEIGHT])(
  'can aim at every mounted screen from the free centre station at %s m',
  (eye) => {
    const { result, unmount } = renderHook(ControlRoom);
    const scene = new Scene(),
      camera = new PerspectiveCamera(),
      bank = createBank();
    const faces = new Map<Device, Mesh>();
    const old = useUIStore.getState().fpsMode,
      up = lift.upstairs;
    const release = [registerWorldInteractable(bank.instrument(camera, scene))];
    type Triple = [number, number, number];
    function mount(children: ReactNode, parent: Group | Scene) {
      Children.forEach(children, (child) => {
        if (
          !isValidElement<{
            children?: ReactNode;
            name?: string;
            device: Device;
            geometry: BufferGeometry;
            position?: Triple;
            rotation?: Triple;
            scale?: Triple;
          }>(child)
        )
          return;
        const props = child.props;
        const node =
          child.type === 'group'
            ? new Group()
            : child.type === ProcessScreen || child.type === 'mesh'
              ? new Mesh(props.geometry)
              : null;
        if (!node) return;
        if (props.position) node.position.set(...props.position);
        if (props.rotation) node.rotation.set(...props.rotation);
        if (props.scale) node.scale.set(...props.scale);
        parent.add(node);
        if (node instanceof Group) mount(props.children, node);
        else if (child.type === ProcessScreen) {
          node.name = props.name!;
          faces.set(props.device, node);
          release.push(bank.install(props.device, node));
        }
      });
    }
    try {
      mount(result.current, scene);
      scene.updateMatrixWorld();
      lift.upstairs = true;
      useUIStore.setState({ fpsMode: true });
      camera.position.set(room.x, top + eye, room.z + 1.4);
      expect([...faces.keys()].sort()).toEqual([
        'levels',
        'mills',
        'moisture',
        'packing',
        'scales',
      ]);
      const sight = instrumentSight();
      const probe = new PerspectiveCamera();
      for (const [device, face] of faces) {
        // The yoke must stay behind the panel, even along the last data row.
        const back = face.getWorldDirection(new Vector3()).negate();
        for (let row = -9; row <= 9; row++) {
          for (let col = -20; col <= 20; col++) {
            const point = face.localToWorld(new Vector3(col / 42, row / 20, 0));
            probe.position.copy(point).addScaledVector(back, -0.1);
            probe.lookAt(point);
            probe.updateMatrixWorld();
            expect(sight(probe, scene, face), device + ':' + row + ':' + col).toBe(true);
          }
        }
        camera.lookAt(face.getWorldPosition(new Vector3()));
        camera.updateMatrixWorld();
        expect(
          activateAimedInteractable(camera.position, camera.getWorldDirection(new Vector3())),
          device
        ).toBe(true);
        expect(useRoomConsole.getState().tagIds, device).toEqual(
          readDisplay(device).rows.map((r) => r.tagId)
        );
        closeWalkSubject('controlRoom');
      }
    } finally {
      for (const cleanup of release) cleanup();
      unmount();
      lift.upstairs = up;
      useUIStore.setState({ fpsMode: old });
      closeWalkSubject('controlRoom');
    }
  }
);

it.each([SEATED_EYE, FIRST_PERSON_EYE_HEIGHT])(
  'selects each camera before the desk casing at eye height %s',
  (eye) => {
    const origin = new Vector3(room.x, top + eye, room.z + 1.9);
    const releases = [roomTarget(), ...cameraKeys].map(registerWorldInteractable);
    try {
      lift.upstairs = true;
      for (const [i, key] of cameraKeys.entries()) {
        const direction = key.centre.clone().sub(origin).normalize();
        expect(activateAimedInteractable(origin, direction)).toBe(true);
        expect(useRoomConsole.getState().camera).toBe(
          ['milling', 'sifting', 'packing', 'silos'][i]
        );
        closeWalkSubject('controlRoom');
        expect(useRoomConsole.getState().camera).toBeUndefined();
      }
    } finally {
      releases.forEach((release) => release());
      lift.reset();
      closeWalkSubject('controlRoom');
    }
  }
);
