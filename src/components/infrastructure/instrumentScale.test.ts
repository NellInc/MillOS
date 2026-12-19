import { expect, it, vi } from 'vitest';
import { getLocale, setLocale } from '../../i18n';
import { SCADAService } from '../../scada/SCADAService';
import { useGameSimulationStore as game } from '../../stores/gameSimulationStore';
import { useGraphicsStore as graphics } from '../../stores/graphicsStore';
import { readDisplay } from './processDisplay';
import { paintInstrument } from './ProcessScreen';

it('draws the transmitter range using the real tag and drops it on bad quality, stopped drives or a lost link', async () => {
  const saved = [game.getState(), graphics.getState(), getLocale()] as const;
  const service = new SCADAService({ mode: 'simulation', connection: { type: 'simulation' } });
  try {
    game.setState({ gameSpeed: 1, emergencyActive: false, preEmergencyMachineStatuses: new Map() });
    graphics.getState().setSCADAEnabled(true);
    const tag = 'RM104.FT001.PV';
    service.updateOperationalValues({ [tag]: 4.75 });
    await service.start();
    const definition = service.getTagDefinition(tag)!;
    const expected = Math.round(
      (480 * (4.75 - definition.engLow)) / (definition.engHigh - definition.engLow)
    );
    expect(expected).toBeGreaterThan(0);
    const ctx = { fillRect: vi.fn(), fillText: vi.fn() };
    const pane = () => readDisplay('mills', service);
    const reading = pane().rows[3];
    expect(reading.span).toBe(expected / 480);
    expect(reading.value).toBe('4.75 t/h');
    setLocale('pt-BR');
    expect(pane().rows[3]).toMatchObject({ span: reading.span, value: '4,75 t/h' });
    paintInstrument(ctx as unknown as CanvasRenderingContext2D, pane());
    expect(
      ctx.fillRect.mock.calls.some(
        ([x, , width, height]) => x === 16 && width === expected && height === 5
      )
    ).toBe(true);
    game.setState({ emergencyActive: true });
    expect(readDisplay('drives', service).rows.every((r) => r.span === undefined)).toBe(true);
    game.setState({ emergencyActive: false });
    const sample = service.getValue(tag)!;
    const original = service.getValue.bind(service);
    const spy = vi
      .spyOn(service, 'getValue')
      .mockImplementation((k) => (k === tag ? { ...sample, quality: 'STALE' } : original(k)));
    expect(pane().rows[3].span).toBeUndefined();
    spy.mockRestore();
    graphics.getState().setSCADAEnabled(false);
    expect(pane().rows.every((r) => r.span === undefined)).toBe(true);
  } finally {
    await service.stop();
    game.setState(saved[0], true);
    graphics.setState(saved[1], true);
    setLocale(saved[2]);
  }
});
