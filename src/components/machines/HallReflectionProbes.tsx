import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { MACHINE_MATERIALS as M } from './machineSurfaces';

// Sample the aisles, clear of the machine shells. Shared exterior hardware
// and silo zinc must keep the sky. PMREM reuses the standard roughness lookup
// and its sampler, including on machines with several texture maps already.
const BAYS = [
  {
    eye: [-3, 2.6, 35],
    surfaces: [M.mill, M.millGuard, M.roller, M.millAccent, M.millPanel, M.screen],
  },
  { eye: [6, 11.5, 24], surfaces: [M.sifter, M.sifterTray, M.platform] },
  { eye: [-4, 2.7, -7], surfaces: [M.packer, M.packerTrim, M.packerGuardPost] },
] as const;

function makeProbes(gl: THREE.WebGLRenderer, scene: THREE.Scene) {
  const target = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(0.35, 115, target);
  cube.coordinateSystem = gl.coordinateSystem;
  cube.updateCoordinateSystem();
  const filter = new THREE.PMREMGenerator(gl);
  const maps: THREE.WebGLRenderTarget[] = [];
  const previousMaps = new Map<THREE.Material, THREE.Texture | null>();
  let face = 0;
  let hour = -1;
  let weather = '';
  return {
    step() {
      const game = useGameSimulationStore.getState();
      if (face === 0) {
        if (Math.abs(hour - game.gameTime) < 0.5 && weather === game.weather) return;
        hour = game.gameTime;
        weather = game.weather;
      }
      const index = Math.floor(face / 6);
      const bay = BAYS[index];
      cube.position.fromArray(bay.eye);
      cube.updateMatrixWorld();
      const previous = gl.getRenderTarget();
      const side = gl.getActiveCubeFace();
      const mip = gl.getActiveMipmapLevel();
      const clear = gl.autoClear;
      const shadows = gl.shadowMap.autoUpdate;
      const pending = gl.shadowMap.needsUpdate;
      try {
        gl.shadowMap.autoUpdate = gl.shadowMap.needsUpdate = false;
        gl.autoClear = true;
        gl.setRenderTarget(target, face % 6);
        gl.render(scene, cube.children[face % 6] as THREE.Camera);
        if (face % 6 === 5) {
          gl.setRenderTarget(null);
          const first = !maps[index];
          const map = filter.fromCubemap(target.texture, maps[index]);
          maps[index] = map;
          if (first) {
            for (const material of bay.surfaces) {
              previousMaps.set(material, material.envMap);
              material.envMap = map.texture;
              material.defines = { ...material.defines, MILLOS_HALL_PROBE: 1 };
              material.needsUpdate = true;
            }
          }
        }
        face = (face + 1) % (6 * BAYS.length);
      } finally {
        gl.setRenderTarget(previous, side, mip);
        gl.autoClear = clear;
        gl.shadowMap.autoUpdate = shadows;
        gl.shadowMap.needsUpdate = pending;
      }
    },
    dispose() {
      maps.forEach((map, index) => {
        for (const material of BAYS[index].surfaces) {
          if (material.envMap !== map.texture) continue;
          // The global rig can change or dispose its map during a tier switch.
          const previous = previousMaps.get(material);
          material.envMap = previous === scene.environment ? previous : null;
          delete material.defines?.MILLOS_HALL_PROBE;
          material.needsUpdate = true;
        }
        map.dispose();
      });
      filter.dispose();
      target.dispose();
    },
  };
}

export function HallReflectionProbes() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const probes = useRef<ReturnType<typeof makeProbes> | null>(null);
  useLayoutEffect(() => {
    if (!gl.extensions.has('EXT_color_buffer_float')) return;
    const session = makeProbes(gl, scene);
    probes.current = session;
    return () => {
      probes.current = null;
      session.dispose();
    };
  }, [gl, scene]);
  useFrame(({ camera }) => {
    const { x, z } = camera.position;
    if (
      Math.abs(x) < 60 &&
      Math.abs(z) < 65 &&
      document.documentElement.dataset.sceneReady === 'true'
    ) {
      probes.current?.step();
    }
  });
  return null;
}
