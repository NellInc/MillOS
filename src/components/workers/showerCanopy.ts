import * as THREE from 'three';
import type { CommunityPose } from '../../simulation/communityLife';
import { WHEELCHAIR as CHAIR } from '../../constants/accessibilityLayout';
import { visualTerm } from '../../runtime/visualTerms';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

const accents = {
  'mill-west-round': ['#952635', '#bb3942', '#ffe29a'],
  'mill-west-relief': ['#106663', '#19888a', '#c4ece3'],
  'mill-east-round': ['#153f61', '#256188', '#f0b55c'],
  'mill-east-relief': ['#d07327', '#ee9e31', '#204253'],
} as const;

export const showers = visualTerm('journeyShowers');
export function rainKit(id: string) {
  if (!Object.hasOwn(accents, id)) return null;
  return {
    colour: accents[id as keyof typeof accents] as readonly [string, string, string],
    fromBus: id.startsWith('mill-east'),
    mounted: id === 'mill-east-relief',
    // On the canal the outer hand carries, the inside hand can still talk.
    side: id === 'mill-west-relief' ? -1 : 1,
    open: 0,
  };
}
export type RainKit = NonNullable<ReturnType<typeof rainKit>> & {
  /** C11: lent for the day, and opened by `wetDay/RainWear.tsx`. */
  lent?: boolean;
};

// These are the open stretches of the actual home routes. Fold before
// either portal, either passenger ramp, or the narrow cottage lane. A seek
// in a saved walk gives precisely the same spread as walking up to the mark.
export function exposeKit(kit: RainKit, wet: boolean, pose: CommunityPose) {
  if (kit.lent) return;
  const show =
    wet &&
    pose.visible &&
    (pose.task === 'Walking to the mill' ||
      pose.task === 'Heading home' ||
      pose.task === 'Catching Route 42 home');
  const [x, , z] = pose.position;
  const t = kit.fromBus ? Math.min(z - 83, 135 - z) : Math.min(-51 - x, x + 166);
  kit.open = show ? THREE.MathUtils.smoothstep(t, 0, 4.5) : 0;
}

const material = new THREE.MeshStandardMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  roughness: 0.44,
});
// One draw for shaft, ferrule, ribs and scalloped hem. A single morph folds
// the gores down the shaft; no cloth solver or per-frame buffer uploads.
export function makeCanopy(kit: RainKit) {
  const b = new PlotGeometry(),
    brass = '#edbe73',
    wood = '#522519';
  const shaft = (r: number, y: number, length: number, tint: string) =>
    b.add(new THREE.CylinderGeometry(r, r, length, 8).translate(0, y, 0), tint);
  shaft(0.008, 0.516, 1.04, '#372d25');
  shaft(0.018, 0, 0.164, wood);
  for (const y of [-0.078, 0.076, 0.681, 1.05]) shaft(0.021, y, 0.017, brass);
  if (kit.mounted) b.rolled([0.057, 0.063, 0.06], [0, 0, 0], '#313e43', 0.009);
  else {
    const handle = new THREE.TorusGeometry(0.046, 0.014, 6, 12, Math.PI);
    b.add(
      handle
        .rotateZ(Math.PI)
        .rotateY(Math.PI / 2)
        .translate(0, -0.076, -0.046),
      wood
    );
    b.round([0, -0.074, -0.092], [0.015, 0.011, 0.015], brass);
  }
  const fixed = b.parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const p: number[] = [],
    indices: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    hem: number[] = [];
  const tint = new THREE.Color();
  const rows = [
    [0.006, 1.031],
    [0.146, 1.024],
    [0.286, 0.988],
    [0.408, 0.922],
    [0.514, 0.821],
    [0.521, 0.807],
    [0.523, 0.8],
  ];
  for (let i = 0; i < 10; i++) {
    const start = p.length / 3;
    for (const [j, [r, y]] of rows.entries()) {
      const u = r / 0.523;
      for (let k = 0; k <= 4; k++) {
        const t = k / 4,
          theta = (i + t) * Math.PI * 0.2,
          billows = Math.sin(t * Math.PI);
        const x = Math.sin(theta),
          z = Math.cos(theta);
        const radius = r * (1 - 0.046 * u * billows);
        p.push(x * radius, y + 0.032 * u * billows, z * radius);
        hem.push(0.005 + u * (0.04 - 0.019 * billows));
        uv.push(t, u);
        tint.set(kit.colour[j === 5 ? 2 : i % 2]);
        tint.multiplyScalar((k === 0 || k === 4 ? 0.63 : 1.1) * (j === 6 ? 0.5 : 1));
        colors.push(tint.r, tint.g, tint.b);
        const v = start + j * 5 + k;
        if (j && k) indices.push(v - 6, v - 5, v, v - 6, v, v - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry().setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  b.add(g, '#ffffff');
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const geometry = b.finish({ keepIndices: true });
  const folded = geometry.getAttribute('position').clone();
  for (let i = fixed; i < folded.count; i++) {
    const x = folded.getX(i),
      z = folded.getZ(i),
      r = Math.hypot(x, z);
    const radius = hem[i - fixed];
    folded.setXYZ(i, (x / r) * radius, 1.031 - r * 1.04, (z / r) * radius);
  }
  geometry.morphAttributes.position = [folded];
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  mesh.name = kit.mounted ? 'frame-mounted-canopy' : 'walking-umbrella';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.raycast = () => {};
  return mesh;
}

export function poseCanopy(
  mesh: THREE.Mesh,
  kit: RainKit,
  amount: number,
  seconds: number,
  height: number
) {
  mesh.visible = amount > 0.001;
  if (!mesh.visible) return;
  mesh.morphTargetInfluences![0] = 1 - amount;
  const sway = Math.sin(seconds * 2.94),
    rise = Math.sin(seconds * 5.88);
  if (kit.mounted) {
    // A quick-release bracket on the real left back post. Both hands remain
    // on the push rims and the rear pole stays behind the shoulders.
    mesh.position.set(
      CHAIR.seatWidth / 2 + 0.01,
      CHAIR.seatHeight + CHAIR.backrestHeight,
      CHAIR.seatBackZ - 0.04
    );
    mesh.rotation.set(0.224, 0, 0.18);
  } else {
    mesh.position.set(
      kit.side * (0.244 + 0.012 * sway),
      1.218 * height + 0.012 * rise + 0.037 * (1 - amount),
      0.233 + 0.013 * sway
    );
    mesh.rotation.set(
      -0.155 * amount + 0.019 * rise,
      0,
      kit.side * (0.106 * amount + 0.018 * sway)
    );
  }
  mesh.scale.setScalar(Math.min(1, 0.68 + amount * 2.25));
}
