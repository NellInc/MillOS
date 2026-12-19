import { describe, expect, it } from 'vitest';
import {
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
} from 'three';
import { instrumentSight } from './instrumentSight';
import { getLocale, setLocale } from '../../i18n';
import { SCADAService, peekSCADAService } from '../../scada/SCADAService';
import { OPERATION_TAG_IDS } from '../../scada/tagDatabase';
import { useGameSimulationStore as game } from '../../stores/gameSimulationStore';
import { useGraphicsStore as graphics } from '../../stores/graphicsStore';
import { useProductionStore as production } from '../../stores/productionStore';
import { MachineType, type MachineData } from '../../types';
import { readDisplay, validReading } from './processDisplay';

describe('shop floor SCADA displays', () => {
  it('distinguishes the actual hybrid adapter from the configured mode through a stop and reconnect', async () => {
    const service = new SCADAService({ mode: 'hybrid', connection: { type: 'simulation' } });
    const saved = game.getState();
    try {
      await service.start();
      game.setState({ emergencyActive: true });
      const screen = readDisplay('packing', service);
      expect(screen.source).toBe('Simulation');
      expect(screen.state).toBe('Line stopped');
      expect(screen.title).toContain('average');
      expect(readDisplay('scales', service).rows.some((row) => row.value.includes('kg'))).toBe(
        false
      );
      await service.setMode('disconnected');
      expect(readDisplay('packing', service).source).toBe('Offline');
      await service.setMode('simulation');
      expect(readDisplay('mills', service).state).toBe('Line stopped');
    } finally {
      game.setState(saved, true);
      await service.stop();
    }
  });

  it('annunciates standing alarms on their own screen without replacing a stop', async () => {
    const service = new SCADAService({ mode: 'simulation', connection: { type: 'simulation' } });
    const saved = game.getState();
    const alarm = {
      id: 'bearing',
      tagId: 'RM101.TT001.PV',
      tagName: 'Bearing',
      type: 'HIHI',
      state: 'UNACK',
      priority: 'HIGH',
      value: 90,
      threshold: 80,
      timestamp: 1,
    } as const;
    try {
      await service.start();
      game.setState({
        gameSpeed: 1,
        emergencyActive: false,
        preEmergencyMachineStatuses: new Map(),
      });
      const display = readDisplay('mill:rm-101', service, [alarm]);
      expect(display.state).toContain('Alarm · Bearing HIHI');
      expect(display.tone).toBe('fault');
      expect(display.rows[2].tone).toBe('fault');
      expect(readDisplay('mill:rm-102', service, [alarm]).state).not.toContain('HIHI');
      expect(readDisplay('mill:rm-101', service, [{ ...alarm, state: 'ACKED' }]).state).toContain(
        'Ack · Bearing'
      );
      expect(
        readDisplay('mill:rm-101', service, [{ ...alarm, state: 'RTN_UNACK' }]).state
      ).not.toContain('HIHI');
      expect(
        readDisplay('mill:rm-101', service, [{ ...alarm, disposition: 'SHELVED' }]).state
      ).not.toContain('HIHI');
      game.setState({ emergencyActive: true });
      expect(readDisplay('mill:rm-101', service, [alarm]).state).toBe('Line stopped');
    } finally {
      game.setState(saved, true);
      await service.stop();
    }
  });

  it('cannot run a service or certify a weight with no readings', () => {
    expect(peekSCADAService()).toBeNull();
    for (const device of [
      'scales',
      'pressure',
      'mills',
      'levels',
      'drives',
      'sifter:sifter-c',
      'packing',
      'dispatch',
      'moisture',
    ] as const) {
      const screen = readDisplay(device);
      expect(screen.source).toBe('Offline');
      expect(screen.rows.length).toBeGreaterThan(0);
      for (const row of screen.rows) expect(row.value).toBe('No signal');
    }
    expect(peekSCADAService()).toBeNull();
  });

  it('only magnifies a visible front face on an unobstructed short sightline', () => {
    const camera = new PerspectiveCamera();
    const scene = new Scene();
    const cabinet = new Group();
    const face = new Mesh(new PlaneGeometry(0.32, 0.2), new MeshStandardMaterial());
    cabinet.position.set(8, 10.13, 16);
    cabinet.rotation.y = 0.4;
    const barrier = new Mesh(
      new PlaneGeometry(2, 2, 20, 20),
      new MeshStandardMaterial({ side: DoubleSide })
    );
    barrier.position.z = 0.5;
    cabinet.add(face, barrier);
    scene.add(cabinet);
    const sight = instrumentSight();
    const seen = () => {
      scene.updateMatrixWorld();
      return sight(camera, scene, face);
    };
    const view = (z: number, y: number) => {
      camera.position.set(0, y, z);
      cabinet.localToWorld(camera.position);
      camera.lookAt(cabinet.position);
    };
    view(1.25, -0.06);
    expect(seen()).toBe(false);
    barrier.visible = false;
    expect(seen()).toBe(true);
    view(1.25, 0.42);
    expect(seen()).toBe(true);
    cabinet.visible = false;
    expect(seen()).toBe(false);
    cabinet.visible = true;
    view(-1, 0);
    expect(seen()).toBe(false);
    view(2.3, 0);
    expect(seen()).toBe(false);
    view(1.25, 0.42);
    barrier.visible = true;
    barrier.geometry.translate(4, 0, 0);
    expect(seen()).toBe(true);
    barrier.geometry.translate(-4, 0, 0);
    expect(seen()).toBe(false);
    barrier.geometry.setDrawRange(0, 0);
    expect(seen()).toBe(true);
    barrier.geometry.dispose();
    face.geometry.dispose();
    face.material.dispose();
    barrier.material.dispose();
  });

  it('rejects wrong tags, invalid payloads and every non-GOOD quality', () => {
    const id = 'PACKER_1.WT001.PV';
    const good = { tagId: id, value: 24.95, quality: 'GOOD' as const, timestamp: 1 };
    expect(validReading(id, good)).toBe(24.95);
    expect(validReading('UTILITY.DP001.PV', good)).toBeUndefined();
    for (const value of [NaN, Infinity, '25', false])
      expect(validReading(id, { ...good, value })).toBeUndefined();
    for (const quality of ['UNCERTAIN', 'BAD', 'STALE'] as const)
      expect(validReading(id, { ...good, quality })).toBeUndefined();
  });

  it('follows real transmitters through an emergency, disconnection and locale change', async () => {
    const previous = [
      game.getState(),
      production.getState(),
      graphics.getState(),
      getLocale(),
    ] as const;
    const service = new SCADAService({ mode: 'simulation', connection: { type: 'simulation' } });
    const machine: MachineData = {
      id: 'packer-0',
      type: MachineType.PACKER,
      name: 'Pack Line 1',
      status: 'running',
      position: [-8, 0, -12],
      size: [4, 4, 4],
      rotation: 0,
      metrics: { load: 60, rpm: 300, temperature: 24, vibration: 1, wear: 0, efficiency: 100 },
      lastMaintenance: '',
      nextMaintenance: '',
    };
    try {
      production.getState().setMachines([machine]);
      game.setState({
        gameSpeed: 1,
        emergencyActive: false,
        preEmergencyMachineStatuses: new Map(),
      });
      graphics.getState().setSCADAEnabled(true);
      service.updateOperationalValues({
        'PACKER_1.FT001.PV': 2.51,
        'RM104.FT001.PV': 4.75,
        [OPERATION_TAG_IDS.finishedGoods]: 8.26,
        [OPERATION_TAG_IDS.activeQualityHolds]: 2,
      });
      await service.start();
      const mills = readDisplay('mills', service);
      expect(readDisplay('levels', service).rows.map((r) => r.label)).toEqual([
        'ALPHA',
        'BETA',
        'GAMMA',
        'DELTA',
        'EPSILON',
      ]);
      expect(readDisplay('drives', service).rows.map((r) => r.value.split(' ').at(-1))).toEqual([
        'A',
        'A',
        'A',
        'A',
      ]);
      expect(mills.rows.map((r) => r.label)).toEqual(['RM101', 'RM102', 'RM103', 'RM104']);
      expect(mills.rows[3].value).toBe('4.75 t/h');
      for (const letter of ['a', 'b', 'c']) {
        const screen = readDisplay(`sifter:sifter-${letter}`, service);
        expect(screen.title).toBe('Sifter ' + letter.toUpperCase());
        expect(screen.rows.map((r) => r.value.split(' ').at(-1))).toEqual(['mm', 'A', '°C']);
      }
      expect(readDisplay('dispatch', service).rows.map((r) => r.value)).toEqual([
        'No load yet',
        '8.26 t',
        '2',
      ]);
      expect(readDisplay('pressure', service).rows[0].value).toMatch(/ mbar$/);
      expect(readDisplay('moisture', service).rows.every((r) => r.value.endsWith(' %'))).toBe(true);
      expect(readDisplay('packing', service).rows[0].value).toBe('2.51 t/h');
      expect(readDisplay('scales', service).rows[0].value).toMatch(/^\d+\.\d\d kg$/);
      game.setState({ gameSpeed: 0 });
      expect(readDisplay('scales', service).state).toBe('Paused');
      game.setState({ gameSpeed: 1 });
      game.getState().startEmergencyDrill();
      const stopped = readDisplay('scales', service);
      expect(stopped.state).toBe('Line stopped');
      expect(stopped.rows[0].value).toBe('No bag');
      expect(JSON.stringify(stopped)).not.toMatch(/Running|PASS/);
      const sifter = readDisplay('sifter:sifter-a', service);
      expect(sifter.rows.slice(0, 2).map((row) => row.value)).toEqual(['Stopped', 'Stopped']);
      expect(sifter.rows[2].value).toMatch(/ °C$/);
      expect(readDisplay('drives', service).rows.map((row) => row.value)).toEqual(
        Array(4).fill('Stopped')
      );
      expect(readDisplay('levels', service).rows).toHaveLength(5);
      game.getState().endEmergencyDrill();
      expect(readDisplay('packing', service).state).toBe('Restart pending');
      setLocale('pt-BR');
      expect(readDisplay('mills', service).rows[3].value).toBe('4,75 t/h');
      graphics.getState().setSCADAEnabled(false);
      expect(readDisplay('mills', service).rows[3].value).toBe('Sem sinal');
      graphics.getState().setSCADAEnabled(true);
      await service.stop();
      expect(readDisplay('pressure', service).source).toBe('Sem conexão');
    } finally {
      if (service.isRunning()) await service.stop();
      game.setState(previous[0], true);
      production.setState(previous[1], true);
      graphics.setState(previous[2], true);
      setLocale(previous[3]);
    }
  });
});
