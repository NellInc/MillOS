import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// The planted beds through the year, with E17 on. Off, `garden.test.ts` holds the old text.
vi.hoisted(() => window.history.replaceState(null, '', '/?terms=E17,E3'));

let flowers: typeof import('../scenery/waysideFlowers');
let season: typeof import('../scenery/waysideSeason');
let garden: typeof import('../garden/gardenMaterial');
let gardens: typeof import('../garden/gardenPlot');
let stems: typeof import('../garden/gardenStems');
let plots: typeof import('../../utils/authoredPlotGeometry');
let foliage: typeof import('../village/square/foliage');
let houses: typeof import('../village/square/houseMesh');
beforeAll(async () => {
  flowers = await import('../scenery/waysideFlowers');
  season = await import('../scenery/waysideSeason');
  garden = await import('../garden/gardenMaterial');
  gardens = await import('../garden/gardenPlot');
  stems = await import('../garden/gardenStems');
  plots = await import('../../utils/authoredPlotGeometry');
  foliage = await import('../village/square/foliage');
  houses = await import('../village/square/houseMesh');
});

const compile = (material: THREE.Material) => {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
};

describe('the beds through the year (E17)', () => {
  it('takes the wayside flowers out of the stone, rooted in their soil where they stood', () => {
    const plot = new plots.PlotGeometry();
    for (const [x, at] of [
      [2, [0, 0]],
      [5, [10, 0]],
      [0, [-200, 0]],
    ] as const) {
      const bed = flowers.waysideFlowers();
      bed.plant(x, 0.5, 1, 1, 3, '#db3537');
      bed.finish(plot, at);
    }
    // The Meadow way draws its own, under its own lamps.
    const own = flowers.waysideFlowers();
    own.plant(0, 0, 0, 1, 1, '#db3537');
    own.finish(plot, 'meadow');
    expect(plot.parts).toHaveLength(0);
    expect(season.MEADOW_FLOWERS.splice(0)).toHaveLength(1);

    const beds = season.waysideBeds().children as THREE.Mesh[];
    expect(beds).toHaveLength(2);
    // The village's side first, then the mill's.
    const { position, seasonRoot } = beds[1].geometry.attributes;
    const roots = new Set<number>();
    for (let i = 0; i < position.count; i++) {
      roots.add(seasonRoot.getX(i));
      expect(Math.hypot(position.getX(i) - seasonRoot.getX(i), position.getZ(i) - 1)).toBeLessThan(
        0.5
      );
      expect(seasonRoot.getY(i)).toBeCloseTo(0.5);
    }
    expect([...roots]).toEqual([2, 15]);
    // Their shadows are drawn from beside them, and not from across the yard.
    season.waysideBeds(new THREE.Vector3(15, 2, 20));
    expect(beds.map((bed) => bed.castShadow)).toEqual([false, true]);
    season.waysideBeds(new THREE.Vector3(15, 2, 90));
    expect(beds.map((bed) => bed.castShadow)).toEqual([false, false]);
    expect(compile(beds[1].material as THREE.Material).vertexShader).toContain(
      'mix( transformed, seasonRoot'
    );
  });

  it("takes a garden's stalks and spires, and neither a rail nor a pole that has no leaves", () => {
    const plot = new gardens.GardenPlot();
    const stalk = (x: number) =>
      new THREE.CylinderGeometry(0.01, 0.01, 0.8, 5).translate(x, 0.6, 0);
    plot.add(new THREE.DodecahedronGeometry(0.2, 0).translate(0, 0.3, 0), '#2e5d34');
    plot.add(stalk(0.1), '#2e5d34');
    plot.add(new THREE.ConeGeometry(0.03, 0.3, 5).translate(-0.1, 0.6, 0), '#614a8c');
    // A brass head on the stalk, and a finial that stands on none.
    plot.add(new THREE.DodecahedronGeometry(0.05, 0).translate(0.12, 1, 0), '#c9a94a');
    plot.add(new THREE.DodecahedronGeometry(0.05, 0).translate(2, 1, 0), '#c9a94a');
    plot.add(stalk(3), '#2e5d34');
    plot.box([1, 0.1, 0.5], [0, 0.05, 0], '#2e5d34');
    const geometry = plot.finish();
    // The box's 36 corners, the far pole's 60 and the finial's 108.
    expect(geometry.getAttribute('position').count).toBe(204);
    const grown = stems.stemsOf(geometry)!;
    expect(grown.index!.count / 3).toBe(20 + 10 + 36);
    const root = grown.getAttribute('seasonRoot');
    expect(root.getY(0)).toBeCloseTo(0.2);

    // Moved with its plot, and gone where the plot has been cleared.
    const to = new THREE.BufferGeometry();
    gardens.carryGarden(to, geometry, (x, y, z) => (x < 0 ? null : [x + 5, y, z]));
    const moved = stems.stemsOf(to)!;
    expect(moved.index!.count / 3).toBe(20 + 36);
    expect(moved.getAttribute('seasonRoot').getX(0)).toBeCloseTo(5.1);

    // Joined to the wayside's beds, and given back.
    const east = () =>
      (season.waysideBeds().children[1] as THREE.Mesh<THREE.BufferGeometry>).geometry.index!.count;
    const before = east();
    const back = season.keepPlantedBed(
      moved.clone(),
      new THREE.Matrix4().makeTranslation(900, 0, 0)
    );
    expect(east()).toBe(before + 168);
    back();
    expect(east()).toBe(before);
  });

  it('leaves a climber nothing but its canes in winter, and a trough its small brown leaves', () => {
    const mesh = new houses.HouseMesh();
    mesh.growing = new houses.HouseMesh();
    const spot = () =>
      [
        [0, 1, 0],
        [0, 0, 1],
      ] as [[number, number, number], [number, number, number]];
    const one = { leaves: 1, blooms: 0, colours: ['#c93f4d'], seed: 3 };
    foliage.planting(mesh, { ...one, sheds: true }, spot);
    foliage.planting(mesh, one, spot);
    expect(mesh.triangles).toBe(0);
    const g = foliage.rootLeaves(mesh.growing.finish(new THREE.Matrix4())!);
    const { position, seasonRoot, uv } = g.attributes;
    // Half way to its root, as the shader takes it at midwinter.
    const across = (i: number, j: number) =>
      Math.hypot(
        ...[0, 1, 2].map(
          (k) =>
            (position.getComponent(i, k) + seasonRoot.getComponent(i, k)) / 2 -
            (position.getComponent(j, k) + seasonRoot.getComponent(j, k)) / 2
        )
      );
    expect(across(0, 2)).toBeCloseTo(0, 5);
    expect(across(4, 6)).toBeGreaterThan(0.03);
    expect(Math.max(...uv.array)).toBe(1);
  });

  it("thins a lime's bole into its bare boughs, and leaves a pollard's head alone", async () => {
    const { buildTreeLevel } = await import('../scenery/valleyTrees/treeLevels');
    const { TREE_KINDS } = await import('../scenery/valleyTrees/treeKinds');
    const { growLime, growPollard } = await import('../scenery/valleyTrees/grownTrees');
    const drawnIn = (kind: 'lime' | 'pollard') => {
      const shape = kind === 'lime' ? growLime() : growPollard();
      const { dress, mid } = TREE_KINDS[kind];
      const { position, leafSeed } = buildTreeLevel(shape, dress, mid, 1.5).attributes;
      const out: { up: number; inset: number }[] = [];
      for (let i = 0; i < position.count; i++) {
        const inset = -1 - leafSeed.getX(i);
        if (inset > 0) out.push({ up: position.getY(i) / shape.height, inset });
      }
      return out;
    };
    const lime = drawnIn('lime');
    expect(Math.max(...lime.map(({ inset }) => inset))).toBeGreaterThan(0.04);
    // Its foot stands on the ground as thick as in summer.
    expect(Math.min(...lime.map(({ up }) => up))).toBeGreaterThan(0.1);
    expect(drawnIn('pollard')).toHaveLength(0);
  });

  it("draws the farm's two kitchen beds as one, with one season", async () => {
    const shade = await import('../../shaders/seasonShade');
    const one = new THREE.BoxGeometry(3, 1, 2);
    const both = shade.twoKitchenBeds(one);
    both.computeBoundingBox();
    expect(both.index!.count).toBe(one.index!.count * 2);
    expect(both.boundingBox!.max.z).toBe(1 + shade.KITCHEN_BEDS_APART);
    const material = new THREE.MeshStandardMaterial();
    shade.applySeasonKitchen(material, 'farm');
    expect(compile(material).vertexShader).toContain(
      'if ( vSeasonBed.z > 1.50 ) vSeasonBed.z -= 3.00;'
    );
  });

  // Thinned for the winter, a mound read as a stone and what was left of a trail hung in the air.
  it('gives the garden plants one season, not two, and leaves every one its leaves', () => {
    const { plant } = garden.gardenMaterials();
    const { vertexShader, uniforms } = compile(plant);
    expect(vertexShader).toContain('float own = gardenOwn();');
    expect(vertexShader).not.toContain('uLeafDensity');
    expect(vertexShader.match(/attribute float leafSeed;/g)).toHaveLength(1);
    expect(uniforms.uSeasonLeaf).toBeDefined();
    // Of the flowers only the pansies are open: nothing else of a plant moves with the year.
    expect(vertexShader).toContain(
      'if ( leafSeed < -0.1 && !gardenPansy() ) transformed *= 1.0 - uSeasonLeaf.y;'
    );
    expect(vertexShader.match(/transformed[^;]*uSeasonLeaf/g)).toHaveLength(1);
  });
});
