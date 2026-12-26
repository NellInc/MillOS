import React, { useEffect, useRef, useState } from 'react';
import { audioManager } from '../utils/audioManager';
import { useSafetyStore } from '../stores/safetyStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { useUIStore } from '../stores/uiStore';
import type { AlertData } from '../types';
import { translate } from '../i18n';
import { alertSystemMessages } from './AlertSystem.messages';
import { LiveRegionPortal } from './ui/LiveRegionPortal';
import { alertText, registerAlertCatalog } from '../i18n/alertCopy';

const ALERT_SYSTEM_CATALOG = 'alertSystem';
registerAlertCatalog(ALERT_SYSTEM_CATALOG, alertSystemMessages);

type PlainMessageKey = Exclude<keyof typeof alertSystemMessages.en, 'typedLiveRegion'>;
const m = (key: PlainMessageKey): string => translate(alertSystemMessages, key);

// Sample alerts for random rotation (shift changes handled by PA system in GameFeatures)
const getSampleAlerts = (): Omit<AlertData, 'id' | 'timestamp' | 'acknowledged'>[] => [
  {
    type: 'success',
    title: m('maintenanceCompleteTitle'),
    message: m('maintenanceCompleteMessage'),
    machineId: 'rm-103',
  },
  {
    type: 'warning',
    title: m('temperatureRisingTitle'),
    message: m('temperatureRisingMessage'),
    machineId: 'sifter-b',
  },
  { type: 'info', title: m('qualityCheckTitle'), message: m('qualityCheckMessage') },
  { type: 'warning', title: m('lowStockTitle'), message: m('lowStockMessage') },
  { type: 'info', title: m('conveyorCheckTitle'), message: m('conveyorCheckMessage') },
];

// Keys, not text: resolved when the alert is raised, in the language active then.
const NEAR_MISS_MESSAGE_KEYS = [
  'nearMissBlockedAisle',
  'nearMissUnexpectedLoad',
  'nearMissProximity',
  'nearMissSafetySystem',
] as const;

/**
 * AlertSystem - Generates alerts and pushes them to uiStore
 * Alerts are displayed via the StatusHUD notification dropdown
 */
// Re-reading marker for the polite live region; a constant, not a literal.
const NBSP = String.fromCharCode(0xa0);
// A live region whose text does not change is not read again, so a notice
// worded like the last alternates a trailing no-break space.
// Working if two identical notices (shift closes, near misses) are each read once.
const reread = (text: string) => (previous: string) =>
  previous.trimEnd() !== text ? text : previous.endsWith(NBSP) ? text : `${text}${NBSP}`;

export const AlertSystem: React.FC = () => {
  const [liveRegionMessage, setLiveRegionMessage] = useState('');
  const [politeMessage, setPoliteMessage] = useState('');
  const isInitialMount = useRef(true);
  const safetyMetrics = useSafetyStore((state) => state.safetyMetrics);
  const prevSafetyStopsRef = useRef(safetyMetrics.safetyStops);
  const addAlert = useUIStore((state) => state.addAlert);

  // Watch for safety stops and create near-miss alerts
  useEffect(() => {
    if (isInitialMount.current) return;

    // A forklift halting for an operator E-stop, the X-key stop or the
    // egress drill is obeying an order, not avoiding a near miss.
    const deliberateHold =
      useSafetyStore.getState().forkliftEmergencyStop ||
      useGameSimulationStore.getState().emergencyActive;
    if (safetyMetrics.safetyStops > prevSafetyStopsRef.current && !deliberateHold) {
      const messageKey =
        NEAR_MISS_MESSAGE_KEYS[Math.floor(Math.random() * NEAR_MISS_MESSAGE_KEYS.length)];
      const message = m(messageKey);
      const newAlert: AlertData = {
        id: `safety-${Date.now()}`,
        type: 'safety',
        title: m('nearMissTitle'),
        message,
        timestamp: new Date(),
        acknowledged: false,
        // Keyed, so the bell (which a reload restores) follows the language.
        copy: { catalog: ALERT_SYSTEM_CATALOG, title: 'nearMissTitle', message: messageKey },
      };

      // Play distinct safety alert sound
      audioManager.playAlert();

      // Announce to screen readers
      setLiveRegionMessage(
        reread(
          translate(alertSystemMessages, 'safetyLiveRegion', {
            title: newAlert.title,
            message: newAlert.message,
          })
        )
      );

      // Push to uiStore for StatusHUD display
      addAlert(newAlert);
    }
    prevSafetyStopsRef.current = safetyMetrics.safetyStops;
  }, [safetyMetrics.safetyStops, addAlert]);

  // An alert filed with an announce level is read once as it is filed:
  // 'assertive' (a breakdown, a critical incident) in the alert region,
  // 'polite' (a wear warning, a quality hold, a closed shift) in the status
  // region. This path does not depend on the PA, its mode or the audio mute.
  // Alerts already in the bell at mount are not news, and unmarked alerts stay
  // silent. Working if a breakdown, a wear warning and a quality hold reach a
  // screen reader with game audio muted, and a closed shift with the PA off.
  useEffect(() => {
    // Keyed by id and raise time: an alert filed again under its id (a quality
    // hold on the same load, a condition back after returning to normal) is
    // raised afresh, while acknowledging one keeps its time and stays silent.
    // Working if a second hold on one load is read, and Acknowledge is not.
    const raised = (alert: AlertData) => `${alert.id}@${new Date(alert.timestamp).getTime()}`;
    let seen = new Set(useUIStore.getState().alerts.map(raised));
    return useUIStore.subscribe(({ alerts }) => {
      const fresh = alerts.filter((alert) => !seen.has(raised(alert)) && alert.announce);
      seen = new Set(alerts.map(raised));
      if (fresh.length === 0) return;
      // The bell lists newest first; read them in the order they were filed.
      const read = (level: 'polite' | 'assertive') =>
        fresh
          .filter((alert) => alert.announce === level)
          .reverse()
          .map((alert) => {
            const copy = alertText(alert);
            return translate(alertSystemMessages, 'politeLiveRegion', {
              title: copy.title,
              message: copy.message,
            });
          })
          .join(' ');
      const assertive = read('assertive');
      const polite = read('polite');
      if (assertive) setLiveRegionMessage(reread(assertive));
      if (polite) setPoliteMessage(reread(polite));
    });
  }, []);

  useEffect(() => {
    if (!import.meta.env.DEV) {
      isInitialMount.current = false;
      return;
    }

    // Add initial alerts (no sound on mount)
    const sampleAlerts = getSampleAlerts();
    const initial = sampleAlerts.slice(0, 2).map((a, i) => ({
      ...a,
      id: `alert-${i}`,
      timestamp: new Date(),
      acknowledged: false,
    }));
    initial.forEach((a) => addAlert(a));

    // Periodically add new alerts (dev/demo only)
    const interval = setInterval(() => {
      const alerts = getSampleAlerts();
      const template = alerts[Math.floor(Math.random() * alerts.length)];
      const newAlert: AlertData = {
        ...template,
        id: `alert-${Date.now()}`,
        timestamp: new Date(),
        acknowledged: false,
      };

      // Play alert sound for new alerts
      if (newAlert.type === 'critical' || newAlert.type === 'warning') {
        audioManager.playAlert();
      }

      // Announce critical and warning alerts to screen readers
      if (newAlert.type === 'critical' || newAlert.type === 'warning') {
        setLiveRegionMessage(
          reread(
            translate(alertSystemMessages, 'typedLiveRegion', {
              type: newAlert.type,
              title: newAlert.title,
              message: newAlert.message,
            })
          )
        );
      }

      // Push to uiStore for StatusHUD display
      addAlert(newAlert);
    }, 8000);

    isInitialMount.current = false;
    return () => clearInterval(interval);
  }, [addAlert]);

  // Only render screen reader live region - no visible UI
  // Alerts are displayed via StatusHUD notification dropdown
  return (
    <LiveRegionPortal>
      <div role="alert" aria-atomic="true" className="sr-only">
        {liveRegionMessage}
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {politeMessage}
      </div>
    </LiveRegionPortal>
  );
};
