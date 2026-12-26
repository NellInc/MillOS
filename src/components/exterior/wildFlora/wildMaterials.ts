/** What the wild plants and bank stones of E15 are made of. Neither has a picture. */
import * as THREE from 'three';
import { applyWorldSurface, composeWorldSurface } from '../../../utils/worldSurface';
import { lightBothSides } from '../../scenery/bothSides';
import { applyFoliageShading, FOLIAGE_SHADING_VERSION } from '../../scenery/foliageShading';
import { applyWindShader } from '../../scenery/WindDriver';

function createPlantMaterial() {
  const material = new THREE.MeshStandardMaterial({
    name: 'wild-plant',
    vertexColors: true,
    roughness: 0.84,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  applyWindShader(material, {
    heightRef: 0.9,
    strengthScale: 0.75,
    cacheKey: 'millos_wild_plant_wind',
  });
  applyFoliageShading(material, 'flower');
  lightBothSides(material);
  composeWorldSurface(material, 'vegetation', {
    cacheKey: `millos_wild_plant_v1_${FOLIAGE_SHADING_VERSION}`,
    worldRest: true,
    overrides: { weatherWet: true },
  });
  return material;
}

const createStoneMaterial = () =>
  applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'bank-stone',
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      envMapIntensity: 0.6,
    }),
    'masonry',
    { lichen: 0.3, weatherWet: true }
  );

let plant: THREE.MeshStandardMaterial | undefined;
let stone: THREE.MeshStandardMaterial | undefined;
export const wildPlantMaterial = () => (plant ??= createPlantMaterial());
export const bankStoneMaterial = () => (stone ??= createStoneMaterial());
