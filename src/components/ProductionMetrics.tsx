import React, { useState, useEffect, useRef } from 'react';
import { AreaChart, Area, ResponsiveContainer } from 'recharts';
import { useProductionStore } from '../stores/productionStore';
import { useSafetyStore } from '../stores/safetyStore';
import { useGameSimulationStore } from '../stores/gameSimulationStore';
import { BAG_WEIGHT_KG, MachineType, MachineData } from '../types';
import { formatFixed } from '../i18n';

interface MetricsData {
  time: string;
  throughput: number;
  efficiency: number;
  quality: number;
}

export const bagsPerHourToTonnesPerHour = (bagsPerHour: number): number => {
  const safeBagsPerHour = Number.isFinite(bagsPerHour) ? Math.max(0, bagsPerHour) : 0;
  const tonnesPerHour = (safeBagsPerHour / 1000) * BAG_WEIGHT_KG;
  if (!Number.isFinite(tonnesPerHour)) return Number.MAX_VALUE;
  if (tonnesPerHour > Number.MAX_VALUE / 10) return tonnesPerHour;
  return Math.round(tonnesPerHour * 10) / 10;
};

// Energy consumption by machine type (kWh when running)
const MACHINE_ENERGY_CONSUMPTION: Record<MachineType, { running: number; idle: number }> = {
  [MachineType.SILO]: { running: 2, idle: 0.5 }, // Ventilation, monitoring, conveyors
  [MachineType.ROLLER_MILL]: { running: 45, idle: 2 }, // Heavy motors for grinding
  [MachineType.PLANSIFTER]: { running: 25, idle: 1.5 }, // Sifting vibration motors
  [MachineType.PACKER]: { running: 15, idle: 1 }, // Packaging line, conveyors
  [MachineType.CONTROL_ROOM]: { running: 5, idle: 5 }, // Always on - computers, displays
};

// Calculate energy for a single machine based on its current state
function getMachineEnergy(machine: MachineData): number {
  const consumption = Object.prototype.hasOwnProperty.call(MACHINE_ENERGY_CONSUMPTION, machine.type)
    ? MACHINE_ENERGY_CONSUMPTION[machine.type]
    : { running: 20, idle: 1 };

  // Maintenance penalty: machines close to or overdue for maintenance use more energy
  // maintenanceCountdown: hours until maintenance needed (lower = more overdue)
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

  let baseEnergy: number;
  switch (machine.status) {
    case 'running': {
      // Running machines also factor in load - higher load = more energy
      const safeLoad = Number.isFinite(machine.metrics.load)
        ? Math.max(0, Math.min(100, machine.metrics.load))
        : 0;
      const loadFactor = 0.7 + (safeLoad / 100) * 0.3; // 70-100% based on load
      baseEnergy = consumption.running * loadFactor;
      break;
    }
    case 'warning':
      // Warning state - running but potentially inefficient (slightly higher energy)
      baseEnergy = consumption.running * 1.1;
      break;
    case 'critical':
      // Critical - still consuming but erratically
      baseEnergy = consumption.running * 0.8;
      break;
    case 'idle':
    default:
      baseEnergy = consumption.idle;
      break;
  }

  // Apply maintenance penalty (affects running machines more than idle)
  return machine.status === 'idle'
    ? baseEnergy // Idle machines don't get penalty
    : baseEnergy * maintenancePenalty;
}

// Calculate base facility load (lighting, HVAC, etc.) based on time of day
function getFacilityBaseLoad(gameTime: number): { lighting: number; hvac: number; other: number } {
  // Normalize hour to 0-24
  const safeGameTime = Number.isFinite(gameTime) ? gameTime : 0;
  const hour = ((safeGameTime % 24) + 24) % 24;

  // Lighting: Full power at night (18:00-06:00), reduced during day
  // Dawn/dusk transitions (06:00-08:00, 17:00-19:00) have partial lighting
  let lighting: number;
  if (hour >= 8 && hour < 17) {
    // Daytime - natural light, minimal artificial lighting
    lighting = 8;
  } else if (hour >= 6 && hour < 8) {
    // Dawn - transitioning
    const progress = (hour - 6) / 2; // 0 to 1
    lighting = 35 - progress * 27; // 35 down to 8
  } else if (hour >= 17 && hour < 19) {
    // Dusk - transitioning
    const progress = (hour - 17) / 2; // 0 to 1
    lighting = 8 + progress * 27; // 8 up to 35
  } else {
    // Night - full artificial lighting
    lighting = 35;
  }

  // HVAC: Higher during extreme hours (cold mornings, hot afternoons)
  // Also higher at night for heating/cooling depending on season (simplified)
  let hvac: number;
  if (hour >= 10 && hour < 16) {
    // Peak afternoon - cooling load
    hvac = 45;
  } else if (hour >= 6 && hour < 10) {
    // Morning ramp-up
    hvac = 30;
  } else if (hour >= 16 && hour < 22) {
    // Evening cool-down
    hvac = 35;
  } else {
    // Night - reduced but still maintaining temp
    hvac = 20;
  }

  // Other base load: Emergency systems, fire suppression standby, security, IT
  const other = 15;

  return { lighting, hvac, other };
}

export const ProductionMetrics: React.FC = () => {
  // Get real metrics from the stores
  const storeMetrics = useProductionStore((state) => state.metrics);
  const machines = useProductionStore((state) => state.machines);
  const safetyMetrics = useSafetyStore((state) => state.safetyMetrics);
  const emergencyActive = useGameSimulationStore((state) => state.emergencyActive);
  const gameTime = useGameSimulationStore((state) => state.gameTime);

  // Calculate real-time metrics based on actual store data
  const liveMetrics = React.useMemo(() => {
    // The unified tick owns the packer-derived bags/hour figure. The metrics
    // card only converts that conserved value into display units, so the HUD,
    // SCADA, target widget, and chart cannot tell different production stories.
    const bagsPerHour = Number.isFinite(storeMetrics.throughput)
      ? Math.max(0, storeMetrics.throughput)
      : 0;
    const tonnesPerHour = bagsPerHourToTonnesPerHour(bagsPerHour);
    const bagsPerMinute = Math.round(bagsPerHour / 60);

    // REAL ENERGY CALCULATION
    // During emergency stop, machines are idle so calculate normally (they're set to idle)
    // Calculate total machine energy consumption
    const machineEnergy = machines.reduce((total, machine) => {
      return total + getMachineEnergy(machine);
    }, 0);

    // Get facility base load based on time of day
    const baseLoad = getFacilityBaseLoad(gameTime);

    // During emergency, only emergency lighting and minimal HVAC
    const energyUsage = emergencyActive
      ? Math.round(baseLoad.lighting * 0.3 + baseLoad.hvac * 0.5 + baseLoad.other + 10) // Emergency mode
      : Math.round(machineEnergy + baseLoad.lighting + baseLoad.hvac + baseLoad.other);

    return {
      throughput: emergencyActive ? 0 : tonnesPerHour,
      efficiency: storeMetrics.efficiency,
      quality: storeMetrics.quality,
      uptime: storeMetrics.uptime,
      bagsPerMinute: emergencyActive ? 0 : bagsPerMinute,
      energyUsage,
    };
  }, [storeMetrics, machines, emergencyActive, gameTime]);

  const [data, setData] = useState<MetricsData[]>(() => [
    {
      time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      throughput: liveMetrics.throughput,
      efficiency: liveMetrics.efficiency,
      quality: liveMetrics.quality,
    },
  ]);

  // Track previous efficiency for trend calculation. The delta is committed
  // from an effect, not computed inside render: a render-phase ref write ran
  // twice under StrictMode and the second pass always read +0.0%.
  const safeEfficiency = Number.isFinite(storeMetrics.efficiency) ? storeMetrics.efficiency : 0;
  const [efficiencyDiff, setEfficiencyDiff] = useState(0);
  const prevEfficiencyRef = useRef(safeEfficiency);
  useEffect(() => {
    setEfficiencyDiff(safeEfficiency - prevEfficiencyRef.current);
    prevEfficiencyRef.current = safeEfficiency;
  }, [safeEfficiency]);
  const efficiencyTrend =
    efficiencyDiff >= 0
      ? `+${formatFixed(efficiencyDiff, 1)}%`
      : `${formatFixed(efficiencyDiff, 1)}%`;

  // Calculate time since last safety incident
  const getTimeSinceIncident = () => {
    if (
      typeof safetyMetrics.lastIncidentTime !== 'number' ||
      !Number.isFinite(safetyMetrics.lastIncidentTime)
    )
      return 'Clean record';
    const elapsed = Math.max(0, Date.now() - safetyMetrics.lastIncidentTime);
    const seconds = Math.floor(elapsed / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
  };

  // Keep the latest metrics in a ref so the sampling interval can read them
  // without being torn down and recreated on every metric change. Listing the
  // metric values as effect deps restarted the 5s timer on each update, so a
  // metric that changed faster than 5s could starve the chart of new points.
  const latestMetricsRef = useRef({
    throughput: liveMetrics.throughput,
    efficiency: storeMetrics.efficiency,
    quality: storeMetrics.quality,
  });
  latestMetricsRef.current = {
    throughput: liveMetrics.throughput,
    efficiency: storeMetrics.efficiency,
    quality: storeMetrics.quality,
  };

  // Update chart data with real metrics (single stable 5s interval)
  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      const newPoint: MetricsData = {
        time: now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        ...latestMetricsRef.current,
      };

      setData((prev) => [...prev.slice(-29), newPoint]);
    }, 5000); // Increased from 2s to 5s to reduce re-renders

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="space-y-1.5">
      {/* Live KPIs */}
      <div className="grid grid-cols-3 gap-1">
        <div className="bg-slate-800/50 rounded p-1.5 border border-slate-700/50">
          <div className="text-[0.6875rem] text-slate-300 uppercase">Throughput</div>
          <div className="text-base font-bold text-white font-mono leading-tight">
            {liveMetrics.throughput}
          </div>
          <div className="text-[0.6875rem] text-slate-300">t/hr</div>
        </div>
        <div className="bg-slate-800/50 rounded p-1.5 border border-slate-700/50">
          <div className="text-[0.6875rem] text-slate-300 uppercase">Efficiency</div>
          <div className="text-base font-bold text-green-400 font-mono leading-tight">
            {liveMetrics.efficiency}%
          </div>
          <div
            className={`text-[0.6875rem] ${efficiencyTrend.startsWith('+') ? 'text-green-400/80' : 'text-red-400/80'}`}
          >
            {efficiencyTrend}
          </div>
        </div>
        <div className="bg-slate-800/50 rounded p-1.5 border border-slate-700/50">
          <div className="text-[0.6875rem] text-slate-300 uppercase">Quality</div>
          <div className="text-base font-bold text-purple-400 font-mono leading-tight">
            {liveMetrics.quality}%
          </div>
          <div className="text-[0.6875rem] text-purple-300/80">Grade A</div>
        </div>
      </div>

      {/* Mini Charts */}
      <div className="bg-slate-800/30 rounded p-1.5 border border-slate-700/30">
        <div className="flex items-center justify-between mb-0.5">
          <span className="text-[0.6875rem] text-slate-300">Recent production</span>
          <span className="text-[0.6875rem] text-cyan-400 flex items-center gap-0.5">
            <span
              className="w-1 h-1 bg-cyan-400 rounded-full animate-pulse motion-reduce:animate-none"
              aria-hidden="true"
            />
            Live
          </span>
        </div>
        <div
          className="h-10"
          role="img"
          aria-label={`Recent production throughput chart showing a current value of ${liveMetrics.throughput} tonnes per hour`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <defs>
                <linearGradient id="throughputGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06b6d4" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#06b6d4" stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area
                type="monotone"
                dataKey="throughput"
                stroke="#06b6d4"
                strokeWidth={2}
                fill="url(#throughputGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        {/* Accessible data table for screen readers */}
        <table className="sr-only">
          <caption>Recent sampled production throughput data</caption>
          <thead>
            <tr>
              <th>Time</th>
              <th>Throughput (t/hr)</th>
              <th>Efficiency (%)</th>
              <th>Quality (%)</th>
            </tr>
          </thead>
          <tbody>
            {data.slice(-5).map((point, idx) => (
              <tr key={idx}>
                <td>{point.time}</td>
                <td>{formatFixed(point.throughput, 1)}</td>
                <td>{formatFixed(point.efficiency, 1)}</td>
                <td>{formatFixed(point.quality, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Secondary Stats */}
      <div className="grid grid-cols-3 gap-1 text-center">
        <div className="bg-slate-800/30 rounded p-1">
          <div className="text-sm font-bold text-orange-400 font-mono leading-tight">
            {liveMetrics.bagsPerMinute}
          </div>
          <div className="text-[0.6875rem] text-slate-300">bags/min</div>
        </div>
        <div className="bg-slate-800/30 rounded p-1">
          <div className="text-sm font-bold text-blue-400 font-mono leading-tight">
            {liveMetrics.uptime}%
          </div>
          <div className="text-[0.6875rem] text-slate-300">uptime</div>
        </div>
        <div className="bg-slate-800/30 rounded p-1">
          <div className="text-sm font-bold text-yellow-400 font-mono leading-tight">
            {liveMetrics.energyUsage}
          </div>
          <div className="text-[0.6875rem] text-slate-300">kWh</div>
        </div>
      </div>

      {/* Safety Metrics */}
      <div className="bg-gradient-to-r from-green-900/30 to-emerald-900/30 rounded p-1.5 border border-green-700/30">
        <div className="flex items-center gap-1 mb-1">
          <svg
            aria-hidden="true"
            className="w-2.5 h-2.5 text-green-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
            />
          </svg>
          <span className="text-[0.6875rem] font-medium text-green-400">Safety</span>
        </div>
        <div className="grid grid-cols-3 gap-1 text-center">
          <div className="bg-slate-900/50 rounded p-1">
            <div className="text-sm font-bold text-green-400 font-mono leading-tight">
              {safetyMetrics.safetyStops}
            </div>
            <div className="text-[0.6875rem] text-slate-300">stops</div>
          </div>
          <div className="bg-slate-900/50 rounded p-1">
            <div className="text-sm font-bold text-emerald-400 font-mono leading-tight">
              {safetyMetrics.routeConflicts}
            </div>
            <div className="text-[0.6875rem] text-slate-300">evasions</div>
          </div>
          <div className="bg-slate-900/50 rounded p-1 min-w-[60px]">
            <div className="text-[0.6875rem] font-bold text-teal-400 font-mono leading-tight whitespace-nowrap h-4 flex items-center justify-center">
              {getTimeSinceIncident()}
            </div>
            <div className="text-[0.6875rem] text-slate-300">elapsed</div>
          </div>
        </div>
        {safetyMetrics.safetyStops === 0 && (
          <div className="mt-1 text-center">
            <span className="text-[0.6875rem] text-green-400/90 flex items-center justify-center gap-0.5">
              <span
                className="w-1 h-1 bg-green-500 rounded-full animate-pulse motion-reduce:animate-none"
                aria-hidden="true"
              />
              All safe
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
