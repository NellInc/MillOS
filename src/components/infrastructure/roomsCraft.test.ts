import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PlotGeometry } from '../../utils/authoredPlotGeometry';

/** The modules that read the switch once, loaded again with it on or off (B19). */
async function load(on: boolean) {
  vi.resetModules();
  const terms = await import('../../runtime/visualTerms');
  await import('../../runtime/artSwitches');
  terms.setVisualTerm('artB19', on ? 1 : 0);
  return {
    gallery: await import('../../constants/galleryLayout'),
    hall: await import('./OptimizedFactoryInfrastructure'),
    lift: await import('./GalleryLift'),
    room: await import('../../constants/quietRoomLayout'),
    access: await import('../../constants/accessibilityLayout'),
    walls: await import('../../utils/walkingObstacles'),
    craft: await import('../accessibility/quietRoomCraft'),
    props: await import('./hallPropCraft'),
    rails: await import('./roundRails'),
    fittings: await import('../facilities/roomFittings'),
    shapes: await import('../facilities/roomCraft'),
    plot: await import('../../utils/authoredPlotGeometry'),
  };
}
type Loaded = Awaited<ReturnType<typeof load>>;

/** Every triangle of a geometry that has a point inside the box. */
function trianglesIn(geometry: THREE.BufferGeometry, box: THREE.Box3) {
  const p = geometry.getAttribute('position');
  const index = geometry.index;
  const tri = new THREE.Triangle();
  let found = 0;
  const count = index ? index.count : p.count;
  for (let i = 0; i < count; i += 3) {
    const at = (k: number) => (index ? index.getX(i + k) : i + k);
    tri.setFromAttributeAndIndices(p, at(0), at(1), at(2));
    if (box.intersectsTriangle(tri)) found++;
  }
  return found;
}
const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;
const box = (a: number[], b: number[]) =>
  new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b));

describe('the rooms and fittings, switched off', () => {
  it('has no call post, no walls round the quiet room and the sign where it hung', async () => {
    const off = await load(false);
    const { CALL_POST, CALL_POST_ON, clearGallery } = off.gallery;
    expect(CALL_POST_ON).toBe(false);
    expect(off.room.ROOM_FINISH_ON).toBe(false);
    expect(clearGallery(CALL_POST.x, 15.34)).toBe(true);
    expect(off.walls.walkingObstacleBlocks(-25.73, 9.6)).toBe(false);
    // The plate is still on the upper jamb.
    const top = off.gallery.GALLERY_DECK_TOP;
    const plate = box([-1.18, top + 0.85, 1.6], [-0.88, top + 1.5, 1.75]);
    expect(trianglesIn(off.lift.buildLift().frame, plate)).toBeGreaterThan(100);
  }, 60_000);
});

describe('round rails, the call post and the quiet room (B19)', () => {
  let on: Loaded;
  beforeAll(async () => {
    on = await load(true);
  }, 60_000);

  it('draws every bar and post of the old layout as round pipe that meets', () => {
    const { rails } = on.hall.buildProcessGallery();
    const pipes = on.hall.buildRoundGalleryRails(rails);
    const top = on.gallery.GALLERY_DECK_TOP;
    const p = pipes.getAttribute('position');
    const near = (x: number, y: number, z: number, r: number) => {
      for (let i = 0; i < p.count; i++)
        if (Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z) < r) return true;
      return false;
    };
    const posts = rails.filter((r) => r.scale[1] > 1);
    expect(posts.length).toBe(30);
    for (const { position } of posts) {
      const [x, , z] = position;
      expect(near(x, top, z, 0.09), `foot at ${x}, ${z}`).toBe(true);
      expect(near(x, top + 1.145, z, 0.06), `head at ${x}, ${z}`).toBe(true);
      expect(near(x, top + 0.57, z, 0.06), `knee at ${x}, ${z}`).toBe(true);
    }
    // Round: about the hand rail's own axis every point is one radius away.
    const { hand, ball } = on.rails.ROUND_RAIL;
    const axisY = top + 1.145;
    const around = new Set<string>();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        dy = p.getY(i) - axisY,
        dz = p.getZ(i) - 14.65;
      const r = Math.hypot(dy, dz);
      if (Math.abs(x + 21.35) < 1e-3 && r < 0.05 && Math.abs(r - hand) < 1e-3)
        around.add(Math.atan2(dy, dz).toFixed(2));
      expect(p.getY(i)).toBeLessThan(axisY + ball + 1e-6);
    }
    expect(around.size).toBeGreaterThanOrEqual(10);
    expect(triangles(pipes)).toBeLessThan(14_000);
  });

  it('keeps the lift gate, the control room door and the walking width as open as before', () => {
    const { rails } = on.hall.buildProcessGallery();
    const pipes = on.hall.buildRoundGalleryRails(rails);
    const top = on.gallery.GALLERY_DECK_TOP;
    expect(trianglesIn(pipes, box([15.35, top, 14.5], [16.65, top + 2.3, 14.8]))).toBe(0);
    const { door, halfDoor } = on.gallery.CONTROL_ROOM;
    expect(
      trianglesIn(
        pipes,
        box([door - halfDoor + 0.005, top, 25], [door + halfDoor, top + 2.3, 25.7])
      )
    ).toBe(0);
    // Nothing of a rail reaches the line a visitor's chair is kept behind.
    expect(trianglesIn(pipes, box([-21, top + 0.1, 14.88], [21, top + 2, 25]))).toBe(0);
  });

  it('cuts the stair landing out of the round rails as it did out of the square ones', async () => {
    const { openStairGate } = await import('./oldMill/spiralStairGeometry');
    const { STAIR_LANDING: gate } = await import('../../constants/oldMillLayout');
    const { rails } = on.hall.buildProcessGallery();
    const pipes = on.hall.buildRoundGalleryRails(openStairGate(rails));
    const top = on.gallery.GALLERY_DECK_TOP;
    expect(
      trianglesIn(pipes, box([-21.6, top, gate.minZ + 0.1], [-21.1, top + 1.3, gate.maxZ - 0.1]))
    ).toBe(0);
  });

  it('stands the lift call on its own post, clear of the rail, the gate and a turning chair', () => {
    const { CALL_POST: post, GALLERY_DECK_TOP: top, LIFT_X, LIFT_Z, clearGallery } = on.gallery;
    const { frame, light } = on.lift.buildLift();
    const local = (x: number, y: number, z: number) => [x - LIFT_X, y, z - LIFT_Z];
    const inside = 14.65 + 0.06;
    const head = box(
      local(post.x - 0.2, top + 0.8, inside),
      local(post.x + 0.2, top + 1.42, post.z + 0.2)
    );
    expect(trianglesIn(frame, head)).toBeGreaterThan(200);
    // The button is where a seated hand reaches, and the light behind it is lit.
    const button = box(
      local(post.x - 0.06, top + 0.9, inside),
      local(post.x + 0.06, top + 1.02, post.z + 0.2)
    );
    expect(trianglesIn(light, button)).toBeGreaterThan(20);
    // Nothing is left on the jamb behind the rail.
    expect(trianglesIn(frame, box([-1.18, top + 0.85, 1.64], [-0.88, top + 1.5, 1.75]))).toBe(0);
    for (let z = 15.36; z < 17; z += 0.1) expect(clearGallery(LIFT_X, z)).toBe(true);
    expect(clearGallery(LIFT_X, 15.78, 0.75)).toBe(true);
    expect(clearGallery(post.x, post.z + 0.62)).toBe(true);
    expect(clearGallery(post.x, post.z + 0.4)).toBe(false);
  });

  it('gives the quiet room a level doorway, a window and a lamp, and keeps its chair', () => {
    const pod = on.craft.createFurnishedQuietRoom();
    const { doorWidth, depth, width, seatHeight } = on.access.QUIET_ROOM;
    const half = doorWidth / 2 - 0.005;
    const doorway = box([-half, 0.012, -depth / 2 - 0.05], [half, 2.05, -depth / 2 + 0.2]);
    for (const part of [pod.felt, pod.frame, pod.panes, pod.fittings])
      expect(trianglesIn(part, doorway)).toBe(0);
    // Room for the chair's user to come in and turn to it, between door and seat.
    expect(trianglesIn(pod.fittings, box([-0.39, 0.012, -1.2], [0.39, 1.3, 0.2]))).toBe(0);
    const { minZ, maxZ, sill, head } = on.room.QUIET_WINDOW;
    const view = box(
      [width / 2 - 0.1, sill + 0.05, minZ + 0.02],
      [width / 2, head - 0.02, maxZ - 0.02]
    );
    expect(trianglesIn(pod.felt, view)).toBe(0);
    expect(trianglesIn(pod.frame, view)).toBe(0);
    expect(trianglesIn(pod.panes, view)).toBeGreaterThan(0);
    const [lx, ly, lz] = on.craft.QUIET_LAMP;
    expect(
      trianglesIn(
        pod.light,
        box([lx - 0.03, ly - 0.02, lz - 0.03], [lx + 0.03, ly + 0.03, lz + 0.03])
      )
    ).toBeGreaterThan(10);
    const seat = new THREE.Raycaster(
      new THREE.Vector3(0.08, 0.9, 0.5),
      new THREE.Vector3(0, -1, 0)
    );
    const chair = new THREE.Mesh(pod.fittings);
    expect(seat.intersectObject(chair)[0].point.y).toBeCloseTo(seatHeight, 2);
    // Nothing hangs where the head of whoever sits there is.
    expect(trianglesIn(pod.fittings, box([-0.18, 1.05, 0.4], [0.18, 1.9, 0.78]))).toBe(0);
  });

  it('stops a visitor at the quiet room walls and lets them in at its door', () => {
    const blocks = on.walls.walkingObstacleBlocks;
    const [x, , z] = on.access.QUIET_ROOM.centre;
    for (const [dx, dz] of [
      [1.27, 0],
      [-1.27, 0],
      [0, 1.27],
      [0.9, -1.27],
    ])
      expect(blocks(x + dx, z + dz), `${dx}, ${dz}`).toBe(true);
    for (let dz = -2; dz < -0.2; dz += 0.1) expect(blocks(x, z + dz)).toBe(false);
  });

  it('draws no small parts by the milling pad, whose sample cabinet the banks replaced', () => {
    const crafts = on.props.finishFineParts().map(({ craft }) => craft);
    expect(crafts).toContain('staging');
    expect(crafts).not.toContain('milling');
  });

  it('keeps each remade prop on the floor and under the size of a model', () => {
    const made: [string, (plot: PlotGeometry) => void][] = [
      ['pallet truck', (g) => on.props.addPalletTruck(g, [0, 0, 0], 0, '#d9732b')],
      ['sieving bench', (g) => on.props.addSievingBench(g, [0, 0, 0], 0)],
      ['silk bench', (g) => on.props.addSilkBench(g, [0, 0, 0])],
      ['sample cabinet', (g) => on.props.addSampleCabinet(g, [0, 0, 0])],
    ];
    for (const [name, make] of made) {
      const plot = new on.plot.PlotGeometry();
      make(plot);
      const g = plot.finish({ keepIndices: true });
      g.computeBoundingBox();
      expect(triangles(g), name).toBeLessThan(5000);
      expect(g.boundingBox!.min.y, name).toBeGreaterThan(-0.002);
      expect(g.boundingBox!.min.y, name).toBeLessThan(0.02);
    }
  });

  it('carries the chair back on the back legs, and hangs the bulb in an open shade', () => {
    const drawn: { key: string; g: THREE.BufferGeometry }[] = [];
    on.fittings.drawDiningChair((key, g) => void drawn.push({ key, g }), '#386b63', 0, '#b98450');
    const back = drawn[drawn.length - 1].g;
    back.computeBoundingBox();
    const legs = drawn.filter(({ key, g }) => {
      g.computeBoundingBox();
      const b = g.boundingBox!;
      return key === 'oak' && b.min.y < 0.02 && b.max.y > 0.8;
    });
    expect(legs).toHaveLength(2);
    // One bent piece from the floor passes through the shell's own height and depth.
    for (const { g } of legs) expect(g.boundingBox!.intersectsBox(back.boundingBox!)).toBe(true);
    const { bulb, inside, outside } = on.shapes.lampShade([0, 2, 0]);
    for (const g of [bulb, inside, outside]) g.computeBoundingBox();
    expect(bulb.boundingBox!.min.y).toBeLessThan(2);
    const up = new THREE.Raycaster(new THREE.Vector3(0.09, 1.5, 0), new THREE.Vector3(0, 1, 0));
    const lit = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
    // From below, the first thing over the lip is the white inside, facing down.
    const hit = up.intersectObjects([new THREE.Mesh(inside, lit), new THREE.Mesh(outside, lit)])[0];
    expect((hit.object as THREE.Mesh).geometry).toBe(inside);
  });
});
