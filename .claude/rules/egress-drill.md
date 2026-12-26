---
description: The fire drill, its egress zones and the restart after a stop
paths:
  - "src/systems/*[eE]gress*.ts"
  - "src/systems/__tests__/*[eE]gress*"
  - "src/stores/gameSimulationStore*"
  - "src/components/accessibility/**"
  - "src/constants/accessibilityLayout.ts"
  - "src/components/ui-new/panels/SafetyPanel*"
  - "src/components/MillScene.tsx"
  - "src/agent/adapters/runtime/runtimeCommandHandlers.ts"
---

## Emergency Egress Verification Drill

The site has anonymous local personnel, crewed forklifts and autonomous trucks (see `npm run validate:community`).
The drill remains an automated egress-verification sequence, not a simulated worker evacuation.
Personnel hold their current safe positions during the stop (a forklift operator stays seated in
the stopped cab); the zone results do not certify an
evacuation. Working if the drill stops movement and reports only verified egress zones. It is started from the Safety panel
(`src/components/ui-new/panels/SafetyPanel.tsx`, Controls tab) or through the agent command
`simulation.start-fire-drill`.

### How It Works

Before "START DRILL", while the Safety panel's controls are open, each zone's step-free route
and refuge draw on the floor (`accessibility/EgressRouteFloor.tsx`), red where a stopped
forklift stands on it. When triggered via "START DRILL":

1. **Production stops** - `startEmergencyDrill()` calls `stopProduction()` and records a simulated `fire_drill` safety event
2. **Mobile equipment stops** - every forklift is held for the stop
3. **Exit signs light up** - `DrillExitSigns` (`accessibility/DrillExitSigns.tsx`) hangs a lit running-figure sign over each service egress point: a waiting one swells and fades every 1.6 s with an amber lamp along its foot, a checked one holds bright with a green lamp
4. **Zones are verified in sequence** - `src/systems/egressDrillSequencer.ts`, on game time (one zone per 120 game seconds, so P holds it and pace scales it), marks each zone through `markZoneVerified(zoneId)`; the Safety panel shows "X/Y zones verified". `recordDrillZoneCheck` writes each zone's result (`clear`, `alternative`, `blocked`, `unverified`), the forklifts that blocked it and the plant-clock time into the drill's safety event
5. **Drill ends** - automatically when every zone is verified, or on "END DRILL". The forklifts are released but the line stays idle until RESTART LINE (`restartLine`), as after CLEAR EMERGENCY (D-096: releasing a stop must not restart the machinery). The Safety panel lists the last four finished drills with their zone results and the forklifts in the way (`src/systems/drillHistory.ts`), read from the saved safety events

No alarm is started by the drill; `endEmergencyDrill()` silences the stop alarm unless the forklift-only stop holds it.

### Service Egress Points (`SERVICE_EGRESS_POINTS`)

| Zone | Position | Exit |
|------|----------|------|
| Front Service Egress | x=37, z=52 | Level personnel door beside the shipping dock |
| Back Service Egress | x=37, z=-52 | Level personnel door beside the receiving dock |
| West Service Egress | x=-42, z=-20 | West service door |
| East Service Egress | x=42, z=-20 | East service door |

Every zone verifies only on a clear step-free route (`src/systems/accessibleEgress.ts`).
The dock decks are a metre up, so the front and back zones go out by the personnel
doors (`PERSONNEL_DOORS` in `src/constants/accessibilityLayout.ts`, drawn by
`accessibility/StepFreeExits.tsx`; the shell leaves their openings), at the end of
the east walkway. A zone whose route has a stopped forklift on it verifies on its
agreed alternative; with both blocked it waits and says why (D-062).

### Key Files

| File | Responsibility |
|------|----------------|
| `src/stores/gameSimulationStore.ts` | Drill state, metrics, `SERVICE_EGRESS_POINTS`, `markZoneVerified()` |
| `src/components/accessibility/DrillExitSigns.tsx` | The four lit exit signs; where they hang is in `exitSignLayout.ts` |
| `src/components/MillScene.tsx` | `ServiceEgressMarkers` starts the drill's sequencer |
| `src/components/accessibility/EgressRouteFloor.tsx` | Routes and refuges on the floor, red where a forklift blocks one |
| `src/systems/egressDrillSequencer.ts` | Game-time verification sequencer |
| `src/systems/drillHistory.ts` | Past drills for the Safety panel and the shift review, and the player's route guess kept on the drill's event |
| `src/components/ForkliftSystem.tsx` | Emergency stop enforcement (drill mode forces stop) |
| `src/components/ui-new/panels/SafetyPanel.tsx` | START/END DRILL and RESTART LINE controls with zone progress |
| `src/agent/adapters/runtime/runtimeCommandHandlers.ts` | `simulation.start-fire-drill` agent capability |

### Drill Metrics Interface

```typescript
interface DrillMetrics {
  active: boolean;
  startTime: number;
  verifiedZoneIds: string[];
  totalZones: number;
  verificationComplete: boolean;
  finalTimeSeconds: number | null;
}
```

### Store Functions

- `startEmergencyDrill(totalZones?)` - Begins the drill, stops production and forklifts, initialises metrics (defaults to `SERVICE_EGRESS_POINTS.length`)
- `endEmergencyDrill()` - Ends the drill, releases the forklifts, resets metrics, records any zone never reached as `unverified`; the line stays idle
- `resolveEmergency()` - Clears a facility stop the same way: interlock and forklifts released, machines idle
- `restartLine()` - The separate, deliberate restart: returns every unit the stop idled to its recorded status (refused while a stop or drill holds; `selectRestartPending` says whether one is owed)
- `markZoneVerified(zoneId)` - Records one verified zone; sets `verificationComplete` and `finalTimeSeconds` on the last one

