import { describe, expect, it } from 'vitest';
import { createTranslator } from '../index';
import { scadaPanelMessages } from '../../components/SCADAPanel.messages';
import { safetyAnalyticsPanelMessages } from '../../components/ui/SafetyAnalyticsPanel.messages';
import { messages as charterScreenMessages } from '../../components/chronicle/CharterScreen.messages';
import { workplacePackingEvidenceMessages } from '../../components/ui-new/widgets/WorkplacePackingEvidence.messages';
import { workplaceParticipationMessages } from '../../components/ui-new/widgets/WorkplaceParticipation.messages';
import { workplaceLabMessages } from '../../components/ui-new/widgets/WorkplaceLab.messages';
import { workplaceImprovementMessages } from '../../simulation/workplaceImprovement.messages';
import { workplaceCampaignArchiveMessages } from '../../components/ui-new/widgets/WorkplaceCampaignArchive.messages';
import { aiEngineMessages } from '../../utils/aiEngine.messages';
import { holographicDisplaysMessages } from '../../components/HolographicDisplays.messages';
import { statusHudMessages } from '../../components/ui-new/hud/StatusHUD.messages';
import { mobilePanelMessages } from '../../components/mobile/MobilePanel.messages';
import { predictiveMaintenancePanelMessages } from '../../components/ui/PredictiveMaintenancePanel.messages';

describe('singular and plural copy parity (en / pt-BR)', () => {
  it('formats singular and plural counts in SCADAPanel messages', () => {
    const en = createTranslator(scadaPanelMessages, 'en');
    const pt = createTranslator(scadaPanelMessages, 'pt-BR');

    expect(en('maintenanceStock', { count: '1', n: 1 })).toBe('Maintenance stock: 1 item');
    expect(en('maintenanceStock', { count: '3', n: 3 })).toBe('Maintenance stock: 3 items');
    expect(pt('maintenanceStock', { count: '1', n: 1 })).toBe('Estoque de manutenção: 1 item');
    expect(pt('maintenanceStock', { count: '3', n: 3 })).toBe('Estoque de manutenção: 3 itens');

    expect(en('qualityHolds', { count: '1', n: 1 })).toBe('Quality holds: 1 batch');
    expect(en('qualityHolds', { count: '2', n: 2 })).toBe('Quality holds: 2 batches');
    expect(pt('qualityHolds', { count: '1', n: 1 })).toBe('Retenções de qualidade: 1 lote');
    expect(pt('qualityHolds', { count: '2', n: 2 })).toBe('Retenções de qualidade: 2 lotes');

    expect(en('recalled', { count: '1', n: 1 })).toBe('Recalled: 1 batch');
    expect(pt('recalled', { count: '1', n: 1 })).toBe('Recolhidos: 1 lote');

    expect(en('unacknowledgedAlarmsAria', { count: '1', n: 1 })).toBe('1 unacknowledged alarm');
    expect(en('unacknowledgedAlarmsAria', { count: '3', n: 3 })).toBe('3 unacknowledged alarms');
    expect(pt('unacknowledgedAlarmsAria', { count: '1', n: 1 })).toBe('1 alarme não reconhecido');
    expect(pt('unacknowledgedAlarmsAria', { count: '3', n: 3 })).toBe('3 alarmes não reconhecidos');
  });

  it('formats singular and plural counts in SafetyAnalyticsPanel messages', () => {
    const en = createTranslator(safetyAnalyticsPanelMessages, 'en');
    const pt = createTranslator(safetyAnalyticsPanelMessages, 'pt-BR');

    expect(en('incidents', { n: 1 })).toBe('incident');
    expect(en('incidents', { n: 0 })).toBe('incidents');
    expect(pt('incidents', { n: 1 })).toBe('ocorrência');
    expect(pt('incidents', { n: 2 })).toBe('ocorrências');

    expect(en('hotspotsRecorded', { count: '1', n: 1 })).toBe('1 hotspot recorded');
    expect(en('hotspotsRecorded', { count: '4', n: 4 })).toBe('4 hotspots recorded');
    expect(pt('hotspotsRecorded', { count: '1', n: 1 })).toBe('1 ponto crítico registrado');
    expect(pt('hotspotsRecorded', { count: '4', n: 4 })).toBe('4 pontos críticos registrados');
  });

  it('formats singular and plural hours in CharterScreen commitment copy', () => {
    const en = createTranslator(charterScreenMessages, 'en');
    const pt = createTranslator(charterScreenMessages, 'pt-BR');

    expect(en('commitment', { shifts: '21 shifts', hours: '1', hoursNum: 1, pace: '4x' })).toBe(
      ': 21 shifts, about 1 hour at 4x'
    );
    expect(
      en('commitment', { shifts: '63 shifts', hours: '16.8', hoursNum: 16.8, pace: '1x' })
    ).toBe(': 63 shifts, about 16.8 hours at 1x');
    expect(pt('commitment', { shifts: '21 turnos', hours: '1', hoursNum: 1, pace: '4x' })).toBe(
      ': 21 turnos, cerca de 1 hora em 4x'
    );
    expect(
      pt('commitment', { shifts: '63 turnos', hours: '16,8', hoursNum: 16.8, pace: '1x' })
    ).toBe(': 63 turnos, cerca de 16,8 horas em 1x');
  });

  it('formats singular and plural advice updates in WorkplacePackingEvidence messages', () => {
    const en = createTranslator(workplacePackingEvidenceMessages, 'en');
    const pt = createTranslator(workplacePackingEvidenceMessages, 'pt-BR');

    expect(en('adviceUpdates', { count: 1, countText: '1' })).toBe(
      '1 evidence-driven advice update.'
    );
    expect(en('adviceUpdates', { count: 2, countText: '2' })).toBe(
      '2 evidence-driven advice updates.'
    );
    expect(pt('adviceUpdates', { count: 1, countText: '1' })).toBe(
      '1 atualização de recomendação baseada em evidências.'
    );
    expect(pt('adviceUpdates', { count: 2, countText: '2' })).toBe(
      '2 atualizações de recomendação baseadas em evidências.'
    );
  });

  it('formats singular and plural workplace participation, lab, and improvement copy', () => {
    const partEn = createTranslator(workplaceParticipationMessages, 'en');
    const partPt = createTranslator(workplaceParticipationMessages, 'pt-BR');
    expect(partEn('openObjections', { count: 1, formatted: '1' })).toBe(
      '1 retained open objection.'
    );
    expect(partEn('openObjections', { count: 2, formatted: '2' })).toBe(
      '2 retained open objections.'
    );
    expect(
      partEn('dutyLine', {
        duty: 'volunteered',
        extra: '5.0',
        shifts: '1',
        shiftsCount: 1,
        earlier: '0.0',
      })
    ).toContain('across 1 shift;');
    expect(
      partPt('dutyLine', {
        duty: 'se ofereceu',
        extra: '5,0',
        shifts: '1',
        shiftsCount: 1,
        earlier: '0,0',
      })
    ).toContain('em 1 turno;');

    const labEn = createTranslator(workplaceLabMessages, 'en');
    const labPt = createTranslator(workplaceLabMessages, 'pt-BR');
    expect(
      labEn('totalsLine', {
        shifts: '1',
        shiftsCount: 1,
        refusals: '0',
        promises: '1',
        repairs: '0',
        resolved: '0',
        raised: '0',
      })
    ).toMatch(/^1 shift reviewed;/);
    expect(
      labPt('totalsLine', {
        shifts: '1',
        shiftsCount: 1,
        refusals: '0',
        promises: '1',
        repairs: '0',
        resolved: '0',
        raised: '0',
      })
    ).toMatch(/^1 turno revisado;/);
    expect(
      labEn('forecastPlantAbstain', { expected: '1,200', trucks: '1', truckCount: 1 })
    ).toContain('on 1 truck.');
    expect(
      labPt('forecastPlantAbstain', { expected: '1.200', trucks: '1', truckCount: 1 })
    ).toContain('em 1 caminhão.');

    const impEn = createTranslator(workplaceImprovementMessages, 'en');
    const impPt = createTranslator(workplaceImprovementMessages, 'pt-BR');
    expect(impEn('questionRemedy', { count: '1', n: 1 })).toContain(
      'Let the person with the unresolved objection'
    );
    expect(impEn('questionRemedy', { count: '2', n: 2 })).toContain(
      'each of the 2 unresolved objection raisers'
    );
    expect(impPt('questionRemedy', { count: '1', n: 1 })).toContain(
      'Deixem a pessoa com a objeção não resolvida'
    );
    expect(impPt('questionRemedy', { count: '2', n: 2 })).toContain(
      'cada uma das 2 pessoas com objeções não resolvidas'
    );
  });

  it('formats singular and plural hours in aiEngine deferral messages and recovery minutes in campaign archive', () => {
    const aiEn = createTranslator(aiEngineMessages, 'en');
    const aiPt = createTranslator(aiEngineMessages, 'pt-BR');
    expect(aiEn('deferralReturned', { hours: '1', lapse: '2' })).toBe(
      'Deferred 1 plant hour and back for a decision. It lapses if left another 2 plant hours.'
    );
    expect(aiEn('deferralReturned', { hours: '2', lapse: '1' })).toBe(
      'Deferred 2 plant hours and back for a decision. It lapses if left another 1 plant hour.'
    );
    expect(aiPt('deferralReturned', { hours: '1', lapse: '2' })).toBe(
      'Adiada por 1 hora de jogo e de volta para decisão. Expira se ficar mais 2 horas de jogo.'
    );
    expect(aiPt('deferralReturned', { hours: '2', lapse: '1' })).toBe(
      'Adiada por 2 horas de jogo e de volta para decisão. Expira se ficar mais 1 hora de jogo.'
    );
    expect(aiEn('deferralLapsed', { hours: '1' })).toContain('within 1 plant hour;');
    expect(aiEn('deferralLapsed', { hours: '3' })).toContain('within 3 plant hours;');
    expect(aiPt('deferralLapsed', { hours: '1' })).toContain('em 1 hora de jogo;');
    expect(aiPt('deferralLapsed', { hours: '3' })).toContain('em 3 horas de jogo;');

    const archEn = createTranslator(workplaceCampaignArchiveMessages, 'en');
    const archPt = createTranslator(workplaceCampaignArchiveMessages, 'pt-BR');
    expect(
      archEn('leaveKept', { kg: '100', customer: 'Co-op', pay: '50.00', recovery: '1' })
    ).toContain('and 1 minute of recovery delivered.');
    expect(
      archEn('leaveKept', { kg: '100', customer: 'Co-op', pay: '50.00', recovery: '0' })
    ).toContain('and 0 minutes of recovery delivered.');
    expect(
      archPt('leaveKept', { kg: '100', customer: 'Co-op', pay: '50,00', recovery: '1' })
    ).toContain('e 1 minuto de recuperação concedida.');
    expect(
      archPt('leaveKept', { kg: '100', customer: 'Co-op', pay: '50,00', recovery: '10' })
    ).toContain('e 10 minutos de recuperação concedida.');
  });

  it('formats singular and plural counts in HolographicDisplays, StatusHUD, and MobilePanel copy', () => {
    const holoEn = createTranslator(holographicDisplaysMessages, 'en');
    const holoPt = createTranslator(holographicDisplaysMessages, 'pt-BR');
    expect(holoEn('silosMonitored', { count: '1' })).toBe('1 Silo Monitored');
    expect(holoEn('silosMonitored', { count: '5' })).toBe('5 Silos Monitored');
    expect(holoPt('silosMonitored', { count: '1' })).toBe('1 silo monitorado');
    expect(holoPt('silosMonitored', { count: '5' })).toBe('5 silos monitorados');

    expect(holoEn('millsRunning', { count: '1' })).toBe('1 Mill Running');
    expect(holoEn('millsRunning', { count: '4' })).toBe('4 Mills Running');
    expect(holoPt('millsRunning', { count: '1' })).toBe('1 moinho em operação');
    expect(holoPt('millsRunning', { count: '4' })).toBe('4 moinhos em operação');

    expect(holoEn('plansifters', { count: '1' })).toBe('1 Plansifter');
    expect(holoEn('plansifters', { count: '3' })).toBe('3 Plansifters');
    expect(holoPt('plansifters', { count: '1' })).toBe('1 plansifter');
    expect(holoPt('plansifters', { count: '3' })).toBe('3 plansifters');

    expect(holoEn('totalBags', { total: '1' })).toBe('Total: 1 bag');
    expect(holoEn('totalBags', { total: '1,200' })).toBe('Total: 1,200 bags');
    expect(holoPt('totalBags', { total: '1' })).toBe('Total: 1 saco');
    expect(holoPt('totalBags', { total: '1.200' })).toBe('Total: 1.200 sacos');

    const hudEn = createTranslator(statusHudMessages, 'en');
    const hudPt = createTranslator(statusHudMessages, 'pt-BR');
    expect(hudEn('fpsLabel', { fps: '1' })).toBe('1 frame per second');
    expect(hudEn('fpsLabel', { fps: '60' })).toBe('60 frames per second');
    expect(hudPt('fpsLabel', { fps: '1' })).toBe('1 quadro por segundo');
    expect(hudPt('fpsLabel', { fps: '60' })).toBe('60 quadros por segundo');

    const mobEn = createTranslator(mobilePanelMessages, 'en');
    const mobPt = createTranslator(mobilePanelMessages, 'pt-BR');
    expect(mobEn('ordersProgress', { done: '0', total: '1' })).toBe('0/1 order');
    expect(mobEn('ordersProgress', { done: '1', total: '3' })).toBe('1/3 orders');
    expect(mobPt('ordersProgress', { done: '0', total: '1' })).toBe('0/1 pedido');
    expect(mobPt('ordersProgress', { done: '1', total: '3' })).toBe('1/3 pedidos');
  });

  it('uses singular and plural Portuguese verb agreement in PredictiveMaintenancePanel copy', () => {
    const en = createTranslator(predictiveMaintenancePanelMessages, 'en');
    const pt = createTranslator(predictiveMaintenancePanelMessages, 'pt-BR');

    expect(en('estimatedWindow', { window: '1 min' })).toBe(
      'Estimated window: 1 min of game time left'
    );
    expect(pt('estimatedWindow', { window: '1 min' })).toBe(
      'Janela estimada: falta 1 min no tempo de jogo'
    );
    // A range that starts at one is still more than one.
    expect(pt('estimatedWindow', { window: '1 min a 5 min' })).toBe(
      'Janela estimada: faltam 1 min a 5 min no tempo de jogo'
    );
    expect(pt('estimatedWindow', { window: '1,0 h' })).toBe(
      'Janela estimada: falta 1,0 h no tempo de jogo'
    );
    expect(pt('estimatedWindow', { window: '15 min' })).toBe(
      'Janela estimada: faltam 15 min no tempo de jogo'
    );
    expect(pt('estimatedWindow', { window: '2,5 h' })).toBe(
      'Janela estimada: faltam 2,5 h no tempo de jogo'
    );

    expect(en('repairRemaining', { minutes: '1' })).toBe(
      'Service unit at work: 1 min of game time left'
    );
    expect(pt('repairRemaining', { minutes: '1' })).toBe(
      'Unidade de serviço em ação: falta 1 min no tempo de jogo'
    );
    expect(pt('repairRemaining', { minutes: '12' })).toBe(
      'Unidade de serviço em ação: faltam 12 min no tempo de jogo'
    );

    expect(en('offlineMinutesLeft', { minutes: '1' })).toBe('Offline for service · 1 min left');
    expect(pt('offlineMinutesLeft', { minutes: '1' })).toBe('Parada para manutenção · falta 1 min');
    expect(pt('offlineMinutesLeft', { minutes: '8' })).toBe(
      'Parada para manutenção · faltam 8 min'
    );
  });
});
