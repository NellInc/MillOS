/**
 * Unit Tests for SCADABridge
 */

import { describe, it, expect } from 'vitest';
import {
  temperatureToColor,
  vibrationToColor,
  levelToColor,
  calculateMachineVisuals,
  scadaToStoreMetrics,
  getAlarmVisualConfig,
  vibrationTagToStoreVelocity,
  isStandingCriticalAlarm,
} from '../SCADABridge';
import { summarizeAlarms } from '../useSCADA';
import { TagValue, Alarm } from '../types';

describe('SCADABridge', () => {
  describe('temperatureToColor', () => {
    it('should return blue for cold temperatures (at or below normalMin)', () => {
      expect(temperatureToColor(15)).toBe('#3b82f6');
      expect(temperatureToColor(20)).toBe('#3b82f6'); // exactly at normalMin boundary
    });

    it('should return interpolated blue-to-green for normal range temperatures', () => {
      // temp=35: t = (35-20)/(50-20) = 0.5, interpolate blue->green
      expect(temperatureToColor(35)).toBe('#2fa4aa');
      // temp=50: exactly at normalMax, should be pure green
      expect(temperatureToColor(50)).toBe('#22c55e');
    });

    it('should return interpolated green-to-yellow for warm temperatures', () => {
      // temp=60: t = (60-50)/15 = 0.667, interpolate green->yellow
      expect(temperatureToColor(60)).toBe('#a7b925');
      // temp=65: exactly at midpoint, should be pure yellow
      expect(temperatureToColor(65)).toBe('#eab308');
    });

    it('should return red for hot temperatures (at or above criticalMax)', () => {
      expect(temperatureToColor(80)).toBe('#ef4444'); // exactly at criticalMax
      expect(temperatureToColor(85)).toBe('#ef4444'); // above criticalMax
    });

    it('should respect custom thresholds', () => {
      // With custom thresholds: normalMin=10, normalMax=30, criticalMax=50
      // temp=30: exactly at normalMax, should be green
      expect(temperatureToColor(30, 10, 30, 50)).toBe('#22c55e');
      // temp=10: exactly at normalMin, should be blue
      expect(temperatureToColor(10, 10, 30, 50)).toBe('#3b82f6');
    });

    it('should produce different colors at threshold boundaries', () => {
      const coldColor = temperatureToColor(20);
      const normalColor = temperatureToColor(50);
      const warmColor = temperatureToColor(65);
      const hotColor = temperatureToColor(80);

      // Each zone should have a distinct color
      expect(coldColor).not.toBe(normalColor);
      expect(normalColor).not.toBe(warmColor);
      expect(warmColor).not.toBe(hotColor);

      // Verify exact boundary colors
      expect(coldColor).toBe('#3b82f6'); // blue
      expect(normalColor).toBe('#22c55e'); // green
      expect(warmColor).toBe('#eab308'); // yellow
      expect(hotColor).toBe('#ef4444'); // red
    });
  });

  describe('vibrationToColor', () => {
    it('should return green for low vibration (at or below normalMax)', () => {
      expect(vibrationToColor(1)).toBe('#22c55e');
      expect(vibrationToColor(2.5)).toBe('#22c55e');
      expect(vibrationToColor(3)).toBe('#22c55e'); // exactly at normalMax boundary
    });

    it('should return interpolated green-to-orange for medium vibration', () => {
      // vib=4: t = (4-3)/(5-3) = 0.5, interpolate green->orange
      expect(vibrationToColor(4)).toBe('#8cb235');
      // vib=5: exactly at warningMax, should be orange
      expect(vibrationToColor(5)).toBe('#f59e0b');
    });

    it('should return interpolated orange-to-red for high vibration', () => {
      // vib=6.5: t = (6.5-5)/(8-5) = 0.5, interpolate orange->red
      expect(vibrationToColor(6.5)).toBe('#f27128');
      // vib=8: exactly at criticalMax, should be red
      expect(vibrationToColor(8)).toBe('#ef4444');
    });

    it('should return red for critical vibration (above criticalMax)', () => {
      expect(vibrationToColor(10)).toBe('#ef4444');
      expect(vibrationToColor(15)).toBe('#ef4444');
    });

    it('should produce different colors at threshold boundaries', () => {
      const normalColor = vibrationToColor(3);
      const warningColor = vibrationToColor(5);
      const criticalColor = vibrationToColor(8);

      // Each zone boundary should have a distinct color
      expect(normalColor).not.toBe(warningColor);
      expect(warningColor).not.toBe(criticalColor);

      // Verify exact boundary colors
      expect(normalColor).toBe('#22c55e'); // green
      expect(warningColor).toBe('#f59e0b'); // orange
      expect(criticalColor).toBe('#ef4444'); // red
    });
  });

  describe('levelToColor', () => {
    it('should return red for critical low levels', () => {
      expect(levelToColor(3)).toBe('#ef4444');
    });

    it('should return orange for warning low levels', () => {
      expect(levelToColor(10)).toBe('#f59e0b');
    });

    it('should return green for normal levels', () => {
      expect(levelToColor(50)).toBe('#22c55e');
    });

    it('should return yellow for warning high levels', () => {
      expect(levelToColor(90)).toBe('#eab308');
    });

    it('should return red for critical high levels', () => {
      expect(levelToColor(98)).toBe('#ef4444');
    });
  });

  describe('calculateMachineVisuals', () => {
    const createTagValue = (tagId: string, value: number): TagValue => ({
      tagId,
      value,
      quality: 'GOOD',
      timestamp: Date.now(),
    });

    it('should return default properties for unknown machine', () => {
      const values = new Map<string, TagValue>();
      const alarms: Alarm[] = [];

      const visuals = calculateMachineVisuals('unknown-machine', values, alarms);

      expect(visuals.derivedStatus).toBe('running');
      expect(visuals.statusColor).toBe('#22c55e');
      expect(visuals.rpmMultiplier).toBe(1);
    });

    it('should calculate temperature color from SCADA values', () => {
      const values = new Map<string, TagValue>();
      // RM101 has alarmHi=65 (normalMax), alarmHiHi=75 (criticalMax)
      // temp=70 is exactly at the midpoint (65+75)/2, so should be yellow
      values.set('RM101.TT001.PV', createTagValue('RM101.TT001.PV', 70));

      const visuals = calculateMachineVisuals('rm-101', values, []);

      expect(visuals.tagValues.temperature).toBe(70);
      // 70 degrees is at the warm/hot boundary (midpoint), should be yellow
      expect(visuals.temperatureColor).toBe('#eab308');
      // Glow should be active since temp is above normalMax (65)
      expect(visuals.temperatureGlow).toBeGreaterThan(0);
      expect(visuals.temperatureGlow).toBe(0.25); // (70-65)/(75-65)*0.5 = 0.25
    });

    it('should calculate vibration intensity from SCADA values', () => {
      const values = new Map<string, TagValue>();
      values.set('RM101.VT001.PV', createTagValue('RM101.VT001.PV', 4.0));

      const visuals = calculateMachineVisuals('rm-101', values, []);

      expect(visuals.tagValues.vibration).toBe(4.0);
      expect(visuals.vibrationIntensity).toBeGreaterThan(1);
    });

    it('should calculate RPM multiplier from SCADA values', () => {
      const values = new Map<string, TagValue>();
      values.set('RM101.ST001.PV', createTagValue('RM101.ST001.PV', 1000));

      const visuals = calculateMachineVisuals('rm-101', values, []);

      expect(visuals.tagValues.rpm).toBe(1000);
      expect(visuals.rpmMultiplier).toBeGreaterThan(0);
      expect(visuals.rpmMultiplier).toBeLessThanOrEqual(1);
    });

    it('should detect active alarms', () => {
      const values = new Map<string, TagValue>();
      const alarms: Alarm[] = [
        {
          id: 'alarm-1',
          tagId: 'RM101.TT001.PV',
          tagName: 'RM101 Temperature',
          type: 'HIHI',
          state: 'UNACK',
          priority: 'CRITICAL',
          value: 85,
          threshold: 80,
          timestamp: Date.now(),
          machineId: 'rm-101',
        },
      ];

      const visuals = calculateMachineVisuals('rm-101', values, alarms);

      expect(visuals.hasActiveAlarm).toBe(true);
      expect(visuals.alarmPriority).toBe('CRITICAL');
      expect(visuals.derivedStatus).toBe('critical');
      expect(visuals.alarmPulseSpeed).toBe(4);
    });

    it('should calculate fill level for silos', () => {
      const values = new Map<string, TagValue>();
      values.set('SILO_ALPHA.LT001.PV', createTagValue('SILO_ALPHA.LT001.PV', 75));

      const visuals = calculateMachineVisuals('silo-0', values, []);

      expect(visuals.fillLevel).toBe(75);
      expect(visuals.fillColor).toBe('#22c55e');
    });

    it('clamps temperatureGlow to 1 at extreme temperatures and ignores RTN_UNACK or shelved alarms', () => {
      const values = new Map<string, TagValue>();
      values.set('RM101.TT001.PV', createTagValue('RM101.TT001.PV', 200));
      const nonStandingAlarms: Alarm[] = [
        {
          id: 'alarm-rtn',
          tagId: 'RM101.TT001.PV',
          tagName: 'RM101 Temperature',
          type: 'HIHI',
          state: 'RTN_UNACK',
          priority: 'CRITICAL',
          value: 85,
          threshold: 80,
          timestamp: Date.now(),
          machineId: 'rm-101',
        },
        {
          id: 'alarm-shelved',
          tagId: 'RM101.VT001.PV',
          tagName: 'RM101 Vibration',
          type: 'HI',
          state: 'UNACK',
          priority: 'HIGH',
          value: 5,
          threshold: 4,
          timestamp: Date.now(),
          disposition: 'SHELVED',
          machineId: 'rm-101',
        },
      ];

      const visuals = calculateMachineVisuals('rm-101', values, nonStandingAlarms);
      expect(visuals.temperatureGlow).toBe(1);
      expect(visuals.hasActiveAlarm).toBe(false);
      expect(visuals.derivedStatus).toBe('running');
    });
  });

  describe('vibrationTagToStoreVelocity', () => {
    const sifterDef = { engUnit: 'mm', alarmLo: 4, alarmHi: 9 };
    it('reads the band centre as a quiet machine and either limit as a warning', () => {
      expect(vibrationTagToStoreVelocity(6.5, sifterDef)).toBe(1);
      expect(vibrationTagToStoreVelocity(9, sifterDef)).toBe(3.5);
      expect(vibrationTagToStoreVelocity(4, sifterDef)).toBe(3.5);
      expect(vibrationTagToStoreVelocity(10, sifterDef)).toBe(4.5);
    });
    it('leaves mm/s tags and incomplete definitions alone', () => {
      expect(vibrationTagToStoreVelocity(2.2, { engUnit: 'mm/s', alarmHi: 3.5 })).toBe(2.2);
      expect(vibrationTagToStoreVelocity(7, { engUnit: 'mm' })).toBe(7);
      expect(vibrationTagToStoreVelocity(7)).toBe(7);
    });
  });

  describe('scadaToStoreMetrics', () => {
    const createTagValue = (tagId: string, value: number): TagValue => ({
      tagId,
      value,
      quality: 'GOOD',
      timestamp: Date.now(),
    });

    it('should return null for unknown machine', () => {
      const values = new Map<string, TagValue>();
      const result = scadaToStoreMetrics('unknown-machine', values, []);
      expect(result).toBeNull();
    });

    it('rejects non-finite GOOD values instead of writing them into store metrics', () => {
      const values = new Map<string, TagValue>();
      values.set('RM101.TT001.PV', createTagValue('RM101.TT001.PV', Number.POSITIVE_INFINITY));
      values.set('RM101.FT001.PV', createTagValue('RM101.FT001.PV', Number.NaN));
      values.set('RM101.ST001.PV', createTagValue('RM101.ST001.PV', 1450));
      const result = scadaToStoreMetrics('rm-101', values, []);
      expect(result?.metrics.temperature).toBeUndefined();
      expect(result?.metrics.load).toBeUndefined();
      expect(result?.metrics.rpm).toBe(1450);
    });

    it('maps sifter stroke amplitude (mm) onto the store velocity scale', () => {
      const values = new Map<string, TagValue>();
      // Healthy amplitude, inside the 4-9 mm band: must not read as a 7 mm/s fault.
      values.set('SIFTER_A.VT001.PV', createTagValue('SIFTER_A.VT001.PV', 6.8));
      const result = scadaToStoreMetrics('sifter-a', values, []);
      expect(result?.metrics.vibration).toBeGreaterThanOrEqual(1);
      expect(result?.metrics.vibration).toBeLessThan(1.5);
    });

    it('passes velocity tags (mm/s) through unchanged', () => {
      const values = new Map<string, TagValue>();
      values.set('RM101.VT001.PV', createTagValue('RM101.VT001.PV', 1.7));
      expect(scadaToStoreMetrics('rm-101', values, [])?.metrics.vibration).toBe(1.7);
    });

    it('requires good condition samples for recovery, independently of speed updates', () => {
      const values = new Map<string, TagValue>();
      const ready = (machine: string) =>
        scadaToStoreMetrics(machine, values, [])?.hasGoodConditionData;
      expect(ready('rm-101')).toBe(false);
      values.set('RM101.TT001.PV', createTagValue('RM101.TT001.PV', 35));
      expect(ready('rm-101')).toBe(false);
      values.set('RM101.VT001.PV', createTagValue('RM101.VT001.PV', 1));
      expect(ready('rm-101')).toBe(true);
      for (const id of ['PACKER_1.PT001.PV', 'PACKER_1.WT001.PV', 'PACKER_1.ST001.PV']) {
        expect(ready('packer-0')).toBe(false);
        values.set(id, createTagValue(id, 25));
      }
      expect(ready('packer-0')).toBe(true);
      values.get('PACKER_1.PT001.PV')!.quality = 'BAD';
      expect(ready('packer-0')).toBe(false);
    });

    it('should extract metrics from SCADA values', () => {
      const values = new Map<string, TagValue>();
      values.set('RM101.TT001.PV', createTagValue('RM101.TT001.PV', 55));
      values.set('RM101.VT001.PV', createTagValue('RM101.VT001.PV', 2.5));
      values.set('RM101.ST001.PV', createTagValue('RM101.ST001.PV', 1400));

      const result = scadaToStoreMetrics('rm-101', values, []);

      expect(result).not.toBeNull();
      expect(result!.machineId).toBe('rm-101');
      expect(result!.metrics.temperature).toBe(55);
      expect(result!.metrics.vibration).toBe(2.5);
      expect(result!.metrics.rpm).toBe(1400);
    });

    it('should derive status from alarms', () => {
      const values = new Map<string, TagValue>();
      const alarms: Alarm[] = [
        {
          id: 'alarm-1',
          tagId: 'RM101.TT001.PV',
          tagName: 'RM101 Temperature',
          type: 'HIHI',
          state: 'UNACK',
          priority: 'CRITICAL',
          value: 85,
          threshold: 80,
          timestamp: Date.now(),
          machineId: 'rm-101',
        },
      ];

      const result = scadaToStoreMetrics('rm-101', values, alarms);

      expect(result!.status).toBe('critical');
    });
  });

  describe('getAlarmVisualConfig', () => {
    it('should return correct config for CRITICAL alarms', () => {
      const config = getAlarmVisualConfig('CRITICAL', 'UNACK');

      expect(config.color).toBe('#ef4444');
      expect(config.pulseSpeed).toBe(4);
      expect(config.icon).toBe('alert-octagon');
      expect(config.size).toBe(1.2);
      expect(config.opacity).toBe(1);
    });

    it('should return correct config for HIGH alarms', () => {
      const config = getAlarmVisualConfig('HIGH', 'UNACK');

      expect(config.color).toBe('#f97316');
      expect(config.pulseSpeed).toBe(2.5);
      expect(config.icon).toBe('alert-triangle');
    });

    it('should not pulse for acknowledged alarms', () => {
      const config = getAlarmVisualConfig('CRITICAL', 'ACKED');

      expect(config.pulseSpeed).toBe(0);
      expect(config.opacity).toBe(1);
    });

    it('should pulse for return-to-normal unacknowledged', () => {
      const config = getAlarmVisualConfig('HIGH', 'RTN_UNACK');

      expect(config.pulseSpeed).toBe(2.5);
      expect(config.opacity).toBe(0.5);
    });

    it('should reduce opacity for normal state alarms', () => {
      const config = getAlarmVisualConfig('MEDIUM', 'NORMAL');

      expect(config.pulseSpeed).toBe(0);
      expect(config.opacity).toBe(0.5);
    });
  });

  describe('standing critical alarms', () => {
    const critical = (state: Alarm['state'], overrides: Partial<Alarm> = {}): Alarm => ({
      id: `TRUCK_SHIPPING.PT001.PV-HIHI-${state}`,
      tagId: 'TRUCK_SHIPPING.PT001.PV',
      tagName: 'Shipping Truck Articulation',
      type: 'HIHI',
      state,
      priority: 'CRITICAL',
      value: 40,
      threshold: 38,
      timestamp: 0,
      disposition: 'IN_SERVICE',
      ...overrides,
    });

    it('counts an active critical, acknowledged or not, but not one that returned to normal', () => {
      expect(isStandingCriticalAlarm(critical('UNACK'))).toBe(true);
      expect(isStandingCriticalAlarm(critical('ACKED'))).toBe(true);
      expect(isStandingCriticalAlarm(critical('RTN_UNACK'))).toBe(false);
      expect(isStandingCriticalAlarm(critical('UNACK', { disposition: 'SHELVED' }))).toBe(false);
      expect(isStandingCriticalAlarm(critical('UNACK', { priority: 'HIGH' }))).toBe(false);
    });

    it('keeps the Critical alarms active banner off once every critical has returned to normal', () => {
      const summary = summarizeAlarms([critical('RTN_UNACK')]);
      // Still listed, still awaiting acknowledgement, still in the Critical tile...
      expect(summary.critical).toBe(1);
      expect(summary.unacknowledged).toBe(1);
      // ...but no longer an active condition.
      expect(summary.standingCritical).toBe(0);
      expect(summarizeAlarms([critical('RTN_UNACK'), critical('ACKED')]).standingCritical).toBe(1);
    });
  });
});
