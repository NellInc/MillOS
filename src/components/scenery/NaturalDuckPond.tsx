import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  WATER_MICRO_NORMAL_GLSL,
  WATER_PRECIPITATION,
  WATER_PROFILES,
  WATER_WIND,
} from '../../utils/waterAppearance';
import { RAIN_FAR, RAIN_RING_STRENGTH, RAIN_RINGS_GLSL } from '../../shaders/rainRings';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { GENERATED_ASSET_PATHS } from '../../utils/modelLoader';
import { artOn } from '../../runtime/artSwitches';
import { pubOn } from '../../constants/pubFinish';
import { mendPond, POND_BRICK, POND_MIRROR } from '../village/mend/pondWall';
import { POND_FOWL, POND_FOWL_GLSL } from '../exterior/fowl/fowlPond';

/** At pond speed 0.35, 8000PI gives 882, 2268, 1526 cycles for the actual micro trains.
 * Working if the existing pause/wrap test verifies each actual shader frequency. */
export const POND_VISUAL_PERIOD = Math.PI * 8000;

/** The authored atlas reserves strongly blue texels for the level water disc.
 * Shade those texels in place so brickwork, limestone and reeds share one draw
 * with the animated water. Working if day/night close-ups retain continuous
 * muted water and clean masonry without an extra surface or light.
 */
export function applyPondWater(material: THREE.MeshStandardMaterial, time: { value: number }) {
  const fowl = artOn('G5');
  const brick = pubOn('basin');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.pondTime = time;
    shader.uniforms.pondWind = WATER_WIND;
    shader.uniforms.pondRain = WATER_PRECIPITATION;
    shader.uniforms.pondRainRings = RAIN_RING_STRENGTH;
    shader.uniforms.pondSpeed = { value: WATER_PROFILES.pond.speed };
    shader.uniforms.pondSlope = { value: WATER_PROFILES.pond.rippleStrength };
    shader.uniforms.pondRoughness = { value: WATER_PROFILES.pond.roughness };
    // ART finPub: the teal goes when it is on for good. Still water over mud is dark, and what
    // one sees on it is the wall, the trees and the sky (below).
    shader.uniforms.pondDeep = { value: new THREE.Color(brick ? '#1f2c22' : '#345c60') };
    shader.uniforms.pondShallow = { value: new THREE.Color(brick ? '#38452f' : '#5b7861') };
    if (fowl) Object.assign(shader.uniforms, POND_FOWL);
    shader.vertexShader =
      `varying vec3 vPondPosition;\nvarying vec3 vPondUp;\nvarying vec3 vPondWorldPosition;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPondPosition = position;\nvPondWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;\nvPondUp = normalMatrix * vec3(0.0, 1.0, 0.0);'
      );
    shader.fragmentShader =
      `varying vec3 vPondPosition;\nvarying vec3 vPondUp;\nvarying vec3 vPondWorldPosition;\nuniform float pondTime;\nuniform float pondWind;\nuniform float pondRain;\nuniform float pondRainRings;\nuniform float pondSpeed;\nuniform float pondSlope;\nuniform float pondRoughness;\nuniform vec3 pondDeep;\nuniform vec3 pondShallow;\n${WATER_MICRO_NORMAL_GLSL}\n${RAIN_RINGS_GLSL}\n${fowl ? POND_FOWL_GLSL : ''}${shader.fragmentShader}`
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
        // Atlas water is strongly blue; reeds are green, masonry warm mineral.
        // Test relative chroma so shaded blue texels retain the same identity.
        float pondWater = smoothstep(0.22, 0.48,
          (diffuseColor.b - max(diffuseColor.r, diffuseColor.g)) / max(0.001, diffuseColor.b));
        float pondMargin = smoothstep(3.5, 4.85, length(vPondPosition.xz));
        vec3 pondColour = mix(pondDeep, pondShallow, pondMargin);
        diffuseColor.rgb = mix(diffuseColor.rgb, pondColour, pondWater);${brick ? POND_BRICK : ''}`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, pondRoughness, pondWater);'
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - pondWater;'
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        // Almost still: the same filtered micro-relief as the other water,
        // with the pond's sheltered slope and speed. No bank displacement.
        vec2 pondSlopeValue = millosWaterSlope(vPondWorldPosition.xz, pondTime * pondSpeed,
          pondSlope * mix(0.7, 1.25, clamp(pondWind, 0.0, 1.0)));
        // Rain rings (shaders/rainRings.ts), on a uniform branch: dry is free.
        float pondRainFar = pondRain * pondRainRings
          * millosRainUnresolved(length(fwidth(vPondWorldPosition.xz)));
        if (pondRain > 0.0) {
          pondSlopeValue += millosRainRings(vPondWorldPosition.xz, pondTime, pondRain * pondRainRings).xy * 1.5;
        }
        ${fowl ? 'pondSlopeValue += millosPondFowl(vPondWorldPosition.xz, length(fwidth(vPondWorldPosition.xz)));\n        ' : ''}roughnessFactor = min(roughnessFactor + ${RAIN_FAR.roughness.toFixed(2)} * pondRainFar * pondWater, 1.0);
        vec3 pondNormal = normalize(vPondUp + mat3(viewMatrix) * vec3(pondSlopeValue.x, 0.0, pondSlopeValue.y));
        normal = normalize(mix(normal, pondNormal, pondWater));`
        );
    // ART G5: the white birds stand in the pond as in a dull mirror.
    if (fowl)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `if (pondWater > 0.01) {
          vec3 pondEye = normalize(vPondWorldPosition - cameraPosition);
          vec3 pondFlat = normalize(vec3(pondSlopeValue.x * 0.5, 1.0, pondSlopeValue.y * 0.5));
          vec4 pondBird = millosPondFowlImage(vPondWorldPosition, reflect(pondEye, pondFlat),
            length(fwidth(vPondWorldPosition.xz)));
          vec3 pondFall = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse)
            / max(diffuseColor.rgb, vec3(${brick ? '0.004' : '0.02'}));
          float pondMirror = 0.13 + 0.62 * pow(1.0 - max(-pondEye.y, 0.0), 2.5);
          ${brick ? POND_MIRROR : ''}
          outgoingLight = mix(outgoingLight, pondBird.rgb * pondFall, pondBird.a * pondMirror * pondWater);
        }
        #include <opaque_fragment>`
      );
  };
  material.customProgramCacheKey = () =>
    'millos-retained-pond-water-v5' + (fowl ? '-fowl' : '') + (brick ? '-brick-v2' : '');
}

export function NaturalDuckPond() {
  const { scene } = useDracoGLTF(GENERATED_ASSET_PATHS.duckpond);
  const reducedMotion = useReducedMotion();
  const { model, materials, geometries, time } = useMemo(() => {
    const model = scene.clone(true);
    const time = { value: 0 };
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.MeshStandardMaterial[] = [];
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (!(object.material instanceof THREE.MeshStandardMaterial))
        throw new Error('Pond water requires the authored standard material');
      const material = object.material.clone();
      applyPondWater(material, time);
      object.material = material;
      if (pubOn('basin')) {
        const geometry = mendPond(object.geometry);
        if (geometry !== object.geometry) {
          object.geometry = geometry;
          geometries.push(geometry);
          // The stones at the foot are each a shade apart.
          material.vertexColors = true;
        }
      }
      // Stable runtime inspection identifier, also used by existing capture tools.
      object.name = 'duckpond-natural-water-and-retained-bank';
      object.castShadow = true;
      object.receiveShadow = true;
      materials.push(material);
    });
    return { model, materials, geometries, time };
  }, [scene]);
  useFrame((_, delta) => {
    const { gameSpeed, isTabVisible } = useGameSimulationStore.getState();
    // The pond belongs to the same paused/hidden world as its ducks. Holding
    // this accumulated phase avoids catching up skipped wall time on resume.
    // Working if pause/hidden/reduced holds all retain the exact water phase.
    if (!reducedMotion && isTabVisible && gameSpeed > 0)
      time.value = (time.value + Math.min(delta, 0.1)) % POND_VISUAL_PERIOD;
  });
  useEffect(
    () => () => {
      materials.forEach((material) => material.dispose());
      geometries.forEach((geometry) => geometry.dispose());
    },
    [materials, geometries]
  );
  return <primitive object={model} position={[0, -0.45, 0]} dispose={null} />;
}
