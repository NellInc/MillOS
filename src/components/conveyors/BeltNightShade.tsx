/**
 * THE SHIPPING BELT'S SHADE UNDER THE HALL'S LAMPS (endNight).
 *
 * After dark all the light comes from rows of fittings overhead, and the nearest one hangs sixteen
 * metres to the mill side of the shipping belt (`FIXTURE_GRID_Z`). So the belt's shade falls under
 * it and out over the walking lane on the dock side, broad and soft, darkest just off its middle.
 * The lamps throw no shadow map; this is that shade, laid once along the run. It comes with the
 * dark (`HALL_AFTER_DARK`) and is not drawn at all by day, when the sun throws its own.
 */
import { useFrame } from '@react-three/fiber';
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FLOOR_LAYERS, POLYGON_OFFSET, RENDER_ORDER } from '../../constants/renderLayers';
import { CONVEYOR_LAYOUT } from '../../constants/siteLayout';
import { HALL_AFTER_DARK } from '../../shaders/hallAfterDark';
import { createColorDataTexture } from '../../utils/textureGenerator';

export const BELT_NIGHT_SHADE = {
  /** The strip, metres across the run, and how far its middle lies to the dock side. */
  width: 5,
  aside: 0.45,
  /** What the darkest line loses, and the spread to the mill side and to the dock side, metres. */
  deepest: 0.7,
  near: 0.62,
  far: 1.05,
  /** Over the last of the run it goes out. */
  ends: 1.4,
} as const;

/** The share of light lost `z` metres to the dock side of the belt's middle. */
export function beltShadeAt(z: number): number {
  const { aside, deepest, near, far, width } = BELT_NIGHT_SHADE;
  const off = z - aside * 0.6;
  const edge = 1 - Math.min(1, Math.abs(z - aside) / (width / 2)) ** 4;
  return deepest * edge * Math.exp(-0.5 * (off / (off < 0 ? near : far)) ** 2);
}

const noHit = () => {};

export const BeltNightShade: React.FC = () => {
  const mesh = useRef<THREE.Mesh>(null);
  const { position, length } = CONVEYOR_LAYOUT.shipping;
  const map = useMemo(() => {
    const [across, along] = [64, 64];
    const data = new Uint8Array(across * along * 4);
    for (let y = 0; y < across; y += 1) {
      // The plane lies on its back: v runs from the dock side to the mill side.
      const z = (0.5 - (y + 0.5) / across) * BELT_NIGHT_SHADE.width + BELT_NIGHT_SHADE.aside;
      for (let x = 0; x < along; x += 1) {
        const end = (Math.min(x + 0.5, along - x - 0.5) / along) * length;
        const shade = beltShadeAt(z) * THREE.MathUtils.smoothstep(end, 0, BELT_NIGHT_SHADE.ends);
        data[(y * along + x) * 4 + 3] = Math.round(shade * 255);
      }
    }
    return createColorDataTexture(data, along, across);
  }, [length]);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(() => {
    if (!mesh.current) return;
    const dark = HALL_AFTER_DARK.value;
    mesh.current.visible = dark > 0.002;
    (mesh.current.material as THREE.MeshBasicMaterial).opacity = dark;
  });
  return (
    <mesh
      ref={mesh}
      name="belt-night-shade"
      visible={false}
      userData={{ noStaticBatch: true }}
      position={[position[0], FLOOR_LAYERS.wornSecondary, position[2] + BELT_NIGHT_SHADE.aside]}
      rotation={[-Math.PI / 2, 0, 0]}
      renderOrder={RENDER_ORDER.floorDeposits}
      raycast={noHit}
    >
      <planeGeometry args={[length, BELT_NIGHT_SHADE.width]} />
      <meshBasicMaterial
        color="#000000"
        map={map}
        transparent
        depthWrite={false}
        toneMapped={false}
        polygonOffset
        polygonOffsetFactor={POLYGON_OFFSET.standard.factor}
        polygonOffsetUnits={POLYGON_OFFSET.standard.units}
      />
    </mesh>
  );
};
