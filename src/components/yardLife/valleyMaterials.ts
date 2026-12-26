/** What the valley's cars and the yard's goods are made of, one of each for all of them (art entry D7). */
import * as THREE from 'three';
import { applyVehicleSurface } from '../../utils/vehicleSurface';
import { applyWorldSurface } from '../../utils/worldSurface';

export const COACHWORK = applyVehicleSurface(
  new THREE.MeshStandardMaterial({
    name: 'valley-car-body',
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.06,
    envMapIntensity: 1.2,
  }),
  { grime: 0.2, grimeFloor: 0.08, grimeCeiling: 1.1, ribPitch: 0, weatherWet: true }
);
export const GLASS = new THREE.MeshStandardMaterial({
  name: 'valley-car-glass',
  color: '#7d9197',
  roughness: 0.06,
  metalness: 0.1,
  envMapIntensity: 1.3,
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
});

/** Timber, straps, paint and steel out in the weather: one material for the yard. */
export const YARD_GOODS = applyWorldSurface(
  new THREE.MeshStandardMaterial({
    name: 'front-yard-goods',
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.04,
  }),
  'vehicle',
  { weatherWet: true }
);
