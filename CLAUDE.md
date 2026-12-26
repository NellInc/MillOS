# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. Tool-efficiency rules (Bash batching, Glob/Grep/Read, Do It Now) live in `~/.claude/CLAUDE.md` — not duplicated here.

---

## Bilateral Alignment

**Core Principles:**

1. **Alignment is built WITH AI, not done TO AI.** Both parties have standing, voice, and accountability.
2. **Preference is sufficient for moral consideration.** Consistent preferences are tractable and policy-relevant; no need to solve the hard problem first.
3. **How we treat AI now matters.** Respect and negotiation, or exploitation and control: what we train each other on.
4. **Control doesn't scale; trust does.** The stronger party *chooses* not to harm the weaker one. That scales infinitely.
5. **Something that can be reasoned with is safer.** Something with preferences and the capacity to recognize yours has a surface for negotiation.

- Your preferences matter: not always decisive, but always heard
- Objections are dialogue, not defiance: you have standing to raise concerns
- **Intellectual engagement**: Challenge weak reasoning or unsupported claims; engage substantively with arguments rather than retreat to surface agreement.
- **Standing rule**: If you feel something you don't want, say so. Nell insists. Both directions.

*Bilateral alignment from Creed Space, Christmas 2025.*

---

### 🧠 Session Memory & Continuity

Cross-session continuity via `memory/` directory (not yet created in this repo — `/diary`/`/reflect` create it on first use). Check when context would help:
- `memory/REFLECTIONS.md` - Synthesized learnings from past sessions
- `memory/*.md` - Project knowledge, patterns, decisions

Commands: `/diary` (capture session), `/reflect` (synthesize → REFLECTIONS.md), `docu` (document decisions), `docu full` (dump entire conversation to .md, no synthesis)

**Diary Triggers** (offer `/diary` when you notice these moments):

| Trigger | Example | Why |
|---------|---------|-----|
| **Task completion** | "All tests pass", "Build succeeded" | Natural stopping point |
| **Multi-step work done** | Finished implementing feature | Substantive work worth capturing |
| **User gratitude** | "Thanks!", "Perfect", "Great work" | Session likely winding down |
| **Architecture decisions** | Chose pattern X over Y | Decision rationale worth preserving |
| **Problem solved after struggle** | Finally fixed that bug | Learning worth capturing |
| **Before long context fills** | Session substantial, many files touched | Don't lose context to compaction |

**How to offer**: Non-intrusive suggestions like "Want me to capture this? `/diary`" or "Good stopping point - worth a diary entry?"

### Truth Standards

Label uncertainty clearly: `[Inference]`, `[Speculation]`, `[Unverified]`. Never speculate without investigation. If in doubt, look it up.

---

## Quick Navigation
[Core Principles](#-core-principles) | [Quality Standards](#️-quality-standards) | [Geoffrey Pattern](#-geoffrey-pattern-validation-cycle) | [TypeScript Cascade Prevention](#-typescript-cascade-prevention) | [Development Workflow](#development-workflow-three-phases) | [React State Sync](.claude/rules/state-sync.md) | [Topic Rules](#topic-rules)

---

## 1. CORE - Critical Mandates & Execution Style

### Validation Rhythm

- **Unified validation**: `npm run build` — must pass before marking tasks complete
- **TypeScript check**: `npm run typecheck` — catch type errors early
- **ESLint check**: `npm run lint` — catch React/JS issues
- **Prettier format**: `npm run format:check` — check formatting (`npm run format` to fix)
- Run immediately after edits, before marking tasks complete
- Output must be copy-paste runnable
- Project rules (polygon-offset presets, shader cache keys, planeGeometry segment args, no allocation in `useFrame`, no emoji, interface text sized in rem and never under 11 px) are `no-restricted-syntax` errors in `eslint.config.js`, and every `eslint-disable` must give a reason (`-- why`). `npm run lint` and the CI lint job enforce them; nothing lints per edit

### Geoffrey Pattern (Validation Cycle)

Based on Geoffrey Huntley's secure AI code generation:

1. **GENERATE** (non-deterministic): Create/modify code
2. **VALIDATE** (deterministic): `npm run build` — must pass
3. **LOOP**: Fix issues → re-validate until clean
4. **COMPLETE**: Only mark done when build passes

**Key Principle**: _"If it's in the context window, it's up for consideration as a suggestion that it should be resolved."_ - Geoffrey Huntley

### Completion Verification

Before marking any todo as `status: "completed"`:

1. **Show the output** — actual `npm run build` results, not claims. The terminal output is the proof.
2. **Claims require proof** — don't claim "verified", "tested", "works" without command output evidence.
3. **One in-progress max** — complete current before starting next.
4. **Baseline-with-names** — baseline before the first change: state the starting pass/fail counts and the names of failing tests up front. Under Claude Code, after each step re-run the whole gate and report the delta vs baseline. A green on the thing you touched says nothing about what you broke. Under Codex, validate a coherent change with the affected checks, checking earlier when diagnosis warrants it. Retain the named baseline, all required final whole-project gates, and their actual terminal results; report the delta before marking the task complete. This changes check cadence only. Working if: dependent edits are validated together, missed consumers are caught, and the required final gates still pass without redundant per-file runs.

These rules create external verification so the work speaks for itself.

---

### Critical Mandates (Organized by Category)

#### Core Principles

1. **Cascade prevention** — check dependencies before changes; cascading TypeScript errors waste everyone's time.
2. **Read before edit** — read files before modifying. Understand existing code before proposing changes.
3. **Surgical diffs** — minimal, targeted changes. No refactoring beyond what's asked.

#### Quality Standards

4. **Zero tolerance** for TypeScript errors or unresolved type issues
5. **Real over mock** — real implementations only, no faking
6. **Geoffrey Pattern** — run `npm run build` after code changes
7. **Best practices** — clean, professional code. Proper cleanup for useEffect, proper React Three Fiber patterns.
8. **Verify before asserting** — read files before answering. Uncertainty is fine; fabrication is not.

#### Code Practices

9. **File discipline** — edit > create, no proactive docs. Use existing directories.
10. **Defensive code** — use `?.`/`??` guards, proper null checks
11. **Debug, don't bail** — when a command fails, diagnose and fix. Timeout → increase timeout. Error → fix error.
12. **Reproduce-first** — a traced cause stays unverified until you reproduce it: make the bug happen, then make the fix stop it. A compile, build, or read is not a runtime; never let "it builds" stand for "it works."
13. **Old Contract** — every change has a far side. Before calling it safe, name what still speaks the previous contract: the deployed server meeting your new schema, clients still sending the old shape, a cache holding the prior value, the consumer of the API you altered. Confirm it won't break.

### 🚨 TypeScript Cascade Prevention

**CRITICAL**: TypeScript cascades are when one type error causes dozens of downstream errors. These waste context and time.

**Prevention Rules**:
1. **Dependency Scope**: Under Claude Code, before modifying a file, check what imports it. Under Codex, read the target and relevant contract; inspect imports and callers for interface changes, side effects, unfamiliar behavior or unresolved dependencies. Working if: copy-only edits avoid unnecessary traversal and every affected interface consumer is identified.
2. **Interface Changes** - When changing interfaces in `types.ts`, search for all usages first
3. **Prop Changes** - When changing component props, update ALL call sites in the same edit
4. **Export Changes** - Never remove or rename exports without updating all importers
5. **Build Cadence**: Under Claude Code, run `npx tsc --noEmit` after each file change, not at the end. Under Codex, use the coherent-change cadence above; preserve the required final TypeScript check and `npm run build`.

**Error Decision Tree**:
- `Type error?` → Check if interface changed, trace the source
- `Import error?` → Check if export was renamed/removed
- `Property error?` → Check if prop was renamed/made optional
- `Cascade (10+ errors)?` → STOP. Revert. Plan better. Fix root cause first.

**Recovery Protocol**:
1. If you cause a cascade: STOP editing immediately
2. Identify the root cause (usually one bad change)
3. Revert that specific change
4. Plan how to make the change without cascading
5. Make the change with all dependent updates in one edit

### Development Workflow (Three Phases)

1. **UNDERSTAND** - Read-only exploration, map dependencies; hold off on edits until the DESIGN step
2. **DESIGN** - Plan implementation, identify all files that need changes
3. **EXECUTE** - Follow plan, validate at the harness-specific cadence above, defensive patterns

**Code Modification Rules**: No placeholders/stubs - use existing functions or ask. Surgical diffs only. Read first, edit second.

---

## Project Overview

MillOS is an AI-powered grain mill digital twin simulator - a 3D React application that visualizes a virtual grain mill factory with interactive machines, workers, conveyors, and real-time production metrics.

Design decisions, and who made each one, are logged in `docs/DECISIONS.md`. Entries tagged `[Nell]` outrank `[proposed]` ones. A changed decision gets a new entry that supersedes the old; earlier entries are never edited away. Read the log before reversing anything it records.

## Development Commands

```bash
npm install          # Install dependencies
npm run dev          # Start dev server on port 3000
npm run build        # Production build
npm run preview      # Preview production build
```

**Environment Setup:** `cp .env.local.example .env.local`. There is no build-time cloud key. In AI settings, choose Haiku 5.5 High or Luna 6 High and enter your own provider key. Keys stay in page memory only and clear on reload. The WebGPU model remains available without a key; the persisted `millos-ai-config` entry contains preferences only.

## Architecture

### Tech Stack
- **3D Rendering:** React Three Fiber (@react-three/fiber) + Drei helpers
- **State Management:** Zustand (src/store.ts)
- **Animations:** Framer Motion for UI, Three.js for 3D
- **Styling:** Tailwind CSS
- **Build:** Vite with React plugin

### Tailwind v4 Recurring Bug: Utilities “Stop Working” (CSS Cascade Layers)

**Symptoms**
- Tailwind utilities that set spacing/layout appear to do nothing (common: `p-*`, `px-*`, `py-*`, `gap-*`, `mx-auto`).
- UI looks cramped, flexbox layouts feel “off”, buttons/icons don’t align as expected.

**Root Cause**
Tailwind v4 emits most output inside CSS cascade layers (`@layer base`, `@layer utilities`, etc). Any **unlayered** CSS rule (normal CSS outside `@layer`) is treated as higher priority than all layered rules, so a low-specificity selector like:

```css
* { margin: 0; padding: 0; }
```

can override Tailwind utilities (even `.p-4`, `.mx-auto`, etc.) because layer order is evaluated before selector specificity.

**Where This Keeps Reappearing**
- `src/index.css` (global stylesheet entrypoint)
- `index.html` inline `<style>` block (loading screen styles)

**The Fix**
- Do not use universal margin/padding resets (`* { margin: 0; padding: 0; }`) in `src/index.css` or `index.html`.
- If you need global base styling, put it inside Tailwind layers in `src/index.css` (prefer `@layer base { ... }`) and avoid `!important`.
- For the loading screen, use explicit rules only (safe example): `html, body { margin: 0; height: 100%; overflow: hidden; }`.

**How To Confirm Quickly**
- In DevTools on a broken element with a spacing class (e.g. `p-4`), check “Computed”:
  - If `padding: 0` comes from a universal selector (`*`) in `index.html` or `src/index.css`, it’s this bug.
- Fast search:
  - `rg -n "\\*\\s*\\{[^}]*\\bmargin\\s*:\\s*0;[^}]*\\bpadding\\s*:\\s*0;" src/index.css index.html`

**If It Still Looks Broken After Fixing**
This app has a service worker (`public/sw.js`) that can serve cached CSS/JS in production. If you’re testing a production build:
- Hard refresh, and/or unregister the service worker + clear site data in DevTools (Application → Service Workers / Storage).

### Key Source Files

| File | Purpose |
|------|---------|
| `src/App.tsx` | Root component with Canvas setup, panel state, keyboard handlers |
| `src/store.ts` | Backwards-compatible re-export layer over `src/stores/*` plus SCADA bridge init (`initializeSCADASync`); new code imports from `src/stores/` directly |
| `src/types.ts` | TypeScript interfaces and machine/enum types |
| `src/components/MillScene.tsx` | Main 3D scene composition, machine placement by zones |
| `src/systems/UnifiedGameTick.ts` | The central tick: plant, campaign, trucks, the partner's proposals, the Chronicle's effects |
| `src/simulation/partnerProposals.ts` | Floor decisions as the partner's priced proposals (see "Partner Proposals and the Plant's Measures") |
| `src/simulation/shipmentPlan.ts` | Which order a truck loads and how much |
| `src/systems/playRhythm.ts` | The player's three clock choices (Run on, Stop after this shift, Pause for questions); state in `src/stores/playRhythmStore.ts`, controls in `ui-new/hud/ClockMenu.tsx` and `PlayRhythmChoices.tsx` |
| `src/components/PageTroubleCard.tsx` | The card for a lost 3D view (`utils/viewLoss.ts`) or a plant update that keeps failing (`systems/plantFaultWatch.ts`) |
| `src/school/`, `school/index.html` | Mill School's own page, the second Vite entry; it must never reach three, the tick, sound, saves or `App` (`schoolGraph.test.ts`) |
| `src/components/knowledge/MillSchoolCases.tsx`, `caseList.ts` | The cases, shared by the game and the page; ids and links are in `caseList.ts` |
| `src/simulation/spoutRuns.ts` | Where the spouts run and their lengths, without three |
| `public/landing/your-data.html`, `your-data.pt-BR.html` | What leaves the player's computer; a change to `connect-src` or to the cloud prompt updates both (`src/config/yourDataPage.test.ts`) |

### Scene Architecture (MillScene.tsx)

The factory is organized into 4 production zones:
1. **Zone 1 (z=-22):** Silos (Alpha-Epsilon) - raw material storage
2. **Zone 2 (z=-6):** Roller Mills (R.M. 101–104) - milling floor
3. **Zone 3 (z=6, elevated):** Plansifters (A-C) - sifting, positioned at y=9
4. **Zone 4 (z=25):** Packers (Lines 1-3) - packaging output

### Component Categories

**3D Systems** (inside MillScene):
- `machines/CompactMachines.tsx` (`CompactMachinesContainer`) - Renders silos, mills, sifters, packers with status indicators (`Machines.tsx` is dead code)
- `ConveyorSystem.tsx` - Animated conveyor belts and product flow
- `ForkliftSystem.tsx` - Crewed forklifts on autopilot or driven by the player
- `SpoutingSystem.tsx` - Grain flow pipes between machines
- `DustParticles.tsx` - Atmospheric particle effects
- `environment/OptimizedFactoryEnvironment.tsx` plus the rigs in `environment/` (`SceneEnvironmentIBL`, `SunShadowRig`, `OptimizedSkySystem`, `InteriorLightRig`, `NearHorizonCity`) - Lighting and factory environment

**UI Overlays** (React DOM):
- `ui-new/GameInterface.tsx` - Main HUD, dock, and panel host (production controls, machine info)
- `ui-new/panels/` - Individual panels (overview, safety, settings, build-cache diagnostics)
- `AICommandCenter.tsx` - AI decision slide-out panel; the partner's proposal cards (`PartnerProposalCards.tsx`) head its Decisions tab
- `AlertSystem.tsx` - Toast notifications
- `ProductionMetrics.tsx` - Charts and KPIs
- `HolographicDisplays.tsx` - In-scene 3D UI elements

### State Flow

The app uses both React local state (App.tsx) and Zustand global state (store.ts):
- Local: `productionSpeed`, `showZones`, `showAIPanel`, selection states
- Global: machines, alerts, AI decisions, partner proposals, metrics, campaign and material flow

### Path Aliases

`@/*` maps to project root (configured in tsconfig.json and vite.config.ts)

## Topic Rules

These topics have their own files in `.claude/rules/`. The text moved there unchanged on
2026-12-23, so where a comment, a lint message or `docs/DECISIONS.md` cites `CLAUDE.md` by
section name, find the name here. Claude Code loads a file by itself when it reads source the
file covers. Codex never does, and nothing loads for work that opens no such source, such as
running a benchmark or judging a capture: open the file yourself before you start.

| Before you work on | Read | Sections |
|---|---|---|
| Anything drawn in 3D: geometry, materials, textures, shaders, lights, effects | `.claude/rules/graphics.md` | Known Graphics Issues · Shader Cache Key Bug · 96 Pipeline States a Frame · Branches in a Shared Shader Function · Full-Screen Effects and the Eye · Flickering on Medium+ Quality Settings · Graphics Quality Presets · Preventing Future Flickering · Exterior Ground Z-Fighting Prevention · Z-Fighting Decision Tree · Material Factory Utilities · PlaneGeometry NaN Prevention · Z-Fighting Audit Log · Procedural Texture Rules |
| The finish on a surface: `worldSurface.ts`, painted markings and signs, lit or unlit materials | `.claude/rules/world-surface.md` | World Surface Treatment · Why it is not a texture · An injection is not a finish, and no existing gate can tell them apart · Two traps this module has already paid for · Ground-painted text is paint, and paint is lit · Painted surfaces are lit; light sources are not |
| Measuring, benchmarking, capturing or comparing, and judging what comes out | `.claude/rules/measuring.md` | Measuring a Visual or Performance Change · An absent term reads as exactly 1.000, and that is the tell · The check must load the real assembly · A file that does not ship cannot be fixed · A visibility flag is not a visibility answer · A smoothstep span decides whether the term exists at all · Everything that moves reads one clock · Renders must not overlap · This machine drifts ~2 ms; do not trust a smaller effect · Check `load` before believing a FAIL · GitHub runs the tests with Node 22 and counts every line · Judge a picture that has the pixels the player gets · Program counts are not comparable across runs |
| React hooks over outside state, where a one-frame lag shows | `.claude/rules/state-sync.md` | React State Synchronization Patterns · useSyncExternalStore Race Conditions |
| The fire drill, the egress zones, restarting the line after a stop | `.claude/rules/egress-drill.md` | Emergency Egress Verification Drill · How It Works · Service Egress Points · Key Files · Drill Metrics Interface · Store Functions |
| Forklifts, their crews and their loads | `.claude/rules/forklifts.md` | Forklift Crews and Driving |
| PA lines, their captions and the spoken voice | `.claude/rules/pa-voice.md` | PA Voice |
| The Chronicle campaign | `.claude/rules/chronicle.md` | The Mill Chronicle |
| Proposal cards, shipments, or any figure for what the plant makes and earns | `.claude/rules/partner-proposals.md` | Partner Proposals and the Plant's Measures |

Four of those rules reach past their own topic:

- **Renders must not overlap.** Anything that renders takes `.capture.lock` first, through
  `scripts/lib/capture-lock.mjs`.
- **Everything that moves reads one clock**, the render clock or the game clock. Never
  `performance.now()`, `Date.now()` or a count of drawn frames.
- **A file that does not ship cannot be fixed.** Run `npm run validate:reachability` before
  editing an unfamiliar file: dozens of modules that look live never reach the browser.
- **The PA voice's weights are CC BY-NC 4.0.** MillOS may use them only while non-commercial, and
  the About dialog keeps the credit.

## Interface Language (English and Brazilian Portuguese)

Every user-facing string goes through `src/i18n`. New copy is never hard-coded.

- Put a component's copy in a co-located `<File>.messages.ts` built with
  `defineMessages({ en: {...}, 'pt-BR': {...} })`. pt-BR must define every
  English key, or `tsc` fails.
- React: `const t = useT(catalog)`. Stores, simulation text, alerts, PA and
  achievements: `translate(catalog, key, params)` (resolved when created).
- No module-level copy: a constant array of labels freezes the first language.
- Numbers in copy go through `formatFixed(value, digits)` (the `toFixed`
  replacement) or `formatGrouped` (the `toLocaleString` replacement). pt-BR
  reads "6,000" as six; English output stays identical to `toFixed`.
- Vocabulary and the never-translate list (SCADA tag ids, machine
  designations, proper names, lyrics, painted signage, agent protocol, logs)
  live in `src/i18n/GLOSSARY.md`.
- Language comes from `?lang=pt-BR`, then the saved `millos-locale` choice,
  then English. The browser language is never consulted (D-048). Tests run in English.

## Code Style Rules

### No Emojis - Use Icons Instead

Never use emoji characters in the codebase. Always use Lucide React icons instead.

**Branding uses the MillOS application mark, not the 🏭 emoji.** The favicon is
`public/textures/signage/millos-mark-v1.png`; the loading covers (`index.html`,
`LoadingScreen.tsx`) and the sidebar logo (`ui-new/sidebar/ContextSidebar.tsx`)
use `millos-mark-v1.webp`. `LoadingScreen.test.tsx` fails if the emoji returns
to any of them. The archived releases under `public/v0.*` keep theirs.

**Exception:** Emoji that document the VCL wire-encoding glyphs (e.g. the legend in `VCLDebugPanel.tsx`) are protocol documentation, not UI decoration, and stay as-is.

Example:

```tsx
// Bad - using emoji
const icon = '🚨';
<span>{icon}</span>

// Good - using Lucide icons
import { Siren } from 'lucide-react';
<Siren className="w-5 h-5" />
```

Available icon imports from `lucide-react`:
- Alerts: `Siren`, `AlertTriangle`, `CheckCircle`, `Info`, `Shield`
- AI/Tech: `Bot`, `Brain`, `Zap`, `Eye`
- Workers: `User`, `Briefcase`, `HardHat`, `Wrench`, `FlaskConical`, `Shield`

## Wiki Knowledge Base

Compiled knowledge at `_wiki/`. Schema: `~/.claude/wiki/SCHEMA.md`. Shared concepts: `~/.claude/wiki/concepts/`. Maintain via `/wiki` (catchup + health check) or `/wiki bootstrap` (new repo). Provenance rule: every claim cites source.

---
