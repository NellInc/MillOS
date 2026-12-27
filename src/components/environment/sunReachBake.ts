/**
 * Works out the sun's shade on Low (art entry B13); how and why is in `src/shaders/sunReach.ts`.
 *
 * `survey` runs inside the contact bake, once after a load, while that bake has everything that
 * moves hidden. `follow` runs every frame and does at most one full-map quad, and none while the
 * sun stands still; it does the whole job in one frame for the first sun, after a jump of the
 * clock, and when a look inside opens or closes a silo. Kept on the card: 64 MB of heights
 * besides the contact map itself.
 */
import * as THREE from 'three';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { onVisualTerm } from '../../runtime/visualTerms';
import { CONTACT_BAKE } from '../../shaders/contactOcclusion';
import {
  columnFragment,
  reachFragment,
  reachLooks,
  reachWriteFragment,
  SUN_REACH,
  SURVEY_FRAGMENT,
  surveyVertex,
  type ReachLook,
} from '../../shaders/sunReach';
import { useProcessInspectionStore } from '../../stores/processInspectionStore';
import { isWindDeformedMaterial } from '../scenery/WindDriver';

/** Trees that hand over their own meshes for the survey, as what they show depends on the camera. */
export interface SunCrowns {
  readonly meshes: readonly THREE.InstancedMesh[];
  readonly sheet: THREE.Texture;
  /** Share of the leaves still on the tree, one per mesh. */
  readonly leaves: readonly number[];
}
interface CrownSource {
  sunCrowns?: () => SunCrowns;
  /** Changes when a tree has come, or has its shape, or when the leaves have thinned. */
  sunCrownKey?: () => number;
}

const TEXEL = CONTACT_BAKE.size / CONTACT_BAKE.resolution;
/** Cosine of the turn of the sun worth a new map (0.06 degrees), and worth one at once (3 degrees). */
const TURNED = Math.cos(0.06 * THREE.MathUtils.DEG2RAD);
const JUMPED = Math.cos(3 * THREE.MathUtils.DEG2RAD);
const SUN = 'sun-key-light';
/** Cut or waving things the contact survey leaves out, which cast all the same; never a crop. */
const NEVER = /wheat|barley|crop|grass|reed|meadow|flower|ivy|valley-tree/i;

const materialsOf = (mesh: THREE.Mesh) =>
  Array.isArray(mesh.material) ? mesh.material : [mesh.material];

/** Whether something the contact survey hid stands in the sun's way: a hedge, an awning, a flag. */
export function castsOnLow(object: THREE.Object3D): boolean {
  const mesh = object as THREE.Mesh;
  if (!mesh.isMesh || !mesh.castShadow || object.userData?.dynamic || NEVER.test(object.name))
    return false;
  if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return false;
  return materialsOf(mesh).every(
    (m) =>
      m &&
      m.visible &&
      !m.transparent &&
      m.colorWrite &&
      m.allowOverride !== false &&
      m.side !== THREE.BackSide &&
      (m.alphaTest > 0 || isWindDeformedMaterial(m))
  );
}

const heights = (format: THREE.PixelFormat, depth = false) => {
  const res = CONTACT_BAKE.resolution;
  const target = new THREE.WebGLRenderTarget(res, res, {
    type: THREE.HalfFloatType,
    format,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: depth,
    generateMipmaps: false,
  });
  if (depth) target.depthTexture = new THREE.DepthTexture(res, res, THREE.UnsignedShortType);
  return target;
};

const pass = (name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    name,
    vertexShader: 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });

function crownSource(scene: THREE.Object3D): CrownSource {
  let found: CrownSource = {};
  scene.traverse(({ userData }) => {
    if ((userData as CrownSource).sunCrowns) found = userData as CrownSource;
  });
  return found;
}

/** Where the silos stand, by the name a look inside knows them by. */
const SILOS = new Map<string, readonly number[]>(
  SITE_LAYOUT.machines.silos.map(({ id, position }) => [id, position])
);

const _toSun = new THREE.Vector3();
const _from = new THREE.Vector3();

export class SunReach {
  private readonly columns = heights(THREE.RGBAFormat);
  private readonly ping = heights(THREE.RGFormat);
  private readonly pong = heights(THREE.RGFormat);
  private readonly quad: THREE.Mesh;
  private readonly quadScene = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly above: THREE.OrthographicCamera;
  private readonly survey_: THREE.ShaderMaterial;
  private readonly crown: THREE.ShaderMaterial;
  private readonly column = pass('sun-reach-columns', columnFragment(CONTACT_BAKE), {
    tops: { value: null },
    under: { value: null },
    undersides: { value: null },
    ground: { value: null },
  });
  private readonly reach = pass('sun-reach-look', reachFragment(CONTACT_BAKE), {
    reach: { value: null },
    look: { value: new THREE.Vector2() },
    drop: { value: 0 },
    first: { value: true },
  });
  private readonly write = pass('sun-reach-write', reachWriteFragment(CONTACT_BAKE), {
    columns: { value: null },
    reach: { value: null },
    back: { value: new THREE.Vector2() },
    sun: { value: new THREE.Vector3() },
    strength: { value: 1 },
    hallSun: { value: 1 },
    opened: { value: new THREE.Vector3() },
  });
  private readonly looks: ReachLook[] = [];
  /** The look to do next; past the last of them, the map is written; -1, nothing to do. */
  private at = -1;
  /** Towards the sun as last taken up, and whether any map has been written since the survey. */
  private readonly sun = new THREE.Vector3();
  private written = false;
  /** Where the silo stands that a look inside has cut open. */
  private cut: readonly number[] | undefined;
  private light: THREE.Object3D | null = null;
  private forest: CrownSource = {};
  private crownsAt = 0;
  private readonly stops: (() => void)[];

  constructor() {
    const { originX, originZ, size, yMin } = CONTACT_BAKE;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.reach);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    const half = size / 2;
    this.above = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 1000);
    this.above.up.set(0, 0, -1);
    this.above.position.set(originX + half, SUN_REACH.yMax + 1, originZ + half);
    this.above.lookAt(originX + half, yMin, originZ + half);
    this.above.updateMatrixWorld(true);
    const tops = (name: string, more: THREE.ShaderMaterialParameters) =>
      new THREE.ShaderMaterial({
        name,
        vertexShader: surveyVertex(CONTACT_BAKE),
        fragmentShader: SURVEY_FRAGMENT,
        side: THREE.DoubleSide,
        ...more,
      });
    this.survey_ = tops('sun-reach-tops', {});
    this.crown = tops('sun-reach-crowns', {
      defines: { SHD_LEAVES: '' },
      uniforms: { leafSheet: { value: null }, leavesLeft: { value: 1 } },
    });
    // Two strengths of their own, so that each can be taken out in the page that drew it.
    const { strength, hallSun } = this.write.uniforms;
    const follow = (name: string, uniform: THREE.IUniform) =>
      onVisualTerm(name, (value) => {
        uniform.value = Math.max(0, value);
        this.written = false;
      });
    this.stops = [follow('lowSunShade', strength), follow('lowHallSun', hallSun)];
  }

  /**
   * The tops of all that stands. The three others are the contact bake's own: its survey, which
   * has the hall without its roof, the undersides it found, and the ground.
   */
  survey(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    under: THREE.Texture,
    undersides: THREE.Texture,
    ground: THREE.Texture,
    hidden: readonly THREE.Object3D[]
  ): void {
    const tops = heights(THREE.RGFormat, true);
    const back = hidden.filter(castsOnLow);
    const { overrideMaterial } = scene;
    const { autoClear } = gl;
    try {
      for (const object of back) object.visible = true;
      scene.overrideMaterial = this.survey_;
      gl.autoClear = true;
      gl.setRenderTarget(tops);
      gl.render(scene, this.above);
      gl.autoClear = false;
      this.forest = crownSource(scene);
      const crowns = this.forest.sunCrowns?.();
      this.crownsAt = this.forest.sunCrownKey?.() ?? 0;
      if (crowns) {
        this.crown.uniforms.leafSheet.value = crowns.sheet;
        crowns.meshes.forEach((mesh, i) => {
          const own = new THREE.Scene();
          own.matrixWorldAutoUpdate = false;
          mesh.material = this.crown;
          mesh.frustumCulled = false;
          own.add(mesh);
          this.crown.uniforms.leavesLeft.value = crowns.leaves[i];
          this.crown.uniformsNeedUpdate = true;
          gl.render(own, this.above);
          own.remove(mesh);
          mesh.dispose();
        });
      }
      this.column.uniforms.tops.value = tops.texture;
      this.column.uniforms.under.value = under;
      this.column.uniforms.undersides.value = undersides;
      this.column.uniforms.ground.value = ground;
      this.draw(gl, this.column, this.columns);
    } finally {
      for (const object of back) object.visible = false;
      scene.overrideMaterial = overrideMaterial;
      gl.autoClear = autoClear;
      this.column.uniforms.tops.value = null;
      this.column.uniforms.under.value = null;
      this.column.uniforms.undersides.value = null;
      this.column.uniforms.ground.value = null;
      this.crown.uniforms.leafSheet.value = null;
      tops.dispose();
    }
    this.written = false;
  }

  /** Whether the trees that stand, or their leaves, are no longer those of the survey. */
  crownsChanged(): boolean {
    return (this.forest.sunCrownKey?.() ?? 0) !== this.crownsAt;
  }

  /** Once a frame, before the picture is drawn; `map` is the contact map. */
  follow(gl: THREE.WebGLRenderer, scene: THREE.Scene, map: THREE.WebGLRenderTarget): void {
    if (!this.light?.parent) this.light = scene.getObjectByName(SUN) ?? null;
    if (!this.light) return;
    _toSun.setFromMatrixPosition(this.light.matrixWorld);
    const { target } = this.light as THREE.DirectionalLight;
    if (target) _toSun.sub(_from.setFromMatrixPosition(target.matrixWorld));
    _toSun.normalize();
    const cut = SILOS.get(useProcessInspectionStore.getState().active?.id ?? '');
    if (cut !== this.cut) {
      this.cut = cut;
      const radius = cut ? SITE_LAYOUT.machineDimensions.silo[0] / 2 : 0;
      this.write.uniforms.opened.value.set(cut?.[0] ?? 0, cut?.[2] ?? 0, radius);
      this.written = false;
    }
    const turned = _toSun.dot(this.sun);
    const atOnce = !this.written || turned < JUMPED;
    if (atOnce || (this.at < 0 && turned < TURNED)) {
      this.sun.copy(_toSun);
      reachLooks(_toSun.x, _toSun.y, _toSun.z, TEXEL, this.looks);
      // With the sun down there is no way to look along; the last map stays, and nothing lights it.
      this.at = this.looks.length ? 0 : -1;
      this.written = true;
    }
    if (this.at < 0) return;
    const target_ = gl.getRenderTarget();
    const { autoClear } = gl;
    gl.autoClear = false;
    do this.next(gl, map);
    while (atOnce && this.at >= 0);
    gl.autoClear = autoClear;
    gl.setRenderTarget(target_);
  }

  private next(gl: THREE.WebGLRenderer, map: THREE.WebGLRenderTarget): void {
    const { at, looks, reach, write } = this;
    const to = at % 2 ? this.pong : this.ping;
    const from = at % 2 ? this.ping : this.pong;
    if (at < looks.length) {
      const { x, z, drop } = looks[at];
      const u = reach.uniforms;
      u.reach.value = at === 0 ? this.columns.texture : from.texture;
      (u.look.value as THREE.Vector2).set(x, z);
      u.drop.value = drop;
      u.first.value = at === 0;
      this.draw(gl, reach, to);
      this.at++;
      return;
    }
    const u = write.uniforms;
    u.columns.value = this.columns.texture;
    u.reach.value = from.texture;
    const run = Math.hypot(this.sun.x, this.sun.z);
    const back = -SUN_REACH.step / TEXEL / run;
    (u.back.value as THREE.Vector2).set(this.sun.x * back, this.sun.z * back);
    (u.sun.value as THREE.Vector3).copy(this.sun);
    // Red and green hold the contact shade: only blue and alpha may be written.
    const { color } = gl.state.buffers;
    const context = gl.getContext();
    color.setMask(true);
    color.setLocked(true);
    context.colorMask(false, false, true, true);
    this.draw(gl, write, map);
    context.colorMask(true, true, true, true);
    color.setLocked(false);
    this.at = -1;
  }

  private draw(
    gl: THREE.WebGLRenderer,
    material: THREE.ShaderMaterial,
    target: THREE.WebGLRenderTarget
  ): void {
    this.quad.material = material;
    gl.setRenderTarget(target);
    gl.render(this.quadScene, this.flat);
  }

  dispose(): void {
    for (const stop of this.stops) stop();
    for (const it of [this.columns, this.ping, this.pong]) it.dispose();
    for (const it of [this.survey_, this.crown, this.column, this.reach, this.write]) it.dispose();
    this.quad.geometry.dispose();
  }
}
