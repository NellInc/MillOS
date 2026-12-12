import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import {
  createAtmosphereState,
  createCelestialState,
  getOvercastWeight,
  sampleAtmosphere,
  sampleCelestial,
} from '../../simulation/atmosphere';
import * as THREE from 'three';
import { FLOOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { useGraphicsStore, type GraphicsQuality } from '../../stores/graphicsStore';
import { INDOOR_SKY_BANK_GAIN } from '../../shaders/interiorLighting';
import { INDOOR_SKY_TERM } from '../performance/IndoorSkyOcclusion';
import { visualTerm } from '../../runtime/visualTerms';

/**
 * Fifteen real ceiling fittings and additive floor pools, lit by one source per
 * row of fittings. Counts stay fixed within a tier: changing a light uniform
 * must never recompile every lit material.
 *
 * Each source is a point light in three's terms but is SHADED AS A LINE: every
 * light marked `decay === 0` is evaluated by `shaders/interiorLighting.ts` as a
 * finite fluorescent row along world X, spanning the fixture grid, with a
 * down-facing optic and a small uplight. An isotropic point on the centre-line
 * lit only the faces that looked back at x = 0 - one plansifter in three - and
 * no placement of two points can light a row of machines alike; a row of
 * fittings does. Radiance under the row centre equals the old point light's.
 * Working if the three plansifters' camera-facing faces read alike at night,
 * the silo battery stays outside the rows, and no source, shadow map, exposure
 * or ambient term is added.
 */
export const FIXTURE_GRID_X = [-28, -14, 0, 14, 28] as const;
/** Physical housings, lenses and all fifteen floor pools share this grid. */
export const FIXTURE_GRID_Z = [-16, 22, SITE_LAYOUT.factory.zones.milling] as const;
export const ZONE_LIGHT_HEIGHT = SITE_LAYOUT.factory.bounds.maxY - 4.5;

/** Match the old directly-below-fixture radiance at the unchanged floor height. */
export const ZONE_LIGHT_INTENSITY = 380 / ZONE_LIGHT_HEIGHT ** 2;
export const ZONE_LIGHT_DECAY = 0;
/** Keep every actual outdoor silo surface beyond the source spheres. */
export const ZONE_LIGHT_DISTANCE = 44;
/**
 * 4000 K fluorescent, near neutral. Was `#ffebd0`, which with the sky fill cut
 * under the roof turned the `packing` floor brown (D-063's recorded failure).
 */
export const ZONE_LIGHT_COLOR = '#fbf9f4';

const REFERENCE_GRID_Z = [-8, 30] as const;
const REFERENCE_LIGHT_INTENSITY = 380;

/**
 * Bank gain by day while the indoor sky term is on (D-124). The hall no
 * longer takes the open sky's fill through its roof, so the banks carry the
 * interior: brighter under the rows, dimmer between them, instead of one wash.
 * Night holds D-063's `INDOOR_SKY_BANK_GAIN`.
 */
export const INDOOR_SKY_DAY_BANK_GAIN = 2.4;

/** Existing continuous daylight compensation; invalid input stays at noon.
 * Every tier draws the same two rows, so there is no per-tier gain.
 * The reference is a same-page illumination control, never a quality override.
 * Working if the night fade stays smooth and switching the reference restores
 * exactly the old positions, intensity and decay without remounting any lamp.
 */
export function zoneWorkLightIntensity(
  daylight: number,
  _quality: GraphicsQuality = 'medium',
  referenceBanks = false,
  indoorSky = true
): number {
  const t = Number.isFinite(daylight) ? THREE.MathUtils.clamp(daylight, 0, 1) : 1;
  const darkness = 1 - t * t * (3 - 2 * t);
  if (indoorSky && !referenceBanks)
    return (
      ZONE_LIGHT_INTENSITY *
      (INDOOR_SKY_DAY_BANK_GAIN + (INDOOR_SKY_BANK_GAIN - INDOOR_SKY_DAY_BANK_GAIN) * darkness)
    );
  const base = referenceBanks ? REFERENCE_LIGHT_INTENSITY : ZONE_LIGHT_INTENSITY;
  return base * (1 + 0.65 * darkness);
}

/**
 * THE HALL KEEPS ITS DAY LIGHTING UNTIL THE SUN IS DOWN (term `litHallDusk`).
 * The banks' evening warmth followed `twilight`, a bell centred on 18:00 that
 * is 0.84 at 17.25, and golden hour: with the sun still 7 degrees up the hall
 * had gone three quarters of the way to night (warm banks, floor pools at 1.7x,
 * the night pool pattern on) and read brighter and warmer than at noon from
 * the same camera. The tubes do not change colour with the sky. Both warmth
 * shares now wait for the sun to reach the horizon: 1 from sunset down, 0 from
 * solar elevation sine 0.052 up (the sun about 2 degrees up, 17:48). Noon and
 * night are unchanged.
 */
export const HALL_DUSK_TERM = visualTerm('litHallDusk');
// Authored off: with it the hall at 17.25 read lifted and peach, its metals
// flat cream (frame 124.8/110.9/98.3, spread 42.2 in green; off 121.2/104.6/89.2
// and 45.0, the baseline 116.8/104.3/91.1 and 46.0). `interior` and `milling`
// lost their blind read at dusk in both orders with it on (D-142).
HALL_DUSK_TERM.value = 0;
const SIN_3_DEG = Math.sin((3 * Math.PI) / 180);

/** Share of the evening warmth the hall takes at this solar elevation (a sine). */
export function hallDuskHold(solarElevation: number, strength = HALL_DUSK_TERM.value): number {
  const s = Number.isFinite(strength) ? THREE.MathUtils.clamp(strength, 0, 1) : 0;
  if (!Number.isFinite(solarElevation)) return 1;
  return 1 - s * THREE.MathUtils.smoothstep(solarElevation, 0, SIN_3_DEG);
}

/** Floor pool footprint. The housings are 6.2 x 0.78; light spreads. */
export const FLOOR_POOL_SCALE = [13, 6.5] as const;
export const FLOOR_POOL_OPACITY = 0.36;

const POOL_TEXTURE_WIDTH = 64;
const POOL_TEXTURE_HEIGHT = 32;

/**
 * Anisotropy of the pool falloff.
 *
 * The fixtures are long strips, so the pool has to stay bright further along
 * its length than across its width even after the quad's own 2:1 aspect. Below
 * 1 the falloff reaches further along U.
 */
const POOL_LENGTHWISE_FALLOFF = 0.62;

/** Row centres below the two working rows of fittings, clear of the housings. */
export const ZONE_LIGHT_POSITIONS: readonly (readonly [number, number, number])[] =
  FIXTURE_GRID_Z.slice(0, 2).map((z) => [0, ZONE_LIGHT_HEIGHT, z] as const);
/** Kept as a name: every tier now draws the same two rows. */
export const REDUCED_ZONE_LIGHT_POSITIONS = ZONE_LIGHT_POSITIONS;
const REFERENCE_POSITIONS: readonly (readonly [number, number, number])[] = REFERENCE_GRID_Z.map(
  (z) => [0, ZONE_LIGHT_HEIGHT, z] as const
);

/** Two sources on both arms and every tier; no camera-driven light removal. */
export function zoneLightPositions(
  _quality: GraphicsQuality,
  referenceBanks = false
): readonly (readonly [number, number, number])[] {
  return referenceBanks ? REFERENCE_POSITIONS : ZONE_LIGHT_POSITIONS;
}

/** One entry per ceiling fixture. */
export function floorPoolPositions(): [number, number][] {
  return FIXTURE_GRID_X.flatMap((x) => FIXTURE_GRID_Z.map((z) => [x, z] as [number, number]));
}

/**
 * Soft elliptical falloff for the floor pools.
 *
 * Authored in alpha because the material blends additively: three's
 * `AdditiveBlending` is `(SrcAlpha, One)`, so alpha is the falloff and the RGB
 * stays a flat tint.
 */
export function createLightPoolTexture(
  width: number = POOL_TEXTURE_WIDTH,
  height: number = POOL_TEXTURE_HEIGHT
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = ((x + 0.5) / width - 0.5) * 2 * POOL_LENGTHWISE_FALLOFF;
      const dy = ((y + 0.5) / height - 0.5) * 2;
      const radius = Math.min(1, Math.hypot(dx, dy));
      const alpha = Math.pow(1 - radius, 2.3);
      const offset = (y * width + x) * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

const LIGHT_POOL_TEXTURE = createLightPoolTexture();
const LIGHT_POOL_UNIT_PLANE = new THREE.PlaneGeometry(1, 1);

/**
 * Soft architectural sunbeam gradient: smooth cosine edge falloff across U
 * (no hard quad silhouette) and gentle vertical attenuation from skylight
 * aperture (top) down to the hall floor (bottom).
 */
function createSunbeamTexture(width = 64, height = 64): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const topFade = 1 - THREE.MathUtils.smoothstep(v, 0.86, 1.0);
    const bottomFade = Math.pow(v, 1.45);
    const vertical = topFade * bottomFade;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const edge = Math.sin(u * Math.PI);
      const across = Math.pow(edge, 2.0);
      const streak = 0.76 + 0.24 * Math.sin(u * Math.PI * 5.0);
      const alpha = Math.max(0, Math.min(1, across * vertical * streak));
      const offset = (y * width + x) * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

const SUNBEAM_TEXTURE = createSunbeamTexture();
const SUNBEAM_UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
const SKYLIGHT_HALF_X = SITE_LAYOUT.factory.floor.width / 4 - 5 * Math.cos(0.05);
const SKYLIGHT_BEAM_Y = SITE_LAYOUT.factory.bounds.maxY + 0.3;
const SKYLIGHT_BEAM_Z = [-26, 0, 26] as const;
const SKYLIGHT_CENTRES: readonly (readonly [number, number, number])[] = ([-1, 1] as const).flatMap(
  (side) => SKYLIGHT_BEAM_Z.map((z) => [SKYLIGHT_HALF_X * side, SKYLIGHT_BEAM_Y, z] as const)
);
const SUNBEAM_DAY_COLOR = new THREE.Color('#fff0cf');
const SUNBEAM_GOLDEN_COLOR = new THREE.Color('#ffbe66');
const _beamDir = new THREE.Vector3();
const _beamNegDir = new THREE.Vector3();
const _beamUp = new THREE.Vector3(0, 1, 0);
const _beamQuat = new THREE.Quaternion();
const _beamSpin = new THREE.Quaternion();
const _beamComposedQuat = new THREE.Quaternion();
const _beamSpinAxis = new THREE.Vector3(0, 1, 0);
const _beamPos = new THREE.Vector3();
const _beamScale = new THREE.Vector3();
const _beamMat = new THREE.Matrix4();
// Night is neutral-warm (about 3500 K), not sodium: `#ffa63d` turned the whole
// hall one amber at 22:00 and took the hue out of every machine (D-124).
const POOL_DAY_COLOR = new THREE.Color('#fbf8f2');
const POOL_WARM_COLOR = new THREE.Color('#ffd5a0');
const POOL_REF_COLOR = new THREE.Color('#ffe0a0');
const ZONE_LIGHT_DAY_COLOR = new THREE.Color(ZONE_LIGHT_COLOR);
const ZONE_LIGHT_NIGHT_COLOR = new THREE.Color('#ffe3c4');
const ZONE_LIGHT_REF_COLOR = new THREE.Color('#ffe8b0');
// A blind read of the hall at noon: at (1.36, 1.3, 1.2) the nearest `sifting`
// fitting read as "a flat grey slab ... switched off", no brighter than the
// sunlit liner behind it, and its reflector (lens x 0.42) as plain grey. About
// 4000 K and 1.7x: the lens tone-maps near white with warmth, and the
// reflector reads warm. Night is unchanged.
const FIXTURE_DAY_COLOR = new THREE.Color(2.3, 2.0, 1.55);
const FIXTURE_NIGHT_COLOR = new THREE.Color(2.6, 2.05, 1.4);

/** Shared overhead bay-light lens material driven by interior warmth (zero noon drift). */
export const FACTORY_FIXTURE_GLOW_MATERIAL = new THREE.MeshBasicMaterial({
  name: 'factory-fixture-lens',
  color: FIXTURE_DAY_COLOR.clone(),
  toneMapped: true,
});

const _poolMatrix = new THREE.Matrix4();
const _poolPosition = new THREE.Vector3();
const _poolQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const _poolScale = new THREE.Vector3(FLOOR_POOL_SCALE[0], FLOOR_POOL_SCALE[1], 1);

export function InteriorLightRig() {
  // Source count follows only the tier. Anything that adaptive
  // quality mutates inside a tier would re-run this selector without changing
  // the light count, and anything that changes the count more often than the
  // tier does is the recompile storm the note above exists to avoid.
  const quality = useGraphicsStore((state) => state.graphics.quality);
  const referenceLighting = useGraphicsStore(
    (state) => state.graphics.perfDebug.disableLightingPolish
  );
  const referenceBanks = useGraphicsStore(
    (state) => state.graphics.perfDebug.disableInteriorLightBanks
  );
  const zoneLights = zoneLightPositions(quality, referenceBanks);
  const poolsRef = useRef<THREE.InstancedMesh>(null);
  const beamsRef = useRef<THREE.InstancedMesh>(null);
  const rigRef = useRef<THREE.Group>(null);
  const atmosphere = useMemo(() => createAtmosphereState(), []);
  const celestial = useMemo(() => createCelestialState(), []);
  const lastIntensityRef = useRef(Number.NaN);
  const lastWarmthRef = useRef(Number.NaN);
  const lastSampleRef = useRef({
    gameDay: Number.NaN,
    gameTime: Number.NaN,
    weather: '',
    quality: '',
    referenceLighting: false,
    referenceBanks: false,
    indoorSkyOcclusion: false,
    hallDusk: Number.NaN,
  });
  const positions = useMemo(() => floorPoolPositions(), []);
  const poolMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: LIGHT_POOL_TEXTURE,
        color: POOL_DAY_COLOR.getHex(),
        transparent: true,
        opacity: FLOOR_POOL_OPACITY,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: POLYGON_OFFSET.standard.factor,
        polygonOffsetUnits: POLYGON_OFFSET.standard.units,
      }),
    []
  );
  const beamMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        name: 'interior-skylight-sunbeam',
        map: SUNBEAM_TEXTURE,
        color: '#ffdf9e',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    []
  );
  useFrame(() => {
    const { gameDay, gameTime, weather, isTabVisible } = useGameSimulationStore.getState();
    if (!isTabVisible) return;
    // The indoor sky term and its control (`litIndoorSky`, IndoorSkyOcclusion).
    const indoorSkyOcclusion = INDOOR_SKY_TERM.value > 0;
    const prev = lastSampleRef.current;
    if (
      prev.hallDusk === HALL_DUSK_TERM.value &&
      prev.gameDay === gameDay &&
      prev.gameTime === gameTime &&
      prev.weather === weather &&
      prev.quality === quality &&
      prev.referenceLighting === referenceLighting &&
      prev.referenceBanks === referenceBanks &&
      prev.indoorSkyOcclusion === indoorSkyOcclusion
    ) {
      return;
    }
    prev.hallDusk = HALL_DUSK_TERM.value;
    prev.gameDay = gameDay;
    prev.gameTime = gameTime;
    prev.weather = weather;
    prev.quality = quality;
    prev.referenceLighting = referenceLighting;
    prev.referenceBanks = referenceBanks;
    prev.indoorSkyOcclusion = indoorSkyOcclusion;
    const sampledAtmo = sampleAtmosphere(gameDay, gameTime, weather, atmosphere);
    const sampledCelestial = sampleCelestial(sampledAtmo, celestial);
    const daylight = referenceLighting ? 1 : sampledAtmo.daylight;
    const overcast = getOvercastWeight(sampledAtmo.cloudCoverage);
    const beamMesh = beamsRef.current;
    if (beamMesh) {
      const sunUp = sampledCelestial.sunDirection[1];
      const beamStrength =
        referenceLighting || sunUp < 0.08
          ? 0
          : sampledCelestial.sunOpacity *
            (1 - overcast) *
            THREE.MathUtils.smoothstep(sunUp, 0.08, 0.22) *
            (0.052 + 0.118 * sampledCelestial.goldenHour);
      beamMaterial.opacity = beamStrength;
      beamMaterial.color
        .copy(SUNBEAM_DAY_COLOR)
        .lerp(SUNBEAM_GOLDEN_COLOR, sampledCelestial.goldenHour);
      beamMesh.visible = beamStrength > 0.002;
      if (beamMesh.visible) {
        const sx = sampledCelestial.sunDirection[0];
        const sy = Math.max(sunUp, 0.34);
        const sz = sampledCelestial.sunDirection[2];
        _beamDir.set(-sx, -sy, -sz).normalize();
        _beamNegDir.copy(_beamDir).negate();
        const beamLength = Math.min(27, (SKYLIGHT_BEAM_Y - 1.2) / Math.max(-_beamDir.y, 0.32));
        _beamQuat.setFromUnitVectors(_beamUp, _beamNegDir);
        let idx = 0;
        for (const [cx, cy, cz] of SKYLIGHT_CENTRES) {
          _beamPos.set(
            cx + _beamDir.x * (beamLength * 0.5),
            cy + _beamDir.y * (beamLength * 0.5),
            cz + _beamDir.z * (beamLength * 0.5)
          );
          for (let cross = 0; cross < 2; cross += 1) {
            _beamSpin.setFromAxisAngle(_beamSpinAxis, cross === 0 ? 0.35 : 0.35 + Math.PI / 2);
            _beamComposedQuat.copy(_beamQuat).multiply(_beamSpin);
            _beamScale.set(cross === 0 ? 9.4 : 10.6, beamLength, 1);
            _beamMat.compose(_beamPos, _beamComposedQuat, _beamScale);
            beamMesh.setMatrixAt(idx, _beamMat);
            idx += 1;
          }
        }
        beamMesh.instanceMatrix.needsUpdate = true;
        beamMesh.computeBoundingSphere();
      }
    }
    const intensity = zoneWorkLightIntensity(daylight, quality, referenceBanks, indoorSkyOcclusion);
    const duskHold = hallDuskHold(sampledAtmo.solarElevation);
    const goldenWarmth = referenceLighting ? 0 : sampledCelestial.goldenHour * 0.48 * duskHold;
    const twilightWarmth = referenceLighting ? 0 : sampledAtmo.twilight * 0.88 * duskHold;
    const stormWarmth = referenceLighting ? 0 : overcast * 0.42;
    const warmth = referenceLighting
      ? 0
      : Math.max(
          1 - THREE.MathUtils.clamp(daylight, 0, 1),
          goldenWarmth,
          twilightWarmth,
          stormWarmth
        );
    if (intensity === lastIntensityRef.current && warmth === lastWarmthRef.current) return;
    lastIntensityRef.current = intensity;
    lastWarmthRef.current = warmth;
    for (const child of rigRef.current?.children ?? []) {
      if (child instanceof THREE.PointLight) {
        child.intensity = intensity;
        if (referenceLighting) {
          child.color.copy(ZONE_LIGHT_REF_COLOR);
        } else {
          child.color.copy(ZONE_LIGHT_DAY_COLOR).lerp(ZONE_LIGHT_NIGHT_COLOR, warmth);
        }
      }
    }
    if (referenceLighting) {
      poolMaterial.color.copy(POOL_REF_COLOR);
      poolMaterial.opacity = FLOOR_POOL_OPACITY;
      FACTORY_FIXTURE_GLOW_MATERIAL.color.copy(FIXTURE_DAY_COLOR);
    } else {
      poolMaterial.color.copy(POOL_DAY_COLOR).lerp(POOL_WARM_COLOR, warmth);
      poolMaterial.opacity = FLOOR_POOL_OPACITY + 0.34 * warmth;
      FACTORY_FIXTURE_GLOW_MATERIAL.color.copy(FIXTURE_DAY_COLOR).lerp(FIXTURE_NIGHT_COLOR, warmth);
    }
  });

  useEffect(() => {
    lastIntensityRef.current = Number.NaN;
    lastWarmthRef.current = Number.NaN;
    poolMaterial.color.copy(referenceLighting ? POOL_REF_COLOR : POOL_DAY_COLOR);
    if (referenceLighting) {
      FACTORY_FIXTURE_GLOW_MATERIAL.color.copy(FIXTURE_DAY_COLOR);
    }
  }, [poolMaterial, referenceLighting]);

  useEffect(
    () => () => {
      poolMaterial.dispose();
      beamMaterial.dispose();
    },
    [poolMaterial, beamMaterial]
  );

  useEffect(() => {
    const mesh = poolsRef.current;
    if (!mesh) return;
    positions.forEach(([x, z], index) => {
      _poolPosition.set(x, FLOOR_LAYERS.puddle, z);
      _poolMatrix.compose(_poolPosition, _poolQuaternion, _poolScale);
      mesh.setMatrixAt(index, _poolMatrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [positions]);

  return (
    <group ref={rigRef} name="interior-light-rig">
      {zoneLights.map((position, index) => (
        <pointLight
          key={`zone-light-${index}`}
          name={`interior-zone-light-${index}`}
          position={position as unknown as [number, number, number]}
          color={referenceLighting ? '#ffe8b0' : ZONE_LIGHT_COLOR}
          intensity={zoneWorkLightIntensity(1, quality, referenceBanks)}
          distance={ZONE_LIGHT_DISTANCE}
          decay={referenceBanks ? 2 : ZONE_LIGHT_DECAY}
          castShadow={false}
        />
      ))}
      <instancedMesh
        ref={poolsRef}
        name="interior-light-pools"
        args={[LIGHT_POOL_UNIT_PLANE, poolMaterial, positions.length]}
        renderOrder={RENDER_ORDER.floorEffects}
        dispose={null}
      />
      <instancedMesh
        ref={beamsRef}
        name="interior-skylight-sunbeams"
        args={[SUNBEAM_UNIT_PLANE, beamMaterial, SKYLIGHT_CENTRES.length * 2]}
        renderOrder={RENDER_ORDER.floorEffects + 1}
        visible={false}
        dispose={null}
      />
    </group>
  );
}
