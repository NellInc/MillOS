---
description: Forklift crews, manual driving, loads and trips
paths:
  - "src/**/*orklift*"
  - "src/components/CommunityLife.tsx"
  - "src/components/workers/workerPose*"
  - "src/components/mobile/{MobileControlsOverlay,MobileFirstPersonController}*"
---

## Forklift Crews and Driving

**Decision (2026-10-31, Nell):** forklifts are crewed. This reverses the v0.40 "uncrewed"
vehicles; `HUMAN_PRESENCE_POLICY.vehicleOperators` is `true` and `validate:community`
requires it. The retired seated-operator components stay banned by name.

- Each forklift has a roster operator (`src/constants/forkliftCrewLayout.ts`). Their routine is
  an ordinary four-hour mill loop whose first stop is the driving spell; their personal hour
  holds at both ends of it until the forklift is parked at its crew point
  (`src/simulation/forkliftCrew.ts`). Because a held hour leaves the timing sweep, an operator's
  strip must be clear of everyone by distance alone; `forkliftCrew.test.ts` checks it.
- Unmanned, a forklift works nothing: walking pace to its crew point (or the spot its displaced
  operator waits at), stop reason `scheduled`. It never goes up a dock spur (the door is shut with
  no trailer docked): it turns standing at the spur's hold point onto the leg back
  (`unmannedSpurTurn`).
- A truck stops short of a forklift under manual control that its body would sweep over its
  stopping distance of route ahead (`manualForkliftInTruckPath`, `truckSweepAheadMeets`), and for
  no other; autopilot forklifts are the dock interlock's business.
- First person, E or a left click boards any forklift in reach and leaves it; in the cab R raises and Q lowers the forks, and Space jumps on foot (D-050) (`forkliftDriveStore.ts`,
  `forkliftManualDrive.ts`). On a phone a Drive button does it (`MobileControlsOverlay.tsx`,
  with the fork and Step down buttons) and the D-pad drives (`MobileFirstPersonController.tsx`); the forklift turns the camera with the cab, so a controller that
  writes the camera's rotation each frame must fold that turn in. A crewed forklift's operator
  steps off and waits; on leaving, the forklift steers back to its lane and returns to them.
  Escape frees the mouse and keeps the driver in the seat; the next click only takes the mouse
  back. A forklift that cannot be boarded says why beside it, and a held one says why in the cab
  (`src/simulation/vehicles/driverHold.ts`).
- Driven, a forklift gives way as the autopilot does (slows within 6 m of anyone on foot, stops
  within 3.5 m, forward and in reverse) and logs a near miss once per approach
  (`forkliftManualDrive.ts`). Lined up at one of its stations, E or a click in the cab (the
  phone's work button) runs the autopilot's own pick or drop, so the pallet counts as a trip;
  forks wrong or above a crawl, it is refused with an error line (`requestWork`,
  `forkliftWork.ts`). Elsewhere the press steps the driver down. The hall's walls stop a driven
  forklift, which passes only the two service doors (`forkliftManualWorld.ts`); fences, hedges
  and staff-facility walls do not yet (D-095). There is no per-forklift efficiency figure:
  it read as a number about the operator (D-100).
- CommunityLife steps the crew and places people; the forklift writes a seated operator's root
  after it moves (`forkliftCrewStore.ts`). If CommunityLife stops stepping (heartbeat), forklifts
  stand for 2.5 s, then work as if crewed, so nothing waits on an operator who is not there.
  The heartbeats and the 2.5 s run on the render clock (`forkliftCrewNow`), never
  `performance.now()`: a held frame must not read as the crew stopping (D-122).
- Every trip moves a load that stands at a station before and after it (D-060,
  `forkliftCargoStations.ts`, drawn by `ForkliftCargoLoads.tsx`): a pick needs its load there, a
  drop needs room, and the pallet changes hands at engagement, never fading. Picks and drops are
  driven by `forkliftWork.ts` (stop a metre short, creep in, back 1.6 m out, then turn). An
  operator finishes the job in hand: loaded, the forklift never reports itself parked, so the held
  hour waits until the load is delivered or put back (`forkliftSpellEndTask`); people
  on foot ahead stop it (`pedestrian-yield`). The seated operator's grip and gaze come from
  `forkliftDriveCue` via `motion.drive` (`workerPose.ts` `applyDrive`).

