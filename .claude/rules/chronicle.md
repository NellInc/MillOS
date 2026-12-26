---
description: The Chronicle campaign layer and the rules that keep it honest
paths:
  - "src/chronicle/**"
  - "src/components/chronicle/**"
  - "src/stores/chronicle*"
  - "src/systems/__tests__/chronicle*"
  - "docs/CHRONICLE.md"
---

## The Mill Chronicle

A long-arc campaign layer borrowed from Clarus Victoria's *Predynastic Egypt*
and *Egypt: Old Kingdom*. Design and fit rules: `docs/CHRONICLE.md`. It is inert
until the player signs a charter in the Chronicle workspace, so benchmarks,
captures and pre-existing tests see the plant unchanged. A charter runs 27 or 63
shifts (D-084); at pace 30 that is about 7.2 or 16.8 real hours at 1x.

| File | Responsibility |
|------|----------------|
| `src/chronicle/engine.ts` | Pure reducers: shift close, events, forecasts, trials, plans, delegation, fire |
| `src/chronicle/*.ts` | Data and rules per system (charter, plans, crop years, contractors, trials, ledger, scoring) |
| `src/chronicle/schedule.ts` | The two lengths: the short form places everything at floor(shift x 27/63) |
| `src/chronicle/measuredPlant.ts` | The plant as the probe measured it; every figure that rests on the plant's output (fund share, trial tonnage) reads it |
| `src/chronicle/avoided.ts`, `grainStamp.ts`, `temper.ts` | Costs plans avoided (D-091); the crop penalty read from the grain being milled; the tempering answer the partner's card sets (D-117) |
| `src/chronicle/eventDeck.ts`, `history.ts`, `quiz.ts` | Authored content; history notes are source-checked; the quiz leads with questions from the player's own record, first attempt only, options in seeded order (D-104) |
| `src/systems/__tests__/chronicleProbe.playtest.test.ts` | The probe: whole chronicles on the real tick (idle, attentive and skilled styles, both lengths) and the tuning gates. `npm run playtest:chronicle`; `npm test` skips it |
| `src/chronicle/valley.ts`, `keptChronicles.ts` | The valley number, its link and the valley of the week; the last twelve finished Chronicles, saved as ids and figures in a record of their own, `src/stores/keptChroniclesStore.ts` (never renumber an epilogue message key or rename a rank title) |
| `src/chronicle/workSites.ts`, `src/stores/finishedWorks.ts` | Where each finished plan stands (its machines, or a place on foot), or that it has no place yet; a new plan goes on one of the two lists. The machine cards, the HUD and the walking map read it |
| `src/stores/chronicleStore.ts` | Persisted store; performs engine commands on other stores |
| `src/stores/chronicleResults.ts`, `src/components/chronicle/ChronicleEnding.tsx` | Medals, eras and works told once; the ending dialog |
| `src/chronicle/funnel.ts` | Local-only playtest funnel (`localStorage['millos-chronicle-funnel']`): per charter, shifts closed, outcome, sessions, own vs delegated decisions. It only observes, and is not installed in benchmark runtime |
| `src/components/chronicle/` | Workspace tabs and the decision dialog host |

Rules that keep it honest:

1. **It never creates goods, revenue or orders.** It reads closed shift reports
   and answers with bounded modifiers (`ChronicleEffect`) that the central tick
   multiplies in. New effects go through that one type. Its fund is kept in
   the plant's own currency (`CURRENCY_TO_FUND` 1) and fed a share of measured
   net (D-083); a tempering choice is the partner's floor card, not a Chronicle
   payment.
2. **All chance is seeded** through `src/chronicle/rng.ts`, keyed by
   `(seed, stream, index)`. Never `Math.random` in the engine.
3. **Detect a new shift by report id, not by count**: `reports` is capped at 12.
4. **Anything the Chronicle raises, it can recover.** Incidents it raises are
   owned and restorable; a duct fire can always be cleaned by hand. A state with
   no way out is a bug.
5. **Recipe thresholds are tight** (strong white 95, community 92, semolina 90;
   semolina is shown as cornmeal, D-102). Check any new quality penalty against
   them; `modules.test.ts` pins the crop years (the wet year costs 5).
6. **Every mark must be read.** A choice's `marks` go into the record; register
   each in `src/chronicle/record.ts` and give it a reader beyond its leaning (an
   event or choice condition, a variant, an echo, an epilogue slide or the long
   night). `steward.test.ts` fails on a mark that is set and never read, and on
   a default choice that costs anything. Choices cost fund or know-how only:
   the desks of attention are cut (D-093).
7. **Presentation supports English and Brazilian Portuguese.** Workspace,
   event, history and quiz copy uses `src/i18n` catalogues and read-time getters.
   Canonical engine values and saved English records stay unchanged; the guarded
   presentation adapter translates recognised historical records at display time.
   Datalinks history and search follow live language changes too. Working if a
   locale switch changes visible copy without rewriting IDs, outcomes or receipts.
8. **Nothing about the crew is a number.** Part three's crew
   (`src/chronicle/governance.ts`) are anonymous roles with a temperament, a
   value, a preference and a need. Their votes and objections follow from
   those, and the record says when a need was met or outvoted; no score, meter
   or loyalty value of a person may be added. Every standing condition prints
   its way out ("To clear:"), so rule 4 holds by construction, and a tie in the
   assembly carries a move off a red line or off a condition's step (D-107).
9. **Tuning is measured, not assumed.** A number that rests on what the plant
   ships comes from `measuredPlant.ts`. After a plant change, run the probe,
   copy its `measured` line there and run the gates again
   (`docs/CHRONICLE.md`, "Measured tuning (2026-11-13, item 4.1)"). A gate that passes
   on fixed inputs proves nothing: the probe runs the real tick.

