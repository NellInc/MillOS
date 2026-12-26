import * as THREE from 'three';

/**
 * A SHORT LIST IN PLACE OF A LONG WALK.
 *
 * For one frame of the overview three walks 7,600 objects and asks each about ten
 * questions. 2,400 of them can draw, light or switch something. The others are groups
 * on the way there, and branches with nothing on them: everyone's bones, and the groups
 * whose meshes were merged. This keeps those that matter in one list, in the order three
 * meets them, and lends it to three as the scene's children while it projects.
 *
 * It is exact because a node is only left out if three would have walked through it and
 * done nothing: a plain `Group`, `Object3D` or `Bone`, by its very prototype, with no
 * draw order of its own to hand down. Anything else, a class not known here included,
 * is met by three itself with all that hangs below it. What the list rests on is looked
 * at afresh every frame: each node's `visible`, and that its children are the same ones.
 */

const PASSED = new Set<object>([
  THREE.Group.prototype,
  THREE.Object3D.prototype,
  THREE.Bone.prototype,
]);

/** Whether three only walks through it. */
function isPassed(object: THREE.Object3D): boolean {
  return (
    PASSED.has(Object.getPrototypeOf(object)) && !('isGroup' in object && object.renderOrder !== 0)
  );
}

const PLAIN = new Set<object>([THREE.Mesh.prototype, THREE.InstancedMesh.prototype]);

/** More walks than this within `WINDOW` frames and the list costs more than it saves. */
const MAX_WALKS = 6;
const WINDOW = 60;
const REST_FRAMES = 300;

/**
 * Chooses among the objects three would meet: writes to `list` those it must, in their
 * order, and returns how many. `found` holds their places in `met` and in `plain`, which has
 * 1 for a mesh of three's own class, single or a set, and 0 for all else.
 */
export type Sift = (
  met: readonly THREE.Object3D[],
  found: Int32Array,
  count: number,
  plain: Uint8Array,
  list: THREE.Object3D[]
) => number;

export interface SceneFrontStatus {
  nodes: number;
  met: number;
  /** Lent to three, the guest apart. */
  listed: number;
  walks: number;
  /** Frames on which it stood aside, because the scene was being rearranged. */
  rested: number;
}

export function createSceneFront(scene: THREE.Scene) {
  /** What three passes through, in its order. The scene itself comes first. */
  const nodes: THREE.Object3D[] = [];
  /** Per node, and one more for the end: where its children start in `children`. */
  const firstChild: number[] = [];
  const children: THREE.Object3D[] = [];
  /** Per node: the next one that is not below it, and the run of `met` that is. */
  const next: number[] = [];
  const firstMet: number[] = [];
  const lastMet: number[] = [];
  /** What three must meet, in its order. */
  const met: THREE.Object3D[] = [];
  let plain = new Uint8Array(0);
  let shown = new Uint8Array(0);

  /** The places in `met` of those below nodes in view. */
  let found = new Int32Array(0);
  let finds = 0;
  /** What is lent: all of those, and the guest last. */
  const list: THREE.Object3D[] = [];
  let whole = false;
  /** To the shadow pass, what its `Sift` leaves of them. */
  const casters: THREE.Object3D[] = [];
  /** The scene's own children while it has one of the two, and which. */
  let held: THREE.Object3D[] | null = null;
  let lent = list;
  /** The last frame whose `found` can be trusted. */
  let looked = -1;

  let frame = 0;
  let walks = 0;
  let recent = 0;
  let since = 0;
  let restUntil = 0;
  let rested = 0;

  function walk(node: THREE.Object3D, count: number): void {
    const at = nodes.length;
    const below = node.children;
    nodes.push(node);
    firstChild.push(children.length);
    firstMet.push(met.length);
    for (let i = 0; i < count; i++) children.push(below[i]);
    for (let i = 0; i < count; i++)
      if (isPassed(below[i])) walk(below[i], below[i].children.length);
      else met.push(below[i]);
    next[at] = nodes.length;
    lastMet[at] = met.length;
  }

  function rebuild(count: number): void {
    walks++;
    if (frame - since > WINDOW) {
      since = frame;
      recent = 0;
    }
    if (++recent > MAX_WALKS) restUntil = frame + REST_FRAMES;
    nodes.length = firstChild.length = children.length = met.length = 0;
    next.length = firstMet.length = lastMet.length = 0;
    walk(scene, count);
    firstChild.push(children.length);
    if (shown.length < nodes.length) shown = new Uint8Array(nodes.length * 2);
    if (found.length < met.length) {
      found = new Int32Array(met.length * 2);
      plain = new Uint8Array(met.length * 2);
    }
    for (let i = 0; i < met.length; i++)
      plain[i] = PLAIN.has(Object.getPrototypeOf(met[i])) ? 1 : 0;
    // Neither shown nor hidden, so that the look which follows finds all of them new.
    shown.fill(2);
  }

  /** What changed since the last look: null when the scene was rearranged. */
  function look(count: number): boolean | null {
    let turned = false;
    for (let i = 0; i < nodes.length; ) {
      const node = nodes[i];
      const now = node.visible === false ? 0 : 1;
      if (shown[i] !== now) {
        shown[i] = now;
        turned = true;
      }
      if (now === 0) {
        i = next[i];
        continue;
      }
      const below = node.children;
      const first = firstChild[i];
      const n = firstChild[i + 1] - first;
      if ((i === 0 ? count : below.length) !== n) return null;
      for (let k = 0; k < n; k++) if (below[k] !== children[first + k]) return null;
      if (node.renderOrder !== 0 && !isPassed(node)) return null;
      i++;
    }
    return turned;
  }

  function find(): void {
    whole = false;
    finds = 0;
    let at = 0;
    for (let i = 0; i < nodes.length; ) {
      if (shown[i] === 1) {
        i++;
        continue;
      }
      while (at < firstMet[i]) found[finds++] = at++;
      at = lastMet[i];
      i = next[i];
    }
    while (at < met.length) found[finds++] = at++;
  }

  function hand(out: THREE.Object3D[], count: number, guest: THREE.Object3D): void {
    out[count] = guest;
    out.length = count + 1;
    held = scene.children;
    scene.children = lent = out;
  }

  function takeBack(): void {
    if (held && scene.children === lent) scene.children = held;
    held = null;
  }

  return {
    /**
     * Once matrices are up to date, and before three projects: the scene's children become
     * the list, with `guest`, already last among them, still last. `takeBack` undoes it.
     */
    lend(guest: THREE.Object3D): void {
      frame++;
      if (held) return;
      if (frame < restUntil) {
        rested++;
        return;
      }
      const below = scene.children;
      const own = below.length - 1;
      // Hidden, the scene is not walked at all.
      if (own < 0 || below[own] !== guest || scene.visible === false) return;
      let turned = nodes.length ? look(own) : null;
      if (turned === null) {
        rebuild(own);
        turned = look(own);
      }
      if (turned) find();
      if (!whole) for (let i = 0; i < finds; i++) list[i] = met[found[i]];
      whole = true;
      looked = frame;
      hand(list, finds, guest);
    },
    /**
     * For the shadow pass, which walks the same scene after that: the list its own `sift`
     * makes of what the same look found. False if there was none for this frame.
     */
    lendAgain(guest: THREE.Object3D, sift: Sift): boolean {
      if (held || looked !== frame) return false;
      hand(casters, sift(met, found, finds, plain, casters), guest);
      return true;
    },
    takeBack,
    status(): SceneFrontStatus {
      return {
        nodes: nodes.length,
        met: met.length,
        listed: Math.max(list.length - 1, 0),
        walks,
        rested,
      };
    },
    /** Let go of the scene's objects. */
    reset(): void {
      takeBack();
      nodes.length = firstChild.length = children.length = met.length = 0;
      next.length = firstMet.length = lastMet.length = list.length = casters.length = 0;
      restUntil = recent = finds = 0;
      looked = -1;
    },
  };
}

export type SceneFront = ReturnType<typeof createSceneFront>;
