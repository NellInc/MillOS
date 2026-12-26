---
description: How to measure, capture and compare without fooling yourself
paths:
  - "scripts/**/*.mjs"
  - "src/runtime/**"
  - "src/components/performance/**"
  - "src/components/RuntimeController.tsx"
---

## Measuring a Visual or Performance Change

### An absent term reads as exactly 1.000, and that is the tell

Code that looks correct and never runs is the cheapest bug to find once you are
looking for it, and one of the most expensive to find by reading. The shader
compiles, the geometry is built, the attributes are right, and the term
contributes nothing.

**Run the control in the same session and divide.** A term that is working
returns a ratio like 1.4 or 0.6. A term that is not there returns **1.000, to as
many decimal places as the buffer holds, and the exactness is the signal.** Read
an exact-zero delta as "this term is inert", never as "this term is cheap".

We already have the rig for this and should use it deliberately:

| Instrument | Use |
|---|---|
| `window.__MILLOS_RUNTIME__.setPerfDebug({...})` | Toggle a whole subsystem at runtime |
| `PERF_SYSTEMS` in `run-performance-benchmark.mjs` | Named isolation aliases (`--disable-systems=`) |
| `--compare-scada` | Worked example of a paired A/B that prints its own delta |

Rules that come with it:

1. **Toggle at runtime, not by editing a constant and rebuilding.** Two builds
   differ by more than your variable. One page load, one variable.
2. **Never take the ratio from an averaged sample.** Averaging hides the
   exactness that is the whole signal.
3. **Where a scale is applied decides what it scales.** On `iblIrradiance` it
   misses the probe; on `reflectedLight` it misses clearcoat. Only at the final
   composite is there one number that is the whole of what the pixel will be.
4. **Agreement between two derivations is not confirmation.** Two inputs wrong
   in opposite directions cancel and agree beautifully. Agreement says the
   machinery is sound; it says nothing about the inputs.

### The check must load the real assembly

A measurement is verified by the things it makes; what breaks is usually the way
those things are wired together, which the measurement cannot see. A tool that
hand-copies a table from the code under test verifies a copy that drifts.

`validSceneNames()` in `capture-art-review.mjs` is the pattern to follow: it
parses `BENCHMARK_SCENES` out of the real `runtimeMode.ts` rather than
duplicating the list, because the runtime silently coerces an unknown scene to
`overview` and a stale copy would produce confidently mis-framed evidence.

Corollary: **read what the assembly says about itself.** A non-empty
`consoleErrors` / `pageErrors` / `failedRequests` array is a finding, not noise.
`evaluateBudgets` enforces this as the `pageClean` check; anything added to
`BENIGN_DIAGNOSTIC_PATTERNS` needs a comment saying why it cannot mask a real
failure.

### A file that does not ship cannot be fixed

`npm run validate:reachability` (`scripts/audit-module-reachability.mjs`) answers
one question: does this module reach the browser? It is a gate, not a probe, and
it exists because pass 4 spent an afternoon converting 129 materials in
`infrastructure/FactoryWalls.tsx` before discovering nothing imports it.

**Run it before editing an unfamiliar file.** 91 of the repo's 475 production
modules are unreachable, each listed in `KNOWN_DEAD` with a reason - including
whole superseded subsystems (`components/ambient/*`, the `Instanced*` machine
tree, `conveyors/CompactConveyorSystem.tsx`) that look exactly like live code.

It reads TWO independent signals and reports disagreement rather than a guess:

| signal | says | is blind to |
|---|---|---|
| the import graph from `src/main.tsx` and `src/school/main.tsx` | whether any path reaches the module | tree-shaking - a barrel re-exporting a dead component is still an edge |
| a distinctive string in `dist/assets/` | what actually survived the build | files whose strings are all shared, or all inlined into a caller |

Verdicts: `alive`, `tooling` (a spec a script reads - `depthRegistry.ts`,
`shaderContracts.ts`), `types-only` (no runtime footprint by construction),
`tree-shaken` (imported, but nothing of it survived), `dead`, and `graph-miss`
(shipped but unreachable, which means the tool missed an edge and FAILS the gate
rather than being filtered away).

`--why=<path>` prints the shortest import chain keeping a module alive, and
`--list` prints every module with its verdict.

**Uniqueness is SUBSTRING uniqueness.** The first build of the gate tested marker
strings for exact equality while searching `dist/` by substring, so
`Machines.tsx` - dead for two passes - was reported as shipping on the strength
of `text-[10px] text-red-400`, a substring of a longer className in the then-live
`VotingPanel.tsx` (since removed). Four dead files read as alive that way.

### A visibility flag is not a visibility answer

`Object3D.visible` is the object's OWN flag. three's `projectObject` returns at
the first invisible ancestor and never descends, so a mesh under a hidden group
costs nothing to draw however its own flag reads.

`audit-scene-models.mjs` warned about 53 zero-opacity meshes "drawn every frame
and contributing nothing" for three passes. Every one was a forklift's cargo
inside a group that is hidden while there is nothing to carry: the check was
right and its premise was false. `inspectObjects` now reports `visibleInTree`
alongside `visible`, and both the `zero-opacity` and `invisible-material` checks
gate on it. **A standing warning that never changes is a hypothesis about the
instrument as much as about the scene.**

### A smoothstep span decides whether the term exists at all

`machineSurfaces.ts` records this from below: a zero-datum grime ramp saturates
on the plansifters at y 9 and evaluates to nothing. Pass 5 hit it from above.
`applyVehicleSurface`'s `grimeCeiling` is a WORLD-METRE height at which the film
has faded out completely, and a truck cab was given 1.15 on the reasoning that a
washed cab carries less than a trailer's 1.75. The cab spans y 1.0-3.2 m, so the
whole part sat above the ceiling: the audit reported the material shaded, and the
cab's mean luminance moved from 81.69 to 81.70. At 2.2 it moves 380 pixels at a
mean delta of 4.5.

**Both ends of a span are a claim about where the geometry is.** Check the
part's actual world height before choosing either.

### Everything that moves reads one clock

What is drawn is a function of the render clock (or the game clock), never of
`performance.now()`, `Date.now()` or a count of drawn frames (a frame-count throttle
that only paces work is fine: the hold's 60 catch-up frames settle it). `holdFrame` pins the
render clock and redraws with delta 0 while seconds of wall time pass, so anything
on the wall clock moves between held shots and the measurement credits it to the
change under test. Taken from Small Magic (D-122), where every effect is placed
from its age on one clock, so pause and rewind come free. Audio cooldowns may
stay on the wall clock: they draw nothing.

The finder is free: every surface run keeps its held shots, and the off arm's two
(`<scene>-off.png` against `-off-late.png`, one redraw apart and no toggle between)
differ only where something ignores the hold; a `--control` run makes all four
comparable. The on pair brackets both toggles, so a toggle's own residue shows
there. The forklift crew heartbeat ignored the hold (0.03-0.18% of milling,
interior and sifting, an operator stepping off and on the cab); it now runs on
`forkliftCrewNow`.

### Renders must not overlap

Every script that renders takes `.capture.lock` first, via
`scripts/lib/capture-lock.mjs`. Two headless Chromium instances on one GPU do
not fail: they each run at roughly half speed, and the frame rate in the report
becomes a measurement of the other process. Since this repo fans out agents that
capture independently, that is the normal case rather than an edge case.

The lock is re-entrant through the `MILLOS_CAPTURE_LOCK_PID` environment
variable, so a script may spawn a child that also renders. **A new rendering
script must acquire the lock**, and should hold it across any `npm run build` it
performs, because `dist/` is shared state too.

The lock does not solve the related hazard: **an A/B taken an hour apart on a
shared tree attributes four other passes' work to your change.** One page load,
one variable, or it is not a comparison.

### This machine drifts ~2 ms; do not trust a smaller effect

Measured 2026-08-15, `overview` at `--duration=8 --warmup=5`, four control runs
interleaved with four treatment runs, nothing else holding the capture lock:

| control run | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| average frame | 11.80 ms | 11.10 ms | 10.62 ms | 9.91 ms |

**1.89 ms of drift across identical runs, monotonically decreasing** - roughly
19% of the frame, almost certainly shader cache and clock ramp warming up. The
practical consequences:

1. **A separate-process A/B cannot resolve an effect smaller than about 2 ms.**
   Below that you are measuring how warm the machine was, not your change.
2. **Interleave arms, and run at least three pairs.** Two pairs of the punctual
   light A/B showed the lights costing 0.4-0.7 ms; two more pairs reversed the
   sign and the mean landed at +0.05 ms. Two pairs would have shipped a
   confident, wrong number.
3. **The drift is monotonic, so a control-then-treatment order flatters the
   treatment.** Alternate, or randomise.
4. Report the control-only spread alongside any delta. A delta smaller than the
   spread is not a result.

### Check `load` before believing a FAIL

`.capture.lock` serialises renderers against each other. It cannot stop a
backup, a VM, or another repo's test suite from taking the CPU, so every
benchmark result now carries a `load` field and the summary warns above 3.0
runnable per core. Measured on one commit, same day:

| load / core | overview | water |
|---|---|---|
| 6.38 | 63.7 FPS | 48.5 FPS **FAIL** |
| 1.46 | 99.8 FPS | 74.5 FPS PASS |

The same commit failed and passed purely on machine load. **A red benchmark is
not a regression until you have looked at `load`** - and if it is above the
threshold the answer is to re-run later, never to relax the budget.

### GitHub runs the tests with Node 22 and counts every line (2026-12-26)

This Mac has Node 24. CI has 22.23.4, `--coverage` and two workers, and two things
come out differently there:

- **Time.** Every call, branch and turn of a loop is counted: the grass layout took
  1.7 times as long, the ground map 3.4 times, and sixteen copies in a loop 2.4 times
  what the same sixteen took written out. A limit that is met with room here can be
  missed there.
- **The last digit.** Some sums round the other way. A checksum of floats that was
  pinned with Node 24 fails there: in `floraPlanting.test.ts` by the width of one
  clump of flowers out of 8,937.

Two such tests were reported as settled after a run with Node 24. Both would have
failed at the next push, and the site is not published while a test fails. So run a
test with a time limit or a checksum of floats as CI does before you call it settled:

```bash
CI=1 VITEST_MAX_WORKERS=2 path/to/node-v22.23.4/bin/node node_modules/vitest/vitest.mjs run --coverage --coverage.reporter=lcov <file>
```

When a test comes near its limit, look first at what it pays for without asking. In
three tests at 85 to 100 % of theirs, most of the time went into painting the 35
shared pictures, which every file that loads `sharedMaterials.ts` does again (148 test
files), or into rays that tried every triangle of a building. Import
`src/test/blankPictures.ts` first where nothing looks at a picture, and take the meshes
from `meshPieces` (`src/test/meshPieces.ts`) where a test looks along hundreds of
lines. The same checks then took 12 to 40 % of the time.

GitHub's own machines differ by a factor of 2.3. A test that needs over half its
limit on a fast one fails on a slow one.

### Judge a picture that has the pixels the player gets (2026-12-26)

On a 2x screen the game draws 0.8 pixels a point on Low, 1.2 on Medium, 1.5 on
High and 1.7 on Ultra (`canvasDpr`). On a page at device scale 1, Low falls to
its floor of 0.5, which is 2.56 times fewer pixels. A strip of such a picture,
enlarged six times without smoothing, went to Nell unlabelled, and a flour sack
looked "like Ps1". Take pictures at device scale 2, as `capture-art-review.mjs`
does, and say under every picture you show how far it is enlarged.

### Program counts are not comparable across runs

`renderer.info.programs` counts *cached* programs and keeps climbing as
materials stream in, so the same scene reported 163 programs at a 5-second
sample and 218 at 10 seconds. Worse, hiding lights *raised* the count from 218
to 274, because the new light configuration compiles fresh permutations while
the originals stay cached. Read program count as "how many variants this
configuration has touched", never as a cost that went down.

That +56 is still informative: it is how many of our material programs are
light-configuration-dependent.

