import { expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Mesh, PlaneGeometry, Scene, PerspectiveCamera, Vector3, Box3 } from 'three';
import { createBank } from './ProcessScreen';
import { readDisplay } from './processDisplay';
import { MILL_TAGS } from '../../scada/tagDatabase';
import { useUIStore } from '../../stores/uiStore';
import { galleryLift } from '../../stores/galleryLift';
import { useRoomConsole, closeWalkSubject } from '../../hooks/useWalkLesson';
import {
  registerWorldInteractable,
  activateAimedInteractable,
} from '../../utils/worldInteractables';
import { SCADAPanel } from '../SCADAPanel';

it('aims straight through the desk envelope at the actual visible instrument, even between readout refreshes', () => {
  const camera = new PerspectiveCamera(),
    scene = new Scene(),
    bank = createBank();
  const old = useUIStore.getState().fpsMode,
    up = galleryLift.upstairs;
  const release = registerWorldInteractable(bank.instrument(camera, scene));
  const fallback = vi.fn(() => true);
  const cleanup = registerWorldInteractable({
    id: 'desk',
    prompt: 'controlRoom',
    radius: 1,
    centre: new Vector3(),
    reach: 2.35,
    casing: new Box3(new Vector3(-1, -1, -2), new Vector3(1, 1, -1)),
    activate: fallback,
  });
  const face = new Mesh(new PlaneGeometry(0.7, 0.44));
  face.name = 'control-room-upper-1';
  face.position.z = -2.9;
  scene.add(face);
  scene.updateMatrixWorld();
  const activate = () =>
    activateAimedInteractable(camera.position, camera.getWorldDirection(new Vector3()));
  try {
    useUIStore.setState({ fpsMode: true });
    galleryLift.upstairs = true;
    for (const device of [
      'mills',
      'levels',
      'moisture',
      'scales',
      'packing',
      'drives',
      'pressure',
      'dispatch',
      'mill:rm-101',
      'sifter:sifter-a',
      'packer:packer-1',
    ] as const) {
      const uninstall = bank.install(device, face);
      try {
        expect(activate()).toBe(true);
        const ids = useRoomConsole.getState().tagIds!;
        expect(ids).toEqual(readDisplay(device).rows.map((row) => row.tagId));
        expect(ids.length).toBeGreaterThan(0);
        for (const id of ids) expect(MILL_TAGS.some((tag) => tag.id === id)).toBe(true);
        expect(fallback).not.toHaveBeenCalled();
        closeWalkSubject('controlRoom');
      } finally {
        uninstall();
      }
    }
    const uninstall = bank.install('levels', face);
    try {
      bank.step(camera, scene, 0.5);
      face.visible = false;
      expect(activate()).toBe(true);
      expect(fallback).toHaveBeenCalledOnce();
      expect(useRoomConsole.getState().open).toBe(false);
    } finally {
      uninstall();
    }
  } finally {
    release();
    cleanup();
    face.geometry.dispose();
    galleryLift.upstairs = up;
    useUIStore.setState({ fpsMode: old });
    closeWalkSubject('controlRoom');
  }
});

it('opens the live feed tags together with the corresponding speed controls, and allows changing filters', async () => {
  const view = render(<SCADAPanel isOpen onClose={() => {}} instrumentTags={['RM101.FT001.PV']} />);
  try {
    expect(await screen.findByText('RM101.FT001.PV')).toBeTruthy();
    expect(screen.getByText('RM101.ST001.SP')).toBeTruthy();
    expect(screen.queryByText('RM102.FT001.PV')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText('RM101.TT001.PV')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'This screen' }));
    expect(screen.queryByText('RM101.TT001.PV')).toBeNull();
  } finally {
    view.unmount();
  }
});
