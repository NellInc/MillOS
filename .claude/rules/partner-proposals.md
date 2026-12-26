---
description: The partner's priced proposals, shipments and the playtest instruments
paths:
  - "src/simulation/*[pP]roposal*"
  - "src/simulation/shipmentPlan*"
  - "src/stores/{partnerProposalStore,programmeCommitment}*"
  - "src/systems/partnerProposalRuntime*"
  - "src/systems/__tests__/plantMeasure*"
  - "src/components/*[pP]roposal*"
---

## Partner Proposals and the Plant's Measures

The plant floor is played through the AI partner (D-080). A floor decision
arrives as a proposal card (`PartnerProposalCards.tsx`, at the top of the AI
panel's Decisions tab and in the phone panel): every answer priced, the
partner's choice marked, a window on the game clock. Unanswered, the partner's
choice runs, except on the two kinds that would commit the mill to something new
(`capacity`, `size`): there nothing changes, and the record says nobody answered
(D-158). A game hour later the record prices every answer again, and the shift
review lists the comparison.

| File | Responsibility |
|------|----------------|
| `src/simulation/partnerProposals.ts` | Pure core: `PROPOSAL_KINDS` (programme, commitment, service, dispatch, forfeit, intake, incident, temper, capacity, size; a kind is one entry), pricing, defaults, the hour-later comparison, `DELEGATION_EVIDENCE` |
| `src/simulation/dispatchProposal.ts`, `intakeProposal.ts`, `incidentProposal.ts`, `temperProposal.ts`, `capacityProposal.ts`, `sizeProposal.ts` | Kinds with modules of their own; the last two are a buyer's contract (D-159) and the next programme taken larger (D-160) |
| `src/simulation/partnerMemory.ts`, `partnerQuestions.ts` | What the partner remembers of how each kind came out, and the one matter it may raise at a shift's end (D-161); wiped where it is shown. `src/chronicle/levelOffer.ts` does the same for its level in the Chronicle |
| `src/simulation/unsettled.ts`, `src/systems/unsettledRuntime.ts` | The unsettled mill, chosen on the Chronicle charter (D-162): a road pace for each shift and wear limits, drawn from the charter's seed. Nothing of it runs in a settled mill, the default, or in benchmarks, replays and trials |
| `src/stores/partnerProposalStore.ts` | Open and settled proposals; each kind's "Ask me" or "Decide and tell me" |
| `src/systems/partnerProposalRuntime.ts` | `stepPartnerProposals`, the tick's one call: raises, expires, carries out answers, writes comparisons |
| `src/simulation/shipmentPlan.ts` | `planShipment`: which order a truck loads and how much (pure; trucks fill to capacity, `fill`) |
| `src/stores/programmeCommitment.ts` | The running programme: the HUD's goal, in committed tonnes (D-094) |

**The ask rule (D-082).** The dock sets this plant's tonnes. A kind is asked
only if the ten-shift harness has an arm where the other answer wins and one
where it loses; otherwise the partner decides and says what the other answer
would have cost. Today `commitment`, `intake`, `capacity` and `size` are asked. A
new kind decides until `DELEGATION_EVIDENCE` names both arms, and the harness checks every
claim written there, a null claim ("no arm found it") included; incidents are
read per incident kind (`INCIDENT_DELEGATION_EVIDENCE`), whose null claims the
kind-level check skips. The record
judges each kind by the partner's own rule (the early programme: nothing late
first, then net). Where a record's comparison is fixed by arithmetic
(programme hold, service run on, forfeit keep) it states what each answer cost
and names no better one; those kinds are measured on arm totals instead
(`armWorse`).

**The three instruments** (`docs/development.md`, "Playtest instruments").
`npm test` skips all of them.

| Command | What it runs |
|---------|--------------|
| `npm run playtest:plant` | The real tick and stores for whole shifts at pace 30, no browser: per shift and per arm, what the plant made, shipped, earned and spent (`src/systems/__tests__/plantMeasure.playtest.test.ts`). Plain, it runs the older arms a, b and c; the no-input figures quoted here and in the decision log come from `-- --suite=partner` (arm p) |
| `npm run playtest:chronicle` | Whole chronicles on that plant, and the tuning gates (the Chronicle probe) |
| `npm run playtest:surfaces` | A built app in headless Chromium, played as a player; takes the capture lock |

Rules that keep it honest:

1. **Prices come from one function.** The button and the hour-later record
   call the same pricing, so the record never disagrees with what the player
   was shown.
2. **Nothing is priced in line tonnes.** Measured, a mill or packer outage or
   the line rate moves no shipped kilogram: about 52 t of stock sits between
   the mills and the packers. Price in truck slots, grade against the order's
   minimum, lateness and money, and re-measure before claiming otherwise.
3. **Inert in benchmarks.** The tick skips `stepPartnerProposals` in benchmark
   runtime and replays, and benchmarks keep the old truck rule, no bench and
   open silo valves, so frames and budgets do not move.
4. **A run with no input delivers every order on time.** The harness pins it
   (`npm run playtest:plant -- --suite=partner`, arm p: 52 on time, none late,
   net 42,593.2, ten A); a kind whose default breaks it is a bug. The same
   holds with the default season running (arms `season` and `seasons`).
5. **Chance is seeded** (`seededUnit`); the core reads no store and no clock.

