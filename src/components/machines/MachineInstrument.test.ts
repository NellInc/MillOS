import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SITE_LAYOUT, PROCESS_MACHINE_INSTALL_SCALE } from '../../constants/siteLayout';
import { getLocale, setLocale } from '../../i18n';
import { SCADAService } from '../../scada/SCADAService';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { SEATED_EYE } from '../../stores/wheelchairMode';
import { galleryLift } from '../../stores/galleryLift';
import { LIFT_X, LIFT_Z } from '../../constants/galleryLayout';
import { FIRST_PERSON_EYE_HEIGHT } from '../../utils/cameraNavigation';
import { instrumentSight } from '../infrastructure/instrumentSight';
import { readDisplay } from '../infrastructure/processDisplay';
import { MACHINE_FINISH_GEOMETRY, MILL_CONTROL_FACE } from './machineFinishGeometry';
import { instrumentFocus, instrumentMounts } from './MachineInstrument';

function batch(count: number) {
  const current = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial(),
    count
  );
  return { current };
}

describe('local instrument glass', () => {
  it('returns the original near plane before the gallery takes the lens in the same frame', () => {
    const camera = new THREE.PerspectiveCamera(75, 1, 0.8, 960);
    const before = camera.projectionMatrix.clone();
    const focus = instrumentFocus(camera);
    const { installed, reduced } = galleryLift;
    try {
      galleryLift.installed = galleryLift.reduced = true;
      focus(true);
      focus(true);
      expect(camera.near).toBe(0.24);
      camera.position.set(LIFT_X, SEATED_EYE, LIFT_Z - 2.94);
      focus(false);
      galleryLift.carry(camera, SEATED_EYE, 0.1);
      expect(galleryLift.request()).toBe(true);
      galleryLift.carry(camera, SEATED_EYE, 0.1);
      expect(galleryLift.upstairs).toBe(true);
      focus(true);
      focus(false);
      expect(camera.near).toBe(0.16);
      galleryLift.reset();
      expect(camera.near).toBe(0.8);
      expect(camera.projectionMatrix).toEqual(before);
    } finally {
      galleryLift.reset();
      galleryLift.installed = installed;
      galleryLift.reduced = reduced;
    }
  });

  it('keeps a moving screen on its own unit, drops hidden units and never shows a back face', () => {
    const sifters = batch(2);
    const machines = { mills: [], packers: [], sifters: [{ id: 'sifter-a' }, { id: 'sifter-b' }] };
    const find = instrumentMounts({ machines, sifters, mills: batch(0), packers: batch(0) });
    const eye = new THREE.Vector3(0, 0, 4);
    const result = new THREE.Matrix4();
    const moved = new THREE.Matrix4().makeTranslation(0.05, 0, 0.5);
    sifters.current.setMatrixAt(0, new THREE.Matrix4().makeTranslation(12, 0, 0));
    expect(find(eye, null, result)).toBeNull();
    sifters.current.setMatrixAt(1, moved);
    const id = find(eye, null, result);
    expect(id).toBe('sifter:sifter-b');
    expect(result.elements[12]).toBeCloseTo(0.05);
    sifters.current.setMatrixAt(1, moved.identity());
    expect(find(eye, id, result)).toBe(id);
    expect(result.equals(moved)).toBe(true);
    expect(find(eye.setZ(4.26), id, result)).toBeNull();
    expect(find(eye.setZ(-1), id, result)).toBeNull();
    sifters.current.visible = false;
    expect(find(eye.setZ(1), id, result)).toBeNull();
    sifters.current.visible = true;
    sifters.current.setMatrixAt(1, moved.makeScale(0, 0, 0));
    expect(find(eye, id, result)).toBeNull();
  });

  it.each([FIRST_PERSON_EYE_HEIGHT, SEATED_EYE])(
    'reads through the actual sloping bezel at %s m without reading through steel',
    (height) => {
      const mills = batch(1);
      const install = PROCESS_MACHINE_INSTALL_SCALE.rollerMill;
      const face = MILL_CONTROL_FACE;
      const matrix = new THREE.Matrix4().makeRotationX(face.rotationX);
      matrix.scale(new THREE.Vector3(0.78, 0.52, 0.09).multiplyScalar(install));
      matrix.setPosition(new THREE.Vector3(...face.position).multiplyScalar(install));
      mills.current.setMatrixAt(0, matrix);
      const find = instrumentMounts({
        machines: { mills: [{ id: 'rm-101' }], sifters: [], packers: [] },
        mills,
        packers: batch(0),
        sifters: batch(0),
      });
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(75, 1, 0.24, 960);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.92).translate(0, 0, 0.55));
      glass.matrixAutoUpdate = false;
      const seen = instrumentSight();
      scene.add(mills.current, glass);
      for (const part of [
        MACHINE_FINISH_GEOMETRY.millGuard,
        MACHINE_FINISH_GEOMETRY.millHardware,
      ]) {
        const mesh = new THREE.Mesh(part);
        mesh.scale.setScalar(install);
        scene.add(mesh);
      }
      camera.position.set(0, height, 2.4);
      expect(find(camera.position, null, glass.matrix)).toBe('mill:rm-101');
      scene.updateMatrixWorld(true);
      camera.lookAt(glass.localToWorld(new THREE.Vector3(0, 0, 0.55)));
      expect(seen(camera, scene, glass)).toBe(true);
      const cover = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1, 0.1));
      cover.position.set(0, height, 2.05);
      scene.add(cover);
      scene.updateMatrixWorld(true);
      expect(seen(camera, scene, glass)).toBe(false);
    }
  );

  it('reads the same transmitters as the aisle panels at all ten stations, through stop and disconnect', async () => {
    const service = new SCADAService({ mode: 'simulation', connection: { type: 'simulation' } });
    const graphics = useGraphicsStore.getState();
    const game = useGameSimulationStore.getState();
    const locale = getLocale();
    try {
      graphics.setSCADAEnabled(true);
      useGameSimulationStore.setState({
        gameSpeed: 1,
        emergencyActive: false,
        preEmergencyMachineStatuses: new Map(),
      });
      service.updateOperationalValues({ 'RM101.FT001.PV': 4.75, 'PACKER_1.FT001.PV': 2.51 });
      await service.start();
      const { rollerMills, packers, sifters } = SITE_LAYOUT.machines;
      rollerMills.forEach(({ id }, index) => {
        const local = readDisplay(`mill:${id}`, service);
        expect(local.rows[0].value).toBe(readDisplay('mills', service).rows[index].value);
        expect(local.rows[1].value).toBe(readDisplay('drives', service).rows[index].value);
        expect(local.rows[2].value).toMatch(/ °C$/);
      });
      packers.forEach(({ id }, index) => {
        const local = readDisplay(`packer:${id}`, service);
        expect(local.rows[0].value).toBe(readDisplay('packing', service).rows[index].value);
        expect(local.rows[1].value).toBe(readDisplay('scales', service).rows[index].value);
        expect(local.rows[2].value).toMatch(/ bar$/);
      });
      for (const { id } of sifters)
        expect(readDisplay(`sifter:${id}`, service).rows[0].value).toMatch(/ mm$/);
      expect(readDisplay('packer:packer-0', service).rows[0].value).toBe('2.51 t/h');
      useGameSimulationStore.setState({ emergencyActive: true });
      expect(readDisplay('packer:packer-0', service).rows[1].value).toBe('No bag');
      expect(readDisplay('mill:rm-101', service).rows[1].value).toBe('Stopped');
      setLocale('pt-BR');
      expect(readDisplay('mill:rm-101', service).rows[0]).toMatchObject({
        label: 'Vazão média',
        value: '4,75 t/h',
      });
      await service.setMode('disconnected');
      for (const device of ['mill:rm-101', 'packer:packer-0'] as const) {
        const disconnected = readDisplay(device, service);
        expect(disconnected.source).toBe('Sem conexão');
        expect(disconnected.rows.map((row) => row.value)).toEqual([
          'Sem sinal',
          'Sem sinal',
          'Sem sinal',
        ]);
      }
    } finally {
      await service.stop();
      setLocale(locale);
      useGraphicsStore.setState(graphics, true);
      useGameSimulationStore.setState(game, true);
    }
  });
});
