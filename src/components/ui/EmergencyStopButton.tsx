import React from 'react';
import { OctagonX } from 'lucide-react';
import { useSafetyStore } from '../../stores/safetyStore';
import { useProductionStore } from '../../stores/productionStore';
import { useUIStore } from '../../stores/uiStore';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { audioManager } from '../../utils/audioManager';
import { FORKLIFT_STOP_ANNOUNCEMENTS } from '../GameFeatures';
import { translate, useT } from '../../i18n';
import { emergencyStopButtonMessages } from './EmergencyStopButton.messages';

export const EmergencyStopButton: React.FC = () => {
  const t = useT(emergencyStopButtonMessages);
  const forkliftEmergencyStop = useSafetyStore((state) => state.forkliftEmergencyStop);
  const setForkliftEmergencyStop = useSafetyStore((state) => state.setForkliftEmergencyStop);
  const addSafetyIncident = useSafetyStore((state) => state.addSafetyIncident);
  const addAnnouncement = useProductionStore((state) => state.addAnnouncement);
  const theme = useUIStore((state) => state.theme);
  const emergencyDrillMode = useGameSimulationStore((state) => state.emergencyDrillMode);
  const emergencyActive = useGameSimulationStore((state) => state.emergencyActive);
  // Same interlock as the Space key: a drill holds the forklifts whatever this
  // flag says, and an active facility emergency owns the release. Engaging the
  // stop outside a drill is always allowed.
  const emergencyInterlock = !emergencyDrillMode && emergencyActive && forkliftEmergencyStop;
  const locked = emergencyDrillMode || emergencyInterlock;

  const handleEmergencyStop = () => {
    const sim = useGameSimulationStore.getState();
    if (sim.emergencyDrillMode || (sim.emergencyActive && forkliftEmergencyStop)) return;
    const newState = !forkliftEmergencyStop;
    setForkliftEmergencyStop(newState);
    if (newState) {
      // Play one-shot sound and start continuous alarm
      audioManager.playEmergencyStop();
      audioManager.startEmergencyStopAlarm();
      // Forklift-only stop: the PA must not claim the mill has stopped.
      const announcement =
        FORKLIFT_STOP_ANNOUNCEMENTS[Math.floor(Math.random() * FORKLIFT_STOP_ANNOUNCEMENTS.length)];
      addAnnouncement({
        type: 'emergency',
        message: announcement.message,
        priority: 4,
      });
      addSafetyIncident({
        type: 'emergency',
        description: translate(emergencyStopButtonMessages, 'incidentDescription'),
      });
    } else {
      // Release is refused above while a facility emergency owns the alarm.
      audioManager.stopEmergencyStopAlarm();
    }
  };

  return (
    <button
      type="button"
      onClick={handleEmergencyStop}
      disabled={locked}
      aria-label={
        emergencyDrillMode
          ? t('drillLabel')
          : emergencyInterlock
            ? t('interlockLabel')
            : t('stopLabel')
      }
      aria-checked={forkliftEmergencyStop}
      role="switch"
      className={`w-full min-h-11 py-2.5 rounded-lg font-bold text-sm transition-all motion-reduce:transition-none flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
        locked
          ? 'cursor-not-allowed border border-amber-500/50 bg-amber-900/30 text-amber-200'
          : forkliftEmergencyStop
            ? 'bg-red-700 hover:bg-red-600 text-white shadow-lg shadow-red-500/30 animate-pulse motion-reduce:animate-none'
            : theme === 'light'
              ? 'bg-white text-red-600 hover:bg-red-50 border border-red-300'
              : 'bg-slate-800 text-red-400 hover:bg-red-900/50 border border-red-800'
      }`}
    >
      <OctagonX className="w-5 h-5" aria-hidden="true" />
      {emergencyDrillMode
        ? t('drillButton')
        : emergencyInterlock
          ? t('interlockButton')
          : forkliftEmergencyStop
            ? t('releaseButton')
            : t('stopButton')}
    </button>
  );
};
