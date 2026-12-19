import { useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { WATER_VISUAL_TIME } from '../../utils/waterAppearance';
import { CANAL_WEIR_IMPACT, CANAL_OUTLET } from './canalOutletGeometry';
import { flights, birdTrack } from './Waterfowl';

// Four local 12 metre patches, not a simulation of the whole valley.
// RG stores the disturbance normal, B stores entrained air, A the contact shadow. Reconstruct
// emission positions at the instant of each stroke, so seeks and pauses
// are exact, and old rings never turn with the bird.
export const tide = { value: 1 };
const tiles = [
  [-144, -45],
  [-144, 58],
  [128, 125],
  [CANAL_WEIR_IMPACT.position[0], CANAL_WEIR_IMPACT.position[1] - 4],
] as const;
const side = 128,
  size = 2 * side,
  scale = side / 12;
const bytes = new Uint8Array(size * size * 4);
const pixels = new Uint32Array(bytes.buffer);
const field = new Uint8ClampedArray(bytes.buffer);
export const disturbance = createLinearDataTexture(bytes, size, size);
disturbance.generateMipmaps = false;
disturbance.anisotropy = 1;
disturbance.magFilter = disturbance.minFilter = THREE.LinearFilter;
disturbance.wrapS = disturbance.wrapT = THREE.ClampToEdgeWrapping;
let previous = -1,
  lastMask = -1;
function ring(tile: number, x: number, z: number, r: number, energy: number, air: number) {
  const ox = (tile % 2) * side,
    oy = (tile >> 1) * side;
  const u = (x - tiles[tile][0]) * scale + side / 2 - 0.5,
    v = (z - tiles[tile][1]) * scale + side / 2 - 0.5;
  const radius = r * scale,
    span = radius + 2.5;
  const loX = Math.max(1, Math.floor(u - span)),
    hiX = Math.min(side - 2, u + span);
  const hiY = Math.min(side - 2, v + span);
  for (let y = Math.max(1, Math.floor(v - span)); y <= hiY; y++)
    for (let i = loX; i <= hiX; i++) {
      const dx = i - u,
        dy = y - v,
        d = Math.sqrt(dx * dx + dy * dy),
        q = d - radius;
      const k = ((y + oy) * size + ox + i) * 4;
      if (Math.abs(q) < 2.5) {
        const f = (energy * q * (1 - 0.16 * q * q) ** 2) / Math.max(0.5, d);
        field[k] += dx * f;
        field[k + 1] += dy * f;
      }
      if (air < 0 && d < radius) field[k + 3] += -air * (1 - d / radius);
      if (air > 0 && d < radius) field[k + 2] += air * (1 - d / radius);
    }
}
const paths = ([flights.bridge, flights.lock, flights.lake] as const).map((group) =>
  group.map(([x, z, yaw, r, coat], i) => ({ x, z, yaw, r, ...birdTrack(x, z, coat === 'swan', i) }))
);
const [cx, cz] = CANAL_WEIR_IMPACT.position;
const events = Array.from({ length: 72 }, (_, i) => ({
  x: cx + (((i * 0.618033989) % 1) - 0.5) * 7.62,
  offset: (i * 0.754877666) % 1,
  lift: 1.25 + ((i * 0.3743) % 1) * 2.25,
  drift: 0.36 + ((i * 0.2359) % 1) * 1.11,
  lateral: 0.52 * Math.sin(i * 34.7),
}));
const period = 2.65;
export function updateTide(time: number, camera?: THREE.Vector3) {
  if (!tide.value) return;
  const tick = Math.floor(time * 30);
  let mask = 0;
  for (let i = 0; i < 4; i++)
    if (
      !camera ||
      (camera.x - tiles[i][0]) ** 2 + (camera.z - tiles[i][1]) ** 2 + camera.y ** 2 < 65 ** 2
    )
      mask |= 1 << i;
  if (!mask || (previous === tick && mask === lastMask)) return;
  previous = tick;
  lastMask = mask;
  const t = tick / 30;
  pixels.fill(0x00008080);
  for (let j = 0; j < 3; j++)
    if (mask & (1 << j))
      for (const b of paths[j]) {
        const now = t * b.rate + b.phase;
        const yaw = b.yaw + Math.sign(b.r) * (now - 0.88 * Math.sin(now) - b.atStart);
        ring(
          j,
          b.x + b.r * (Math.cos(b.yaw) - Math.cos(yaw)),
          b.z + b.r * (Math.sin(yaw) - Math.sin(b.yaw)),
          Math.abs(b.r) * 0.92,
          0,
          -352
        );
        const phase = t * 2.52 + b.phase;
        for (let n = 0; n < 4; n++) {
          const age = ((phase / Math.PI - Math.floor(phase / Math.PI) + n) * Math.PI) / 2.52;
          const a = (t - age) * b.rate + b.phase,
            h = b.yaw + Math.sign(b.r) * (a - 0.88 * Math.sin(a) - b.atStart);
          const strength = (1 - age / 5) ** 2 * (0.34 + 0.66 * (1 - Math.cos(a)) * 0.5);
          ring(
            j,
            b.x + b.r * (Math.cos(b.yaw) - Math.cos(h)),
            b.z + b.r * (Math.sin(h) - Math.sin(b.yaw)),
            0.17 + age * 0.52,
            123 * strength * Math.min(1, age * 6),
            0
          );
        }
      }
  if (mask & 8)
    for (const e of events) {
      const flight = (2 * e.lift) / 9.81;
      const cycle = t / period + e.offset - flight / period;
      const age = (cycle - Math.floor(cycle)) * period;
      const x = e.x + flight * e.lateral + age * 0.28,
        z = cz - 0.12 - flight * e.drift - age * 1.25;
      const fade = (1 - age / period) ** 2 * Math.min(1, age * 10);
      ring(3, x, z, 0.18 + 0.42 * age, 120 * fade, 360 * fade);
    }
  disturbance.needsUpdate = true;
}

// Droplets and returning foam share the exact ballistic landing. One
// instanced draw; daylight scattering follows the same clock as the sheet.
export const sprayLight = { value: 0 };
export function WeirSpray() {
  const spray = useMemo(() => {
    const mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({
        color: '#e1f6ef',
        roughness: 0.18,
        transparent: true,
        depthWrite: false,
        opacity: 0.54,
        emissive: '#e0f6ff',
        emissiveIntensity: 0,
      }),
      events.length * 5
    );
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = 'weir-return-spray';
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, CANAL_OUTLET.lowerLevel, cz), 5);
    return { mesh, drop: new THREE.Object3D() };
  }, []);
  useEffect(
    () => () => {
      spray.mesh.dispose();
      spray.mesh.geometry.dispose();
      spray.mesh.material.dispose();
    },
    [spray]
  );
  useFrame(({ camera }) => {
    const { mesh, drop } = spray;
    mesh.visible =
      !!tide.value &&
      (camera.position.x - cx) ** 2 + (camera.position.z - cz) ** 2 + camera.position.y ** 2 <
        60 ** 2;
    if (!mesh.visible) return;
    mesh.material.emissiveIntensity = sprayLight.value * 1.18;
    let count = 0;
    for (const e of events) {
      const age = ((WATER_VISUAL_TIME.value / period + e.offset) % 1) * period;
      for (let i = 0; i < 5; i++) {
        const a = age - i * 0.029,
          vy = e.lift - i * 0.137;
        if (a <= 0 || a >= (2 * vy) / 9.81) continue;
        drop.position.set(
          e.x + e.lateral * a + i * 0.077 * Math.sin(e.x * 16 + i * 23),
          CANAL_OUTLET.lowerLevel + a * (vy - 4.905 * a),
          cz - 0.12 - e.drift * a
        );
        const w = 0.014 - i * 0.002;
        drop.scale.set(w, w * (1 + 0.38 * Math.abs(vy - 9.81 * a)), w);
        drop.rotation.x = Math.atan2(-e.drift, vy - 9.81 * a);
        drop.updateMatrix();
        mesh.setMatrixAt(count++, drop.matrix);
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={spray.mesh} dispose={null} />;
}
