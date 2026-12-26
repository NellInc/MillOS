import * as THREE from 'three';

type Lit = THREE.MeshStandardMaterial;
const twins = new WeakMap<Lit, Lit>();
const isTwin = new WeakSet<Lit>();
const _warm = new THREE.Color();
/** A shop's bulbs, on whatever they light. */
const LAMP = new THREE.Color().setRGB(1, 0.8, 0.52);

function paintOf(mesh: THREE.Mesh, { vertexColors }: Lit): THREE.Color {
  const paint = vertexColors ? mesh.geometry.getAttribute('color') : undefined;
  if (!paint) return new THREE.Color(1, 1, 1);
  const sum = [0, 0, 0];
  for (let i = 0; i < paint.count; i++)
    for (let c = 0; c < 3; c++) sum[c] += Math.min(1, paint.getComponent(i, c));
  return new THREE.Color().fromArray(sum.map((n) => n / paint.count));
}

/** The same finish with its own share of the sky's light; whatever drives the first drives both. */
export function twinOf(first: Lit): Lit {
  const known = twins.get(first);
  if (known) return known;
  const { userData } = first;
  // `copy` would write the whole of it out and read it back.
  first.userData = {};
  const twin = first.clone();
  first.userData = twin.userData = userData;
  twin.onBeforeCompile = first.onBeforeCompile;
  twin.customProgramCacheKey = first.customProgramCacheKey;
  twins.set(first, twin);
  isTwin.add(twin);
  return twin;
}

/**
 * Somebody who stands under lamps that are baked into the room round them (F7). The scene has no
 * light there, so by night they were a black shape before a bright wall. Their own copy of each
 * finish takes more of the surroundings' light, in the lamps' colour: no light, no extra draw, and
 * the same shaders, for the surroundings are the scene's own.
 */
export class LampLitPerson {
  /**
   * `gain`: how many times the night's own light a figure by the lamps has. That light is four
   * times as strong at dusk as at ten and blue at both, so in a room as bright and as yellow as
   * the bakehouse it only gives them their form; `glow` is the room's light on them, a share of
   * each finish's own colour under its lamps.
   */
  constructor(
    private readonly gain = 24,
    private readonly glow = 0
  ) {}

  private readonly lit: Lit[] = [];
  private readonly own: THREE.Color[] = [];
  /** The finish's colour where it is painted per corner, on the whole. */
  private readonly painted: THREE.Color[] = [];
  private count = 0;

  private readonly dress = (o: THREE.Object3D) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const m = mesh.material as Lit;
    if (!m.isMeshStandardMaterial || isTwin.has(m) || m.envMap) return;
    const twin = twinOf(m);
    if (!this.lit.includes(twin)) {
      this.lit.push(twin);
      this.own.push(m.color);
      this.painted.push(paintOf(mesh, m));
    }
    mesh.material = twin;
  };

  /** `lamps` is 0 by day and 1 by night. */
  update(root: THREE.Object3D, scene: THREE.Scene, lamps: number) {
    // The figure puts its parts on when it likes, so look again now and then.
    if (this.count++ % 40 === 0) root.traverse(this.dress);
    if (!scene.environment) return;
    _warm.setRGB(1 + 0.35 * lamps, 1, 1 - 0.42 * lamps);
    for (let i = 0; i < this.lit.length; i++) {
      const m = this.lit[i];
      m.envMap = scene.environment;
      m.envMapIntensity = scene.environmentIntensity * (1.2 + this.gain * lamps * lamps);
      m.color.copy(this.own[i]).multiply(_warm);
      if (this.glow)
        m.emissive
          .copy(this.own[i])
          .multiply(this.painted[i])
          .multiply(LAMP)
          .multiplyScalar(this.glow * lamps * lamps);
    }
  }
}
