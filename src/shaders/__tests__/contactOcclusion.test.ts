import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BLUR_FRAGMENT,
  BLUR_RADIUS,
  CONTACT_BAKE,
  contactOccupancy,
  contactOcclusionFrom,
  contactUv,
  HEIGHT_FRAGMENT,
  installContactOcclusion,
  OCCUPANCY,
  OCCUPANCY_FRAGMENT,
  SILO_FOOT,
  siloFootOcclusion,
  shdContactParams,
  shdContactTexture,
} from '../contactOcclusion';
import { bakeExclusion, countBakedMeshes } from '../../components/environment/ContactOcclusionBake';

describe('contact occlusion receiver', () => {
  it('installs once, guarded to lit built-in materials', () => {
    installContactOcclusion();
    const pars = THREE.ShaderChunk.aomap_pars_fragment;
    const apply = THREE.ShaderChunk.aomap_fragment;
    installContactOcclusion();
    expect(THREE.ShaderChunk.aomap_pars_fragment).toBe(pars);
    expect(THREE.ShaderChunk.aomap_fragment).toBe(apply);
    expect(pars.match(/float shdContactOcclusion\(/g)).toHaveLength(1);
    expect(apply).toContain('defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )');
    // Stock ambient occlusion is kept ahead of it.
    expect(apply.indexOf('#ifdef USE_AOMAP')).toBeLessThan(apply.indexOf('shdContactOcclusion'));
  });

  it('gates against the ground height, in one bilinear fetch', () => {
    installContactOcclusion();
    const pars = THREE.ShaderChunk.aomap_pars_fragment;
    // One fetch carries the occlusion and the ground; the texel top is gone, so
    // ground under an overhang takes the term like ground beside it.
    expect(pars.match(/texture2D\( shdContactMap, shdUv \)\.rg/g)).toHaveLength(1);
    expect(pars).not.toContain('texelFetch( shdContactMap');
    expect(pars).toContain('abs( shdWorld.y - shdMap.g )');
    // Direct light takes a share of it, through one shared uniform.
    expect(THREE.ShaderChunk.aomap_fragment).toContain(
      'float shdDirect = 1.0 - shdContactParams.x * shdOcc;'
    );
    // Walls and steep faces leave before the fetch.
    expect(pars.indexOf('if ( shdUp <= 0.0 ) return 0.0;')).toBeGreaterThan(-1);
    expect(pars.indexOf('if ( shdUp <= 0.0 ) return 0.0;')).toBeLessThan(
      pars.indexOf('texture2D( shdContactMap')
    );
  });

  it('shares one texture through every material uniform clone', () => {
    installContactOcclusion();
    for (const id of ['standard', 'physical', 'lambert', 'phong'] as const) {
      const cloned = THREE.UniformsUtils.clone(THREE.ShaderLib[id].uniforms);
      expect(cloned.shdContactMap.value).toBe(shdContactTexture);
      expect(cloned.shdContactParams.value).toBe(shdContactParams);
    }
    // Unbaked: nothing bound, which samples as open ground.
    expect(shdContactTexture.sourceTexture).toBeNull();
  });

  it('covers the village, lake, car park, yard, shipping and forklift views', () => {
    for (const [x, z] of [
      [-142, 64], // village camera
      [120, 120], // lake
      [120, 50], // car park
      [72, 12], // yard
      [5, 82], // shipping
      [-10, 42], // forklift
    ]) {
      const [u, v] = contactUv(x, z);
      expect(u).toBeGreaterThan(0.05);
      expect(u).toBeLessThan(0.95);
      expect(v).toBeGreaterThan(0.05);
      expect(v).toBeLessThan(0.95);
    }
    expect(CONTACT_BAKE.size / CONTACT_BAKE.resolution).toBeLessThan(0.25);
  });
});

describe('bake exclusions', () => {
  const mesh = (material: THREE.Material, name = '') => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(), material);
    m.name = name;
    return m;
  };
  it('keeps plain opaque static meshes', () => {
    expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial()))).toBeNull();
  });
  it('leaves out movers, alpha, and anything that would run a hook against the bake camera', () => {
    expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial(), 'world-forklifts'))).toBe('mover');
    expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial(), 'shipping-truck'))).toBe('mover');
    expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial(), 'truck-full-detail'))).toBe(
      'mover'
    );
    for (const name of [
      'railway-train',
      'community-autonomous-village-bus',
      'community-flour-handcart',
    ]) {
      expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial(), name))).toBe('mover');
    }
    expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial({ side: THREE.BackSide })))).toBe(
      'inside-out'
    );
    expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial({ visible: false })))).toBe(
      'not-drawn-plainly'
    );
    // The truck yard's static batch is not a truck: its pallets and bollards bake.
    expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial(), 'authored-truck-yard'))).toBeNull();
    expect(
      bakeExclusion(mesh(new THREE.MeshStandardMaterial(), 'static-merge:authored-truck-yard:3'))
    ).toBeNull();
    expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial({ alphaTest: 0.5 })))).toBe('alpha');
    expect(bakeExclusion(mesh(new THREE.MeshStandardMaterial({ transparent: true })))).toBe(
      'alpha'
    );
    const dynamic = new THREE.Group();
    dynamic.userData.dynamic = true;
    expect(bakeExclusion(dynamic)).toBe('dynamic');
    const hooked = mesh(new THREE.MeshStandardMaterial());
    hooked.onBeforeRender = () => undefined;
    expect(bakeExclusion(hooked)).toBe('pre-render-hook');
  });

  it('counts the world by structure, so a moving camera never asks for a rebake', () => {
    const root = new THREE.Group();
    const lod = new THREE.LOD();
    const near = new THREE.Group();
    near.add(mesh(new THREE.MeshStandardMaterial()), mesh(new THREE.MeshStandardMaterial()));
    lod.addLevel(near, 0);
    lod.addLevel(mesh(new THREE.MeshStandardMaterial()), 40);
    const fitting = mesh(new THREE.MeshStandardMaterial());
    root.add(lod, fitting);
    const before = countBakedMeshes(root);
    expect(before).toBe(3);
    // What LOD switching and near-camera fittings do as the camera moves.
    near.visible = false;
    lod.levels[1].object.visible = true;
    fitting.visible = false;
    expect(countBakedMeshes(root)).toBe(before);
    root.add(mesh(new THREE.MeshStandardMaterial()));
    expect(countBakedMeshes(root)).toBe(before + 1);
  });
});

describe('contact occupancy', () => {
  const at = (top: number, under: number | null, ground = 0, near = ground) =>
    contactOccupancy(top, ground, under, near);

  it('is exactly zero where nothing stands: open slab, markings, joints', () => {
    expect(at(0, null)).toEqual({ contact: 0, wide: 0 });
    expect(at(0.02, null)).toEqual({ contact: 0, wide: 0 });
    expect(at(0.06, 0.06)).toEqual({ contact: 0, wide: 0 });
    expect(contactOcclusionFrom(0, 0)).toBe(0);
    // Faint tails are dropped, so a blur's far edge leaves the ground unchanged.
    expect(contactOcclusionFrom(0.01, 0.01)).toBe(0);
  });

  it('grounds pallets, drums, bollards and machines in full', () => {
    // A pallet deck's underside 13 cm up, sacks to 1.5 m.
    expect(at(1.5, 0.13).contact).toBe(1);
    // Solid things: the survey from below meets their top face.
    for (const top of [0.9, 1.1, 2.6]) {
      expect(at(top, top).contact).toBe(1);
      expect(at(top, null).contact).toBe(1);
    }
    expect(at(2.6, 2.6).wide).toBe(1);
  });

  it('treats a tank on saddles as a broad overhang and a hand rail as nothing', () => {
    // Its underside a metre up still keeps most of the light off the floor right below (endNight).
    const tank = at(4.2, 1.0);
    expect(tank.contact).toBeCloseTo(0.839, 2);
    expect(tank.wide).toBeGreaterThan(0.9);
    const rail = at(1.12, 1.07);
    expect(rail.contact).toBe(0);
    expect(rail.wide).toBe(0);
    // A roof truss at 17 m: neither channel.
    expect(at(17.3, 16.9)).toEqual({ contact: 0, wide: 0 });
  });

  it('ignores a top no higher than the ground the opening kept nearby', () => {
    // The corner of a wide roof a square cannot reach is not a thing standing.
    expect(at(6, 6, 0, 6)).toEqual({ contact: 0, wide: 0 });
    expect(at(6, 6, 0, 1).contact).toBe(1);
  });

  it('reads a low wide slab or path as ground, and keeps a tall wide machine standing', () => {
    // A path 3 m wide fitted 20 cm above the paving: it survives the slab opening.
    expect(contactOccupancy(0.2, 0, 0.2, 0, 0.2)).toEqual({ contact: 0, wide: 0 });
    // A 4 m machine 2.6 m tall survives it too, but stands well above the slab rise.
    expect(contactOccupancy(2.6, 0, 2.6, 0, 2.6).contact).toBe(1);
    expect(OCCUPANCY_FRAGMENT).toContain('uniform sampler2D shdSlab;');
  });

  it('matches the GLSL constants', () => {
    expect(OCCUPANCY_FRAGMENT).toContain(
      `smoothstep( ${OCCUPANCY.groundedLift[0]}, ${OCCUPANCY.groundedLift[1]}, lift )`
    );
    expect(BLUR_FRAGMENT).toContain('uniform sampler2D shdGround;');
    expect(BLUR_RADIUS).toBeGreaterThanOrEqual(
      Math.ceil((3 * OCCUPANCY.wideSigma) / (CONTACT_BAKE.size / CONTACT_BAKE.resolution))
    );
  });

  it('weighs a texel-wide line by its area: a wall one texel thick takes under half a foot', () => {
    // One occupied texel row, blurred across: the peak of a 1D Gaussian of one texel.
    const texel = CONTACT_BAKE.size / CONTACT_BAKE.resolution;
    const line = (sigma: number) => texel / (Math.sqrt(2 * Math.PI) * sigma);
    const occ = contactOcclusionFrom(line(OCCUPANCY.contactSigma), 0);
    expect(occ).toBeLessThan(0.25);
    // A post one texel across, seen from 15 cm: a few percent, not a bead.
    const spot = (texel * texel) / (2 * Math.PI * OCCUPANCY.contactSigma ** 2);
    expect(contactOcclusionFrom(spot, 0)).toBeLessThan(0.08);
    // A half plane (the foot of a wide stack) reaches about half of each blur.
    expect(contactOcclusionFrom(0.5, 0.5)).toBeGreaterThan(0.45);
  });
});

describe('contact occlusion bake', () => {
  it('finds undersides above the ground, from below', () => {
    expect(HEIGHT_FRAGMENT).toContain('uniform sampler2D shdBakeBelow;');
    // No ground below keeps nothing.
    expect(HEIGHT_FRAGMENT).toContain('if ( shdBelow.g < 0.5 ||');
    for (const name of ['shdTop', 'shdGround', 'shdGroundNear', 'shdUnder']) {
      expect(OCCUPANCY_FRAGMENT).toContain(`uniform sampler2D ${name};`);
    }
  });
});

describe('silo foot', () => {
  const [cx, cz] = SILO_FOOT.centres[0];
  it('darkens the paving at the wall and is exactly zero past its reach', () => {
    expect(siloFootOcclusion(cx + SILO_FOOT.radius, 0, cz)).toBeCloseTo(SILO_FOOT.peak, 6);
    expect(siloFootOcclusion(cx + SILO_FOOT.radius + 1, 0, cz)).toBeGreaterThan(0.2);
    expect(siloFootOcclusion(cx + SILO_FOOT.radius + SILO_FOOT.fade[1], 0, cz)).toBe(0);
    expect(siloFootOcclusion(0, 0, 0)).toBe(0);
  });
  it('leaves roofs, ledges and the inside of a silo alone', () => {
    expect(siloFootOcclusion(cx + SILO_FOOT.radius + 0.5, 1, cz)).toBe(0);
    expect(siloFootOcclusion(cx, 0, cz)).toBe(0);
  });
  it('ships the same rings in GLSL, behind its own strength', () => {
    installContactOcclusion();
    const pars = THREE.ShaderChunk.aomap_pars_fragment;
    expect(pars.match(/shdSiloRing\( length/g)).toHaveLength(SILO_FOOT.centres.length);
    expect(pars).toContain('return shdFoot * shdContactParams.y;');
  });
});
