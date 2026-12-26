import { useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { WATER_VISUAL_TIME } from '../../utils/waterAppearance';
import { CANAL_WEIR_IMPACT, CANAL_OUTLET } from './canalOutletGeometry';
import { birdAt, birdsOf, type BirdPlace } from './Waterfowl';
import { layBirdWake } from './waterfowlWake';
import { FOWL_CLOCK } from './fowl/fowlClock';
import { layFowlTide, moveFowlTiles, type FowlTide } from './fowl/fowlWater';
import { artOn } from '../../runtime/artSwitches';
import { visualTerm } from '../../runtime/visualTerms';
import { CANAL_LOCK_ON } from '../../constants/canalLockLayout';

// Four local 12 metre patches, not a simulation of the whole valley.
// RG stores the disturbance normal, B stores entrained air, A the contact shadow. Reconstruct
// emission positions at the instant of each stroke, so seeks and pauses
// are exact, and old rings never turn with the bird.
export const tide = { value: 1 };
const tiles: [number, number][] = [
  [-144, -45],
  // ART E8: 58 goes when E8 is on for good; the swans and their rings moved (Waterfowl.tsx).
  [-144, CANAL_LOCK_ON ? -12 : 58],
  [128, 125],
  [CANAL_WEIR_IMPACT.position[0], CANAL_WEIR_IMPACT.position[1] - 4],
];
/** The V behind each bird (ART A17), over the entry's own switch: 0 leaves only the rings. */
export const BIRD_WAKE = visualTerm('artA17wake');
// ART A17: 128 goes when A17 is on for good; a V's crests are finer than the rings'.
const side = artOn('A17') ? 192 : 128,
  /** Texels to one of the rings' own, which were drawn at 128 to a patch. */
  fine = side / 128,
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
  lastMask = -1,
  // ART G5: where the birds' squares lie; a player who walks on while the game is paused moves them.
  lastLaid = 0;
function ring(tile: number, x: number, z: number, r: number, energy: number, air: number) {
  const ox = (tile % 2) * side,
    oy = (tile >> 1) * side;
  const u = (x - tiles[tile][0]) * scale + side / 2 - 0.5,
    v = (z - tiles[tile][1]) * scale + side / 2 - 0.5;
  const radius = r * scale,
    span = radius + 2.5 * fine;
  const loX = Math.max(1, Math.floor(u - span)),
    hiX = Math.min(side - 2, u + span);
  const hiY = Math.min(side - 2, v + span);
  for (let y = Math.max(1, Math.floor(v - span)); y <= hiY; y++)
    for (let i = loX; i <= hiX; i++) {
      const dx = i - u,
        dy = y - v,
        d = Math.sqrt(dx * dx + dy * dy),
        q = (d - radius) / fine;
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
const swimmers = (['bridge', 'lock', 'lake'] as const).map(birdsOf);
const place: BirdPlace = { x: 0, z: 0, heading: 0, speed: 0 };
const patchOf = tiles.map(([x, z], i) => ({
  field,
  size,
  side,
  scale,
  // World to texel: texel = (world - x0) * scale, before the quarter's own offset.
  x0: x - 6 + 0.5 / scale,
  z0: z - 6 + 0.5 / scale,
  ox: (i % 2) * side,
  oy: (i >> 1) * side,
}));
/** ART G5: the first three squares go with the birds; once G5 is on for good, `swimmers` and the still ones go. */
const fowlTide: FowlTide = {
  scale,
  tiles,
  patchOf: (i) => ({
    ...patchOf[i],
    x0: tiles[i][0] - 6 + 0.5 / scale,
    z0: tiles[i][1] - 6 + 0.5 / scale,
  }),
  ring,
  layWake: layBirdWake,
};
const [cx, cz] = CANAL_WEIR_IMPACT.position;
const events = Array.from({ length: 72 }, (_, i) => ({
  x: cx + (((i * 0.618033989) % 1) - 0.5) * 7.62,
  offset: (i * 0.754877666) % 1,
  lift: 1.25 + ((i * 0.3743) % 1) * 2.25,
  drift: 0.36 + ((i * 0.2359) % 1) * 1.11,
  lateral: 0.52 * Math.sin(i * 34.7),
}));
const period = 2.65;
const clip = new THREE.Matrix4(),
  frustum = new THREE.Frustum(),
  // A patch, and a few metres more for a view that turns before the frame is drawn.
  patch = new THREE.Sphere(new THREE.Vector3(), 12);
/** Whether the viewer has any of these patches before them. */
function inView(from: number, to: number, view?: THREE.Camera) {
  for (let i = from; i < to; i++) {
    patch.center.set(tiles[i][0], 0, tiles[i][1]);
    if (!view || frustum.intersectsSphere(patch)) return true;
  }
  return false;
}
export function updateTide(time: number, camera?: THREE.Vector3, view?: THREE.Camera) {
  if (!tide.value) return;
  const fowl = artOn('G5');
  // The birds go by the shown hour and the weir by the water's own seconds.
  const tick = Math.floor(time * 30) + (fowl ? Math.floor(FOWL_CLOCK.seconds * 30) * 1e-9 : 0);
  if (view)
    frustum.setFromProjectionMatrix(
      clip.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse),
      view.coordinateSystem,
      view.reversedDepth
    );
  // The birds' squares move with them, seen or not.
  const laid = fowl ? moveFowlTiles(fowlTide, camera) : 0;
  let mask = laid && inView(0, 3, view) ? 16 : 0;
  for (let i = fowl ? 3 : 0; i < 4; i++) {
    const [x, z] = tiles[i];
    if (camera && (camera.x - x) ** 2 + (camera.z - z) ** 2 + camera.y ** 2 >= 65 ** 2) continue;
    if (inView(i, i + 1, view)) mask |= 1 << i;
  }
  if (!mask || (previous === tick && mask === lastMask && laid === lastLaid)) return;
  previous = tick;
  lastMask = mask;
  lastLaid = laid;
  const t = Math.floor(time * 30) / 30;
  const vee = artOn('A17') ? BIRD_WAKE.value : 0;
  pixels.fill(0x00008080);
  if (mask & 16) layFowlTide(fowlTide, vee);
  for (let j = 0; j < 3; j++)
    if (mask & (1 << j))
      for (const b of swimmers[j]) {
        birdAt(b, t, place);
        ring(j, place.x, place.z, Math.abs(b.r) * 0.92, 0, -352);
        const phase = t * 2.52 + b.phase;
        for (let n = 0; n < 4; n++) {
          const age = ((phase / Math.PI - Math.floor(phase / Math.PI) + n) * Math.PI) / 2.52;
          const a = (t - age) * b.rate + b.phase;
          const strength = (1 - age / 5) ** 2 * (0.34 + 0.66 * (1 - Math.cos(a)) * 0.5);
          birdAt(b, t - age, place);
          ring(
            j,
            place.x,
            place.z,
            0.17 + age * 0.52,
            // Under a V the strokes' rings are only a stir in the water between its arms.
            (vee > 0 ? 44 : 123) * strength * Math.min(1, age * 6),
            0
          );
        }
      }
  if (vee > 0)
    for (let j = 0; j < 3; j++)
      if (mask & (1 << j)) for (const bird of swimmers[j]) layBirdWake(patchOf[j], bird, t, vee);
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
