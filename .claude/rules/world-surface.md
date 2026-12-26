---
description: The analytic surface finish, and which painted surfaces are lit
paths:
  - "src/components/*.tsx"
  - "src/components/{accessibility,blueprint,breakdown,conveyors,effects,environment,exterior,facilities,farm,flow,infrastructure,machines,models,performance,physics,props,scenery,shared,terrain,truckbay,village,workers}/**"
  - "src/{materials,shaders,textures}/**"
  - "src/utils/*[sS]urface*.ts"
---

## World Surface Treatment

`src/utils/worldSurface.ts` is the analytic finish on every authored primitive
surface in the world: static-batch outputs, the factory shell's instanced sets,
the workers, the forklifts. No texture, no UVs, no draw calls. Read its header
before touching any surfacing work.

### Why it is not a texture

Three constraints, all recorded in the source before this existed, and all still
true:

1. **No single tiling can be correct.** `InstancedBoxes` draws every instance
   from one shared `UNIT_BOX`, so a UV repeat stretches with each instance's
   scale. `factory-trim` alone spans over 300:1 of aspect variation.
2. **The largest "material" is not a material.** `MeshStandardMaterial #ffffff`
   at the top of the flat work list is `StaticMeshBatch.createMergedGeometry`'s
   output; the real colours ride a `color` attribute.
3. **A shader on a source material destroys batching.**
   `StaticMeshBatch.isSupportedMaterial` rejects any material carrying an own
   `onBeforeCompile`. That rule now has ONE exemption, `hasWorldSurface`, which
   proves the injection is this module's by object reference — so finishing a
   mesh the batcher declined to batch does not evict it next pass.

Fields are sampled in **metres**, in world space for static geometry and in
**object rest space** (`position`, not `transformed`) for anything that moves or
deforms. A world-space field on a walking worker makes the detail swim.

### An injection is not a finish, and no existing gate can tell them apart

`audit-scene-models.mjs` classifies a mesh as finished the moment
`material.shaderInjected` is true, and its flat work list skips the same meshes.
**Attaching any `onBeforeCompile` removes a row from that list whether or not one
pixel changed.** A green audit is evidence of nothing here.

The paired control is `npm run measure:surfaces` — one page load, one variable.
Every treated material shares a single `uSurfStrength` uniform object, so
`SurfaceTreatmentIsolation` switches the whole treatment off between two frames
of the same render. Benchmark mode pauses the game clock but not the render
clock: an early reading of 3.12% changed in `interior` was four flour sacks
travelling along a conveyor. So after the settle the script calls
`__MILLOS_RUNTIME__.holdFrame(true)`, which stops R3F's loop and redraws one
instant of the frame clock before each shot (60 frames on entering the hold, so
the 1-in-3 shadow refit and other frame-count throttles catch up). It takes FOUR
shots (on, off, off, on) and still strikes out any pixel that moves within an arm,
for whatever runs off the frame clock. Anything that steps per drawn frame rather
than by `delta` defeats the hold: dust did, until it moved to `dustTicks`.

```bash
npm run measure:surfaces -- --label=<name>              # medium, the surface scene set
npm run measure:surfaces -- --label=<name> --quality=low # the tier that can black-screen
```

`changedFraction === 0` is the tell, and it is exact: the term is inert.
`--control` keeps the treatment off in all four shots and must read 0. On
2026-10-24 it read exactly 0 in 15 of 16 scene-tier runs; the exception was
`village` at medium, 2 pixels at a luma delta of 2 on one cottage roof, cause not
found. The treatment moves 228,000-549,000 pixels per scene.

### Two traps this module has already paid for

1. **`reliefMetres` is METRES, not a 0-1 strength.** `surfPerturbNormal` is
   three's `perturbNormalArb`, whose `dHdxy` must be in the same units as its
   `surf_pos` — view-space metres. Authored as a strength, `painted` asked for
   0.35 m of bump over a 0.55 m period: a 52 degree tilt, which rendered a lamp
   post as a stack of hard light and dark blocks. Nothing but the arithmetic
   between two authored numbers can catch that; `worldSurface.test.ts` pins every
   profile below a 0.12 slope.
2. **Grime and dust are geometric opposites and must not stack.** A ground-level
   horizontal surface saturates both at once. Allowing it turned the 60 m truck
   apron into a sand beach and cost `receiving` 8% of its local contrast while
   44% of the frame moved. Grime is splash on the VERTICAL component; dust is a
   LEDGE term gated off the ground plane itself.

### Ground-painted text is paint, and paint is lit

troika's `<Text>` renders unlit by construction, which is correct for the
overwhelming majority of this repo's 83 in-scene labels - machine status
readouts, holographic displays, thought bubbles - and wrong for a label PAINTED
ON THE GROUND. Pass 4 converted 59 painted markings and took a `shipping`
capture at midnight from 20,203 bright ground pixels to 0; the ground labels
were what was left glowing.

`SceneText` takes `surface="painted"`, which binds a shared
`MeshStandardMaterial` tracking `ROAD_PAINT_WHITE`. It is an OPT-IN per call
site, never a change to the wrapper: 23 sites use it (13 in
`FactoryExterior.tsx`, four in `TruckBay.tsx`, two each in `ForkliftSystem.tsx`
and `GasStationInstanced.tsx`, one each in `truckbay/PalletStaging.tsx` and
`infrastructure/OpenDockOpening.tsx`): the ground markings whose rotation is
`[-Math.PI / 2, ...]`, plus lettering painted on signs and boards. troika
applies the `color` prop to its DERIVED material rather than the base ("to
avoid mutating a shared base material"), so one module-level instance serves
every site while each keeps its own colour.

Measured on `shipping` at `--time=22`: 1,500 pixels of the "TRUCK STAGING" label
crop fell below the night ambient, and the label is gone from the frame.

### Painted surfaces are lit; light sources are not

A surface that represents paint, print or solid matter uses
`meshStandardMaterial`. A surface that represents EMITTED light — a lamp face, a
headlight cone, a light-spill quad, a status LED — stays `meshBasicMaterial`. So
do shadow blobs, tunnel voids and water-depth planes.

Getting this wrong is invisible at midday and obvious at midnight. Measured on a
`shipping` capture at `--time=22`: **20,203 bright ground pixels before, 0 after**
converting 32 truck-yard markings, 22 exterior markings and signs, 4 forklift
hazard stripes and the instanced road stripes — 59 live sites.

A further 129 sites in `infrastructure/FactoryWalls.tsx` were converted and
changed nothing, because **that whole file is unreachable**: nothing imports
`FactoryInfrastructure.tsx`, and the string "SAFETY FIRST" — which exists only
there — is absent from `dist/assets/`. Same status as `Machines.tsx`. Dozens of
its meshes carried `castShadow` and `receiveShadow`, neither of which does
anything on an unlit material; that is a useful grep for finding the same defect
in live code, and it is the reason the file is now labelled rather than deleted.

See the `YARD PAINT IS LIT` block in `TruckBay.tsx`, `THESE ROOMS ARE LIT` in
`FactoryWalls.tsx`, and `ROAD PAINT` in `FactoryExterior.tsx`.

---

