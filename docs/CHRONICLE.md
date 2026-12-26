# The Mill Chronicle

A long-arc campaign layer for MillOS, borrowed from Clarus Victoria's
*Predynastic Egypt* (2016-2019) and *Egypt: Old Kingdom* (2018). Both games were
read from their shipped data (Predynastic's Lua event scripts and JSON tables;
Old Kingdom's JSON configs and string tables) rather than from memory. Source
file names are cited below as `PE:` and `OK:`.

The Chronicle sits **above** the existing operations campaign. It never moves
material, never credits a shipment, never writes an order's shipped mass, and
never edits a QC result after the fact. It reads the evidence the campaign has
already recorded and answers with bounded modifiers, a fund, decisions and
history. Every number it shows can be traced to a source.

## Design lens

The player this was built for has 109 Predynastic saves across 2017, 2021 and
2026, always on the four starting options the game marks "Recommended for
beginners", and chose every "Historical choice" setting in Old Kingdom. So the
Chronicle leads with Predynastic's rhythm and legibility (few numbers, every
number explained, crises warned in advance, costs on the button, history
everywhere) and takes individual mechanics from Old Kingdom.

## Fit rules (what every borrow had to pass)

| Constraint in MillOS | Consequence for the Chronicle |
|---|---|
| Continuous time; the end of a run window (shift) is the only turn-like beat | The Chronicle's "turn" is a closed shift report. Durations are counted in shifts |
| Evidence-only crediting, mass conservation, cosmetic cues never invent goods | The fund is derived from the recorded shift contribution; nothing creates kg, revenue or orders |
| Anonymous personnel, synthetic roles only, no trust/wellbeing score | Nothing scores people. Contractors are firms; customers are organisations |
| Determinism (no `Math.random` in the campaign store; reproducible captures) | All chance runs through a seeded generator keyed by (seed, stream, shift index) |
| "Season" already means the three-shift workplace campaign | Harvest variation is called the **crop year** |
| Workplace replay and improvement trials own the clock | The Chronicle observes nothing while either is active |
| Benchmarks and captures must stay stable | The Chronicle is inert until the player signs a charter |
| No taglines or helper text | Costs and effects are the button labels; explanations live in Datalinks |

## The beat

* **Turn** = one closed `ShiftCampaignReport` (8 game hours).
* **Crop year** = 9 shifts (3 game days).
* **Chronicle length** = 7 crop years (63 shifts, 21 game days). Standard pace
  (1x) is 30 game seconds per real second (`simulation/pace.ts`), so a shift is
  16 real minutes and the Chronicle about 16.8 real hours at 1x, or 4.2 at the
  fastest pace, 4x. Afterwards the mill continues as an endless sandbox
  (PE: `general_gameover_end` "Inspect the city").
* **A short chronicle** (D3, item 4.2) is chosen on the charter: 27 shifts,
  about 7.2 real hours at 1x. The charter preselects it until a chronicle has
  been finished, then the length last finished. `src/chronicle/schedule.ts` places everything
  scheduled on its clock by `onSchedule`, the full shift times 27/63 rounded
  down, so each still happens, in order, at the same share of the way through.
  The trial windows are four shifts (the Great Programme five), and each
  tonnage is set from the measured pace (item 4.1, "Measured tuning
  (2026-11-13)" below). Plans cost what they cost in a full chronicle, so a short
  chronicle buys less of the tree. A save stores
  `charter.length` only for a short chronicle; absent is the full one.

  | Scheduled | Full | Short |
  |---|---|---|
  | Crop-year turns (7 years) | 0, 9, 18, 27, 36, 45, 54 | 0, 3, 7, 11, 15, 19, 23 (years of 3, then 4) |
  | Standby cover, court short weight | 3, 6 | 1, 2 |
  | Culvert mason, switchgear survey | 17, 26 | 7, 11 |
  | Valley meeting, quarry stone | 33, 36 | 14, 15 |
  | The Wet Harvest | announced 9, 11 to 18, 123,000 kg | announced 2, 4 to 8, 72,000 kg |
  | The Inspection | announced 18, 20 to 24, 3 clean closes | announced 6, 8 to 11, 2 clean closes |
  | The Bakers' Rush | announced 27, 29 to 36, 123,000 kg | announced 10, 12 to 16, 72,000 kg |
  | Grid Winter | announced 32, 38 to 45, 123,000 kg | announced 10, 16 to 20, 72,000 kg |
  | The Great Programme | announced 48, 50 to 59, 172,000 kg | announced 19, 21 to 26, 96,000 kg |
  | The long night | announced 52, decided 54 | announced 21, decided 23 |
  | Epilogue | 63 | 27 |

  The one three-shift crop year comes first, where it sets the quota baseline,
  so steady dispatch meets every later quota. Event `minShift` and `maxShift`
  are read on the same clock. Forecast leads, lapses, install times and the
  standing conditions' runs are not compressed. Grid Winter is announced six
  shifts ahead in both forms (review 2, finding 8). In 63 shifts that leaves
  time to install an energy plan; in 27 it buys notice only, since wind and
  heat recovery are Regional plans, which a short chronicle reaches at shift
  23 to 27: six shifts to see the goal and its cap and to bring output per
  hour up before the window. A short chronicle has the same era gates and the same
  rank ladder. It cannot reach Federated: installs run one at a time, and the
  twelve shortest installs before it take 31 shifts at a firm's ordinary speed;
  on the probe every attentive and skilled 27-shift run reached Regional, none
  Federated. So an era scores as the share of its length's own ladder
  (`eraPoints` in `scoring.ts`): 3 an era in 63 shifts, 4 an era in 27, and the
  top of either ladder 12 (review 2, finding 10).

## Currencies

Predynastic spends *culture* on discoveries and *authority* on hard decisions.
The Chronicle keeps two currencies and drops authority: a "mandate" meter would
be a trust score of the workforce.

| Currency | Earned from (each is a ledger source) | Spent on |
|---|---|---|
| **Co-op fund** (kept in the plant's currency) | Reinvestment share (0.70%) of each closed shift's net, the net the shift review prints (`shiftMargin`: grain and parts bought are costs, grain still held is credited back); loyalty premium from warm customers (0.12% of their revenue); every cost an installed plan avoided, in full (item 4.3); event outcomes | Plant upkeep, forecast mitigations, event choices, improvement installs, contractor retainers |
| **Know-how** | Shift grade (A 6, B 4, C 3, D 2, F 1); each batch that passes a test the player ran (a batch earns once in a chronicle; a test any other hand ran, the lab bench's own or an agent's or the partner's, earns nothing, `chronicleStore` qcTestKeys); first read of a history note; first correct quiz answer; trial and challenge medals | Improvement plans (the discovery tree) |

The fund ledger and the plant economics both render as source breakdowns
(PE: `source_types.txt` — every resource lists cells, population, events,
trading, technologies, consumption).

## Systems

### 1. Site charter (start options) — PE `bonuses.txt`, OK `game_params.txt`

Five columns, three choices each. Each choice is tagged *Beginner*,
*Historical* or *Hard*; harder choices add to the final score.

| Column | Beginner | Historical (+1) | Hard (+2, Fortune +3) |
|---|---|---|---|
| Grain supply | Cooperative growers: steady crop years | Open market: wider variation | Marginal harvests: poorer years |
| Plant condition | Recently overhauled: wear x0.85 | Working plant: wear x1.0 | Tired machinery: wear x1.25 |
| Customers | Loyal locals: start warm | Mixed book: start neutral | Demanding buyers: start cool |
| Fortune | Kind: good events more often, never two bad in a row | Even | Hard: bad events more often |
| Chronicle mode | Historical campaign (trials and events) | No trials (events only, +0) | Sandbox (no events or trials, +0) |

Training mode is offered after the first failed trial or challenge (PE
`start_training`): fund costs -25%, every forecast 25 points less likely,
final score -2.

The charter also asks whether the mill is settled or unsettled (D-162). Settled
is the default and changes nothing. In an unsettled mill each shift's road has a
pace (35 in 100 quick, 35 slow, and never more than three slow ones in a row)
and a worn unit may fail before its limit, so the partner's cards show a range
and name the fact that is missing. Both are drawn from the charter's seed; the
score is worked out the same way, and a trial never runs on it.

### 2. Eras of the mill — PE `social_*.txt`

| Era | Requires | Bonus |
|---|---|---|
| Village mill | start | none |
| Cooperative mill | 3 improvements, 40 know-how earned | reinvestment +5% |
| District mill | 6 improvements, 90 know-how earned, 1 trial passed | wear x0.97 |
| Regional mill | 9 improvements, 160 know-how earned, 2 trials passed, standing 4 | energy x0.97 |
| Federated cooperative | 12 improvements, 240 know-how earned, 3 trials passed, standing 6 | reinvestment +5%, production x1.02 |

Era changes unlock history notes and further improvement columns.

### 3. Improvement plans (the discovery tree) — PE `technologies.txt`, OK `improvements.txt` (Cost / Rent / Bonus)

Each plan costs know-how to *plan*, fund to *install*, takes shifts to install
and charges **upkeep** every shift (Old Kingdom's *Rent*). Effects feed the
Chronicle effect (production, energy, wear, quality) or the forecast chances.

**Plans as investments (item 4.3, D8).** At each close every installed plan
whose effect lowers a cost the plant books is credited what it kept off the
books, in full ("Costs plans avoided" in the ledger, beside each plan's upkeep
in the Ledger tab's plan table): energy plans the booked energy less what it
would have been (`energyCost * (1 / m - 1)`), wear plans the parts and work
orders (`(partsCost + maintenanceCost) * (1 / w - 1)`), split between plans by
their own effect (`src/chronicle/avoided.ts`). A paired control on the real
tick confirms the energy path: wind and heat recovery together book exactly
0.94 x 0.96 of the energy. Production, quality and relief plans lower no booked
cost (the dock sets the tonnes), so they earn nothing here. Wind (60, upkeep 2),
heat recovery (45, upkeep 1) and vibration monitoring (20, upkeep 1) are priced
on what the probe's runs credited them (about 9.9, 6.5 and 4.9 a shift): at
those prices every install with 11 closes left paid back within them. The wear
credit is the formula applied to the parts and work orders the plant booked. Over
ten shifts the paired control books 315 of parts with no plan and none under the
wear plans (24 December; one part, so it shows the direction and not the size).

**Protective works (CS5, 23 December 2026).** Drainage works, the aspiration
upgrade, the standby generator and the haulage agreement cost nothing to keep.
Each guards against one warning, whose damage over a whole chronicle came to 11,
3, 8 and 1 fund by the engine's own price, against 301, 435, 561 and 324 of
upkeep. `modules.test.ts` holds each to the price of buying off every warning
of its kind expected from mid-run. Their cards also print what else they count
towards, read from the code that uses it (`planLinks.ts`): drainage prepares the
intake for the long night and answers the culvert mason; the generator prepares
the roller floor; aspiration opens the plansifter retrofit; the haulage
agreement opens the hauliers' contracts (`millTerms.ts`). The install prices are
unchanged. A mill holding all four keeps 23 more fund a shift, so warm customers
pay 0.12% of their revenue into it and not 0.18% (`LOYALTY_PREMIUM_SHARE`). That
share moves no price; lowering `REINVESTED_PER_MEASURED_SHIFT` would have
repriced every event and forecast.

### 4. Contractors with paired traits — OK `architect_features.txt`

Three firms are offered each crop year. Each has one strength and one weakness
from different groups; magnitudes are rolled inside the Old Kingdom ranges.

| Group | Strength | Weakness | Applies to |
|---|---|---|---|
| Cost | Thrifty: install cost -10..30% | Wasteful: +5..15% | install fee |
| Effect | Diligent: effect +10..30% | Neglectful: -5..15% | improvement effect, forecast relief and the library's know-how; not crop relief, which is whole |
| Risk | Careful: snag chance -20..60% | Reckless: +10..30% | completion snag |
| Speed | Expeditious: shifts -10..30% | Passive: +5..15% | install duration |

Without a contractor the in-house crew installs at baseline cost and +50%
duration.

### 5. Crop years — PE `history_sahara_depletion`, `random_fertile_year`, `random_drought`

Every receiving lot is stamped with crop attributes (moisture %, protein %,
falling number) drawn from the current crop year. The QC laboratory's
measurements come from the lots under test instead of fixed constants, and a
poor year takes quality points off wheat recipes until the grain is treated.
The numbers are set against the recipe thresholds (strong white 95, community
flour 92, corn semolina 90) and the plant's stamp, at most 99.5 on an unworn
line and about 99.2 serviced (`productPathQuality`):

| Crop year | Wheat penalty | Consequence (unworn line) | Response |
|---|---|---|---|
| Wet | 5 | strong white fails (94.5); community flour and semolina pass | the floor's temper card, drying a shift's wheat first (plan item 7.7, below), the dryer plan, or moisture meters (-1), which make strong white on a serviced line (99.2 - 5 + 1 = 95.2). Recipes belong to the customers' orders, so there is no recipe to switch |
| Sprouted | 9 (2 treated) | every wheat recipe fails (90.5) | a blending event (120), blend in place (200), blending-bins plan (each 97.5), or mill corn |
| Dry | 0 | none: the plant tempers every lot to its reading | none needed |

**Tempering (plan item 7.7).** A wet year is no longer paid off from the fund.
Under a charter, once a shift, when any wheat silo's grain reads wet (silo by
silo, `worstBinPenalty` in `simulation/lotQuality.ts`; until 13 November the
silos' mean, which refused intake could hold under the trigger while wet lots
still fed the line), the partner raises a temper card
(`simulation/temperProposal.ts`, kept on the crop year by `chronicle/temper.ts`):
**Temper as it comes** (flour carries the year's 5 points) or **Dry first, then
temper** (none, at the energy the drying books at the tariff, a game price).
An answer covers one shift's wheat and reaches the rolls after the plant's
2-hour rest (Kansas State MF-2353 gives 2 to 24 hours and a target of about
15%; `stores/millingSources.ts`); until then the line mills grain tempered as
before. The card is priced on the worst silo's grain milled unmixed, on the
line's stamp projected to the end of the wheat the answer covers
(`projectedStampBase`), against the open orders' minimums and every wheat
recipe's on the unrounded stamp, since an answer outlasts the order of the
moment. Measured
on the real tick (`plantFloor.playtest.test.ts`, `MILLOS_PLANT_TEMPER_OUT`,
ten shifts from the start of a wet year): tempered as it comes, 0 of 16
strong-white orders made, 15 forfeits, net 15,822; dried every shift, 16 of
19, 2 forfeits, energy +1,022, net 41,105; the partner's choice the same. The
record never ranked the other answer above the partner's, so by the ask rule
the partner decides and tells. The silos never ran short in any arm, so the rest
never withholds grain; it is priced as the hours before the change reaches the
flour. A dry year carries no penalty (there was never one to pay off): the
plant tempers every lot to about 15% from its intake reading, and adding water
costs nothing this plant charges, so a dry-year card would have one answer and
is not raised.

The wet-intake event points at the card: **Hire a mobile dryer** (77, one shift
of drying, `REFERENCE_DRYING_COST` in `temper.ts`) makes the
card's drying free for three shifts; **Blend with stored grain** (38, half the
dryer's price) halves it for three shifts; neither treats the year. The
falling-number event answers a sprouted year only. A save that paid a wet year
off before keeps it treated, and its notices still read (`legacyWording.ts`).
The dryer plan still relieves a wet year outright; meters keep their point.

Drying books energy, and a wet year can fall in Grid Winter's window (crop year
four, in either length; wet for 178, 378 and 570 of 2,000 charter seeds under
cooperative, open-market and marginal grain, and for none of the probe's seeds
101 to 108). Grid Winter's cap was set on a plant that dries nothing: on the
final probe run the buyers' Wet Harvest windows, mostly dried, read 0.0076 to
0.0098 a kg against 0.0065 to 0.0084 for Grid Winter's. So a trial's energy goal reads the close's
energy less the drying the temper answers reported since the last close
(`answerTemper`'s `dryingCost`, kept as `dryingSinceClose` until the close,
`trialEnergyCost`). `systems/temperRuntime.ts` `runTemper` passes the cost it
books, and the goal reads "energy at most 0.008 per kg, drying excluded" on the
trial card while the trial is announced and while it runs.

The wet penalty was 6 until item 4.6, when meters could not save strong white
(99.5 - 6 + 1 = 94.5). The Overview's crop-year line and a quality trial's card
print each recipe's stamp now against its minimum ("Strong white 94.5 / 95",
`margins.ts`): the line's own stamp (its units' efficiency, so a worn line reads
under the 99.5 ceiling) less the penalty of the grain it is milling, read per
lot as the plant stamps it (`grainStamp.ts` over `simulation/lotQuality.ts`).
A recipe is called out of reach only if a serviced line on the silos' grain
still cannot make it, with what restores it: the treatment, a plan, or
recovering an open incident. Short now but reachable, the line names servicing
the line or milling the silos' grain (fix-up b of item 4c). Since the plant loads an order only from
batches at its minimum, that line is the way out (rule 4); every crop year
either leaves 95 reachable or names a preparation that does, and lasts a
bounded run of shifts (`wetYearMargin.gameplay.test.ts`).

Lots without crop attributes (no signed charter) read exactly as before. The
first crop year is always ordinary. In a historical chronicle the second year is
always wet, because it is the Wet Harvest trial; that overrides the "steady
crop years" promise of Cooperative growers for that one year.

### 6. Forecasts with paid mitigation — OK `random_waterflood_ptah`

A forecast names an existing incident kind, its probability and the shift it is
due. One button reduces the probability at a fund cost ("Construct dams: -X,
chance -Y%"). When due, a seeded roll raises the real incident through
`triggerIncident`, with its real effects. Forecasts wait while a recovery
challenge is active. Kinds: `severe_rain`, `power_sag`, `dust_filter_pressure`,
`delayed_truck`. Each is priced against the damage its relief avoids at the
engine's own price of the incident (`incidentFundCost` on the measured shift):
5, 5, 1 and 1, against 4.75, 4.84, 1.31 and 0.72 avoided at full relief at the
0.70% share. Dust repays a little more than it costs and the storm, grid strain
and road works a little less; near the chance's floor none does (fix-up c of
item 4c; they were 60, 80, 50 and 45 against 16, 15, 5 and 2; then 6, 6, 2 and
1 until the share cuts of 13 November).

### 7. Authored events with the price on the button — PE `random_*.txt`, `tribe_*.txt`

About twenty events. Each has a polarity, preconditions, choices with costs
(locked when unaffordable) and effects with a "N shifts" chip. Every
event carries **Think it over** (PE `events_think`): it waits as an icon until
answered or until it lapses to its default. Selection is seeded with two
Predynastic rules: never the same event twice in a row (`last_random_event`)
and, on Kind fortune, never two negative events in a row
(`was_negative_event`). The previously unwired `triggerCrisis` is used for the
dust-duct fire (below). The food-safety inspector event is Chronicle
bookkeeping only: a crisis, even a low-severity one, puts the whole interface
into its safety state, which is wrong while the player is thinking it over. Incidents an event or forecast raises are owned by
the Chronicle: once acknowledged and mitigated through the operations card,
**Restore controls** resolves them (and clears the storm a severe-rain incident
brought), so a forecast never leaves the shift grade capped at D.

### 8. Upkeep shortfall and austerity — OK `lack_of_production`

When the fund cannot pay upkeep the player chooses between **Conserve
resources** (upkeep halved; production x0.92; wear x1.2; fire risk rises each
shift) and **Forced maintenance** (the shortfall is paid in know-how, 1 per 25
fund). Austerity can also be chosen voluntarily.

### 9. Dust-duct fire — OK `task_fire`

Under austerity a seeded roll can start a smouldering fire in the extraction
ducting through `triggerCrisis('fire', 'high')`: the existing fail-safe stops
production and forklifts. Nobody is hurt and nobody evacuates; the drill policy
stands. **Suppress and clean** (fund cost) schedules `resolveCrisis` after 45
game minutes.

### 10. Customer relationships — PE `tutorial_tribe_action` (friendly trade +20%)

Each customer has a relationship from 0 to 100 (Cool below 34, Warm from 67).
On-time fulfilment raises it, by 6 while cool, 3 while neutral and 1 while
warm, so "Demanding buyers" takes about twelve programmes to warm rather than
five; late commitments and quality failures lower it. An order the plant
forfeits (closed unfulfilled 240 game minutes past due, or by the partner at its
due time when the crop year puts it out of reach) costs what a close with it
late does, once, and earns nothing, so it is never kinder than delivering late.
Warm customers pay a loyalty premium into the fund (0.12% of their recorded
revenue). Relationships do not weight which events appear (an event's draw
weight is its deck weight times the charter's fortune), but one event, "Two
buyers, one slot", appears only while some customer is warm.

### 11. Trials — PE `trial_*.txt`, OK `trial_*_prepare`

Telegraphed two shifts ahead (Grid Winter six, as energy plans take three to
six shifts to install) with the briefing: what the trial asks. Item 4.5 added a
line after it naming what each tests on the plant floor and how to meet it;
D14 cut that line from the announcement and the trial card as advice (13
November). An announcement saved with it still reads and translates (the
definitions keep it as `floor`). A failure names the condition
that broke it ("Energy broke it: 0.0083 per kg against 0.008."; the Inspection
names the close its run broke at and what that close lacked). Saved failures
written before keep their old text and still translate. Grid Winter's cap is
0.008 a kg, judged and printed to four decimals: the partner's default plant
books about 0.0075 to 0.0083 over the window, the same plant taking the early
programme about 0.0069 to 0.0078 (item 4.1). Each runs a
fixed number of shifts, reads only recorded evidence, has a mid-trial pressure
beat at half time, and ends Gold, Silver or Bronze by shifts to spare (PE
`trial_sanctuary.txt` lines 18-21: gold with 7+ of 10 turns spare, silver with
4+). A bronze result states what silver would have needed. Each trial opens
with a historical note and closes with what really happened.

| Trial | Goal (recorded evidence) | Shifts | Gold / Silver spare |
|---|---|---|---|
| The Wet Harvest | Dispatch 123,000 kg with no quality failure during a wet crop year | 7 | 2 / 1 |
| The Inspection | Three consecutive shift closes with a passed QC test a person ran, no quality failure and no unresolved high-severity incident | 4 | 1 / 0 |
| The Bakers' Rush | Dispatch 123,000 kg | 7 | 2 / 1 |
| Grid Winter | Dispatch 123,000 kg at an energy cost of at most 0.008 per kg, drying excluded | 7 | 2 / 1 |
| The Great Programme | Dispatch 172,000 kg with no quality failure | 9 | 2 / 1 |

Each tonnage is `trialKg`: 1.2 times the measured pace (`MEASURED_PLANT.shiftKg`,
20,500 kg since 14 November, 19,500 before) over the shifts gold allows, to the 500 kg. Silver then sits at the
measured pace over seven-shift windows (0.86 for bronze), 1.05 for the Great
Programme, and 0.9 (short windows, no bronze). The dock sets the tonnes (D22),
so the lever that reaches gold is commitment: the partner's early programme,
taken (its card is asked by default, with the partner's pick shown on it; a
skilled player takes it through a tonnage trial's window whatever the pick).
The briefings are templates filled from the goal, so a
re-tune changes the figure in both languages at once.

### 12. Recovery challenge medals

The existing recovery challenges keep their pass/fail record and gain a medal
by simulated minutes to spare: Gold with 180+ of the 360-minute window left,
Silver with 90+, otherwise Bronze (`challengeMedal` in `chronicle/trials.ts`).

### 13. Delegation — OK `decentralization`

Old Kingdom's decentralization grants spontaneous provincial initiatives
("free improvement chance", "free expedition chance"). Here the player
delegates bounded authority to the AI partner in four steps:

| Level | The AI partner may |
|---|---|
| 0 Advise | recommend only |
| 1 Routine | answer routine events with their recommended choice |
| 2 Forecasts | also fund forecast mitigations within 15% of the fund per shift, fund duct-fire suppression, and restore mitigated Chronicle incidents |
| 3 Plans | also start the cheapest affordable improvement install |

A crop treatment the partner answers at level 1 or above may exceed the 15%
share, as duct-fire suppression may: on a charter-sized fund the share never
reached the wet-year dryer, and the untreated year failed strong white.

Every initiative is logged with its reason and can be reversed while it is
still reversible (a mitigation before its forecast is due; an install before it
completes, refunded in full). The trade-off is learning, not punishment:
know-how from decisions the AI partner made is halved. The policy is
deterministic and local; no language model is consulted.

At a shift's end the partner may raise its own level (`chronicle/levelOffer.ts`):
to settle routine events once the player has taken its advice on five running, or
to ask first once the player has reversed two of its initiatives running. It
appears where the partner's matters about cards do, one at a time. Left alone it
goes at the next close; only the player's answer is written to the save.

### 14. History notes and quiz — PE `history_*.txt`, OK `history_en_US`, `ui_quiz`

Milling-history entries join Datalinks under *World and Process Lineage*,
locked until a live event triggers them (first wet crop year, first dust
incident, each era). The notes feed in the Chronicle workspace lists them as
they arrive. A quiz round draws up to ten questions and scores in sacks (`dealQuizRound`). Questions not yet attempted come first, and among them
the round leads with questions built from the player's own record
(`recordQuizQuestions` in `quiz.ts`): what followed a ruling the player made,
what an installed plan changed, and why a failed trial failed, read from its
progress against its goal. Unlocked notes fill the rest. Only the first attempt at a question
can earn know-how, right or wrong (saved in `quizAttempted`; a question first
missed earns nothing when later answered right), and record questions carry
the charter's seed in their id, so a later charter's record starts fresh. Each
question's options are reordered by the seeded generator (`rng.ts`), the same
for a seed in every language.

### 15. Final score and rank — PE `general_scores_rank*`

Score = trial medals (Gold 3, Silver 2, Bronze 1) + challenge medals + era
reached + shift grades + charter difficulty, minus training mode. Ranks run
from "a sack-carrier" to "the spirit of the millstream". Part two adds the
certifier's standing (up to 4) and the long night (3), raising the maximum from
53 to 60; every rank threshold was multiplied by 60/53 and rounded, so a rank
still means the same share of a perfect chronicle.

## Part two: the steward's decisions

A second set of borrows, from three games whose hard choices pay out in
resources and in who stands with you later: *Castles II: Siege and Conquest*
(Interplay, 1992), *Neverwinter Nights 2* (Obsidian, 2006; Crossroad Keep) and
*Dragon Age: Origins — Awakening* (BioWare, 2010; Vigil's Keep). Sources are
cited as `C2:` (the reverse-engineered save format on ModdingWiki, and
contemporary reviews), `NWN2:` (NWN2 Wiki "Crossroad Keep", "Keep time";
GameBanshee's keep walkthrough) and `DAA:` (Dragon Age Wiki "A Day In Court",
"The Peasant Revolution", "Defending the Land", "Epilogue (Awakening)";
GameBanshee's Awakening walkthrough). Castles II's plot texts are not
sourced; only its mechanics are.

### What made those decisions bite

A ruling is paid for in one place and comes due in another. In Awakening,
executing the deserter Danella puts four of your own soldiers in the later riot
(`DAA:` The Peasant Revolution); letting Ser Derren keep his land puts him on
the wall at the siege (`DAA:` A Day In Court); the cheap granite errand decides
whether the keep you did not defend survives (`DAA:` Epilogue). Part one's
events had no memory: every effect was immediate or a timed modifier, so no
later event could know what was chosen. Part two gives the Chronicle that
memory and builds the rest on it.

GameBanshee calls most of Awakening's court choices inconsequential; the wiki
records the web. Both are right: the consequences existed and could not be
seen. NWN2's keep is worse: its tax collectors return no gold and its tithe
bonus reads a variable from the wrong scope (`NWN2:` Bugs). A consequence the
player cannot trace is a defect here, the same way an inert term reads as
exactly 1.000. So every mark is listed in the record, every echo says what
caused it, and a test fails on any mark that is set and never read.

### Refused on principle

Every loyalty meter in these games scores people: Castles II's happiness, the
Greycloaks' morale and civility, peasant unrest, soldiers' resentment. The fit
rules forbid a trust or wellbeing score of the workforce, so loyalty here is
institutional only: customers, a growers' cooperative, a haulier, the village
committee and a certifier, all organisations. Rulings on named individuals
(Alec, Danella, Ser Temmerly, Torio Claven) become rulings on firms and
accounts. Coercive options (hostages, "you will all die") have no analogue.

| Game element | MillOS form |
|---|---|
| Alec stole the crown's grain to feed his family (hang / flog / conscript) | A hail-struck grower short-weighted a delivery (terminate and claim / dock the payment / advance next year's contract) |
| Danella deserted to save her family (execute / imprison / let her bring them) | The haulier abandoned a run because its own depot flooded (terminate / suspend / let it work from the mill yard) |
| Lady Liza and Ser Derren claim the same land (either / compensate / take it) | The pasta works and the village committee claim the old granary (either / promise compensation / take it for the mill) |
| Ser Temmerly suspected of murder, no proof (execute / imprison / release) | A sack supplier suspected of short-counting, no proof (blacklist / keep buying / pay for an audit) |
| Peasants riot over safety, food or tyranny | The valley meeting: the grievance is computed from the record |

### 16. The record: decisions that come due — `DAA:` A Day In Court, The Peasant Revolution

A cooperative season finished on the floor (item 5.10) enters the record too:
the close's evidence carries each archived season's facts (profile, delivery,
agreement, where the sobras went; no kilograms, credits or people), the engine
records each once by its id and files `season-kept` or `season-short`, which
the epilogue's "The cooperative seasons" slides read. A season moves no fund
or know-how; seasons archived before the charter belong to no chronicle.

A choice can leave a **mark** (`effect.marks`). Marks are kept with the shift,
the event, the choice and who decided (player, AI partner, or the Chronicle
when a decision lapsed). Later content reads them in four ways:

| Reader | Form | Example |
|---|---|---|
| Event eligibility | `requires.marks` `{ all, none }` | The debt comes due only if it was incurred |
| Choice availability | `choice.requires` (marks, an installed plan, a read note, a stakeholder tier, certifier standing) | Answering the valley meeting from the record needs the growers or the village warm, or the intake covered |
| Outcome | `choice.variants` (first matching condition replaces the effect) | Closing the valley meeting also costs the haulier's goodwill if its contract was ended at arbitration |
| Text | `event.echoes` (first matching condition replaces the body) | The meeting's grievance names the ruling that caused it |

An echo or variant that fires adds "Because …" to the notice, naming the
earlier decision. A choice that will leave a mark carries a bookmark icon on
its button. What a mark does at once is on the button too (preparation for the
long night, standing forecast relief); what it leads to later is not, but the
record lists every mark the moment it is made, with who decided.
`effect.clearMarks` removes marks (a repaid debt). A choice the record has ruled
out, such as asking a haulier the mill has dropped, is not offered at all.

Delegation leaves marks too. A choice can hand the ruling to the AI partner
(`choice.delegates`): its marks are attributed to the partner, and the
epilogue says how many of the record's decisions the partner made. As with Seneschal Varel, the partner's rulings are the conventional
ones (terminate, honour the old promise, keep buying), and handing over the
first case of a session hands over the rest (`effect.resolveChain`, `DAA:` "If
you have Varel 'take over from here' the quest ends").

### 17. Scheduled events and chains — `NWN2:` Keep time special missions

Some events are not drawn: `scheduled.shift` places them, so the long arc
always happens. A choice can schedule a follow-up (`effect.followUp`
`{ eventId, afterShifts }`), which is how a debt comes back, how a two-step
errand completes, and how a session of cases runs one per shift. Follow-ups
wait while a recovery challenge is active, like every lapse. The closing shift
places nothing, so a follow-up is due by shift 62 at the latest.

| Shift | Event | Borrowed from |
|---|---|---|
| 3 | Where the standby cover goes (allocation) | `DAA:` Defending the Land |
| 6-9 | Arbitration day: four cases, one a shift | `DAA:` A Day In Court |
| 17 | The culvert mason (errand) | `DAA:` Cost of Doing Business |
| 26 | The switchgear survey (errand) | `DAA:` Elemental Requirements |
| 33 | The valley meeting (grievance from the record) | `DAA:` The Peasant Revolution |
| 36, then follow-up | Quarry stone for a flood wall, then securing the haul | `DAA:` What Is Built Endures |
| 52 telegraph, 54 decision | The long night (climax) | `DAA:` choosing Amaranthine or Vigil's Keep |

### 18. Organisations who want opposite things — `DAA:` Eddelbrek and Esmerelle; `NWN2:` Dobson

`effect.relationship` takes one delta or a list, so one ruling can warm one
party and cool another. Four organisations join the three customers, each 0 to
100 with the same tiers (cool below 34, warm from 67):

| Organisation | Warm, it shows up | Cool, it holds back |
|---|---|---|
| Growers' cooperative | crop treatment costs 25% less | crop treatment costs 25% more |
| Haulier | road-works forecasts -10 points | road-works forecasts +10 points |
| Village committee | storm forecasts -10 points | none |
| Regional federation | reinvestment +3% | none |

Loyalty as who shows up rather than as a meter is Awakening's lesson: Derren on
the wall, four soldiers in the mob. Warm organisations also count as
preparation for the long night.

### 19. Scarce allocation with a deferred payoff — `DAA:` Defending the Land

At shift 3 the district's one standby service firm can cover the intake, the
roller floor or the dispatch yard; spreading it across all three halves each;
leaving it to the AI partner puts it on the roller floor (Garevel keeps his
troops in the city). That is the only way onto the roller floor: a separate
"Cover the roller floor" answer did exactly what the free hand-over does and
was removed (item 4.4). The cover is a mark, so its payoff is deferred and
permanent: forecast relief on the covered area's hazard for the rest of the
chronicle, preparation for the long night, and the valley meeting's grievance.

| Cover | Forecast relief (points) |
|---|---|
| Intake | storm 8 |
| Roller floor | grid strain 8, dust load 8 |
| Dispatch yard | road works 8 |
| Spread thin | 4 on each |

### 20. Errands that pay only at the climax — `DAA:` Cost of Doing Business, What Is Built Endures, Elemental Requirements

Three cheap scheduled offers whose only effect is preparation, shown on the
button ("prepares the intake and grain stores for the long night"): the culvert mason (intake), the switchgear survey (roller floor) and
the flood wall (intake, two steps: buy the stone, then secure the haul, which
needs the haulier not cool, as Voldrik needs soldiers for the quarry). An
installed drainage works lets its own crew rebuild the culvert for nothing.

### 21. The long night — `DAA:` the choice of Amaranthine or Vigil's Keep

Telegraphed at shift 52 with each front's preparation listed; decided at 54. A
storm and a grid failure arrive the same night and the mill can hold only one
front with its own hands. The front not chosen holds on its preparation alone:

| Front | Preparation that counts (two or more hold it) |
|---|---|
| Intake (storm) | intake cover; culvert rebuilt; flood wall built; drainage works or grain dryer installed; village committee warm; growers warm; co-op reserve at 100 or more |
| Roller floor (grid) | roller-floor cover; switchgear surveyed; standby generator or vibration monitoring installed; federation warm; haulier warm (spares arrive); co-op reserve at 100 or more |

Spread-thin cover counts as half on both fronts. A front that falls raises its
real incident (`severe_rain` or `power_sag`), owned and recoverable like any
Chronicle incident. The default, if the moment lapses, is the AI partner's:
it holds the front with less preparation (the roller floor on a tie), so the
readier front holds on its own (`weakerFront`, a variant of its answer). Until
13 November it always held the roller floor, so a mill whose intake was the
weaker lost it on the recommended answer. Holding the other front as well
scores 3. Each button
says whether the other front will hold, from the same function that resolves
it.

### 22. Knowledge that opens a better option — `DAA:` Dark Wolf (pay 50 for the names); `NWN2:` Appraise; Coercion

Choices can require an installed plan, a read history note, an organisation's
tier, certifier standing or an earlier mark. A locked choice shows what it
needs on its button. Each kind is in use:

| Needs | Opens |
|---|---|
| Drainage works installed | the culvert rebuilt by the works crew, free |
| "The Rochdale Pioneers" read | speaking to the cooperative principles at the valley meeting, free |
| Standing 6 | the county accepting the contractor's invoices for the blank cleaning log |
| The sack deliveries counted | spare bales from the counted supplier when the sack delivery slips |

The last is the Dark Wolf's bargain: paying for a counted delivery at
arbitration buys nothing at once except a credit, and opens a free answer
later. The compensation promise is not a free lunch: Awakening lets Derren stay loyal even
when the persuasion fails; here the promise is a debt that comes due twelve
shifts later, and breaking it costs more than refusing would have.

### 23. The certifier's standing — `C2:` Pope relations 1-9, fractional plot nudges, excommunication

The county food-standards office holds the mill's standing, 1 to 9 (start 5).
Like Castles II's plot variables it moves in hundredths (`effect.standing`): a
batch that passes a test a person ran +8 (once in the chronicle; the lab bench's own tests of every batch are the plant's routine and count for nothing), a shift with a quality failure -25, and event choices. Like a real
auditor it reads the lab's record periodically, not test by test: the passes
since its last review reach standing at each crop year's turn and with the
closing shift, with a notice. A quality failure is heard at once. 100
hundredths make a point. Standing gates the last two eras (regional needs 4,
federated 6) and adds the standing above 5 to the score (up to 4; nothing while
suspended).

Backdating a cleaning log is Castles II's beheaded emissary: it **suspends**
the mill (standing 1, every customer -10, no era advance). Rule 4 holds:
suspension schedules a reinstatement audit, and an unanswered audit
reschedules itself, so there is always a way back while the chronicle runs.
The cleaning log is not offered after shift 56 or once it has been backdated,
so an audit can always follow before the close.

### 24. Desks of attention, the mill's character, and the epilogue — `C2:` administrative, military and political points; `NWN2:` Warden or Dreadlord of the Keep; `DAA:` epilogue slides

**Desks (cut 2026-11-13, D10).** Castles II gives each noble separate
administrative, military and political points (`C2:` "Progress toward next Adm
point"). The Chronicle had three desks, works, trade and council, refilled by
one a close. They never bound: about nine council costs in 63 shifts against a
refill of one a shift. A seeded probe (40 chronicles, an engaged player) tried
the alternative, paid part-one answers costing a point and a slower refill. At
one refill every two closes the works desk reached 0 in 38 of 40 chronicles and
the council desk in all 40, but what it refused was the fourth arbitration case
(lapsing to its default every time), the wet-year dryer and forecast
mitigations: lapses, not trades. The trade desk never bound. So they were cut:
their state, costs, copy and the overview's numbers. A save that holds them
loads and drops them.

**Character.** Marks carry a leaning (growers, customers, the ledger,
standards, the valley). At the end the dominant leaning names the mill: the
Growers' Mill, the Bakers' Mill, the Ledger Mill, the Mill of Record, the
Valley's Mill, or the Steady Mill on a tie. It names the institution, never a
person. The lead was two until 23 December 2026 (CS4), when no set of answers
could earn the Growers' Mill; giving the hill farms priority at the weighbridge
and paying for a grower's rapid test now lean to the growers.
`steward.test.ts` counts every way of answering the real deck: each title takes
more than one way in a hundred and the Steady Mill under half.

**Epilogue.** When the chronicle completes, slides describe what became of the
valley's organisations and what the mill achieved, chosen from the record, the
organisations' tiers, the certifier's standing, the long night, the era
reached, the best trial result and the last plan built. They show once in a
dialog when the last shift closes, and stay on the Score tab. Awakening's slides are driven the
same way (`DAA:` Epilogue: "Alec ... conscripted" becomes Ser Alec the
Valiant). Each section shows its first matching slide, so order is a claim
about which outcome matters most; a test plays 300 seeded chronicles and fails
if any slide is never shown, because a slide that a more common mark always
shadows reads its mark in name only. If the AI partner made any of the record's
decisions, the epilogue says how many.

## Part three: standing orders

A third set of borrows, from Kremlingames' *Crisis in the Kremlin* (2017),
*Ostalgie: The Berlin Wall* (2018) and *Mao's Legacy* (2022). Each was read
from its shipped data: Ostalgie's and Mao's Legacy's text assets, and the
strings in Crisis in the Kremlin's game code, which keeps its text there.
Sources are cited as `CiK:` (Assembly-CSharp strings), `OST:` (`science_text`,
`Opis_en`, `Charact_en`, `Events_en_1`) and `ML:` (`Doctr_en`,
`old_modify_opis_en`, `other_text_en`, `Events_text_en`).

### Design lens

Steam records 274 hours of Ostalgie (last played 2025-10-24, with four
Yugoslavia saves from that day), 222 of Mao's Legacy and 79 of Crisis in the
Kremlin, so the borrows lean on the two most played. The series is dry: a
dozen stats, dense text, no world to look at. It grips because every line
says what it does and how it ends (`ML:` "-0.5 to industry every 2 weeks. To
deactivate: Own tech. industry"), every choice lists what it needs (`CiK:`
"Required: subsidies, power of KGB > 80 and loyalty of KGB > 80"), the prose
is real history, and the core loop is a setting left in place: pick a
doctrine, watch the numbers drift under it, adjust one setting, answer the
events.

MillOS is the reverse case: the 3D plant carries the texture, and the
Chronicle's decisions either arrive (part one) or are remembered (part two).
What the series adds is the setting you leave in place and come back to.

### Fit

| Kremlingames | MillOS |
|---|---|
| Doctrines change statistics and thresholds | Policy ladders change bounded modifiers and forecast points through `ChronicleEffect`; nothing creates goods |
| Ministers, factions and interest groups are scored for loyalty | Refused as scores. The crew are anonymous roles with values, preferences and needs; nothing about them is a number. Organisations keep their part-two relationships |
| Statistics "not very accurate, so don't bother" (`CiK:` tutorial) and "Forgery in plans" | The return is filed from the recorded tally and cannot be edited. Padding a return was considered and not built: the ratchet carries the dilemma, and the backdated cleaning log already plays falsification |
| Being deposed ends the game (`CiK:` "KGB PLOT ... you were arrested") | Rule 4: the federation offers an administrator; accepted, it holds the policies for four shifts and leaves |

### Refused on principle

Population satisfaction, KGB, generals' and intellectuals' loyalty, faction
power and minister dossiers score people. `CiK:`'s "Labour policy" doctrine
sets how hard people work. Rigged elections and referendums, psychiatric
internment, OMON dispersals, and `ML:`'s coups, revolutions and sabotage
against other countries have no analogue. Nor does `CiK:`'s choice of how the
newspapers mark a politician's death: it is about a person.

### 25. Policy ladders — `CiK:` doctrine buttons ("Type of economy", "Price policy", "Trade policy", "Five-years plan"); `ML:` `Doctr_en`, `old_modify_opis_en`

Four ladders of three steps. Every chronicle starts on the middle step.
Mao's Legacy's steps move thresholds ("If bird cage and standard of living <
30 OR Mixed and < 40 OR Minimum regulation and < 50, then +0.1 corruption");
here the ends move forecast points and are what start or end standing
conditions.

| Ladder | One end | Middle | Other end |
|---|---|---|---|
| Maintenance | Run to failure: upkeep x0.85, wear x1.06, grid strain and dust load +5 | Scheduled | Condition-based (needs vibration monitoring): upkeep x1.1, wear x0.92, dust -5, grid -3 |
| Intake | Any lot: production x1.03, quality -1 | Graded at the gate | Contracted growers only: reinvestment -2%, quality +1, growers +6 each crop year |
| Stock | Lean: upkeep x0.9, road works +8 | Working buffer | Strategic reserve: upkeep x1.12, road works -8, storm -4 |
| Order book | Spot: reinvestment +3%, customers -4 each crop year | Mixed | Contract: reinvestment -2%, customers +4 each crop year |

A change moves one step, costs 4 know-how (`CiK:` "15
more points to change a doctrine"), and locks that ladder for 3 shifts. One
exception: a step off a red line whose warning is counting down (system 28)
can be proposed at once, since the lock would otherwise hold the policy until
the very close the warning acts. Each step shows its effect on its button.

### 26. The crew and the members' assembly

A departure from the games, at Nell's suggestion (2026-11-02): personnel can
have personalities, values, preferences and needs; what the fit rules refuse
is a score. Six roles (head miller, roll fitter, intake grader, lab
technician, packing lead, yard hand), each with two authored profiles; the
charter's seed picks one. A member has a temperament, a value, a preferred
step on one ladder, and a need that one step cuts against, with a priced way
to meet it otherwise.

A change is put to the assembly and each member votes from their profile,
in this order, with the reason shown:

1. The step cuts against their need: against (abstain once the need is met another way).
2. They have a standing objection: against, until it is met.
3. It moves toward their preferred step: for; away from it: against.
4. Otherwise by temperament: eager for, cautious against a move to either end, even abstains.

One member, one vote; abstentions do not count and a tie does not carry,
with one exception: a tie carries a move off a red line (system 28) or off the
step a standing condition needs the mill to leave (worn rolls, thin stocks).
Otherwise one member who prefers that step could carry the mill onto it and
then tie the way back for good (rule 4). Such a notice says why the tie
carried. A change that falls stays open: meet a need (fund, on the button) or
withdraw. A concession on an open change is refused before it is paid when
meeting every need and objection in the assembly would still not carry it.

The crew read the record too (item 4.10): a ruling that cuts against what a
role values raises that member's standing objection, which votes against every
change until it is met through their usual concession. The intake grader
objects to ending the hail-struck farm's contract, the lab technician to
backdating the cleaning log (`RULING_OBJECTIONS` in `governance.ts`). No
ladder step lifts it.
A change carried over a member's need leaves their objection standing until
the need is met or the ladder moves off that step. Both leave marks
(`crew-overruled`, `crew-concession`), and the epilogue says what became of
the crew. Mao's Legacy's factions and Crisis in the Kremlin's Politburo
decide whether a doctrine passes by bloc strength; here they are members
with stated values, so the vote can be predicted and negotiated, never
farmed.

### 27. Standing conditions with their way out — `ML:` `old_modify_opis_en`

Mao's Legacy's modifiers print their exit ("Industry does not rise above
50.0. To deactivate: Complete re-equipment of the industry"). Each condition
card shows its effect, "To clear:" and its progress, so a condition with no
way out cannot be written (rule 4). Two kinds of effect: a rate, and a
ceiling (`productionCeiling`, new in `ModifierValues`), which costs nothing
until the plant would run above it.

| Condition | Arrives | Effect | To clear |
|---|---|---|---|
| Tired machinery | signing with tired machinery | the charter's wear x1.25 | three improvements installed |
| Deferred maintenance | 2 shifts of austerity | production cannot rise above x0.94 | three shifts out of austerity |
| Worn roll surfaces | 4 shifts on run-to-failure | wear x1.08, quality -1 | the roll regrinding shop, or four shifts off run-to-failure |
| Thin stocks | a road-works forecast strikes on lean stock | production cannot rise above x0.97 | two shifts on a buffer or reserve |
| Behind the plan | a missed quota | reinvestment -3% | meet the next quota |
| Under the administrator | system 32 | upkeep x1.1, policies locked | it leaves after four shifts |

### 28. Red lines and countdowns — `ML:` `other_text_en` ("The USSR is dissatisfied with our policy. In {0} months China will be excluded from the Soviet alliances.")

| Organisation | Red line | Why |
|---|---|---|
| Growers' cooperative | Intake: any lot | buying any lot undercuts the cooperative's price agreement |
| Village committee | Stock: lean | the village bakery relies on the mill's winter buffer |
| Regional federation | Order book: spot | federation contracts depend on members' contracted supply |

Crossing a red line starts a 3-shift countdown in the notes and the Policy
tab. Moving off cancels it; letting it run out costs that relationship 15 and
leaves a mark the epilogue reads. Each red line is acted on once. Two
exceptions keep a warning heedable: moving off is never held by the ladder's
3-shift lock (system 25), and while the administrator has the policies locked
(system 32) every running countdown waits as long, so the steward has the same
shifts to move off once it leaves. Its arrival notice says so.

### 29. The partner's brief — `CiK:` "Council of Ministers ... You can see their political views, which will help to predict their actions."

People are not appointed, but the AI partner is the one delegate the
Chronicle has. Its brief is chosen in the Partners tab, and each routine
decision waiting shows what the partner would take under it:

| Brief | Routine answers | Mitigates from (level 2) | Installs first (level 3) |
|---|---|---|---|
| Conventional | the recommended answer, the cheapest first (part one's rule) | 40%, every hazard | the cheapest |
| Standards first | the one that does most for the certifier's standing and the record | 25% for dust load, else 40% | quality, crop and dust plans (moisture meters, dryer, aspiration, blending bins) |
| Thrift | the one that leaves the most in the fund | 55%, every hazard | plans that cut running costs, then the cheapest over a crop year |
| Good neighbour | the one that does most for the growers, the village and the haulier | 25% for storms and road works, else 40% | drainage works and the haulage agreement |

Measured on the authored deck (2026-11-02): the recommended answers to the
15 routine events already favour standards, so a brief that only weighed
answers changed none of them under "Standards first" and one under "Good
neighbour", against twelve under "Thrift". A brief that changes nothing is an
inert term, so each brief also sets how early the partner guards each hazard
and what it builds first. `governance.test.ts` checks every brief departs
from the conventional rule on the real forecasts and plans.

An answer a brief has no view of scores zero, so it still beats an answer
the brief counts against: a standards-first partner never takes the answer
that costs standing just because the others were neutral. The conventional
answer wins ties, so a brief with no view of any answer takes it. A case
handed to the partner (the hand-over and the `resolveChain` after it) is ruled
by the brief among the free answers: the conventional brief still gives the
default ruling, and a "Good neighbour" partner docks the hail-struck farm
rather than terminating it. Every default stays free. The
policy is a fixed rule set; no language model is consulted. The epilogue
names a non-conventional brief.

### 30. The crop-year return and the ratchet — `CiK:` "Five-years plan", "Forgery in plans"; OGAS "will significantly simplify the workflow and reduce falsifications"

Each close adds its recorded dispatch, quality failures, energy cost, grade,
reinvestment and know-how to the crop year's tally. At the year's turn, and
with the closing shift, the return is filed. The first year sets the
baseline: the first quota is 90% of it. After that the quota ratchets: a
year that beats it becomes the next year's floor, and it never falls. Quotas
round down to the hundred, so a floor is never above what its year
dispatched. A quota
met pays the federation's premium (60) and warms the federation by 6; a miss
cools it by 6 and puts the mill behind the plan. The Returns tab shows the
year so far against the quota, with a marker for an even pace and whether
the mill is on it, and every return with its change on the year
before. Holding output back is a real choice, because the production speed
is the player's. The sandbox mode sets no quota.

### 31. The co-op reserve — `CiK:` gold reserve ("money will be taken from here"), "ON/OFF Autofill reserve"

Indivisible, after the third co-operative principle: fund goes in (a 25
deposit, or autofill: 10% of each shift's reinvestment) and comes out only to
cover upkeep, before the austerity choice is asked. What it cannot cover is
still a shortfall. Ledger source `reserve`. A reserve of 100 or more counts as
one preparation for the long night (system 21).

### 32. The administrator — `CiK:` "KGB PLOT", made recoverable

Two missed quotas in a row, or three of the four organisations cool, bring
the federation's offer of an administrator, once per chronicle (D9, recast
2026-11-13). The ICA's fourth principle holds that "Cooperatives are
autonomous, self-help organisations controlled by their members" and enter
agreements with other organisations "on terms that ensure democratic control
by their members and maintain their cooperative autonomy" (ica.coop,
"Cooperative identity, values & principles", read 2026-11-13), and the game's
own Mondragon note says the federation let each co-operative stay
self-governing. So the federation offers and the assembly decides. A notice
names what brought the offer: the missed returns, or the rulings and standing
effects that cooled each organisation.

* **Accept** (the default, and what a lapse does): for four shifts the
  policies are held where they stand, upkeep is x1.1 and the AI partner acts at
  Forecasts or above (the player cannot lower it), and the federation pays the
  mill's upkeep, the x1.1 included (the ledger's "Federation payments"). The
  button says so. Then it leaves, the
  delegation goes back to where it was, and the mark stays for the epilogue.
* **Refuse**: the federation -10, and a mark the epilogue reads. It is not
  offered again.

The ratchet is unchanged.

### History

Four notes, each source-checked against at least two sources, with quiz
questions: OGAS (`first_return`), Project Cybersyn (`brief_set`), the
ratchet (`quota_raised`) and democratic member control and indivisible
reserves (`assembly_vote`). Details that could not be confirmed (the 500
telex machines, OGAS's full English title, who coined "ratchet") were left
out.

### Not changed, and simplified

The final score and its ranks are unchanged; part three shows in the
epilogue, not the score. The Chronicle's copy ships in English and Brazilian
Portuguese; engine records stay canonical English and are translated when
shown (CLAUDE.md, Chronicle rule 7).

* A chronicle saved before part three starts on the middle of every ladder
  with its seed's crew; its first return covers only the shifts from loading
  to the year's turn, so its first quota is set from a partial year. The
  ratchet corrects it the year after.
* The sandbox sets no quota and brings no administrator; ladders, the crew,
  conditions and red lines still apply.
* A return counts the know-how earned between one year's turn and the next,
  so know-how a close earns after its year turns (a medal on that shift)
  falls in the next year's return. Nothing is counted twice or dropped.

## Architecture

```
src/chronicle/
  types.ts         all Chronicle types
  rng.ts           seeded generator keyed by (seed, stream, index)
  charter.ts       start options, modifiers, score points
  plans.ts         eras, requirements and the improvement plan tree
  contractors.ts   trait table, candidate generation
  cropYears.ts     crop year table, lot stamping, QC readings, quality penalty
  forecasts.ts     forecast table, mitigation, resolution
  eventDeck.ts     part one's twenty authored events (selection rules are in engine.ts)
  stewardDeck.ts   part two's scheduled, chained and drawn events
  record.ts        the mark registry, conditions, the mill's character
  stakeholders.ts  the four organisations and what each does at its tier
  certifier.ts     County Food Standards standing, suspension, reinstatement
  longNight.ts     the two fronts and their preparation
  epilogue.ts      epilogue sections and slides, chosen from the record and the
                   results; its message keys are saved, so never renumber them
  valley.ts        the valley number, its link and the valley of the week
  keptChronicles.ts  the record of each finished Chronicle, the last twelve
                   (saved by src/stores/keptChroniclesStore.ts)
  workSites.ts     where each finished plan stands, or that it has no place yet
  governance.ts    part three: policy ladders, crew, conditions, red lines, briefs, ratchet, reserve
  customers.ts     relationship tiers and updates
  trials.ts        trial table, telegraph, evaluation, trial and challenge medals
  delegation.ts    delegation levels and the AI partner policy
  levelOffer.ts    when the partner may raise its own level, and the answer to it
  ledger.ts        fund and economics source breakdowns
  history.ts       history notes (Datalinks entries) and their triggers
  quiz.ts          question pool and scoring
  scoring.ts       final score and rank
  effects.ts       combines every active modifier into one ChronicleEffect
  engine.ts        pure shift-close reducer
src/stores/chronicleStore.ts      persisted store wrapping the engine
src/stores/chronicleResults.ts    tells finished works, medals and eras once
src/components/chronicle/         workspace, event dialog, charter screen, ending dialog
```

Integration points in existing code (each a small, guarded edit):

| File | Change |
|---|---|
| `systems/UnifiedGameTick.ts` | multiply production speed, wear and energy by the Chronicle effect; add its quality penalty; stamp crop attributes on receiving; call `chronicle.observe()` after the campaign tick |
| `stores/materialFlowStore.ts` | optional `crop` on `SourceLot` and on `receiveGrainDelivery` details |
| `components/ui-new/panels/OverviewPanel.tsx` | QC readings from the lots under test |
| `stores/knowledgeStore.ts` | history entries locked until unlocked; unlocked set persists |
| `components/knowledge/Datalinks.tsx` | locked history entries stay hidden |
| `components/ui-new/dock/Dock.tsx`, `sidebar/ContextSidebar.tsx`, `mobile/MobilePanel.tsx` | the Chronicle workspace |
| `components/ui-new/GameInterface.tsx` | mount the event dialog host |

## Measured tuning (2026-10-24)

This section is a dated record of the 2026-10-24 measurement, taken at the
retired 180x pace it calls standard. Standard pace is now 30 game seconds per
real second, plant time is a fixed fraction of game time, and the paces run
from 1/2x to 4x (`simulation/pace.ts`, since commit 0b092b81). The paces named
below (180x, 60x, 6x) no longer exist. The tuning was re-measured at pace 30
on 13 November (item 4.1, "Measured tuning (2026-11-13)" below), which
supersedes this section.

Measured in the running app at standard pace (180x): shifts alternate between
no truck and one truckload, about 2,500 kg a shift on average, and a shipping
shift nets about +2,000 to +2,400 with an energy cost near 0.088 per kg. From
that:

* `CURRENCY_TO_FUND` is 0.18, so a good shift reinvests about 100 fund units.
* Only surplus is reinvested. A loss-making shift reinvests nothing: a fund
  that went negative with every losing shift locked every decision (found in a
  stress run at 60x, where the fund reached -3,333 and a duct fire could not be
  paid for). A fire can also always be cleaned by hand, free, in 120 minutes.
* Grid Winter's cap is 0.08 per kg (reachable with energy plans; 0.06 was not).
* The Great Programme asks for no quality failure rather than an average grade,
  because a shift with no truck was recorded then as graded F. Today a shift with
  nothing due and nothing shipped gets no grade at all (`gradeShift` returns
  null, `simulation/shiftReview.ts`); a shift that ships nothing while an order
  falls due in it is still graded F.

At 6x and above, real-time trucks cannot keep up, so the plant ships little and
accrues late penalties. That is pre-existing campaign behaviour; the Chronicle
was tuned at the 180x standard pace of the time.

## Measured tuning (2026-11-13, item 4.1)

Superseding the section above. The Chronicle is tuned on the plant the probe
measures with the tick in the loop
(`src/systems/__tests__/chronicleProbe.playtest.test.ts`, through the plant
harness's driver): it signs a charter and plays whole chronicles, every close's
evidence written by the real tick, in three styles (idle, attentive, skilled;
the file's header defines them) over seeds and both lengths. Every figure that
rests on the plant is in `src/chronicle/measuredPlant.ts`.

**Re-tuning is one sweep and one edit.** On the gate VM:

```bash
# In a private copy of the tree (the gate wrapper's snapshot is removed when its
# command returns), detached, so a session timeout cannot stop it:
T=$HOME/probe/tree; D=$HOME/probe/out; mkdir -p $T $D && cp -al . $T/ && cd $T
setsid nohup sh -c "for i in 0 1 2 3; do MILLOS_CHRONICLE_PROBE_OUT=$D/runs \
  MILLOS_CHRONICLE_PROBE_SEEDS=8 MILLOS_CHRONICLE_PROBE_SHARD=\$i/4 npx vitest run \
  src/systems/__tests__/chronicleProbe.playtest.test.ts --maxWorkers=1 > $D/shard\$i.log 2>&1 & \
  done; wait; touch $D/done" > $D/nohup.log 2>&1 < /dev/null &
# When $D/done exists (about 45 minutes; allow an hour):
MILLOS_CHRONICLE_PROBE_GATES=$D/runs npx vitest run src/systems/__tests__/chronicleProbe.playtest.test.ts
```

The gates run prints the table, a `measured` line (the attentive style's
shifts outside every window and graded A: shift kg, net, energy, parts) and
each plan's payback. Copy the `measured` figures into `MEASURED_PLANT`; trial
tonnage, the reference shift the engine prices modifiers and incidents
against, and the briefings follow; `REINVESTMENT_SHARE` re-derives from the
new net, so the fund a measured shift brings stays put. Measured times: the
full sweep (48 runs, four shards) took 2,585 s (43 minutes) on the gate VM at a
load of 7 to 10 from other work; the short form alone (24 runs) 622 s. On a busy
VM set `MILLOS_CHRONICLE_PROBE_SEEDS=5` to stay under 30 minutes (cut seeds,
never styles). Six shards of eight runs took 86 to 99 minutes each on a shared
eight-core machine (24 December); every run is saved as it ends. `MILLOS_CHRONICLE_PROBE_LENGTHS=short` runs the short form only,
and `MILLOS_CHRONICLE_PROBE_CONTROL=<file>` the paired control for item 4.3.

Constants, before and after:

| Constant | Before | After | Rests on |
|---|---|---|---|
| Fund unit | 0.18 a unit of plant currency | the plant's currency (`CURRENCY_TO_FUND` 1) | an avoided cost reaches the fund at exactly what it saved |
| `REINVESTMENT_SHARE` | 0.25 | 0.0070, derived: `REINVESTED_PER_MEASURED_SHIFT` (30) over the measured net, 4,259 (authored points scale with it) | the fund gates; 4,259 is the plant harness's no-input net (close-out 1 of item 7c). It was 39.41 over 3,864 (1.02%), then 38.8 (0.91%), then 33.5 (0.79%), then 30 on the final plant (below) |
| `LOYALTY_PREMIUM_SHARE` | 0.04 | 0.0012 | a measured shift's 18,038 of revenue pays about 22; it was 0.0018 (27 of 15,000) until the protective works cost nothing to keep (CS5) |
| `REFERENCE_SHIFT_NET`, `_ENERGY_COST` | 2,200, 220 | 4,259, 176 (`MEASURED_PLANT`, arm p of 14 November) | measured |
| Trial tonnage | 6,000 to 20,000 | 123,000 to 172,000 (short 72,000 to 96,000); 117,000 to 164,000 (short 70,000 to 93,500) until 14 November | 20,500 kg a shift (19,500 before), gold at 1.2 (short 1.17, `SHORT_GOLD_PACE`) |
| Grid Winter cap | 0.08 | 0.008, four decimals | 0.0069 to 0.0083 a kg over the window |
| Forecast mitigations | 60, 80, 50, 45 | 5, 5, 1, 1 (6, 6, 2, 1 until the last pass) | relief times `incidentFundCost` |
| Wind, heat recovery, vibration | 400/6, 280/5, 200/5 | 60/2, 45/1, 20/1 | what the runs credited each (about 9.9, 6.5 and 4.9 a shift); every install with 11 closes left paid back inside them |
| Rush freight, relief lorry | 65, 35 | 30, 20 | the packaging shortage (17) and the delayed truck (3) |

Short form re-run after tempering and the 0.91% share (item 7c, gate VM, 13
November, 24 runs): idle ranks 0 to 1 (scores 4 to 10), every skilled run gold
on all five trials, the idle none; lowest buyer balance 105; buyers' end
medians 582 (attentive) and 607 (skilled), all under 1,380; vibration
monitoring paid back in 1 to 6 (wind and heat recovery not installed in these
runs); attentive minus idle 19 points, still under 25. With the temper card
drying a wet year, the idle player now takes silver in the Wet Harvest (7 of
8). The full form is left to the lead's sweep on the frozen tree.

A mid-chronicle save keeps its fund balance as a number, now read in the
plant's currency: what it holds buys what it bought, and only what flows in
from its next close is at the new rates (`retuneSave.gameplay.test.ts`).

**The last tuning pass (13 November, on the final plant).** The full probe on
the final plant (15:45 GMT) failed four gates; this pass changed the following
and re-ran all 48 runs (gate VM, 17:44 to 18:15 GMT).

* *The Wet Harvest, skilled gold 3 of 8 (full).* In a control with the asked
  cards left to their windows (skilled, seed 101, at the old 0.91% share), the
  partner refused 18 wet lots at intake over shifts 12 to 16 and no temper
  card came until shift 17, while wet lots already taken in reached the line:
  flour read 94.2 to 94.9 over shifts 14 to 17 (94.0 on seeds 102 and 103),
  strong-white orders were forfeited and shipping fell to 12,000 kg a shift.
  [Inference] The card is raised on the silos' mean moisture while the penalty
  is read per lot, so refused intake can keep the mix under the trigger while
  wet lots still feed the line. With the intake card answered as it is asked,
  the cards came from shift 13 to 16 and skilled took gold 7 of 8
  on the 17:44 run, where flour still fell under 95 in the wet window in 11
  of 16 buyer runs and the partner kept the standard temper on a margin of
  0.1 in 7. The plant then fixed the card (Tempering, above: judged silo by
  silo, priced on the worst silo and the line's projected stamp), and on the
  final run skilled takes gold 8 of 8 at both lengths with the cards answered
  and with them left to their windows. The trial's goal was left as it is.
* *Answering the asked cards.* The attentive and skilled styles now answer
  every floor card the game asks (the early programme and the intake by
  default) as it appears, with the pick the card shows
  (`MILLOS_CHRONICLE_PROBE_CARDS=leave` plays the old form).
* *A buyer's fund.* Four of sixteen full-length buyers ended over the cap (up to
  1,561): a Regional mill has bought every plan it can by shift 45 to 58, and
  its last shifts only bank. The reinvestment share went from 38.8 to 33.5 of
  the measured net (0.91% to 0.79%); 35 left one attentive run 19 under the cap.
  At that share the storm's and grid strain's mitigations were priced above
  the damage they avoid, so they went from 6 to 5.
* *Grid Winter and drying.* Above, under Tempering: the trial reads energy less
  the drying `runTemper` reports, and its goal says "drying excluded".
* *The long night.* The partner's answer, the recommended one and the lapse,
  holds the weaker front (system 21). Attentive players now hold both fronts.
* *Grid Winter's energy when answering.* Over whole windows, answering the
  cards moved energy per kg from 0.00785 to 0.00801 (short) and 0.00738 to
  0.00743 (full): about 200 kg less a shift for 2 more energy. A shift's energy
  is set mostly by its tariff (the day shift about 230, the others about 130),
  so an attentive short window passes or fails on which shift the trucks fall
  in. Not a counting defect; the cap was left as it is.

**On the final plant (combined tree, 13 November, from 20:09 GMT).** With
the plant's temper fix in, the probe's attentive player with the cards left to
their windows ended one full run at 1,450, over the cap. The share went from
33.5 to 30 of 4,259 (0.70%), and dust's mitigation from 2 to 1, which that
share left priced at 1.53 times what it avoids. The buyers were re-run at 30
in both card modes (64 runs); idle plays the same whatever the share and the
card mode (its 16 runs identical shift by shift in both modes), so its runs
from the same tree at 33.5 complete each sweep. The buyers' runs carried dust
at 2; an attentive player mitigates a forecast at most a few times a
chronicle. The plant fix moved idle: two short seeds rose (4 to 9, 6 to 9), so
idle's short median went from 6 to 9. The probe's `measured` line: 20,000 kg a
shift (median), net 4,267, energy 166 (0.0081 a kg), parts 38;
`MEASURED_PLANT` (19,500 kg, 4,259) was left as it is, since the trial
tonnages rest on it.

The table that followed here (13 November, 22:35 GMT) is superseded by the one
below, after review 2.

**Review 2 (13 and 14 November).** A fresh reviewer found eleven defects.
Stage A fixed seven of them before the plant's last fixes; stage B followed them.

* *Drying and the fund (findings 1, 2).* Plans are credited on the energy
  without the temper card's drying, as trials judge it. The drying multiplier
  reaches the plant through `ChronicleEffect` (`dryingEnergyMultiplier`,
  clamped 0 to 1). What a hired dryer or blending keeps off the books is
  credited in full at the close ("Drying avoided"), so the dryer costs one
  shift of drying (73 at the measured plant, was 2). *Correction, 14 November:*
  77 since the measured plant was re-copied to 20,500 kg a shift; the price is
  `REFERENCE_DRYING_COST`, computed from that shift, so it follows the plant.
* *An old save's record (finding 5).* A dryer ruling from before 7.7 shows as
  what it did then, in both languages, and the quiz grades on the result its
  save records (or asks nothing when the notice is gone).
* *The gates (finding 6).* The payback gate needs at least four qualifying
  installs per plan and length. Wind and heat recovery are Regional plans, and
  a 27-shift chronicle reaches Regional at shift 23 to 27, so they cannot be
  measured there: the gate judges a plan only where its era arrives with the
  window left in four runs or more, prints the rest as out of scope, and fails
  with no plan in scope. "The fund never locks" reads, from each close, the
  cheapest purchase the player could make (a plan its era has reached, whose
  requirements are in and which can still finish, or a forecast's
  mitigation); the fund locks when it is short of that for a whole crop year
  (9 closes in 63, 4 in 27) without rising.
* *Copy (findings 7, 11, and the long night).* The wet-year notice names the
  Tempering card; a front held on preparation reads "(4 prepared, 2 needed)",
  as the buttons do; the old wordings still translate.
* *The short Grid Winter (finding 8)* is announced six shifts ahead, as the
  full one is: notice of the goal, not time for an energy plan, which a short
  chronicle cannot reach by then.
* *The measured plant (finding 9),* re-copied from the no-charter arm p on the
  final tree: 20,500 kg a shift (median, was 19,500), net 4,259 (unchanged),
  energy 176 (was 167), revenue 18,000 (was 15,000). The full trials ask
  123,000 to 172,000 kg.
* *The short trials (finding 3).* At 1.2 times the new pace (74,000 kg) the
  skilled player missed gold on the short Bakers' Rush in 6 of 8 seeds with
  the cards asked, and on the Wet Harvest in 7 of 8 with them left, so the
  short form's gold is at 1.17 times it (`SHORT_GOLD_PACE`): 72,000 and 96,000
  kg. No tonnage takes the idle player's medals away while skilled keeps gold:
  in the short Wet Harvest the idle plant, run on the partner's defaults,
  ships 64,000 to 67,000 kg in three shifts and 87,000 to 90,000 in four, as
  the attentive one does, and the skilled one ships 78,000 in the three gold
  allows. So the gate still forbids idle gold and prints idle's medals: short,
  Wet Harvest silver in 8 of 8 and Bakers' Rush silver in 4; full, Wet Harvest
  silver in 3 and bronze in 1.

  A silver bar of its own was tested on the final runs (14 November): a
  tonnage at silver's shift that idle misses in every seed while attentive
  still clears it. None exists where idle medals. At the silver shift idle
  reaches 90,500 kg in the short Wet Harvest, attentive 82,500 to 90,500;
  84,500 against 79,500 to 85,100 in the short Bakers' Rush; 127,500 against
  127,000 to 132,500 in the full Wet Harvest. Over those windows idle's best
  pace is 22,600, 21,100 and 21,200 kg a shift, attentive's median 22,600,
  19,900 to 21,100 and 21,200. The plant is dock-bound (D-082): answering
  the cards does not raise tonnage, so a tonnage medal cannot tell an
  attentive player from the partner's defaults. Where idle fails (the short
  Grid Winter and Great Programme, the full Bakers' Rush, Grid Winter and
  Great Programme) it is because its plant stood, not because a bar was
  tuned. So the trials were left as they are, and the gate stays "the idle
  player wins no gold", printing idle's medals.
* *The top era (finding 10).* No 27-shift run reached Federated (the length
  section at the top): an era scores as the share of its length's ladder.

Gates on the final tree (14 November; beginner charter, 8 seeds a style and
length, 48 runs a mode; full form 02:03 to 02:59 GMT, short form 01:42 to
02:05 GMT; "asked" answers every asked floor card, "left" leaves them):

| Gate | Cards asked | Cards left |
|---|---|---|
| Idle ranks in the lowest two | met: short 6 to 10, full 2 to 6 | met (the same idle runs) |
| Gold for the skilled in most seeds, the idle in none | met: skilled short 8, 7, 8, 8 of 8 on the four dispatch trials, full 8 of 8 on each; idle none | met: skilled 8 of 8 on each, both lengths; idle none |
| The fund never locks | met: longest stretch short of everything buyable 4 closes short (rising), 5 full | met: 2 short, 5 full |
| A buyer's fund ends at most 1,380 (3 x 460) | met: largest 700 short, 930 full | met: 643 short, 1,163 full |
| Wind, heat recovery, vibration pay back in time | met: full wind 6, heat 13, vibration 16 qualifying installs, all paid back (wind 5 to 10 shifts, heat 6 to 10, vibration 1 to 5); short vibration 16 (1 to 6), wind and heat out of scope | met: the same counts; wind 5 to 9, heat 5 to 10, vibration 1 to 6 |
| Answering every decision adds 25 points | not met: 24 short (31 against 7), 22 full (26 against 4) | not met: 22 short (29 against 7), 23 full (27 against 4) |

Skilled minus idle is 29 short (36 against 7) and 36 full (40 against 4) with
the cards asked; 30 and 36 with them left. What an attentive player cannot
reach by answering: the Inspection (failed 8 of 8; it needs a test a person
runs each shift), standing (0 of 4; the certifier reads the same tests) and
gold (an asked "take" is not every take). No score weight is out of line with
the others, so none was changed.

### Answers whose cost is felt (CS6, 23 December 2026)

About 52 t of stock stands between the mills and the packers, so a Chronicle
production multiplier slows the line and ships the same (D-082). Nine answers
and one policy step were priced only by a slower line. They now cost:

| Answer | Before | Now | Worth to the fund, before and now |
|---|---|---|---|
| College test milling, run it | x0.97 for 2 shifts | 40 fund | 148, 110 |
| Wet intake, blend | x0.95 for 3 | 38 fund | 111, 78 |
| School specks, tighten the covers | x0.97 for 3 | 20 fund | -3, -20 |
| Pest signs, seal in-house | x0.97 for 2 | 25 fund | -2, -25 |
| Inspector, deep-clean | 100 fund, x0.96 for 2 | 110 fund | -102, -110 |
| Weighbridge, hill farms first | x0.97 for 2 | 20 fund | 98, 80 |
| Demand response, shed load | x0.94 for 2 | x0.94 for 2, 2 know-how | 77, 27 |
| Sacks, change supplier | x0.98 for 2 | 20 fund | -1, -20 |
| Cleaning log, re-clean | 60 fund, x0.97 for 2 | 70 fund | -62, -70 |
| Policy: contracted growers only | x0.97 | reinvestment -2% (about 2.4 fund a shift) | |

None took a grade penalty. A point off the grade costs nothing in a sound year
(99.2 - 1 against strong white's 95) and, in a year already short of it, takes
flour under a minimum the player cannot lift until it lapses: a wet year with
meters only leaves 95.2, one point from 94.2. `choiceFundValue` now prices a
point at `MEASURED_PLANT.gradePointNet` (506 net a shift, from the ten-shift wet
year above: 25,283 over ten shifts of five points), about 3.6 fund at the share.
That is a step averaged, so it is a guide for the deck's test and not a promise
to the player.

Gates on the tree of 24 December (beginner charter, seeds 101 to 108, 48 runs with
the cards asked, on a rented eight-core machine; "cards left" was not played
again):

| Gate | Cards asked |
|---|---|
| Idle ranks in the lowest two | met: short 3 to 7, full 0 to 3 |
| Gold for the skilled in most seeds, the idle in none | met: skilled short 8 of 8 on all five trials; full 7, 8, 8, 8, 7 of 8 (Wet Harvest, Inspection, Bakers' Rush, Grid Winter, Great Programme); idle none |
| The fund never locks | met: longest stretch short of everything buyable 3 closes short, 5 full |
| A buyer's fund ends at most 1,380 (3 x 460) | met: largest 757 short, 1,314 full |
| Wind, heat recovery, vibration pay back in time | met: full wind 5, heat 12, vibration 16 qualifying installs, all paid back (wind 5 to 9 shifts, heat 5 to 10, vibration 1 to 5); short vibration 16 (1 to 5), wind and heat out of scope |
| Answering every decision adds 25 points | met for the first time: 28 short (32 against 4), 27 full (28 against 1) |

Median scores, idle, attentive, skilled: 4, 32, 36 short and 1, 28, 40 full, so
skilled minus idle is 32 and 39. Against November the idle player scores three
points less at both lengths, the attentive one more short and two more full. What
part each change of 23 and 24 December has in that was not measured apart.
The fund stays the tightest gate: 1,314 of 1,380 on the full form, with the four
works free to keep and the loyalty share already down to 0.12%. The next thing that
adds to a buyer's fund needs `REINVESTED_PER_MEASURED_SHIFT` lowered, and a sweep.

## Known simplifications

* The growers' tier changes the price of blending a sprouted crop directly
  (the Overview button), not the authored prices on event choices. Those stay
  on their buttons as written.
* The long night counts preparation at the moment it is decided. A plan that
  finishes installing on the same shift counts; one still installing does not.
* A chronicle saved before part two loads with neutral organisations, standing
  5, and passes over scheduled events whose shift has gone.
* Letting the grower lot notification lapse mills the lot untested (quality -2
  for 3 shifts, standing -0.10) rather than raising the critical, dispatch-blocking
  supplier-contamination incident; the formal hold is its own choice and says
  so on its button. A test keeps any lapse from raising that incident.
* On short screens (500 px high or less, which is every landscape phone) the
  decision dialog takes nearly the full height, widens, and lays its choices in
  two columns; the width breakpoint alone left a 166 px box on an 844 x 390
  phone with every choice below the fold.
* A facility stop comes before the business. While the plant is stopped, the
  dialog opens unasked only for the duct fire; other decisions wait in the
  workspace, and one the player opens from there still appears. Shifts keep
  closing on the clock, so a decision can lapse to its default during a long
  stop; defaults cost nothing. A forklift-only hold leaves the mill running and
  suppresses nothing. During either stop the dialog sits below the emergency
  banner, and the overlay's guidance
  strip stands aside while any Chronicle dialog is on screen
  (`chronicleStore.dialogOpen`, not persisted), because on a landscape phone
  the banner covered the title and the strip covered **Think it over**.
* Nothing new is drawn or placed on the closing shift, decisions still open
  when the chronicle closes are dropped rather than left to answer, and the
  closing shift raises no incident (no forecast is due on it, and a lapsing
  default's incident is not raised), because the chronicle has just released
  everything it owns.

* Under a charter the crop-year penalty is read per lot from the grain each
  portion was milled from (`simulation/lotQuality.ts`, plan item 3.1), so last
  year's lots mill under their own band. A band treated or dried is judged by
  the year in force: last year's wet lots dried on this year's temper card read
  as dried.
* The Chronicle's energy multiplier scales the energy the campaign records,
  so it also scales the fuel-oil draw derived from it. Less energy used means
  less fuel burnt, so this is treated as consistent rather than a leak.
* Replays and improvement trials are not history. While one runs, and once as
  it ends, the Chronicle re-baselines on the campaign's reports, QC tests,
  challenge runs and order mass instead of crediting them. QC tests are keyed
  by id and time, because a rewind reuses ids.

## Verification

* Unit tests for every pure module, including seeded determinism, the two
  selection rules, medals, crop readings, effect composition, ledger sums,
  delegation policy and scoring.
* No beaten advice (`__tests__/eventValue.test.ts`): every answer of every event
  is valued with the engine's own rates (`choiceFundValue`: know-how at the
  forced-maintenance rate, timed modifiers through a reference shift, a grade
  point at the 506 net a shift it was measured to cost, forecast chance at the
  price of relief). It also fails when a slower line is an answer's only cost. The test fails when an answer the player can
  take is at least as good on everything the engine does not price and beats
  the recommended answer by more than 30 fund, and when an answer only repeats
  another (the long night's own hold is kept beside the partner's, so the record
  says who held).
* Part two (`__tests__/steward.test.ts`): no mark is set without a reader
  beyond its leaning, every follow-up and chain names a real event, every
  default is free and needs nothing, chains rule each case once, echoes and
  variants fire from the record, the certifier's cliff always has a way back,
  the long night holds or falls by preparation, and whole chronicles run to
  their epilogue with every decision lapsing and with every decision answered.
* Part three (`__tests__/governance.test.ts`): ballots follow declared values
  in their stated order, a tie does not carry (except off a red line or a
  condition's step, and `governance.noTrap.test.ts` finds a way back off every
  risky step for every crew), a met need abstains, an
  outvoted need stands as an objection until met or moved off, each condition
  arrives and clears on its stated terms, a ceiling costs nothing below it,
  red lines count down and are withdrawn, briefs pick and fall back, the
  return is filed from the tally and the quota only ratchets up, two misses
  bring the administrator who leaves, the reserve fills and is drawn, and 300
  seeded chronicles reach every part-three epilogue slide.
* A store test loads a chronicle saved before part two.
* A store test loads a chronicle saved before part three, and a damaged one.
* `components/chronicle/PolicyTab.test.tsx` drives the Policy, Returns and
  Partners tabs: a change put to the assembly with each vote's reason, a need
  met, a second change held back while one is open, a carried change locking
  its ladder, the reserve and the brief.
* A store test that drives a sequence of real shift reports through
  `observe()`.
* The whole gate: `npm run typecheck`, `npm run lint`, `npm test`,
  `npm run format:check`, `npm run build`, `npm run validate:reachability`,
  `npm run validate:community`.
* Screenshots of the workspace, the charter, an event dialog and a trial in the
  running app.
