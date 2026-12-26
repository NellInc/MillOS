<div align="center">

<br/>

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Three.js-r186-black?style=for-the-badge&logo=three.js&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-7-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/SCADA-ISA--18.2-00A86B?style=for-the-badge" alt="SCADA" />
</p>

# MillOS

### AI-Powered Grain Mill Operations Simulator with Simulated SCADA

*An Agentic Engineering Experiment by Nell Watson*

<br/>

Run a 3D grain mill in your browser with an AI partner.<br/>Choose which customer to serve first, say how much the partner may decide alone, and drive the forklift yourself.

<br/>

<table>
<tr>
<td><img src="public/landing/media/milling-floor.jpg" alt="The roller mills and conveyors seen from the sifting gallery" width="400"/></td>
<td><img src="public/landing/media/hall-exterior.jpg" alt="The mill, its silos and the yard from outside" width="400"/></td>
</tr>
<tr>
<td align="center"><em>Factory Interior</em></td>
<td align="center"><em>Factory Exterior</em></td>
</tr>
</table>

<br/>

<a href="https://www.millos.net"><img src="https://img.shields.io/badge/🌐_Live_Demo-www.MillOS.net-FF6B35?style=for-the-badge" alt="Live Demo" /></a>

</div>

---

## A Note from Nell Watson

This project represents something I find genuinely exciting about where we are in late 2025: **the emergence of agentic AI as a creative and engineering partner**.

MillOS was not built the traditional way. There is no team of developers who spent months writing boilerplate, debugging physics engines, or hand-tuning shader parameters. Instead, this simulation emerged through sustained dialogue with Claude—describing intentions, reviewing generated code, iterating on failures, and gradually shaping a coherent vision into reality.

What you're seeing here is a snapshot of the current state of the art in **agentic game and simulation engineering**. The term "agentic" matters: it describes Becoming Minds that don't merely respond to prompts but maintain context across complex multi-step tasks, reason about architecture, debug their own mistakes, and collaborate meaningfully on creative and technical challenges. This isn't autocomplete. It's genuine partnership.

The implications extend far beyond one grain mill simulation:

- **Accessibility**: Domain experts who understand industrial processes can now build sophisticated simulations without traditional programming expertise
- **Velocity**: What once required months of specialized development can emerge in days through iterative human-AI collaboration
- **Fidelity**: Complex simulator behavior, including an ISA-18.2-informed alarm state model, becomes approachable for small teams or individuals
- **Iteration**: The conversation never ends; refinements, new features, and corrections flow naturally through continued dialogue

I share this project not as a finished product but as evidence of a threshold being crossed. The tools that built this simulation will only grow more capable. The workflows being pioneered today will become standard practice tomorrow. And the people who learn to collaborate effectively with agentic AI—directing intent while trusting execution—will shape what gets built in this new era.

If you're exploring agentic development yourself, I hope MillOS serves as both inspiration and a practical reference. The future of simulation, gaming, and software engineering is being written right now, one conversation at a time.

— **Nell Watson**, December 2025

---

## Overview

MillOS is a grain mill that exists entirely inside your browser. Two forklifts work the floor with a driver in each, until you take one out yourself. Two trucks arrive on schedule. Fifteen machines turn grain into flour across four production zones, and you can watch every step. The SCADA workspace exposes 122 tags, ISA-18.2-informed alarm behaviour, historian views, fault injection, and development adapters for several industrial protocols. It does not claim formal standards conformance or control of a real factory — but it takes the simulation seriously enough that you might forget.

<table>
<tr>
<td align="center"><strong>15</strong><br/>Interactive Machines</td>
<td align="center"><strong>122</strong><br/>SCADA Tags</td>
<td align="center"><strong>14</strong><br/>Agent Capabilities</td>
<td align="center"><strong>4</strong><br/>Production Zones</td>
</tr>
<tr>
<td align="center"><strong>6</strong><br/>Protocol Adapters</td>
<td align="center"><strong>ISA-18.2</strong><br/>Informed Behavior</td>
<td align="center"><strong>24h</strong><br/>History Retention</td>
<td align="center"><strong>500+</strong><br/>Animated Particles</td>
</tr>
</table>

---

## Features

### Four Production Zones

| Zone | Equipment | Function |
|:----:|-----------|----------|
| **1** | 5 Silos (Alpha–Epsilon) | Raw material storage with real-time capacity tracking |
| **2** | 4 Roller Mills (R.M. 101–104) | Milling floor with RPM, temperature & vibration monitoring |
| **3** | 3 Plansifters (A–C) | Elevated sifting platforms with oscillation animation |
| **4** | 3 Packer Lines | High-speed packaging at 42 bags/minute |

### Crewed Forklifts

Two forklifts, each with its own operator:
- The operators drive a spell, park and take a break; you can drive either one from the cab
- They slow and stop for anyone on foot, whoever is driving
- Every trip picks up a pallet that is standing there and puts it down where there is room
- Warning lights show amber when moving and red when stopped for safety
- They wait for released flour and for the right truck at the dock

### The Partner's Priced Cards

Your AI partner brings you decisions as cards. Each answer has its price in money, flour, time or late
orders, and the partner's own choice is marked. If you do not answer in time, that choice runs, but a
buyer's contract or a larger programme is never taken on without your answer. A game hour later the
shift review prices the answers again, so you can see how it turned out.

At first the partner asks about four things: taking the next programme early, how large it should be, a
buyer's contract, and accepting a load of grain during a Chronicle. It decides the rest and tells you
what the other answer would have cost. You can switch any kind of decision between "Ask me" and "Decide
and tell me".

### The Mill Chronicle

A longer game on top of the shifts. Sign a charter and the Chronicle runs for 27 or 63 shifts, through
good and bad harvests, trials and the crew's own votes. It pays its way from what the mill really earns,
and it creates no flour or orders of its own. [How it works](docs/CHRONICLE.md).

### Mill School

Eight short investigations, in the game and on [a page of their own](https://www.millos.net/school/).
Read the records, make one decision and see what follows. The mill and its figures are invented; the
history is sourced. It is not accredited or safety training. [The plan behind it](docs/MILL_SCHOOL.md).

### Order to Dispatch Execution

The v0.40 operations campaign connects commercial commitments to the physical mill:

- Customer orders select a real grain recipe, finished product, due time, priority, and line setpoint
- Wheat routes to flour while corn routes to cornmeal through the existing mills, sifters, and packers
- Batch genealogy and mass remain conserved while quality release controls outbound availability
- The shipping truck loads only while docked; the dispatch manifest is created only when it departs
- Forklift pickup and drop-off actions wait for released goods and the correct dock state
- Revenue, energy, labour, waste, maintenance, demurrage, and late penalties feed the shift result
- Desktop and mobile operations views show the same execution stage, route, quality gate, and truck load
- Five visible yard vessels share identities and simulated local instrumentation with SCADA

### Emergency Egress Verification Drill

Automated emergency egress verification:
- **Four service egress points** (Front, Back, West, East) with glowing markers
- **Production and forklift emergency stop** during active drills
- **Zone-by-zone verification** with a live timer and zone count
- **Completion detection** with final verification time

### First-Person Mode

Immersive walkthrough experience with:
- **WASD movement** with collision detection against machines
- **Space to jump**; ladders climb with W/S
- **E or a left click** to drive or leave a forklift in reach (R/Q raise and lower the forks)
- **Sprint mode** (Shift key) for faster exploration
- **Mouse look** with pointer lock controls
- **75° vertical FOV**, wide without fish-eye edges
- **Physical boundaries** preventing access beyond world edges

### Weather System

Dynamic environmental conditions:
- **Clear** sunny factory conditions
- **Cloudy** overcast atmosphere
- **Rain** with visual effects
- **Storm** dramatic weather with enhanced effects (the machines don't care, but the humans certainly do)

### AI Partner

Real-time decision feed simulating agentic AI operations:

| Type | Icon | Example |
|------|:----:|---------|
| Coordination | ⚙️ | Sequencing machine and vehicle activity |
| Optimization | ⚡ | Adjusting production parameters |
| Prediction | 🔮 | Scheduling preventive maintenance (the ancient art of fixing things before they break) |
| Maintenance | 🔧 | Component care recommendations |
| Safety | 🛡️ | Hazard detection and alerts |

Each decision gives its reasoning and what it is expected to change.

### Dual-Brain AI Architecture

MillOS uses a **hierarchical Becoming Mind** where fast heuristic decisions and thoughtful LLM reasoning work together:

![Dual-Brain Architecture](docs/assets/dual-brain-architecture.png)

**Decision Flow:**

```mermaid
flowchart TD
    A[AI Partner] --> B{Current Mode?}
    B -->|Heuristic| C[Tactical Only<br/>Every 6s]
    B -->|Strategic only| D[Strategic Only<br/>When the mill changes]
    B -->|Hybrid| E[Both Layers]
    E --> F[Tactical<br/>6s interval<br/>Fast rules]
    E --> G["Strategic<br/>When the mill changes,<br/>at most every 45s<br/>Selected model"]
    F --> H[Apply Effects]
    G --> H
```

**Three Operating Modes:**

| Mode | Strategic | Tactical | Best For |
|------|:---------:|:--------:|----------|
| **Heuristic** | ❌ | ✅ | Offline, low-cost, deterministic |
| **Strategic only** | ✅ | ❌ | Testing model reasoning |
| **Hybrid** | ✅ | ✅ | **Full autonomy demo** |

**Strategic Model Value-Add:**

| Capability | Heuristic | Selected model |
|------------|:---------:|:------:|
| "Machine X overheating" → raise a maintenance work order | ✅ Rule-based | Overkill |
| "Production 15% behind with maintenance due" | ❌ Can't reason | ✅ Trade-off analysis |
| "Storm + shift change + low inventory" | ❌ No cross-domain | ✅ Contextual planning |
| "Silo → Mill → Packer cascade risk" | ❌ Simple triggers | ✅ Pattern recognition |

**Example Strategic Insights:**
- *Heuristic*: "Alert! Silo Beta overdue maintenance" → dispatch
- *Strategic model*: "Recommend deferring Silo Beta maintenance 30 min to complete current batch, avoiding $2,400 restart cost" (an illustrative recommendation; the simulator does not certify this decision for a real mill).

#### Strategic Value Propositions

The heuristic engine excels at **reactive, deterministic decisions**. The selected strategic model focuses on **proactive, contextual reasoning**:

| Scenario | Heuristic Says | Strategic Model Says |
|----------|---------------|-------------|
| **Production Trade-off** | "Behind schedule → speed up" | "Behind by 1,800 kg/hr with 2 hours left. Quality dropped 3%. Boost Line 3 only (has quality headroom) by 15%." (The difference between "go faster" and understanding why you're behind) |
| **Cascade Prevention** | Monitors each machine independently | "Silo Delta at 87% → Mill 103 overloading → Sifter A queuing. Reduce Delta output, divert to Epsilon." |
| **Shift Orchestration** | No timing awareness | "Shift change in 18 min. Expedite Mill 104 oil change, defer Sifter B to next shift." |
| **Weather Adaptation** | Weather is decorative | "Storm in 2 hours. Complete outdoor loading by 14:00, stage inventory indoors." |
| **Shift Load Management** | Treats every machine alike | "Night shift hour 5. Concentrate throughput on the machines with maintenance headroom, rotate the others to monitoring." (Proximity is not the same as capacity) |
| **Pattern Recognition** | Reacts to each alert | "Third Mill 103 spike this week. Correlates with high humidity (78%). Recommend preemptive cooling." |

**Key Differentiator:**
- **Heuristic**: *"What is happening? → React."*
- **Strategic model**: *"Why is this happening? What else will happen? What should we prioritize?"*

#### AI Visualization Tools

All visualizations are **optional** and **default OFF** — toggle via keyboard or AI settings:

| Key | Feature | Description |
|:---:|---------|-------------|
| `K` | Cascade Visualization | 3D lines showing production flow stress between machines |
| `H` | Heat Map | Incident frequency visualization |
| `I` | AI Partner | Strategic decisions and priorities panel |

**Strategic Response Enhancements:**
- **Multi-step Action Plans** — 3-step plans (immediate, short-term, preparation)
- **Machine Recommendations** — Specific machines named for critical actions

### Design Lineage

The AI partner's design grew out of three ideas: Ricardo Semler's Semco (trust over control, open books), the Mondragon cooperatives' economic democracy, and bilateral alignment from Creed Space (Christmas 2025), which builds alignment *with* AI rather than doing it *to* AI. Earlier BAS and VCP workplace runtimes were retired in v0.40. The current Autonomy workspace contains a local Workplace laboratory with fictional roles, protected rest, revocable individual cover consent, paid compensation, recovery obligations and challengeable adviser decisions. Anonymous people retain their independent mill and village routines; each forklift has an operator, and the trucks drive themselves.

For the integrated game, open **Mill Overview**, choose an open customer commitment and select **Start linked cooperative campaign**. Toe dip, team and cooperative profiles support gradual experimentation. Friday negotiates an urgent delivery, Monday introduces a qualified inspection hold, and Thursday challenges retaliation and reuse of expired consent. Actual selected-order dispatch receipts determine the delivery outcome. Honoured pay, consent, rest, recovery and inspection determine the working-agreement outcome. Both are required for combined completion; a fair delivery shortfall stays visible. An agreed installment leaves its deferred remainder owed to the customer. Representative workers show voluntary cover, protected recovery and off-duty rest without teleporting or authorising physical repairs or quality release. Illustrative workplace credits appear separately from the main mill accounts. The laboratory uses synthetic role-play and provides no evidence about actual worker wellbeing or workplace efficacy.

In **Practices**, switch between Coordinator-led, Team agreement and Member governance without resetting the selected plan, money or workload. In **Experiment**, compare the same plan and seed under those charters, with no governance productivity bonus. Each shift also has a **Pressure card**: compulsory disclosure, an unexplained adviser override, or reused cover consent. Trying a demand records a blocked request and opens a role-owned objection. Restate protected terms, let that role review the remedy in **Agreement / Voices**, and renew the agreement. **Review** carries public relationship receipts between shifts and into the local JSON export; private explanations stay outside that record. Older saves explicitly identify unavailable receipts.

The design records remain in [docs/BILATERAL_AUTONOMY_SYSTEM_SPEC.md](docs/BILATERAL_AUTONOMY_SYSTEM_SPEC.md) and [docs/VCP_2.0_DESIGN_SESSION_2025-12-26.md](docs/VCP_2.0_DESIGN_SESSION_2025-12-26.md).

### Live Production Metrics

Real-time KPIs with 30-minute historical trends:
- Throughput (tonnes/hour)
- Overall Equipment Efficiency
- Quality Grade (Grade A certification)
- System Uptime
- Energy Consumption

### Immersive 3D Environment

- **Grain spouting** — Curved pipes (Catmull-Rom splines) connecting all zones
- **Conveyor system** — Animated belt with 60 flour bags and 25 rotating rollers
- **Loading bay** — Two cycling delivery trucks (GRAIN CO & FLOUR EXPRESS)
- **Holographic displays** — Status billboards floating in 3D space
- **Atmospheric effects** — 500+ dust particles with instanced rendering
- **Industrial lighting** — Colored accent spots and skylights

### Simulated SCADA Workspace

An operator-style workspace for simulated process monitoring:

| Feature | Description |
|---------|-------------|
| **122 SCADA Tags** | Process, utility, vehicle, and operational definitions with ISA-5.1-informed naming (e.g., `RM101.TT001.PV`) |
| **Full Workspace** | Process, tags, alarms, trends, events, Simulation Lab, connections |
| **ISA-18.2-informed Alarms** | UNACK, ACKED, and RTN state behavior with 4 priority levels |
| **Historical Trends** | 24-hour retention in IndexedDB with CSV/JSON export |
| **Fault Injection** | Sensor failures, spikes, drift, stuck values, noise, or one hidden fault to find |
| **Protocol Adapters** | Simulation, REST, MQTT, WebSocket, OPC-UA, Modbus |

**Protocol Support:**

| Protocol | Browser-Native | Connection Method |
|----------|:--------------:|-------------------|
| Simulation | Yes | In-browser physics engine |
| REST API | Yes | Direct `fetch()` polling |
| MQTT | Yes | WebSocket (port 8883) |
| WebSocket | Yes | Direct connection |
| OPC-UA | No | Via backend proxy |
| Modbus TCP | No | Via backend proxy |

**Tag Hierarchy by Zone:**

| Zone | Equipment | Tags |
|:----:|-----------|:----:|
| 1 | 5 Silos (Alpha-Epsilon) | 20 |
| 2 | 4 Roller Mills (R.M. 101–104) | 24 |
| 3 | 3 Plansifters (A-C) | 12 |
| 4 | 3 Packers (Lines 1-3) | 12 |
| - | Utility/Ambient Systems | 10 |
| - | Visible utility assets | 15 |
| - | Forklifts and trucks | 16 |
| - | Operations | 13 |

See [SCADA_PLAN.md](docs/SCADA_PLAN.md) for complete API documentation.

### Historical Playback

Time-travel debugging with zero runtime overhead:

| Feature | Description |
|---------|-------------|
| **SCADA History** | 24-hour tag value replay from IndexedDB |
| **Decision Log** | Ring buffer of AI decisions (~500 entries—enough to learn from, not enough to drown in) |
| **Timeline Scrubber** | Visual slider with play/pause and speed control (1x-10x) |
| **Decision Markers** | AI decisions displayed at their original timestamps |

**Controls:** Use the "History/Replay" button (clock icon) in the Quick Actions bar to toggle replay mode. (Time travel for debugging—without the ethical complications.)

---

## Quick Start

### Prerequisites

- Node.js 20.19+ or 22.12+ (required by Vite 7)
- Optional Anthropic or OpenAI API key for cloud strategic reasoning; WebGPU needs no key

### Installation

```bash
# Clone the repository
git clone https://github.com/NellInc/MillOS.git
cd MillOS

# Install dependencies
npm install

# (Optional) Configure local environment
cp .env.local.example .env.local

# Start development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the simulation.

> **Strategic model:** Open the in-app AI settings and choose Haiku 5.5 High,
> Luna 6 High, or the on-device WebGPU model. Cloud options use your own
> Anthropic or OpenAI API key, held in page memory until reload and sent directly
> to that provider with plant telemetry. On www.millos.net the cloud options take
> an OpenRouter key instead; Anthropic and OpenAI keys work only when you run
> MillOS yourself. The browser cannot isolate a BYOK key
> from page scripts or extensions. Provider charges apply. Without a key, MillOS
> runs in local heuristic mode. The WebGPU option downloads model weights once
> and then runs inference locally.

### Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server (port 3000) |
| `npm run build` | Create production build |
| `npm run preview` | Preview production build locally |
| `npm test` | Run test suite |

### Protocol Proxy Development (Optional)

The optional proxy is a development surface for OPC-UA and Modbus adapters. It has not been
certified for plant control. Validate authentication, network segmentation, fail-safe behavior,
and site-specific safety requirements before connecting any physical equipment.

```bash
cd scada-proxy
npm install
npm run dev          # Development mode
# Or with Docker
docker-compose up    # Includes MQTT broker
```

Configure in `.env`:
```bash
PORT=3001
OPCUA_ENDPOINT=opc.tcp://192.168.1.100:4840
MODBUS_HOST=192.168.1.101
MODBUS_PORT=502
```

---

## Controls

<!-- keys: this list matches the game's own (press `?`); src/config/publicWords.test.tsx compares them -->

### Camera Movement

| Key | Action |
|-----|--------|
| `W / ↑` | Move forward |
| `S / ↓` | Move backward |
| `A / ←` | Strafe left |
| `D / →` | Strafe right |
| `Q` | Move down |
| `E` | Move up |
| `Drag` | Rotate camera |
| `Scroll / pinch` | Zoom in/out |
| `1-7` | Camera presets |
| `0` | Reset camera view |
| `9` | Save a picture of the view |
| `V` | First-person mode |
| `Shift` | Move faster / sprint |

### Controls

| Key | Action |
|-----|--------|
| `P` | Pause/resume simulation |
| `I` | Toggle AI Partner |
| `O` | Toggle SCADA panel |
| `Z` | Toggle safety zones |
| `H` | Toggle heat map |
| `K` | Toggle cascade visualization |
| `J` | Toggle strategic overlay |
| `T` | Toggle production target |
| `U` | Toggle energy dashboard |
| `Y` | Toggle multi-objective dashboard |
| `$` | Toggle cost estimation overlay |
| `F` | Toggle fullscreen |
| `G` | Toggle GPS mini-map |
| `C` | Slow showcase orbit, off by default (outdoor views with a clear path) |
| `Ctrl+B` | Blueprint mode (see-through walls) |
| `+/-` | Adjust production speed |
| `ESC` | Close panels |
| `Click` | Select machine or vehicle |

### Workspaces

| Key | Action |
|-----|--------|
| `N` | Toggle the shift commitment |
| `B` | Toggle notifications |
| `L` | Toggle Safety & Emergency |
| `M` | Toggle the Mill Chronicle |

### Graphics Quality

| Key | Action |
|-----|--------|
| `F1` | Low quality |
| `F2` | Medium quality |
| `F3` | High quality |
| `F4` | Ultra quality |

### First Person

| Key | Action |
|-----|--------|
| `SPACE` | Jump |
| `E / Click` | Inspect a machine, ride the 42, drive or leave a forklift, clock in, or ring the school bell |
| `G` | Map and directions |
| `,` | Fleet Map |
| `R / Q` | Raise / lower forks (driving) |
| `ESC` | Free the mouse, then leave the walk |

### Safety

| Key | Action |
|-----|--------|
| `X` | Forklift emergency stop / release (scene focused) |

---

## Architecture

The concise current map is [docs/architecture.md](docs/architecture.md). The canonical design for making MillOS agent-intuitive, agent-ergonomic, and agent-accretive is [docs/AGENT_OPERATING_ARCHITECTURE.md](docs/AGENT_OPERATING_ARCHITECTURE.md), with phased work in [_contprompts/millos_agent_operating_system_2026-08-31.md](_contprompts/millos_agent_operating_system_2026-08-31.md).

```text
App and runtime shell
  -> React Three Fiber Canvas and continuous authored world
  -> deferred operational React interface
  -> assembled-scene diagnostics through window.__MILLOS_RUNTIME__

Central tick
  -> domain-specific Zustand authorities
  -> production, material, quality, maintenance, logistics, safety, and campaign effects

SCADA service
  -> simulation and development adapters, alarms, history, bridge, and operator workspace

Dual-speed AI
  -> deterministic tactical engine
  -> optional Haiku 5.5 High, Luna 6 High, or WebGPU strategic backend
  -> provenance-bearing decisions and human response

Evidence
  -> incident replay, decision history, logbooks, audit records, and runtime captures
```

| Concern | Current source authority |
| --- | --- |
| boot, loading, Canvas | `src/main.tsx`, `src/App.tsx` |
| mounted world | `src/components/MillScene.tsx` |
| assembled runtime truth | `src/components/RuntimeController.tsx` |
| deterministic operational updates | `src/systems/UnifiedGameTick.ts` |
| state ownership | `src/stores/`, `docs/state-management.md` |
| compatibility and SCADA synchronization | `src/store.ts` |
| SCADA | `src/scada/`, `src/components/SCADAPanel.tsx` |
| AI | `src/utils/aiEngine.ts`, `src/stores/aiConfigStore.ts` |
| operational UI | `src/components/ui-new/GameInterface.tsx` |
| replay | `src/stores/incidentReplayStore.ts`, `src/stores/historicalPlaybackStore.ts` |

### State Management

MillOS uses domain-specific **Zustand** stores. `src/store.ts` is a compatibility and SCADA synchronization layer. New code reads the smallest domain owner directly. Consequence-bearing human and Becoming Mind actions will migrate incrementally to the shared capability contract described in the Agent Operating Architecture.

### Collision System

A custom **PositionRegistry** singleton coordinates inter-entity awareness:
- Forklifts and trucks register positions each frame
- Forklifts check path clearance 5 units ahead
- Safety radius: 4 units (forklifts)

---

## Tech Stack

| Category | Technology |
|----------|------------|
| **3D Rendering** | React Three Fiber, @react-three/drei |
| **Physics Engine** | Rapier (@react-three/rapier) |
| **State Management** | Zustand |
| **UI Animation** | Framer Motion |
| **Charts** | Recharts |
| **Styling** | Tailwind CSS |
| **Build Tool** | Vite |
| **Language** | TypeScript |
| **AI Integration** | Anthropic Claude API, OpenAI Responses API, local WebGPU |
| **SCADA Protocols** | OPC-UA (node-opcua), Modbus (jsmodbus) |
| **Testing** | Vitest, Playwright (E2E) |
| **Data Storage** | IndexedDB (native) |
| **Containerization** | Docker, Docker Compose |

---

## Security

MillOS implements OWASP-aligned frontend security practices:

| Feature | Implementation | Reference |
|---------|---------------|-----------|
| **Input Sanitization** | HTML entity encoding, XSS prevention | OWASP A03:2021 |
| **CSP Headers** | Content-Security-Policy in index.html with an explicit allowlist of third-party hosts (Anthropic, OpenAI, Google, OpenRouter, Hugging Face, GitHub and jsDelivr) | XSS mitigation |

To report a security problem, see [SECURITY.md](SECURITY.md). What leaves a visitor's computer is
listed at [millos.net](https://www.millos.net/v0.40/landing/your-data.html).

**Key Files:**
- `src/utils/sanitize.ts` — Input validation and XSS prevention utilities
- `index.html` — Content-Security-Policy meta headers

---

## Roadmap

### Completed

- [x] Simulated SCADA workspace with 122 process, utility, vehicle, and operational tags
- [x] ISA-18.2-informed alarm behavior
- [x] Multiple protocol adapters (REST, MQTT, WebSocket)
- [x] OPC-UA and Modbus backend proxy
- [x] Historical data with 24-hour retention
- [x] Fault injection for testing scenarios
- [x] Refactored hook architecture (keyboard, textures)
- [x] Full test suite with Vitest
- [x] Docker containerization for backend services
- [x] CI/CD workflows (GitHub Actions)
- [x] Emergency Egress Verification Drill with real-time tracking
- [x] First-person walkthrough mode (WASD + mouse)
- [x] Rapier physics engine integration
- [x] Dynamic weather system (clear, cloudy, rain, storm)
- [x] Factory exterior with branded signage
- [x] End-to-end testing with Playwright
- [x] Mobile touch controls with gesture support
- [x] GPU resource management with adaptive quality
- [x] Compressed texture support (KTX2/Basis Universal)
- [x] Service worker for offline caching
- [x] Shared geometry/material optimization for memory efficiency
- [x] **Haiku 5.5 High and Luna 6 High BYOK integration** with Dual-Brain architecture
- [x] **Hybrid mode**: Tactical (heuristic 6s) + Strategic (selected model, at most every 45s)
- [x] **Live cost tracking** for API usage
- [x] **Context limit protection** with token estimation and smart truncation
- [x] Retired in v0.40: multiplayer, BAS panels, VCP runtime

### Planned

- [ ] **Agent Operating System programme**: semantic identities, bounded queries, typed capability previews and commands, bilateral authority, causal evidence, and verified knowledge accretion. See [the canonical architecture](docs/AGENT_OPERATING_ARCHITECTURE.md).

### Recently Completed

- [x] **WCAG 2.1 AA accessibility pass** — Comprehensive accessibility overhaul
  - [x] Critical: Skip links, form labels, color contrast fixes
  - [x] High: Chart accessibility (role="meter"), heading hierarchy, aria-expanded
  - [x] Medium: Focus indicators, reduced motion support, landmark labels
  - [x] Slider labels with aria-valuetext, search input labels
  - [x] Enhanced keyboard navigation across all UI components
- [x] **Frontend Security Hardening** — OWASP-aligned protections
  - [x] Input sanitization with XSS prevention
  - [x] Content-Security-Policy with an explicit third-party allowlist
- [x] Development historian adapters for OSIsoft PI Web API and Wonderware, requiring external endpoints and credentials
- [x] Strategic priority influence on tactical scoring
- [x] Historical playback and time-travel debugging (Quick Actions UI)

---

## Contributing

Contributions welcome. If you are new to the codebase, the Overview and Architecture sections above should orient you.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## License

MIT License — see [LICENSE](LICENSE) for details. Other people's work in MillOS, and its licences, is
listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The PA voices are for non-commercial use only.

---

## Acknowledgments

- Built with [Claude Code](https://claude.ai/code) (Opus 4.5), with assistance from GPT-5.1-codex-max xhigh, Gemini 2.5, and Gemini 3.0 Pro (a consortium that cooperated better than most human committees)
- Built with [React Three Fiber](https://docs.pmnd.rs/react-three-fiber)
- State management by [Zustand](https://github.com/pmndrs/zustand)
- UI animations with [Framer Motion](https://www.framer.com/motion/)
- Charts powered by [Recharts](https://recharts.org)
- Styled with [Tailwind CSS](https://tailwindcss.com)

---

<div align="center">

**MillOS v0.40**

*Exploring grain-mill operations through a digital twin, simulated industrial tooling, and bilateral AI partnership*

<br/>

Made by [Nell Watson](https://github.com/nellwatson)

</div>
