import { defineMessages } from '../../i18n';

export const safetyAnalyticsPanelMessages = defineMessages({
  en: {
    title: 'Safety Analytics',
    lastHour: 'Last Hour',
    thisSession: 'This Session',
    incidents: (p: { n: number }): string => (p.n === 1 ? 'incident' : 'incidents'),

    heatMap: 'Incident Heat Map',
    hotspotsRecorded: (p: { count: string; n: number }) =>
      `${p.count} ${p.n === 1 ? 'hotspot' : 'hotspots'} recorded`,
    showHeatMap: 'Show incident heat map',
    on: 'ON',
    off: 'OFF',
    confirmClearLabel: 'Confirm clearing incident heat map (irreversible)',
    clearLabel: 'Clear incident heat map',
    confirm: 'Confirm?',
    clear: 'Clear',

    downloadReport: 'Download Safety Report',
  },
  'pt-BR': {
    title: 'Análises de segurança',
    lastHour: 'Última hora',
    thisSession: 'Esta sessão',
    incidents: (p: { n: number }) => (p.n === 1 ? 'ocorrência' : 'ocorrências'),

    heatMap: 'Mapa de calor de ocorrências',
    hotspotsRecorded: (p: { count: string; n: number }) =>
      `${p.count} ${p.n === 1 ? 'ponto crítico registrado' : 'pontos críticos registrados'}`,
    showHeatMap: 'Mostrar o mapa de calor de ocorrências',
    on: 'LIGADO',
    off: 'DESLIGADO',
    confirmClearLabel: 'Confirmar a limpeza do mapa de calor de ocorrências (irreversível)',
    clearLabel: 'Limpar o mapa de calor de ocorrências',
    confirm: 'Confirmar?',
    clear: 'Limpar',

    downloadReport: 'Baixar relatório de segurança',
  },
});
