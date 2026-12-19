# Decisions

This log records the design decisions that later work has to respect, and who
made each one. It holds decisions about what MillOS is and how it behaves, not
work approvals or deploy permissions. Those stay in the `_contprompts/` work
orders.

## Rules

1. **Each entry has a tag.**
   - `[Nell]` means the cited source names Nell as the decider.
   - `[proposed]` means an agent proposed it, or a rule records it without
     naming who decided. Treat it as current until Nell confirms or replaces it.
2. **`[Nell]` outranks `[proposed]`.** When two entries conflict, follow the
   `[Nell]` one and raise the conflict. Never settle it silently.
3. **Nothing is deleted.** A changed decision gets a new entry with
   `Supersedes: D-nnn`. The old entry is marked `Superseded by: D-mmm` and stays
   in the log.
4. **Age is not authority.** An old entry still holds until something supersedes
   it. If it seems out of date because the game has moved on, ask Nell, and record
   her answer as a new entry instead of acting as if the old one has lapsed.
5. **Every entry cites a source**: a file and line, a commit, or Nell's own words.
   IDs are stable and never reused.

## Entries

### D-001 · Vehicles are uncrewed · [proposed] · 2026-08-10

The v0.40 release shipped forklifts with no operators.
Source: commit `a2662a8a` ("MillOS v0.40 definitive uncrewed release").
Superseded by: D-002.

### D-002 · Forklifts are crewed · [Nell] · 2026-10-31

Each forklift has a roster operator. `HUMAN_PRESENCE_POLICY.vehicleOperators` is
`true`, and the retired seated-operator components stay banned by name.
Source: `CLAUDE.md` §Forklift Crews and Driving ("Decision (2026-10-31, Nell)").
Supersedes: D-001.

### D-003 · Paid model generation is capped at 5,000 Tripo credits · [Nell] · 2026-09-07

No top-up purchase is authorised. Only reviewed jobs are submitted, one at a time.
Source: `test-results/tripo-world-20260907/pilot-plan.json` `approval` ("Nell: Go,
2026-09-07, following proposed 5000-credit cap. No top-up purchase authorized.");
enforced by `scripts/tripo-world-queue.mjs`.

### D-004 · The village is British/Dutch and the castle is white and blue; existing models keep their identity · [Nell] · 2026-09-29

Source: `_contprompts/millos_coherent_play_2026-09-29.md:524` (Nell: "Proceed
please, all of this..", approving recommendations that preserve "current model
identity, British/Dutch village, white-blue castle").

### D-005 · The village, farm and castle keep their pinned miniature style · [proposed] · 2026-10-04

Approved models and the miniature style take precedence over the photographic
reference. Photography informs their light and material response; it does not
authorise a photoreal replacement.
Source: `docs/VISUAL_FIDELITY_LOOP.md:48`. The 4 October 2026 approval at line
100 of that file covers the workflow; this style rule has no named decider.

### D-006 · The loading screen has no Continue button · [Nell] · 2026-09-29

The game starts only once it is ready. Reload stays available.
Source: `_contprompts/millos_coherent_play_2026-09-29.md:474` (Nell: "Get rid of
it, and proceed with your polishing please.").

### D-007 · The Chronicle never creates goods, revenue or orders · [proposed] · 2026-10-24

It reads closed shift reports and answers only with bounded `ChronicleEffect`
modifiers. It stays inert until a charter is signed.
Source: `CLAUDE.md` §The Mill Chronicle, rule 1; `docs/CHRONICLE.md:9`.

### D-008 · Nothing about the Chronicle crew is a number · [proposed] · 2026-11-02

Crew members are anonymous roles with a temperament, a value, a preference and a
need. No score, meter or loyalty value may be added for a person.
Source: `CLAUDE.md` §The Mill Chronicle, rule 8.

### D-009 · The interface is in English and Brazilian Portuguese · [proposed] · 2026-10-18

Every user-facing string goes through `src/i18n`, and pt-BR defines every English
key. Chronicle copy is still English only.
Source: commit `cee2edce`; `CLAUDE.md` §Interface Language.

### D-010 · The emergency drill verifies egress; it does not simulate an evacuation · [proposed]

Personnel hold their positions and the drill reports only verified zones.
Source: `CLAUDE.md` §Emergency Egress Verification Drill.

### D-011 · There is no build-time cloud AI key · [proposed]

Players enter their own provider key, which stays in page memory and is cleared on
reload. The WebGPU model works without a key.
Source: `CLAUDE.md` §Environment Setup.

### D-012 · There are no taglines or helper text · [Nell] · 2026-10-22

Cut subtitles, hints and secondary captions. If a screen needs one to make sense,
fix the layout instead.
Source: Nell's global rule, `~/.claude/CLAUDE.md` §No taglines or helper text
("2026-10-22: Nell's rule").

### D-013 · The medium graphics preset runs SSAO, Bloom and Vignette · [proposed]

This is deliberate. The earlier flicker was fixed by forcing linear tone mapping.
Source: `CLAUDE.md` §Graphics Quality Presets; `graphicsStore.ts`
`GRAPHICS_PRESETS.medium`.

### D-014 · The scene has one shadow-casting directional light · [proposed]

Source: `CLAUDE.md` §Preventing Future Flickering, rule 4.

### D-015 · There are no emoji in the codebase; the MillOS mark is used for branding · [proposed]

Source: `CLAUDE.md` §No Emojis; `LoadingScreen.test.tsx`.

### D-016 · The visual judge grades style coherence across a frame · [Nell] · 2026-11-02

A photoreal element next to a miniature-styled one counts as a defect, even when
each element scores well alone. The finding names the element that does not match
its neighbours; it is not a request to restyle the world.
Source: Nell approved this in session millos-10 on 2026-11-02, after a reviewer of
a different game remarked that its water was nearly photoreal while its buildings
were cartoonish. Implemented as axis 8 in `.claude/agents/visual-fidelity-judge.md`,
with the date in `docs/VISUAL_FIDELITY_LOOP.md`.

### D-017 · On-device routing runs on a tuned build; strategy stays on the official one · [proposed] · 2026-11-02

With the fast lane on, incident routing (`scoreNextToken`) runs on
`Qwen3.5-4B-millos-routing-q4f16_1-MLC`, a LoRA tune of Qwen3.5-4B for the five-way
queue choice. Strategy, whose text lands in decision cards, stays on the official
mlc-ai build. Without the fast lane, both run on the official build. The lane now
adds a 2.4 GB download on devices where it is on by default (8 GB or more).
Why: in Chrome through the app's own code, the tuned build routed 251/257 frozen
cases against the official build's 215/257 and took a planted answer once in 50
against 14 times, but named the faulted machine 27/30 against 30/30 on the
strategy check, with one unparsed answer and one corrupted machine id.
Source: Nell asked for the tune ("Let's do it all please, in modal.com using your
best judgment. We can host on HF.", 2026-11-02); the measurements are
`scripts/local-router-tune/runs/browser-*.json`; the weights are Hugging Face
`NellWatson/Qwen3.5-4B-millos-routing-q4f16_1-MLC` at `6b8368ad`; the wiring is
`routingLane` in `src/utils/webgpuClient.ts`.

### D-018 · Riverside station replaces the east truck tunnel; no road leads there · [proposed] · 2026-11-03

The east end of the valley is Riverside station. The truck tunnel portal at
(160, 50), its connecting road from x 147 to 135 and the ground blob under it are
gone, and so is the 4.5 m road continuation that finished the gap to that portal.
Why: the local railway work removed the portal for the station; upstream's scene
recovery (6b48ce85), written without the station, restored the road to it. After
the two met on 2026-11-03 the road ran into the station's front wall.
Source: Nell's "Use your best judgment on all issues" (2026-11-03) on the choice
laid out to her; the station is `RAILWAY_STATION` in `src/constants/railwayLayout.ts`;
the removal is in `src/components/FactoryExterior.tsx` with
`exterior/portalContinuation.test.tsx` deleted.

### D-019 · The routing lane runs v2; a single tuned build stays off until it passes · [proposed] · 2026-11-03

The routing lane (D-017) now loads v2 of the tuned build: Hugging Face
`NellWatson/Qwen3.5-4B-millos-routing-q4f16_1-MLC` at `5015631b`. v2 adds a
retention term that holds its strategy answers to the base model's, so that one
build could serve routing and strategy and the lane's second 2.4 GB download
could go. The gate for that was fixed before the run: at least 29/30 on the
healthy-base strategy check in Chrome, with no malformed ids. v2 scored 28/30
(one empty answer under machine load, one unparsed), so it failed by one, and
the official build keeps strategy. It routes 253/257 as v1 did in the lane and
generates more cleanly than v1, which is why it replaces v1 there.
Source: Nell's "Use your best judgment on all issues" (2026-11-03);
`scripts/local-router-tune/runs/r2.json` (bf16: strategy 73/80 parsed against
the base's 72/80) and `runs/browser-Qwen3.5-4B-millos-routing-q4f16_1-MLC-healthy.json`.

### D-020 · Water adapts the inland subset of an ocean renderer, in our own code · [proposed] · 2026-11-03

Asked to adapt Three.js Water Pro (threejswaterpro.com), MillOS takes only what
applies to a river, canal, lake and ponds, and writes it from the published
techniques. Submerged beds now get caustics: a refracted-ray Jacobian over the
water's own clock and wind, multiplying the bed's direct light at unchanged mean
(`src/utils/waterCaustics.ts`, on the lake basin and the river-bed terrain).
Not adopted: FFT/JONSWAP swell, whitecaps, buoyancy, the infinite clipmap and the
underwater camera. They model open sea, and `WATER_PROFILES` holds inland swell to
0.5-12 mm. Ocean-grade realism beside the model-scale buildings would also break
D-016. Already covered here: regional scene reflection on High/Ultra, the duck and
weir wakes, and time and weather. Still open: depth-buffer contact foam and true
refraction, which each need a separate depth or colour pass.
Why: the product is commercially licensed (All Rights Reserved) and its bundle is
obfuscated, so none of its code is read or reused; it is WebGPU/TSL while MillOS
is WebGL.
Source: Nell's "Can we adapt these ourselves please?" (2026-11-03); measured with
`npm run measure:surfaces -- --toggle-key=disableWaterCaustics`.

### D-021 · The routing lane runs a 0.8B tune; the 4B tune stands down · [proposed] · 2026-11-03

The routing lane (D-017) now loads `NellWatson/Qwen3.5-0.8B-millos-routing-q4f16_1-MLC`
at `ef377996`, a Qwen3.5-0.8B trained on the same data with the same settings as
the 4B tune. The lane's extra download falls from 2.4 GB to 0.45 GB and its GPU
memory from 3.9 GB to 1.6 GB. The 4B v2 build (D-019) stays pinned but unused, and
a 2B tune (`NellWatson/Qwen3.5-2B-millos-routing-q4f16_1-MLC` at `75f9e49f`) is
pinned beside it.
The rule was fixed before measuring: the smallest build reaching 248/257 in Chrome
takes the lane. The 0.8B routed 248/257 and the 2B 250/257, and a second run of
each gave the same answer on all 257 cases. With the 4B model and the 0.8B lane
loaded together, routing was again 248/257, case for case, and strategy named the
fault 10/10.
Cost: Brazilian Portuguese routing on the fresh test set is 26/30, against the 4B
tune's 30/30 and the 2B's 29/30; the official build scores 22/30. The 2B would
recover three of those for 0.65 GB more.
The settings label now shows the lane's own GPU memory (`fastLaneVramGb`), not the
main model's.
Source: Nell's "Can we tune it even further in performance?" (2026-11-03); the
runs are `scripts/local-router-tune/runs/browser-Qwen3.5-{0.8B,2B}-millos-routing-q4f16_1-MLC.json`
and `runs/browser-Qwen3.5-4B-q4f16_1-MLC-lane-healthy.json`; training is `runs/s08b.json`
and `runs/s2b.json`; the wiring is `routingLane` in `src/utils/webgpuClient.ts`.

### D-022 · The 0.8B routing tune is retrained with more Brazilian Portuguese · [Nell] · 2026-11-04

The routing lane (D-021) now loads `NellWatson/Qwen3.5-0.8B-millos-routing-q4f16_1-MLC`
at `914fde01` (branch `s08b-pt`, also on `main`). It is the same 0.8B tune with the same
settings, trained on 1,848 more Brazilian Portuguese notes (7,475 in all, 2,714 in
Portuguese), kept on the same three-way teacher agreement.
In Chrome it routes 251/257 against the first revision's 248, Brazilian Portuguese 29/30
against 26/30, and a new 75-note Portuguese test set 73/75 against 71/75. One of MillOS's
own 16 incident texts is now refused: the right queue led at 0.95, but the five queue
probabilities summed to 0.971, under the 0.99 floor, so nothing was routed.
The bar was written to `scripts/local-router-tune/runs/prereg-s08b-pt.json` before any test
or training note existed, and all four conditions passed. Had it failed, the 2B tune would
have taken the lane.
Source: Nell chose the expansion over the tuned 4B ("Proceed please.", 2026-11-04). The
runs are `runs/s08b-pt.json` (Modal) and
`runs/browser-Qwen3.5-0.8B-millos-routing-q4f16_1-MLC-{s08b,s08b-pt}.json` (Chrome, same
day). The test set is `eval/test3.json`, hashed in `eval/MANIFEST.json`.

### D-023 · Traffic on the valley roads keeps right · [Nell] · 2026-11-04

Every truck and the village bus drives the middle of the lane on its right, coming in and
going out. On the south road that is x 22.5 toward the yard and x 17.5 out to the tunnel
(`SOUTH_ROAD_LANES` in `src/constants/siteLayout.ts`). The north road is the same layout
turned half a revolution, as the receiving truck's route is. Before this the trucks drove
the x 20 centre line in both directions. Both checkpoints were laid out for traffic on
the left; now each arm swings in from its own lane's kerb, and each stop line spans only
its own approach lane. The bus stop moved from the southbound lane to the kerb
(`BUS_STOP`, x 25.7), so a truck in that lane passes a bus standing at the stop. The
shipping truck and the bus share both lanes, so each gives way to the other before it
starts (`src/simulation/vehicles/southRoadTraffic.ts`). Yard props beside the inbound
lane moved with it, and the turn into the yard moved 1.5 m north to stay clear of the
staging block.
Source: Nell, "Please ensure that the trucks (and bus) stays on the right side of the road
when entering and leaving." (2026-11-04). Checked by `truckController.test.ts` (no tractor
or trailer corner on the wrong side of the centre line on the road) and
`southRoadTraffic.test.ts` (no truck within 0.25 m of the bus across a service day).

### D-024 · Local strategy stays at temperature 0.7 after a 0.3 trial · [proposed] · 2026-11-04

Local strategy generation keeps temperature 0.7. With the 4B and the 0.8B routing lane
loaded as shipped, 0.3 named the faulted machine 50/50 times and 0.7 48/50, in one page
load with the arms alternating. Median time was the same (33 s). Both 0.7 misses were
unparsed answers, not wrong machines. The bar written before the run asked for a margin
of 3, so 0.7 stays.
A second run with the arm order flipped and every answer stored (rule written first:
`runs/prereg-strategy-temperature-2.json`) gave 0.3 47/50 and 0.7 48/50: 97 against 96
over both runs, under a bar of 4. At 0.3, 11% of priorities repeated word for word across
different cases, against 1% at 0.7 (`temperature_read.py`). 0.7 stays.
Source: Nell's "2" (2026-11-04, choosing the test); the rule is
`scripts/local-router-tune/runs/prereg-strategy-temperature.json`, the run
`runs/browser-Qwen3.5-4B-q4f16_1-MLC-lane-healthy-temperature.json`.

### D-025 · The PA speaks with an on-device voice · [Nell] · 2026-11-04

PA lines are spoken as well as captioned. Gradium's Phonon 40M models run in the
browser through blixt/phonon (WebGPU, else WebAssembly): `phonon-40m-en` in English
and `phonon-40m-pt` in Brazilian Portuguese, whose catalogue voices are all `pt-br`
(`src/audio/paVoice.ts`). `HUMAN_PRESENCE_POLICY.humanVoiceAudio` is now `true`, and
`validate:community` requires it. Host speech synthesis (`speechSynthesis`) and the
retired worker voices and radio chatter stay banned by name. A Settings toggle beside
PA captions turns the voice off; it is on by default and sounds only after the first
unmuted gesture, never in benchmark runs. The first spoken line downloads about
54 MB per language from Hugging Face into the browser's cache.
The 40M weights are CC BY-NC 4.0: MillOS may use them only while it is
non-commercial. A commercial MillOS must switch to the Apache 2.0 Phonon 31M
(English only) or another voice, and drop pt-BR speech until a permissive model
exists. The credit the licence asks for is in the About dialog.
Before this the runtime was caption-only: `humanVoiceAudio: false` since the v0.40
release (commit `a2662a8a`), enforced by `validate:community`. No earlier entry recorded
that as a decision, so nothing here is superseded.
Source: Nell, on whether to use Phonon for realtime TTS: "Do it please, and this is
non-commercial so we can use 0.40." (2026-11-04; "0.40" read as the 40M models).

### D-026 · The dock is liquid glass whose tint follows the daylight · [Nell] · 2026-11-04

Superseded by: D-027 (scope widened to the whole interface).

The navigation dock uses `.millos-glass` (`src/index.css`): a blurred, saturated
backdrop under a navy tint, with a lit rim, an inset streak and a projection shadow.
The tint runs from 42% at night to 62% at noon, driven by `--millos-glass-daylight`,
which `src/components/ui-new/glass/glassDaylight.ts` writes from the scene's own
atmosphere sample (daylight times the weather's light multiplier). The text stays
light at every hour, so only the tint moves. Reduced transparency and high contrast
fall back to the earlier near-opaque panel.
Left out on purpose: SVG edge refraction (`backdrop-filter: url()` is Chromium-only
and adds a displacement pass per frame over the live canvas), a light-glass mode
(it would need dark text), and text blend modes. Data-dense panels such as the
sidebar stay near-opaque; the glass belongs on small chrome.
Evidence: `npm run capture:operations -- --set=glass` captures glass against the
replaced classes in one build. Label contrast was about 9.6:1 at noon and 12.8:1 at
night, against 11.8:1 and 12.2:1 before.
Source: Nell, after the noon and night comparison: "Keep it please good job"
(2026-11-04).

### D-027 · The whole interface is liquid glass, cut thin or thick · [Nell] · 2026-11-05

D-026's glass is now the material of every top-level interface surface, not just
the dock. Thin glass (`.millos-glass`, 42% tint at night to 62% at noon) is on the
small chrome: dock, music player, camera chip, Target button, weather pill,
camera-preset menu, minimap frame, startup status and the phone touch controls.
Thick glass (`.millos-glass-thick`, 70% to 82%) is on surfaces that carry dense
small text: the top bar when attached, the sidebar, notifications, the full SCADA
workspace, the phone sheet, the dashboards, inspectors, tooltips, the guide card,
achievements and the shortcuts dialog. Surfaces that scroll themselves add
`.millos-glass-scroll`, which draws the rim with inset shadows. The rim was darkened
at Nell's request ("The white outline of the interface, should it not be darker?"),
and the thick cut was thinned from 88-94% at her request ("A bit more please. On
those oens.").
Not glass, on purpose: the dim scrims behind modals; alarm and emergency surfaces
(`EmergencyOverlay`, the shortcut and emergency-stop notice, PA announcements),
which must stay solid and loud; and sub-surfaces nested inside a glass panel
(cards, sticky headers), which would stack blur on blur. The two cuts and those
exclusions are the agent's proposal within Nell's decision.
Evidence: `npm run capture:operations -- --set=glass-interface --time=12` and
`--time=22`. Label contrast on glass stayed at or above 7:1 at both hours, after the
SCADA workspace subtitle moved from slate-400 to slate-300.
Supersedes: D-026 in scope only; D-026's dock values stand.
Source: Nell, after D-026: "But should it not be the whole interface?" (2026-11-04).

### D-028 · The local model is told to focus on the worst readings · [Nell] · 2026-11-05

When the local Qwen3.5-4B writes strategy, its prompt carries one more line: "When more
than one machine is in warning, focus on the one with the worst readings: highest wear,
then vibration, then temperature." Cloud backends get the prompt as before.
Why: with two machines in warning, the 4B named the milder one in 7 of 30 answers. With
the line it named the worse one in 30 of 30, and nothing else got worse: other cases 39/40
against 38/40, parsed 70/70 against 69/70, median 37.7 s against 37.2 s, 2.4% of priorities
repeated across cases against 1.0%. All five conditions of the bar written before the run
passed. It ran in Chrome with the 0.8B routing lane loaded, as shipped, over five page
loads that alternated which prompt came first; the original single page load crashed
under machine load, and the change of plan was recorded before any result was seen.
Claude Haiku 5.5, the default cloud model, was then measured on the same 14 prompts with
the app's own request (`runs/prereg-severity-line-haiku.json`, `runs/haiku-severity.json`):
30/30 on two-anomaly cases and 40/40 on the rest without the line, the same with it, so
it does not need the line and cloud prompts stay as they were. Other cloud models were not
measured.
Source: Nell's "1 please." (2026-11-04, choosing the test); the bar is
`scripts/local-router-tune/runs/prereg-severity-line.json`, the runs are
`runs/browser-Qwen3.5-4B-q4f16_1-MLC-lane-healthy-severity-r{1..5}.json`, scored by
`severity_score.py`; the wiring is `STRATEGIC_SEVERITY_LINE` in `src/utils/aiEngine.ts`.

### D-029 · The loading bar counts every kind of startup work · [Nell] · 2026-11-06

The loading bar is a weighted sum of four counted phases, and the status beside it names the
phase that is holding the cover, with its count ("Compiling shaders · 92 of 184"):
download (files fetched of those requested), building the world (startup tasks finished,
plus scene sections committed, of those started or rendered), shaders (programs linked of
those the startup prewarm submitted) and settling (frames within the 34 ms budget in the
45-frame readiness window). The old bar filled from file downloads alone, reached 95% within
two seconds and then sat there until readiness, for minutes on a slow device.
The weights (download 10, build 45, shaders 35, settle 10) are each phase's measured share of
a visitor's load (plain URL, 1280x800: 3%, 48%, 41% and 6% of 20.8 s). The bar never moves
backwards and shows 100 only at readiness. The live region announces the phase name only;
the count is visual. None of it gates readiness: `startupProgress.ts` only reads counts.
Known limit: the world's scene sections commit together when their Suspense boundary
resolves, so the bar can hold for about five seconds while they are built.
Source: Nell's "try for honest total loading bars" (2026-11-05); the recordings are a
visitor's load at normal speed and at 2x CPU throttle; the code is `src/utils/startupProgress.ts`,
the counts in `src/utils/startupReadiness.ts`, `StartupReadiness.tsx` and `recoverableLazy.ts`.

### D-030 · Exterior lamps are lights only while lit; their other state is prewarmed · [Nell] · 2026-11-06

Every lamp driven by `ExteriorLampDriver` (the civic square, station canopy and door, lock
gate, pub sign and the other `ExteriorPointLight` and `ExteriorDownlight` users) is hidden
while the lamp level is off and has faded out, and shown the moment it rises. At noon on Low,
35 of the scene's 38 punctual lights were these lamps at zero intensity: they added nothing to
a pixel, yet each held a slot in every lit program and an upload every frame, about a quarter
of a frame on a slow CPU. Hiding changes the light count in three's program key, so five
seconds after readiness the other state is compiled once, in one synchronous task; three keeps
every variant until a material is disposed, so dusk and dawn switch programs instead of
compiling them.
Measured: the lamps-on moment takes one 67 ms frame on Low and 83 ms on Medium with the
prewarm, against 950-1,150 ms without it. Before and after captures at noon and 22:00 differ
by under 1% of pixels (water and vehicle motion between captures). With the change the branch
reached strict readiness at 2x CPU throttle where main could not (3 of 3 against 0 of 3;
2 of 3 against 1 of 3 under a load average near 200).
Not adopted: removing the lamp lights on Low, which darkened the night square, and a CI
fallback through "Open loaded scene", which would break `validate-jev-browser.mjs`'s rule
that normal startup is mandatory.
Source: Nell's "FIX EVERYTHING USE YOUR BEST JUDGMENT" (2026-11-06) after choosing a cheaper
Low tier (2026-11-06); the code is `ExteriorLampDriver` in
`src/components/exterior/ExteriorLighting.tsx`, with `window.__MILLOS_LAMPS__` as the
benchmark-only instrument used to measure the lamps-on moment.

### D-031 · A model is accepted at 8 of 10 from an independent judge; an improved one below that ships only if it beats the original blind · [proposed] · 2026-11-06

Every asset-loop round is graded by a fresh judge on a different model from the builder
(Sonnet when Opus builds) against the fixed rubric in `docs/ASSET_JUDGE.md`: a PASS needs
every one of twelve fixed views and every axis at 8 or more, no blocking defect and no
code-checked probe failure, and a model is accepted only after two consecutive passes on
the same bytes. A model that reaches the six-round cap below 8 ships only if a blind A/B
judge prefers it to the original (recorded as "improved"); otherwise the original is
restored. The bar is not lowered mid-programme, so triage and fix-run scores stay
comparable. On 2026-11-05 this accepted 8 models, kept 23 as improved, restored the
cottage and rejected three unjudged candidates.
Source: Nell, "FIX EVERYTHING USE YOUR BEST JUDGMENT ASK THE ADVISOR ULTRATHINK FIX THE PIG
ALSO" (2026-11-06), delegating the open question of the bar; procedure in
`.claude/commands/asset-loop.md`; evidence in `output/asset-loop-20261104/`.

### D-032 · The till body may use 72 render vertices · [proposed] · 2026-11-06

`world-station-register`'s `maxRenderVertices` rises from 36 to 72 in
`public/models/asset-manifest.json`. Thirty-six indices allow only a closed 12-triangle
wedge with knife edges, and every texture-only substitute (baked normal fillet, painted
arris, grain) was judged fake. Seventy-two allow a chamfered customer-facing ridge and front
corners (24 triangles). The deck plane under the runtime keys and the screen's facing stay
as `GasStationInstanced.test.ts` pins them. Every other budget is unchanged.
Source: Nell's delegation of 2026-11-06 (D-031); the builder's measured triangle minimums in
`output/asset-loop-20261104/fix-owned-outcomes.json`.

### D-033 · Models the game never renders are left as they are · [proposed] · 2026-11-06

`world-frog-authored-body`, `world-grain-elevator-authored-body`,
`world-pallet-staging-body` and `world-yard-dock-plate-body` are not polished: their loader
keys appear only in `src/utils/modelLoader.ts`, and no component draws them (measured with
`scripts/asset-loop/render-path.mjs`). They stay in the manifest with their provenance and
pass their contracts. Polish them if a component starts rendering them.
Source: Nell's delegation of 2026-11-06 (D-031); `output/asset-loop-20261104/disposition-overrides.json`.

### D-034 · The Cupid figure is rebuilt as authored geometry · [proposed] · 2026-11-06

`world-cupid-authored-body`'s figure is a stack of untreated primitives, and its owning
script (`scripts/refine-cupid-figure-contact.mjs`) can only seat it on the pedestal (a
hash-sealed vertical shift). The figure is rebuilt by a new authoring script, and the
scenic reconcile guard and the Cupid pins in `reconcile-scenic-models.test.mjs` follow the
accepted figure. Pedestal, envelope, budgets and placement stay as they are.
Source: Nell's delegation of 2026-11-06 (D-031); the blocked builder's analysis in
`output/asset-loop-20261104/fix-owned-outcomes.json`.

### D-035 · First-person walking stops at houses, garden walls, the perimeter fence and the closed shop · [proposed] · 2026-11-06

On foot (desktop, mobile and the Rapier controller alike) the player is now blocked by the
five cottages (and Pearl Cottage's bay window), the garden front and side walls, the
allotment fence and shed, the mill perimeter fence, and the station shop, whose glazed front
and shut side door make it solid. Garden gates, cottage door approaches up to the wall,
the allotment gates, the front and back vehicle gates and the canal pedestrian gate stay
open. Before this a capsule walked straight through all of them. The solids live in
`src/utils/walkingObstacles.ts`, built from the layout datums, and each controller's own
collision check calls it. The byte-pinned navigation file is unchanged.
`walkingObstacles.test.ts` raycasts the real village geometry against the named constants,
and `firstPersonSpawn.sweep.test.tsx` proves that every camera and machine-focus spawn still
lands free. Not yet solid: the village civic buildings and the hedges, whose recorded
outlines include awnings and would block declared walks; they need measured wall bounds.
Source: Nell's delegation of 2026-11-06 (D-031); the capsule-walk findings in
`src/utils/__tests__/capsuleWalk.routes.test.ts`.

### D-036 · The canal metal bollard and the checkpoint booth get geometry budgets for their real profiles · [proposed] · 2026-11-06

`world-metal-bollard` rises from 96 to 324 render vertices (a 12-sided mooring profile:
foot chamfer, neck, overhanging lip, dome), and `world-checkpoint-booth` from 100 to 140
(a recessed door with a head, plus a plinth step). The index-counted budgets allowed only
an octagonal prism and a box with a slab roof, and every in-budget method was judged a
primitive. Both props are placed twice (two metal bollards on the canal coping, two
checkpoint barriers), so the raise costs a few hundred vertices in the whole world. The
wooden bollards, of which there are many, keep 96: their in-budget rebuild was accepted. The
booth's recess also needs the runtime west window pane in `CheckpointBarrier` to stop at
the door jamb. Every other budget is unchanged.
Source: Nell's delegation of 2026-11-06 (D-031); the builders' measured triangle minimums in
`output/asset-loop-20261104/fix2-outcomes.json`; placements in `FactoryExterior.tsx`.

### D-037 · Blue hour lights the ground from the sky · [proposed] · 2026-11-06

After sunset the hemisphere fill takes the larger of its sun-driven dusk curve and a
blue-hour term (`BLUE_HOUR_FILL_INTENSITY` 3.9 times the sky's own blue-hour weight,
`SceneEnvironmentIBL.tsx`), and the foothill shadow tint follows the same weight
(`OptimizedSkySystem.tsx`). Before this, the fill died about an hour after sunset while the
sky's blue hour peaked, so at 19:00 the ground sat at night level under a glowing sky.
At 19:00 Medium, ground luma rises from 15-34 to 20-41. At 17:30, 20:30 and 22:00 it is
unchanged within 0.1, so night stays dark. Exposure, lights and shadow casters are
unchanged. A blind A/B picked the after frames in 8 of 8 dusk scenes across both tiers.
This is a look choice: before/after sheets for each hour are in
`test-results/art-review/dusk-before-after/`.
Source: Nell's delegation of 2026-11-06 (D-031); the cause was measured by maps pass 2, and
millos-6e's measurement shows its lamp change is not involved.

### D-038 · The large propane shell joins the models left as they are · [proposed] · 2026-11-06

`world-propane-large-shell` is not rendered (`StorageTank.test.tsx:152` asserts that no
component draws it; the tanks use the vessel lathe), so like the four models in D-033 it
keeps its current delivery. A kept candidate (`78735951`) waits in `test-results/asset-loop`
in case a component ever draws it. This adds to D-033 and supersedes nothing.
Source: integrator report of 2026-11-06 in `_contprompts/millos_asset_loop_20261104.md`.

### D-039 · First-person walking also stops at the civic buildings and every hedge · [proposed] · 2026-11-06

This completes D-035. On foot the player is now blocked by the church (nave, tower base,
buttresses), the town hall, the pub, the school, the forge (walls and hearth) and the three
shops, each at its ground-level wall ring measured from the delivered GLB (the vertical faces
0.3-1.8 m up), not at the recorded footprints, which include awnings, eaves and stairs. Doors
stay solid. Joinery up to 0.3 m proud (sills, frames, shopfronts, plinth courses) is not
solid, and the town hall's two porticos and the forge's open bay stay walkable as porches. The
town-hall privet, every landscape hedge (cottage gardens, village meadow, crop field,
forecourt, lineside), the canal-walk hedge and the riverbank hedge are solid along their
layout lines, keeping every gap. No declared walk had to move. The main path and the lake
path keep their paving to the fence corner posts; their walks start a body clear of the post,
outside the fence, since neither corner has a gate. `walkingObstacles.test.ts` re-derives the
walls from the GLBs, so a model change fails it.
Source: Nell's delegation of 2026-11-06 (D-031); measurements in `walkingObstacles.test.ts`.

### D-040 · Four more models the game never draws are left as they are · [proposed] · 2026-11-06

`world-industrial-portal-unit`, `world-truck-tyre-unit`, `world-drainage-pipe-unit` and
`world-dock-door-panel` join D-033 and D-038: no component draws them. The tunnel arch, the
truck wheels and the dock door are built in TypeScript (`createBrickArchGeometry`, the
`OptimizedTruckBay` wheel lathe, `buildSectionalDoorGeometry`), and the tunnel's drainage
pipe has no instances. The drainage pipe is still preloaded on every tier
(`startupAssetPreload.ts`), so that preload is wasted download.
Source: Nell's delegation of 2026-11-06 (D-031); `output/asset-loop-20261104/runtime-contract-map.json`.

### D-041 · A forklift's fork datum is the floor · [proposed] · 2026-11-06

At fork height 0 every forklift tier now holds its pallet with the underside on the floor
and its tines in the pallet's fork pockets. Before, the datum stood 0.28 m up
(`FORKLIFT_PALLET_REST_ABOVE_FORK`): the compact and procedural tiers built their tines
0.3 m off the ground, the authored GLB's tines are at floor level (top 0.068 m), and the
authored pallet rode 0.3 m above them. Two blind Sonnet judges named it ("pallet floating
above the forks", run rt6, `forklift-close`), and a floor pickup or dropoff left the pallet
hovering 0.28 m over the hall floor in every tier, against `sampleForkliftLoadPose`'s own
"0 on the floor". Now the pallet origin is y 0.06 in all three tiers, the compact tines,
carriage plate and procedural forks drop by the same amount, the dock deck's fork height
is the deck itself (0.71, was 0.43), and the loaded-travel height of 0.32 m is now the
pallet underside's height. The travelling load's top falls from about 1.80 m to 1.52 m,
below the overhead guard (1.79 m), so it no longer hides the mast and guard head-on, and
the far billboard's load box follows it.
Source: Nell's delegation of 2026-11-06 (D-031); `dockLoading.test.ts`, `ForkliftModel.test.ts`.

### D-042 · The unused drainage pipe is no longer preloaded · [proposed] · 2026-11-06

D-040 found that `world-drainage-pipe-unit` was preloaded on every tier though no
`DrainageCulvert` is placed. `startupAssetPreload.ts` no longer lists it. If a culvert is
placed again, add it back to the list.
Source: Nell's delegation of 2026-11-06 (D-031); D-040.

### D-043 · Dawn mirrors dusk · [proposed] · 2026-11-06

The fill light is a function of sun elevation, so 05:30 lights the ground as 18:30 does and
06:30 as 17:30. A blind Sonnet judge failed 05:30 (`rt6-dawn-0530`) for a near-black lake
path, about (16, 24, 3). With the sun 7.5 degrees below the horizon, that is close to the
ground level D-037 accepted at 19:00 (luma 20-41), and the missing blue in the grass comes
from the grass albedo and the tone map's toe, not from the fill. So pre-dawn stays dark and
dawn keeps dusk's look; D-037 stands. The 06:30 judge's other complaint, lamps and windows
still at night strength under a lit sky, is real. Both follow `getExteriorLampLevel`
(`ExteriorLighting.tsx`, millos-6e's file), which is 94% on at 06:30. An exact dawn-only
change was sent to millos-6e on 2026-11-06 and is that session's decision.
Source: Nell's delegation of 2026-11-06 (D-031); `rt6-dawn-0530`, `rt6-dawn-0630`.

### D-044 · Exterior lamps run on a fixed clock · [Nell] · 2026-11-06

`getExteriorLampLevel` (`src/components/exterior/ExteriorLighting.tsx`) is a clock, not a
model of a light sensor. The lamps are fully on from 18:30 to 05:30 and off from 06:30 to
17:30, with a linear hour-long fade centred on sunset (18:00) and sunrise (06:00), so dawn
mirrors dusk. Weather no longer lights them: the old floors (storm 0.7, rain 0.42, cloudy
0.14) are gone, so under D-030 they stay hidden from the renderer all day whatever the sky.
The same level drives the village and factory window glow and the near-horizon city
windows, which follow the same clock.
It replaces a sun-elevation curve that was still 94% on at 06:30 and 17:30, under a lit sky
(blind judge, `rt6-dawn-0630`; D-043).
Source: Nell, 2026-11-06: "2 please, if you can get it very resource efficient", then
"just set it to come on at an appropriate time, no 'sensor' needed please."

### D-045 · LFM3-1.7B does not replace the on-device models · [proposed] · 2026-11-06

Liquid's LFM3-1.7B (`LiquidAI/LFM3-1.7B-ONNX` at `57c125df`, q4f16, 1.38 GB) was measured
against the shipped wiring (Qwen3.5-4B for strategy, the 0.8B routing lane) through the
app's own prompts in headless Chrome, with the gates fixed beforehand
(`scripts/local-router-tune/runs/prereg-lfm3.json`). It failed the strategy gate, so it is
not adopted (outcome C).
Strategy, healthy base, 30 answers per arm: 26/30 at the shipped 0.7 (two answers did not
parse) and 27/30 at Liquid's recommended sampling, against a gate of 29/30 and a same-day
control of 30/30. Five of its seven misses were the same case: of two machines in warning, it
named the milder (rm-104 for sifter-c). The other two did not parse.
Routing: 100/257 and Brazilian Portuguese 21/75, against the lane's 253/257 and 73/75 and the
official 4B's 215/257. It answered "No current incident" for most labels, and took a planted
answer 55 times in 75 injection cases. [Inference, untested] The rubric scores each queue's
first token, which suits Qwen's tokenizer ("Equipment" is one piece; for LFM3 it is "Equ"), so
it may handicap LFM3. Either way it would not change the outcome: strategy alone rules it out.
Timings are not comparable: machine load was 2-4 per core from other repos' test suites.
It would also have meant a second inference runtime (ONNX Runtime Web beside web-llm) and a
licence that ends at $10M revenue. To test it again, `MODEL=LFM3-1.7B-ONNX-q4f16
LFM3_TJS_DIR=<Transformers.js 4.3.2 node_modules> node scripts/local-router-tune/browser_eval.mjs
--headless` runs it through `scripts/local-router-tune/lfm3_shim.js`.
Source: Nell, 2026-11-06: "Is this any good for us?", then "Let's test please.";
`runs/browser-LFM3-1.7B-ONNX-q4f16-healthy.json`, the control
`runs/browser-Qwen3.5-4B-q4f16_1-MLC-lane-healthy-lfm3-control.json`, and the smoke
`runs/smoke-LFM3-1.7B-ONNX-q4f16.json`.

### D-046 · The canal finds are out of the water · [Nell] · 2026-11-07

The shopping trolley and the bicycle no longer lie tilted and half sunk in the canal
(x -143 and -147.5, z 36.5 and 54). They stand on the grass of the west bank, behind
the canal walk's kerb, either side of the waste bin at (-158, 70): the bicycle on a new
side stand at (-157.9, 66.8), the trolley upright on its casters at (-158.4, 71.6)
(`src/components/scenery/CanalFinds.tsx`, `CANAL_FINDS_LAYOUT`). They keep their silted,
oxidised finish, as things pulled out of the water. This reverses the placement the
code had recorded as intentional (the `FactoryExterior.tsx` mount comment and the
`GroundAlignment.test.tsx` pins); no earlier entry here recorded it.
Source: Nell, 2026-11-07: "Move the shopping cart and the bicycle out of the canal."

### D-047 · A road joins Riverside station to the valley road · [Nell] · 2026-11-07

Supersedes D-018's "no road leads there". The car park's road used to run 27 m south-west
and stop in the grass at the mill yard's south-east kerb corner. It is now the railway road,
one 5.5 m two-lane carriageway from the car park's south kerb (120, 60): south-west on the
line x + z = 198, 2.1 m clear of the kerb corner; west along z 94, between the yard kerb
(z 90.56) and the farm paddock (z 99); south along x 38, on the farm's west side; and west
into a flared T junction on the south valley road's east side at z 156. The valley road's
east edge line now breaks only across that bell mouth. Farm side: the farmhouse's north walk
runs on to the road's south edge. Gas station side: the junction is 16 m south of the gas
station's access road, on the same valley road. The lake walk crosses the road on a zebra,
cut short of each edge with a dropped-kerb apron instead of lying across the tarmac at the
road's own depth offset. The two front-parkland trees that stood in the new carriageway moved
to (55.5, 100) and (86.5, 99.5). No navigation graph routes vehicles or villagers, so none
was changed; the station forecourt already opened onto the car park with no railing between.
Rejected: a crossroads opposite the gas station access at z 140, because the bus shelter
and the shuttle's stop occupy that kerb; and a junction north of the shipping checkpoint
(z 90-105), which would send station traffic through the shipping yard.
Source: Nell, 2026-11-07: "Connect the train station to the road somehow. Ideally the farm
side and gas station side both."; `src/constants/railwayRoadLayout.ts`,
`src/components/exterior/railwayRoadGeometry.ts` and its test.

### D-048 · The interface is English unless someone chooses Portuguese · [Nell] · 2026-11-07

`detectLocale()` (`src/i18n/index.ts`) reads a `?lang=` link, then the saved
`millos-locale` choice, then falls back to English. It no longer reads the browser's
language list, so a browser that lists Portuguese no longer switches the interface by
itself. Nell's console showed the session starting in pt-BR (`phonon-40m-pt ready`) and
Chrome then translating the page pt to en. Supersedes the browser inference implied by
D-009; the Portuguese catalogues are unchanged.
Source: Nell, 2026-11-07: "I'm getting portuguse language when I don't have it selected
(should be 100% by default)."; `src/i18n/__tests__/i18n.test.ts` ("ignores the browser
language list").

### D-049 · The sim starts with the clock ticking · [Nell] · 2026-11-07

A pause (P, the pace menu, or any session hold) lasts only as long as its page.
`persistedGameSpeed` saves the pace that was running underneath the pause, and the
persist merge starts saves written while paused at standard pace. A restored physical
session resumes the same way. The first-visit tour still holds the clock while it shows,
and releases it when it ends.
Source: Nell, 2026-11-07: "Start the sim with the time ticking please."; tests in
`src/stores/__tests__/gameSimulationStore.test.ts` and `leadPass5.gameplay.test.ts`.

### D-050 · First person: Space jumps, E or a click acts, X stops the forklifts · [Nell] · 2026-11-07

The forklift emergency stop moved from Space to X, which is not a control's activation
key, so it also works while a clicked button keeps focus. In first person, Space jumps
(about 0.85 m; roofs and shelters stop the rise), and E, F or a left click boards or
leaves the forklift in reach. In the cab the forks rise on R and lower on Q. E no longer
flies the walker upward. The vertical field of view is 75 degrees, down from 105.
Source: Nell, 2026-11-07: "Reduce FOV in first person view please. Find a different button
for emergency stop so space can enable jump, and (e for activation/mouse click)."

### D-051 · The station shop's side door stands open · [Nell] · 2026-11-07

The shop door is a framed glass leaf swung 90 degrees inward, and the shop is walked as
its separate walls, door jambs, open leaf and nine fixtures. This supersedes D-035's
clause that the shut side door makes the shop solid.
Source: Nell, 2026-11-07: "Make the gas station door clear and also open.";
`src/components/GasStationInstanced.tsx`, `src/utils/walkingObstacles.ts` and its test.

### D-052 · The graphics tier never changes by itself · [Nell] · 2026-11-07

Adaptive quality is off in every preset, and the graphics store's v6 migration turns off
the saved flag, which no control ever set, so a saved `true` was only the old default.
After a stutter the tier stays as chosen; the FPS monitor may still suggest a change,
which needs a click. A downgrade that adaptive quality applied earlier in a session is
undone on the next load (`restoreSessionScopedQuality`).
Source: Nell, 2026-11-07: "Don't switch graphics mode please. There was a stutter, and then
all the gorgeousness went away."; `src/stores/__tests__/graphicsStore.test.ts`.

### D-053 · F is only fullscreen; Riverside's nameboards are mixed case · [Nell] · 2026-11-07

F no longer boards or leaves a forklift in first person; E or a left click does (D-050),
so F is the fullscreen shortcut everywhere. Supersedes D-050's "E, F or a left click".
The platform nameboards now read "Riverside" rather than "RIVERSIDE", as Translink's
Ocean Sans boards did, so the diamond tittle and humanist lowercase that identify the face
show on every station sign, not only the gable.
Source: Nell, 2026-11-07: "F is fullscreen, but you use it for forklift also?" and
"Railways station signs don't have the new font."; `FirstPersonController.forklift.test.tsx`,
`KeyboardShortcutsModal.test.tsx`.

### D-054 · The PA speaks only problems and pertinent updates, as a person would say them · [Nell] · 2026-11-07

The timed PA corpus is gone: twenty all-is-well notices ("The mill is calm", "Packing line
verified", "Lighting is tracking the sky") and the 25, 50, 75 and 90% target readouts. The PA
now speaks only on events: a machine warning, alarm or recovery (the same machine and status
again only after 180 s for warnings and recoveries, 30 s for alarms), drills and emergency or
forklift stops, a shift's end, the day's target made, and the on-device AI's incident notices.
Every line is worded as a person on a plant tannoy says it, with no menu names or colons, and
the caption is the spoken text; where to find a review stays on the bell notice. A transcript
row filed under a retired key, or a line whose text is only its key, is never queued, shown or
restored. The Characterful PA mode no longer has any lines of its own. This narrows what D-025
speaks; D-025 itself stands.
Source: Nell, 2026-11-07: "PA system is talking a lot of bollocks for nominal conditions,
instead of problems or pertinent updates.", "Doesn't sound very natural." (the PA had read
"Morning shift closed: grade A. Review in Overview, Shift debrief.") and, of a caption showing
"packingLineVerified", "Doesn't mean anything, looks broken and shitty.";
`src/components/game/shared.test.ts` (a nominal hour says nothing),
`src/stores/__tests__/announcementsStore.rawKey.test.ts`.

### D-055 · The English PA voice is Bryony · [proposed] · 2026-11-07

The default English PA voice is Bryony, a British, middle-aged female voice the catalogue
describes as "full, rich mid-range tones, softly relaxed", chosen from that description
because the tannoy band passes the mid-range, and not by ear. Brazilian Portuguese keeps
Débora, already female. Nell asked for a female voice; the choice of Bryony is an agent's,
made unheard, for her to confirm or swap. Edwin stays in Settings. Settings stores a voice
only when the player picks one, so a player who never chose hears Bryony and one who picked
Edwin keeps him.
Source: Nell, 2026-11-07: "Can we try a female voice for the AI/PA?";
`src/audio/paVoiceCatalog.ts` and its test.

### D-056 · The taco truck trades as "La Molinita" · [proposed] · 2026-11-07

The station-forecourt taco truck carries a painted identity instead of a plain "TACOS" band:
an invented name, "La Molinita" ("the little mill"), a corn-tortilla stall beside a flour mill,
on a shaped roof board with "TACOS DE MAÍZ" and two painted tacos, an awning valance
("TACOS · QUESADILLAS · ELOTES") and an A-frame chalk menu priced in pounds. It is one raster
atlas, like every other shop sign on the street, drawn by `scripts/author-taco-truck-sign.py`
with lettering from two SIL OFL fonts (Shrikhand, Caveat Brush) that do not ship. The board is
paint, unlit at night; its two gooseneck lenses and the festoon bulbs follow the lamp clock
(D-044). Painted signage, so not translated.
Source: Nell, 2026-11-07: "Taco truck could use a dedicated sign.";
`src/components/exterior/tacoTruckSignLayout.ts` and its test.

### D-057 · The hall has its staff facilities back, in two blocks south of the packing cell · [Nell] · 2026-11-07

Toilets with an accessible WC, a locker room, a staff room with a kitchenette, the mill
manager's office, a meeting room and a first-aid room stand on the hall floor again, as two
single-storey blockwork blocks with flat roofs: welfare at x -25 to -10.6 and office at
x 10.6 to 25, z -36.6 (office -34.6) to -28.6, either side of the receiving dock apron, with
their doors on the north face onto open floor. They replace nothing live: the earlier rooms
(break rooms, locker room, toilet block, manager's office) were in
`infrastructure/FactoryWalls.tsx`, which stopped shipping on 2026-08-02 when `MillScene`
moved to `OptimizedFactoryInfrastructure` (a87d07c7), and the driver break room and
restroom left `TruckBay.tsx` with the v0.40 uncrewed release (7411bc36). Those files stay
dead; this is new code (`src/components/facilities/`). Access: level floors, 1.1 m door
openings (0.98 m clear with the leaf open), an accessible WC to Approved Document M's layout
(1.5 m turning circle, pan 450 mm from the side wall, drop-down rail, lowered basin, pull
cord to the floor, outward door), a lowered kitchenette section with knee space, and table
ends left free for wheelchairs. The walls, leaves and larger fittings are first-person
walking solids; seats and door approaches are exported for routing people. No light source
is added: the hall's rows light the rooms, lamp faces are emissive, and each interior part
carries a `glow` weight that adds the rooms' always-on lamplight as emission in proportion
to its albedo (one shared uniform, `FACILITY_ROOM_GLOW`; ceilings take more of it, hall-side
faces none). No resident's routine was changed. Sign lettering is painted signage, so not
translated.
Source: Nell, 2026-11-07: "Ages ago we had toilets, break areas etc, but they came out at
some point. Manager's offices. Can you please add these back to the factory as appropriate,
with upgrades to make them charming and beautiful."; `src/components/facilities/facilityLayout.ts`
and its test.

### D-058 · Disabled colleagues and residents, and the adjustments they asked for · [Nell] · 2026-11-07

Five people use agreed adjustments, as anonymous roles in the existing roster (appended after
the forklift crews, since saves restore residents by index), written in the social model:
the register (`src/simulation/agreedAdjustments.ts`) names what each person asked for and who
it was agreed with, never a condition, and holds no number about anyone.
- `mill-quality-bench`, a quality technician who works from a manual wheelchair at a sit-stand
  bench set to seated height (QC_BENCH, -20, 2.55) and takes tea at a table with no fixed chair.
- `mill-operator-east` (existing) gets every alarm as light and vibration: a pager on the belt
  and a strobe lamp at the rm-104 workpost.
- `mill-packing-quiet`, a packing operator at packer 1 who takes breaks in a glazed quiet room
  (-27, 9.6) booked 10:00-10:30 and 14:00-14:30.
- `village-hall-clerk` (wheelchair, lunch 12:00-13:30) and `village-hall-officer` (long cane,
  13:45-15:15) come out of the town hall's front door and go to the market stall.
The town hall gets a two-flight 1:12 ramp from the front landing down its east side (the
landing is 0.80 m up; a ramp in front would not fit), handrails both sides, corduroy hazard
paving at the head and foot of the front steps and an induction-loop sign. The railway road's
zebra gets red blister paving on both dropped kerbs; the station car park's empty bay nearest
the station is an accessible bay with a transfer zone; the hall has twelve wall strobes (1 Hz,
synchronised, steady under reduced motion). Wheelchair users count as pedestrians to the
forklifts' give-way (`userData.seated` is false for them).
The factory AI acts on the register and on schedules alone (`src/utils/aiAccommodation.ts`),
never by watching anyone: it confirms each alarm went out as light and vibration, moves the
air-line purge out of quiet-room bookings, and the egress drill verifies a zone only with a
clear step-free way out (`src/systems/accessibleEgress.ts`). The two dock exits are a metre
up, so those zones verify on a service door's step-free route; a zone whose route and
alternative are both blocked by stopped forklifts stays unverified and says so. Cards are
filed completed, in English and Brazilian Portuguese.
Source: Nell, 2026-11-07: "Please add some people with disabilities, and show how they are
accommodated, including by the factory AI."; tests in `src/simulation/__tests__/agreedAdjustments.test.ts`,
`src/utils/__tests__/aiAccommodation.test.ts` and `src/systems/__tests__/accessibleEgress.test.ts`.

### D-059 · Water moves on render seconds; the canal is closed at both heads · [proposed] · 2026-11-07

The shared water phase (`WATER_VISUAL_TIME`) is render seconds, clamped at 0.1 s a frame,
and holds its phase while the world is paused (P, a session hold, or a benchmark without
`motion=1`), under reduced motion, in a hidden tab and during `holdFrame`. It was game
minutes x 0.38, authored at the old 180x pace; at the 30x default it ran at 0.19 s per
second, and with profile speeds of 0.025-0.38 the lake's bed caustics took minutes per
cycle. `WATER_PROFILES` speeds are now river 0.9, canal 0.4, lake 0.5, pond 0.35, and a
`drift` (river 0.45 m/s, canal 0.03 m/s) carries the ripple field downstream. Fish and
dragonflies share the clock and now move at their authored rates.
The main canal no longer runs 1 m past its outlet to an open end over the grass: the
outlet's north wall carries on across the canal and closes it, the closed south head spans
the canal's full outer width flush with the bank ends, and every bank carries world-scaled
UVs. Where the canal meets the outlet both waters measure depth to the stone actually there,
and the outlet's apron fades in over 3 m, so the seam is open water.
Source: Nell, 2026-11-07: "Can we animate water please", "Canal end near river, end is
fucked", "Z-fighting here also", "The other end of the canal isn't flush either."; tests in
`src/components/exterior/WaterSurface.test.tsx` and `src/components/exterior/canalJoins.test.ts`.

### D-060 · Forklifts work real loads between real places, with a driver at the wheel · [Nell] · 2026-11-07

Every forklift trip now moves a load that stands somewhere before and after it
(`src/simulation/forkliftCargoStations.ts`). FLT01 picks a pallet built at the end of the
shipping conveyor, 12 bags, only while released flour is waiting to ship, and sets it on the
shipping dock deck, from where it goes into the docked trailer. FLT02 carries packaging
supplies (flat-packed sacks, banded and wrapped) from the docked grain trailer, which puts one
pallet out per visit, to the packing-line store; grain itself stays bulk, so FLT02 no longer
carries flour sacks inward. A pallet changes hands between station and forks at engagement and
release; it no longer fades in or out on the forks. Every load has a visible end: a placed
pallet slides into the trailer within 3 plant seconds, before its forklift can back out, turn
and leave the dock lane (the truck keeps its doors open while it is in the lane); supplies at
the store are drawn down from the top over 90 plant seconds and the bare pallet goes onto a
stack beside it (at most six). FLT01 takes a pallet to the dock only for a truck on its way in
or docked. An operator finishes the job in hand: with a load on the forks the spell does not end
(the forklift does not report itself parked, so the held hour waits) until the load is delivered,
held at the dock while its truck is on the way in, or else put back whole at the collection
point when nothing stands there (the next pallet is built only once this one has left), or held
at the dock until a trailer can take it; empty, no new job is started, and the operator steps
off only with the forklift parked at its crew point, empty, forks down
(`forkliftSpellEndTask`, `forkliftParkedForCrew`). A pick or drop reads as one is driven
(`src/simulation/vehicles/forkliftWork.ts`): it slows to 1.5 m/s, stops a metre short with
the forks set, creeps in, lifts or places, backs 1.6 m straight out, then turns. It waits for a
pallet being built with its tines 3.5 m clear. Parked or held more than 2 s, it lowers its
forks (and any load) to the floor and lifts them before moving. It stops for anyone on foot
within 3.5 m of its route ahead (and the player walking in first person; anyone using a
wheelchair or a long cane always counts, seated or not, with 0.4 m more room), slows within 6 m, and
sounds its horn at most once every 20 seconds (SCADA stop code 11, `pedestrian-yield`). Its
seated operator holds the wheel at ten and two, turns it with the steering and looks back
over the right shoulder while backing out (`forkliftDriveCue`). The crew rules of D-002 hold:
a forklift whose crew has not stepped stands still for 2.5 s before it falls back to working
as if crewed; one whose operator is off when the session opens starts parked at its crew
point; a forklift that unmounts carries on where it stood. Truck loading still runs at the
dock's own rate (400 kg per plant second) independent of pallets, so a forklift carries one
pallet into each truck's load rather than the whole 5 t; the dock rate stays as it is, so
delivery deadlines are unchanged.
Source: Nell, 2026-11-07: "Forklifts don't have anyone manning them, and don't appear to
behave in a meaningful/intentional working fashion. Please audit and improve."; tests in
`src/simulation/__tests__/forkliftCargoStations.test.ts`,
`src/simulation/vehicles/forkliftWork.test.ts` and
`src/simulation/__tests__/forkliftCrewDrive.test.ts`.

### D-061 · Lottie or Edwin on the PA, and urgency that rises with a fault · [Nell] · 2026-11-07

The English PA voice is Lottie, chosen by Nell by ear from rendered auditions of every
female English voice through the tannoy filter; Bryony (D-055), picked from descriptions,
sounded flat beside Edwin. Settings offers two voices per language as a choice that speaks
when picked ("Hi, I'm Lottie..."): Lottie and Edwin in English, Débora and Marcelo in
Portuguese. A voice saved from the older full list still plays. Supersedes D-055.
Urgency follows the fault: warnings and alarms are worded with urgency ("Heads up! ...
needs a look, please."), a fault still unresolved after 3 and 6 minutes of running clock
is said again in rising terms ("still needs a look", "needs someone now"), and stops when
the machine recovers; a paused or muted plant builds no urgency. Alarms are delivered at
1.1x and warnings at 1.05x; good news is worded warmly. The Phonon 40M model has no style
control, so urgency comes from wording and speed. The PA mode is On or Off: "Characterful"
only differed by the filler D-054 removed, and a saved one reads as On.
Source: Nell, 2026-11-07: "It sounds flat and shitty compared to the male voice we had.",
"Lottie please", "Okay, yes please add urgency variations of such messages.", "offer the male
voice we just had, as well as 'Lottie', as an option for the player please. Have it speak
when switched"; `src/components/game/shared.test.ts`, `paVoiceCatalog.test.ts`.

### D-062 · Level personnel doors beside both docks; the town hall ramp is walkable · [Nell] · 2026-11-07

Each gable wall has a level personnel door beside its dock at x 37, the end of the east
walkway (`PERSONNEL_DOORS`, `src/constants/accessibilityLayout.ts`): 1.0 m clear by 2.2 m,
a steel frame through the plinth, a flush threshold, the leaf held open outward. The shell
leaves the opening (`buildFactoryGlazing`, `buildFactoryLowerWallSegments`). Inside, the east
walkway runs on to the wall with a yellow barrier along its last 5 m, an illuminated green
exit sign over the door and a directional one where the barrier begins; outside, a lit
bulkhead, a level landing with corner bollards, a painted green walk (the back one joins
the paved cross path behind the hall, `REAR_CROSS_PATH`) and an assembly point 14 m out with
its sign (`accessibility/StepFreeExits.tsx`). Both stay clear of the forklift lanes (west of
x 1.4), dock platforms (to x 18), staging and truck paths, and each door's 3 m approach is a
protected egress corridor (`protectedEgressApproaches`). The front and back egress markers
move to 2 m outside these doors, (37, ±52), and those zones verify on their own step-free
route again; the "verified on its alternative because the dock is a metre up" path is gone,
superseding that part of D-058. A stopped forklift on a route still sends the zone to its
alternative, and blocks it when both are blocked. The feed names the door in both languages.
The town hall ramp is walked, not walked through: the walking height includes its flights,
landings and both porticos, the 0.23 m step rule applies there, and the handrails and
portico columns are solid (`townHallWalkingHeight`, `townHallBlocks`). The portico's east
column base stands 0.12 m off the wall, so the ramp's top landing reaches the door in front
of it, on an apron over the east end of the steps (now 3.75 m wide); the clerks' route and
the hazard paving follow. The three civic ground lamps the ramp covered are low lights on
its outer rail posts, 0.4 m above the surface (`RAMP_LAMP_MOUNTS`); the civic lamp shadow
bake needs re-running for them.
Source: Nell, 2026-11-07, best judgement on the accessibility agent's finding that the front
and back exits run through docks a metre up; and on first-person walking passing through
the ramp. Tests: `accessibleEgress.test.ts`, `aiAccommodation.test.ts`,
`capsuleWalk.routes.test.ts` (ramp and door walks), `agreedAdjustments.test.ts`,
`firstPersonSpawn.sweep.test.tsx`, `civicLampShadows.test.ts`.

### D-063 · Indoor sky visibility: an experiment, off by default · [proposed] · 2026-11-09

Hypothesis: the hall is lit mostly by a sky it cannot see. A leave-one-out ablation at noon
on medium (`measure:surfaces --toggle-keys=`, `performance/LightingLayerIsolation.tsx`)
found removing the sky fill (ambient, hemisphere, diffuse IBL) changed 97.7% of the
`interior` frame and removing the sun 31%; at 22:00 the sky fill still moved 90%. The fill
also flattened the skylight sun patches, the hall's one directional read.
The experiment, `perfDebug.enableIndoorSkyOcclusion` (default false): inside the hall
footprint and below the pitched roof deck, the sky's indirect diffuse is scaled by a
visibility term, 1 at the glazed wall planes falling over 12 m to 0.3 in the middle
(`shaders/interiorLighting.ts` part 3, `MILLOS_INDOOR_SKY`, tagged onto materials by
`performance/IndoorSkyOcclusion.tsx`). Diffuse only: metals keep their sky reflection, a
separate experiment. Skylights are not modelled. While it is on, the ceiling banks hold one
level around the clock (`INDOOR_SKY_BANK_GAIN` 1.85 times the noon level, against the
current 1.0 by day and 1.65 by night), because their daytime dimming existed to give way
to the sky fill.
Accept criteria, set before the A/B: hall brightness held within a few luma levels; the
blind A/B judge prefers it on the hall cameras at 12:00 and 22:00; operational legibility
not worse; no exterior pixel changes.
Measured (gain 1.85): hall mean luma at noon `interior` 76.0 to 74.8, `milling` 88.7 to
85.9, `sifting` 83.3 to 83.3, `packing` 82.0 to 82.6; at 22:00 within 1.1 either way; local
contrast where it changes up 7 to 15%. A null control reads exactly 0, as do scenes with no
view of the hall. Exterior changes are confined to the hall seen through its glazing, with
one exception: by day the brighter banks spill through the glass onto the shaded apron
outside the west wall, mean +2.8 luma, and exactly 0 at night. That follows from brighter
lamps behind clear glass and is recorded rather than masked.
Fixed on the way, in the default build: the banks are unshadowed points and lit the rooftop
plant and skylight kerbs through the deck (`bankDeckPass`); bank light now stops at the
deck's top face inside the footprint. Rooftop plant reads darker in the default build by
2 to 5 luma at noon and 8 to 14 at 22:00 (`overview`, compared across the two builds); nothing
else in that frame moved beyond the animation between page loads. Revert: drop the two
`* millosBankDeckPass( x )` factors in `millosBankIncident` and the `bankDeckPass` factor
in `bankLineIncident`.
Blind A/B (blind-ab-judge, 2026-11-09, five hall cameras at 12:00 and 22:00, key held back
until it reported): at noon the experiment won `interior` (low), `milling` (low) and
`sifting` (medium); the default won `packing` (low). At 22:00 no pair showed a meaningful
difference. Legibility: workers, floor lines, forklifts and conveyors equal; one trade,
covered vertical faces darker, worst on the hanging electrical cabinet in `milling` (front
62 to 40 luma, outline still reads). So the night criterion is neutral, not met, and the
noon win is low-confidence and, on unblinding, confounded: the judge picked B in every noon
pair, and the experiment sat on B in three of the four distinct cameras; the one pair with
the default on B is the one the default won. Re-judged with sides swapped by a fresh judge
on the same brief, rule set beforehand: experiment side on 3 of 4 again means a content
preference (ship as default); B on 3 or 4 again means position bias (A/B void, leave off,
counterbalance the protocol); no difference means noon is neutral too (leave off).
Swapped re-judge (2026-11-09): experiment `interior` (low-med) and `sifting` (med), default
`packing` (med), `milling` a tie; the judge picked A three times and B never, so the first
run was not position bias and the per-camera preferences held across the swap. The
experiment reached 2 of 4, not 3: by the rule it stays off. The `packing` loss is specific:
with the cool sky fill cut, the warm banks (`ZONE_LIGHT_COLOR`) dominate and the floor takes
a brown cast (saturation 19 to 30), so the sack stacks lose separation from it (17 luma to
7 on one patch). A further arm would have to fix that hue shift, not the brightness, and
be judged afresh.
`milling` and `process-floor` share one pose since
`0c225d5b`, so they count as one camera.
Outcome (Nell left both calls to the agent's judgement, 2026-11-09): the deck fix stays.
At 22:00 the rooftop plant had glowed warm white on a dark roof, lit from below through the
steel; with the fix it reads as dim moonlit shapes, outlines intact. The experiment is
parked, off, with its code in place: the rule set before the swapped re-judge said off, the
win it showed is low-to-medium confidence on two cameras, and iterating arms against the
same judge until one passes would overfit the judge. A future arm starts from the
`packing` hue finding above, with its own rule written first.
Source: Nell, 2026-11-09, asked for the toggle and the judged A/B on the recommendation;
whether it becomes the default is hers. Tests: `indoorSky.test.ts`.
Superseded by: D-124 (proposed; the default is still Nell's to confirm).

### D-064 · A blind A/B is run in both orders, and one-sided wins count as ties · [proposed] · 2026-11-12

Every blind comparison (model sheets or game frames) is judged twice by fresh judges with
the sides swapped. A version wins only if it is picked in both orders; the same side
winning both times is position bias and counts as a tie. Ties go to Nell, as
`scripts/asset-loop/resolve-ab.mjs` already rules. The judge writes each version's
strengths and weaknesses before choosing.
Why: on 2026-11-12 six blind Sonnet judges of the flour sack all picked side B, across
three pairings and both orders, giving a cycle (D-063 saw the same bias in game frames).
With "describe each version first" added to the prompt, the forklift, its chassis and
the windmill were each picked by content in both orders.
Source: Nell's delegation of 2026-11-06 (D-031); verdicts in
`test-results/asset-loop/ab-*` and `test-results/art-review/own-blind-{1,2}`.

### D-065 · The farm windmill is rebuilt with windows, a framed door, a curb and a bearing · [proposed] · 2026-11-12

`farm-windmill` keeps its identity (white plaster tower, jointed stone base, copper-brown
cap with battens and drip ring, four lattice sails, wooden door) and gains five deep-set
windows, a 0.9 x 2.0 m plank door in a stone surround, a taller three-course plinth, a
timber curb under the cap, two through-stocks, and a timber neck bearing with a bronze
collar and boss. The sail-weight band narrows (`SAIL_X_IN` 0.216 to 0.2277 in
`GeneratedWindmill.tsx`) so the fixed collar meets the turning flange across 2.7 mm
instead of floating 5 to 10 cm clear. The model and the runtime band ship together: the
new model under the old band would blend the collar's weights. `public/sw.js` gives each
build its own cache namespace, so one deploy cannot serve a mixed pair. No budget changed.
Outcome under D-031: improved, preferred blind. One fresh judge passed it (every view and
axis at 8 or more) and one failed it (surface 6), so it is not "accepted"; it won the
model A/B in both orders and the game-frame A/B in both orders (D-064), both on the final
file. Not checked in pixels: the windmill learning view's cutaway, where the wider door
and the bearing block meet the section plane.
Source: Nell, 2026-11-12: "Make our own better versions of those same models please,
inspired by them." Evidence: `test-results/asset-loop/j-97f0394dbd`,
`test-results/art-review/own-blind-fin-{1,2}`.

### D-066 · The flour sack keeps its 84-triangle shape; a sewn-end sack is parked · [proposed] · 2026-11-12

Two candidates were built: the same 84 triangles reshaped, and a 208-triangle sack with
pinched sewn ends (which needs `maxRenderVertices` 252 to 624 and moves the wordmark off
the ends). Four turntable judges scored them level with the original (form 6 to 7,
artefacts 6 to 7), and every blind pairing tied under D-064. Nothing demonstrated an
improvement, so the committed sack is restored byte for byte and no budget changed. The
candidate is kept as `output/asset-loop-20261104/parked/flour-sack-sewn-ends.patch` for
Nell to choose by eye; a tie is hers to break. To take it: apply the patch, set the
sack's `maxRenderVertices` to 624, run `node scripts/refine-flour-sack-geometry.mjs` and
`npm run normalize-models -- --only=world-flour-sack-unit`, and update the flour-sack
golden in `GeneratedGeometrySurface.startup.test.ts`.
Source: Nell, 2026-11-12 (as D-065). Evidence: `test-results/asset-loop/j-e0cfa38e88`,
`j-a078679a5a` and the six `ab-*` sack pairs.

### D-067 · The shared pallet is a block pallet with planed boards and its own tone · [proposed] · 2026-11-12

`getFlourPalletGeometry().pallet` (`src/utils/flourSacks.ts`) is five deck boards with
planed top edges, nine blocks flush with the pallet's edges and three runners, in place
of seventeen plain boxes with inset blocks. Each timber carries a tone as a vertex colour
and sawn ends are darker, so the eight materials that draw it set `vertexColors`. The
envelope (0.9 x 0.12 x 0.8 m), deck top, fork channels and bearing heights are unchanged,
as its tests pin. At yard camera distance the blind judges saw no difference; the change
shows at walking distance.
Source: Nell, 2026-11-12 (as D-065). Evidence:
`test-results/asset-loop/own-pallet-preview`.

### D-068 · High-definition verge earth is loam with moss and litter; Low keeps packed earth · [proposed] · 2026-11-12

The 512 px earth tile that medium quality and above use (`generateDirtGravel` and
`generateDirtSurface` in `terrainTextures.ts`) is a warmer loam in soft lumps, with small
moss beds where it holds damp and sparse leaf litter. Nothing added is paler than the
old pebbles, so the "no pale gravel carpet" intent of the packed-earth tile holds, and
the 128 and 256 px tiles (Low) are unchanged, as `terrainSurfaces.test.ts` pins. It is
procedural: no photo-scan texture enters the repo. [Inference] It costs about one more
second of one-off worker time at first load: the new tile took 2.5 times the old one in
one timing on a heavily loaded machine, and the old pair was documented at 1.5 s.
Outcome: a tie, so Nell's to break (D-064). It is left in the tree because it is what
she asked for and one edit removes it; that is not a claim that it is better. In the
game-frame A/B the road verge tied twice: first by position at low confidence (one judge
called the new earth "closer to a real roadside", the other preferred the old finer grain
and said the new pattern "tiles visibly"), then, after the tile was made less orange, as
one tie and one medium-confidence pick of the new earth. To go back, remove the two
`size > 256` branches and restore the two fingerprints in `sceneTextureBake.test.ts`.
Source: Nell, 2026-11-12: "I quite liked some of the earth textures, moss etc also."
Evidence: `test-results/art-review/own-blind-{1,2}` and `own-blind-fin-{1,2}`.

### D-069 · The forklift's body shell and guard roof are our own geometry; the rest is the provider rig · [proposed] · 2026-11-12

`forklift` keeps the CC-BY rig (57 nodes, five animations, bounds, every other mesh byte
for byte) and replaces two meshes with authored ones: the body shell
(`scripts/blender/authored/forklift-chassis-unit.py`: a raked, rounded cast counterweight
with corner tail lamps and a bumper casting, closed wheel housings cut to the rig's own
wheels, rear arches, a closed belly) and the overhead guard roof
(`forklift-guard-roof.py`: rim, slats, cross-ribs). `world-forklift-chassis-unit` is the
same shell with a procedurally authored seam atlas, so the runtime's triangle match
holds; `ForkliftModel.test.ts` now tests the real pair. The two files are position-locked
and ship together. The manifest still credits the rig as CC-BY-4.0, modified. No manifest
budget changed; the chassis atlas is now normalized at 1024 px, up from 512, to hold the
seam grooves (a spec field in `normalize-model-assets.mjs`; the file is 86 KB of a
402 KB budget). This supersedes the asset loop's
"provider-retain: never a geometry rebuild" disposition for this model only.
Outcome under D-031 after three rounds: improved, preferred blind. Fresh judges still
score it below 8 (forklift form 7, construction 7; chassis form 6), naming the tail, the
tucked rear wheels and the plain roof; both won the blind A/B against the originals in
both orders (D-064), at medium to high confidence. In game frames at 10 m and more the
judges saw no difference either way.
Not fixed, and outside this decision: the rig yaws the whole rear axle to steer, so at
full lock the rear tyres cut the counterweight. That is in the steering code. Measured
on every tyre vertex, the new shell is cut slightly less than the original: 173 mm
against 186 mm at full lock, 64 mm against 78 mm at half lock.
Source: Nell, 2026-11-12 (as D-065). Evidence: `test-results/asset-loop/j-997565c517`
and `j-364182e8c9`.

### D-070 · Muting stops the PA's sound; its captions keep their own switch · [proposed] · 2026-11-13

Master mute silences the PA voice and every other sound. It no longer hides the caption or
empties the screen-reader region. A line raised while muted is captioned, kept in the
transcript and read to a screen reader as it is with sound on. Captions answer to the
captions switch (off hides the lines that are not urgent) and the PA to its On or Off mode,
as before. The voice never starts while muted.
Before this, mute stopped PA lines being raised at all (`src/components/game/shared.tsx`), so
someone who is deaf, or who keeps sound off, received no PA, a facility stop included.
D-061 `[Nell]` says "a paused or muted plant builds no urgency". That stands: a muted plant
captions a fault once and does not say it again in rising terms. The tension is real (the
people this serves are the ones who would miss the second notice) and is Nell's to settle.
Reset Simulation carries the captions switch, the voice switch, the chosen voices and the PA
mode across, as it carries language, sound and reduced motion. The transcript is still
cleared.
This reverses what the project `CLAUDE.md` recorded on 2025-12-30, when a PA line appearing
while muted was the defect. That note predates captions, the transcript and the PA voice.
Two things follow from it. Unmuting does not speak a line already on screen; the next line is
spoken. And `scripts/capture-operational-review.mjs` runs muted with the PA off, so a critical
line raised during one of its captures is now captioned in the frame, as it always was with
sound on.
To revert: restore the mute checks in `shared.tsx` and `PAAnnouncementSystem.tsx`.
Source: Nell, 2026-11-13: "FIX ALL ISSUES PLEASE", on a list carrying the recommendation that
mute stop sound only; `src/components/game/PAAnnouncementSystem.muted.gameplay.test.tsx`,
`src/components/game/shared.test.ts` ("captions a fault once while muted and builds no urgency
until the sound is back"),
`src/components/ui-new/panels/SettingsPanel.resetPAPreferences.gameplay.test.tsx`.
Note, 2026-11-15: D-098 records the same rule from another session. The implementation on main
is D-098's; this entry's captions switch and its Reset Simulation carry-over of the PA
preferences are carried onto it (both in the code on 2026-11-15, `PAAnnouncementSystem.tsx` and
`SettingsPanel.tsx`).

### D-071 · The interface may notice difficulty and offer one adjustment; it keeps nothing · [proposed] · 2026-11-13

For the planned adaptation work, in which the interface notices difficulty and offers one
adjustment; nothing is built yet. Fixed rules in the interface, never a model, may count a few
signs of difficulty during the current session: presses that land just outside a control,
repeated back-outs, page zoom, an alarm acknowledged late with sound off, keyboard-only use. A
sign makes one offer of one adjustment, as a control with two actions, and is then cleared.
Nothing is stored, logged or exported. A declined offer is not made again. With a standing
permission the change is applied, announced and reversible. The counters are outside the agent
contract: no AI can read them.
This sits beside D-058 `[Nell]` and does not supersede it. D-058 says the factory AI acts on
the register and on schedules, "never by watching anyone"; it concerns the AI and the people
of the mill. This concerns the player's own interface responding to how it is being used, with
no AI involved and no record kept. If Nell reads D-058 as ruling this out as well, D-058 wins,
and offers come only from the register a person fills in.
It follows D-052 and D-048: the system may notice and offer; the person decides.
Source: Nell, 2026-11-13: "FIX ALL ISSUES PLEASE", on a list carrying this recommendation.

### D-072 · A spoken request may become a command draft; ballots and consent stay typed · [proposed] · 2026-11-13

For the planned voice input (technical plan, section 4); nothing is built yet. A person may
hold a control and speak a request. Recognition runs on the device, the audio is never stored
or sent, and the words heard are shown before they become a draft. A draft is never a commit.
When this ships, `validate:community` will ban the host `SpeechRecognition` API by name, as
it bans host speech synthesis today, because that API sends audio to a vendor; and
`HUMAN_PRESENCE_POLICY` will gain a `voiceCommandInput` flag. Neither exists yet.
The policy comment that the workplace laboratory "accepts only typed synthetic role inputs"
(`src/config/featureFlags.ts`) is kept: a ballot, a confirmation of understanding, consent to
cover and an objection are never taken by voice.
Source: Nell, 2026-11-13: "FIX ALL ISSUES PLEASE", on a list naming voice input.

### D-073 · Stand-in operators are test fixtures, never part of the game · [proposed] · 2026-11-13

For the planned lab (technical plan, section 13). Synthetic operators live under `scripts/`
and nowhere in product state, copy or saves. They may carry ability parameters (reach,
precision, vision, hearing, reading speed) because they are fixtures, which keeps D-008 and
D-058's "no number about anyone" intact for every person in the game. A language model may
play an operator to vary wording, language and brevity only. No model is prompted into
distress, fear or pain: stress and fatigue appear as timing parameters in the analytic
models, never as role-played affect. A stand-in's approval is always recorded as a
stand-in's, never as a person's. Results from stand-ins are not evidence about people, and
every export says so.
Source: Nell, 2026-11-13: "FIX ALL ISSUES PLEASE", on a list naming stand-in operators;
`~/.claude/CLAUDE.md`, "No negative-valence induction without explicit approval".

### D-074 · A task signed off in practice widens what cover a role may be asked for · [proposed] · 2026-11-13

For the planned practice mode (technical plan, section 7); nothing is built yet. A sign-off
belongs to a workplace role within a season. It is earned by doing the task in practice as
that role and is acknowledged by whoever plays it. A role's eligible tasks become the authored
list (`src/simulation/bilateralWorkplace.ts`, `createWorkplace`) plus its sign-offs. There is
no grade, rank or score, and no record of attempts. The authored lists do not change, and a
season saved before this restores as it does today.
Source: Nell, 2026-11-13: "FIX ALL ISSUES PLEASE", on a list carrying this recommendation.

### D-075 · Plant variability stays off in ordinary play · [proposed] · 2026-11-13

For the planned rehearsal work (technical plan, AD-3); nothing is built yet. The plant is
nearly deterministic, so a copy of it predicts it exactly. Seeded noise on throughput and
wear is added as a simulation feature, on in lab mode and in Practice, and off in ordinary
play so that balance, saves, recipe thresholds and the gameplay tests are unchanged.
Source: Nell, 2026-11-13: "FIX ALL ISSUES PLEASE"; `src/chronicle/modules.test.ts` (the pinned
crop years and thresholds).

### D-076 · Conventions are chosen or offered, never inferred; direction is its own setting · [proposed] · 2026-11-13

For the planned conventions work (technical plan, section 10); nothing is built yet. Units,
clock, date order, currency, numerals and forms of address come as a pack that a person
chooses or is offered. Nothing is taken from the browser's language, following D-048.
Reading direction is a setting of its own, not a locale. Painted signage in the world stays
as it is (`src/i18n/GLOSSARY.md`, the never-translate list).
Source: Nell, 2026-11-13: "FIX ALL ISSUES PLEASE"; D-048.

### D-077 · Approval is given in the interface; the agent handle cannot approve or attest a person · [proposed] · 2026-11-13

`window.__MILLOS_AGENT__` is a handle any script on the page can call, so nothing it does
may stand for a person. It cannot approve a preview (`APPROVAL_NOT_AVAILABLE_ON_HANDLE`). It
resolves only an objection the agent side raised, never one a person raised, the standing
hold on live SCADA writes included. It promotes advisory lessons only, never a
human-reviewed one. It can still revoke a grant and raise an objection, because those only
add restrictions. Its `brief()`, each high-risk capability's reason and the default grant's
escalation say so, so an agent reading them learns where approval happens.
The person at the controls approves through an operator runtime held in module scope
(`src/agent/client/operatorRuntime.ts`), which the Agent Cockpit and the Workplace Lab use.
The interface no longer reads the window property, which a script can replace.
`executeAgentCommand` cannot approve at all; an action a person starts in the interface goes
through `executeOperatorCommand`.
There are now three kinds of actor that can matter to an approval: `human`, the agent side
(`becoming-mind`, `system`) and `stand-in` (D-073). A stand-in's approval is accepted only
where a runtime is built to allow it, which the product never does, and every approval token,
ledger event and receipt records `approvedByKind` from the kernel's own actor registry.
Before this, the handle's `approve` was bound to the human operator for any caller, so an
agent could draft a high-risk command, approve it as the human and commit it.
What this does not stop: code already running in the page can click the Cockpit's approve
button as a person would, and could probably import the built chunk and reach the operator
runtime. An imported evidence export can still carry a `command.approved` event that names
the human; only its import provenance marks it as imported. And `object` on the operator
runtime is the same function as on the handle, which records the agent as the raiser, so an
objection a person raised that way could be closed from the handle; no interface calls it
yet, and it must record the person before one does.
A list of previews waiting for a person's approval is not built; without it an agent's
high-risk preview has no path except a person running the same command in the Cockpit.
Source: Nell, 2026-11-13: "Fix please", quoting the approval gap;
`src/agent/__tests__/handleApproval.test.ts`, `src/agent/client/operatorRuntime.test.ts`,
`src/components/ui-new/widgets/AgentCockpit.trustedRuntime.gameplay.test.tsx`.

### D-078 · A receipt does not blame a command for what the plant's own recorder wrote · [proposed] · 2026-11-13

The mounted app records plant changes (a speed change, a safety event, an answer to an AI
decision, a truck transition) into `evidence.commands` the instant they happen
(`src/components/RuntimeController.tsx`). The kernel's scope check saw the `evidence` domain
change, found it outside the command's declared domains and failed
`INV.COMMAND.DOMAIN_SCOPE`, so a command that had worked read `failed`. The on-device
operator treats a failed receipt as an incident it did not handle.
The runtime now names the keys that observers of the plant write
(`observerWrittenPaths: { evidence: ['commands'] }`). A domain changed only at those keys is
not a violation, and the receipt says so in a passed line that names the key. Any other key
of that domain still fails, and a failure now names the keys that changed.
Traced, and reproduced on the build of 2026-11-13: a fire drill approved in the Cockpit read
`failed` before and `verified` after, as did a speed change through the handle. Nobody ran
it on the committed tree before these changes. Only those two commands were exercised in the
built app.
Source: found while verifying D-077; `src/agent/__tests__/observerDomainScope.test.ts`.

### D-080 · The plant floor is played through the partner's proposals · [proposed] · 2026-11-13

Made under Nell's instructions "Proceed please, fix everything, and another pass please."
(2026-11-12), "Fix everything please. When all is fixed and done, push live please." and "Fix
all issues please." (2026-11-13). Nell ruled on no single decision, so this entry and every one
to D-118 is Nell's to confirm or reverse.
A floor decision arrives as the AI partner's proposal (top of the AI panel's Decisions tab, and
the phone panel): each answer priced, the partner's choice marked, a window on the game clock.
Unanswered, the partner's choice runs. A game hour later the record prices every answer again
with the same function. Each kind can be set to "Ask me" or "Decide and tell me". The
`prediction` and `coordination` cards, which did nothing when accepted, are gone.
Why: with no input every order shipped on time and no choice changed an outcome. No input now
delivers 52 orders on time over ten shifts, none late, ten A.
Note, 2026-11-13 (review 2): that figure is `npm run playtest:plant -- --suite=partner`, arm p
(net 42,593.2); the plain command runs the older arms a, b and c.
To reverse: `src/simulation/partnerProposals.ts`, `src/systems/partnerProposalRuntime.ts`.
Unfinished: automatic alarm reactions as a level the player grants were not built.
Source: the plan, `_contprompts/millos_mechanics_mastery_20261112.md`, D1 and item 3.0; its
wave log, rows 3a and 3d. Evidence: `docs/reviews/mechanics-20261112/`.
Note, 2026-11-15: D-077 (another session's) bears on this: an agent's answer to a proposal
through the handle is recorded as the agent's (`answerPartnerProposal(…, 'agent')`), never as
the operator's.

### D-081 · The first floor decisions, as built · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
The plan named four (intake, the maintenance window, dispatch by grade, two answers per
incident). Eight proposal kinds were built: `programme` (take the next programme or hold it an
hour), `commitment` (take the next one early, beside the running one), `service` (service now
or run on), `dispatch` (send a part load now or hold up to 45 minutes), `forfeit` (D-110),
`intake` (accept, blend or refuse a grain lot on its moisture, protein and falling number,
under a charter only; refusing costs 120 and a seeded even chance the next truck is 45 minutes
late), `incident` (two priced answers for each of the eight incident kinds) and `temper`
(D-117). A "service at the quiet spell" answer is built and off
(`SERVICE_CARD.quietSpellOffered`): it never won.
Unfinished: blend was never offered in play (no silo had room).
To reverse: remove the kind from `PROPOSAL_KINDS` (`partnerProposals.ts`).
Source: the plan, D2; wave log 3a, 3b, 3c, 3e.

### D-082 · The plant is dock-bound: decisions are priced in what it responds to, and asked only when either answer can win · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
The dock and the order book set the tonnes. On the ten-shift harness a mill down up to 240 game
minutes, two of four mills down, a packer down or the line at 0.6 to 1.2 shipped the same
kilograms (179.5 t, 44 on time): about 52 t of stock sits between mills and packers. So
decisions are priced in truck slots, grade against the order's minimum, lateness and money,
never in line tonnes. A kind is asked only when the harness has an arm where the other answer
wins and one where it loses; otherwise the partner decides and says what the other answer would
have cost. Asked today: `commitment` and `intake`. Decided and told: programme (hold never won,
78 of 78), service (8 of 8), dispatch (never raised), forfeit, every incident kind, temper.
To reverse: `DELEGATION_EVIDENCE` (`partnerProposals.ts`), `INCIDENT_DELEGATION_EVIDENCE`
(`incidentProposal.ts`).
Source: the plan, "Which levers bind" and "Phase 3 re-planned (proposed D22)"; wave log 3c, 3d,
3e, 7c.
Correction, 2026-11-13 (review 2): "78 of 78" and "8 of 8" were arithmetic, not measurement.
A hold always carries its hour against none, and running on always adds the service's part to
the failure's costs, so those records could not come out the other way; the same holds for
keeping an order the line cannot make. Those three records now state what each answer cost and
name no better one. The harness measures those kinds on arm totals instead: holding every offer
shipped 8 t and netted -1,477 against arm p's 209.5 t and 42,593; running on every service netted
25,348 with four breakdowns; keeping every unreachable order netted 4,646 against 15,822. They
stay decided. "Dispatch (never raised)" was false: it is raised twice in ten shifts when the line
is never serviced (arm q), and held both times the record ranked sending better both times. The
early programme's record judged on net alone; it now judges as the partner chooses, nothing late
first, then net. Asked still holds for it: waiting every time at demand 1, the record ranked
another answer than the partner's 11 times in 88; taking every time at demand 2, waiting was
better 14 times in 14 (`npm run playtest:plant -- --suite=ask`, which now checks the null claims
too).
Note, 2026-11-15: D-075 (another session's, planned) adds seeded throughput and wear noise in
lab mode and Practice and keeps it off in ordinary play, where the arms and ask evidence here
were measured.

### D-083 · The Chronicle is tuned on the measured plant, and its fund is in the plant's currency · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
The fund counts the plant's own money (`CURRENCY_TO_FUND` 1). Members reinvest a share of each
shift's surplus derived from measured net (`REINVESTED_PER_MEASURED_SHIFT` over the measured
4,259 a shift: 0.91% in the commit of 13 November, 0.82% in the final tune still running; it
was 0.25 of net at 0.18 fund a unit). Plans, mitigations and two event prices are rescaled to the unit (install:
wind 400 to 60, heat recovery 280 to 45, vibration monitoring 200 to 20). Trial tonnage is 1.2
times 19,500 kg a shift over the shifts gold allows; Grid Winter's energy cap goes from 0.08 to
0.008 a kg. Era gates and the rank ladder are unchanged. A saved fund keeps its number, read as
currency.
Why: it was tuned at 180x on 3 to 5 t a shift; at pace 30 the plant ships about 18 t, and the
fund stopped binding by shift 15.
To reverse: `src/chronicle/measuredPlant.ts`; `CURRENCY_TO_FUND` in `engine.ts`.
Unfinished: the final tune is still running (D-118).
Source: the plan, D3 and item 4.1; wave log 0.2, 4c, 7c.
Correction (2026-11-13, review 2): the final tune on the final plant set the share at 30 of
4,259 (0.70%), not 0.82%; `REINVESTED_PER_MEASURED_SHIFT` in `measuredPlant.ts` says why.
Correction (2026-11-14, review 2): the measured pace is 20,500 kg a shift, not 19,500 (arm p
re-run on the final tree), so the full trials ask 123,000 to 172,000 kg; the short ones are set
at 1.17 times the pace, 72,000 to 96,000 (74,000 to 98,500 at 1.2 cost skilled gold).
Note, 2026-11-15: D-075 (another session's, planned) adds seeded throughput and wear noise in
lab mode and Practice only; the figures in `measuredPlant.ts` are for ordinary play, where that
noise is off.

### D-084 · A 27-shift chronicle beside the 63, and a wet year that costs 5 · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
The charter has a Length column: 27 or 63 shifts. The short form places everything scheduled at
floor(shift x 27/63), and each trial's window and tonnage shrink with it (Wet Harvest shifts 4
to 7, Inspection 8 to 11, Bakers' Rush 12 to 15, Grid Winter 16 to 19, Great Programme 21 to
25, the long night 23, the epilogue 27). Old saves are 63 shifts, and a digest of every close
pins a 63-shift run unchanged. The wet year now costs strong white 5 points, not 6, so moisture
meters hold 95 on a serviced line (99.2 - 5 + 1 = 95.2; before, 99.5 - 6 + 1 = 94.5). Drying
removes the penalty (D-117).
Why: 63 shifts is 16.8 real hours at 1x; 27 is about 7.2.
To reverse: `SHORT_CHRONICLE_SHIFTS` (`src/chronicle/schedule.ts`); `wheatPenalty` in
`cropYears.ts`.
Source: the plan, D3, items 4.2 and 4.6; wave log 4b.
Correction (2026-11-14, review 2): the short Grid Winter is announced six shifts ahead (shift
10), not three, the full form's notice; no energy plan can be installed by then (wind and heat
recovery are Regional, reached at shift 23 to 27), so it buys notice only; and a short chronicle cannot reach
Federated (installs run one at a time), so an era scores as the share of its length's ladder:
4 an era in 27 shifts, Regional 12, the same as Federated in 63 (`eraPoints`, `scoring.ts`).

### D-085 · The Chronicle's documents state pace 30, and its copy is in both languages · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
`docs/CHRONICLE.md` and the code comments now give a 63-shift chronicle as 16.8 real hours at
1x (4.2 at 4x). They no longer say 2.8 hours at 180x, that a shift with no truck is graded F,
or that relationships weight events. Chronicle copy ships in English and Brazilian Portuguese;
engine records stay canonical English and are translated at display. Buffalo's elevators and
the cotton-bag booklet were corrected from sources; OGAS, Cybersyn, Haggenmacher and Ganz were
confirmed as written (Gerovitch 2008; Medina 2006; HLS; US patent 251,124).
Supersedes D-009's clause "Chronicle copy is still English only"; the rest of D-009 stands, as
narrowed by D-048. No entry here recorded the 180x pace: D-059 mentions it only as history.
Source: the plan, items 1.12 and 1.13; wave log 1a; `docs/CHRONICLE.md`.

### D-086 · The cooperative season starts after the first delivery, and every plan runs the line at 1.0 · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
No season starts while `order-001` is open: the store refuses with a reason, and a save with a
season already running carries on. Steady, resequence and cover all run the line at 1.0.
Resequence reorders the campaign's own orders for the shift. Cover has a reader: on the one
shift whose drawn pressure takes a member away, the bench starts no new test and a service
waits unless someone covers. A season's end leaves a debrief that survives a reload.
Why: the season started itself at the tour's end and slowed the line to 0.78 for three shifts,
so cooperating was the slow option.
Supersedes the 4 October direction that the season starts autonomously once startup and an open
order are ready (`_contprompts/millos_owned_decisions_20261004.md:60`). It was Nell's
clarification and never entered in this log, so the conflict is Nell's to settle.
To reverse: `firstDeliveryFulfilled` in `src/stores/workplaceStore.ts`.
Source: the plan, D4 and items 2.6, 5.4; wave log 2b, 5c.
Note, 2026-11-15: D-074 (another session's, planned) widens a role's cover by its sign-offs.
Here cover releases Quality's bench only by a member qualified for it (`qualifiedToCover`,
`src/simulation/workplaceCampaign.ts`, read from eligible tasks), and review 2 appended
"Quality release" to Maintenance's authored list (`createWorkplace`). To settle: D-074 says the
authored lists do not change, which this branch no longer matches, and whether a sign-off in
practice may grant "Quality release" is open.

### D-087 · In a solo season the player is one role · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
In solo play the player is Packing. The store refuses the player's understanding, vote or cover
for another role. Coordinator, Quality and Maintenance answer from their stated values and make
their own calls: the Coordinator's Friday and Thursday decisions, Quality's inspection, and the
chair, sobras and handoff ballots. The "(blocked)" labels are gone; a refusal shows at the
button it answers, and the camera goes to the role that refused. The panel shows the next step
only, over a five-row role table (Packing, Quality, Maintenance, Coordinator, the adviser) by
Understands, Policy vote and Cover, with no digits. Separate turns and workshops keep every
role's own input.
Why: the player cast every member's ballot, so no refusal ever happened to them.
To reverse: `authoredSeasonCommand` in `src/simulation/bilateralWorkplace.ts`.
Source: the plan, D5 and items 5.1 to 5.3; wave log 5a, 5b.
Correction (2026-11-13, review 2): the reason line under each role's name and the next-step
sentence under the heading are gone, because they were helper text (D-012, `[Nell]`); a refusal
shows as its own wording at the control it answers, and only a step no control answers (the
shift running, an inspection, owed recovery) is read out. The authored sobras ballots no longer
come from a fixed table: each follows the role's need and what the season did (a losing shift,
a thin reserve), so in some seasons Packing's ballot decides and in others it is outvoted, and
the record names each need met or outvoted.
Note, 2026-11-15: D-073 and D-074 (another session's) bear on this. D-073 keeps synthetic
operators nowhere in product state, while the authored roles here vote and decide in product
state; to settle: whether those roles fall under D-073. D-074 has a sign-off acknowledged by
whoever plays the role, which in a solo season is the authored role for every role but Packing;
to settle: who acknowledges a sign-off for an authored role.

### D-088 · Friday is always an installment in solo play; changed terms re-ask every check · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Three rule changes follow from D-087. In a solo season the Coordinator's Friday call is always
the renegotiated installment, because its stated value prefers the stable sequence to a rush;
keeping the full order cannot be chosen. The season start not linked to an order is gone in
solo play. Changing the terms asks every understanding check again. Also: a season paused by a
stop or a drill resumes only after RESTART LINE (D-096), and an adopted arrangement survives the
experiment's close, a reload and later seasons.
To reverse: the Friday branch of `authoredSeasonCommand` (`c.shift === 0 ? 'renegotiate'`).
Source: wave log 5b.

### D-089 · Flour under an order's minimum is neither loaded nor paid for it; the lab bench is a resource · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
A truck loads a batch for an order only if the batch is tested and meets that order's minimum;
the same rule decides what is available and what is paid. Flour under a minimum can fill an
open order it does meet: a 93 batch goes to the community order (92), never to strong white
(95). The bench runs one test at a time, 6 game minutes each, queued by a player's "Test
first", then the earliest-due order's product, then the oldest. Trucks fill to capacity across
same-product orders (`fill`: 190.0 t, 48 on time, net +9,403 over ten shifts against the old
rule). Benchmarks keep the old rule and no bench.
Why: a failing load earned full revenue less 0.08 a kg. Cost of the bench: 3.5 t and two
deliveries over ten shifts.
To reverse: `BENCH_TEST_MINUTES` (`qcLabStore.ts`); `planShipment` (`shipmentPlan.ts`).
Source: the plan, D6, items 3.2 and 3.4; wave log 3a, 3b.

### D-090 · Service takes game time, and three free exploits are closed · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
A service takes the unit offline on the game clock (roller mill 45 game minutes, sifter and
packer 30, silo 20) and one part at the start, as its button says; a restart takes 75 game
seconds. A unit saved mid-service finishes on restore, and a fault that ends a service refunds
its part. Closed: a repair's restart no longer services the unit (it returns just under its
breakdown threshold, its service proposed); parts follow a reorder rule, arrive with the next
grain truck and are booked on a Parts line (game prices, unsourced); a down unit keeps its last
efficiency in the quality mean.
Why: measured, breaking two mills paid (+57) and never servicing cost nothing. Now two mills
down 240 minutes give 159.8 t and net 25,332, against routine service's 188.5 t and 38,184.
To reverse: `serviceMinutes` in `WEAR_CONFIG` (`productionStore.ts`); `src/systems/unitService.ts`.
Source: the plan, D7, item 3.3; wave log 0.2b, 3b, 3c.

### D-091 · Chronicle plans pay in the costs they avoid · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
A fund source, "Costs plans avoided", stands beside each plan's upkeep and reaches the fund in
full, where surplus reaches it at the reinvestment share (D-083). A paired control on the real
tick books exactly the energy wind and heat recovery save. Payback, from the probe: wind 6 to
11 shifts, heat recovery 6 to 10, vibration monitoring 1 to 6, all inside the 25 the plan set.
Plans also open floor options: moisture meters hold strong white in a wet year (D-084), and
blending bins lift a sprouted year's best stamp from 90.5 to 97.5.
Why: savings reached the fund at 4.5%, so plans cost more than they saved.
Unfinished: the wear credit is unproven (the control booked no parts either way).
To reverse: `AVOIDED_COST_RATE` in `src/chronicle/engine.ts`; `src/chronicle/avoided.ts`.
Source: the plan, D8, item 4.3; wave log 4b, 4c.

### D-092 · The federation's administrator is an offer the assembly may refuse · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
The administrator no longer locks a member co-op's policies. The federation offers it; refusing
costs the federation 10, and accepting has the federation pay upkeep for its four shifts. The
ratchet stays. The notice names the rulings that brought it, and quotes the ICA's fourth
principle (autonomy and independence) from ica.coop.
Why: the lock went against the game's own Mondragon note and that principle.
To reverse: the `FEDERATION_ADMINISTRATOR_EVENT_ID` event in `src/chronicle/stewardDeck.ts` and
its handling in `engine.ts`.
Source: the plan, D9, item 4.11; wave log 4a, 4b.
Correction (2026-11-13, review 2): "no longer locks" is wrong. Refused, the administrator locks
nothing; accepted, it holds the policies where they stand for its four shifts, as the offer's
own text says (`startAdministration` in `engine.ts`).

### D-093 · Desks of attention are cut · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Works, trade and council points are gone; a save holding them loads and drops them. The co-op
reserve at 100 or more counts as one long-night preparation.
Why: over 63 shifts about nine council costs fell against a refill of one a shift, so they
never bound. D10 said to keep them if the probe found a setting where they bind. A seeded
probe of 40 chronicles did find one where a desk reaches 0, but what the desks then refused
were lapses (decisions left to expire), not trades between options, so they were cut anyway.
That is a judgement against the plan's literal condition.
To reverse: restore the desk resources in `Cost` (`src/chronicle/types.ts`) from the history.
Source: the plan, D10, item 4.8; wave log 4a.

### D-094 · The goal is the programme's committed tonnes, not a daily bag count · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
The HUD, tracker widget, Overview, phone sheet, Autonomy and the multi-objective dashboard show
the open programme (tonnes shipped of committed, next due, late), and nothing when none is
open. `productionTarget` and `DAILY_TARGET_BAGS` are gone from types, stores and saves (a
removed-field entry; old saves restore). The agent projection gives `campaign.programme`. The
PA's one line of good news moved with it: "The programme's delivered!" replaces "today's
target made".
Why: the 1,200-bag target counted stock nobody ordered and competed with the customer's
kilograms.
Supersedes D-054's "the day's target made". D-054 is `[Nell]`; its rule (good news only on an
event, one line) stands, and the change of event is Nell's to settle.
To reverse: `src/stores/programmeCommitment.ts`; the PA line in `src/components/game/shared.tsx`.
Source: the plan, D11, items 2.1, 2.5; wave log 2b, 2c, 2 tail.

### D-095 · A driven forklift gives way, works its stations and stops at the hall's walls · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Under manual control a forklift slows within 6 m of anyone on foot and stops within 3.5 m,
forward and in reverse, with the autopilot's constants, and logs a near miss once per approach.
In the cab, E or a click at a station the forklift is lined up for runs the autopilot's own
pick or drop, so the pallet counts as the trip it replaces; a pick with the forks wrong or above
a crawl is refused with an error line, near people or not. Elsewhere the same press steps the
driver down. A driven forklift stops at the hall's walls and passes only the two service doors.
This narrows D-050 and D-053 (`[Nell]`: E or a click boards or leaves) and extends D-060
(`[Nell]`) and D-058's give-way to the driver; Nell's to settle.
Unfinished: fences, hedges and staff-facility walls are not solid to a forklift.
To reverse: `forkliftManualDrive.ts`, `forkliftManualWorld.ts`; `requestWork` (`forkliftDriveStore.ts`).
Source: the plan, D12, items 6.1, 6.2, 6.6; wave log 6a, 6 tail.
Note, 2026-11-15: D-069 (another session's) records the forklift's own body shell and guard
roof, and that at full steering lock the rig's rear tyres cut the counterweight, a defect in the
steering code that neither entry fixes; a driven forklift is the same rig.

### D-096 · Clearing a stop or ending a drill leaves the line idle until RESTART LINE · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
CLEAR EMERGENCY and END DRILL release the interlock and the forklifts and leave every unit idle.
RESTART LINE (`restartLine`, which takes focus) returns each unit the stop idled to its recorded
status; the bell says the line is ready. No agent command restarts the line; Reset Simulation
still does. The drill's record names each zone's result (clear, alternative, blocked or
unverified), any forklift that blocked it and the plant-clock time. While the Safety controls
are open, routes and refuges draw on the floor, red where a forklift stands.
Why: Machinery Directive 2006/42/EC Annex I 1.2.4.3 (EUR-Lex, read raw): disengaging the stop
"must not restart the machinery but only permit restarting". No ISO clause is claimed.
D-010 stands. No earlier entry recorded the restart at CLEAR or the drill's end.
To reverse: `resolveEmergency`, `endEmergencyDrill` (`gameSimulationStore.ts`).
Unfinished: the floor drawing has not been seen in pixels.
Source: the plan, D13, items 6.3, 6.4; wave log 6a.
Note, 2026-11-15: D-073 and D-077 (another session's) bear on the restart interlock. A stand-in
operator is a test fixture whose approval is recorded as a stand-in's, and the agent handle
cannot approve or stand for a person. D-078's fire-drill receipt was reproduced on the other
session's build, before RESTART LINE, and has not been re-run on this one.

### D-097 · Helper text is cut to D-012's wording; the loading quotes are sourced facts · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
About 440 strings were reviewed: about 172 cut, 107 trimmed to the state or a refusal, 6 moved,
16 replaced and about 140 kept with reasons. A price or consequence on a button is effect text,
not helper text. About carries the one disclaimer; the PA voice credit stays. The loading
screen's nine invented "principle" quotes are nine sourced milling facts, each naming its
publisher. AI narration cards no longer show; their Datalinks unlocks still happen. A catalogue
test fails on a new hint-named key or on more `title` tooltips.
This applies D-012 (`[Nell]`) and supersedes nothing.
Unfinished: not seen on screen on the cooperative and Autonomy surfaces, the Inspector, the
shift debrief or About. The working list, with each string's verdict and
the reason for every one kept, is `docs/reviews/mechanics-20261112/d14-helper-text-list.md`.
To reverse: per string, in its catalogue.
Source: the plan, D14, item 1.18; wave log 1a, 2b, D14.
Note, 2026-11-15: D-071 (another session's, planned) makes an offer of one adjustment as a
control with two actions; when it is built, its wording is held to D-012 as this entry applies
it.

### D-098 · Mute silences sound only; PA captions continue while muted · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Muted, every PA line is still filed, captioned, kept in the transcript and read to screen
readers. The voice neither loads nor speaks; muting mid-line stops it, and the caption stays its
own reading time (at least 10 s, 80 ms a character). Unmuting replays nothing. The HUD's result
bell is quiet while muted.
D-061 `[Nell]` stands whole: a paused or muted plant builds no urgency. Muted, a fault is
captioned once and is not said again in rising terms until the sound is back. The first build
of this entry let a muted plant build urgency in captions; that went past the plan's D15
("Mute silences sound only") and against D-061, and was withdrawn on 2026-11-13 before merge.
Whether a muted player should get the rising notices is Nell's to settle.
Why: a player who is deaf, or keeps sound off, received no PA, a facility stop included.
Another session's D-070 (uncommitted when this was written) records the same rule.
To reverse: `voiceActive` and the mute effects in `PAAnnouncementSystem.tsx`; the filing in
`shared.tsx`.
Source: the plan, D15; wave log "D15, D17, D21".
Note, 2026-11-15: D-070 records the same rule from another session. The implementation on main
is this entry's; D-070's captions switch (off hides the lines that are not urgent) and its Reset
Simulation carry-over of the PA preferences are carried onto it (both in the code on 2026-11-15,
`PAAnnouncementSystem.tsx` and `SettingsPanel.tsx`).

### D-099 · Walking is at a person's pace, and the hall's walls are solid · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
In first person the player walks 1.4 m/s inside the hall (2.7 with Shift) and 2.7 outside (5
with Shift), beside colleagues at 1.25. The 128 m hall diagonal takes 91 s (47 hurrying). The
paces are sourced in the file. The hall's walls, jambs and open door leaves stop a walker, and
the four egress routes walk clean. Residents answer E or a tap with a card: role and what they
are doing, and for the D-058 colleagues the adjustment by its register name, never a condition.
Why: walking was 12 m/s and sprinting 43 m/s, so the hall was crossed in two seconds, at speeds
the forklift give-way was never built for.
Extends D-035 and D-039 (walking solids in the village) to the hall. No earlier entry set a
walking speed.
To reverse: `HALL_WALK_SPEED` and its neighbours in `src/utils/walkingPace.ts`.
Source: the plan, D16, items 6.5, 6.6; wave log 6a.

### D-100 · The per-forklift Efficiency figure is gone · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Safety analytics no longer show each forklift's "Efficiency %". Speed zones now change
something: with the west-walkway zone the seeded run records no near misses, without it some.
Why: the figure read as a number about the forklift's one operator, and fell every time the
forklift gave way, so it marked down safe driving. That sits badly with D-058's rule of no
number about anyone.
No earlier entry recorded the figure.
To reverse: restore it from the history; `SafetyAnalyticsPanel.noOperatorFigure.gameplay.test.tsx`
pins its absence.
Source: the plan, D16, item 6.7; wave log 6a.

### D-101 · The town hall ramp is rebuilt to Approved Document M · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Two 6.8 m flights at 1:17 (Table 1 allows 1:16.8 at that going), 1.505 m clear, landings of
1.55 m (mid), 2.2 m (head) and 1.25 m (foot): 15.15 m in all, each limit quoted in `DOC_M_RAMP`.
Of clause 1.26's fourteen provisions, eleven are met, one is not needed, and slip resistance
and friction are not modelled. The privet was cut back and three rail lamps moved (lamp atlas
`14ffdb8f`). A test pushes a 0.72 m wheelchair from the street to the door.
Why: the old ramp (two 4.8 m flights at 1:12, rising 0.4 m, 1.3 m wide) failed Volume 2 Table
1 (about 0.32 m rise for that going) and the 1.5 m width.
Supersedes the ramp geometry in D-058 ("a two-flight 1:12 ramp") and D-062. Both are `[Nell]`;
their intent, a walkable step-free route, stands. Nell's to settle.
Unfinished: the portico's own door landing is 0.8 m deep; no sign points to the ramp.
Source: the plan, D16; wave log 6a, 6 ramp; `src/constants/accessibilityLayout.ts`.

### D-102 · The cornmeal customer is "Community Polenta Kitchen" · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
The corn product shows as "Cornmeal" / "Fubá" and its customer as "Community Polenta Kitchen"
in both languages, a proper name under the glossary, through one function. Stored names and ids
are unchanged, so saves restore. The Chronicle's strings follow.
Why: "Community Pasta Works" ordered semolina milled from corn, and pasta semolina is durum
wheat. Read raw: 21 CFR 137.320 (semolina is ground durum), 137.250 and 137.275 (corn meal),
Embrapa Documentos 59, ANVISA IN 351/2025. Codex could not be fetched.
To reverse: `src/stores/customerNames.messages.ts`.
Source: the plan, D17; wave log "D15, D17, D21", 4c.

### D-103 · Sobras settle once a season, as Lei 5.764/71 sets out · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Sobras settle at the season's end, net of losses: 10% to the Reserve Fund and 5% to FATES first,
the rest to the members' chosen destination in proportion to minutes worked. A losing shift
shrinks the pool. The reserve carries over and pays for purchases with a receipt. The law was
read from the Câmara dos Deputados' published text (planalto.gov.br redirected to a home page);
articles 4 VII, 28, 44 II and 89 are quoted with the URL in the code.
Why: sobras went whole to one destination, split equally, every shift.
Unfinished: the plan's community share shown in the village was not reported built.
To reverse: `RESERVE_FUND_SHARE`, `FATES_SHARE` (`src/simulation/workplaceCampaign.ts`).
Source: the plan, D18, item 5.5; wave log 5a, 5b.
Correction (2026-11-13, review 2): no screen shows a member's share any more; the debrief and
the Lab show the pool and its split by destination (members, Reserve Fund, Assistance Fund),
because per-role amounts are a number about a person (D-058, `[Nell]`). A vote no destination
carries now settles by art. 4 VII's default (to members by minutes worked) and says so; a
charter without shared surplus keeps it in the Reserve Fund at archive, and a charter with it
cannot archive until it is shared, so no pool is lost. English says "surplus" and "Assistance
Fund" (glossary); Portuguese keeps "sobras" and "FATES".
Note, 2026-11-15: D-074 (another session's, planned) would widen a role's cover by its
sign-offs. Minutes worked include cover (`seasonMinutesWorked`), so a sign-off would move that
role's part of the members' share, which no screen shows.

### D-104 · The Chronicle's quiz is built from the player's own record · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Each round leads with questions from the player's record: what followed a ruling, what an
installed plan changed, why a trial failed. Only a first attempt earns (saved `quizAttempted`;
an old save counts questions already answered as attempted). Options reorder by the seeded
generator. A note read before the Chronicle unlocked it now counts. The cutaway lessons ask
what the live cutaway shows, with the answer's position seeded.
Why: the quiz tested recall, never shuffled, and could be guessed until right.
To reverse: `src/chronicle/quiz.ts`.
Source: the plan, D19, items 7.2, 7.3; wave log 7a.

### D-105 · The chair is "Presidência"; a native reader is still owed · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
The workspace is "Autonomy" / "Autonomia" on every surface, the season is "Cooperative season" /
"Temporada cooperativa", and each charter title is defined once. The elected chair is
"Presidência", the law's own word; the role stays "Coordenação", which had named both.
Unfinished: no native Brazilian Portuguese reader has reviewed the cooperative vocabulary. The
plan's D20 stays open.
To reverse: the workplace catalogues.
Source: the plan, D20, item 5.8; wave log 2b, 5b.

### D-106 · A pace button ends only the player's own pause · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Any other hold on the clock (the tour, the layout planner, a failed restore, SCADA) refuses a
pace button and is named, as P already did. Two holds whose only way out was a pace button have
their own release: "Continue without the save" and "Resume the clock". A restore unfinished
after 60 s of wall time takes the failed-restore path, and the tick releases the SCADA hold
when the mode returns to simulation. The agent's pace command can still override a hold.
Why: one rule for both controls; a pace button was silently clearing other features' holds.
D-049 (`[Nell]`) stands: the sim starts ticking and a hold lasts only for its page. Its tests
had pinned the old pace-button behaviour; if Nell meant that, D-049 wins.
To reverse: the pace action in `src/stores/gameSimulationStore.ts`.
Source: the plan, D21; wave log "D15, D17, D21", plant tail.
Note, 2026-11-15: D-077 (another session's) says nothing the agent handle does may stand for a
person; to settle: whether the agent's pace command may still override a hold, the player's own
pause included.

### D-107 · A tie in the assembly carries a move off a red line or a condition's step · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
In part three's assembly a tied vote now carries a policy move off a red line (Any lot, Lean,
Spot) or off the step a standing condition needs left, and the record says why it carried.
Every other change still needs more votes for than against.
Why: over all 64 crews, 4 could be trapped on Lean stock by a 1 to 1 tie; now none can, and
Chronicle rule 4 calls a state with no way out a bug. Keyed only on a running warning, the same
crews stayed stuck once the village had acted, so the rule is wider than planned.
To reverse: the tie rule in `src/chronicle/governance.ts`; `governance.test.ts` pins it.
Correction (2026-11-14, review 2): a tie carries only when someone voted. An all-abstain 0-0
vote is no tie and carries nothing, because nobody chose the move; the 64-crew no-trap test
still finds no crew trapped. `governance.review2.test.ts` pins it.
Source: the plan, item 1.2; wave log 1a, 1a tail.

### D-108 · Achievements: Full Capacity's rule, deferrals, and achievements that point at the game · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Full Capacity is "production speed at 100% with every machine running and none in warning".
Decision Review counts deferrals, so no two achievements count one answer. "Interlock Proven"
is "Egress Verified", earned by the drill. Seven new ones: first on-time delivery, first A
shift, first programme accepted (the player's own acceptance only), first challenge, first hold
resolved, first season, charter signed. The list opens from More on phones.
Why: Full Capacity's load mark was out of reach (best whole-line load 72 at the 0.8 boot rate,
77 at 1.0, against 80), and nothing rewarded a delivery, a grade or the Chronicle.
Unfinished: an old save with a charter already signed keeps "charter signed" locked until the
next signing.
To reverse: `src/stores/achievementsStore.ts`.
Source: the plan, items 1.14, 2.3; wave log 1a, 2b, plant tail.

### D-109 · N, B, L and M open the commitment, the bell, Safety and the Chronicle; the Production dock entry is gone · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
N opens the shift commitment, B the bell, L Safety and M the Chronicle; M had been left unbound
on purpose. All four are listed in the help. Ctrl+B stays blueprint mode. The dock's Production
entry is removed: it opened the same panel as Overview, which is now the one entry.
D-050 and D-053 (`[Nell]`: Space, E, X, F) are untouched.
To reverse: `WORKSPACE_KEYS` in `src/hooks/useKeyboardShortcuts.ts`; the dock items.
Source: the plan, item 2.10; wave log 2b.

### D-110 · An order is forfeited 240 game minutes past due · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
An order still open 240 game minutes after it was due is forfeited: a fee of four hours of its
late rate on the kilograms it lacked, a review line that counts as a late delivery, one bell. A
forfeit always costs more than delivering late, and in the Chronicle it costs a customer what a
late close does. The tick computes the best stamp each grain allows and does not mill for an
order above it. A programme can be taken while an order is open (`commitment`, D-081).
Why: once the line could not make 95, the strong-white order stayed open, no programme was
offered and the plant stopped taking work, a state with no way out. Measured: the latest
delivery at doubled orders was 76 minutes late, at tripled 252.
To reverse: `FORFEIT_LATENESS_MINUTES` (`src/stores/operationsCampaignStore.ts`).
Source: wave log 3b, advisor (04:35), 3c, 4c.
Note, 2026-11-13 (review 2): one exception. While the truck at the dock is loading or ready with
flour of the order's product and no other open order of that product would take it, the
forfeit waits for that truck to leave (about 15 game minutes): the truck delivers to the order at
its late terms and only what is still lacking is forfeited. Before, the truck left with that
flour unpaid and its grain debited. A truck held at the dock does not hold the forfeit
(`truckLoadingFor`). Found by reading; no harness arm reached it. The wait is bounded by one dock
cycle past the bound (81 game minutes, `DOCK_PROJECTION.cycleMinutes`: a docked truck leaves before
the next is due); a truck still there then (a stop holds the dock) does not hold the forfeit, and
at its departure a load no open order takes stays in stock instead of leaving unpaid.

### D-111 · Lot genealogy is kept three game days, and the save is version 2 · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
A released lot received more than three game days ago merges into its grain's "earlier stock"
lot. Mass and balances are unchanged; held and recalled lots never merge; a hold on earlier
stock reaches the merged lots. So a recall or supplier notice can name a lot from the last three
game days, and anything older only as earlier stock. Lots are written compactly, and the save
is version 2: an older build refuses it, leaves it untouched, holds the shift and warns. A
refused autosave now rings a warning.
Why: autosave stops above 3,000,000 bytes, and the worst case reached that near game day 15.8
(a full chronicle is 21 days). Now: 519,356 bytes at shift 21 (815,160 before); 716K to 762K at
most over a chronicle, against a 750,000-byte budget.
To reverse: `GENEALOGY_RETENTION` (`src/stores/materialFlowStore.ts`).
Source: wave log "save", 3d.

### D-112 · The silos feed only the line's plan · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
With no order open the silos feed nothing and the line stands; with a plan each mill takes one
grain at a time. Stock is no longer built with no order open. Benchmarks keep the old open
valves.
Why: with no order open the silos fed both grains to every mill. At line rates 1.6 and 2.0 wheat
and corn mixed in one mill's input buffer and the packers filled with semolina nobody ordered,
which stalled the plant; the cause predates this work. Ten shifts at rate 2.0 now ship 203.5 t,
51 on time, ten A.
To reverse: `PLAN_ONLY_SILO_FEED = false` (`src/stores/materialFlowStore.ts`).
Source: wave log 3b (finding 1), 3c.

### D-113 · Grain has a price · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
Wheat costs 0.46 and corn 0.33 a kg, derived from USDA ERS tables updated 10 November 2026 (the
working is in the file), booked at intake with stock carried at cost. Grain, Parts and the
change in stock held show on the shift card and review, and the Chronicle's net reads them.
Why: the plant had no grain, labour or parts cost; all cost lines were 4 to 6% of revenue. Now
grain is 72.9% of revenue and every other line under 1.5%; no-input net is about 3,850 a shift
(about 14,760 before).
Unfinished: parts prices are game prices, unsourced.
To reverse: `GRAIN_PRICE_PER_KG` (`src/simulation/grainPrice.ts`).
Source: the plan, item 3.8; wave log 3b, 7b.

### D-114 · One line rate, and the roll-speed setpoint is that rate · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse. The plan left 7.5 to Nell.
The mill has one rate, the player's slider; the setpoint no longer multiplies it. Roll speed is
that rate: 0 to 2,000 RPM maps onto 0 to 200%, a write sets the rate through the slider's own
action and states the result ("Line rate now 120%... wear x1.22, energy x1.10", seen), and a
write outside the band is refused. Above 100% the line wears faster and uses more energy per
tonne. Roll-speed alarm limits are removed: they only reported where the slider was.
Why: the setpoint changed nothing and 200% always won. Measured: best net per tonne at 0.8
(201.7), with 0.8 to 1.2 within about 1%; total net peaks at 1.2.
To reverse: `src/scada/lineRateSetpoint.ts`; the roll-speed tags in `tagDatabase.ts`.
Source: the plan, items 3.6, 7.5; wave log 3b, 3c, 7b, plant tail.
Note, 2026-11-15: D-078 (another session's) reproduced its receipt fix with a speed change
through the handle on that session's build, before the rate went through the slider's own
action; it has not been re-run on this one.

### D-115 · Numbers no rule reads are removed; the layout planner sits behind More · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse. The plan left 7.8 and 7.9
to Nell.
Removed: the multi-objective dashboard's 250 kW target, carbon objective and row, 98% quality
target and blended score, and both utility-vessel displays (the vessels in the world stay).
Connected instead: quality against the line order's minimum, energy against the bill's tariff.
The certificate's state is shown nowhere and set by nothing outside tests. The layout planner
is an engineering tool opened from More; closing it releases its pause.
Why: nothing on screen should be a number that no rule reads, and a normal plant always missed
those targets.
To reverse: `src/components/ui/MultiObjectiveDashboard.tsx` and the More menu, from the history.
Source: the plan, items 7.8, 7.9; wave log 7b.

### D-116 · SCADA tags can go uncertain; alarm priority follows consequence · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse.
During the network incident about a quarter of read-only tags read UNCERTAIN and hold their
last value, the same seeded subset for the same incident, clearing when it resolves; never in
benchmarks. An uncertain reading cannot raise an alarm, and in simulation mode the plant reads
the real value under a held tag. A trip on a tag that endangers people is CRITICAL and its
warning HIGH; on a tag that stops the plant, HIGH and MEDIUM; on anything else, MEDIUM and LOW.
Every alarm had been HIGH or CRITICAL. The HUD bell rings for every alarm on a people or plant
tag; process alarms stay on the SCADA panel.
Why: the history note already claimed uncertain tags, and an alarm list that is all urgent
teaches nothing.
To reverse: `tagAlarmConsequence` (`src/scada/tagDatabase.ts`), `alarmPriorityFor`
(`AlarmManager.ts`).
Source: the plan, item 7.4; wave log 7a, plant tail.

### D-117 · Tempering is a card the partner runs · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12),
which ruled on nothing singly; Nell's to confirm or reverse. The plan left 7.7 to Nell.
Once a shift, under a charter, when the wheat about to be milled reads wet, a card offers
"Temper as it comes" (the year's 5 points) or "Dry first, then temper" (no points, at the
drying's energy, about 50 to 95 a shift, after the 2-hour rest). The partner dries and says so.
The Chronicle's flat wet-year payment is gone; the wet-intake event keeps its id and answers,
which make drying free or half price for three shifts.
Why: drying won 114 comparisons of 114. Wet year, ten shifts: never dry, 0 of 16 strong-white
orders made, net 15,822; always dry, 16 of 19, net 41,105. Figures are Kansas State MF-2353's
only. No dry-year card: a dry year has no penalty.
Unfinished: attentive players sit at 0.0079 a kg against Grid Winter's 0.008 cap, so drying in
a wet Grid Winter would break it.
Note (2026-11-30): `trialEnergyCost` (`src/chronicle/engine.ts`, since 14 November) leaves the
temper card's drying out of a trial's energy, so drying itself cannot break the cap. Answered
cards still put short windows at 0.00801 a kg (`docs/CHRONICLE.md`), and that has not been
re-measured since.
To reverse: `temper` in `DELEGATION_EVIDENCE`; `src/chronicle/temper.ts`.
Source: wave log 7c.

### D-118 · The plan's own measures: met, not met, not measured · [proposed] · 2026-11-13

Made under Nell's "Proceed please, fix everything, and another pass please." (2026-11-12); Nell
ruled on no single decision, so this record is Nell's to read against the plan's targets.
As of 13 November, 16:30 GMT, against the plan's "How we will know it worked". No stranger
session was run, so every measure that needs a play-tester is unmeasured.
- Met: a no-input run still delivers (ten shifts, 52 on time, none late, ten A; produced by
  `npm run playtest:plant -- --suite=partner`, arm p, not the plain command, note of 13
  November, review 2); under 150
  words before the first cooperative decision (12 idle, 101 at a season's start, 117 at most;
  Portuguese 14, 113, 133); an idle player ranks in the Chronicle's lowest two.
- Not met, pending the final Chronicle run: answering every decision adds at least 25 points
  (attentive minus idle 19 and 21 on the two lengths); full-length Wet Harvest gold for the
  skilled player (3 of 8 seeds); one full-length buyer's fund ends at 1,481 against a 1,380 cap.
- Not measured: decisions per ten minutes at 1x; skilled play against the partner over 20
  programmes (nearest: taking a programme early when no order is at risk nets 16% more than
  never, but the partner now does it); a first decision within 3 real minutes; naming the goal
  with the guide closed; Chronicle decisions per real hour; every stated fact sourced.
- Built, partly seen: the HUD result of a fulfilled order (seen; its sound not heard); lab
  readings beside their limits (falling number only under a charter, not yet seen).
Source: wave log "probe", 4c, 3d, 5b, fix.
Correction (2026-11-14, review 2): on the final probe the Wet Harvest gold for the skilled
player and the buyer's fund cap are met in both card modes; the 25-point measure is still not
met (figures in `docs/CHRONICLE.md`, "Measured tuning (2026-11-13)").
Correction (2026-11-14, review 2): an idle player wins trial medals (silver, once bronze) and
no tonnage takes them away without taking the attentive player's: the plant is dock-bound
(D-082), answering the cards does not raise tonnage, so a tonnage medal cannot tell an
attentive player from the partner's defaults. Kg at silver's shift, seeds 101 to 108 (s
silver, b bronze, f failed; final probe, cards asked, then left):
  short Wet Harvest, shift 4: idle 90.5s 90.5s 90.5s 90.5s 80.5s 90.5s 87.5s 90.5s; attentive
  90.5s 90.5s 90.5s 90.5s 90.5s 90.5s 82.5s 90.5s, left the same but 87.5s for seed 107.
  short Bakers' Rush, shift 4: idle 59.5f 84.5s 58.5f 84.5s 74s 84.5s 64.5f 59.5f; attentive
  79.5s in every seed, left 85.1s 84.5s 79.5s 84.5s 84.5s 84.5s 79.5s 84.7s.
  full Wet Harvest, shift 6: idle 127.5s 57.5f 104f 127.5s 114b 127.5s 45.9f 83.5f; attentive
  127.5s in all but 132.5s (106) and 127s (107), left 127.5s in every seed.
The trials were left as they are; the probe's gate stays "the idle player wins no gold".

### D-119 · Adaptive Resolution: an opt-in, session-only canvas factor · [proposed] · 2026-11-28

A Settings switch, Adaptive Resolution, off by default, under the Resolution Scale slider.
While it is on, a session-only factor (1, 0.85, 0.7) multiplies Resolution Scale inside
`canvasDpr`'s clamp. It never changes the tier, so D-052 holds as written. Its motive, that
the picture must not degrade unasked, is why the switch starts off and the factor is never
saved. Windows of 2 s are judged by their median frame against adaptive quality's own bands
(42 and 58 fps). Two slow windows step the factor down and three fast ones step it up. Each
step down sets a hold before the next step up, doubling from 12 s to a cap of 480 s. A step
down that does not make the next window 10% faster is undone, and stepping down stops for
the session: a CPU-bound frame or a 30 Hz display gains nothing from fewer pixels. A change
to the scale, the tier or the screen ratio restarts the factor at 1. The governor is inert
in benchmark runtime, under `holdFrame`, while the tab is hidden, while adaptive quality
runs and until startup is ready (a slow load would otherwise read as a step's gain once it
ends). The shape is borrowed from Cinderwatch (MIT, Kevin Ngo), less its frame-rate cutoff.
Measured: the real hook steps a GPU-bound load down to 0.7, waits for startup, governs a
'demand' loop, and stays inert off, inactive and held (`useAdaptiveResolution.test.tsx`). In
headless Chromium a factor written to the store moves the canvas 1536 → 1305 → 1075 → 1536 px.
Not measured: the governor end to end in a browser. Three runs with the switch on left the
canvas at 1536 px, as the three control runs did. The machine's load average was 34 to 116,
and the per-second frame log showed stretches of up to 7 s with no frame drawn. An
instrumented run was stopped after 50 minutes at a load average of 787 with no output. So it
is not known whether the identical arms mean the governor never ran or that every window
reset on a pause. Re-run `scratchpad`'s instrumented probe on a quiet machine before relying
on it.
Open: whether the switch should start on for phones, given D-052. "Proceed" was given before
the D-052 conflict was found, so the default stays off until Nell decides.
Source: Nell, 2026-11-28, "Proceed please", on the recommendation to take this from Cinderwatch;
`src/utils/adaptiveResolution.ts`, `src/hooks/useAdaptiveResolution.ts`,
`src/stores/adaptiveResolutionStore.ts`.

### D-121 · sand3d is a build-time authoring tool; the Sand3D Nature meshes are not imported · [Nell] · 2026-11-28

sand3d (Sandflow, Apache-2.0), a Python modelling vocabulary over Blender's bpy, may author
MillOS models in headless Blender. It is pinned by version and wheel SHA-256 in
`scripts/blender/sand3d_env.py` and cached outside the repo (`~/.cache/millos/sand3d`); nothing
of it ships to the browser or enters `package.json`. A model built with it meets the same
manifest budgets, asset-loop judging and D-031 acceptance as any other. The Sand3D Nature
dataset (CC BY 4.0) is not imported: its rows run 26 to 768,000 triangles (median 68,000), its
published USD carries one flat colour per material and no UVs, and many rows are small scenes
rather than units. A program adapted from a dataset row would carry Sandflow's CC BY credit
in the About dialog and the asset's provenance; programs written here from the library alone
need none.
First use: the farm hay bale, the asset loop's change of method after the old bale reached
its six-round cap at F6-F7 (`scripts/blender/authored/haybale-body.py`: dished ends carrying a
swept spiral coil, V-grooved wound layers with per-layer heights, seated twine, vertex colour
with no textures). Six judged rounds gave F7, P/F7 on one candidate, F7, F7, F7 (eleven views
at 8) and F7, so it did not earn two passes; a blind A/B on Sonnet preferred it to the
delivered bale with high confidence, so it ships as improved under D-031. Open: the judges'
standing note that the wall ridging is a little regular.
Source: Nell, 2026-11-28, "Proceed please", approving the library route over importing the
dataset's meshes; evidence in `output/asset-loop-20261104/sand3d-haybale/`.

### D-122 · What is drawn reads one clock; the crew heartbeat moves to the render clock · [proposed] · 2026-11-28

Taken from Small Magic (patch.gg, @blendi; MIT up to v2.2.1, the Patch licence since), where
every effect is placed from its age on one clock, so pause and rewind come free. Rule: what
is drawn is a function of the render clock or the game clock, never of `performance.now()`,
`Date.now()` or a count of drawn frames, beyond a throttle that only paces work (CLAUDE.md,
"Everything that moves reads one clock").
Audio cooldowns may stay on the wall clock.
Found by it: the forklift crew heartbeats (`forkliftCrewStore.ts`) and the 2.5 s crew grace
were stamped with `performance.now()`. Under `holdFrame` the render clock is pinned while
seconds of wall time pass between redraws, so each side read the other as stopped and the
operator stepped off and on the cab between two shots of one instant. Measured on the held
shots of indoor-sky-v4-noon (medium): 314 to 1,616 pixels (0.03-0.18%) moving per arm in
milling, process-floor, interior and sifting, every cluster an operator. Both heartbeats, the
grace and the inspector now read `forkliftCrewNow`, R3F's `clock.elapsedTime`. Re-measured
after (crew-clock-hold): 0 pixels in every off arm, 12 to 34 in the on arms, none at a
forklift; shipping's 74 (indoor-sky-v3-leak, a distant operator) went to 0. The operators
sit in both shots. The on-arm residue (distant workers) follows the indoor-sky toggle, not
the clock: a `--control` run (crew-clock-control) held milling and interior at 0 pixels
across all four shots. A beat from a clock that restarted (the Canvas remounts on the
depth mode) now reads stale, not fresh. The before figures come from older runs on an
older tree, so this is not a paired A/B; the operator clusters are the comparison. In play
nothing changes: a running render clock tracks the wall, and a long frame is still allowed for.
Not built from the same review: a shared world-state map read by every surface shader. No
store holds placed, persistent world changes for it to show: floor traffic is baked into
`factoryFloorMacro`, spills are unplaced text, there is no weather and the duct fire has no
place. Safety stops and near misses carry `{x, z}`, but marking the floor where they happened
reads as a record about the operator (D-100). Whether the plant should gain such state is open.
Source: Nell, 2026-11-28, "Proceed plese", on the recommendation to take items 1 and 2 from
the Small Magic review; `src/stores/forkliftCrewStore.ts`, `src/stores/forkliftCrewStore.test.ts`,
`src/components/vehicleReplay.test.ts` ("stamps both crew heartbeats from the render clock").

### D-123 · Ageing, rain rings and sun shafts from glsl-studies · [proposed] · 2026-11-30
Field logic from gokayfem/glsl-studies (MIT, `THIRD_PARTY_NOTICES.md`) ported into the
existing programs, each with its own same-page lever:
- `utils/surfaceAgeing.ts` (`disableSurfaceAgeing`): rain run-off on open vertical faces
  (`painted` 0.45, `masonry` 0.4, `metal` 0.25), rising damp with a tide line and salt bloom
  on outside masonry (`masonry` 0.55), lichen on open masonry tops (`masonry` 0.45). Rain-driven
  and damp terms are outside-only: the shelter boxes, probed 0.35 m out along the normal and,
  for a face not looking up, 2.5 m lower too, since the boxes stop at the eave.
- Paint failure over steel (`corrosion`) is ported and opt-in, with NO consumer. On the hall
  envelope a blind A/B judge read it as orange paint splashes on glazing sills, maroon blotches
  on facade columns seen from inside and liquid pools at column feet (5 scenes lost, 3 won);
  the blanket `painted` profile also put it on road paint, a bollard and a trailer wheel.
- `shaders/rainRings.ts` (`disableRainRings`): staggered radial drop rings on the lake, river,
  canal, duck pond and fountain basin, replacing the in-phase tile that tilted every ring
  along one diagonal. Rings resolve near the camera; past ~50 m the unresolved share roughens
  the glint and dims the reflection instead.
- `environment/SunShafts.tsx` (`disableLightShafts`): single-scatter sun shafts through the
  hall's air from the sun's shadow map, mounted by `enableLightShafts` (which had no
  consumer). Additive only, inside the hall box. OFF in every preset: three blind A/B rounds
  read it as a veil greying saturated steel (scattering 0.008, 0.0025, then 0.0012 with a
  near fade), because the glazed hall casts no edges for a beam. Needs occluders first.
Closed without a port, with reasons, in the session report of the same date.
Ledger of the 23 studies considered (each closure names its evidence):
- Ported, live: wear/09 run-off, wear/06 rising damp, wear/16 tide line, wear/13 lichen
  (`surfaceAgeing.ts`); liquids/14 rain rings (`rainRings.ts`).
- Ported, off by default: volumes/06 + 00 sun shafts (`SunShafts.tsx`, above); wear/12 rust,
  wear/04 enamel loss, sculpt/18 peel bands (`corrosion`, opt-in, no consumer, above).
- Closed, already covered by live code: construction/06 corrugated and 07 standing seam (the
  rib and seam terms in `worldSurface.ts`, used by the roof liner and membrane); 08 brick, 13
  clay tiles, 14 cobbles (`textures/brick.ts`, `roofTiles.ts`, `cobblestone.ts`, all alive per
  `validate:reachability`); 10 slate (village roofs are atlas GLBs the field declines);
  sculpt/08 panels and 17 weld bead (tank shells' `vesselShell.ts` maps carry plate courses,
  welds and rivulets; silos carry run-off columns in `machineSurfaces.ts`).
- Closed, sub-pixel at the cameras: wear/04 pits themselves, sculpt/07 knurl, sculpt/17 bead
  ripples, wear/01 scratches (the slab's lanes and traffic polish are `factoryFloorMacro.ts`).
- Closed, no anchor: wear/02 handled high spots (the edge term carries silhouette wear; a
  height band would polish every ledge at 1 m); wear/10 soot above a vent (it is a plume on a
  WALL over a vent; the site's stacks - farm `chimneyRed`, station `chimney()`, boat, loco -
  have no wall-mounted vent below them, and stack-top blackening is a different effect);
  liquids/15 riffle (standing waves shed by midstream cobbles; the river's stones are seated
  on its banks, `riverGeometry.ts`); volumes/07 searchlight (no sweeping light on site; the
  silo floods are static and `SiloFloodlights.tsx` records an additive volume removed for
  reading as a lit material).

### D-124 · The lighting energy contract: one sun key, one sky fill, a hue-true tone toe; the indoor sky term is always on · [proposed] · 2026-12-09

Daylight diffuse had come from three stacked sources that did not fall with the sun (ambient
0.22, the hemisphere, the PMREM's diffuse lobe) under a 3.1 key. Now one key, one fill, one curve:
- Noon: key `SUN_KEY_NOON` 5.1 (`src/simulation/atmosphere.ts`, the old curve scaled whole), warm
  white `#fff2d6`; `AMBIENT_DAY` 0.02; the hemisphere is the one daylight fill (`daySkyFill`,
  `skyFillColours` in `SceneEnvironmentIBL.tsx`), luminance 0.62 at noon, intensity 1 with the
  energy in its colours. A sunlit flat surface receives 1.21 (exposed) against 0.28 in shade: sun
  to shade 4.3:1 by construction. Measured on one page: yard concrete 3.44 to 4.44, shipping apron
  about 2 to 4.2 (target 4 to 6.5).
- The PMREM lights nothing diffusely: `iblIrradiance += getIBLIrradiance( geometryNormal )` is
  removed from `lights_fragment_maps` (`src/shaders/interiorLighting.ts`, marker
  `litDiffuseEnvironment`). Reflection level (`environmentReflectionLevel`, term `litEnvLevel`)
  follows the fill, about 0.49 at noon (was 0.3). The PMREM bands are about 2x brighter than the
  4.3:1 fill implies, so rough sheen follows the fill, smooth dielectrics are lifted to the dome
  (`litDomeGain`), metals keep their authored envMapIntensity, and indoors every reflection takes
  the indoor sky visibility. Mean change 0.9 to 1.5 levels.
- Tone: stock Khronos PBR Neutral keyed its black offset on the weakest channel, so dark coloured
  pixels gained saturation (one lake grass pixel: stock (92, 131, 0), hue-true (96, 129, 38)). The
  hue-true toe (`litHueTrueToe`; `displayToeToneMapping.ts`, `DisplayToneMapping.ts`) scales the
  pixel by toe(k)/k with k its max channel, toe `k^2 / (k + 0.04)`: the stock asymptote, within
  0.005 of stock from scene 0.3 up, never darker, about twice as open in shade. Low takes it always.
- Golden hour: amber late (`keyAmberShare` = goldenHour cubed, about 3800 K at 17.25 with a 7 degree
  sun), boost `KEY_GOLDEN_GAIN` 0.4 (was 1.2; about 1.33x at 17.25), fill 0.98 of noon at 7 degrees
  (`SKY_FILL_ELEVATION_SCALE` 0.05), and `goldenExposureLift` (term `litGoldenExposure`): x1.23
  (+0.3 stop) rising from 25 degrees of sun to 7, held to the horizon, back to 1 by -6. Measured at
  17.25: meadow g/r 1.08 at luma 94, shaded lawn luma 44.
- Dusk: `skyFillCeiling` / `capSkyFill` hold the fill under max(contract curve,
  `DUSK_FILL_PLATEAU` 0.78 x noon); the yard shade bump at 18:00 fell from about +10 luma to +2.
- Skylight fill: `skyFillColours` clamps r <= g after the golden tint and renormalises luminance,
  so skylight falls b > g > r; a red horizon had turned the shade magenta. Unit-tested; not
  rendered at report time.
- Night: `NIGHT_FILL_NEUTRALISE` 0.3 (was 0.55). Banks (`InteriorLightRig.tsx`) `#fbf9f4` (about
  4000 K) at `INDOOR_SKY_DAY_BANK_GAIN` 2.4 by day, `#ffe3c4` (was `#ffa63d`) at
  `INDOOR_SKY_BANK_GAIN` 3.2 at night, so the lit hall is the brightest large area. Night facade
  crop on `overview`: luma 66, b/r 0.66 (target 65-85, 0.55-0.75). The hall floor misses its 45-55%
  display target (milling 70-82 luma, interior 79); meeting it needs about 2.5x more bank, which
  takes the facade past 85. The lead ruled: the lantern outranks a brighter floor, 3.2 stays.
Supersedes: D-063. The indoor sky term is on in every program (off only under
`MILLOS_INDOOR_SKY_OFF`, the `litIndoorSky` control), and since energy-2 it also scales reflected
radiance indoors: the hall takes sky only through its glazing. This reversal is proposed as part of
the contract; no blind read of the term on its own was run, and D-063 left the default to Nell, so
it waits on her confirmation. An "off" arm is no longer the old default (the banks and the fill
are tuned for the term), so the read D-063 asked for is the whole contract against HEAD on the
hall cameras (`interior`, `milling`, `sifting`, `packing`) at 12:00 and 22:00, in both orders
(D-064). Rule, written before that read: the contract's hall holds if no camera loses in both
orders at either hour; a camera that loses both orders gets one more arm before the freeze, and
if it loses again the loss is reported to Nell with the `litIndoorSky` control.
The read (2026-12-09, combined build 4 against HEAD, medium, 1280 x 720, four judges, each given one
hour in one side order): the contract wins every camera at both hours in both orders, 16 verdicts
of 16. At 22:00 all eight are high confidence: neutral lamp light with materials apart, against
HEAD's orange cast ("lit surfaces have zero blue under cream lamp faces", maroon aisles, safety
yellow lost). At noon the eight run from low to medium: crisp sun on the floor, shaded metal pipes
and a ridged roof, against HEAD's flat light, warm flush strips and plastic-looking pipes. The rule
is met; the indoor sky default still waits on Nell, as D-063 left it.
What the same judges held against the contract's frames, and where it went: at noon, roof steel
crushed to black (up to 14.5% of the `sifting` truss at luma 8 or less, HEAD 0%) and white
rectangles on the roof liner (D-128's rooflight sheets, read as a light leak); at 22:00, floors lit
as an even wash with weak pools under the fittings and a roof deck as bright as the floor. The first
two were sent back to their builders the same day; the night wash is recorded as the contract's
known weakness. The neutral day banks answer D-063's `packing` finding (warm banks over a cut fill
browned the floor): `packing` won both orders at both hours. `perfDebug.enableIndoorSkyOcclusion`
stays in `graphicsStore.ts`; only `indoorSky.test.ts` reads it.
Undo: each part has its term (`litKey`, `litSkyFill`, `litIndoorSky`, `litHueTrueToe`,
`litEnvLevel`, `litGoldenExposure`); the old values are named above.
Source: builder `light`'s energy-1, 1.1, 2, 2.1 and 2.2 contracts (2026-12-09), accepted by the
lead; `src/simulation/atmosphere.ts`, `src/components/environment/keyLight.ts`,
`SceneEnvironmentIBL.tsx`, `InteriorLightRig.tsx`, `src/shaders/interiorLighting.ts`,
`src/constants/colorGrade.ts`. Tests: `indoorSky.test.ts`, `SceneEnvironmentIBL.test.ts`,
`atmosphere.test.ts`, `colorGrade.test.ts`, `DisplayToneMapping.test.ts`, `InteriorLightRig.test.ts`.

### D-125 · Sun leaks: a sun-facing gate on the geometric normal, and no sun in a roof's build-up · [proposed] · 2026-12-09

three shades direct light with the perturbed normal, and a back-facing surface is its own shadow
caster, so relief on a face turned away from the sun took sun it cannot receive. The gate, in
`lights_fragment_begin` after the roof term: `directLight.color *= smoothstep(-0.03, 0.03,
dot(nonPerturbedNormal, directLight.direction))` (`SUN_FACING_BAND`, JS mirror `sunFacingGate`).
It only removes light, and is symmetric about zero so flat ground keeps full sun down to 1.7 degrees.
`MILLOS_SUN_BACKLIT` (`SUN_BACKLIT_DEFINE`) opts out a material meant to take sun from behind: the
leaf materials (`foliageShading.ts`, `fol7`). The windmill sail cloth needs none: it is two-sided
standard shading, where stock N.L is already zero where the gate cuts. `MILLOS_SUN_FACING_OFF` is the
control (term `litSunFacing`, a define switch). Measured at 17.25 (medium): 0.06 to 0.21% of a frame
(milling 0.0010, interior 0.0006, yard 0.0006, village 0.0021; in village 91 pixels brighter and
1,879 darker, all on building edges, none on tree crowns). It left the milling ceiling unchanged
(0 pixels moved by more than 2/255).
The roof build-up rule: a part that hangs in a roof's build-up defines `MILLOS_SUN_OCCLUDED`
(`SUN_OCCLUDED_DEFINE`, applied after the gate) as its own sun factor. The hall's purlins
(`ROOF_BUILD_UP` in `src/components/infrastructure/OptimizedFactoryInfrastructure.tsx`) define it
as `1 - clamp(uHalRoofAO, 0, 1)`: no sun while `halRoofAO` is on. They compile under
`hal-roof-ao-v2-nosun`; liner and trusses keep `hal-roof-ao-v2` and the shadow map's answer. Why: at
a low sun the deck is nearly edge-on to the light and its stored shadow depth steps by more than a
purlin is deep, so the purlins' sun-facing sides lit up as orange dashes at 17.25, on the untouched
baseline too. A ray landing 17 cm under the deck crossed the deck's plane within 0.8 m of it even at
12 degrees. The facing gate cannot reach them: those sides do face the sun.
Proof (combined build, 2026-12-09, medium, 17.25, one held page): with `halRoofAO` at 0 every purlin
of the milling ceiling carries the orange dashes, with it at 1 none does; the flip moves 10.3% of
`milling` (mean 11.2 levels) and 19.6% of `interior` (13.2). To see it again: `?benchmark=milling`
at 17.25, `__MILLOS_RUNTIME__.holdFrame(true)`, then `setVisualTerm('halRoofAO', 0)`.
Undo: `litSunFacing` 0 shows the ungated frame; drop `MATERIALS.purlin` from `ROOF_BUILD_UP`.
Source: `light`'s energy-2.2 and the lead's purlin rule (bulletin, 2026-12-09 13:06);
`src/shaders/interiorLighting.ts`; tests `indoorSky.test.ts` (gate mirror and insertion).

### D-126 · Sun shadows: a 2048 map on medium with a fitted sun box, a tent filter, the inner cascade as a second viewport of the one sun; the baked contact term is held off · [proposed] · 2026-12-09

- Medium `shadowMapSize` 1024 to 2048 (`graphicsStore.ts`): texel about 8-9 cm against 16-18 cm,
  map memory 16 MB (was 4), draw calls and shadow triangles equal to the baseline's (milling
  1254-1263 against 1257). Persist version 7 moves a saved medium 1024 (the old default) to 2048;
  any other saved size is a choice and is kept.
- Filter (`src/shaders/sunShadowChunks.ts`, term `shdFilter`): a Castano 4-tap smooth PCF (a 3 x 3
  tent from four bilinear compares) replaces three's 5-tap IGN Vogel disc; the stock filter returns
  at term 0, and a changed chunk anchor throws. Milling 0.126, yard 0.055 changed. The tent works at
  one-texel offsets only: spread wider it banded, so above radius 1.5 (storm) the stock disc, which
  scales continuously, takes over (`shdFilter` moves exactly 0 there).
- Cascade (`sunCascades.ts`, `shdCascade`): instance overrides on the ONE sun's
  `DirectionalLightShadow` draw a second viewport into the same map (atlas 4096 x 2048), an inner
  box of 14-40 m half-extent ahead of the camera, texel-snapped on the inset viewport, inner texel
  1.4-3.9 cm. The inner relation rides in row 3 of the shadow matrix (elements 3, 7, 11, 15). One
  light, one map, one filter, so no double darkening: D-014 holds. As first built the inner tile was
  drawn and never sampled: three binds the light's `shadowMapSize` uniform to the square tile, so the
  atlas test was always false. `getShadow` now sizes the atlas from `textureSize( shadowMap, 0 )`,
  pinned by a test. Proof at high, on against off: `forklift-close` 0.075 changed at noon and 0.304
  at 17.25 (the forklift's shadow crisp and attached at the wheels, the mullion shadows sharp
  stripes); no shadow appears past the outer box in `overview` or `farm`. High and ultra only: per
  shadow redraw (one frame in three) it costs 45-102 calls and 250-390k triangles, since merged
  batches span the site and the inner viewport redraws them whole.
- Fitted box (`SunShadowRig.tsx`, `shdBoxFit`; medium, and any tier with the cascade off): the sun's
  box is fitted per light-space axis, not square. At 17.25 the square box spent 110 m on a volume
  about 38 m deep along the ray; fitted, texels along the ray are about three times finer for no
  draw cost. Read blind on against off at 17.25 in six scenes and both orders: on wins farm,
  shipping, village and yard both times (thin fence and lamp-post shadows keep about twice the
  contrast); overview split, where one judge saw the shadow climb 2-3 px up the sunlit side of a
  trailer with a stepped top edge; tank-farm a tie. No loss in both orders, so it is on.
- Contact occlusion (`contactOcclusion.ts`, `ContactOcclusionBake.tsx`, `shdContact`) is authored
  OFF (D-136). It is a top-down bake once the world is committed (2048^2 over x -250..190,
  z -200..240, 21.5 cm a texel), sampled in `aomap_fragment` on near-horizontal receivers within
  0.5 m of the texel top; it multiplies the fill only, never the sun. Read blind on against off over
  ten noon scenes in both orders it won yard, lost tank-farm (bands with wavy or stepped edges inside
  the tank shadows, a slab joint darkened in beads) and tied eight. A second pass (three surfaces
  peeled from below, an occluder grounded only within 0.6 m of its own underside) still drew dotted
  bands along the handrail lines there (0.32 of the frame changed), so the four-texel height gate is
  not proven and the term stays off. Off, nothing is baked and nothing is bound;
  `setVisualTerm('shdContact', 1)` bakes at once.
- Still wrong on both arms of the fitted-box read, named by both judges: penumbrae are wide and even,
  with no hardening at the foot of the caster; rail and fence-wire shadows are faint; lattice shadows
  break into dashes on the far pads at a low sun. The answer is resolution where the camera is, which
  is the cascade, and on medium that costs the calls and triangles above.
On Metal (the Mac's own backend, headless, high tier) the cascade is sampled too: with `shdCascade`
flipped on one page `overview` changes 0.092 of the frame and `shipping` 0.085, console clean.
Undo: each term at 0; medium map back to 1024 with its test and the version 7 migration.
Source: builder `shade`'s two reports and the lead's blind reads (2026-12-09); `SunShadowRig.tsx`;
tests `sunShadowChunks`, `sunCascades`, `contactOcclusion`, `SunShadowRig`, `graphicsStore.test.ts`.

### D-127 · The far range is an 80 m alpine heightfield; the hill fields are held off after a tied blind read · [proposed] · 2026-12-09

- Range (`src/components/environment/alpineRange.ts`, key `millos-alpine-range-v5`): a polar
  heightfield of 736 x 40 cells, about 59k triangles (its first build about 113k), one mesh and one
  material, with land cover, snow (snowline 8 m lower on shaded faces, none below 24 m), sky-view
  occlusion and a cast-shadow horizon baked in. Summit 80 m; from the ground the cols stand at 1.65
  degrees, the median skyline 2.44, the highest summit 5.36. One authored fix (`slabPeak`) peaks the
  flat-topped massif at a bearing of about 218 degrees. The legacy wall is the `atmRange` off arm.
- Dome `millos-optimized-sky-v15` (`atmSky`), clouds in `skyClouds.ts` (`atmClouds`), per-channel
  fog extinction 0.84 / 1.0 / 1.17 (`atmosphericFog.ts`, `atmAerial`), ridge material
  `millos-ridge-aerial-geology-v35` (the builder reported v34; the code moved on during the rework).
- Blind reads: the first combined read (one order) lost farm, village and huts to the range at
  215 m, "a streaked grey wall", a blocking defect. It went to 150 m, then 80 m, with 4 noise
  octaves (6 aliased), near-square cells and isotropic streaks. Read against its own `atmRange` off
  arm in both orders, the 80 m range won six of seven scenes both times (`shipping` a win once, a
  tie once). The tall range lost on smeared rock close up, summits cut by the frame and peaks behind
  the elevator tower: the range is not to be raised. The shipped state adds only `slabPeak`, not
  read on its own.
- Hill fields (`atmHills`: hedged strip holdings, woods, stubble, plough, rows, a low-sun hill key):
  read blind against the plain hills in farm, overview, shipping and village, each order preferred a
  different arm in all four scenes, a tie under D-064. Both judges named the cells' full contrast up
  to the ridge, a too-regular grid and some mauve or slate fields. So it is authored off
  (`ATM_HILLS.value = 0` in `OptimizedSkySystem.tsx`); `setVisualTerm('atmHills', 1)` shows it.
- Two reworks of the hill fields were read the same way and neither won, so `atmHills` stays off.
  The second (holdings of one to four per block, copses, crop tones; six pairs, noon and 17.25) won
  `village` at noon in both orders and lost `overview` and `farm` at noon in both: its boundaries
  kept full contrast to the crest and read as "a crack network" in sky blue. The third (boundaries
  in the field's own colour, at most 2 px wide, fading with distance and toward the crest, a third
  of the fields tan or olive) was read in one order: it won `village` at noon at high confidence and
  lost the other five pairs. At `overview` and `farm` distance it draws "a plain green dome" where
  the plain hills keep soft tone patches, and at 17.25 in `village` it is "a dark, murky wall with
  lines of light dots" (the dots' cause was not found). Held against both arms by every judge: the
  hills are greyer than the lime lawns in front of them, they take no low sun, nothing reads as a
  wood, and the join to the lawn is a hard edge. The next attempt should keep the plain hills'
  patches at distance and bring the fields in on the near slope only.
- Night air (`atmNightHaze`, authored on): after dark the hills take a share of the night horizon's
  luminance in front of them, 0.04 near to 0.07 at 550 m, tinted (1.05, 1.15, 2.0), and the far
  range 0.03 over its own haze. Read blind on against off (`village`, `overview`, both orders) it won
  both cameras both times: the treeline, roofs and steeple read against the hill. Its first form (a
  navy tint, nothing on the range) then lost to this one at both cameras in both orders. Still held
  against it: red is 0.05-0.19 of blue where the sky's is 0.45, and each hill layer is one flat
  value.
- Snow: ten snowfields over 101 of the 736 columns, baked into the range's geometry. Not read on
  its own.
- Tried and put back: an anchored valley veil of 0.05 (0.16 stands) and a range-foot mist of 0.12
  (0.42 stands). Neither moved the pale strip between the hill layers in `farm`, which is the mid
  ring's distance haze. A blend of the near ring's foot into the site's grass (`atmHillFoot`) is in
  the code and authored off: at noon it took about 20 levels off the step at the village lawn and
  left a hard edge, and at 17.25 a judge read it as "a yellow-olive band".
- Found: from the ground at the shipping dock the 80 m range sits below the near hills, so the two
  snow peaks HEAD shows there are gone, and two judges of the truck called the horizon "empty
  hills". The range is not to be raised (above), so this is recorded and left.
Keys now: ridge `millos-ridge-aerial-geology-v38`, range `millos-alpine-range-v6`.
Undo: `atmRange` 0 draws the legacy wall (`LEGACY_FAR_RIDGE_GEOMETRY`); `atmNightHaze` 0.
Source: builder `sky`'s report and the lead's bulletin (2026-12-09 12:32); tests
`alpineRange.test.ts`, `OptimizedSkySystem.test.ts`, `atmosphericFog.test.ts`, `skyClouds.test.ts`.

### D-128 · The hall's glazing reflects by day and glows at night; roof-space occlusion, roof weathering and shell detail · [proposed] · 2026-12-09

- Glazing v5 (`halGlazing`, `GLAZING_FRESNEL_CACHE_KEY` `millos-glazing-fresnel-v5m`, was v4) in
  `OptimizedFactoryInfrastructure.tsx`. The outer face mirrors ground (lit by fill and sun), a ragged
  band of distant land and sky, with a sun glint and a per-light coat (+-25%) and hue. By day, an art
  choice more reflective than float glass so the hall reads as a building from `overview`: F0 0.26,
  T 0.72, Fresnel exponent 3.5 (long side walls close up with reflection, the front stays
  see-through), below-horizon rays lifted 0.55 toward the low sky. At night (by
  `EXTERIOR_LAMP_LEVEL`) near-physical glass, F0 0.07, T 0.92, so the hall reads as a lantern; v4's
  flat amber wash is gone, and one light in five has a part-drawn blind at 0.07 linear, independent
  of the bank gain. Inside: T 0.92, the inner face takes 0.3 of the dirt (`halGlassDirt`), which
  cleared the grey haze in `milling`.
- The per-pane hash was keyed on `vHalOrigin`, an interpolated varying whose low bits differ pixel to
  pixel, so every per-light choice became pixel noise (speckle by day, "QR" blocks at night). The key
  is now the origin snapped to 0.5 m (`GLAZING_KEY_SNAP` 2 per metre) with phase 0.271
  (`GLAZING_KEY_PHASE`) to keep cell edges off the quarter-metre grid; TS mirror `glazingLightKey`,
  pinned in `hallShell.test.ts`.
- Roof: `halRoofAO` (`hal-roof-ao-v2`; purlins D-125) on liner, purlins and trusses; `halRoofWeather`
  (`hal-roof-weather-v2`) on the deck top: per-roll shade, ponding toward the eaves, a parapet silt
  line. Shell (`halShellForm`): caps, posts, downpipes, copings, cornice, 60 GRP rooflights (`#939e9c`
  provisional), ridge vents, braced trusses `#3d555f`, anthracite frames `#3b4246`. Floor macro base
  `#a09b92`, one step above the handbook's `#9a968d`, to meet the existing separation test (> 0.58)
  without moving it.
- Measured (noon): `halGlazing` overview 0.088, shipping 0.126, milling 0.121; `halRoofAO` interior
  0.183; `halShellForm` interior 0.115. Calls: overview 1688 to 1686, milling 1263 to 1288.
- After the blind reads of the hall cameras (D-124): the rooflights' daylit undersides (a 6 mm
  emitter under the liner) read as "paired white strips" at noon and black dashes at 22:00 and were
  removed. The liner is plain from inside, and the outside sheets ride their own term,
  `halRooflights`. The fascia sign's face is matt (roughness 1, was 0.42): at 17.25 a sheen washed
  "Mill" out, and the letters now measure 9.8 times the panel in `shipping`. The luminaire
  reflectors follow their lens again (`lensChanged` compares the unclamped colour: both lens colours
  are above 1 and clamp to one hex). Glazing key `millos-glazing-fresnel-v5n`.
- `halGlassHorizon` (a band of hills with a tree fringe in what the glass mirrors) is authored off.
  Three of four judges of the truck pose preferred HEAD's glazing there for the land in it, and this
  band was the answer. Read blind on against off (`shipping` and the truck pose, both orders) it
  lost both pairs both times: the ridge sits 60-200 px above the real one, restarts at every mullion
  and ends on hard edges inside the panes. The reflection is mapped per pane; a ridge that crosses
  the mullions at the camera's horizon needs it mapped across the wall.
Undo: each term at 0; glazing key back to v4 with `glazingFresnel.test.ts`.
Source: builder `hall`'s report (2026-12-09); tests `glazingFresnel.test.ts`, `hallShell.test.ts`;
texture goldens `factoryFloorMacro.albedo` and `.surface`.

### D-129 · Plant anatomy: instanced parts beside the generated shells, weathered silo sheet, full-conductor process metal · [proposed] · 2026-12-09

- Silo, mill and sifter anatomy is separate built-once instanced geometry
  (`src/components/machines/plantAnatomyGeometry.ts`, drawn by `PlantAnatomy.tsx`: 7 instanced meshes
  and 1 shadow draw), never a reshape of the generated-asset shells, whose normal atlases need exact
  topology. Silos: 16 hat-section stiffeners per bin, 32 roof ribs, a ladder safety cage and roof
  rail in safety yellow (`MATERIALS.siloCage`), and a footing ring 2 cm proud of the pad that reads by
  tone, not height. Mills carry four service histories (102 a plain replacement handwheel and e-stop
  shroud, 103 no lifting eyes and a second sensor lead, 104 a grease line).
- Silo sheet (`MCH_SILO_SHEETS` in `machineSurfaces.ts`, a define inside `machineWear_v7`, key not
  bumped; other worn materials byte-identical): bolted courses 1.22 m high, 16 bays; sheet tone +-2%
  and roughness +-0.035 (+-7% and +-0.08 read as a checker from `yard` and `farm`); course +-3%, bin
  +-5%. Weather (`mchSiloWeather`): zinc brighter and smoother high up, a splash band at the foot,
  the west face duller, rust weeps from eave and base ring.
- Mill guard two-tone (`MILL_GUARD_LIVERY`): teal casting kept as identity, light enamel door.
- Spouting, flanges and idlers are full conductors at neutral F0, no half-metal in the process plant:
  intake `#a9adad` r 0.50, product stainless `#b9bcbc` r 0.36, flanges `#a3a8a9` r 0.34, idlers
  `#a4a9ab` r 0.38. The cyan half-metals at r 0.16-0.2 read as white plastic. Packer weigh hoppers
  stainless; plansifter casing light grey `#c4c3bb` with honey timber frames `#b48f5a` (two
  near-identical golds before).
- Measured (noon, energy-2, medium): `mchSiloSheets` silos 0.352, yard 0.316; `mchSiloWeather` silos
  0.357; `mchSpoutFinish` milling 0.031; every term live where its object is in view. Cost by
  construction +10 draws, about +45k triangles. The sheet weathering changed after the last Metal
  run: unproven on ANGLE/Metal.
- Sub-pixel filter on the silo stiffeners and ladder cage (`mchSeamFilter`, `SILO_SEAM_FILTER`,
  material `siloStiffener`). At 17.25 the first blind read saw "seams" as columns of white dashes on
  the shaded drums: the 16 wall stiffeners' flanks, which dip into the corrugation every 0.625 m,
  and the cage's 2 cm hoops catching the sun. As a flank's drawn width falls from 1.6 px to 0.7 px
  its normal hands over to the drum's radial normal, and the cage's yellow fades to a matt grey as a
  pixel's footprint grows (0.09-0.16 m by day; 0.010-0.022 m under a low sun, brought in by the
  key's low-sun gain). On one page, `yard` at 17.25: 0.050 of the frame changes and the dashes are
  gone; the cage there is still a beaded line, dimmer. At noon from the close `silos` camera (1280
  wide) the stiffeners keep a thinner, darker line and the cage keeps its yellow. A first band of 3
  to 1.2 px took the stiffeners off that camera, and a first single cage band greyed it there.
Undo: the `mch*` terms at 0; unmount `PlantAnatomy` from `CompactMachines.tsx`.
Source: builder `plant`'s report (2026-12-09); tests `plantAnatomyGeometry.test.ts`,
`machineSurfaces.test.ts`, `SpoutingSystem.test.ts`.

### D-130 · The truck's cab and trailer box are built in code; the delivered GLBs stay on disk · [proposed] · 2026-12-09

The `truckCabUnit` GLB was fitted onto a stretched unit box and could not carry a raked screen,
rounded corners or a deflector; the `truckTrailerUnit` atlas, stretched the same way, drew a stepped
band along each trailer side. In `truckbay/truckCabBody.ts` and `OptimizedTruckBay.tsx`:
- Cab: one lofted shell (9 plan slices) replaces the GLB-fitted box and 22 colour parts; a raked,
  bowed windscreen on a dark backing; a roof air deflector faired to y 4.5 against the trailer top at
  4.575; ten wheel nuts per rim face. The closed shell drops the cab interior and the screen's centre
  bar. Trailer box (and parked trailers): a true-metre rounded box with 5 cm edges.
- Identity kept: footprint (x +-1.275, z 1.4-4.9), wheel layout, hitch, lamp positions, liveries and
  every trailer part. Nothing generated or bought (D-003).
- Cab glass (`MATERIALS.glass`, key `millos-truck-cab-glass-v1`, term `frmCabGlass`): an opaque dark
  interior `#18222a` with the scene environment mirrored over it, Fresnel on the true normal, the
  reflected ray's height choosing horizon to sky; depthWrite off at `RENDER_ORDER.vehicleGlass`.
  Measured on the screen, sRGB luma: noon top 117, mid 80, bottom 52 (term off 39-41 flat); 22:00
  top 26, bottom 9 (off 8). The gradient leans partly on an authored rise with pane height (world y
  2.0-3.2), not only on the reflection.
- Cost per tractor-trailer: net -18 colour and -6 shadow draws, about +4.9k triangles.
- `public/models/world/truck-cab-unit.glb` (52,720 B) and `truck-trailer-unit.glb` (51,576 B) stay on
  disk, in `public/models/asset-manifest.json` and in `modelLoader.ts`; they are no longer fetched at
  startup (`startupAssetPreload.ts`). The way back is HEAD's `OptimizedTruckBay.tsx` and those two
  preload lines.
Under D-031 a replacement ships only if it beats the original blind in both orders (D-064) or scores
8 of 10 from an independent judge. It ships on the first test and misses the second. Five passes
were read at the dock pose at noon, one judge per order, each scoring both lorries out of 10 as a
hero prop, and every pass beat HEAD in both orders:
- the shell above: 7 and 6 against 5 and 5;
- door mirrors on arms, a cab interior behind the glass (a box room traced in the glass shader,
  replacing the opaque backing), side glass, a banded trailer nose, bumper lamps and a 2048 x 512
  livery: 7 and 7 against 5 and 5;
- toned rims, arc guards and mudflaps, amber indicators and markers, reflector bowls: 6.5 and 6
  against 4.5 and 4.5;
- a strapped brushed tank, air-line coils, a second step, the fairing's back closed: 6 and 6.5
  against 4 and 4.5;
- dark rounded seats, a catwalk, bright step treads, a grab handle, the fairing's sides closed, pale
  lamp lenses: 6.5 and 6.5 against 4.5 and 4.5.
Read against each other, the fourth pass tied the third and the fifth beat the fourth in both orders
(6 against 5.5 twice). No pass reached 8: the score did not climb with the part count, and each pair
of judges named a different list. Still named after the fifth: no arch cut into the cab skirt, flat
satin paint with no clearcoat edge, a fairing that reads hollow from the side, lamps that do not
light, the gap behind the cab, tyres with no sidewall or tread. The grab handle, in chrome, read as
"a stray white line" down the door; it is now in the black trim and 0.55 m long, not read again.
Cab glass key `millos-truck-cab-glass-v5`. The passes after the shell cost 2 draws and about 4,300
triangles per truck. `startupAssetPreload.test.ts` asserted nothing about the two GLBs (it read
their paths from the wrong table) and now reads `GENERATED_ASSET_PATHS`.
Source: builder `forms`'s report (2026-12-09); tests `truckCabBody.test.ts` (new), `truckCab.test.ts`
and `truckCoplanarFaces.test.ts` (re-pointed at the shell, thresholds unchanged).

### D-131 · Windmill canvas per measured lattice, office dressing as a child component, forklift guard; farm fence irregularity deferred · [proposed] · 2026-12-09

- Windmill (`models/windmillDressing.ts`, `GeneratedWindmill.tsx`): canvas on all four sails, fitted
  per measured lattice, not on the nominal diagonals: the GLB rotor is asymmetric (lattices at 45.2,
  135, 222.75 and 317.75 degrees, the third 0.085 off the radial line), and cloth on the diagonals sat
  beside one lattice. A fantail behind the cap; tower render break-up masked to the plaster
  (`frmMillRender`, colour key `windmill_sails_v1_frm_render_v3`, depth key unchanged). Canvas
  `#d6ccb4`. These are additions to D-065's model (canvas over the lattice sails, a fantail, render
  break-up); whether they keep its identity under D-004 has not been judged.
- Office block (`exterior/apartmentDressing.ts`): the dressing (string courses, coping, plinth,
  surrounds, stair tower cladding, entrance, roof plant, framed windows) lives in a child component
  of 4 meshes per block, so `ApartmentFacade.test`'s pinned block bounds stay true. Glass
  (`frmOfficeGlass`, `millos-generated-apartment-facade-v6`): the window shader painted every daylit
  pane at least 40% flat sky; facing the camera a pane now shows its room at 70% under a 10% sky film,
  rising to 80% sky at grazing. The old 0.14 roughness anchor had matched nothing.
- Forklift (`models/forkliftGuardGeometry.ts`): overhead guard, C-channel mast and carriage hung
  through an inverse-matrix wrapper so they follow tilt and lift; the GLB roof is hidden; dimensions
  and footprint held (`FORKLIFT_TIER_FOOTPRINT_LIMITS`).
- Farm fence irregularity (lean, sag) is deferred: `farmFenceGeometry.test` pins posts and rails
  exactly (max y 1.05, foot 0.196, rails within 0.046), and that test was not the builder's to loosen.
None of these was read blind on its own; the first combined read (one order) picked the new offices
clearly.
Source: builder `forms`'s report (2026-12-09); tests `windmillDressing.test.ts`,
`apartmentDressing.test.ts`, `forkliftGuardGeometry` tests.

### D-132 · Foliage: leaf-hued crowns, low proxy shadow casters, binned ground cover, new planting · [proposed] · 2026-12-09

- Crowns are clustered leaf clouds (`scenery/leafCloud.ts`) with near and far LODs; shading in
  `foliageShading.ts` (`fol7`, `MILLOS_SUN_BACKLIT`, D-125): inner and lower crown darker (the shaded
  side about a quarter of the lit side), wrap, forward scatter, diffuse transmission, per-tree tone
  0.8-1.22 and hue hashed from the root. Both specular terms take the leaf's own hue (albedo over its
  largest channel), sky sheen x0.35, glint x0.6: grey-white sheen under energy-2 had frosted the
  crowns.
- Palettes (texture goldens): broadleaf `#3f5c20`-`#62802e` (was lime `#3f6b2a`-`#77a83f`), needle
  `#28421e`-`#3c5c28`, oak and pine bark grey-brown, birch capped at `#d6d6d1`. Noon patches sit just
  under the lead's bands: sunlit broadleaf (64, 83, 26), b/r 0.42 against 0.45-0.60, luma 75 against
  80-105; conifer g/r 1.30 against 1.35-1.50.
- Only a low crown casts. Every leaf cloud and pine spray is main-pass only; shadows come from the
  eight-card cage (32 triangles) drawn with `BROADLEAF_SHADOW_PROXY` (colour and depth write off)
  and the wind-synced alpha-tested depth material, so shade stays dappled and sways. Tree triangles
  fell from +209k to about +33k in `yard` and +281k to +43k in `lake`, under the 120k medium budget.
  Proxy shade reads a little lighter than the leaf cloud's.
- Ground cover (`exterior/GroundCover.tsx`): long grass, wildflowers, reeds and ferns placed by
  land's `groundCharacterAt` (D-133), tinted by `grassAlbedoAt`; 4 draws, 85 m reach, no shadow.
  Placements are binned once in 16 m bins with matrices and tints precomputed; `selectGroundCover`
  visits bins in reach and copies whole bins with one native `set`, with no per-frame allocation.
  It selects the same set as the old full scan on 24 poses x 4 kinds; reselection 0.15-0.25 ms.
- Planting (`exterior/floraPlanting.ts`): groves, copses, tree lines, fence belts, seven hedgerow
  oaks; `MAIN_EXTERIOR_TREES` 299 to about 400; wood over both tunnel hills; pines on the far lake
  shore; reed clumps that leave the jetty arc open. Existing trees keep position and grounding.
Shader edits after the last Metal run are unproven there.
Undo: `folCrown`, `folCrownForm`, `folWoods`, `folGroundCover` at 0.
Source: builder `flora`'s report (2026-12-09); tests `GroundCover.selection.test.ts`,
`floraPlanting.test.ts`.

### D-133 · Terrain: true albedo, a hue-free macro term on paving, one ground-character map, one yard paving tint · [proposed] · 2026-12-09

- Albedo is authored as the true colour at its real value (D-124): terrain grass sRGB (0.322, 0.398,
  0.212), `textures/grass.ts` base `#4f6333` and tip `#787a4a` (was `#546b4a` / `#878f63`; checked,
  not a compensation), concrete `#9a968d`, worn tarmac mean linear 0.095, white paint at most
  `#d6d6d1`. The grass "sun-warm gate" in `TerrainMaterial.tsx`, which multiplied sunlit grass by
  (1.85, 1.52, 0.56) and added yellow, is removed: it was the lime lawn (lake lawn (75, 110, 0) with
  blue clipped, now (82, 109, 43)).
- The macro tint's mean (0.97, 1.03, 0.81) multiplied concrete and roads as well as grass: it was the
  olive yard cast. Paved channels now take only a neutral brightness drift (`pavedMacro`); grass and
  earth keep the hued tint. Yard concrete reads (160, 151, 130), b/r 0.81, g/r 0.944, matching the
  truck-yard apron (0.82 / 0.948). `groundCharacter.test.ts` pins the paved factor as a scalar.
- Ground character (`terrain/groundCharacter.ts`): one 1024^2 bake over x, z in [-280, 280] of lush,
  kept, wear and parcels (169 Voronoi seeds 52 m apart; amenity, pasture, hay, rough, damp; margins
  drawn as an unmown strip). The shader and `flora` read the same bytes (`groundCharacterAt`,
  `grassAlbedoAt`), and any vegetation placement reads it rather than its own noise. It drives mown
  stripes, wear on the earth weight, grazing sheen (`terSheen`) and a blade-lean normal (`terBlade`,
  exported as `TER_BLADE` and `GRASS_BLADE_LEAN_GLSL`). Program key `terrain_v16_`; medium taps 5 to 6.
- One yard paving tint: `YARD_PAVING_TINT` (`terrainTypes.ts`) is `YARD_CONCRETE_GAIN` (2.41, 2.16,
  1.72), one colour object shared by the terrain's hardstanding and the truck yard over
  `yardTarmacColor`. Roads use the shared worn-asphalt map at gain (0.71, 0.68, 0.61).
- Tunnel hill (`scenery/Tunnel.tsx`), as the worktree holds it: material colour white (`#7ab846` multiplied the map to a
  near-black green), new vertex tints, and knolls, a saddle and crest notches that only lower the hill
  (crown, bore, footprint, toes and trees hold). It fails the lead's hue target: sunlit flank (98,
  107, 79), b/r 0.81 against 0.55-0.65. Render is about A x vertex + C with C about (0.096, 0.096,
  0.074) linear, an additive the albedo cannot steer; cause not found. An arm with roughness 1 and no
  roughness map (luma 103 to 90, g/r 1.05 to 1.14, b/r still 0.80) was not shipped:
  `Tunnel.test.ts` pins the map.
Kept (lead, 2026-12-09): the worktree's hill stays. `lake`, the camera that shows it, won the 17:15
blind read in both orders, and both judges set its wooded mound against HEAD's bald one. The hue
target is still missed (b/r 0.81) and the additive's cause is not found: a known weakness, not a
blocker.
Source: builder `land`'s report (2026-12-09); tests `terrainSurfaces.test.ts`, `grass.test.ts`,
`groundCharacter.test.ts`; texture goldens `grassColor`, `terrainGrass`.

### D-134 · Water v38: a low-sun mirror, a key-lit far bank, no metre-scale lattice, lamp reflections · [proposed] · 2026-12-09

The water material (`FactoryExterior.tsx`, `millos-unified-water-v36` to `-v38`, constants in
`src/utils/waterAppearance.ts`). v37 brought per-body optics, the glitter path, river riffle, the
canal mirror, the sky mirror by angle, wind lanes and shore wetting. v38 changes:
- Low-sun mirror (`watSkyMirror`), between 0.55 and 0.3 sun height: near-horizon reflections take
  the key's hue toward the sun (0.7) and dim away from it (0.55); the body falls to 0.25 and the
  mirrored sky to 0.45, as the lawn falls with the key.
- Key-lit far bank (`watBankEcho`): the echo is tint x (0.3 x illumination + 0.75 x sun colour); on
  a lake or pond at a low sun, rays rising below about 0.25 reflect the land behind, not the sky.
  That skyline is a fixed elevation round every radial body, not the real hill profile.
- Lattice breaker (`watLanes`): the metre-scale ripple trains read a coordinate warped by 4.5 m of
  value noise at 0.09 and 0.118 cycles per metre (no common period), and fade between 0.4 and 1.8 rad
  per pixel. The canal's regular cells at 17.25 are gone.
- Lamp reflections (`watGlint`) replace the canal's unconditional 14 m lantern ribbon: each of 13
  lamp lenses is a point the rippled mirror catches, Fresnel-weighted.
The water takes no envMap: its reflection is the dome-fed analytic sky, so it cannot stack with the
PMREM (`litEnvLevel` moved 0.0% of open-water pixels by more than 2 levels). Noon is unchanged (open
water luma 137.5 to 137.6). At 17.25 the whole lake reads 73.5 against sunlit lawn 75.0 and shaded
lawn 46.3. Also: `millos-lake-bed-caustics-v2` (faint caustics, wet silt under
water, `watBedWet`), the new `water-shore-wetness` family, a canal waterline stain mesh
(`POLYGON_OFFSET.moderate`). No draw calls added.
The first 17.25 read of the combined build called this water "charcoal", so a second low-sun term
followed (`watLowSun`, `WATER_SKY_MIRROR` in `waterAppearance.ts`, key now
`millos-unified-water-v41`): at a low sun the surface mirrors the dome by view angle and the body
keeps 0.6 of its own light. Three forms were read blind at 17.25 on `farm`, `lake`, `village` and
`water`, in both orders each time:
- the first (a mirror at every angle) against none: won `village` and `water`, tied the other two,
  and was "about a stop too bright", cyan under a near-neutral sky;
- the second (a mirror share falling with the view angle to 0.38 on ponds and 0.75 on the canal and
  rivers) against the first: an even split in both orders, ponds from above to the second ("jade"
  all the same), lake and canal to the first; against none it won `village` and tied the ponds;
- the third (the ramp widened to about 5-30 degrees, the pond floor 0.28, more zenith in the
  mirror, a body cooled toward its own luma times (0.86, 0.98, 1.10), the key's warmth kept to the
  sunward fan on ponds) against the second: won `farm`, `lake` and `water` in both orders; against
  the first: won all four cameras in both orders. It ships.
Held against every form by the judges, and open: nothing on or over the water reflects (boats,
bridge, docks, swans, lamp posts), no warm band or glint from a 7 degree sun, far-bank reflection
lobes with a hard edge, reflected cumulus the visible sky does not hold, the village fountain's
basin untouched and cyan, a green lean left in the ponds (g/r 1.17-1.2 under a sky at 1.03), a
pale waterline rim, and the canal close to its quay paving in value.
Source: builder `water`'s report (2026-12-09); tests `WaterSurface.test.tsx`, `waterCaustics.test.ts`,
`lakeShoreDetails.test.ts`.

### D-135 · Surfaces: the arris as close-up detail, vehicle grime as value noise, yard wear, KEEP CLEAR as road lettering · [proposed] · 2026-12-09

- Edge term (`matEdge`, `millos_world_surface_v17` in `src/utils/worldSurface.ts`): a rounded arris
  scoped by geometry, not by profile. A vertex flags itself a unit-box corner when every |coordinate|
  is 0.5, and a fragment takes the bevel only when all three vertices are corners of one face
  (`vSurfBox`), so cylinders, merged batches and non-unit boxes are untouched. Radius by profile
  (painted 10 mm, masonry and paving 20, metal 8, signage 4, vehicle none), at most a quarter of the
  smallest dimension; fades below about a pixel (`smoothstep(0.6, 1.6, r / fwidth(e))`). Kept on the
  lead's test: at walking height it changes 4.3% of the frame at a mean of 8.7 levels, continuous on
  every arris; from the judged poses about 0.1%, a first-person detail by design. A median-distance
  version had dotted bottom edges; a 1.5-4 px fade removed the edge with the dots and was reverted.
- Vehicle grime (`vehicleSurface.ts`, `millos_vehicle_surface_v3`, `matVehicleGrime`): the road film
  was one hash per hard 16 cm cell, a staircase on the trailer's lower side. It is now value noise
  (four corner hashes, smoothstep weight) on (x + z, y), with mean, height falloff and strengths
  unchanged. At the truck pose no step is left from the grime; the stepped reflective tape is geometry.
- Yard wear (`YardWearMarks.tsx`, `yardWear.ts`, `matYardWear`, +2 draws): polished lanes, tyre
  tracks, flour tracking at shipping, grain spill at receiving. Hardstanding wear in
  `concreteSlab.ts` (`matHardstanding`) and the coat finish (`matFinish`, chalk capped at linear 0.64)
  ride the same program.
- KEEP CLEAR (`TruckBay.tsx`) was the same red as its box but 0.4 m plain glyphs readable only from
  above. Now road lettering: 0.58 m, drawn out 1.5x along the approach, an 18 mm same-colour outline,
  centred, about 3.8 x 0.6 m inside the 4.5 x 1.5 m box.
- Tarmac: `PROCEDURAL_TEXTURES.tarmacColor` moves to worn asphalt (about 0.095 linear); the yard
  keeps the old map as `yardTarmacColor` with its own gain (D-133), rather than darkening a texture
  the terrain also multiplies. The brick recipe override `#8b4513` is removed. A sheet-roof rib
  finish was built as an owner opt-in and taken out again the same day: the profiled-sheet roofs the
  cameras see are single-material generated models (ribs would land on their walls too) and the
  roofs drawn in code are fallbacks, so nothing could call it (D-136: an unused candidate does not
  ship). The rib branch it would have used stays; the hall's deck liner and the farm furrows use it.
Source: builder `matter`'s report (2026-12-09); tests `worldSurface.test.ts`, `yardWear.test.ts`,
`tarmac.test.ts`, `concreteSlab.test.ts`; texture goldens `brickColor`, `tarmacColor`,
`yardTarmacColor`.

### D-136 · Every visual term is a named shared strength, switched on one page; a candidate that has not won its blind read is authored off · [proposed] · 2026-12-09

`src/runtime/visualTerms.ts`: `visualTerm(name)` returns one `{ value }` object per name, created at
1 (the authored look) and used by reference as the uniform, multiplied in so that 0 removes the term.
`window.__MILLOS_RUNTIME__.setVisualTerm(name, v)` changes it between two held frames with no
recompile or reload, and returns false for an unregistered name or a non-finite value, so a typo
cannot read as an inert term. `onVisualTerm` serves what a uniform cannot carry (an instance count, a
visibility). A diagnostic, never a quality setting: nothing persists a value and no preset reads one.
This generalises `measure:surfaces`'s single shared uniform (CLAUDE.md, "An absent term reads as
exactly 1.000") to every term by name. The proof run renders each scene with the term at 1 and at 0
on the same page and prints changedFraction, mean delta, a control that must read about 0, and draw
calls and triangles per term; a changedFraction of 0 is an inert term to fix, not explain. Define
switches (`litIndoorSky`, `litSunFacing`, `litNightPools`) recompile.
Some proof pages log `Startup shader preparation failed` ("Shader was disposed during preparation",
`StartupReadiness.tsx`). It was first put down to the define switches, then to any move between the
hall and the site; neither holds. What was reproduced: HEAD logs it with nothing flipped on one page
(`interior`, `overview`, `sifting`), and so does this tree on the same page. Nine pages of this pass
logged it, and every one visited `interior` and `sifting` as well as an exterior scene. Six later
pages that crossed through `milling` alone (three on each tree) were clean, as were pages that
stayed in the hall or stayed outside. The trigger and the material disposed are not pinned down.
From reading the file, unverified: a session opened by the slow-device path keeps the preparation
guard running, so a prepared program released later is reported as a startup failure. No term's
doing, present on HEAD; recorded as a finding, not fixed here.
The rule: a candidate that has not won its blind read in both orders (D-064) ships with its term
authored off at module scope (`<TERM>.value = 0`), code in place, so `setVisualTerm(name, 1)` shows
it and a later win needs one line. A late fix without its frame, its term-off frame and its numbers
ships the same way. Authored off at the close of this pass: `atmHills` and `atmHillFoot` (D-127),
`shdContact` (D-126) and `halGlassHorizon` (D-128). The grade candidate (D-137) was authored on
while its read was pending, against this rule; it tied and was removed.
Source: the lead's handbook for this pass (2026-12-09, section 7) and bulletin (12:56);
`src/runtime/__tests__/visualTerms.test.ts`.

### D-137 · The grade candidate `litGradeLift` (contrast 0.08 and saturation 0.10) tied its blind read and was removed · [proposed] · 2026-12-09

The candidate, as built: `COLOR_GRADE` in `src/constants/colorGrade.ts` held contrast 0.08 and
saturation 0.10 (the documented caps), against `COLOR_GRADE_BASE` 0.06 / 0.07; `gradeAtLift` blended
them by the term `litGradeLift` through the shared uniforms `GRADE_CONTRAST` and `GRADE_SATURATION`
(`DisplayBrightnessContrast.ts`, `DisplayHueSaturation.ts`), with no recompile. Measured at 17.25:
changedFraction 0.94-0.99, mean delta 1.1-1.3 levels; 2nd and 98th percentile luma, on (off): yard
26/126 (27/126), village 28/204 (30/202). Stock contrast clipped the night fill by exactly 1/255 at
0.06 and by 0 at 0.08. Contrast is a line through encoded 0.5, not an S curve, so the caps stop it
before shade reaches 20% without clipping whites; a true S belongs in the tone stage after the
hue-true toe, behind its own term.
Outcome (2026-12-09): read blind in both orders on the combined build at noon, 17.25 and 22:00,
the candidate tied all 18 scene verdicts; no judge could tell the arms apart. It did not win, so it
is gone: the grade is back at contrast 0.06 and saturation 0.07, and `COLOR_GRADE_BASE`,
`gradeAtLift`, `GRADE_CONTRAST`, `GRADE_SATURATION` and the term `litGradeLift` are removed.
`DisplayBrightnessContrast.ts` and `DisplayHueSaturation.ts` are byte-identical to their state
before the pass; `colorGrade.test.ts` has its earlier pin back and one new case (each effect owns
its own uniform). The finding stands for whoever tries again: a linear contrast through encoded 0.5
is capped before it can be seen, and a true S curve belongs in the tone stage behind its own term.
Source: builder `light`'s energy-2.2 and its removal note (2026-12-09); `colorGrade.test.ts`.

### D-138 · Open: the silo shells clip in red at 17.25 · [proposed] · 2026-12-09

Measured on `overview` at 17.25, pixels with any channel at 253 or above: 1.24% with the golden
exposure lift, 0.98% without, 1.61% under energy-1.1. `light` traced it to the silo shell's specular
lobe under the 5.1 key, one broad band per silo, not to the lift, and proposed a matte galvanised
roughness (about 0.5 or more) or a lower F0. The worktree holds a different candidate, in no
builder's report: `SILO_AUREOLE_KEY_RATIO` = 3.1 / 5.1 in `machineSurfaces.ts`, term
`mchAureoleKey`, which keeps the silos' sky aureole at the level it was tuned at under the 3.1 key;
its comment says a fifth of each drum's width clipped in red at 17.25, and `galvanisedSilo.test.ts`
ties it to `SUN_KEY_NOON`. The two diagnoses differ (specular lobe, aureole). Separately, `matter`
found bright vertical bands on the silo sheet through the glazing in `milling` at 17.25 that stay
with every surface term off: the low key across the cylinders.
Outcome (2026-12-09): both causes were real and the specular lobe was much the larger. On one page
(`overview`, 17.25, medium, 1280 x 720; share of the frame with red at 253 or above; HEAD 0.40%):
- the low-sun arm (D-140) on and no silo fix: 1.37% (0.95% with the arm off);
- the sky glow at its tuned level under the 5.1 key (`mchAureoleKey`) and no longer following the
  key's low-sun gain (`LOW_SUN_KEY_GAIN_APPLIED`, divided back out in the shader): 1.22%, of which
  the glow accounts for 0.09;
- a highlight shoulder on the galvanised parts (`SILO_SPEC_SHOULDER`, term `mchSpecShoulder`):
  0.24%, against 1.22% with the term flipped off on the same page; `farm` 0.05% against 0.29%.
  Above a knee of 0.5 the specular, direct and reflected together, is compressed as
  knee + 0.1 ln(1 + over / 0.1), half hue-true and half per channel, weighted by the key's low-sun
  gain: at noon the term moves 0.0002 of `overview`, the control's own level.
The band on each drum keeps a gradient and the drum its roundness. Cache key `machineWear_v11`.
Read blind, on against off (`overview`, `farm` and `yard` at 17.25), that shoulder won overview in
both orders and tied farm and yard, and one judge found the cone roofs' sun glints gone in `farm`
(red 237 to 246 down to 191 to 208, "dull grey cones"). Two answers failed on their frames: a knee
of 0.75 over every face left the drums clipped (1.14% against 1.30%), and a weight by the face's
tilt spared nothing, because those glints stand on the roof ribs' upright flanks along the cone's
silhouette. The shoulder now goes by height: full on the drum, gone over the last 0.3 m under the
wall top (`SILO_SEAM_FILTER.wallTop`, `SILO_SPEC_SHOULDER.roofFade`), so the roof and its ribs are
untouched. Measured: `overview` 0.24% on and 1.22% off; `farm` 0.06% on and 0.29% off; the band
across the cone roofs in `farm` identical with the term on and off (peak red 246).
Read blind again in that form: on won overview in both orders, farm split (one judge for the
rounded, unclipped edge on the front drum; one for the clipped side, finding the edge 35 levels
dimmer and chalky under the term), yard tied, and both judges found the cone roofs identical. It
ships, authored on. What the judges hold against it is a trade the display curve forces: by the
curve's own formula (`litHueTrueNeutral`) red reaches 250 at an exposed scene value of about 2 and
253 at about 4, so a band keeps a visible gradient only by sitting lower, paler and less orange than
the clipped one. The term also dims the sunlit ladder
strip in `yard` a few levels where nothing clipped.
Still open: sunlit white walls and sacks clip at this hour under the raised key (`village` 0.57% at
red 250 or above, 0.16% with the arm off); that is the display curve's short shoulder, not a
material's.
Source: builder `light`'s report and the lead's page measurements (2026-12-09);
`src/components/machines/machineSurfaces.ts`, `src/components/environment/keyLight.ts`,
`galvanisedSilo.test.ts`.

### D-139 · The truck bay's label gate holds no authored camera · [proposed] · 2026-12-09

The truck bay draws its lettering (TRUCK STAGING, KEEP CLEAR, the dock boards) only near a dock: it
was shown within 95 m of the nearer dock centre and dropped beyond 110 m, keeping its state between
the two. The overview camera stands 107.1 m away and `silos` 101.4 m, both inside that band, so the
yard's lettering was painted when the page opened on overview and missing when the camera arrived
from the village, the farm or the lake. HEAD has the defect. It made frames of one build disagree by
capture order, which confounded a blind read of the truck (KEEP CLEAR present in one frame only).
Found with a probe of the legend's mesh on two page loads: in the tree and visible when overview
came first, under a hidden ancestor when it came after `village`
(`__MILLOS_RUNTIME__.inspectObjects`, `visibleInTree`).
The band is now `YARD_LABEL_GATE` in `src/components/truckbay/dockYardDressingLayout.ts`: shown
within 110 m, dropped beyond 114 m. Overview and silos draw the lettering however they are reached,
as they always did on a direct load; `yard` (116.0 m), `water` (190.5 m) and `farm` (180.1 m) never
do, as before. `dockYardDressingLayout.test.ts` walks `SITE_LAYOUT.cameras` and fails if any
authored camera stands within 0.75 m of the band, so a camera moved into it is caught.
Proof on the combined build (2026-12-09): one page, `village` first and `overview` after it. The
TRUCK STAGING mesh at (-17.6, 75) reports `visible` and `inTree` both true, and the lettering is in
the frame; before the change the same order left it under a hidden ancestor.
Undo: set `visible` 95 and `hidden` 110.
Source: the lead's probe runs (2026-12-09, `legend-a`, `legend-b`); `TruckBay.tsx`,
`dockYardDressingLayout.test.ts`.

### D-140 · A low-sun arm for the last hour of daylight; the hall at night is lit in pools from its fittings and its roof by the floor · [proposed] · 2026-12-09

Two terms from builder `light`'s second wave, each read blind in both orders (D-064, D-136).

The low-sun arm (`litLowSun`). The blind read of the D-124 contract at 17.25 found golden hour
reading as mid-afternoon. Level ground takes a 7 degree sun at about 0.12 of its strength, so the
ground was lit by a fill still at 0.98 of noon, and an amber key with a blue-violet fill in near
equal parts made lilac paving (overview apron 112,104,111) with sun to shade at 1.4 to 2.2. Below
7 degrees of sun the arm:
- raises the key in its colour (`lowSunKeyGain` in `keyLight.ts`, x1.47 at 17.25), so a held frame
  shows it and every reader of colour x intensity follows;
- caps the sky fill at `LOW_SUN_FILL_LEVEL` of noon and turns its hue to `LOW_SUN_FILL_COLOUR`, the
  paler sky away from a low sun, with 0.7 of the ground bounce's orange taken back to neutral
  (`LOW_SUN_GROUND_NEUTRALISE`);
- keeps `LOW_SUN_EXPOSURE_SHARE` 0.52 of the golden exposure lift: +0.16 stop where it was +0.3.

It fades out between 7 and 25 degrees and is exactly zero at noon and at night. Four forms, each on
against off on one page over six scenes:
- first: fill 0.47, hue (0.62, 0.72, 1), key x1.6 (`LOW_SUN_KEY_GAIN` 0.72). Won farm, overview,
  shipping and village in both orders; lake and yard tied. Shade crushed where it fills the frame:
  lake lawn 6,15,5, with 11.7% of that frame under luma 12.
- second: fill 0.64, the ground bounce neutralised. Not read: the lake lawn stood at luma 19, with
  4.2% of the frame under luma 12.
- third: fill 0.72, key x1.47 (gain 0.56). Won farm, overview and shipping; village and yard tied;
  lost lake in both orders (shaded lawn luma 21 to 23 against 33 to 35).
- fourth: fill 0.92, hue (0.68, 0.77, 1). Won farm, overview, shipping, village and yard in both
  orders; lake split.

The fourth ships, authored on. With the shade back near the contract's level, what the arm changes
is the key, the fill's hue and the exposure. Measured on its page, on against off: sun to shade on
the overview apron 1.37 against 1.23 and on the shipping apron 1.57 against 1.35; lake shaded lawn
luma 28 against 33; yard lawn 32 against 37 and yard frame mean 73 against 79; `village` red at 250
or above 0.57% against 0.16%.
Held against it by its own judges: shade 10 to 15% darker, darkest on shaded grass (luma 28 to 36
where shaded paving stands near 70); shade nearly neutral (blue 5 to 8 over red on concrete); the
sunlit cream tower in `village` clips in red (255,198,147); paving sun to shade about 1.5 where a
7 degree sun would give 2 to 2.5; and, in both arms, a sky with no warm band toward the sun. The
silo highlight this arm raised is D-138.
Undo: author `litLowSun` off (D-136). The first form is its line above, with
`LOW_SUN_GROUND_NEUTRALISE` and its four-line `groundLum` block in `applyLowSunFill` removed and
the gain pin in `keyLight.test.ts` back at 1.6.

The hall at night and its roof (`litNightPools`, one define, `MILLOS_NIGHT_POOLS_OFF`). The night
read found the hall lit as one wash with a roof deck as bright as its floor: the bank's line
integral is uniform along a row, and the uplight with a 0.3 floor bounce lit the deck. The term
takes its night weight from the bank colour's own blue to red ratio, with no uniform, and is exactly
0 at the day colour. Under it:
- a receiver below the fitting plane takes the row's light times 1 + 0.45 cos(2 pi x / 14) on the
  real fitting grid, whose mean over a bay is 1;
- a receiver above the fitting plane takes no direct bank light, and the slab's bounce at
  `NIGHT_POOLS.bounce`.

By day the same define lifts the roof zone (`HALL_BOUNCE`): between 14 and 17 m a face that does not
look up at the deck goes 0.75 of the way back to the open fill. The noon hall read had found roof
steel at luma 0 to 8 where HEAD had none; the indoor sky floor of 0.3 (D-124) is a floor-level
figure. Reads, on against off on one page:
- noon roof zone: on won interior, milling and sifting in both orders; packing tied. Roof steel at
  luma 8 or less: `interior` 0.01% on and 7.69% off, `sifting` 0.00% on and 12.19% off.
- night, bounce 0.15: on won sifting and packing in both orders; interior and milling split;
  overview tied. The deck stood at display luma 17 against a floor at 73, and one judge lost the
  trusses in it.
- night, bounce 0.36: on won milling and packing in both orders; interior and sifting split;
  overview tied. Deck luma 28 in `interior`, 41 in `milling` and 27 in `sifting` (33, 60 and 35
  with the term off). This form ships.

Left open: dark roof steel above the fittings. The judge who chose off in `sifting` found the main
beam at 8,8,8 (44 with the term off, where the direct light reaches it). What that camera sees is
the beam's underside, which takes the same bounce as the deck on a far darker paint. Two answers
were built and withdrawn on their own frames, the code returned to the judged form:
- the slab's bounce by a face's form factor, (1 - n.up) / 2, for faces above the fittings: the beam
  patch moved from 8 to 10 while the liner's ribs lit up, the deck patch rose from 35 to 50 and its
  relief went flat;
- half of the row's direct light kept on upright faces above the fittings: the beam patch stayed at
  8 and the deck patch rose from 35 to 39.

The steel needs a paint that answers the bounce, or a term of its own; more light on everything up
there is the look the term was made to remove.

`FIXTURE_DAY_COLOR` is (2.3, 2.0, 1.55): at (1.36, 1.3, 1.2) the noon read took the nearest
`sifting` fitting for a grey slab, switched off.
Held against it: the pools are one pattern of one depth across the hall, with no falloff to the
walls and no pool that belongs to a fitting; fitting faces are flat clipped slabs; the floor is
warmer than its lamps (red to blue 1.57 against 1.35); white plansifter cabinets clip more under a
pool's peak (`interior`: 1,738 pixels at 250 or above against 409); the sifting platform stands 15%
dimmer in a trough; nothing darkens under the mezzanine.
Undo: author `litNightPools` off. The noon roof zone goes with it (one define), so keeping the noon
fix alone needs a define of its own.
Source: builder `light`'s second-wave report and the lead's page measurements and blind reads
(2026-12-09); `src/components/environment/SceneEnvironmentIBL.tsx`, `keyLight.ts`,
`InteriorLightRig.tsx`, `src/shaders/interiorLighting.ts`, `interiorLighting.test.ts`.

### D-141 · How this pass closed: it beats HEAD in every judged view and fails the fidelity rubric; what is open and what is Nell's to choose · [proposed] · 2026-12-10

The state D-124 to D-140 leave behind, measured on the frozen tree (148 files over b79d32c; one
build, main chunk `main-bzr6VVWp.js`, from the render box and from the Mac alike).

Against HEAD. Art captures at medium, 2560 x 1440: noon 13 scenes, 17.25 nine, 22:00 six. Ten blind
readers, five groups, both side orders (D-064): the frozen tree won 28 of 28 views in both orders,
15 of them at high confidence in both; the narrowest were `logistics-close` (medium, low) and
`forklift` (low, medium). What the readers still credit HEAD with: a warmer key an hour before
sunset (the frozen tree reads mid-afternoon there, and the hall is brighter at dusk than at noon);
the depth of the alpine skyline, which no longer shows through the hall's glazing; clearer glazing
at the dock; a teal pond with a readable shelf; finer silo corrugation; the legible sub-line on the
dock sign at night.

A first run of that comparison was void, and the rule it leaves: the HEAD frames were captured
again on a second render box, where HEAD's trees and hedges drew black. That box is Linux with
ANGLE on GL and Chrome 159.0.8154.58; the first box ran Chrome 158 and drew them green, as does the
Mac under Metal with Chrome 159.0.8154.59. The boxes differ in more than the browser, so the cause
is the second box, not shown to be the browser alone. The frozen tree's foliage is green on the
second box and on the Mac. Ten readers decided on that fault before a patch
comparison found it (village crown 34.6/59.5/7.3 in the first capture, 20.8/31.9/4.0 in the
second; lawn identical). The valid comparison uses HEAD's first captures. A baseline capture is
compared with an earlier capture of the same tree, one foliage patch and one ground patch, before
any read uses it: an empty diagnostics list says nothing about what was drawn.

Against the rubric. `visual-fidelity-judge` on the frozen tree's frames: FAIL. Lighting 7;
silhouette, surface, material response, composition, artefact freedom and style coherence 6 each.
Its ranking of what holds the build back: one satin sheen across unlike materials (bollards, kerbs,
the bin, interior pipes, tanks); backdrop fidelity (faceted hills, cone peaks, the flat-card city
through the glazing); the streaked structure at the right edge of `interior`; plain tanks; the
truck cab; empty apron and the castle behind the headhouse; a soft hall floor at close range;
uniform lawns and card reeds; a terrain seam in `lake`; hills that do not warm at dusk; drop rods
in `packing` that end in mid-air (unconfirmed); mast lights in `overview` and the forecourt canopy
unlit at night.

Causes checked by switching terms on one page, after two were first guessed and one guess was
wrong:
- the cross-shaped glint on the glazing bars from `interior` (frame 1705, 440; faint at noon,
  bright at night) is the finish term `matFinish`: the bar patch peaks at 230 with it and 89
  without. The same term is the likely owner of the judge's uniform sheen, and the first lever
  for a next pass (a sheen by material class);
- the streaks on the steel nearest the `interior` camera (the judge's blocking defect) are
  unresolved. At native pixels HEAD's frame shows the same faces with a faint, soft vertical
  grain; the frozen tree's are sharper and stronger. They stay with `matSurface`, `matFinish`,
  `shdFilter` and `shdBoxFit` off. `halShellForm`, which redraws those faces, was not ruled out;
- the softer sack print in `milling` is not owned by `matSurface`, `matFinish` or `matEdge`.

Gates on the frozen tree (render box): typecheck, lint, format, depth, shaders, agent typecheck,
agent manifest, build, reachability, assets and community exit 0; tests exit 0 (1,291 files and
9,917 tests passed; the three playtest instruments skipped, as `npm test` skips them; no full-suite
run of HEAD was kept to compare counts against).
`validate:bundle` exits 1: 209,893,725 bytes (200.170 MiB) against 209,715,200. HEAD stands at
209,668,641, so this pass adds 225,084 bytes, all of it script, where 46,559 were free. The
unreferenced `public/assets/horizon_silhouette.png` (476,396 bytes; unreferenced at HEAD too) would
bring the tree to 199.716 MiB when deleted (arithmetic: the gate was not re-run without it); a hook
stops an agent deleting it. Nell deleted it on 2026-12-10: rebuilt on the Mac, `validate:bundle`
reads 199.72 MiB, and the asset, reachability and typecheck gates still pass.
On the Mac: typecheck, build and reachability pass, and headless Metal pages are clean at medium,
high and low with every switched term acting. On tree, apron and sky patches of `overview`, the
frozen tree's frame from the render box and HEAD's first capture each agree with the same tree
drawn on the Mac to half a level.

Cost. The Mac's frame budget was not measured: the machine ran at a load of 100 to 300 on 10 cores
throughout (`npm run benchmark:runtime -- --quality=medium` on an idle machine is the check). On
the render box (T4, 1280 x 720, medium, GPU milliseconds a frame, three interleaved runs a tree):
overview 28.1 for HEAD and 34.8 frozen; milling 20.0 and 27.2; yard 19.5 and 27.4; village 9.5 and
11.2; water 34.7 and 39.6; shipping 27.3 and 28.6. The readings are noisy (4 to 15 timer samples
each; pair ratios from 0.86 to 1.83), and the first two pairs ran beside the test suite. The one
pair on an idle box reads 1.13, 1.08, 1.31, 0.99, 1.19 and 1.10 in that scene order. `yard` is up
1.3 to 1.5 times in all three pairs; the rest are within the noise but above 1 on average. A pass
that switched 18 terms one at a time on `yard` could not resolve any single term's cost: readings
of one unchanged setup ran from 17 to 30 ms.

Open defects of this pass, by where they show: no far mountains through the hall's glazing, and a
flat-topped hill edge through the mill door (`milling`, x 2350-2420, y 400-650); milky glazing at
the dock, dark side glazing at night; white tanks clip in `silos` (12.8% of the tank patch at 250
or above) and sack tops at the dock; silo panels read quilted and darker at oblique angles, with an
orange fringe on the ladder rails; a blue decal at the cab and trailer join; the dock sign's dark
sub-line unreadable at night; grey flat ponds, card reeds that hide a bench, ground-cover clumps
that read as debris in `water`; hills flat and blotchy, with a hard seam in `lake`; dark roof
steel above the night fittings (D-140); lamp pools merging into bands in `overview` at night. In
both trees: cyan sky reflections on pipes at night, thin rails and wires aliasing, the castle's
plinth, and the startup-readiness fault recorded under D-136.

Nell's to choose, none of it started: the orphan image (or the budget); the indoor sky default
(D-124); the low range or the alps (D-127), now that readers of the whole picture still credit the
alps with depth; and which of the rubric's items a next pass takes first.
Source: the lead's closing captures, gates and reads (2026-12-10; `f1-*` and `fin2-*`), the
fidelity verdict, and the term-switch pages `tg-dusk`, `tg-night`, `tg-noon`.

### D-142 · The second pass on D-141's open list: what was fixed, what was switched off after losing a blind read, and what is still open · [proposed] · 2026-12-11

Nell asked for everything D-141 left open to be fixed. Eight builders worked the fidelity judge's
list by owner (surface finish, light, hall, sky and hills, water and planting, plant, forms,
shadows); the lead integrated, read the result blind against the tree D-141 froze (`base3`), and
repaired or switched off whatever lost. 166 files over b79d32c; nothing committed.

How it was judged. The integrated tree and `base3` were rendered from the same build box at 39
views (noon, 17.25, 22:00; exterior and hall), 2560 x 1440. Blind readers took them in groups, both
side orders (D-064); a view the new tree lost in both orders had its cause isolated by switching
visual terms one at a time on one page, then was fixed or its term authored off (D-136), and the
view was rendered and read again. Four rounds. Unblinding is by file hash against the new frames:
a first unblinding of round three from the key's folder names was wrong and was redone.

Where the frozen tree stands against `base3`, last read of each view, both orders:
- New wins both orders: `overview` noon, `silos` noon, `silos` 17.25, `village` 22:00,
  `interior`, `milling` and `packing` 22:00; and from the first round, never lost since,
  `shipping`, `logistics-close` (one order low), `water`, `village`, `farm`, `tank-farm`, `lake` at
  noon; `overview`, `farm`, `lake`, `shipping`, `village` at 17.25; `overview`, `forecourt`,
  `shipping` at 22:00.
- Split or tied (a tie under D-064): `yard` at all three hours; `water` 17.25; `interior` and
  `milling` 17.25; every hall view at noon; `sifting` 22:00.
- New loses both orders: none.

Authored off or reduced after a read (each with a dated note at its declaration):
- `mchSiloZinc` 0: the lighter, cleaner zinc lost `silos` and `yard` at noon and 17.25.
- `litEnvSkyHue` 0.35: at 1 the silo rings and roof cones read saturated blue (ring b/r 1.16;
  1.07 now, `base3` 1.02).
- `litGlazing` 0 and `litHallDusk` 0: the first took the raking sun off the hall floor at 17.25,
  the second lifted the hall into a peach wash (frame 124.8/110.9/98.3 against 121.2/104.6/89.2
  off and `base3` 116.8/104.3/91.1).
- `litUplight` 0: village uplighters lost their pools on the grass.
- `atmFarmLights` 0: hard squares on open fields with no building under them.
- `watNightMirror` 0.5: at 1 the village canal fell to luma 9 at 22:00.
- `frmApronTrailers` 0 (new term): the parked trailer row on the west apron shaded the hall floor
  at 8.7 degrees of sun. The skip, pallets, drains and reader island stay.
- Already off by their builders: `matClassTone`, `shdBoxAlign`, `shdFrustumFit`, `watLampStreak`.

Fixed in place after a read: `matSheen` decided a material's class per texel of a mapped value and
drew a blocky pattern on the columns nearest the hall cameras; the class now comes from the
authored colour, roughness and metalness (program v23), and the night glint on the glazing bars
stays fixed (bar patch peak 92, was 115). Hedgerow trees stamped into the hill fields read as dark
ovals and are gone (`hedgeTrees` share 0). The forecourt canopy glow is 0.16, was 0.42. The glazing
mullions cast shadows again (`shdWireCast`), and a held frame redraws the sun shadow map every
time: before, a term that hides a caster read as no change on a held page.

Departures from earlier entries, each behind a term: `shdContact` on (supersedes D-126's hold);
`shdContactDirect` 0.35 on direct light (D-124 kept contact to fill); a fifth low-sun form of the
key (`litLowSun`; D-140's constants are its fallback).

Gates on the frozen tree. Mac: typecheck 0, lint 0, build 0, bundle 199.81 MiB (limit 200),
reachability pass, shader contracts valid (58 families, 54 keys), prettier clean on every changed
file, four scenes on Metal with a clean console. Pins moved on purpose: `terrain_v17_`,
`millos-floor-detail-v5`, three file digests in `riverbankHedgeGrounding.test.tsx`, six texture
fingerprints in `sceneTextureBake.test.ts`. On the Mac that test's `flourSackCloth.normal`
fingerprint differs from Linux (`ff917f4c43fb1bf5` against the pinned `36eecf5819f73586`); the pin
keeps the Linux value CI sees. The depth validator now names `ExteriorLighting.tsx` as a culling
exception (one instanced lamp-glow quad placed across the site). Every lamp pool sits at
`LAMP_POOL_HEIGHT`: a new test wanted it above the yard slab, an older one holds a caller's own
pool geometry to the same transform, and one height satisfies both.

Against the rubric. `visual-fidelity-judge` on the frozen tree's art captures (`c5art-*`, 28
scenes): FAIL, with no blocking defect. Silhouette, lighting, material response, composition and
artefact freedom 7; surface 6 (borderline) and style coherence 6. D-141's run scored lighting 7 and
the other six 6. What holds it at 6, in the judge's order: the distant city is a flat card beside
modelled trees and buildings (`packing` noon, `overview` and `interior` 17.25); the hall floor has
grain and joints but no wear (no tyre paths in the forklift lane, no build-up at plinths); the hill
fields are flat single-colour cells at midday; the lake rails turn to salmon bars at 17.25; small
props are unworn single-colour paint.

Still open, by the readers' and builders' own lists:
- The hall at dusk is a trade, not a win: the new tree has the warmer key, deeper shadows and
  steel that reads as steel; `base3` has the truer paint. Under `litLowSun` every saturated paint in
  the hall gains 25 to 36 of blue and safety yellow reads salmon (`milling` near barrier b/r 0.35
  against `base3` 0.26; 0.26 with the term off).
- A roof brace under the liner catches the low sun and reads as a lit rod; the mezzanine deck has
  cloud-sized blotches; the canopy soffit is dark at noon; pipes show cyan sky bands at night.
- Hill fields are flat pastel cells with uniform dark hedge lines; the near hill meets the hazed
  plain with a hard step; haze leans cyan.
- The pond's mud shelf is one width all round and its reeds are sparse.
- Silos: no bolt lines or spangle; yard stains repeat one per slab; yard mast lights light no
  ground; the trench drain ends in open slab.
- Frame time on the Mac is still not measured against `base3`; the pass adds about 41,000
  triangles of reeds and 44 draw calls of yard dressing.
- The comparison is against `base3`, not against HEAD: HEAD's foliage draws black on the present
  render box (D-141), so D-141's 28 of 28 is the last valid read against HEAD.
Source: the lead's pages `c1-*` to `c5-*`, `tg2-*` to `tg7-*`, reads `p2-*` to `p5-*`, the builders'
reports under `nuts-restore/reports/`, and the gates of 2026-12-11.

### D-143 · The town hall's front door is reached step-free: a turning space, a flush threshold, a push pad and a sign · [proposed] · 2026-12-12

Made under the owner's "Make this truly accessible please." (2026-12-12, with a picture of the
entrance); Nell's to confirm or reverse.
Measured before: the ramp itself met Approved Document M (D-101), but the door did not. The landing
in front of the door was 0.8 m deep, so no 1.5 m turning space; the route squeezed along it past the
apron's edge rail, which stood between the ramp and the door, with 1.31 m at the column base; the
door's threshold rail stood 42.5 mm proud and the mat 32 mm on top of the route; the ramp's foot met
the paving with a 20 mm lip and its landing was 1.25 m; the head hazard paving lay across the route;
the only sign by the door was the induction loop's; the steps had no handrails and no nosings.
Built: the apron runs to x +0.9, so a level 1.5 m circle sits on the door's axis at (0, 6.45), clear
of every rail, kerb, bollard, column, lamp and the privet; its edge guard moves to the steps' edge.
A threshold ramp at 1:12 meets the threshold rail's top across the left leaf (1.18 m clear, opening
inward, powered) with a push pad 0.9 m up on the east pier. A sign on the apron's front rail points
toward the street to the ramp's foot. The foot landing is 1.5 m and falls 18 mm to the paving at
1:83, and the ramp's solids stand on the paving. The steps beyond the apron (1.95 m wide, five
0.16 m risers at 0.36 m) gain dark nosings and handrails both sides, 0.9 m over the pitch line and
0.3 m past its foot; the hazard paving moves onto them. The mat is 4 mm and lies past the threshold
ramp; the boot scraper, which stood buried in the treads, moves beside the bottom step's cheek. The
flights and the outer rail are unchanged. Scale 1:1. No draw calls added: every new part merges into
an existing mesh.
Supersedes D-101's "Unfinished" line and D-062's 3.75 m steps (now 1.95 m beside the apron).
Unfinished: the civic lamp shadow bake still holds the old apron, its edge rail and the 1.25 m foot
landing; `civicLampShadows.test.ts` ("was baked with the town hall ramp…") fails until it is rebaked
(`docs/VISUAL_FIDELITY_LOOP.md`) and re-pinned. The door is the GLB's static pair: "powered" and
"inward" are recorded in `TOWN_HALL_ENTRANCE`, the push pad is a fitting, and nothing opens.
Nell's to settle: the apron's front guard now runs across the door's axis at the apron's open edge,
0.8 m above the square, so from the square a rail stands in front of the door, although the route
to the door from the ramp is open. A symmetric full-width terrace with the steps moved forward
would remove it and keep D-004's symmetry whole. A flush threshold rail in
`rebuild_village_architecture.py` and a rebuilt `townhall.glb` would remove the threshold ramp.
To reverse: `TOWN_HALL_ENTRANCE`, `TOWN_HALL_FRONT_STEPS` and `TOWN_HALL_RAMP.apron`
(`src/constants/accessibilityLayout.ts`). Tests: `townHallEntrance.test.ts`.

### D-144 · How the second pass closed: the fidelity rubric passes provisionally; geese, the canal corner, where first person starts and a rebaked lamp atlas; what is open · [proposed] · 2026-12-12

Closes the work D-142 opened and corrects it where it has gone stale. 204 files over b79d32c,
shipped at Nell's "Commit and push all files please and get everything live." (2026-12-12).

After D-142. Two more rounds on the judge's list, each addition behind a term (148 in all): the
distant town as modelled forms in place of a flat card (`atmCityTown`), dressing on the hill fields
(`atmHillDress`), wear on the hall floor and its paint (`halFloorWear`, `halPaintWear`), the hood
frames (`halHoodFrame`), wear on small props and the silo apron (`frmPropWear`,
`frmSiloApronWear`), spill from lit signs and a moon fill (`litSignSpill`, `litMoonFill`). The last
blind read (the tree of round four against `base3`, 34 views, both side orders, D-064): new wins
both orders 28, tied or split 6, `base3` wins both orders none. It predates round five's fixes.

Against the rubric. `visual-fidelity-judge` on the closing art captures (noon, 17.25 and 22:00; 28
scenes): PASS, provisional only because the rubric's HUD axis does not apply to art captures; no
blocking defect. Silhouette 7, surface 7, lighting 8, material response 7, composition 7, artefact
freedom 7, style coherence 7 (D-142's run: 7, 6, 7, 7, 7, 7, 6 and FAIL). Those frames predate the
four fixes below. What the judge still lists, in its order: the castle stands behind the elevator
tower in `overview` (a camera choice, Nell's); the near column in `interior` at 17.25 is mottled
salmon; the lake tunnel's bore is evenly lit; the tanks are plain at distance; the forklift is flat
orange; the lake mound's soil ends in a hard edge; a foreground tree at the lake is lit in two
halves; the hall reads as a glass box on an empty apron; a pale dust patch sits on R.M. 101; the
packers are primitive forms.

Made on 2026-12-12 at Nell's asking, each from a picture or a report:
- Geese. The white birds on the lake and the canal were a swan of 516 triangles; each is now a
  goose of 2,456 with a modelled body, neck and bill (`gooseGeometry.ts`), in the same draw calls,
  and honks when clicked as the ducks quack (`critterAudio.ts`, voice `goose`). The place keeps its
  name: the "SWAN LAKE TRAIL" fingerpost and the "SWAN LAKE · MILL SKYLINE" lectern are unchanged,
  Nell's to rename. The West Pond pair is built and not drawn (`SHOW_EXTENDED_WAYSIDES` is off).
- The town hall door: D-143.
- The canal's south-east corner. The front pond's gravel ring, a 14 m circle, ran 1.41 m into the
  canal's east wall and under its corner. Its west half is now an ellipse 11.1 m across at the
  pinch (`FRONT_POND_RING`), 1.45 m clear of the stone, and its east end meets the court path, so
  the ring is one loop. The canal gains a 0.4 m gravel footing along its east wall and south end,
  and its 3 m towpath, which the terrain drew over, shows for all 220 m (to undo: `depthWrite`
  false on the towpath). The freeboard stays 0.9 m and the coping has no overhang: two tests fix
  the water level and the end wall's 12 triangles. One assertion in `GroundAlignment.test.tsx`
  changed with the shape: the spur laps the ring by under 0.3 m, where the circle allowed 8 cm.
- Where first person starts. Pressing V was reported as a soft lock. It did not reproduce in
  headless Chrome through the loading cover, the tour, the AI panel, pause, the shortcuts sheet,
  rapid presses, pointer lock refused, lost or never settling, the ten presets, forklift driving,
  low and medium quality, reduced motion or a narrow window; a real Escape keypress and Safari were
  not covered. What a sweep of every camera position did find: 620 m² of camera positions over the
  castle started the walker in a walled yard of 183 m² with no way out, and three more started in a
  1 m pocket at (-100, 136). A start must now be able to walk 60 m away
  (`src/utils/firstPersonSpawn.ts`, shared by the desktop and phone controllers). The unit sweep is
  that fix's only proof: in a built page the orbit rig moved the probe's camera off the castle
  (asked for 246, -321; it stood at 156, -201).
- What the report most likely was, found late and not fixed here. In a built page on the render
  box (medium quality) V, the click that captures the mouse, walking and Escape all work, and then
  the page stops once, a few seconds after the click: 246 fragment shaders compile in one stretch,
  105 s there. 208 are lit shaders with the lamps on (3 point lights and no spot lights become 35
  and 27, D-030's other state) and 38 are unlit shaders compiled again under the new light count.
  The build before this pass does the same with 223 shaders in 61.5 s, so the stall is on the live
  site already and this pass makes it about 1.7 times longer there. A second and third entry in the
  same page compile nothing. The caller is D-030's prewarm (`gl.compile` of the whole scene in one
  task), 5.0 s after the readiness mark, and V is incidental: the box opens through "Open loaded
  scene (slow)" and reaches strict readiness only once the view is cheap to draw, which the far
  corner is, with or without first person. Held on the opening view the page never reached
  readiness and never stalled (240 s, a click, V and a capture click included).

The civic lamp shadows are rebaked for the new entrance, on the Linux render box
(`export-civic-casters.mjs` takes the platform's GPU arguments now). Two things came with it. The
lamp housings lost `castShadow` on 2026-12-07 (000e9229) and the exporter kept sun-shadow casters
only, so a first rebake dropped them: every garden uplight lit the ground under its own cup (16,384
rays a lamp went clear). The housings now carry `userData.civicOccluder` and the exporter honours
it. With them, 43,600 of 2,654,208 rays differ from the atlas of 2026-12-05, 10,893 of them at
`hall-front-east`, beside the new apron. And the baker row-filters the atlas's PNG: 1,543,508
bytes, was 2,466,883, with the same pixels as the unfiltered encoding of the same bake.

Corrections to D-142. The floor detail key is `millos-floor-detail-v6`. A lamp pool's height is
`LAMP_POOL_HEIGHT` 0.1 and its mesh stands at 0.045 with the difference in the shared disc's
vertices; "one height satisfies both" was wrong. New shader contracts:
`millos-atm-hill-country-v9` and `millos-hill-town-v2`. The `worldSurface.ts` digest in
`riverbankHedgeGrounding.test.tsx` moved again. `public/assets/horizon_silhouette.png`, which
nothing referenced, is deleted.

Gates of 2026-12-12, on the Linux render box. On the tree merged with origin/main (0d2221d0):
typecheck, lint, format, `validate:depth`, `validate:shaders`, the agent typecheck and manifest,
build, `validate:bundle`, `validate:reachability`, `validate:assets` and `validate:community` pass,
and so does the whole suite: 1,300 test files and 10,065 tests, with 3 files and 125 tests skipped.
Five files changed while that suite ran and reached the box about two thirds of the way through it
(this entry, the ground-cover pins, the baker's docstring, the atlas JSON's baker hash and
`CIVIC_SHADOW_ASSET_VERSION`). On the final tree the three pin suites (57 tests), typecheck and
format were run again and pass, and so does the deploy's own path: the `v0.40` build (208,702,917
bytes, 199.03 of 200 MiB), the bundle budget, `build:pages-staging` with the v0.30 archive and
`validate:releases` on the staged tree. The ground-cover pins in `floraPlanting.test.ts` hold the
values Linux computes, which is what CI runs; the Mac's differ, as its tree digest in the same file
does. CI's macOS UI acceptance job cannot run on the box.

Still open:
- Nell's: the `overview` camera (the castle behind the tower); the place name "Swan Lake"; D-143's
  guard rail across the door's axis and its static door.
- The canal's south end is not finished. The ring no longer runs under the corner, but the end
  still reads as a stone basin standing about a metre proud of the lawn: the 0.9 m freeboard, a
  coping with no overhang and no band at the water's edge are as they were.
- From the readers and the judge, beyond the list above: hedges read thin up close; a white sphere
  in the `packing` backdrop; cyan sky bands on pipes at night; a pale rectangle in
  `logistics-close`; yard stains that repeat one per slab; glows at `shipping` at night; the
  west-apron trailers stay off (`frmApronTrailers` 0).
- Frame time on the Mac is still not measured against `base3`: the machine ran at a load of 100 to
  390 from other work throughout.
- Startup compiles more. Before the cover lifts the built page compiled 309 fragment shaders where
  the build before this pass compiled 248, and spent 132 s in frames over 250 ms against 65 s: one
  pair, on the render box at medium quality, with the test suite running beside both. CI's macOS
  job presents the world in 94 s of its 240 s on the tree before this pass.
- The shader stall after first person starts (above).
- The comparison is against `base3`, not HEAD (D-142). The `base3` frames and the judge's verdict
  file were on scratch storage that a restart of the Mac cleared on 2026-12-12; the scores stand as
  recorded here.
Source: the lead's captures `c6-*` to `c11-*`, the read `p9`, the builders' reports of 2026-12-12
and the gates of the same day.

### D-145 · A played page compiles the lamp prewarm a few shaders at a time, not in one task · [proposed] · 2026-12-12

Supersedes one clause of D-030, a `[Nell]` entry, for a played page, so it is Nell's to ratify:
"the other state is compiled once, in one synchronous task". The rest of D-030 stands: lamps are
lights only while lit, and their other state is compiled ahead of dusk, starting five seconds
after readiness. A benchmark page keeps the one task.
Closes D-144's open item "the shader stall after first person starts".

Why. Nell reported that pressing V soft-locked the page. It did not reproduce, and D-144 names
two candidates. One, a first-person start inside a walled yard, D-144 fixed. The other, which
D-144 thought the likelier, is this prewarm: it compiled every lit shader again in one task (246
fragment shaders at medium, 208 of them with the lamps on), and the page drew nothing until it
ended. On the render box that is one frame of 92 s. On the Mac it is not measured: D-030's own
figure for this compile is about a second (950 to 1,150 ms), and the Mac ran at a load of 30 to
390 from other work all day, which stretches a second. V was incidental; whatever the player
did five seconds after the world was ready met a stopped page. Whether the report is cured is
Nell's to say after trying it.

What changed (`src/components/exterior/lampPrewarm.ts`, called from `ExteriorLampDriver`).
- Slices. The prewarm keeps one object for each material, geometry and kind of mesh and hands
  three a slice of them at a time. A slice ends at 4 new programs or 8 ms. The next waits for an
  idle moment and for the last slice's programs to report ready, for at most 4 s.
- A stand-in scene. Three numbers every change of a scene's light counts, and a lit material
  whose number is stale is sent back for its program. Compiled for the drawn scene, each slice
  would make the next frame look up a program for every lit material; compiled for an empty
  scene that is handed the drawn scene's lights, fog and environment, only the slice's own
  materials go back.
- The shadow pass last. Three keys the shadow pass's depth materials on the light counts too,
  and no slice can reach them. Three draws a frame's shadows before it counts the frame's lights,
  so one empty compile for the drawn scene leaves the lamps' other counts standing for the next
  shadow pass, which compiles them (three programs at medium). D-030's one task did this by
  accident.
- If the lamps really come on while it runs it stops, and what is left compiles in that frame,
  as all of it did before D-030. If a lamp mounts while it runs it starts again. An error is
  logged and dusk compiles instead.
- A benchmark page (`?benchmark=1`) keeps D-030's one task, through the same code with no
  bounds and no wait: nobody is playing it, and its frame sample has always begun after that
  task (below).

Measured on the render box at medium quality from the far orbit pose, one session, nothing
running beside it:
- Before: one frame of 92.3 s in a played page and 92.0 s in a benchmark page.
- After, a played page: worst frame 1.32 s (1.22 s in the run before). 11 frames over 1 s and
  151 over 250 ms, which sum to 80.4 s. First to last lamps-on shader: 186 s. The worst frame
  there with no prewarm running is 0.37 s.
- After, a benchmark page: one frame of 92.1 s, as before.
- V pressed over the forecourt while the slices run, and again after they end, on one played
  page: the first-person prompt after 3.2 s and 2.7 s; 2.5 s of W walks 4.9 m and 6.9 m; 118
  frames in 14.4 s and 169 in 12.6 s, 11 and 6 of them over 250 ms. The worst frame both times
  is the one that enters first person, 2.6 s and 2.5 s. Twelve lamps-on shaders compiled during
  the first. First person was left cleanly both times.
- At Low a benchmark page compiles 232 shaders, 197 with the lamps on, in one frame of 79.2 s,
  and none when its 36 lamps come on (a frame of 0.35 s); Low has no shadow pass. The played
  page asked for Low came up with medium's counts, so the slices are not measured at Low.
- The lamps coming on afterwards compile no shader. In a benchmark page that moment is two
  frames of 0.68 and 0.73 s before the change and one of 0.63 s after. With the slices, it was
  measured on the build before the benchmark page went back to one task: no shader, frames of
  0.53 and 0.57 s, after a prewarm whose worst frame was 1.22 s.
- Programs when it ends: 553 played and 560 benchmark before, 559 and 554 after. The build is
  208,704,608 bytes of 209,715,200.
A slow frame on the box is one program's compile (0.37 s each there: 92 s over 246), which a
slice cannot divide. The work is the same; it now takes about three minutes there instead of a
minute and a half of nothing, so a dusk inside that window compiles the remainder in one frame.

Two versions measured on the way, same box and pose:
- Every slice compiled for the drawn scene (four runs): worst frame 1.27 to 1.53 s, 140 to 144
  frames over 250 ms summing 78.5 to 85.1 s, no shader at lamps-on. The same as the stand-in
  there, where one program's compile hides the look-ups.
- The stand-in without the shadow pass (two runs): three unlit shaders compiled in the second
  frame after the lamps came on, each with the source of a shader first compiled at startup.

Who else leaned on the one task. `src`, `scripts` and the workflows were searched for the lamp
instrument, the prewarm flag and waits after readiness. One did: the benchmark
(`scripts/run-performance-benchmark.mjs`) opens a page for each scene, warms up 5 s, waits for
the scene graph to settle and then samples frames. The one task was always over before the
sample; slices fall inside it. Measured on the box on one build, the `moon` scene: 18.0 FPS with
a 1% low of 1.0 where the scene holds 60.1 and 49.4. So a benchmark page keeps the one task, and
the script and everything that reads its samples are as they were: on the final build the
unchanged script reads 60.1 FPS and 47.9 there, its motion checks passing. The build before the
change was not run through the script. The script's verdict line reads FAIL on the box in every
arm: on the final build the p95 frame is 17.9 ms against a budget of 16.7, and which other
checks failed was not read. Not adopted: having the script's settle wait for the slices to end.
It gave the 60.1 FPS, but on the box it began the sample 153 s later, at another point in the
trucks' round, and one motion check changed its verdict with it. Captures compare pixels and no
frame is drawn inside a slice; CI's macOS job measures up to the world's presentation, before
the prewarm starts.

Not measured: a fast GPU, the Mac included. That is where slicing could be worse than the one
hitch it replaces: a second or so of nothing becomes some tens of frames that each carry a
slice, 8 ms of this thread plus what the GPU makes of it. The stand-in scene is there for that
case and its effect on it is unmeasured. D-030's figures for the lamps-on frame (67 ms on Low,
83 ms on Medium) were not taken again.

Working if, in a played page, the worst frame while the prewarm runs is one slice and never the
whole compile, and no shader compiles when the lamps come on after it (`lampPrewarm.test.ts`,
10 tests). In a browser the lamp instrument, `window.__MILLOS_LAMPS__`, exists on a benchmark
page only, which runs the one task: a played page's slices are read from its frames.
Source: Nell's "Pressing V to go fpv seemed to create a softlock please check." (2026-12-12); the
lead's probes of the same day.

### D-146 · CI gives tests room for a slow runner · [proposed] · 2026-12-12

Pull request 77's first two CI runs failed with nothing wrong in the code under test. The first
was cut off: test shard 3 reached its 20-minute limit (it took 18m41s on main the same day, and
files fall into shards by a hash of their path). The second landed on runners about 1.6 times
slower (one shard's tests: 593 s, then 949 s) and seven tests in three files timed out, five at
the 10 s default after 10.1 to 11.2 s and two at 60 s after 71 s.

- The test-shard job limit is 30 minutes, was 20 (`.github/workflows/ci.yml`). Shard 3 has since
  taken 17m22s and 21m32s.
- The default test limit is 30 s when `CI` is set and stays 10 s on a desk (`vitest.config.ts`).
  It guards against a hung test; about thirty tests take 6 to 10 s on an ordinary runner.
- The woodland sightline test in `OptimizedSkySystem.test.ts` took 83 s of its 60. It now casts
  its rays at the triangles within their reach only, which is exact, with a control ray that must
  be stopped: 2 s. The two bake tests in `hillCountry.test.ts` have 60 s; the tree-seating tests
  in `valleyRelief.test.ts` and the kerb-crossing test in `perimeterKerbLayout.test.ts` (59 s of
  its 60) have 180 s.

No assertion changed. Each is one line to undo. Working if a red CI run names a real failure.

The third run passed whole. Its macOS job presented the world in 138.5 s of its 240 s limit,
against 94 s on the tree before this pass (D-144): one run each, on runners that differ by 1.6
times. The fourth, on D-145's commit, passed whole too, at 164.6 s. That limit is a budget, not
a guard against a hang, and was left alone; the longer startup is D-144's open item "Startup
compiles more", and a runner 1.6 times slower than the fourth's would pass the limit.
Source: CI runs 49026378942, 49030823309, 49033419969 and 49044098552 on the pull request.

### D-147 · Sustained poor shifts and recovery · [proposed] · 2026-12-16

Nell authorised retuning to meet D-118's 25-point target while keeping the
test and the distinction between attentive and skilled play. The rule chosen
here applies to every mill: three consecutive graded shifts below C cost one
point from the shift-grade subtotal, up to three points in all. A C or better
breaks the streak and restores one point if any are outstanding. The subtotal
cannot fall below zero. The score tab shows how many sound shifts remain.
Existing grade history supplies the calculation; completed scores stay filed.

Working if the unchanged Chronicle gates pass and skilled play still leads.
On the real tick, seeds 101 through 108, the probe's upper medians for idle,
attentive and skilled were 4, 31, 36 short and 1, 26, 40 full. The gaps rose
from 24 to 27 and 22 to 25. Only idle scores moved. All 48 runs matched
their earlier shift rows, trial results, eras and marks.
