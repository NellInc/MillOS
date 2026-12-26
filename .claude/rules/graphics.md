---
description: Flicker, z-fighting, shader cache keys, procedural textures, plane geometry
paths:
  - "src/components/*.tsx"
  - "src/components/{accessibility,blueprint,breakdown,conveyors,effects,environment,exterior,facilities,farm,flow,infrastructure,machines,models,performance,physics,props,scenery,shared,terrain,truckbay,village,workers}/**"
  - "src/{materials,shaders,textures}/**"
  - "src/constants/{renderLayers,colorGrade}.ts"
  - "src/utils/{depthMaterials,textureGenerator,typeGuards}.ts"
  - "src/stores/graphicsStore.ts"
---

## Known Graphics Issues

### Shader Cache Key Bug (Fixed 2025-12-29)

**Symptom:** App "sticks" or stutters approximately every second, regardless of graphics quality.

**Root Cause:** Using `Date.now()` in `customProgramCacheKey` forces shader recompilation every frame.

```typescript
// BAD - Forces shader recompile 60 times per second!
mat.customProgramCacheKey = () => `terrain_v9_${Date.now()}`;

// GOOD - Stable cache key based on actual config
mat.customProgramCacheKey = () => `terrain_v10_${hasDisplacement ? 'disp' : 'nodisp'}`;
```

**Why It Matters:** Three.js uses `customProgramCacheKey` to determine if a shader needs recompilation. If the key changes every frame, WebGL recompiles the shader program continuously, causing severe performance degradation.

**Prevention Rules:**
1. **NEVER use `Date.now()`, `Math.random()`, or any non-deterministic value in `customProgramCacheKey`**
2. Cache keys should only change when the shader's actual configuration changes
3. If debugging shader injection, use a version number you manually increment, not a timestamp

**Related GC Pressure Fixes (same session):**
- `SmartForklift.tsx` (since folded into `ForkliftSystem.tsx`): Replaced `new THREE.Vector3()` in useFrame with module-level reusable vectors
- `Environment.tsx` (since replaced by `environment/`): Replaced per-frame Vector3 allocations in lens flare updates with reusable `_cameraDir`, `_lightPos`, `_toCamera`

### 96 Pipeline States a Frame (measured 2026-12-25)

**Symptom:** a view slows by several milliseconds after a small addition. The draw count has hardly moved and no shader compiles.

**Root cause:** Chrome on a Mac draws through ANGLE on Metal, which keeps 96 pipeline states. A frame that needs 97, in the same order as the last, finds almost none where it left them and builds nearly all of them again, every frame. On a page of its own, 96 programs took 2.2 ms of the GPU process a frame and 97 took 26 ms. In the overview, 96 states took about 7 ms and 99 took 12 to 17 ms.

One state is one combination of shader program (so of every `customProgramCacheKey` and `#define` variant), vertex layout (which attributes, their types and strides), blending, colour mask, target format and kind of primitive. A texture, a uniform, a matrix, the culled side or a polygon offset costs none.

**Where the game stands:** 141 to 198 states a frame on Low, so each one costs 30 to 50 us today. With the draw pack on (D-276) it is about 61 to 100 by simulation, `water` being the tightest, and there one more can cost milliseconds. Aim for 92.

Those figures are from before the last art landed. Counted on 26 December at 15:00, at noon, all art off and then as shipped, the pack off in both. The simulation with the pack has not been done again.

| View | Low: states | draws | Medium: states | draws |
|---|---|---|---|---|
| overview | 166 to 203 | 1,411 to 1,288 | 223 to 259 | 2,246 to 1,945 |
| water | 198 to 242 | 1,758 to 1,663 | 243 to 290 | 2,067 to 1,903 |
| shipping | 168 to 219 | 1,161 to 1,084 | 221 to 272 | 1,736 to 1,601 |
| interior | 162 to 190 | 1,240 to 1,075 | 215 to 235 | 1,924 to 1,616 |
| receiving | 192 to 219 | 1,161 to 1,075 | 232 to 264 | 1,644 to 1,416 |
| milling | 161 to 193 | 1,088 to 1,007 | 214 to 238 | 1,770 to 1,555 |
| yard | 137 to 169 | 1,017 to 953 | 193 to 212 | 1,579 to 1,344 |
| village | 80 to 90 | 345 to 333 | 113 to 129 | 616 to 616 |
| farm | 212 to 256 | 1,755 to 1,660 | 261 to 308 | 2,172 to 1,998 |

In the overview on Low, 12 of the new states are variants of the shared finish (another map, instancing, puddles). 49 wear a finish the game did not have before, some in place of an older one, and 32 of those are drawn once a frame.

**Prevention Rules:**
1. What a number can say goes in a uniform or an attribute, not in a `#define` or a cache key.
2. Give a new geometry the attributes its neighbours have, in the same types. One the shader reads but the geometry lacks, or one stored in another type, makes a state of its own. One that no shader reads costs nothing here.
3. Give a new material the maps and flags of one that is there already, if the look allows it.

### Branches in a Shared Shader Function (measured 2026-12-26)

**Symptom:** the first start on a Mac takes longer, though the shader text has hardly grown. Later starts are as fast as before, because the browser keeps what it has built.

**Root cause:** Metal translates a program, then builds it for the chip. Translating a material with the shared finish takes about 6 billion instructions on an M1 Max (5.4 to 8.5 in repeats), and little of that depends on what the text works out. The first counts said 10 to 13; they took in every compiler process on the machine. Building it took 4, until one small function made it 13.7: it tested ten roofs, with a row of `&&` and an early `return` for each, and was called from five places. The same test written with `min` and `max` brought it back to 5.7. The lamp field, the hall's sun and the night plan cost 0.2 each.

**Prevention Rules:**
1. What a shared function costs to build must not grow with its list. With branches, a material cost 4.0 with five roofs asked about in one place and 13.7 with ten roofs asked about in five. With `min` and `max` the same two cost 5.6 and 5.7. So a test over a list that several places call is worked out with `min`, `max` and `step`. `SHELTER_GLSL` in `src/simulation/rainShelters.ts` does, and its test in `weather.test.ts` holds it to that. A short list asked about once is cheaper with branches, and a few early returns cost little: the lamp field has three.
2. To find what is dear, take out everything new, then put back one part at a time. Leaving out one part at a time misleads, because the parts hide behind each other.
3. Count the instructions of `MTLCompilerService`, not seconds, and of the one process that does the work. On a busy Mac one and the same program took 3 s and then 62 s. Measure twice even so: the same text gave 8.5 billion for its translation and then 5.4.
4. Translating has a fixed price for each kind of thing a program touches: 1.8 billion for its first kind of texture, 1.8 for each further kind (`sampler2DArray`, `samplerCube`, `sampler3D`, an integer texture), 1.0 for a shadow sampler, 0.5 for matrices. A plain lit material has 5.0 in all, so it is mostly entry price. The vertex half costs next to nothing.
5. So the number of programs decides a first start, and after that the number of different fragment texts. GitHub's Mac links a text it has built before about 70 % faster and draws it for the first time about a third faster. A new define, cache key or kind of texture is a new text: use one that exists where you can.
6. Splitting the shared finish by defines, so that a material carries only what it uses, has not been tried. Without the code for the ground a material saves 12 % of its first draw, and a figure or a vehicle 29 % at most. For all of them together that is at most about 30 of the 340 processor seconds of a first start on GitHub's Mac. Against it stands each text the split adds, which costs a whole translation and most of a build. Nobody has counted how many it would add: count them first.

### Full-Screen Effects and the Eye (2026-12-26)

1. An effect that needs the camera, its near distance or the sun's shadow matrix copies them in `Effect.update()`, which the library calls as it draws. A `useFrame` hook is too early: the walker's step comes after it, and on every third frame the world's own render draws the shadow map again with another matrix. `SunShafts.tsx` shows how; `effectSight.ts` carries the near distance.
2. Temporal AA and motion blur work out a pixel's movement from the camera alone. Whatever goes along with the eye would smear, so `environment/eyeCompany.ts` tells them of it. Everything the ride-along camera can follow is in it already. A new thing that carries the player on foot goes into its `carrier()`. What a vehicle pulls and is drawn as an object of its own goes into its `WITH`.
3. The depth an effect reads is not quite where a surface lies. A polygon offset of factor -1 or -2, as on the roads, brings it one or two pixels' steps nearer: from 20 m, on 450 lines, a road reads 4 or 8 cm higher than it is. Leave that much room before you ask what a pixel belongs to.

### Flickering on Medium+ Quality Settings

Certain effects cause visual flickering (brightness pulsing, "dancing shadows") on medium and higher quality settings. These have been disabled or fixed:

| Component | Issue | Resolution |
|-----------|-------|------------|
| **AtmosphericHaze** | Large transparent boxes with `THREE.BackSide` cause depth sorting conflicts | Disabled in MillScene.tsx |
| **Post-processing (Bloom/Vignette)** | EffectComposer caused flickering with scene lighting (root cause: ACES tone mapping + animated lights) | Fixed by forcing LINEAR tone mapping in `PostProcessing.tsx` at the time; the operator is now Khronos PBR Neutral (`constants/colorGrade.ts`). Medium runs the composer for tone, grade, vignette and SMAA only: AO and Bloom are off there for the frame budget (`graphicsStore.ts` GRAPHICS_PRESETS.medium says how to lift the Bloom hold) |
| **MeshReflectorMaterial** | Floor reflector causes temporal instability | Only enabled on high/ultra |
| **ContactShadows position** | Originally at y=0.01, too close to floor | Raised to y=0.05 |
| **Shadow bias** | Was -0.0001 (too aggressive) | Changed to -0.001 |
| **Camera near/far** | Was 0.1/500 (poor depth precision) | Changed to 0.5/300 |

### Graphics Quality Presets (store.ts)

When adding new visual effects, be aware of what's enabled per quality level:

- **Low:** No shadows, no post-processing, meshBasicMaterial, minimal effects
- **Medium:** Shadows, HDRI environment, standard materials, and the composer's single EffectPass: tone curve, grade, vignette, SMAA. No AO and no Bloom: medium is the tier that defends the frame budget, and Bloom is the only convolution pass (see `graphicsStore.ts` GRAPHICS_PRESETS.medium)
- **High/Ultra:** Full effects including post-processing and the reflector floor

`AmbientDetails` used to be listed here. It is DEAD CODE - nothing imports
`components/AmbientDetails.tsx` or any of the 25 modules under
`components/ambient/`, and `npm run validate:reachability` lists every one of
them with a reason. No quality tier renders it.

### Preventing Future Flickering

When adding new 3D effects:

1. **Transparent materials with BackSide:** Add `depthTest: false` to prevent depth conflicts
2. **Large overlay volumes:** Avoid or use very low opacity with `depthWrite: false`
3. **Post-processing effects:** Test on medium settings before enabling by default
4. **Shadow-casting lights:** Only use ONE shadow-casting directional light
5. **Floor overlays:** Position at y >= 0.03 to prevent z-fighting with floor

### Exterior Ground Z-Fighting Prevention

**Problem:** Exterior surfaces (grass, asphalt, roads) fight for depth at high camera angles.

**Solution:** All exterior ground surfaces share the same Y position, layered via `polygonOffset`.

#### Why NOT to use Y-separation for exterior surfaces

```tsx
// BAD - Creates visible seams at surface boundaries
<mesh position={[0, -0.25, 0]}> {/* grass */}
<mesh position={[0, -0.15, 0]}> {/* asphalt */}

// GOOD - Same Y, different polygonOffset
<mesh position={[0, EXTERIOR_LAYERS.ground, 0]}>
  <meshStandardMaterial polygonOffsetFactor={POLYGON_OFFSET.exteriorBase.factor} />
```

#### Layer Constants (`src/constants/renderLayers.ts`)

| Constant | Value | Purpose |
|----------|-------|---------|
| `EXTERIOR_LAYERS.ground` | -0.02 | All exterior ground surfaces |
| `EXTERIOR_LAYERS.groundOverlay` | -0.01 | Markings, lines on ground |

#### PolygonOffset Presets for Exterior Surfaces

| Preset | Factor | Use For |
|--------|--------|---------|
| `exteriorBase` | 6 | Terrain and grass (renders behind) |
| `exteriorMid` | 3 | Asphalt areas, the shuttle turnaround |
| `exteriorTop` | -1 | Roads, dock apron, towpath |
| `carriagewayMarking` | -3 | Paint on a -2 carriageway or footpath |
| `exteriorOverlay` | -4 | Road and yard markings (always visible) |

The truck yard tarmac is deliberately unbiased (0) so it cannot tie with the
turnaround at +3 (`truckbay/yardSurfaces.ts`, pinned by `yardGroundStack.test.ts`).
Ground lettering on the apron or a road uses `SceneText surface="painted-ground"`.
`npm run validate:depth` rejects a raw offset number anywhere in `src/components`
and any `EXTERIOR_LAYERS.ground` mesh that declares no bias.

#### Adding New Exterior Ground Surfaces

```tsx
import { EXTERIOR_LAYERS, POLYGON_OFFSET } from '../constants/renderLayers';

// Grass surface (renders behind other surfaces)
<mesh position={[0, EXTERIOR_LAYERS.ground, 0]} rotation={[-Math.PI / 2, 0, 0]}>
  <planeGeometry args={[100, 100]} />
  <meshStandardMaterial
    color="#4a7c59"
    polygonOffset
    polygonOffsetFactor={POLYGON_OFFSET.exteriorBase.factor}
    polygonOffsetUnits={POLYGON_OFFSET.exteriorBase.units}
  />
</mesh>

// Road surface (renders on top of grass)
<mesh position={[0, EXTERIOR_LAYERS.ground, 0]} rotation={[-Math.PI / 2, 0, 0]}>
  <planeGeometry args={[10, 100]} />
  <meshStandardMaterial
    color="#2d3436"
    polygonOffset
    polygonOffsetFactor={POLYGON_OFFSET.exteriorTop.factor}
    polygonOffsetUnits={POLYGON_OFFSET.exteriorTop.units}
  />
</mesh>

// Road markings (always on top)
<mesh position={[0, EXTERIOR_LAYERS.groundOverlay, 0]} rotation={[-Math.PI / 2, 0, 0]}>
  <planeGeometry args={[0.3, 100]} />
  <meshStandardMaterial
    color="#ffffff"
    roughness={0.85}
    depthWrite={false}
    polygonOffset
    polygonOffsetFactor={POLYGON_OFFSET.exteriorOverlay.factor}
    polygonOffsetUnits={POLYGON_OFFSET.exteriorOverlay.units}
  />
</mesh>
```

#### Key Files Using This System

- `FactoryExterior.tsx` - All exterior surfaces (grass, roads, parking)
- `VillageArea.tsx` - Village cobblestone ground
- `FarmArea.tsx` - Farm grass and paths

### Z-Fighting Decision Tree

Use this decision tree when adding any new 3D geometry:

```
NEW FLOOR-LEVEL GEOMETRY?
├── Transparent overlay (safety zones, heat maps)?
│   └── YES → FLOOR_LAYERS.* for Y + depthWrite={false} + renderOrder
│
├── Solid surface at floor level?
│   └── YES → Y=0, no special handling needed
│
├── Decal/marking on floor?
│   └── YES → FLOOR_LAYERS.floorMarkings + POLYGON_OFFSET.standard

NEW WALL/MACHINE SURFACE DECAL?
├── Label/sign?
│   └── YES → POLYGON_OFFSET.moderate + depthWrite={false}
│
├── Subtle texture overlay?
│   └── YES → POLYGON_OFFSET.subtle + offset surface by 0.005-0.01

NEW SELECTION/INDICATOR RING?
├── Floor-level indicator?
│   └── YES → INDICATOR_HEIGHTS.* + POLYGON_OFFSET.moderate

NEW EXTERIOR GROUND SURFACE?
├── Base (grass) → EXTERIOR_LAYERS.ground + POLYGON_OFFSET.exteriorBase
├── Middle (asphalt) → EXTERIOR_LAYERS.ground + POLYGON_OFFSET.exteriorMid
├── Top (roads) → EXTERIOR_LAYERS.ground + POLYGON_OFFSET.exteriorTop
└── Overlay (markings) → EXTERIOR_LAYERS.groundOverlay + POLYGON_OFFSET.exteriorOverlay

STILL SEEING Z-FIGHTING?
├── Check camera near/far ratio (should be < 1200)
├── Check for multiple shadow-casting lights (should be 1)
├── Consider logarithmicDepthBuffer for extreme cases
└── Run /graphics-check to find violations
```

### Material Factory Utilities

**`src/utils/depthMaterials.ts` currently has NO importer.** It is listed as dead
by `npm run validate:reachability`. The factories below are the intended shape
for this work and the examples are correct, but using them means wiring the
module up - not assuming live code already routes through it.

Use `src/utils/depthMaterials.ts` for consistent z-fighting prevention:

```tsx
import { createFloorOverlayMaterial, createDecalMaterial, createSelectionRingMaterial } from '../utils/depthMaterials';

// Floor overlay - handles depthWrite, polygonOffset automatically
<meshStandardMaterial {...createFloorOverlayMaterial({
  color: '#ff0000',
  opacity: 0.5,
  preset: 'moderate'
})} />

// Wall decal
<meshBasicMaterial {...createDecalMaterial({
  color: '#ffffff',
  preset: 'standard'
})} />

// Selection ring with glow
<meshStandardMaterial {...createSelectionRingMaterial({
  color: '#fbbf24',
  opacity: 0.8
})} />
```

#### Available Constants (`src/constants/renderLayers.ts`)

| Constant | Purpose |
|----------|---------|
| `FLOOR_LAYERS` | Y-positions for floor overlays (0.01-0.16) |
| `EXTERIOR_LAYERS` | Y-positions for outdoor ground (-0.02 to -0.01) |
| `POLYGON_OFFSET` | Presets: subtle, standard, moderate, strong, exterior* |
| `INDICATOR_HEIGHTS` | Y-positions for rings/indicators (0.04-0.12) |
| `SURFACE_LAYERS` | Offsets for wall decals (0.005-0.02) |
| `RENDER_ORDER` | Draw order for transparent objects (-1000 to 25) |

### PlaneGeometry NaN Prevention

**Error:** `THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN`

This error occurs when PlaneGeometry receives invalid dimensions. Common causes:

#### 1. Wrong Number of Arguments (CRITICAL)

PlaneGeometry signature: `PlaneGeometry(width, height, widthSegments?, heightSegments?)`

```tsx
// BAD - 3rd arg becomes widthSegments (must be integer!)
<planeGeometry args={[0.01, 0.4, 0.3]} />  // widthSegments=0.3 → NaN!

// GOOD - only 2 args for simple plane
<planeGeometry args={[0.4, 0.3]} />
```

**Note:** Unlike BoxGeometry which takes `(width, height, depth)`, PlaneGeometry is 2D. The 3rd/4th args are segment counts, NOT depth!

#### 2. Undefined/NaN Props

```tsx
// BAD - size might be undefined
<planeGeometry args={[size.width, size.height]} />

// GOOD - guard with fallbacks
const safeW = Number.isFinite(size?.width) && size.width > 0 ? size.width : 1;
const safeH = Number.isFinite(size?.height) && size.height > 0 ? size.height : 1;
<planeGeometry args={[safeW, safeH]} />
```

#### 3. Division by Zero

```tsx
// BAD - could be 0/0 = NaN
const ratio = value / total;

// GOOD - use safeDivide utility
import { safeDivide } from '@/src/utils/typeGuards';
const ratio = safeDivide(value, total, 0);
```

#### Safe Geometry Utilities

Located in `src/utils/typeGuards.ts`:

| Function | Purpose |
|----------|---------|
| `safeDimension(value, fallback, min)` | Ensures positive finite number for geometry |
| `safeDivide(num, denom, fallback)` | Prevents NaN from division by zero |
| `safeFinite(value, fallback)` | General NaN/Infinity prevention |

#### Debugging NaN Errors

The `useGeometryNaNDetector()` hook in `src/components/SafeGeometry.tsx` patches THREE.PlaneGeometry to log stack traces when NaN values are passed. Add to App.tsx during debugging:

```tsx
import { useGeometryNaNDetector } from './components/SafeGeometry';

function App() {
  useGeometryNaNDetector(); // Logs NaN sources with stack traces
  // ...
}
```

### Z-Fighting Audit Log (2025-12-28)

Historical record: `MachineLockIndicator.tsx` and `FactoryProps.tsx` below have since been removed from `src/`.

Comprehensive audit of z-fighting issues across the codebase. Key findings and fixes:

#### Files Modified

| File | Issue | Fix |
|------|-------|-----|
| `MillScene.tsx` | Exit marker ring missing `polygonOffset` | Added polygonOffset with standard preset |
| `TruckBay.tsx` | EmployeeParking used interior `FLOOR_LAYERS` for exterior surface | Changed to `EXTERIOR_LAYERS.ground` with exteriorMid offset |
| `StatusRing.tsx` | Used `FLOOR_LAYERS.safetyMain` for machine indicator | Changed to `INDICATOR_HEIGHTS.machineRing` |
| `MachineLockIndicator.tsx` | Hardcoded Y, missing depthWrite/polygonOffset | Added layer constants, depthWrite={false}, polygonOffset |

#### Reverted Changes (Caused Issues)

| File | Change | Why Reverted |
|------|--------|--------------|
| `VillageArea.tsx` | Added polygonOffset to villageCobbleMaterial | Caused z-fighting (cobbles fighting with grass) |
| `FarmArea.tsx` | Changed mud position to groundOverlay, added polygonOffset | Not related to brightness issue |
| `FactoryProps.tsx` | Added depthWrite={false} to puddles | Not related to brightness issue |

#### Village Cobble Brightness Issue — RESOLVED (real root cause found 2026-08-01)

**Symptom:** Village cobblestones appeared washed out/bright gray instead of proper dark gray texture. The same washed-out look affected brick, stucco, thatch, bark, grass and asphalt — it was never a village-local problem.

**Real root cause: no `DataTexture` in the repo set `colorSpace`.**
`createDataTexture()` in `src/utils/textureGenerator.ts` constructed
`new THREE.DataTexture(data, w, h, THREE.RGBAFormat)` and never assigned
`.colorSpace`. three defaults `DataTexture` to `NoColorSpace` (linear), so every
hand-authored sRGB albedo byte was handed to the shader as if it were already
linear radiance. A 0.5 byte became 0.5 linear instead of 0.21 — mid-tones ~2.4x
too bright, all tonal separation crushed toward white.

Measured on the real generators (mean effective **linear** albedo, before → after):

| texture | before | after | ratio |
|---|---|---|---|
| cobblestone | 0.347 | 0.089 | 3.9x |
| slate | 0.241 | 0.048 | 5.1x |
| grass | 0.319 | 0.083 | 3.8x |
| mud | 0.383 | 0.121 | 3.2x |
| bark (oak) | 0.442 | 0.165 | 2.7x |
| brick | 0.586 | 0.271 | 2.2x |
| concrete | 0.497 | 0.266 | 1.9x |

**The `color: '#9a9a9a'` tint was treating the symptom, not the cause.** Once
decode is correct that tint double-darkens the surface and must be reverted to
`#ffffff`. Every hand-tuned `color:` that sits on a material with a procedural
`map:` is suspect for the same reason.

**Fix (in `src/utils/textureGenerator.ts`):** two clearly-named factories, so the
choice is visible at every call site.

```typescript
// ALBEDO / colour / emissive — bytes are sRGB, GPU decodes to linear
export const createColorDataTexture = (data, w, h) =>
  createDataTexture(data, w, h, THREE.SRGBColorSpace);

// NORMAL / ROUGHNESS / METALNESS / AO / HEIGHT / MASK — consumed verbatim
export const createLinearDataTexture = (data, w, h) =>
  createDataTexture(data, w, h, THREE.NoColorSpace);
```

**Getting this backwards inverts the bug.** Never blanket-apply sRGB: a normal
or roughness map decoded as sRGB is just as broken as an albedo map left linear.

#### Procedural Texture Rules

1. **Every `DataTexture` declares a colour space.** Use `createColorDataTexture`
   for anything the eye reads as colour; `createLinearDataTexture` for
   everything else. Alpha is unaffected by the transfer function, so RGBA masks
   are safe in either.
2. **Author palettes as sRGB display hexes.** `#8b4513` decodes to linear
   `(0.254, 0.061, 0.007)` — a 37:9:1 channel ratio. Correct decode makes
   saturated hues *much* more saturated than the old linear misread did, so
   heavily saturated palettes need their weak channel raised.
3. **Roughness/metalness maps must write the GREEN and BLUE channels.** three
   reads `roughnessMap.g` and `metalnessMap.b` (`aoMap.r`). A single-channel
   roughness map written only to R multiplies roughness by **zero** — a
   mirror-smooth surface. Write the value to R, G and B unless you are packing
   ORM deliberately.
4. **Normal-map perturbation must be signed.** `0.5 + fbmNoise(...) * k` with
   unsigned `fbmNoise` in [0,1] biases every texel the same direction, which
   shades as a constant surface tilt and cancels the relief. Use
   `fbmNoiseSigned`, and decorrelate the X and Y noise inputs.
5. **Keep feature periods above ~4-6 px at the generated size.** A 2 px square
   wave or a `sin(coord * 3.0)` in pixel units aliases at native resolution and
   averages to a flat constant one mip level down — the detail is a
   mathematical no-op. Compute the pixel period before shipping a sinusoid.
6. **Resolution and octave count cost load time, not frame time.** These are
   generated once and cached; sub-256 albedo with 3-4 fbm octaves reads as mush
   at close range.
7. **Add a sub-tile-frequency macro term to anything tiled more than ~10x.**
   Without it the eye locks onto the repeat regardless of how good the texel
   detail is.

#### Lessons Learned

1. **Don't add polygonOffset to materials that already work** - VillageArea cobbles were stable before adding polygonOffset
2. **A `color:` tint that "fixes" a texture is a symptom fix** - the 2025-12-28 note blamed `transparent: true` and module-level material instances for the cobble washout. Both were red herrings; the decode was wrong for every DataTexture in the repo.
3. **Module-level materials vs inline JSX** - Can behave differently with textures
4. **Test exterior changes visually** - Z-fighting fixes can introduce new visual issues

