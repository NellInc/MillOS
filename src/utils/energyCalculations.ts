/**
 * Energy Calculations Utility
 *
 * Shared instantaneous power-demand models for the factory simulation.
 * Used by EnergyDashboard and the unified game tick (campaign energy cost).
 */

import { MachineType, MachineData } from '../types';
import { lineOverdrive, OVERDRIVE_ENERGY_SLOPE } from '../simulation/machineLoad';
import { translate } from '../i18n';
import { energyCalculationsMessages as messages } from './energyCalculations.messages';

/**
 * Electrical demand by machine type (kW).
 * Running = full operation, Idle = standby demand.
 */
/** Simulated grid carbon intensity, shared so every panel prints one kg CO2/h. */
export const SIMULATED_GRID_INTENSITY_KG_PER_KWH = 0.4;

export const MACHINE_ENERGY_CONSUMPTION: Record<MachineType, { running: number; idle: number }> = {
  [MachineType.SILO]: { running: 2, idle: 0.5 },
  [MachineType.ROLLER_MILL]: { running: 45, idle: 2 },
  [MachineType.PLANSIFTER]: { running: 25, idle: 1.5 },
  [MachineType.PACKER]: { running: 15, idle: 1 },
  [MachineType.CONTROL_ROOM]: { running: 5, idle: 5 },
};

const MACHINE_TYPE_LABEL_KEYS = {
  [MachineType.SILO]: 'typeSilo',
  [MachineType.ROLLER_MILL]: 'typeRollerMill',
  [MachineType.PLANSIFTER]: 'typePlansifter',
  [MachineType.PACKER]: 'typePacker',
  [MachineType.CONTROL_ROOM]: 'typeControlRoom',
} as const satisfies Record<MachineType, keyof typeof messages.en>;

/**
 * Machine type display names for UI. Each entry is a getter, so a read
 * resolves in the language active at that moment rather than at import.
 */
export const MACHINE_TYPE_LABELS = {} as Record<MachineType, string>;
for (const type of Object.values(MachineType)) {
  Object.defineProperty(MACHINE_TYPE_LABELS, type, {
    enumerable: true,
    get: () => translate(messages, MACHINE_TYPE_LABEL_KEYS[type]),
  });
}

/**
 * The tariff the operations campaign bills energy at (tickCampaign): peak from
 * 09:00 to 21:00 inclusive of the minute 21:00, off-peak otherwise. Game
 * prices, unsourced. Every panel that prints a rate reads it here.
 */
export const PEAK_TARIFF_PER_KWH = 0.15;
export const OFF_PEAK_TARIFF_PER_KWH = 0.08;
const PEAK_START_MINUTE = 9 * 60;
const PEAK_END_MINUTE = 21 * 60;

export const isPeakTariffMinute = (minuteOfDay: number): boolean =>
  Number.isFinite(minuteOfDay) &&
  minuteOfDay >= PEAK_START_MINUTE &&
  minuteOfDay <= PEAK_END_MINUTE;

/** The rate per kWh billed at this minute of the day. */
export const energyTariffPerKwh = (minuteOfDay: number): number =>
  isPeakTariffMinute(minuteOfDay) ? PEAK_TARIFF_PER_KWH : OFF_PEAK_TARIFF_PER_KWH;

/**
 * The line rate above which a working unit's demand rises (machineLoad
 * lineOverdrive): the one above-100% penalty the bill applies.
 */
export const OVERDRIVE_THRESHOLD_RATE = 1;

/** The multiplier the line rate puts on a working unit's demand; 1 at or below 100%. */
export const lineEnergyFactor = (lineRate: number): number =>
  lineOverdrive(Number.isFinite(lineRate) ? lineRate : 1, OVERDRIVE_ENERGY_SLOPE);

/** Lowest load of a unit that is working (machineLoad.ts targets 50 + line rate * 30). */
const WORKING_LOAD_FLOOR = 50;

export interface MachineEnergyBreakdown {
  baseEnergy: number;
  loadFactor: number;
  warningPenalty: number;
  maintenancePenalty: number;
  finalEnergy: number;
}

/**
 * Calculate instantaneous power demand for a machine based on its current state.
 * Includes load factor, warning status, and maintenance penalties.
 */
export function getMachineEnergy(machine: MachineData, lineRate = 1): number {
  return getMachineEnergyDetailed(machine, lineRate).finalEnergy;
}

/**
 * Get a detailed demand breakdown for a machine including all modifiers.
 */
export function getMachineEnergyDetailed(
  machine: MachineData,
  /** The line rate: above 1 a working unit runs past its rating (machineLoad lineOverdrive). */
  lineRate = 1
): MachineEnergyBreakdown {
  const consumption = Object.prototype.hasOwnProperty.call(MACHINE_ENERGY_CONSUMPTION, machine.type)
    ? MACHINE_ENERGY_CONSUMPTION[machine.type]
    : { running: 20, idle: 1 };

  // Maintenance penalty calculation
  // 0 or negative = overdue, uses 25% more energy
  // 0-24 hours = soon due, uses 5-25% more energy (linear)
  // >24 hours = well maintained, normal energy
  let maintenancePenalty = 1.0;
  if (
    typeof machine.maintenanceCountdown === 'number' &&
    Number.isFinite(machine.maintenanceCountdown)
  ) {
    if (machine.maintenanceCountdown <= 0) {
      maintenancePenalty = 1.25; // 25% penalty when overdue
    } else if (machine.maintenanceCountdown < 24) {
      // Linear interpolation from 5% to 25% penalty as maintenance becomes due
      maintenancePenalty = 1.05 + (1 - machine.maintenanceCountdown / 24) * 0.2;
    }
  }

  // A non-finite load must not poison the campaign's energy cost with NaN.
  const rawLoad = machine.metrics.load;
  const load = Number.isFinite(rawLoad) ? Math.min(100, Math.max(0, rawLoad)) : 0;

  let baseEnergy: number;
  let loadFactor = 1.0;
  let warningPenalty = 1.0;

  switch (machine.status) {
    case 'running':
      // Running machines factor in load - 70-100% based on load
      loadFactor = 0.7 + (load / 100) * 0.3;
      baseEnergy = consumption.running * loadFactor;
      break;
    case 'warning':
      // Running but inefficient: the same load curve, +10% on top.
      loadFactor = 0.7 + (load / 100) * 0.3;
      warningPenalty = 1.1;
      baseEnergy = consumption.running * loadFactor * warningPenalty;
      break;
    // A breakdown ('critical') stops the unit: productionStore freezes it and
    // the material flow stops it processing, so it draws standby power like an
    // idle unit. Billing 80% of running demand let a breakdown barely move the
    // bill and gave a type row counted idle a running-size figure.
    case 'critical':
    case 'idle':
    default:
      baseEnergy = consumption.idle;
      break;
  }

  // Apply maintenance penalty (only affects machines that are running)
  const onLoadCurve = machine.status === 'running' || machine.status === 'warning';
  let finalEnergy = onLoadCurve
    ? baseEnergy * maintenancePenalty * lineEnergyFactor(lineRate)
    : baseEnergy;
  // A working unit's load is at least 50 (machineLoad.ts: 50 + line rate * 30).
  // Below that it is easing toward the idle level because it has no feed (or
  // from idle as it starts), so its demand blends from the working curve to
  // standby: a unit with nothing to work bills the idle figure, not 70% of
  // running. The reported factor is the share of running demand it bills.
  if (onLoadCurve && load < WORKING_LOAD_FLOOR) {
    const share = load / WORKING_LOAD_FLOOR;
    finalEnergy = consumption.idle + (finalEnergy - consumption.idle) * share;
    loadFactor =
      consumption.idle / consumption.running +
      (loadFactor - consumption.idle / consumption.running) * share;
  }

  return {
    baseEnergy: consumption.running,
    loadFactor,
    warningPenalty,
    maintenancePenalty,
    finalEnergy,
  };
}

export interface FacilityBaseLoad {
  lighting: number;
  hvac: number;
  other: number;
  total: number;
  timeDescription: string;
}

/**
 * Calculate base facility load based on time of day.
 *
 * Lighting: 8 kW day to 35 kW night (dawn/dusk transitions 6-8am, 5-7pm)
 * HVAC: 20 kW night to 30 kW morning to 45 kW afternoon peak to 35 kW evening
 * Other: 15 kW constant (security, IT, fire systems)
 */
export function getFacilityBaseLoad(gameTime: number): FacilityBaseLoad {
  // Normalize hour to 0-24 (guard non-finite input from poisoning lighting/HVAC)
  const safeTime = Number.isFinite(gameTime) ? gameTime : 12;
  const hour = ((safeTime % 24) + 24) % 24;

  // Lighting: Full power at night, reduced during day
  let lighting: number;
  let lightingDesc: string;

  if (hour >= 8 && hour < 17) {
    lighting = 8;
    lightingDesc = translate(messages, 'lightingDay');
  } else if (hour >= 6 && hour < 8) {
    const progress = (hour - 6) / 2;
    lighting = 35 - progress * 27;
    lightingDesc = translate(messages, 'lightingDawn');
  } else if (hour >= 17 && hour < 19) {
    const progress = (hour - 17) / 2;
    lighting = 8 + progress * 27;
    lightingDesc = translate(messages, 'lightingDusk');
  } else {
    lighting = 35;
    lightingDesc = translate(messages, 'lightingNight');
  }

  // HVAC: Temperature-based load curve
  let hvac: number;
  let hvacDesc: string;

  if (hour >= 10 && hour < 16) {
    hvac = 45;
    hvacDesc = translate(messages, 'hvacAfternoon');
  } else if (hour >= 6 && hour < 10) {
    hvac = 30;
    hvacDesc = translate(messages, 'hvacMorning');
  } else if (hour >= 16 && hour < 22) {
    hvac = 35;
    hvacDesc = translate(messages, 'hvacEvening');
  } else {
    hvac = 20;
    hvacDesc = translate(messages, 'hvacNight');
  }

  // Other: Constant base systems
  const other = 15;

  return {
    lighting,
    hvac,
    other,
    total: lighting + hvac + other,
    timeDescription: translate(messages, 'timeDescription', {
      lighting: lightingDesc,
      hvac: hvacDesc,
    }),
  };
}

export interface EmergencyLoad {
  lighting: number;
  hvac: number;
  baseSystems: number;
  total: number;
}

/**
 * Calculate emergency-mode electrical demand.
 * Only 30% lighting + 50% HVAC + base systems (approximately 42-53 kW).
 */
export function getEmergencyLoad(baseLoad: FacilityBaseLoad): EmergencyLoad {
  const lighting = (Number.isFinite(baseLoad.lighting) ? baseLoad.lighting : 0) * 0.3;
  const hvac = (Number.isFinite(baseLoad.hvac) ? baseLoad.hvac : 0) * 0.5;
  const baseSystems = (Number.isFinite(baseLoad.other) ? baseLoad.other : 0) + 10; // Extra for emergency systems

  // Unrounded, as every other demand is: rounding the total left the parts the
  // dashboard lists (10.5 + 10 + 25) short of the 46 kW it billed.
  return {
    lighting,
    hvac,
    baseSystems,
    total: lighting + hvac + baseSystems,
  };
}

/**
 * Whole-site electrical demand (kW): the single figure the energy dashboard
 * shows and the operations campaign bills. During an emergency the machines are
 * held and the site drops to emergency-mode facility load.
 */
export function getSiteDemandKw(
  machines: MachineData[],
  gameTime: number,
  emergencyActive: boolean,
  /** The line rate the campaign bills at (machineLoad lineOverdrive); 1 reads as rated. */
  lineRate = 1
): number {
  const facility = getFacilityBaseLoad(gameTime);
  if (emergencyActive) return getEmergencyLoad(facility).total;
  return (
    machines.reduce((sum, machine) => sum + getMachineEnergy(machine, lineRate), 0) + facility.total
  );
}

export interface MachineTypeEnergyStats {
  type: MachineType;
  label: string;
  runningCount: number;
  idleCount: number;
  warningCount: number;
  overdueCount: number;
  totalEnergy: number;
  nominalRunning: number;
  nominalIdle: number;
}

/**
 * Aggregate instantaneous demand statistics by machine type.
 */
export function getMachineEnergyByType(
  machines: MachineData[],
  /** The line rate, so the rows bill the above-100% penalty the site figure does. */
  lineRate = 1
): MachineTypeEnergyStats[] {
  const stats: Map<MachineType, MachineTypeEnergyStats> = new Map();

  // Initialize stats for all machine types
  for (const type of Object.values(MachineType)) {
    const consumption = MACHINE_ENERGY_CONSUMPTION[type];
    if (consumption) {
      stats.set(type, {
        type,
        label: MACHINE_TYPE_LABELS[type],
        runningCount: 0,
        idleCount: 0,
        warningCount: 0,
        overdueCount: 0,
        totalEnergy: 0,
        nominalRunning: consumption.running,
        nominalIdle: consumption.idle,
      });
    }
  }

  // Aggregate machine data
  for (const machine of machines) {
    const stat = stats.get(machine.type);
    if (stat) {
      stat.totalEnergy += getMachineEnergy(machine, lineRate);

      if (machine.status === 'running') {
        stat.runningCount++;
      } else if (machine.status === 'warning') {
        stat.warningCount++;
      } else {
        stat.idleCount++;
      }

      if (
        typeof machine.maintenanceCountdown === 'number' &&
        Number.isFinite(machine.maintenanceCountdown) &&
        machine.maintenanceCountdown <= 0
      ) {
        stat.overdueCount++;
      }
    }
  }

  // Filter to only types with machines and sort by electrical demand.
  return Array.from(stats.values())
    .filter((s) => s.runningCount + s.idleCount + s.warningCount > 0)
    .sort((a, b) => b.totalEnergy - a.totalEnergy);
}
