import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// Winter with E17 on: who dresses for it, where the snow lies, and what lights a bole.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=none,E17,A3,E2,E3'));

let dress: typeof import('../workers/winterDress');
let looks: typeof import('../workers/workerTypes');
let gardens: typeof import('../scenery/VillageGardens');
let trees: typeof import('../scenery/valleyTrees/leafMaterial');
let plants: typeof import('../garden/gardenMaterial');
let old: typeof import('../scenery/InstancedFoliage');
beforeAll(async () => {
  dress = await import('../workers/winterDress');
  looks = await import('../workers/workerTypes');
  gardens = await import('../scenery/VillageGardens');
  trees = await import('../scenery/valleyTrees/leafMaterial');
  plants = await import('../garden/gardenMaterial');
  old = await import('../scenery/InstancedFoliage');
}, 120_000);

const _at = new THREE.Vector3();
const compile = (material: THREE.Material) => {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
};

describe('winter in the valley (E17)', () => {
  it('dresses who is out of doors, once, and leaves work kit and shopkeepers as they are', () => {
    const { winterDress } = dress;
    const gardener = looks.getWorkerAppearance('Gardener', '#667245', 'village-gardener');
    const warm = winterDress('village-gardener', gardener);
    expect(warm).not.toBe(gardener);
    expect(warm.hat?.cut).toBe('knit');
    expect(warm.hasGloves).toBe(true);
    // The same body: nobody grows or shrinks with the weather.
    expect([warm.heightScale, warm.bodyScale]).toEqual([gardener.heightScale, gardener.bodyScale]);
    expect(winterDress('village-gardener', gardener)).toBe(warm);
    expect(winterDress('village-shopkeeper', gardener)).toBe(gardener);
    const hatted = { ...gardener, hasHardHat: true };
    expect(winterDress('anybody', hatted)).toBe(hatted);
  });

  it('gives whoever sits or climbs a short coat, and a body of its own for the winter', () => {
    const { dressKey, winterDress } = dress;
    const gardener = looks.getWorkerAppearance('Gardener', '#667245', 'village-gardener');
    // Somebody else each time: a person's winter clothes are worked out once.
    const walker = () => ({ ...gardener, workAction: undefined });
    const cuts = (short: boolean) =>
      ['map', 'beds', 'butcher', 'hardware', 'provisions', 'grave'].map(
        (who) => winterDress(`about-${who}`, walker(), short).coatCut
      );
    expect(new Set(cuts(true))).toEqual(new Set(['jacket']));
    expect(new Set(cuts(false)).size).toBe(2);
    const mild = walker();
    expect(dressKey(mild)).toBe('mild');
    expect(dressKey(winterDress('a', mild))).toBe('winter');
  });

  // The market's far crowd is one skin on its people's own bones. Left on the bones of a body
  // that had gone, it drew a coat a hundred metres long across the village and the canal.
  it('starts whatever holds on to a body afresh when the body changes its clothes', () => {
    const life = readFileSync('src/components/CommunityLife.tsx', 'utf8');
    const keys = ['MarketTrade', 'PostThings'].map(
      (holder) => new RegExp(`<${holder}\\s+key=\\{\`(\\w+)-\\$\\{clothes\\}\`\\}`).exec(life)?.[1]
    );
    // Neighbours need a key each: with the same one React leaves the first of them behind.
    expect(keys.every(Boolean)).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('clears the runner beans off their canes, and nothing else', () => {
    const plot = gardens.VILLAGE_ALLOTMENT_GEOMETRY;
    const at = plot.getAttribute('position');
    const top = plot.getAttribute('seasonTop');
    expect(top.count).toBe(at.count);
    let beans = 0;
    for (let i = 0; i < top.count; i++) {
      if (top.getX(i) === 0) continue;
      expect(top.getX(i)).toBe(1);
      expect(at.getZ(i)).toBeLessThan(-3.6);
      expect(at.getX(i)).toBeGreaterThan(1.5);
      beans++;
    }
    expect(beans).toBeGreaterThan(0);
  });

  // One even white coat hid the fields, the roofs and the beds it lay on.
  it('lays snow only where a place holds it', async () => {
    const { SEASON_PARS, SEASON_ROOFS, seasonHill } = await import('../../shaders/seasonShade');
    const body = (name: string) =>
      SEASON_PARS.slice(SEASON_PARS.indexOf(`vec3 ${name}(`)).split('\n}\n')[0];
    // Open grass and trodden earth are in frost and nothing more.
    for (const open of ['seasonTurf', 'seasonEarth']) {
      expect(body(open)).toMatch(/SEASON_(RIME|HOAR)/);
      expect(body(open)).not.toContain('SEASON_SNOW');
      expect(body(open)).not.toContain('seasonLaid');
    }
    expect(SEASON_PARS).toContain('if ( uSeasonCold.y <= 0.0 || most <= 0.0 ) return 0.0;');
    // On a hill the lee of a hedge is looked for on the hill's own map.
    expect(seasonHill(960)).toContain('SEASON_SUN * 0.003542');
    expect(SEASON_ROOFS).toContain('seasonRoof(');
  });

  // Drawn again a pixel wide in every smaller copy, a far crown was a clot of brown strokes.
  it('keeps in every smaller copy as much twig as the sheet has, spread thinner', async () => {
    const { sprayLevels, SPRAY_CELLS } = await import('../scenery/valleyTrees/sprayPixels');
    const levels = sprayLevels(0.4, true);
    for (const name of ['broad', 'heart', 'birch', 'willow', 'whip'] as const) {
      const cover = [0, 1, 2, 3].map((copy) => {
        const { width, height, data } = levels[copy];
        const size = height / 2;
        const left = (4 + (SPRAY_CELLS[name] % 4)) * size,
          low = Math.floor(SPRAY_CELLS[name] / 4) * size;
        let all = 0;
        for (let j = 0; j < size; j++)
          for (let i = 0; i < size; i++) all += data[((low + j) * width + left + i) * 4 + 3];
        return all / 255 / size ** 2;
      });
      expect(cover[0], name).toBeGreaterThan(0.04);
      expect(cover[0], name).toBeLessThan(0.36);
      for (const copy of cover) expect(Math.abs(copy - cover[0]), name).toBeLessThan(0.02);
    }
  });

  // Left where its leaves were, a fallen spray's twigs were chips hanging in the air.
  it('sets the foot of every bare bough in the wood of its tree', async () => {
    const { growLime } = await import('../scenery/valleyTrees/grownTrees');
    const { buildTreeLevel, NOT_IN_WINTER } = await import('../scenery/valleyTrees/treeLevels');
    const { TREE_KINDS } = await import('../scenery/valleyTrees/treeKinds');
    const shape = growLime();
    for (const level of ['close', 'near', 'mid', 'far'] as const) {
      const tree = buildTreeLevel(shape, TREE_KINDS.lime.dress, TREE_KINDS.lime[level], 1.5);
      const at = tree.getAttribute('position'),
        shift = tree.getAttribute('bareShift'),
        seed = tree.getAttribute('leafSeed');
      // Along the drawn wood, not only at its rings: a far limb has two.
      const wood: THREE.Line3[] = [];
      const point = (i: number) => new THREE.Vector3().fromBufferAttribute(at, i);
      const index = tree.index!.array;
      for (let i = 0; i < index.length; i += 3)
        for (let k = 0; k < 3; k++) {
          const [from, to] = [index[i + k], index[i + ((k + 1) % 3)]];
          if (seed.getX(from) < 0 && shift.getX(from) < NOT_IN_WINTER)
            wood.push(new THREE.Line3(point(from), point(to)));
        }
      let boughs = 0,
        loose = 0;
      for (let i = 0; i < at.count; i++) {
        if (seed.getX(i) < 0) continue;
        if (shift.getX(i) < NOT_IN_WINTER) {
          // The card's lower side: its middle is the bough's foot.
          const mid = (axis: 'getX' | 'getY' | 'getZ') =>
            (at[axis](i) + shift[axis](i) + at[axis](i + 1) + shift[axis](i + 1)) / 2;
          const foot = new THREE.Vector3(mid('getX'), mid('getY'), mid('getZ'));
          const near = Math.min(
            ...wood.map((side) => side.closestPointToPoint(foot, true, _at).distanceTo(foot))
          );
          boughs++;
          if (near > 0.05 * shape.height) loose++;
        }
        i += 3;
      }
      expect(boughs, level).toBeGreaterThan(5);
      expect(loose, `${level} of ${boughs}`).toBe(0);
    }
  });

  it('draws a hill crown as one bare tree on all its cards, and keeps the older crowns', async () => {
    const { createHillFoliageMaterial } = await import('../environment/hillTown');
    const hill = compile(createHillFoliageMaterial()).fragmentShader;
    expect(hill).toContain('seasonCover = min( cover, 0.99 );');
    expect(hill).toContain('varying vec3 vSeasonWay;');
    expect(hill).not.toContain('if ( vSeasonAt.w > 1.9 ) seasonCover');
  });

  it('holds an old crown to whole samples of a pixel', () => {
    const crown = compile(old.BROADLEAF_MATERIAL).fragmentShader;
    expect(crown).toContain('seasonCover = 1.0 - 0.25 * floor( 2.4 * smoothstep(');
    expect(crown).toContain('diffuseColor.a = seasonCover * step( 0.4, diffuseColor.a );');
  });

  it('declares the season once in a tree, and asks a garden plant for none of it', () => {
    const tree = compile(trees.treeMaterials().tree);
    expect(tree.fragmentShader.match(/uniform vec4 uTreeCold;/g)).toHaveLength(1);
    expect(tree.fragmentShader).toContain('uTreeCold.w');
    // Only after the sheet has cut it out is a twig laid down for what it really covers.
    const cut = tree.fragmentShader.indexOf('if ( diffuseColor.a == 0.0 ) discard;');
    expect(tree.fragmentShader.lastIndexOf('twigCover * 4.0')).toBeGreaterThan(cut);
    expect(tree.uniforms.uTreeCold).toBeDefined();
    expect(compile(plants.gardenMaterials().plant).fragmentShader).not.toContain('uTreeCold');
  });

  it('takes the shadow of what is cleared with it, and changes no other shadow', async () => {
    const { kitchenShade } = await import('../../shaders/seasonShade');
    const shade = kitchenShade()!;
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: THREE.ShaderLib.depth.vertexShader,
      fragmentShader: THREE.ShaderLib.depth.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    shade.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain('if ( seasonTop > 0.5 && uSeasonLeaf.y > 0.5 )');
    expect(shader.fragmentShader).toBe(THREE.ShaderLib.depth.fragmentShader);
    expect(shader.uniforms.uSeasonLeaf).toBeDefined();
  });
});
