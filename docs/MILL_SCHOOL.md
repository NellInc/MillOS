# Mill School implementation plan

Nell's brief, 16 December 2026: implement the reviewed MillOS teaching, diagnosis and plant improvements. Local implementation and verification. No publication, customer contact, certification or live controls changes.

## Sequence and acceptance

1. Protect the mill. Baseline Datalinks focus, SCADA panel and transitions, QC and Chronicle modules (52 passed, zero failures). Check the producer, both lab consumers, persistence and dispatch before changing receipts. Keep existing IDs, order minima, holds, production slider and benchmark semantics. Old receipts lacking a process sample must remain readable. A practice attempt must leave the real lot ledger, alarms, proposals and clock controls alone.
2. Add a mass-weighted process sample at packing. Combine it with source-lot evidence for an illustrative assay. Distinguish percentage damage from UCD. Show five buyer briefs and the released mass that fits each. Exclude held, pending, shipped and non-wheat stock. Test a batch that fits only one of two buyers and a later retest after settings change. Keep fit separate from contractual release.
3. Record annunciations when raised and re-entered, independent of the visible archive. Report operator-time bursts, ten-minute load, contributors, chatter and standing duration; verify expiry without fresh events, repeats and reset. Preserve abnormal colour and text in the quiet palette. Keep a session aggregate distinct from plant shift time.
4. Integrate School as a third Datalinks section in English and Brazilian Portuguese. Use the existing focus trap, source links and compact layout. Each case has an evidence trail, a decision, a consequence, a replay and a second condition. Keep practice local and separate from the running shift. Test keyboard focus, wrong and correct decisions, locale switch, retry and exit.
5. Connect ordinary play. Inspect proposal evidence and counterfactuals without changing a pending decision. Compare site demand with measured grain feed. Run airflow trials separately from billed loads. Add location-based observations in Safety. Link accident history and automation research to field checks. Check every new reader against the same producers as the case.
6. Validate integrated TypeScript, lint, formatting, build, reachability, focused regression suites, real plant and Chronicle probes. Review rendered cases on wide and narrow screens. Inspect actual results and report gaps.

## Practical cases

| Case | Evidence and decision | Proof |
| --- | --- | --- |
| The Grey Flour | Compare the lot, rest and sieve before attributing high ash. | A matched sample separates rest from separation. |
| The Wrong Wheat | Vary the rest and compare conditioning with the delivery window. | A controlled assay changes the chosen rest. |
| Two Bakers | Match two samples to incompatible customer briefs. | Swapping the lots swaps the allocation. |
| The Expensive Shift | Compare feed, fan demand and delivered tonnes. | The restriction trial changes specific energy and output. |
| The Noisy Control Room | Compare bursts, repeat entries and ten-minute totals. | A burst and a sustained flood can occur independently. |
| The Missing Tonnes | Reconcile a private run of the material network. | Inventory, transit and discharge close the ledger. |
| The Confident Partner | Check independent evidence against the recommendation. | Evidence can uphold or overturn the recommendation. |
| The Near Miss | Compare witness account with the written record. | The report distinguishes observed events from unverified causes. |

## Calibration and adoption gates

* Instrument survey: preserve 1,000 indicated RPM per rated line and the existing amplitude band. Identify the drive, shaft, gearing and displacement convention from actual manufacturer documentation before changing scales. Migrate setpoints, displays, alarm limits, replay and external consumers together. Verify with paired reference points at idle, rated and overdrive.
* Accounting: separate mill yield from screened yield. Compare real input, by-product, waste, inventory and dispatch over identical intervals. Before billing fan energy or reducing live throughput, measure the existing allowance, compare partner arm p and both Chronicle lengths, and retune only on observed results. Validate class-specific conditioning and damaged-starch units with millers and assay references before treating educational parameters as specifications.
* Commercial allocation: trial new opt-in contracts against stock reservation, quality holds, split loads, forecasts, old saves, expiry, returns and the no-input arm. Require a winning and losing arm before asking the player to intervene. Existing orders retain their original terms.
* Industrial interoperability: inventory equipment identities, units, quality and timestamps. Review an offline mapping against a named Weihenstephan companion-model version and a partner's sample namespace. Round-trip fixtures before claiming compatibility. No field writes or live endpoint changes.
* Education: pilot the cases with millers and instructors, record time to diagnosis and unsupported conclusions, then test transfer on unfamiliar variants. Obtain specialist assessment of the plant, jurisdiction and learning objectives before safety classification, accreditation or commercial claims. No numerical ratings of people or trust.

## Second implementation pass, 16 December 2026

The following checks are local to MillOS. All trials can be discarded without a plant command.

1. **Datalinks > Mill School.** Enable Instructor review before a decision. Compare the first choice, unchecked observations and elapsed seconds against the unseen transfer condition. A retry keeps the original observation. Review is memory-only; leaving the section or disabling review clears it. Solved field checks remain in the ordinary knowledge store. A transfer case is practice material, so repeating it in another session cannot establish independent competence.
2. **One tonne on the test line.** Open the review of Grey Flour, Wrong Wheat, Missing Tonnes or Expensive Shift. Hold the wheat and bin conditions fixed, inject a fault and repeat without it. Gap and wear deliberately give identical extraction readings. Blinding retains material at the screen. No feed disengages the rolls and removes the product-temperature reading. Hot product limits feed. Compare the four class cards and split the spring addition into two equal portions. Starting dry mass is 880 kg. Check water plus intake against waiting grain, co-products, screen backlog, throughs and loss. Class targets, response curves and the 45 °C exercise threshold are invented scenario parameters, unsuitable for setting equipment.
3. **Energy dashboard > Shift meters.** The campaign integrates demand after both modifiers at each tick’s tariff. Compare wheat flour against wheat milled and screened flour against screen input independently. All grain is the denominator for site electricity. The previous closed report retains its readings; an old save has no invented history. Clean-duct demand is shown separately for intervals with feed, without adding it to the bill. A material session change starts a new sample.
4. **Overview > Batch genealogy.** Choose a buyer and run a trial order against a frozen stock and dock projection. Check committed loads first, then assay, grade, remaining kilograms, split trucks and deadline. Compare projected gross sales with the full order. Release the trial to discard the plan. Trial loads never reserve actual stock and exclude future production for the new buyer.
5. **SCADA.** Use the roller setpoint worksheet to compare hypothetical drive ratios and displacement conventions at idle, rated and overdrive. Under Tags, export a snapshot. The offline reader validates metadata, units, quality, timestamps and readings against the installed catalogue, preserving explicit missing samples. The local aliases and candidate categories require partner review before namespace integration.

## A page of its own, 23 December 2026

The same eight cases open without the mill at `/school/`. The page is a second entry in `vite.config.ts` (`school/index.html`, `src/school/main.tsx`).

* **One set of cases.** The game and the page both draw `src/components/knowledge/MillSchoolCases.tsx`, with the words in `MillSchool.messages.ts` and the exercise in `millPractice.ts`. The game adds the knowledge store and the practice clock (`MillSchool.tsx`); the page adds its address, language, print sheet and case notes (`src/school/`).
* **Links.** `school/?case=grey` opens one case, and `&lang=pt-BR` opens it in Portuguese. Without `lang` the page follows the game's rule: the saved language, then English. An unknown case opens the list. The ids are in `caseList.ts`, which also writes and reads the address; the titles are `schoolCopy[locale][id]`.
* **What it loads.** `src/school/schoolGraph.test.ts` walks the page's imports and fails if they reach three, the tick, the audio manager, the save system or App. Spout lengths come from `src/simulation/spoutRuns.ts`, which the drawn curves are built from, so a case settles with the same transit times as the plant. `scripts/lib/school-page-guards.mjs` checks the built files the same way.
* **Nothing is kept.** Solved ticks last until the page closes. The game's record would bring in the save system, and on a shared classroom computer it would show one learner's work to the next. Only the language is stored.
* **Printing.** Print gives the case on the screen: the brief, its three records, both decisions, blank lines for an answer, and the notes with their sources. It carries no answer, verdict, time or instructor observation. Instructor review stays memory-only and never prints.
* **Teachers' guide.** `public/landing/teachers.html` and `teachers.pt-BR.html`. The guide says that the cases have not been piloted. Change that only when the Education gate above has closed.
* **Public address.** `scripts/build-pages-staging.mjs` serves the page at `/school/` in every release, so a link in a lesson plan survives a version change. A build without the page, the guide or the front page's link fails staging.

Keep the calibration and adoption gates above open for mill-specific data, external review and field trials. No retrofit of live instrument limits, new fan charge, contractual gate, certification or field write is implied.
