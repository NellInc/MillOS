// Node 24: node scripts/bake-hall-light.mjs /path/to/meshToGaussianProxy.ts
// Input: https://github.com/jordan-gibbs/QuasiRay/blob/94582fd62344d703ed4ee0f9f5121d5d60608202/src/proxy/meshToGaussianProxy.ts
// MIT, Jordan Gibbs. Only the resulting light samples ship. No network at build time.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildSync } from 'esbuild';
import * as T from 'three/webgpu';
import { MeshBVH } from 'three-mesh-bvh';
import assert from 'node:assert/strict';

const source = readFileSync(process.argv[2]);
assert.equal(
  createHash('sha256').update(source).digest('hex'),
  '8f5d9305dba97a5ab93dfae80a3305c7ba7d9cfc86b28fa0946f396e885af04c'
);
const { outputFiles } = buildSync({
  stdin: {
    contents:
      source.toString() +
      '\nexport {MachineType} from "./src/types"; export {buildSpoutRoutes,createSpoutTubeGeometry} from "./src/components/flow/spoutRoutes"; export {RoofDaylight} from "./src/components/infrastructure/roofDaylight"; export {SITE_LAYOUT as site, PROCESS_GALLERY_POST_X as posts} from "./src/constants/siteLayout"; export {sampleCelestial,sampleAtmosphere} from "./src/simulation/atmosphere";',
    loader: 'ts',
    resolveDir: process.cwd(),
  },
  platform: 'node',
  format: 'esm',
  bundle: true,
  write: false,
  external: ['three/webgpu'],
});
const js = outputFiles[0].text.replace(
  '"three/webgpu"',
  JSON.stringify(import.meta.resolve('three/webgpu'))
);
const {
  buildGaussianProxyFromScene,
  MachineType,
  buildSpoutRoutes,
  createSpoutTubeGeometry,
  RoofDaylight,
  posts,
  site,
  sampleCelestial,
  sampleAtmosphere,
} = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const scene = new T.Scene(),
  solids = [];
function box(centre, size, color) {
  const mesh = new T.Mesh(new T.BoxGeometry(...size), new T.MeshStandardMaterial({ color }));
  mesh.position.fromArray(centre);
  scene.add(mesh);
  solids.push(new T.Box3().setFromObject(mesh));
}
// Coarse static transport hulls. Keep moving loads and crew out of the bake.
const z = site.factory.zones.milling;
const [w, h, d] = site.machineDimensions.rollerMill;
for (const {
  position: [x, , row],
} of site.machines.rollerMills) {
  box([x, h * 0.5, row], [w, h, d], 0xadc4c0);
  box([x, h + 0.6, row], [w * 0.68, 1.2, d * 0.7], 0xcabda0);
}
box([0, 8.75, site.factory.zones.sifting], [43, 0.5, 11], 0x929599);
box([0, -0.15, z], [80, 0.3, 40], 0xb8aea0);

// Both bearings use the installed gallery. Long cross beams and pipe bends
// are included in the primary visibility test; diffuse transfer uses hulls.
const gallery = site.factory.zones.sifting;
for (const sign of [-1, 1]) {
  const line = gallery + sign * 4.8;
  for (const x of posts) box([x, 4.25, line], [0.32, 8.5, 0.32], 0x314955);
  box([0, 8.25, line], [43, 0.5, 0.32], 0x365362);
}
const machines = [
  ['silos', 'silo', 'SILO'],
  ['rollerMills', 'rollerMill', 'ROLLER_MILL'],
  ['sifters', 'sifter', 'PLANSIFTER'],
  ['packers', 'packer', 'PACKER'],
].flatMap(([group, size, type]) =>
  site.machines[group].map((m) => ({
    ...m,
    size: site.machineDimensions[size],
    type: MachineType[type],
  }))
);
const routes = buildSpoutRoutes(machines);
for (const { curve } of routes)
  scene.add(
    new T.Mesh(createSpoutTubeGeometry(curve, 8), new T.MeshStandardMaterial({ color: 0xc3cbd2 }))
  );
const { l0Data: a, l0Count } = buildGaussianProxyFromScene(scene, 48000);
const triangles = [];
for (const m of scene.children) {
  const g = m.geometry.toNonIndexed().applyMatrix4(m.matrixWorld);
  for (const x of g.attributes.position.array) triangles.push(x);
}
const hull = new T.BufferGeometry();
hull.setAttribute('position', new T.Float32BufferAttribute(triangles, 3));
const bvh = new MeshBVH(hull);
const ray = new T.Ray(),
  hit = new T.Vector3(),
  q = new T.Vector3();
// Seven evenly spaced projections onto site east. The game's lunar orbit
// traverses the same directions twelve hours later. Keep energy in linear light.
const lights = Array.from({ length: 7 }, (_, index) => {
  const hour = 6 + (12 * Math.acos(((3 - index) * Math.cos(Math.PI / 12)) / 3)) / Math.PI;
  const direction = sampleCelestial(sampleAtmosphere(1, hour, 'clear')).sunDirection;
  const roof = new RoofDaylight();
  roof.aim(direction);
  return { hour, roof, sun: new T.Vector3(...direction), lit: 0 };
});
function transmission(p, n, light) {
  const { sun, roof } = light;
  const incidence = n.dot(sun);
  if (incidence <= 0) return 0;
  const tx = ((sun.x > 0 ? 40 : -40) - p.x) / sun.x;
  const tz = ((sun.z > 0 ? 50 : -50) - p.z) / sun.z;
  const t = Math.min(tx, tz);
  if (t <= 0) return 0;
  const y = p.y + t * sun.y;
  const along = tx < tz ? p.z + t * sun.z : p.x + t * sun.x;
  // Edge frames, then three panes and five rows in each full side light.
  const bay = Math.abs(
    along + (tx < tz ? 0 : 10) - 20 * Math.round((along + (tx < tz ? 0 : 10)) / 20)
  );
  const sill = tx >= tz && Math.abs(along) < site.portals.shipping.halfWidth ? 14.25 : 0.85;
  let pass = 0;
  if (y > 20.2) pass = roof.at(p.x, p.y, p.z);
  else if (y > sill && bay > 0.15 && bay < 9.55) {
    const width = 9.4 / 3,
      height = (20.2 - sill) / Math.ceil((20.2 - sill) / 4.5);
    const bar = (x, pitch) => Math.abs(x - Math.round(x / pitch) * pitch) < 0.04;
    if (!bar(bay - 0.15, width) && !bar(y - sill, height)) pass = 0.86;
  }
  if (!pass || bvh.raycastFirst(ray.set(p, sun), T.DoubleSide, 0.001, t)) return 0;
  light.lit++;
  return pass * incidence;
}
const cells = 80 * 12 * 32,
  out = new Float32Array(cells * 8);
for (let i = 0; i < a.length; i += 28) {
  const p = new T.Vector3().fromArray(a, i),
    n = new T.Vector3().fromArray(a, i + 4);
  if (p.y < -0.01 || p.y > 16 || Math.abs(p.x) > 40 || Math.abs(p.z - z) > 24) continue;
  p.addScaledVector(n, 0.015);
  const albedo = 0.25 * a[i + 16] + 0.65 * a[i + 17] + 0.1 * a[i + 18];
  const flux = lights.map((light) => transmission(p, n, light) * albedo);
  for (let k = Math.max(0, Math.floor(p.z - z + 8)); k < Math.min(32, p.z - z + 24); k++)
    for (let j = Math.max(0, Math.floor(p.y - 8)); j < Math.min(12, p.y + 8); j++)
      for (let x = Math.max(0, Math.floor(p.x + 32)); x < Math.min(80, p.x + 48); x++) {
        q.set(x - 39.5, j + 0.5, k + z - 15.5).sub(p);
        const r = q.lengthSq(),
          cos = n.dot(q);
        if (
          r > 64 ||
          cos <= 0 ||
          (ray.set(p, q.normalize()),
          solids.some((b) => ray.intersectBox(b, hit) && hit.distanceToSquared(p) < r - 0.001))
        )
          continue;
        const weight =
          (((a[i + 3] * cos) / Math.sqrt(r)) * Math.exp(-r / 30)) / (Math.PI * (r + 0.65));
        const base = ((k * 12 + j) * 80 + x) * 4;

        for (let c = 0; c < 7; c++) out[base + (c < 4 ? c : cells * 4 + c - 4)] += weight * flux[c];
        out[base + cells * 4 + 3] += weight;
      }
}
const bytes = Buffer.from(
  out.map((v, i) => Math.round(255 * Math.min(1, v * (i >= cells * 4 && i % 4 === 3 ? 0.45 : 4))))
);
assert(routes.length === 11 && lights.every((l) => l.lit > 100));
console.log({
  l0Count,
  routes: routes.length,
  lights: lights.map((l) => [l.hour, l.lit]),
  sha: createHash('sha256').update(bytes).digest('hex'),
});
writeFileSync('src/shaders/hallOrbit.b64', bytes.toString('base64') + '\n');
