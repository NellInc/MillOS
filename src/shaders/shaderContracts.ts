export type GraphicsTier = 'low' | 'medium' | 'high' | 'ultra';
export type ShaderTimeSource = 'simulation' | 'render-visual-only' | 'none';

export interface ActiveShaderContract {
  readonly id: string;
  readonly owner: string;
  /**
   * Repo-relative paths of every file that DEFINES this family, i.e. that
   * assigns `onBeforeCompile` or `customProgramCacheKey`, or that owns the
   * ShaderChunk override / ShaderMaterial source the family is made of.
   *
   * `scripts/validate-shaders.mjs` requires that every shader definition site
   * under `src/` appears in exactly this union or in
   * `UNCONTRACTED_SHADER_SITES`. Without it the registry only ever proved
   * registered -> source, so a brand new family could be added and the
   * validator would still report a clean run.
   */
  readonly sources: readonly string[];
  readonly coordinateSpaces: readonly string[];
  readonly colorSpace: string;
  readonly toneMapping: 'three-chunk' | 'material-pipeline' | 'disabled-emissive';
  readonly fog: 'three-chunk' | 'material-pipeline' | 'none';
  readonly transparency: 'opaque' | 'alpha' | 'additive';
  readonly depthBehavior: string;
  readonly qualityVariants: readonly GraphicsTier[];
  readonly uniformOwner: string;
  readonly timeSource: ShaderTimeSource;
  readonly cacheKey: string;
  readonly disposalOwner: string;
  readonly fallbackMaterial: string;
  /**
   * Anything true of this family that none of the fields above can hold - most
   * usefully, a second family COMPOSED onto the same material, which splits the
   * compiled cache key away from the `cacheKey` literal a reader would grep for.
   */
  readonly notes?: string;
}

/**
 * Contracts for custom shaders reachable from the current product.
 *
 * The low and medium shaders are first-scene critical. Detailed families are
 * loaded only with their high or ultra cells. A cache key of
 * `three-source-default` means Three.js derives a stable key from immutable
 * shader source and material parameters. A cache key containing `{}` is
 * parameterised per variant; the braces mark it as a pattern rather than a
 * literal to grep for.
 */
export const ACTIVE_SHADER_CONTRACTS: readonly ActiveShaderContract[] = [
  {
    id: 'static-finish-stream',
    owner: 'StaticMeshBatch',
    sources: ['src/components/performance/StaticMeshBatch.tsx'],
    coordinateSpaces: ['flat per-triangle roughness and metalness'],
    colorSpace: 'linear scalar data and existing linear vertex colours',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'unchanged standard depth and shadow passes',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'owned static geometry attribute',
    timeSource: 'none',
    cacheKey: '{surfaceKey}_mill_finish_v1',
    disposalOwner: 'StaticMeshBatch owns merged geometry and material',
    fallbackMaterial: 'original separate standard materials',
    notes: 'Only unmapped scalar finishes within one surface profile.',
  },
  {
    id: 'windmill-inspection-task-light',
    owner: 'models/WindmillInterior',
    sources: ['src/components/models/WindmillInterior.tsx'],
    coordinateSpaces: [
      'fixed source in world metres, transformed by the current renderer viewMatrix',
      'perturbed per-fragment view normal including the actual gear rotation',
      'object-rest metres for the composed surface treatment',
    ],
    colorSpace: 'linear incident PBR radiance, display-hex source colour decoded by Three',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'unchanged opaque depth test/write; no displacement or new shadow map',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'one world source, colour, dimmer strength and held gain per mounted interior',
    timeSource: 'none',
    cacheKey: 'windmill_task_lamp_v1_{world-surface-key}',
    disposalOwner: 'WindmillInterior disposes its owned materials and geometries on unmount',
    fallbackMaterial:
      'the same standard material with task strength zero and normal world lighting',
    notes:
      'Unshadowed source is limited to six owned materials, not a scene Light. Shared lens is never disposed. Zero-global-direct-light variants initialise multiscattering before RE_Direct. Existing surface injection is composed rather than replaced.',
  },
  {
    id: 'civic-lamp-baked-visibility',
    owner: 'CivicSquareLighting',
    sources: ['src/shaders/civicLampShadows.ts', 'src/shaders/lampRows.ts'],
    coordinateSpaces: [
      'draw-camera view to world',
      'unperturbed receiver tangent plane',
      'fixed source radial depth cube-face texel centres',
    ],
    colorSpace: 'RG16 linear depth, unchanged linear punctual incident radiance',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'attenuates matching local lights only; no additional runtime shadow pass',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'shared baked atlas and source manifest, per-view point and spot light rows',
    timeSource: 'none',
    cacheKey: 'millos-civic-lamp-visibility-v5',
    disposalOwner: 'shared TextureLoader cache and host material owner',
    fallbackMaterial: 'unmodified host for Basic/non-PBR surfaces',
    notes:
      'Rigid static occluders only. Five reprojected nearest-texel rays use receiver-plane depths with retained fragment bias; grazing/out-of-range planes retain centre-depth comparison. Smooth normals approximate the tangent plane. Windy alpha crowns and inhabitants receive lamp light but do not cast moving lamp shadows. Existing celestial map remains the dynamic shadow source.',
  },
  {
    id: 'exact-zero-punctual-light-culling',
    owner: 'shaders/punctualLightCulling',
    sources: ['src/shaders/punctualLightCulling.ts'],
    coordinateSpaces: ['view-space light direction and distance'],
    colorSpace: 'unchanged linear incident radiance',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'no depth changes; retains host material state including transparent hosts',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'WebGL zero-initialized diagnostic reference bool; no production writer',
    timeSource: 'none',
    cacheKey: 'three-source-default',
    disposalOwner: 'process lifetime, installed before compilation in App.tsx',
    fallbackMaterial: 'stock equations for every non-Standard/Physical material',
    notes:
      'Skips only exact-zero point/spot BRDF contributions. Compact ascending Standard/Physical loops for unshadowed/unmapped punctual lights; other materials and shadow/map branches retain stock unrolling. No light removal, intensity threshold, material hook, extra draw or camera-dependent variant.',
  },
  {
    id: 'generated-geometry-normal-layer',
    owner: 'GeneratedGeometrySurface.createGeneratedSurfaceMaterial',
    sources: ['src/components/models/GeneratedGeometrySurface.tsx'],
    coordinateSpaces: [
      'authored UV0 with its texture transform',
      'atlas UV1',
      'view-space tangent frame',
    ],
    colorSpace: 'linear normal vectors; host material owns albedo and output conversion',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'inherits the original opaque MeshStandardMaterial depth test and write',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'isolated material clone; authored normal sampler, transform and scale remain shared with the host',
    timeSource: 'none',
    cacheKey: '{hostKey}_millos-tripo-authored-normal-v1',
    disposalOwner: 'GeneratedGeometrySurface and LoadedSurfaceMesh cleanup effects',
    fallbackMaterial: 'original authored geometry and MeshStandardMaterial',
    notes:
      'Runs the host injection first, including machine wear or world-surface treatment. Appends the authored UV0 normal after the atlas normal chunk. Without an authored normal map, the clone retains the host key and standard atlas normal path.',
  },
  {
    id: 'optimized-analytic-sky',
    owner: 'OptimizedSkySystem',
    // skyClouds.ts owns the cloud GLSL (SKY_CLOUD_GLSL) the dome compiles.
    sources: ['src/components/environment/OptimizedSkySystem.tsx', 'src/shaders/skyClouds.ts'],
    coordinateSpaces: ['local sky direction', 'camera-centred world transform'],
    colorSpace: 'linear uniforms to Three.js output color space',
    // Tone mapped from v5. The composer mounts from `medium` upward and applies
    // the curve to the composite, where `toneMapped` is inert, so only `low`
    // was leaving the sky off a curve every fogged surface it meets is on.
    toneMapping: 'three-chunk',
    fog: 'none',
    transparency: 'opaque',
    depthBehavior: 'BackSide, depth test and write disabled, sky render order',
    // OptimizedFactoryEnvironment mounts the sky on every tier; nothing mounts SkySystem.
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'OptimizedSkySystem memoized material; uAtmSky and uAtmClouds are the shared atmSky and atmClouds visual-term objects',
    timeSource: 'simulation',
    cacheKey: 'millos-optimized-sky-v16',
    disposalOwner: 'React scene lifetime',
    fallbackMaterial: 'scene background and fog color',
    notes:
      'v15: the dome deepens toward the zenith, lays a milky band on the horizon and warms the sun side at a low sun (uAtmSky); low cloud fades to the horizon colour and cirrus stretches and cumulus towers rise (uAtmClouds, in skyClouds.ts). Both terms at 0 are v14.',
  },
  {
    id: 'ridge-aerial-perspective',
    owner: 'OptimizedSkySystem',
    sources: ['src/components/environment/OptimizedSkySystem.tsx'],
    coordinateSpaces: [
      'world normal',
      'object-rest geology',
      'vertex albedo',
      'normalised ridge height',
      'metre-space woodland crowns with fragment-footprint filtering',
      'object-rest alpine gullies and slope-aware snow accumulation',
    ],
    colorSpace: 'linear uniforms to Three.js output color space',
    toneMapping: 'three-chunk',
    // Per-ring aerial extinction separates the remote optical horizon from
    // two world-anchored foothill ranges. Their colour fades before the far plane.
    fog: 'none',
    transparency: 'opaque',
    depthBehavior: 'FrontSide, depth test ON and depth write ON for all solid terrain rings',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'OptimizedSkySystem memoized per-ring materials; uAtmHills is the shared atmHills visual-term object',
    timeSource: 'simulation',
    cacheKey: 'millos-ridge-aerial-geology-v38',
    disposalOwner: 'OptimizedSkySystem cleanup effect',
    fallbackMaterial: 'flat vertex-coloured basic ridge',
    notes:
      "The atmHills term is authored OFF (a candidate: its blind read against the plain hills was a tie in all four scenes, D-064); at 1 it draws as follows. v35 (uAtmHills, ATM_HILL_PROFILE): on the anchored foothills the parcels become hedged holdings of one to four per block (rows of varying height, T-junctions), with stubble, plough, rows and damp tone, field contrast falling up the slope, copses at block corners and hedge trees along the hedges, and toward a low sun the key goes unwrapped and warm. v38 (inside atmHills only): a hedge is its own field's crop darkened (0.55), so never bluer than it; hedges, hedge trees, copses and crop contrast fade with view distance (250-450 m), to a quarter on the mid ring (uHedgeRingKeep) and toward the crest; a hedge draws at most 2 px wide and fades out under about a pixel of true width; about a third of holdings read stubble or olive. v35 also built a blend at the near ring's foot (to the site's edge grass, radiance 1.6x, haze shed over its first 46 m). Since v37 that blend rides the atmHillFoot term (uAtmHillFoot), authored OFF: at noon it took about 20 levels off the village seam but left a hard edge, and at 17.25 a blind judge read it as a bright band above the lawn. The anchored valley veil is 0.16 at noon; 0.05 was tried in v35 and did not move the pale strip in farm, which is the mid ring's distance haze. v36 (uAtmNightHaze, RIDGE_NIGHT_AIR, authored on): after dark night air is added in front of every ring, 0.09 at 200 m to 0.17 at 550 m of the horizon (v38: the horizon luminance times (1.05, 1.15, 2.0), 0.04 to 0.07, so the air takes the sky hue just above the horizon and the near hill stays under the far peaks), none on the hill foot, so the hills keep their shape against the sky. The `far` material now draws only the legacy wall, which is hidden unless the atmRange term is 0; the drawn far range is alpine-range-heightfield.",
  },
  {
    // The far range as drawn since 2026-12-09: a heightfield in place of the
    // 55 m ring wall, which stays built as the `atmRange` paired control.
    id: 'alpine-range-heightfield',
    owner: 'OptimizedSkySystem far-mountain-ring',
    sources: [
      'src/components/environment/OptimizedSkySystem.tsx',
      'src/components/environment/alpineRange.ts',
    ],
    coordinateSpaces: [
      'object-rest metres of a camera-translated ring, so object normals are world normals',
      'baked per-vertex land-cover albedo, snow weight, sky view and eight-direction horizon (alpineRange.ts)',
      'view distance and world view vector for aerial extinction and forward scatter',
      'fragment footprint (dFdx/dFdy of position) for the derivative relief',
    ],
    colorSpace:
      'linear vertex albedo and uniforms through explicit tonemapping and colorspace chunks',
    // A raw ShaderMaterial with `toneMapped: true`; the fragment includes
    // <tonemapping_fragment> and <colorspace_fragment> itself, as the ridge does.
    toneMapping: 'three-chunk',
    // Its own per-channel aerial term and valley mist; `fog: false`.
    fog: 'none',
    transparency: 'opaque',
    depthBehavior: 'FrontSide, depth test and write on, RENDER_ORDER.mountains - 20',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'OptimizedSkySystem memoized material, written by the ridge frame loop; uAtmHorizonWeightA/B set per frame by alpineHorizonWeights; uDetailStrength is WORLD_SURFACE_STRENGTH, uSnowStrength RIDGE_SNOW_STRENGTH, uAtmRangeShadow the atmRangeShadow visual term',
    timeSource: 'simulation',
    cacheKey: 'millos-alpine-range-v7',
    disposalOwner: 'OptimizedSkySystem cleanup effect (ridgeMaterials.all)',
    fallbackMaterial: 'the legacy far ring wall under the ridge material (atmRange 0)',
    notes:
      'The cast shadow is the baked horizon toward the sun against its elevation, interpolated over eight azimuths in the vertex stage; no shadow map. About 59k triangles, one draw per pass. The valley mist at the foot is 0.42; 0.12 was tried on 2026-12-09 and did not move the pale strip in farm. v6: after dark the atmNightHaze term (uAtmNightHaze, RIDGE_NIGHT_AIR.alpine) adds the hills night air over the range own haze, so the peaks stand paler than the near hill.',
  },
  {
    // The hill town takes its foothill's distance haze, not scene fog.
    id: 'near-city-anchored-aerial',
    owner: 'NearHorizonCity',
    sources: [
      'src/components/environment/NearHorizonCity.tsx',
      'src/components/environment/townLight.ts',
    ],
    coordinateSpaces: [
      'radial view distance (atmosphericFog vFogViewPosition) against RIDGE_ANCHORED_AERIAL distances',
      'instance-local metres above the lowest face for the contact shade',
    ],
    colorSpace:
      'MeshStandardMaterial pipeline; haze toward scene fog.color. Roofs and plinths compose this hook with the world-surface treatment under the stone-v1 suffix. Window colour and emission are separate sRGB maps.',
    toneMapping: 'material-pipeline',
    // Replaces <fog_fragment> with the anchored ridge's per-channel term.
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'standard opaque depth',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'shared RIDGE_ANCHORED_AERIAL_SPAN (OptimizedSkySystem) and the module CITY_CLEAR_AIR ref, mounted town height and occlusion atlas',
    timeSource: 'none',
    cacheKey: 'millos-near-city-aerial-v9',
    disposalOwner: 'NearHorizonCity module-lifetime materials and layout-effect atlas cleanup',
    fallbackMaterial: 'the same city materials under scene FogExp2',
  },
  {
    // The near and mid hill rings as lowland country: a baked layout of fields,
    // hedges and woods, lit and hazed as the lawn in front of it is (D-142).
    id: 'hill-country',
    owner: 'environment/hillCountry',
    sources: ['src/components/environment/hillCountry.ts'],
    coordinateSpaces: [
      'world XZ for the baked country layout',
      'radial view distance for the haze',
    ],
    colorSpace: 'MeshStandardMaterial pipeline; the layout texture is sRGB albedo',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'standard opaque depth',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'the atmCountry and atmHillAir visual terms, shared by reference',
    timeSource: 'none',
    cacheKey: 'millos-atm-hill-country-v9',
    disposalOwner: 'module lifetime (the hill ring materials)',
    fallbackMaterial: 'the ridge material without the country layout',
  },
  {
    // The town on the near hill and the dressing of the hill itself (houses,
    // farmsteads, garden walls, crowns): the village's render-and-pantile
    // language at distance, hazed as the hill it stands on. The crowns reuse the
    // scene's foliage material; their program key is that material's own key
    // plus `_hillair_v1` (HILL_FOLIAGE_CACHE_SUFFIX), a constant.
    id: 'hill-town',
    owner: 'environment/hillTown',
    sources: ['src/components/environment/hillTown.ts'],
    coordinateSpaces: [
      'building-local metres for storey bands, windows and eaves shade',
      'radial view distance for the haze',
    ],
    colorSpace: 'MeshStandardMaterial pipeline; wall and roof colours ride a vertex colour',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'standard opaque depth',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'the atmCityTown and atmHillDress visual terms, shared by reference',
    timeSource: 'none',
    cacheKey: 'millos-hill-town-v2',
    disposalOwner: 'module lifetime (the town and hill-dressing materials)',
    fallbackMaterial: 'the earlier block city (atmCityTown 0)',
  },
  {
    // Registered in the DEFECT 2 sweep. The moon shares a file with the two sky
    // contracts above but is a separate program with its own cache key, its own
    // uniform and its own depth state, so folding it into either would have
    // described neither accurately.
    id: 'procedural-moon',
    owner: 'OptimizedSkySystem moon disc',
    sources: ['src/components/environment/OptimizedSkySystem.tsx'],
    coordinateSpaces: ['object UV over the moon quad'],
    colorSpace: 'linear lunar albedo through Three.js output',
    // `toneMapped: false`. The disc is camera-locked past every fog model and
    // is authored at display brightness rather than as a scene radiance, so the
    // curve would only crush the maria contrast that makes it read as a moon.
    toneMapping: 'disabled-emissive',
    fog: 'none',
    transparency: 'alpha',
    depthBehavior: 'depthTest true, depthWrite false, sun/moon render order behind mountains',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'module-level moonMaterial, single `opacity` uniform driven by the day cycle',
    timeSource: 'simulation',
    cacheKey: 'millos-procedural-moon-v2',
    disposalOwner: 'module lifetime',
    fallbackMaterial: 'opacity 0, the disc simply does not draw',
  },
  {
    id: 'atmospheric-fog-chunk',
    owner: 'shaders/atmosphericFog',
    sources: ['src/shaders/atmosphericFog.ts'],
    coordinateSpaces: ['view-space depth', 'reconstructed world height'],
    colorSpace: 'renderer fog color uniform',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior:
      'no depth state; a global ShaderChunk override installed in App.tsx module scope',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'THREE.FogExp2 on the scene, driven by OptimizedSkySystem; the SIGN of fogDensity carries the atmAerial control (negative = one scalar factor), the magnitude is the density',
    timeSource: 'none',
    cacheKey: 'three-source-default',
    disposalOwner: 'process lifetime',
    fallbackMaterial: 'stock three fog chunks',
    notes:
      'The fog factor is per channel (FOG_SPECTRAL_WEIGHTS 0.84 / 1.0 / 1.17, green the reference): blue goes to the haze first. fogFactorAt is the CPU twin and takes the channel.',
  },
  {
    id: 'display-toe-tone-mapping-chunk',
    owner: 'shaders/displayToeToneMapping',
    sources: [
      'src/shaders/displayToeToneMapping.ts',
      'src/components/environment/DisplayToneMapping.ts',
    ],
    coordinateSpaces: ['scene-referred linear colour after exposure'],
    colorSpace: 'linear in, linear out (before the sRGB output transfer)',
    toneMapping: 'three-chunk',
    fog: 'none',
    transparency: 'opaque',
    depthBehavior:
      'no depth state; a global ShaderChunk override installed in App.tsx module scope',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'none on low (strength 1, hue-true 1); on the composer DISPLAY_TOE_STRENGTH, written by PostProcessing, and HUE_TRUE_TOE (uniform litHueTrue), written by the litHueTrueToe visual term',
    timeSource: 'none',
    cacheKey: 'three-source-default',
    disposalOwner: 'process lifetime',
    fallbackMaterial: 'stock three NeutralToneMapping',
    notes:
      'LiftedNeutralToneMapping( color, strength, hueTrue ) mixes stock Neutral toward litHueTrueNeutral, a toe and shoulder on the max channel that keeps hue; hueTrue 0 is stock Neutral plus the lift, bit for bit. Low has no control for it.',
  },
  {
    // Two cascades of the ONE sun (D-014) in one map, and a smooth filter.
    id: 'sun-shadow-cascade-chunks',
    owner: 'shaders/sunShadowChunks with SunShadowRig and sunCascades',
    sources: [
      'src/shaders/sunShadowChunks.ts',
      'src/components/environment/SunShadowRig.tsx',
      'src/components/environment/sunCascades.ts',
    ],
    coordinateSpaces: [
      'sun shadow-map coordinates in a 2 x 1 atlas: tile 0 the outer fit, tile 1 an inner box ahead of the camera, inner.xy = outer.xy * s + b',
      'row 3 of directionalShadowMatrix[0] as a stash (elements 3, 7, 11: s, b.u, b.v; 15: mode), which is (0, 0, 0, 1) for any orthographic shadow matrix and is restored before use',
    ],
    colorSpace: 'no colour; the directional shadow visibility only',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior:
      'no depth state; a global ShaderChunk override of shadowmap_pars_vertex, shadowmap_vertex and the PCF getShadow in shadowmap_pars_fragment, installed at SunShadowRig module scope. The inner cascade is a second viewport of the same light and map, not a second light',
    // `low` has no shadow pass, so the chunks compile out there (no USE_SHADOWMAP).
    qualityVariants: ['medium', 'high', 'ultra'],
    uniformOwner:
      "three's directionalShadowMatrix[0], whose row 3 sunCascades writes each refit; the shdFilter and shdCascade visual terms switch the stash mode, not a uniform; shdBoxFit switches the single map's box between per-axis and square; shadow.radius above 1.5 selects the stock disc",
    timeSource: 'none',
    cacheKey: 'three-source-default',
    disposalOwner:
      'process lifetime for the chunks; SunShadowRig uninstalls the cascade overrides on unmount',
    fallbackMaterial:
      'stock three five-tap PCF (mode 3, shdFilter 0) on one cascade (shdCascade 0, or medium)',
    notes:
      'The filter is a 4-tap bilinear tent (Castano) in place of the IGN Vogel disc, at one texel; above shadow.radius 1.5 the stock disc takes over. The atlas test and texel sizes come from textureSize( shadowMap, 0 ): three binds a directional shadowMapSize to the square tile. The inner cascade runs on high and ultra only: on medium it cost 70-82 draws and about 420k shadow triangles, and medium keeps one 2048 map. A changed three anchor throws rather than no-ops.',
  },
  {
    // Ground contact without a screen-space pass: a top-down bake, read in aomap_fragment.
    id: 'contact-occlusion-receiver',
    owner: 'shaders/contactOcclusion with ContactOcclusionBake',
    sources: [
      'src/shaders/contactOcclusion.ts',
      'src/components/environment/ContactOcclusionBake.tsx',
    ],
    coordinateSpaces: [
      'world position and world normal reconstructed from vViewPosition and viewMatrix',
      'world XZ over the bake region (x -250, z -200, 440 m square, 2048 texels, 21.5 cm a texel)',
    ],
    colorSpace:
      'scales linear indirect diffuse (and 0.6 of it on indirect specular for STANDARD); the sun direct term is never touched',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior:
      'no depth state; appended to three aomap_pars_fragment and aomap_fragment for STANDARD, LAMBERT and PHONG programs, installed at ContactOcclusionBake module scope. The bake itself is a one-off set of scene renders and quads into its own target',
    // The receiver compiles into every tier's programs; the map is baked only off `low`.
    qualityVariants: ['medium', 'high', 'ultra'],
    uniformOwner:
      'shdContactMap, added to ShaderLib.{standard,physical,lambert,phong}.uniforms as one shared ExternalTexture whose clone() is itself, pointed at the bake target by ContactOcclusionBake; shdContact visual term',
    timeSource: 'none',
    cacheKey: 'three-source-default',
    disposalOwner: 'process lifetime for the chunks; ContactOcclusionBake owns the bake targets',
    fallbackMaterial:
      'unbaked, low, or shdContact 0: nothing is bound, the sampler reads 0 and the receiver is open',
    notes:
      'HELD OFF (shdContact authored 0 after a blind read lost tank-farm); off, nothing is baked. Only near-horizontal receivers (normal y above about 0.95) within 0.5 m of their texel top take it, so a thing darkens the ground at its foot and walls take none; overhangs count only if grounded against three peeled underside layers. One bilinear fetch and four texelFetches per receiving fragment; no per-frame pass.',
  },
  {
    // Pre-existing global light-assembly edits, contracted in the 2026-12-09
    // integration because the work changed them and new families depend on
    // their defines (MILLOS_SUN_BACKLIT, MILLOS_SUN_OCCLUDED).
    id: 'interior-lighting-chunks',
    owner: 'shaders/interiorLighting with IndoorSkyOcclusion',
    sources: [
      'src/shaders/interiorLighting.ts',
      'src/components/performance/IndoorSkyOcclusion.tsx',
    ],
    coordinateSpaces: [
      'world X line for the ceiling banks (lights with decay 0), clipped to the receiver horizon',
      'world position against the hall footprint and the pitched deck for the roof term and the indoor sky visibility',
      'geometric (non-perturbed) normal against the light direction for the sun-facing gate',
    ],
    colorSpace: 'linear incident and indirect radiance inside the standard light assembly',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior:
      'no depth state; global ShaderChunk edits to lights_pars_begin, lights_fragment_begin, lights_fragment_end and lights_fragment_maps, installed in App.tsx module scope',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      "three's own light uniforms; no uniform of its own. litIndoorSky, litSunFacing and litNightPools are define switches: IndoorSkyOcclusion tags every lit material with MILLOS_INDOOR_SKY_OFF, MILLOS_SUN_FACING_OFF or MILLOS_NIGHT_POOLS_OFF, which recompiles it through material.defines",
    timeSource: 'none',
    cacheKey: 'three-source-default',
    disposalOwner: 'process lifetime',
    // No single switch restores stock three: each term has its own, or none.
    fallbackMaterial:
      'per term only: the banks fall back to stock point lights under perfDebug.disableInteriorLightBanks (decay 2); the indoor sky visibility, the sun-facing gate and the night pools compile out under litIndoorSky 0, litSunFacing 0 and litNightPools 0; the PMREM diffuse removal, metal multi-scatter, litDomeGain and the low-tier roof term have no control',
    notes:
      'lights_fragment_maps: the PMREM no longer feeds diffuse irradiance (marker litDiffuseEnvironment); the hemisphere is the only daylight fill. lights_fragment_end (prepended): indoor sky visibility on irradiance, iblIrradiance and radiance (litNightPools also lifts it in the roof zone, world height 14 to 17 m and above, for faces that do not look up), metal multi-scatter fed from the fill, and litDomeGain on smooth dielectrics. lights_fragment_begin: bank line incident (night pools: direct light modulated on the 14 m fitting grid below the fitting plane, none above it, a smaller floor bounce; weighted by the bank colour so noon is exact), the roof term on programs without USE_SHADOWMAP, then on every directional light the sun-facing gate (off under MILLOS_SUN_BACKLIT or MILLOS_SUN_FACING_OFF) and the MILLOS_SUN_OCCLUDED factor where a material defines it. litHallLowSun (2026-12-11): shared uniforms litHallFillSky and litHallFillGround (vec3) and litHallKey (vec2), held by reference in the built-in three uniform libraries; inside the hall at dusk the key gate after the glazing gate divides part of the low-sun key gain back out and lights_fragment_end gives back the hue step of the fill. Zero at noon, at night and outside the hall.',
  },
  {
    id: 'water-family',
    owner: 'OptimizedExterior.WaterNetwork',
    sources: ['src/components/exterior/OptimizedExterior.tsx'],
    coordinateSpaces: ['object UV', 'world position', 'world normal', 'view direction'],
    colorSpace: 'linear uniforms to Three.js output color space',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'alpha',
    depthBehavior: 'depthTest true, depthWrite false, named water render order',
    qualityVariants: ['low', 'medium'],
    uniformOwner: 'WaterNetwork memoized preset materials',
    timeSource: 'simulation',
    cacheKey: 'millos-water-family-v3',
    disposalOwner: 'WaterNetwork cleanup effect',
    fallbackMaterial: 'opaque calibrated water body color',
  },
  {
    // Registered in the DEFECT 2 sweep. This is a SECOND live water family,
    // distinct from `water-family` above: `FactoryExterior` is lazily mounted by
    // MillScene alongside `OptimizedExterior`, so both programs can be resident
    // in the same frame. See the note in UNCONTRACTED_SHADER_SITES about which
    // camera this lands under.
    id: 'authored-exterior-water',
    owner: 'FactoryExterior.AnimatedWater',
    // waterAppearance.ts owns the per-body optics, glint, sky-mirror, bank-echo
    // and wind-lane profiles formatted into this GLSL, and their term objects.
    sources: [
      'src/components/FactoryExterior.tsx',
      'src/utils/waterOptics.ts',
      'src/shaders/canalMirror.ts',
      'src/shaders/rainRings.ts',
      'src/utils/waterAppearance.ts',
    ],
    coordinateSpaces: [
      'object UV',
      'world position',
      'analytic ripple normal, its metre-scale trains warped by value noise',
      'view direction',
      'world positions of the fixed lamp lenses (WATER_GLINT.lamps) baked into the GLSL',
    ],
    colorSpace: 'linear uniforms through explicit tonemapping and colorspace chunks',
    // The fragment shader ends with `#include <tonemapping_fragment>`,
    // `#include <colorspace_fragment>` and `#include <fog_fragment>` by hand,
    // so the >1.0 specular glitter rolls off on the `low` path where no
    // composer is mounted to catch it, and scene fog lands after the colorspace
    // chunk as it does in three's own materials.
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'alpha',
    depthBehavior:
      'opaque on Low/unbacked water, single-pass DoubleSide transparent/depthWrite false on actual river bed/apron/film',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'UnifiedWaterSurfaceMaterial owns bed/film optics; ExteriorLampDriver supplies the dimmer; WaterAnimationManager owns shared admitted phase and writes WATER_GLINT_DIRECTION / WATER_GLINT_COLOUR (sun by day, moon after dark); the watOptics, watGlint, watRiffle, watSkyMirror, watBankEcho, watLanes and watLowSun visual terms are shared objects from waterAppearance.ts; High/Ultra junction service owns cached incident reflection',
    // Render seconds since 2026-11-07, held while paused, under reduced motion
    // and during holdFrame; weather and daylight still follow the game clock.
    timeSource: 'render-visual-only',
    cacheKey: 'millos-unified-water-v46',
    disposalOwner: 'AnimatedWater cleanup effect disposes and deregisters',
    fallbackMaterial: 'flat calibrated deep-water colour',
    notes:
      'v37-v38: per-body optics and turbidity, a glitter path to the sun or moon, river riffle and pool, canal mirror, sky mirror by angle, a key-lit far-bank echo, wind lanes and a lattice-free metre ripple; at a low sun a warm sun side and dim anti-solar mirror; after dark, lamp-lens reflections gated on uDaylight replace the canal ribbon. v39: watLowSun drops the low-sun body and mirror scales, so at a low sun the body follows uDaylight and the mirror takes the dome shape (upperBlend, zenithDeep) of the sky horizon and zenith uniforms under the frame exposure, with a narrow warm fan toward the sun; lamp glints fade with plan distance (120-160 m). v40: under watLowSun the mirror share follows the view angle (0.45 at moderate angles, full edge-on), the body keeps 0.6, the dome shape leans to the horizon colour with a little key warmth across the near-horizon mirror, and the land echo lobes are calmed. v41: the angle ramp spans about 5 to 30 degrees of grazing angle with a 0.28 floor on ponds, the dome shape gives back part of the zenith blue, the body takes a cool grey under the term, and the broad near-horizon warmth stays off the ponds (only the sunward fan). No envMap: reflection comes from the analytic sky uniforms (plus the High/Ultra junction capture), so it cannot stack with the PMREM.',
  },
  {
    id: 'terrain-splat-and-displacement',
    owner: 'TerrainMaterial',
    // groundCharacter.ts owns the character bake the v16 program samples and
    // the blade-lean GLSL (GRASS_BLADE_LEAN_GLSL) it compiles.
    sources: [
      'src/components/terrain/TerrainMaterial.tsx',
      'src/components/terrain/groundCharacter.ts',
      'src/utils/concreteSlab.ts',
      'src/utils/surfaceGrit.ts',
    ],
    coordinateSpaces: [
      'object position',
      'world position',
      'splat UV, which also addresses the 1024 ground-character map',
      'view-space normal for the blade lean',
    ],
    colorSpace: 'MeshStandardMaterial pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'standard depth with named decal bias',
    // MillScene mounts the terrain on every tier once the site is ready;
    // TerrainGround only withholds the surface maps on `low`.
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'TerrainMaterial stable uniform refs; uTerGround, uTerRelief, uTerSheen, uTerBlade and uMatHardstanding are shared visual-term objects, uSurfStrength is WORLD_SURFACE_STRENGTH',
    timeSource: 'simulation',
    cacheKey: 'terrain_v17_{disp|nodisp}_cloud1_meadow1_ridge1',
    disposalOwner: 'TerrainMaterial cleanup effect',
    fallbackMaterial: 'calibrated grass MeshStandardMaterial',
    notes:
      'v16: one RGBA ground-character tap (lush, dry and lawn tint, mown stripes, undulation normal, grazing sheen, blade lean) replaces the sun-warm gate; paved channels take a neutral brightness drift only; the hardstanding wear (concreteSlab.ts millosHardstandingWearFw) runs where the hardstanding weight exceeds 0.002. Carries the composed water-bed-caustics term and its wet-silt bed under this key.',
  },
  {
    // D-020. Own injection on the lake basin (applyWaterCaustics); the river
    // bed composes the same term into TerrainMaterial's program instead.
    id: 'water-bed-caustics',
    owner: 'FactoryExterior lake basin bed and TerrainMaterial river bed',
    sources: ['src/utils/waterCaustics.ts', 'src/components/FactoryExterior.tsx'],
    coordinateSpaces: ['world position', 'screen-space footprint (fwidth)'],
    colorSpace: 'MeshStandardMaterial pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'standard opaque depth',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'shared WATER_VISUAL_TIME, WATER_WIND, WATER_CAUSTIC_STRENGTH and WATER_BED_WET_STRENGTH (watBedWet visual term) refs',
    timeSource: 'render-visual-only',
    cacheKey: 'millos-lake-bed-caustics-v2',
    disposalOwner: 'FactoryExterior module-lifetime LAKE_BED_MATERIAL',
    fallbackMaterial: 'the bed lit without caustics (WATER_CAUSTIC_STRENGTH 0 on Low)',
    notes:
      'Composed into terrain-splat-and-displacement (TerrainMaterial v16) for the river bed, so that program carries this time source and uniforms under the terrain cache key. After lights_fragment_end the caustic gain scales the direct light at unchanged mean; v2 then darkens the direct and indirect diffuse under water (to 0.7 by WATER_BED_WET.wetDepth) and desaturates it toward silt with depth.',
  },
  {
    // A wet band above the waterline on the lake bank and the river's sediment margin.
    id: 'water-shore-wetness',
    owner: 'FactoryExterior LAKE_BANK_MATERIAL and RIVER_SHORE_MATERIAL (applyShoreWetness)',
    sources: ['src/utils/waterAppearance.ts', 'src/components/FactoryExterior.tsx'],
    coordinateSpaces: [
      'world XZ for the tide-mark wander',
      'lake bank: the watShore attribute, metres from the waterline across the bank (organicLakeGeometry.ts)',
      'river shore: world height above uWatShoreLevel',
    ],
    colorSpace: 'linear albedo and roughness modulation inside MeshStandardMaterial',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    // The river-shore host is transparent; the lake bank is opaque.
    transparency: 'alpha',
    depthBehavior:
      'host state kept: lake bank opaque, depth test and write on; river shore transparent, depthWrite false, POLYGON_OFFSET.subtle',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'shared WATER_SHORE_WET_STRENGTH (watShoreWet visual term) as uWatShoreWet; a per-material uWatShoreLevel',
    timeSource: 'none',
    cacheKey: 'millos-water-shore-wet-v2-{attribute|height}',
    disposalOwner: 'FactoryExterior module-lifetime materials',
    fallbackMaterial: 'the same MeshStandardMaterial without the band (watShoreWet 0)',
    notes:
      'After color_fragment the band multiplies diffuseColor by up to 0.52 with a faint drift-line tint at its top; after roughnessmap_fragment roughness falls to at most 0.32 in the band.',
  },
  {
    id: 'village-edge-feather',
    owner: 'VillageArea',
    sources: ['src/components/VillageArea.tsx'],
    coordinateSpaces: ['world position', 'object UV'],
    colorSpace: 'MeshStandardMaterial pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'alpha',
    depthBehavior: 'named moderate depth bias at a physical cobble datum',
    qualityVariants: ['high', 'ultra'],
    uniformOwner: 'module-level immutable material',
    timeSource: 'none',
    cacheKey: 'villageCobble_feather_v4',
    disposalOwner: 'application material library lifetime',
    fallbackMaterial: 'tinted cobble MeshStandardMaterial',
  },
  {
    // Registered in the DEFECT 2 sweep, specified by the infrastructure author.
    id: 'factory-slab-detail',
    owner: 'OptimizedFactoryInfrastructure',
    sources: [
      'src/components/infrastructure/OptimizedFactoryInfrastructure.tsx',
      'src/utils/surfaceGrit.ts',
      'src/textures/factoryFloorMacro.ts',
    ],
    coordinateSpaces: [
      'slab UV',
      'slab metres (UV x tile repeat x joint pitch) for the grit',
      'view-space normal from a constant world tangent frame',
    ],
    colorSpace: 'sRGB detail sampler decoded by the GPU, ratio blend in linear',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'opaque slab, depth test and write on',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'module-level FLOOR_DETAIL_UNIFORMS',
    timeSource: 'none',
    cacheKey: 'millos-floor-detail-v6',
    disposalOwner: 'module lifetime',
    fallbackMaterial: 'macro map only',
  },
  {
    id: 'factory-glazing-fresnel',
    owner: 'OptimizedFactoryInfrastructure',
    sources: ['src/components/infrastructure/OptimizedFactoryInfrastructure.tsx'],
    coordinateSpaces: [
      'view-space geometry normal and view direction',
      'world-space face normal and fragment position (which side of the hall the eye is on)',
      'instance translation and object-space unit box (per-light seed, tilt and bow)',
      'v5: pane metres from the instance scale (vHalPane), and the light key from its origin snapped to 0.5 m (GLAZING_KEY_SNAP, GLAZING_KEY_PHASE)',
    ],
    colorSpace:
      'linear PMREM radiance (getIBLRadiance), hemisphere and directional irradiance composited before tone mapping',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'alpha',
    depthBehavior: 'transparent panes, depth test on, depth write off',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'module-level GLAZING_FRESNEL_STRENGTH, GLAZING_V3 and GLAZING_V4, mirrored on userData.glazingFresnel, userData.glazingV3 and userData.glazingV4; GLAZING_V5, GLAZING_V5_DIRT and GLAZING_V5_HORIZON are the halGlazing, halGlassDirt and halGlassHorizon visual terms (uHalGlazing, uHalGlassDirt, uHalGlassHorizon); uGlazeNightGlow is the shared EXTERIOR_LAMP_LEVEL',
    // EXTERIOR_LAMP_LEVEL follows the day cycle (v5's part-drawn blinds at night).
    timeSource: 'simulation',
    cacheKey: 'millos-glazing-fresnel-v6b',
    disposalOwner: 'module lifetime',
    fallbackMaterial: 'the flat film at the authored opacity (strength 0)',
    notes:
      'v5 composites after v4 from the same lit colour: coated outer face mirroring sky, horizon band and lit ground, the sun glint, a green-grey body, per-light dirt, and a blind in one light in five lit by the hall at night. v4 runs only while uHalGlazing is below 0.999; halGlazing 0 is exactly v4. Not composed with the world surface: the key is bare.',
  },
  {
    id: 'factory-roof-space-occlusion',
    owner: 'OptimizedFactoryInfrastructure applyRoofSpaceOcclusion',
    sources: ['src/components/infrastructure/OptimizedFactoryInfrastructure.tsx'],
    coordinateSpaces: [
      'world metres (vHalWorld, through instanceMatrix and modelMatrix) against the truss lines, wall planes, purlin pitch and the pitched deck height',
      'fwidth of the purlin coordinate, fading the purlin line under a pixel',
    ],
    colorSpace: 'scales linear reflected light after aomap_fragment; no colour of its own',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'opaque liner, purlins and trusses, depth test and write on',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'HAL_ROOF_AO (halRoofAO visual term) as uHalRoofAO; a per-material uHalRoofAOWeights (truss, wall, purlin, depth) from ROOF_SPACE_OCCLUSION',
    timeSource: 'none',
    cacheKey: 'hal-roof-ao-v2',
    disposalOwner: 'module lifetime (MATERIALS)',
    fallbackMaterial: 'the same roof-space materials unoccluded (halRoofAO 0)',
    notes:
      'On factory-roof-liner, factory-roof-purlin and factory-roof-truss: scales indirect diffuse and specular by the occlusion and direct diffuse by 0.6 of it. composeWorldSurface runs this first and compiles under hal-roof-ao-v2_{world-surface-key}. The purlins alone define MILLOS_SUN_OCCLUDED as (1 - uHalRoofAO), the interior-lighting-chunks sun factor, so they compile under hal-roof-ao-v2-nosun_{world-surface-key}.',
  },
  {
    id: 'factory-roof-weathering',
    owner: 'OptimizedFactoryInfrastructure applyRoofWeathering',
    sources: ['src/components/infrastructure/OptimizedFactoryInfrastructure.tsx'],
    coordinateSpaces: [
      'world XZ metres (vHalRoof.xyz) for the 4.4 m rolls per batten gap, ponding noise toward the eaves and the parapet silt line',
      'world up-facing of the face normal (vHalRoof.w), so only the deck top takes it',
    ],
    colorSpace: 'linear diffuseColor and roughnessFactor modulation; no texture sampled',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'opaque roof deck, depth test and write on',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'HAL_ROOF_WEATHER (halRoofWeather visual term) as uHalRoofWeather',
    timeSource: 'none',
    cacheKey: 'hal-roof-weather-v2',
    disposalOwner: 'module lifetime (MATERIALS)',
    fallbackMaterial: 'the unweathered factory-roof-deck (halRoofWeather 0)',
    notes:
      'On factory-roof-deck only: after color_fragment a per-roll shade, ponding stains and silt; after roughnessmap_fragment the ponds are 30% smoother. composeWorldSurface runs this first and compiles under hal-roof-weather-v2_{world-surface-key}.',
  },
  {
    id: 'factory-gallery-deck-plate',
    owner: 'OptimizedFactoryInfrastructure',
    sources: ['src/components/infrastructure/OptimizedFactoryInfrastructure.tsx'],
    coordinateSpaces: [
      'world XZ metres for the 2 x 1 m plates, their seams and the 30 mm lozenge pitch',
      'world up-facing of the face normal, so only the deck top takes it',
    ],
    colorSpace: 'linear diffuseColor, roughness and metalness modulation; no texture sampled',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'opaque gallery deck, depth test and write on',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'HAL_DECK_PLATE (halDeckPlate visual term)',
    timeSource: 'none',
    cacheKey: 'hal-deck-plate-v4',
    disposalOwner: 'module lifetime (MATERIALS)',
    fallbackMaterial: 'the old metal factory-gallery-deck (halDeckPlate 0)',
    notes:
      'On factory-gallery-deck only: painted chequer plate with a per-plate shade, seams, raised lozenges and a worn walkway showing bare steel. composeWorldSurface runs this first and compiles under hal-deck-plate-v4_{world-surface-key}.',
  },
  {
    // Registered in the DEFECT 2 sweep. One injection, many cache keys: every
    // caller passes its own CONSTANT literal so each species compiles once, and
    // the shadow variant is a separate MeshDepthMaterial with a `_depth` suffix
    // so the shadow sways in lockstep with the leaves.
    id: 'foliage-wind-sway',
    owner: 'scenery/WindDriver applyWindShader',
    sources: [
      'src/components/scenery/WindDriver.tsx',
      'src/components/scenery/InstancedFoliage.tsx',
      'src/components/FarmArea.tsx',
      'src/components/exterior/GroundCover.tsx',
    ],
    coordinateSpaces: [
      'object-space vertex height',
      'world XZ wind direction',
      'instanced cereal root Z in the field, field selector in world Z',
      'instance matrix basis, inverted as transpose(M3)/scale^2',
      'model matrix basis, reversed the same way as the instance matrix',
    ],
    colorSpace:
      'Linear vertex sway. The cereal hosts also bend the Standard and Lambert view normals before lighting. Standard crop and foliage carry composeWorldSurface at the rest position.',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior:
      'Matching MeshDepthMaterial sway, harvest intake and crop regrowth. Separate depth hosts keep alpha-tested tillers and opaque culms on stable alpha thresholds.',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'Shared WIND_UNIFORMS on render time. FarmHarvester sets the two GRAIN_FEED vectors from the presented plant pose and releases them on unmount.',
    timeSource: 'simulation',
    cacheKey: 'millos_foliage_{kind}_v1',
    disposalOwner: 'module lifetime for the shared materials, WindDriver mounts no resources',
    notes:
      'Standard plants append the world surface key. Grain uses millos_corn_v1_flex1_lamps1, millos_wheat_tillers_v3 and millos_corn_v1_depth. MILL_GRAIN_FLEX and MILL_GRAIN_FEED version the shared bend in all four hosts.',
    fallbackMaterial: 'the same materials, static (uWindStrength 0, both feed strengths 0)',
  },
  {
    id: 'combine-work-lights',
    owner: 'scenery/harvestLights receiveHarvestLight',
    sources: ['src/components/scenery/harvestLights.ts'],
    coordinateSpaces: [
      'presented cab XZ and heading',
      'displaced plant world position',
      'tilled soil world position and normal',
    ],
    colorSpace: 'Warm incident light in linear space, modulated by the receiver albedo.',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'Colour hosts only. No new draw, displacement, cutout or shadow pass.',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'Two presented FarmHarvester rigs and the shared EXTERIOR_LAMP_LEVEL clock.',
    timeSource: 'simulation',
    cacheKey: 'millos_cut_straw_lamps_v1',
    notes:
      'Same receiver on both cereal wind hosts. Ground uses millos_tilled_lamps_v1 with the world surface key.',
    disposalOwner: 'Module lifetime. Each field releases its own axis at unmount.',
    fallbackMaterial: 'Original plant and soil materials in daylight or with a zero heading.',
  },
  {
    // Composed between the wind and the world surface on every leaf, tuft and
    // ground-cover material. The callers fold FOLIAGE_SHADING_VERSION into
    // their composed key, so the literal below is that version.
    id: 'foliage-crown-shading',
    owner: 'scenery/foliageShading applyFoliageShading',
    sources: [
      'src/components/scenery/foliageShading.ts',
      'src/components/scenery/InstancedFoliage.tsx',
      'src/components/exterior/GroundCover.tsx',
    ],
    coordinateSpaces: [
      'crown depth from the encoded normal length (1 + depth, leafCloud.ts encodeFoliageDepth)',
      'world XZ of the instance root, hashed on a 0.5 m cell for the per-tree tone',
      'view-space geometry normal and light direction in the wrapped RE_Direct',
      'ground cover only: world distance from the clump root to cameraPosition',
    ],
    colorSpace:
      'linear: per-tree tint on diffuseColor, transmitted and wrapped light added to directDiffuse, sheen tinted by the leaf hue',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior:
      'opaque alphaTest cards, unchanged; the depth materials carry the wind only, and the ground cover casts no shadow',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'FOL_CROWN (folCrown visual term) as uFolCrown, shared by every composed material',
    timeSource: 'none',
    cacheKey: 'fol7',
    disposalOwner: 'module lifetime for the shared materials',
    fallbackMaterial: 'the same materials lit as standard cards (folCrown 0)',
    notes:
      'Replaces RE_Direct with RE_Direct_Foliage (forward scatter, diffuse transmission and wrap, scaled by the light colour so shadow carries through) and defines MILLOS_SUN_BACKLIT in the fragment, which opts these programs out of the interior-lighting-chunks sun-facing gate. After lights_fragment_end it darkens indirect light toward the crown core. GroundCover adds a vertex fade that shrinks each clump to nothing between GROUND_COVER_FADE and GROUND_COVER_REACH (58-85 m); ground cover is drawn on medium and up only.',
  },
  {
    // Registered in the DEFECT 2 sweep.
    id: 'machine-wear-surface',
    owner: 'machines/machineSurfaces',
    sources: ['src/components/machines/machineSurfaces.ts'],
    coordinateSpaces: [
      'world Y above the machine base',
      'object-space normal',
      'view-space normal',
      'MCH_SILO_SHEETS: world XZ angle about the bin axis (vMachineAxis) and world Y for the sheet bays, courses, laps and weep columns',
    ],
    colorSpace: 'linear grime/dust/bare tints mixed into diffuseColor inside MeshStandardMaterial',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'opaque machine bodies, depth test and write on',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'per-material closure captured by applyMachineWear, mirrored on userData.machineWear; the galvanised silo materials also share the module-level SILO_FLOOD_LIGHT / SILO_FLOOD_COLOR, written by SiloFloodlights when the flood level changes, and the mchSiloSheets / mchSiloWeather visual terms as uMchSheets / uMchWeather',
    timeSource: 'none',
    cacheKey: 'machineWear_v12_film1',
    disposalOwner: 'module lifetime (MACHINE_MATERIALS library)',
    fallbackMaterial: 'the same MeshStandardMaterial with no wear injection',
    notes:
      "The silo drum and skirt define MCH_SILO_SHEETS (bolted sheet courses and laps, then height weathering, splash, weather face and rust weeps), which enters the program key through material.defines. Its #ifdef blocks are in the text every worn material receives, so the literal key went to v8 with them. The wall stiffeners (siloStiffener) define MCH_SEAM_FILTER: their normal hands over to the bin radial normal as the flank's drawn width (proud depth over the fwidth of the radius about vMachineAxis) falls from 3 px to 1.2 px, so a sub-pixel flank shades as the drum; the silo ladder cage (siloCage) defines MCH_SUBPIXEL_FADE, handing its yellow over to a matt drum grey by the same footprint (uMchFadeWidth, uMchFadeColour); key v9, visual term mchSeamFilter as uMchSeamFilter for both. v10: the galvanised sky glow divides the low-sun key gain back out (uKeyLowSunGain, the shared LOW_SUN_KEY_GAIN_APPLIED object from keyLight.ts) under the mchAureoleKey term (uMchAureoleKey), so raising the key at a low sun does not widen the clipped band on the drums. v11: a highlight shoulder on the galvanised specular at a low sun (SILO_SPEC_SHOULDER, term mchSpecShoulder as uMchSpecShoulder, weighted by uKeyLowSunGain so noon and night never reach it).",
  },
  {
    // Registered in the DEFECT 2 sweep. Replaces the removed
    // `machine-status-ring` contract as the live machine-surface family.
    id: 'machine-face-decals',
    owner: 'machines/machineDecals',
    sources: ['src/components/machines/machineDecals.ts'],
    coordinateSpaces: [
      'quad UV remapped through a per-instance aDecalUvRect atlas rect',
      'local padded dial UV with per-instance current motor-load fraction',
    ],
    colorSpace: 'sRGB placard atlas via createColorDataTexture, lit by the standard pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    // `alphaTest` WITHOUT `transparent`: the placards stay in the opaque pass,
    // so there is no sort order to get wrong and they still write depth.
    transparency: 'opaque',
    depthBehavior:
      'opaque via alphaTest, depth write on, POLYGON_OFFSET.moderate plus the named SURFACE_LAYERS machine standoffs',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'module-level MACHINE_DECAL_MATERIAL, atlas built once and cached',
    timeSource: 'none',
    cacheKey: 'machineDecal_v2',
    disposalOwner: 'module lifetime',
    fallbackMaterial: 'undecorated machine bodies',
  },
  {
    // Registered in the DEFECT 2 sweep.
    id: 'vehicle-surface-grime',
    owner: 'utils/vehicleSurface',
    sources: ['src/utils/vehicleSurface.ts'],
    coordinateSpaces: [
      'world Y for the road-film gradient',
      'object-space metres recovered from the object matrix basis lengths for the panel ribs',
      'object-space (x + z, y) at 1/6 m cells for the value-noise mottle in the film (v3)',
    ],
    colorSpace: 'linear grime tint mixed into diffuseColor inside the physical pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'opaque vehicle bodywork, depth test and write on',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'per-material closure, mirrored on userData.millosVehicleSurface; uMatVehicleGrime is the shared VEHICLE_GRIME_STRENGTH (matVehicleGrime visual term)',
    timeSource: 'none',
    // Currently v3.
    cacheKey: 'millos_vehicle_surface_{version}',
    disposalOwner:
      'the calling component that owns the material (OptimizedTruckBay, ForkliftModel, CommunityTransit)',
    fallbackMaterial: 'clean painted MeshPhysicalMaterial',
  },
  {
    id: 'truck-cab-glass',
    owner: 'truckbay/OptimizedTruckBay MATERIALS.glass',
    sources: ['src/components/truckbay/OptimizedTruckBay.tsx'],
    coordinateSpaces: [
      'view-space normal and view vector',
      'world-space reflected ray height',
      'world y of the pane (vFrmGlassY, 2.0 to 3.2 m)',
      'cab object space for the interior trace (vFrmCabPos, and the eye via inverse(modelMatrix)); every pane is built in cab metres',
    ],
    colorSpace:
      'linear radiance: a traced cab interior lit by the pane diffuse over its albedo, then the scene PMREM (getIBLRadiance, gain 3.5) mixed over it before opaque_fragment',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    // Not `transparent`: an opaque-pass colour that writes no depth.
    transparency: 'opaque',
    depthBehavior: 'depth test on, depthWrite false, RENDER_ORDER.vehicleGlass',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'CAB_GLASS_STRENGTH, the frmCabGlass visual term',
    timeSource: 'none',
    cacheKey: 'millos-truck-cab-glass-v6',
    disposalOwner: 'module-level material shared by every truck; never disposed',
    fallbackMaterial: 'the same dark MeshStandardMaterial without the mirror (no USE_ENVMAP)',
    notes:
      'v2 traces a box interior (roof lining, walls, dash, wheel rim, seat backs) behind every pane; v3 gives each seat back a headrest step and a darker cloth; v4 lifts the room gain from 0.5 to 1.1 so the dash, wheel and seats read through the screen under the canopy; v5 draws dark rounded seat backs with separate headrests and a thicker wheel rim. Fresnel floored at 0.35; the mirror fades toward the horizon and down the pane, so the raked screen takes the sky and the upright panes stay dark. The environment carries the time of day, so the glass dims with it at night. The headlight-beam ShaderMaterial in the same file is a separate, uncontracted additive program.',
  },
  {
    id: 'world-surface-treatment',
    owner: 'utils/worldSurface',
    // SpoutingSystem composes a reflection clamp over this injection on the
    // spout materials (key suffix mchSpoutReflect_v1).
    sources: [
      'src/utils/worldSurface.ts',
      'src/utils/concreteSlab.ts',
      'src/utils/surfaceAgeing.ts',
      'src/components/SpoutingSystem.tsx',
    ],
    coordinateSpaces: [
      'world position recomputed through modelMatrix and instanceMatrix, never <worldpos_vertex> (guarded, and a compile error on low)',
      'object rest-space metres from the `position` attribute scaled by the object matrix basis lengths, for anything that moves or deforms',
      'the WORLD field is recomputed from `position` rather than `transformed` on composed variants (composeWorldSurface worldRest), because this anchor runs after <begin_vertex> and a swaying host has already displaced `transformed`',
      'world normal recovered as transformedNormal * mat3(viewMatrix), so per-instance scale reaches the up-facing dust mask',
      'view-space normal and vViewPosition for the fresnel edge-wear term and the derivative relief',
      'unit-box object coordinates for the edge round (vSurfBox): a triangle takes it only when all three vertices are corners (every |coordinate| 0.5) of one face, so merged batches, cylinders and non-unit boxes are untouched',
      'world XZ slab grid for the hardstanding wear (concreteSlab.ts millosHardstandingWear) on up-facing paved profiles',
    ],
    colorSpace:
      'analytic masks modulating linear diffuseColor, roughnessFactor and metalnessFactor inside the physical pipeline; no texture is sampled, so no transfer function applies',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior:
      'opaque primitive surfaces and static-batch outputs; automatic resolvers preserve existing PBR maps and decline transparent/sub-unit-opacity materials; explicit textured opt-ins remain authoritative',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'per-material closure mirrored on userData.millosWorldSurface, except the objects shared by every treated material: uSurfStrength is WORLD_SURFACE_STRENGTH, the matSurface visual term, written by SurfaceTreatmentIsolation and setVisualTerm; uSurfAgeing is WORLD_SURFACE_AGEING_STRENGTH, written by SurfaceTreatmentIsolation; uMatFinish, uMatEdge and uMatHardstanding are the matFinish, matEdge and matHardstanding visual terms',
    timeSource: 'simulation',
    // Currently v17: v16 the hardstanding wear and the finish, v17 the edge round.
    cacheKey: 'millos_world_surface_{version}',
    disposalOwner:
      'whoever owns the material - StaticMeshBatch.restoreBatches for batch outputs it cloned, the declaring module for named materials',
    notes:
      'composeWorldSurface stacks this family on top of a host injection under the key {host}_millos_world_surface_{version} and marks the material composed, which keeps it out of StaticMeshBatch: the batcher merges into a clone and Material.copy() would drop the host shader.',
    fallbackMaterial: 'the same material with uSurfStrength at 0, which is the A/B control arm',
  },
  {
    id: 'generated-boat-portholes',
    owner: 'models/GeneratedBoatModel',
    sources: ['src/components/models/GeneratedBoatModel.tsx'],
    coordinateSpaces: [
      'object-rest metres and porthole/door glass plus painted-surface atlas identity',
      'view-space side and end cabin parallax',
    ],
    colorSpace: 'linear albedo and emissive radiance in the standard material pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'inherited opaque generated mesh, depth test and write enabled',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'ExteriorLampDriver dimmer, shared interior, glazing, reveal and paint isolation strengths and private linear cabin colours',
    timeSource: 'simulation',
    cacheKey: 'millos-authored-boat-portholes-v7',
    disposalOwner: 'GeneratedBoatModel effect cleanup disposes its cloned materials',
    fallbackMaterial: 'the generated boat material before the porthole injection',
  },
  {
    id: 'generated-lamp-lenses',
    owner: 'models/GeneratedLampModel',
    sources: ['src/components/models/GeneratedLampModel.tsx'],
    coordinateSpaces: ['object-rest height and decoded atlas albedo'],
    colorSpace: 'linear exterior lamp emissive color and intensity',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'inherited opaque generated mesh, depth test and write enabled',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'cloned material, intensity getter reads EXTERIOR_LAMP_LENS_MATERIAL',
    timeSource: 'simulation',
    cacheKey: 'millos-generated-lamp-lens-v2',
    disposalOwner: 'GeneratedLampModel effect cleanup disposes its cloned materials',
    fallbackMaterial: 'the generated lamp material before the lens injection',
  },
  {
    id: 'lit-inland-water-ripples',
    owner: 'VillageArea retained fountain and fallback pond/well',
    sources: ['src/utils/waterAppearance.ts', 'src/shaders/rainRings.ts'],
    coordinateSpaces: ['world metres', 'view-space micro-normal'],
    colorSpace: 'MeshStandardMaterial linear-light pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'alpha',
    depthBehavior: 'retains the host material depth state; normal-only finish with no new surface',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'WaterAnimationManager shared weather and clock, or guarded fountain clock',
    timeSource: 'render-visual-only',
    cacheKey: 'millos-lit-water-ripples-v3',
    disposalOwner: 'host material owner; no new textures, geometries or render targets',
    fallbackMaterial: 'original lit water material',
    notes:
      'Host variants: transparent retained fountain overlays use guarded render time, while opaque fallback pond/well surfaces use WaterAnimationManager simulation time. The helper preserves every host transparency/depth flag.',
  },
  {
    id: 'fountain-impact-froth',
    owner: 'VillageArea four scupper landings and primitive fallback',
    sources: ['src/utils/waterAppearance.ts'],
    coordinateSpaces: ['per-impact UV', 'view-space scene lighting'],
    colorSpace: 'MeshStandardMaterial linear-light pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'alpha',
    depthBehavior: 'depthWrite false; measured splash footprints above the basin water',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'guarded fountain animation clock',
    timeSource: 'render-visual-only',
    cacheKey: 'millos-fountain-impact-foam-v1',
    disposalOwner: 'VillageArea module-lifetime shared landing material and geometry',
    fallbackMaterial: 'lit pale splash patches',
  },
  {
    id: 'retained-pond-water',
    owner: 'scenery/NaturalDuckPond',
    sources: ['src/components/scenery/NaturalDuckPond.tsx', 'src/shaders/rainRings.ts'],
    coordinateSpaces: [
      'authored atlas UV',
      'object-rest pond position',
      'view-space reflection normal',
    ],
    colorSpace: 'linear chroma mask and colour uniforms in the standard material pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'authored opaque mesh, depth test/write retained; no duplicate water plane',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'NaturalDuckPond bounded memoized time, frozen by reduced motion, shared crossing-wave strength, and the shared WATER_PRECIPITATION ref for rain rings',
    timeSource: 'render-visual-only',
    cacheKey: 'millos-retained-pond-water-v5',
    disposalOwner:
      'NaturalDuckPond effect disposes cloned materials; loader owns shared geometry/maps',
    fallbackMaterial: 'procedural DuckPondBasin through the existing GeneratedBoundary',
  },
  {
    id: 'generated-castle-paving',
    owner: 'GeneratedModel castle-only private material, composed after the existing room shader',
    sources: ['src/components/models/GeneratedOfficeModel.tsx'],
    coordinateSpaces: [
      'authored castle atlas slot 6 and up-facing slab',
      'object-rest flagstones',
      'view-metre shallow normal relief',
    ],
    colorSpace: 'retained linear atlas albedo with bounded stone/joint modulation; no emission',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'original opaque depth test/write; geometry and walking datum unchanged',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'shared CASTLE_PAVING_STRENGTH exact same-page isolation control',
    timeSource: 'none',
    cacheKey: 'millos-castle-paving-v1',
    disposalOwner:
      'GeneratedModel effect disposes the private material; loader retains shared geometry/maps',
    fallbackMaterial: 'existing primitive PalaceFallback without the atlas-specific finish',
  },
  {
    id: 'generated-farm-interiors',
    owner: 'models/GeneratedModel farmhouse and recessed barn loft',
    sources: ['src/components/models/GeneratedOfficeModel.tsx'],
    coordinateSpaces: [
      'measured farmhouse object-rest apertures',
      'measured barn loft object-rest backing',
      'view-space shallow room',
      'static world pane centre',
    ],
    colorSpace: 'linear host albedo, linen and bounded warm room emission',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'original opaque farmhouse depth; original barn backing and braces retain depth',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'shared exterior dimmer, village room/fabric controls and FARM_INTERIOR_STRENGTH isolation',
    timeSource: 'simulation',
    cacheKey: 'millos-farm-window-{kind}-v1',
    disposalOwner:
      'GeneratedModel owns private materials; all cached farm geometry/maps stay shared',
    fallbackMaterial: 'unchanged existing primitive farm buildings',
    notes:
      'Composes the existing village virtual room. Three measured house apertures retain green joinery through bounded linear albedo selection. Barn vents, walls, X braces and doors remain untouched. No extra draw, light or shadow map.',
  },
  {
    id: 'generated-village-windows',
    owner: 'models/GeneratedModel village and castle architecture and scenery/VillageGardens homes',
    sources: ['src/components/models/GeneratedOfficeModel.tsx'],
    coordinateSpaces: [
      'authored village atlas UV glass tile',
      'standalone home pane UVs',
      'authored castle atlas UV glass tile',
      'view-space shallow room',
      'static world pane centre',
      'object-rest shop display variety',
    ],
    colorSpace:
      'linear linen albedo, bounded warm rooms, linear trade-specific pigments and diffuse room irradiance on shop display goods and atlas-coloured stained-glass emission',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'original opaque depth test and write',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'ExteriorLampDriver shared EXTERIOR_LAMP_LEVEL dimmer; shared VILLAGE_INTERIOR_STRENGTH and fabric-only VILLAGE_FABRIC_STRENGTH controls; GeneratedModel private per-trade pigments',
    timeSource: 'simulation',
    cacheKey: 'millos-authored-village-windows-v8',
    disposalOwner:
      'GeneratedModel effect cleanup disposes private materials and shop display geometries; VillageHome disposes private materials',
    fallbackMaterial: 'existing primitive village building through GeneratedBoundary',
  },
  {
    id: 'generated-church-stained-glass',
    owner: 'GeneratedModel church, composed onto village glazing',
    sources: ['src/components/models/GeneratedOfficeModel.tsx'],
    coordinateSpaces: [
      'authored glass atlas masks',
      'static world metres',
      'fragment pixel footprint',
    ],
    colorSpace: 'linear retained atlas pigment and oxidised lead, bounded coloured glass emission',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'unchanged opaque depth test and write',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'shared EXTERIOR_LAMP_LEVEL and existing VILLAGE_INTERIOR_STRENGTH controls',
    timeSource: 'simulation',
    cacheKey: 'millos-authored-village-windows-v10-stained',
    disposalOwner:
      'GeneratedModel disposes its private material; geometry and atlas remain borrowed',
    fallbackMaterial: 'existing primitive church through GeneratedBoundary',
    notes:
      'Only stained mode adds derivative-filtered quarry leads, glass variation and roughness. Strength zero restores the former flat glazing; other village programs retain v8. No geometry, texture, light or frame owner added.',
  },
  {
    id: 'generated-forge-hearth',
    owner: 'models/GeneratedModel forge, layered over existing village glazing',
    sources: ['src/components/models/GeneratedOfficeModel.tsx'],
    coordinateSpaces: ['object-rest firebox metres', 'ink atlas UV tile'],
    colorSpace: 'bounded linear coal emission through the standard material pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'original opaque depth test and write',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'ChimneySmoke existing throttled forge schedule; shared FORGE_HEAT_STRENGTH control',
    timeSource: 'simulation',
    cacheKey: 'millos-forge-hearth-v3',
    disposalOwner: 'GeneratedModel effect disposes cloned materials, retaining shared loader maps',
    fallbackMaterial: 'existing unheated primitive ForgePrimitiveBody',
  },
  {
    id: 'generated-apartment-windows',
    owner: 'models/GeneratedOfficeModel apartments',
    sources: ['src/components/models/GeneratedOfficeModel.tsx'],
    coordinateSpaces: ['object-rest building height', 'authored atlas linear chroma'],
    colorSpace: 'linear emission masked to cyan glazing in the standard material pipeline',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'original opaque mesh, depth test and write unchanged',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'ExteriorLampDriver shared EXTERIOR_LAMP_LEVEL dimmer; inherited VILLAGE_INTERIOR_STRENGTH and fabric-only VILLAGE_FABRIC_STRENGTH',
    timeSource: 'simulation',
    cacheKey: 'millos-generated-apartment-window-v7',
    disposalOwner: 'GeneratedOfficeModel effect cleanup disposes cloned materials',
    fallbackMaterial: 'the existing procedural apartment through GeneratedBoundary',
    notes:
      'Where applyApartmentFacade runs, generated-apartment-facade is composed on top and the program compiles under that key instead.',
  },
  {
    // Composed onto generated-apartment-windows, then under the world surface.
    id: 'generated-apartment-facade',
    owner: 'models/GeneratedOfficeModel applyApartmentFacade',
    sources: ['src/components/models/GeneratedOfficeModel.tsx'],
    coordinateSpaces: [
      'object-rest facade position and building height (vOfficePosition, roomHeight) for the bay rhythm, on the window shader measured bays',
      'view facing (apartmentFacing) from the host window shader for the glass film',
    ],
    colorSpace:
      'linear albedo: the rhythm multiplies masonry diffuseColor; the glass mixes the host apartmentSky over a room darkened to 0.70 by a facing-weighted film',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'original opaque mesh, depth test and write unchanged',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'frmFacadeRhythm and frmOfficeGlass visual terms, shared by reference',
    timeSource: 'none',
    cacheKey: 'millos-generated-apartment-facade-v6',
    disposalOwner: 'GeneratedOfficeModel effect cleanup disposes cloned materials',
    fallbackMaterial: 'the generated-apartment-windows material without the facade',
    notes:
      'Runs the window injection first, then string-replaces its sky-albedo line (APARTMENT_GLASS_SKY_LINE) and appends the rhythm after its glass-roughness line (APARTMENT_GLASS_ROUGHNESS_LINE); v6 fixed that anchor, which had matched nothing since window v7. composeWorldSurface (masonry) runs after and compiles under millos-generated-apartment-facade-v6_{world-surface-key}.',
  },
  {
    id: 'generated-office-windows',
    owner: 'models/GeneratedOfficeModel',
    sources: ['src/components/models/GeneratedOfficeModel.tsx'],
    coordinateSpaces: [
      'object-rest facade position and decoded blue glazing albedo',
      'derivative view basis and shallow pane-local rooms',
    ],
    colorSpace: 'linear glass albedo and warm emissive radiance',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'inherited opaque generated mesh, depth test and write enabled',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'ExteriorLampDriver shared dimmer and default-one OFFICE_INTERIOR_STRENGTH control',
    timeSource: 'simulation',
    cacheKey: 'millos-generated-office-window-v3',
    disposalOwner: 'GeneratedOfficeModel effect cleanup disposes its cloned materials',
    fallbackMaterial: 'the generated office material before the window injection',
  },
  {
    id: 'generated-canopy-ground-bounce',
    owner: 'models/GeneratedModel brickCarport',
    sources: ['src/components/models/canopyBounce.ts'],
    coordinateSpaces: [
      'world normal from the model matrix, flipped by faceDirection',
      'view-space sun direction against the view-space world up',
    ],
    colorSpace: 'linear indirect diffuse irradiance from the existing directional key',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'inherited opaque generated mesh, depth test and write enabled',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'three directionalLights[0], the single shadowed sun/moon key; no own uniforms',
    timeSource: 'none',
    cacheKey: 'millos-canopy-ground-bounce-v2',
    disposalOwner: 'GeneratedModel effect cleanup disposes its cloned materials',
    fallbackMaterial: 'the generated carport atlas material without the bounce term',
  },
  {
    id: 'generated-vehicle-paint',
    owner: 'models/GeneratedPaintedModel',
    sources: ['src/components/models/GeneratedPaintedModel.tsx'],
    coordinateSpaces: ['decoded atlas albedo, color-selective paint mask'],
    colorSpace: 'sRGB authored tint decoded to linear albedo before scene lighting',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'inherited opaque generated mesh, depth test and write enabled',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'one tint uniform per cloned source material',
    timeSource: 'none',
    cacheKey: 'millos-generated-paint-{profile}-v1',
    disposalOwner: 'GeneratedPaintedModel effect cleanup disposes its deduplicated materials',
    fallbackMaterial: 'the original generated vehicle atlas material',
  },
  {
    id: 'generated-windmill-sails',
    owner: 'models/GeneratedWindmill',
    // windmillDressing.ts owns the tower-render GLSL composed onto the colour material.
    sources: [
      'src/components/models/GeneratedWindmill.tsx',
      'src/components/models/windmillDressing.ts',
    ],
    coordinateSpaces: [
      'object space, rotating transformed.yz about a measured hub in the YZ plane against a baked per-vertex aSailWeight',
      'object-rest position for the tower render (azimuth and height: rain streaks, lift joints, soiled foot, tonal drift)',
    ],
    colorSpace:
      'the rotation writes no colour; the tower render multiplies linear diffuseColor on plaster (masked by luma and chroma, capped at luma 0.567) and greys the timber a little',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior:
      'opaque; the matching MeshDepthMaterial carries the same position injection so the shadow turns with the sails',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'a single uSailAngle IUniform held in a ref and shared with the depth material; frmMillRender is the shared frmMillRender visual term',
    timeSource: 'simulation',
    cacheKey: 'windmill_sails_v1{_frm_render_v4|_depth}',
    disposalOwner: 'GeneratedWindmillModel, on the cloned scene it owns',
    fallbackMaterial: 'the unrotated generated windmill materials',
    notes:
      'The colour material compiles as windmill_sails_v1_frm_render_v4 (SAIL_CACHE_KEY plus TOWER_RENDER_KEY); the depth material keeps windmill_sails_v1_depth. The sail cloth and fantail are plain MeshStandardMaterials with no injection.',
  },
  {
    id: 'grist-stream',
    owner: 'SpoutingSystem inspection ports',
    sources: ['src/components/flow/spoutSightGlass.ts'],
    coordinateSpaces: ['local cylinder before instancing', 'grain atlas UV'],
    colorSpace: 'sRGB atlas with linear instance colour and sleeve occlusion',
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'alpha-tested grain writes depth behind clear glass; only castings cast shadows',
    qualityVariants: ['medium', 'high', 'ultra'],
    uniformOwner:
      'the inspection assembly advances one texture transform on the running plant clock',
    timeSource: 'simulation',
    cacheKey: 'millos-grist-stream-v1',
    disposalOwner:
      'SpoutingSystem disposes the owned geometry, material and map with the route set',
    fallbackMaterial: 'sealed steel spouting when grain flow is off',
  },
  {
    id: 'data-flow-line',
    owner: 'DataFlowLine',
    sources: ['src/components/DataFlowLine.tsx'],
    // v4: tube UV progress is scaled by physical route length for short,
    // consistent dashes. Inactive links keep a stationary, dimmed phase.
    coordinateSpaces: ['tube UV', 'view-space normal and view direction'],
    colorSpace: 'linear accent to Three.js output color space',
    toneMapping: 'disabled-emissive',
    fog: 'none',
    transparency: 'additive',
    depthBehavior: 'depthTest true, depthWrite false',
    qualityVariants: ['medium', 'high', 'ultra'],
    uniformOwner: 'DataFlowLine memoized material',
    timeSource: 'simulation',
    cacheKey: 'millos-data-flow-line-v4',
    disposalOwner: 'DataFlowLine cleanup effects',
    fallbackMaterial: 'static LineBasicMaterial',
  },
  {
    id: 'machine-heat-shimmer',
    owner: 'VisualEffects.HeatShimmer',
    sources: ['src/components/machines/VisualEffects.tsx'],
    coordinateSpaces: ['object UV'],
    colorSpace: 'linear effect color to Three.js output color space',
    toneMapping: 'disabled-emissive',
    fog: 'none',
    transparency: 'alpha',
    depthBehavior: 'depthTest true, depthWrite false',
    qualityVariants: ['medium', 'high', 'ultra'],
    uniformOwner: 'HeatShimmer mounted material and shader registry',
    timeSource: 'render-visual-only',
    cacheKey: 'millos-heat-shimmer-v2',
    disposalOwner: 'HeatShimmer cleanup effect',
    fallbackMaterial: 'feature hidden',
  },
  {
    id: 'detailed-atmosphere-family',
    owner: 'SkySystem',
    sources: ['src/components/SkySystem.tsx'],
    coordinateSpaces: ['sky direction', 'world position', 'object UV'],
    colorSpace: 'shader-specific linear values through audited Three.js output',
    toneMapping: 'three-chunk',
    fog: 'material-pipeline',
    transparency: 'alpha',
    depthBehavior: 'camera-centred sky with explicit depth writes and named transparent layers',
    qualityVariants: ['high', 'ultra'],
    uniformOwner: 'SkySystem memoized materials',
    timeSource: 'simulation',
    cacheKey: 'three-source-default',
    disposalOwner: 'SkySystem component lifetime',
    fallbackMaterial: 'OptimizedSkySystem',
  },
  {
    id: 'blueprint-wireframe',
    owner: 'blueprint.WireframeOverlay',
    sources: ['src/components/blueprint/WireframeOverlay.tsx'],
    coordinateSpaces: ['object position', 'object UV'],
    colorSpace: 'linear accent through Three.js output',
    toneMapping: 'disabled-emissive',
    fog: 'none',
    transparency: 'alpha',
    depthBehavior: 'overlay depth test with no depth write',
    qualityVariants: ['medium', 'high', 'ultra'],
    uniformOwner: 'WireframeOverlay material ref',
    timeSource: 'render-visual-only',
    cacheKey: 'three-source-default',
    disposalOwner: 'WireframeOverlay cleanup',
    fallbackMaterial: 'static wireframe material',
  },
  {
    id: 'dust-mote-billboard',
    owner: 'DustParticles.DustParticles',
    sources: ['src/components/DustParticles.tsx'],
    // An `onBeforeCompile` injection on MeshBasicMaterial, not a ShaderMaterial:
    // three's lighting/fog/colour-space chunks are kept, only <project_vertex>
    // is replaced with a camera-facing billboard that preserves instance scale.
    coordinateSpaces: ['instance matrix translation and scale', 'view space', 'quad UV'],
    colorSpace: 'linear instance vertex colours through Three.js output',
    toneMapping: 'disabled-emissive',
    fog: 'three-chunk',
    transparency: 'additive',
    depthBehavior: 'depthTest true, depthWrite false',
    // Never mounted on `low` (MillScene gates the whole DustAnimationManager),
    // so the >1.0 additive gain always renders inside the composer.
    qualityVariants: ['medium', 'high', 'ultra'],
    uniformOwner: 'DustParticles memoized material',
    timeSource: 'none',
    cacheKey: 'millos-dust-mote-v1',
    disposalOwner: 'DustParticles cleanup effect',
    fallbackMaterial: 'feature hidden',
  },
  {
    id: 'machine-steam-puff',
    owner: 'DustParticles.MachineSteamParticle',
    sources: ['src/components/DustParticles.tsx'],
    coordinateSpaces: ['gl_PointCoord', 'per-point aLife attribute'],
    colorSpace: 'linear point colour through Three.js output',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'alpha',
    depthBehavior: 'depthTest true, depthWrite false',
    qualityVariants: ['medium', 'high', 'ultra'],
    uniformOwner: 'MachineSteamParticle memoized material',
    timeSource: 'none',
    // Suffixed with the point-size cap in source (steam 128, dust/exhaust 64).
    // v3 (2026-11-07): each puff fades over the last quarter of its cull
    // distance (`VENT_FADE_UNIFORMS`), so the plume no longer pops at the cull.
    cacheKey: 'millos-machine-steam-v3',
    disposalOwner: 'MachineSteamParticle cleanup effect',
    fallbackMaterial: 'plain PointsMaterial with constant opacity',
  },
  {
    id: 'facility-room-glow',
    owner: 'facilities.StaffFacilities withRoomGlow',
    sources: ['src/components/facilities/StaffFacilities.tsx'],
    coordinateSpaces: ['per-vertex glow weight attribute'],
    colorSpace: 'linear emissive added in proportion to the sRGB-decoded albedo',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'module-level FACILITY_ROOM_GLOW colour, shared by every room material',
    timeSource: 'none',
    cacheKey: 'facility-room-glow-v1',
    disposalOwner: 'StaffFacilities module-level material map',
    fallbackMaterial: 'the same MeshStandardMaterial without room glow (dark ceilings at night)',
    notes:
      "Stands in for the rooms' always-on lamps without adding lights to every program: emission = uFacilityRoomGlow * albedo * glow, glow 0 on hall-facing faces.",
  },
  {
    id: 'lod-crossfade-dither',
    owner: 'performance.crossfadeLodMaterial',
    sources: ['src/components/performance/DistanceLod.tsx'],
    coordinateSpaces: ['object or instance origin in world space', 'gl_FragCoord 4x4 cell'],
    colorSpace: "unchanged: the base material's own pipeline",
    toneMapping: 'material-pipeline',
    fog: 'material-pipeline',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true; discard only, no blending',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'crossfadeLodMaterial per-copy band uniforms; one shared enabled flag',
    timeSource: 'none',
    cacheKey: 'millos-lod-crossfade-v1',
    disposalOwner: 'module-level LOD material copies (SleepingCatCraft, ScarecrowCraft)',
    fallbackMaterial: 'hard LOD swap with hysteresis when the lod toggle disables the fade',
    notes:
      'Composed onto a clone of an uninjected base material; near and far copies share one program and split each pixel of the band between them.',
  },
  {
    id: 'worker-eye-surface',
    owner: 'models.WorkerModel applyWorkerEyeShader',
    sources: ['src/components/models/WorkerModel.tsx'],
    coordinateSpaces: ['per-eye projected local UV attribute (aWorkerEyeUv)'],
    colorSpace: 'linear diffuseColor iris tint blended with warm sclera and corneal catchlight',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'WorkerModel private iris offset, lid closure and per-worker appearance.eyeColor',
    timeSource: 'render-visual-only',
    cacheKey: 'millos-worker-eye-v9',
    disposalOwner: 'WorkerModel prepared material cleanup effect',
    fallbackMaterial: 'plain MeshPhysicalMaterial with appearance.eyeColor',
  },
  {
    id: 'worker-helmet-enamel',
    owner: 'models.WorkerModel enamelHelmet',
    sources: ['src/components/models/WorkerModel.tsx'],
    coordinateSpaces: ['normalised helmet bind coordinates before skinning'],
    colorSpace: 'linear diffuseColor with fir enamel and a brass sheaf',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'WorkerModel helmet bounds (hatCentre and hatScale) and supervisorStripe',
    timeSource: 'none',
    cacheKey: 'millos-hat-enamel-v3',
    disposalOwner: 'WorkerModel prepared material cleanup effect',
    fallbackMaterial: 'plain helmet shell in the role colour',
  },
  {
    id: 'worker-portrait',
    owner: 'workerPortrait.portraitSkin',
    sources: ['src/components/workers/workerPortrait.ts'],
    coordinateSpaces: ['unskinned Head bind position, world shading normal'],
    colorSpace: 'linear skin pigments, occlusion, sky and gallery glazing returns',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'per-worker portraitFrame and portraitEye from the skinned Head',
    timeSource: 'none',
    cacheKey: 'millos-portrait-v5',
    disposalOwner: 'WorkerModel prepared material cleanup effect',
    fallbackMaterial: 'role skin tone with vertex shading',
  },
  {
    id: 'worker-hair',
    owner: 'workerPortrait.groomHair',
    sources: ['src/components/workers/workerPortrait.ts'],
    coordinateSpaces: [
      'Head rest space, along/across UV on swept locks (u=2..3), bound helmet hair',
    ],
    colorSpace: 'linear fibre colour and filtered indirect sheen',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'per-worker groomFrame before skinning',
    timeSource: 'none',
    cacheKey: 'millos-locks-v4',
    disposalOwner: 'WorkerModel prepared material cleanup effect',
    fallbackMaterial: 'plain hair in the chosen colour',
  },
  {
    id: 'worker-vest',
    owner: 'workerPortrait.finishWorkerVest',
    sources: ['src/components/workers/workerPortrait.ts'],
    coordinateSpaces: ['common vest and strap bind position in metres'],
    colorSpace: 'linear diffuseColor with silver tape and bound edges; filtered roughness',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'worker vestCut for waist and body size',
    timeSource: 'none',
    cacheKey: 'millos-bound-webbing-v1',
    disposalOwner: 'WorkerModel prepared material cleanup effect',
    fallbackMaterial: 'dyed vest panels with rigid reflective strips',
  },
  {
    id: 'worker-tailoring',
    owner: 'workerPortrait.finishShirt',
    sources: ['src/components/workers/workerPortrait.ts'],
    coordinateSpaces: ['shirt bind position before deformation'],
    colorSpace: 'linear woven checks, yoke, trim and buttons',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'per-worker shirtFit for body and role',
    timeSource: 'none',
    cacheKey: 'millos-cut-cloth-v2',
    disposalOwner: 'WorkerModel prepared material cleanup effect',
    fallbackMaterial: 'plain role shirt',
  },
  {
    id: 'worker-pupil',
    owner: 'SharedWorkerMaterials.pupil',
    sources: ['src/components/workers/SharedWorkerMaterials.ts'],
    coordinateSpaces: ['local pupil disc before instancing'],
    colorSpace: 'linear specular glint attenuated by incident light',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'shared pupil material, built-in Three lights only',
    timeSource: 'none',
    cacheKey: 'millos-window-in-pupil-v1',
    disposalOwner: 'shared material for the lifetime of the application',
    fallbackMaterial: 'plain dark pupil',
  },
  {
    id: 'coach-interior',
    owner: 'coachLighting.lightInCoach',
    sources: ['src/components/scenery/coachLighting.ts'],
    coordinateSpaces: ['coach frame from view position, metre UVs on cushions'],
    colorSpace: 'linear seat pigment, moving window shadows and local bounced light',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'opaque',
    depthBehavior: 'depthTest true, depthWrite true',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner: 'coachLighting shared pose and dimmer, cleared on hide and unmount',
    timeSource: 'render-visual-only',
    cacheKey: '_coach_indirect_v10_',
    disposalOwner: 'CommunityBus shared paint and individual WorkerModel cleanup',
    fallbackMaterial: 'lit coachwork and standard worker materials',
  },
  {
    id: 'vehicle-optics',
    owner: 'vehicleOptics.vehicleOptics',
    sources: ['src/components/scenery/vehicleOptics.ts'],
    coordinateSpaces: ['rest position on lamps, wheels and rain; world rays on glass'],
    colorSpace: 'linear reflector, enamel, tyre and grazing sky response',
    toneMapping: 'three-chunk',
    fog: 'three-chunk',
    transparency: 'alpha',
    depthBehavior:
      'depthTest true; panes have depthWrite false, solid wheels and lenses write depth',
    qualityVariants: ['low', 'medium', 'high', 'ultra'],
    uniformOwner:
      'Three lighting, CommunityBus weather, wiper phase, Meadow lanterns and oak crowns',
    timeSource: 'simulation',
    cacheKey: 'millos_vehicle_optics_v5_',
    disposalOwner: 'shared material for the lifetime of the application',
    fallbackMaterial: 'plain glass, lamp and tyre materials',
  },
  {
    id: 'firefly-billboard',
    owner: 'effects.Fireflies',
    sources: ['src/components/effects/Fireflies.tsx'],
    coordinateSpaces: ['instance matrix translation and scale', 'view space', 'quad UV'],
    colorSpace: 'linear accent through Three.js output',
    toneMapping: 'disabled-emissive',
    fog: 'three-chunk',
    transparency: 'additive',
    depthBehavior: 'depthTest true, depthWrite false',
    // Night-only, and the component returns null on `low`.
    qualityVariants: ['medium', 'high', 'ultra'],
    uniformOwner: 'Fireflies memoized material',
    timeSource: 'none',
    cacheKey: 'millos-firefly-v1',
    disposalOwner: 'Fireflies cleanup effect',
    fallbackMaterial: 'feature hidden',
  },
] as const;

export interface UncontractedShaderSite {
  /** Repo-relative path of a file that defines a shader but has no contract. */
  readonly path: string;
  /** Why it is exempt. An allow-list without reasons is just a mute button. */
  readonly reason: string;
}

/**
 * Shader definition sites that deliberately have no contract.
 *
 * `scripts/validate-shaders.mjs` requires each of these paths to still contain
 * a shader definition site, so an entry cannot rot into a permanent mute after
 * the code it excused has been deleted. Removing the file is always preferred
 * over adding an entry here; these three are recorded rather than deleted
 * because deleting them belongs to the agents who own those trees.
 */
export const UNCONTRACTED_SHADER_SITES: readonly UncontractedShaderSite[] = [
  {
    path: 'src/components/machines/StatusRing.tsx',
    reason:
      'Unreachable. Imported only by Instanced{Silos,RollerMills,Plansifters,Packers}.tsx, which are imported only by src/components/Machines.tsx, which nothing imports - statically or via the lazy import() chain in MillScene.tsx. MillScene renders machines through CompactMachines instead, whose only ring is an opaque structural stiffener band. The former `machine-status-ring` contract described this file and was removed. Delete the tree to clear this entry.',
  },
  {
    path: 'src/components/conveyors/CompactConveyorSystem.tsx',
    reason:
      'Unreachable. No file in src/ references it, statically or dynamically; MillScene lazily imports src/components/ConveyorSystem.tsx, which has no custom shader at all. The former `compact-conveyor-belt` contract named this file and was removed - it could not be repointed because the live conveyor has no shader family to point at.',
  },
  {
    path: 'src/materials/generativeMaterials.ts',
    reason:
      'Unreachable. Re-exported by src/materials/index.ts, which nothing imports, and createPaintedMetalMaterial / createRustyMetalMaterial have no call sites outside that barrel. Both cache keys (paintedMetal_wear_v1, rustyMetal_v1) are stable, so this is dead weight rather than a hazard.',
  },
];
