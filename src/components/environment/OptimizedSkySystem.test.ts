import assert from 'node:assert/strict';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GRASS_PALETTE } from '../terrain/groundCharacter';
import {
  ATM_HILL_PROFILE,
  HILL_FOOT_GRASS_HEX,
  MOUNTAIN_RIDGE_SEGMENTS,
  MOUNTAIN_RIDGE_ROWS,
  HILL_RIDGE_ROWS,
  midRingHeightScale,
  createFarmLightGeometry,
  FAR_MOUNTAIN_SPEC,
  FAR_RIDGE_CREST,
  createMountainRidgeGeometry,
  getSkyTwilightWeight,
  getSkyBlueHourWeight,
  getSkyAfterglowWeight,
  getSkyWarmHorizonWeight,
  applySkyAmbientPalette,
  celestialKeyDirection,
  getRidgeAerialWeight,
  blendSkyOvercast,
  OPTIMIZED_SKY_FRAGMENT_SHADER,
  overcastShadowRadius,
  OVERCAST_SKY,
  mountainRidges,
  CELESTIAL_RADIUS,
  createRidgeMaterial,
  RIDGE_CANOPY_PROFILE,
  RIDGE_ALPINE_PROFILE,
  RIDGE_FIELD_PROFILE,
  getRidgeFieldDaylight,
  getRidgeFieldTone,
  getRidgeClearAir,
  getAnchoredRidgeAerial,
  RIDGE_ANCHORED_AERIAL,
  RIDGE_ANCHORED_AERIAL_SPAN,
  RIDGE_BEHIND_RANGE_HAZE,
  getRidgeBehindRangeHaze,
  getRidgeBehindRangeAerial,
  SUN_CORE_RADIANCE,
  legacyFarRidge,
  showLayer,
} from './OptimizedSkySystem';
import { LANDSCAPE_GROVE_TREES } from '../exterior/ExteriorVegetation';
import { sampleValleyGroundHeight } from '../terrain/splatMapGenerator';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { CAMERA_DEPTH } from '../../constants/renderLayers';

import {
  getOvercastDeck,
  sampleAtmosphere,
  sampleCelestial,
  SITE_LATITUDE_DEG,
} from '../../simulation/atmosphere';

const MOUNTAIN_RIDGE_GEOMETRIES = mountainRidges();
const LEGACY_FAR_RIDGE_GEOMETRY = legacyFarRidge();

describe('rendered horizon ambient handoff', () => {
  it('keeps cloud afterglow bounded, continuous and absent at noon and deep night', () => {
    expect(getSkyAfterglowWeight(1, 0)).toBe(0);
    expect(getSkyAfterglowWeight(-1, 0)).toBe(0);
    expect(getSkyAfterglowWeight(-0.13, 0.93)).toBeGreaterThan(0.6);
    let previous = getSkyAfterglowWeight(
      sampleAtmosphere(1, 16, 'clear').solarElevation,
      sampleAtmosphere(1, 16, 'clear').twilight
    );
    for (let minute = 16 * 60 + 1; minute <= 21 * 60; minute++) {
      const a = sampleAtmosphere(1, minute / 60, 'clear'),
        value = getSkyAfterglowWeight(a.solarElevation, a.twilight);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(0.72);
      expect(Math.abs(value - previous)).toBeLessThan(0.025);
      previous = value;
    }
  });
  it('copies daylight, blue-hour, warm twilight and night without mutating the sky', () => {
    for (const hex of ['#a3cce2', '#7186ad', '#c09984', '#384a64']) {
      const horizon = new THREE.Color(hex);
      const original = horizon.clone();
      const ambient = new THREE.Color('#384a64');
      expect(applySkyAmbientPalette(ambient, horizon)).toBe(ambient);
      expect(ambient.equals(original)).toBe(true);
      expect(horizon.equals(original)).toBe(true);
    }
  });

  it('gives the ambient a daylight fill neutralised like the hemisphere, sky untouched', () => {
    // The ambient colour is also what the hemisphere sky and the IBL horizon
    // band read, so this one call decides the fill colour indoors and out.
    const horizon = new THREE.Color('#a3cce2');
    const noon = sampleAtmosphere(1, 12, 'clear').daylight;
    const ambient = applySkyAmbientPalette(new THREE.Color(), horizon, noon);
    expect(horizon.equals(new THREE.Color('#a3cce2'))).toBe(true);
    expect(ambient.b / ambient.r).toBeLessThan((horizon.b / horizon.r) * 0.75);
    expect(ambient.b).toBeGreaterThan(ambient.r);
  });

  it('retains twilight colour that a second day/night blend would erase', () => {
    const oldBlend = new THREE.Color('#384a64').lerp(new THREE.Color('#a3cce2'), 0.23);
    const renderedHorizon = new THREE.Color('#c09984');
    const ambient = applySkyAmbientPalette(new THREE.Color(), renderedHorizon);
    expect(ambient.equals(oldBlend)).toBe(false);
    expect(ambient.r / ambient.b).toBeGreaterThan(oldBlend.r / oldBlend.b);
  });
});

describe('mountain ridge geometry', () => {
  it('fits the whole site, backdrop and celestial silhouettes in the normal depth range', () => {
    let nearest = Infinity;
    let farthest = 0;
    for (const [ring, geometry] of MOUNTAIN_RIDGE_GEOMETRIES.entries()) {
      const positions = geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i),
          y = positions.getY(i),
          z = positions.getZ(i);
        if (ring === 0) nearest = Math.min(nearest, Math.hypot(x, z));
        else expect(Math.hypot(x, z)).toBeGreaterThan(SITE_LAYOUT.world.radius + 8);
        farthest = Math.max(farthest, Math.hypot(x, y, z));
      }
    }
    expect(nearest).toBeGreaterThan(SITE_LAYOUT.world.radius * 2 + 5);
    expect(farthest).toBeLessThan(CELESTIAL_RADIUS - 3);
    expect(CELESTIAL_RADIUS + 7.4 * (CELESTIAL_RADIUS / 345)).toBeLessThan(CAMERA_DEPTH.far);
  });

  // Raycasts from both cameras to every grove tree. Against the rings' whole
  // triangle lists that took 83 s on CI's runners once the far ring became the
  // alpine range (2026-12-12), past this test's limit. A triangle farther from
  // the eye than a ray is long cannot stop it, so each ring is cut to the
  // triangles in reach first: the same answer from a short list. The control
  // ray, through a hill face, shows a cut ring still stops what it should.
  it(
    'keeps the backdrop behind grounded woodland from both overview sides',
    { timeout: 60_000 },
    () => {
      const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const meshes = MOUNTAIN_RIDGE_GEOMETRIES.map(
        (geometry) => new THREE.Mesh(geometry, material)
      );
      const triangle = new THREE.Triangle();
      const closest = new THREE.Vector3();
      const corner = (mesh: THREE.Mesh, target: THREE.Vector3, vertex: number) =>
        target
          .fromBufferAttribute(mesh.geometry.getAttribute('position'), vertex)
          .applyMatrix4(mesh.matrixWorld);
      const face = (mesh: THREE.Mesh, at: number) => {
        const index = mesh.geometry.index!;
        corner(mesh, triangle.a, index.getX(at));
        corner(mesh, triangle.b, index.getX(at + 1));
        corner(mesh, triangle.c, index.getX(at + 2));
        return triangle;
      };
      const inReach = (mesh: THREE.Mesh, eye: THREE.Vector3, reach: number) => {
        const index = mesh.geometry.index!;
        const kept: number[] = [];
        for (let at = 0; at < index.count; at += 3)
          if (face(mesh, at).closestPointToPoint(eye, closest).distanceTo(eye) <= reach)
            kept.push(index.getX(at), index.getX(at + 1), index.getX(at + 2));
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', mesh.geometry.getAttribute('position'));
        geometry.setIndex(kept);
        const near = new THREE.Mesh(geometry, material);
        near.position.copy(mesh.position);
        near.updateMatrixWorld();
        return near;
      };
      const stopped = (eye: THREE.Vector3, foot: THREE.Vector3, rings: THREE.Mesh[]) => {
        const distance = foot.distanceTo(eye);
        const ray = new THREE.Raycaster(eye, foot.clone().sub(eye).normalize(), 0, distance - 0.01);
        return ray.intersectObjects(rings).length > 0;
      };
      const occluded: string[] = [];
      for (const camera of [SITE_LAYOUT.cameras.overview.position, [-80, 32, 118]] as const) {
        const eye = new THREE.Vector3(...camera);
        for (const [ring, mesh] of meshes.entries()) {
          mesh.position.set(ring === 0 ? camera[0] : 0, 0, ring === 0 ? camera[2] : 0);
          mesh.updateMatrixWorld();
        }
        const feet = LANDSCAPE_GROVE_TREES.map(
          ({ position: [x, , z] }) =>
            new THREE.Vector3(x, sampleValleyGroundHeight(x, z, 128) + 0.1, z)
        );
        const reach = Math.max(...feet.map((foot) => foot.distanceTo(eye)));
        const near = meshes.map((mesh) => inReach(mesh, eye, reach));
        for (const foot of feet)
          if (stopped(eye, foot, near)) occluded.push(`${camera[0]}: ${foot.x}, ${foot.z}`);
        // Control: a point just behind the middle of a near-hill face is hidden
        // by that face, and the cut ring says so.
        const hills = meshes[2];
        const middle = Math.floor(hills.geometry.index!.count / 6) * 3;
        const behind = face(hills, middle)
          .getMidpoint(new THREE.Vector3())
          .sub(eye)
          .multiplyScalar(1.05)
          .add(eye);
        const cut = inReach(hills, eye, behind.distanceTo(eye));
        expect(cut.geometry.index!.count).toBeGreaterThan(0);
        expect(stopped(eye, behind, [cut])).toBe(true);
        for (const mesh of [...near, cut]) mesh.geometry.dispose();
      }
      material.dispose();
      expect(occluded).toEqual([]);
    }
  );

  it('closes the sky gap below the remote ridge for a downward view', () => {
    // First reproduced from a raised village camera: a view angled below the
    // ridge foot passed under the open ribbon and showed sky. Stated
    // geometrically, since the camera-locked ring does not depend on the pose.
    const camera = new THREE.PerspectiveCamera(50, 1672 / 941, CAMERA_DEPTH.near, CAMERA_DEPTH.far);
    camera.position.set(0, 52, 0);
    camera.updateMatrixWorld();
    const ray = new THREE.Raycaster(
      camera.position.clone(),
      new THREE.Vector3(FAR_MOUNTAIN_SPEC.radius * 0.9, -60 - 52, 0).normalize()
    );
    const material = new THREE.MeshBasicMaterial();
    const open = createMountainRidgeGeometry({ ...FAR_MOUNTAIN_SPEC, baseClosureY: undefined });
    // The legacy wall (the `atmRange` control); the drawn alpine range's own
    // closure is pinned in alpineRange.test.ts.
    const closed = LEGACY_FAR_RIDGE_GEOMETRY;
    const meshes = [open, closed].map((geometry) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.updateMatrixWorld();
      return mesh;
    });
    expect(ray.intersectObject(meshes[0])).toHaveLength(0);
    const hits = ray.intersectObject(meshes[1]);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].distance).toBeLessThan(CAMERA_DEPTH.far);
    expect(closed.attributes.position.count).toBe(open.attributes.position.count);
    expect(closed.index!.count / 3).toBeLessThan(13_000);
    open.dispose();
    material.dispose();
  });

  it('gives the site-anchored foothills broad slopes rather than a narrow wall', () => {
    for (const geometry of MOUNTAIN_RIDGE_GEOMETRIES.slice(1)) {
      const positions = geometry.getAttribute('position');
      const rows = positions.count / (MOUNTAIN_RIDGE_SEGMENTS + 1);
      for (let column = 0; column < MOUNTAIN_RIDGE_SEGMENTS; column++) {
        const foot = column * rows;
        // The site rings carry HILL_RIDGE_ROWS from foot to crest (finer rows
        // for their undulation and canopy, 2026-12-11).
        const peak = foot + HILL_RIDGE_ROWS - 1;
        const run =
          Math.hypot(positions.getX(peak), positions.getZ(peak)) -
          Math.hypot(positions.getX(foot), positions.getZ(foot));
        expect(run).toBeGreaterThan(100);
        expect((positions.getY(peak) - positions.getY(foot)) / run).toBeLessThan(0.8);
      }
    }
  });

  it('keeps the nearest foothill summits subordinate to the grain elevator', () => {
    const positions = MOUNTAIN_RIDGE_GEOMETRIES[2].getAttribute('position');
    const rows = positions.count / (MOUNTAIN_RIDGE_SEGMENTS + 1);
    const summits = Array.from({ length: MOUNTAIN_RIDGE_SEGMENTS }, (_, index) =>
      positions.getY(index * rows + HILL_RIDGE_ROWS - 1)
    );
    expect(Math.max(...summits)).toBeLessThan(40);
    expect(SITE_LAYOUT.bulkStorage.elevator.height).toBeGreaterThan(40);
  });

  it('creates a finite, closed slope with radial depth', () => {
    const geometry = createMountainRidgeGeometry({
      radius: 260,
      baseY: -16,
      minHeight: 20,
      maxHeight: 42,
      slopeDepth: 16,
      valleyFloor: 0.08,
      snowLine: 0.7,
      seed: 1.2,
      colors: ['#31483d', '#70817d', '#dce4e4'],
    });
    const positions = geometry.getAttribute('position');
    const rows = MOUNTAIN_RIDGE_ROWS;
    const finalSegmentOffset = MOUNTAIN_RIDGE_SEGMENTS * rows;

    for (let index = 0; index < positions.array.length; index += 1) {
      expect(Number.isFinite(positions.array[index])).toBe(true);
    }
    for (let row = 0; row < rows; row += 1) {
      expect(positions.getX(row)).toBeCloseTo(positions.getX(finalSegmentOffset + row), 5);
      expect(positions.getY(row)).toBeCloseTo(positions.getY(finalSegmentOffset + row), 5);
      expect(positions.getZ(row)).toBeCloseTo(positions.getZ(finalSegmentOffset + row), 5);
    }

    const baseRadius = Math.hypot(positions.getX(0), positions.getZ(0));
    const peakRadius = Math.hypot(positions.getX(rows - 1), positions.getZ(rows - 1));
    expect(peakRadius - baseRadius).toBeGreaterThan(12);
    expect(Number.isFinite(geometry.boundingSphere?.radius)).toBe(true);

    geometry.dispose();
  });

  it('carries true-albedo vertex colour and a normalised ridge height', () => {
    // THE DEFECT THIS GUARDS. The three palettes used to have aerial
    // perspective painted into them, which is why the far ring read as a flat
    // grey cut-out under any lighting. The material applies extinction per
    // channel at runtime now, so the geometry must ship albedo and a height
    // term and nothing else - double-applying haze is the failure mode.
    const geometry = createMountainRidgeGeometry({
      radius: 300,
      baseY: -17,
      minHeight: 4,
      maxHeight: 76,
      slopeDepth: 18,
      valleyFloor: 0.3,
      snowLine: 0.63,
      seed: 0.37,
      colors: ['#42574c', '#717a76', '#e9eff2'],
    });

    const heights = geometry.getAttribute('ridgeHeight');
    const positions = geometry.getAttribute('position');
    expect(heights.itemSize).toBe(1);
    expect(heights.count).toBe(positions.count);

    let minimum = Infinity;
    let maximum = -Infinity;
    for (let index = 0; index < heights.count; index += 1) {
      const value = heights.getX(index);
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
      if (value < minimum) minimum = value;
      if (value > maximum) maximum = value;
    }
    // Needs real spread or the valley-haze term does nothing.
    expect(maximum - minimum).toBeGreaterThan(0.4);

    // Normals must be meaningful: the material is lit now, and an unlit ring is
    // exactly the flat cut-out this work exists to remove.
    const normals = geometry.getAttribute('normal');
    expect(normals).toBeDefined();
    let nonVertical = 0;
    for (let index = 0; index < normals.count; index += 1) {
      const length = Math.hypot(normals.getX(index), normals.getY(index), normals.getZ(index));
      expect(length).toBeCloseTo(1, 3);
      if (Math.abs(normals.getY(index)) < 0.98) nonVertical += 1;
    }
    expect(nonVertical).toBeGreaterThan(normals.count * 0.5);

    geometry.dispose();
  });

  it('keeps the far occluder above the world seam without clipped tabletop summits', () => {
    const { baseY, minHeight, maxHeight, valleyFloor } = FAR_MOUNTAIN_SPEC;
    const geometry = createMountainRidgeGeometry(FAR_MOUNTAIN_SPEC);
    const positions = geometry.getAttribute('position');
    const summits = Array.from({ length: MOUNTAIN_RIDGE_SEGMENTS }, (_, index) =>
      positions.getY(index * MOUNTAIN_RIDGE_ROWS + MOUNTAIN_RIDGE_ROWS - 1)
    );
    const minimumOcclusion = baseY + minHeight + (maxHeight - minHeight) * valleyFloor;
    expect(Math.min(...summits)).toBeGreaterThanOrEqual(minimumOcclusion);
    expect(Math.min(...summits)).toBeGreaterThan(20);
    expect(Math.max(...summits)).toBeLessThan(baseY + maxHeight);
    expect(Math.max(...summits) - Math.min(...summits)).toBeGreaterThan(20);
    // The old clamp repeated exactly the same altitude across whole massifs.
    // Ignore the duplicated closing vertex, which is intentional.
    const flatEdges = summits.filter(
      (height, index) => Math.abs(height - summits[(index + 1) % summits.length]) < 0.0001
    );
    expect(flatEdges).toHaveLength(0);
    geometry.dispose();
  });

  it('keeps the remote valley low and broad enough to avoid a continuous cliff wall', () => {
    const positions = LEGACY_FAR_RIDGE_GEOMETRY.getAttribute('position');
    const summits = Array.from({ length: MOUNTAIN_RIDGE_SEGMENTS }, (_, i) =>
      positions.getY(i * MOUNTAIN_RIDGE_ROWS + MOUNTAIN_RIDGE_ROWS - 1)
    );
    expect(Math.min(...summits)).toBeLessThan(30);
    expect(FAR_MOUNTAIN_SPEC.slopeDepth).toBeGreaterThanOrEqual(50);
  });

  it('resolves the summit finely enough to hide facet chords', () => {
    // 192 segments put a facet edge every 1.875 degrees, plainly visible as
    // straight chords along a summit at a ring radius of 280-325.
    expect(MOUNTAIN_RIDGE_SEGMENTS).toBeGreaterThanOrEqual(384);
  });

  // forecourt (850-1950, 20-240), runtime-triage-20261106: clean witch-hat
  // spikes with smooth flanks, a hard polygonal profile unlike the hills.
  it('breaks the far crest into shoulders and notches with no cusped apex', () => {
    const positions = LEGACY_FAR_RIDGE_GEOMETRY.getAttribute('position');
    const summits = Array.from({ length: MOUNTAIN_RIDGE_SEGMENTS }, (_, i) =>
      positions.getY(i * MOUNTAIN_RIDGE_ROWS + MOUNTAIN_RIDGE_ROWS - 1)
    );
    const n = summits.length;
    const high = FAR_MOUNTAIN_SPEC.baseY + FAR_MOUNTAIN_SPEC.maxHeight * 0.35;
    const maxima = summits.filter(
      (y, i) => y > high && y > summits[(i + n - 1) % n] && y >= summits[(i + 1) % n]
    ).length;
    // The former field had about one apex per 7th/13th-harmonic lobe on the
    // high ground; shoulders and notches add sub-summits between them.
    expect(maxima).toBeGreaterThanOrEqual(30);
    // Every harmonic keeps at least five columns per period.
    expect(MOUNTAIN_RIDGE_SEGMENTS / 67).toBeGreaterThan(5);
    expect(FAR_RIDGE_CREST.apexRounding.every((c) => c > 0.05 && c < 0.3)).toBe(true);
    expect(FAR_RIDGE_CREST.peakShare).toBeLessThan(0.98);
  });
});

describe('sky twilight colour', () => {
  const weightAt = (hour: number) => {
    const atmosphere = sampleAtmosphere(1, hour, 'clear');
    return getSkyTwilightWeight(atmosphere.solarElevation, atmosphere.twilight);
  };
  it('keeps a high afternoon sun in the blue-sky palette', () => {
    expect(weightAt(16)).toBeLessThan(0.01);
    expect(weightAt(8)).toBeLessThan(0.01);
  });
  it('retains warm dawn/dusk and removes the tint by midnight', () => {
    expect(weightAt(6)).toBeGreaterThan(0.6);
    expect(weightAt(18)).toBeGreaterThan(0.6);
    expect(weightAt(0)).toBeLessThan(0.001);
    expect(weightAt(12)).toBeLessThan(0.001);
  });

  it('makes post-sunset cloud fill blue while the warm horizon recedes', () => {
    const at = (hour: number) => sampleAtmosphere(1, hour, 'cloudy');
    const sunset = at(18),
      blueHour = at(18.55),
      midnight = at(0),
      noon = at(12);
    expect(getSkyBlueHourWeight(blueHour.solarElevation, blueHour.twilight)).toBeGreaterThan(0.5);
    expect(getSkyWarmHorizonWeight(blueHour.solarElevation, blueHour.twilight)).toBeLessThan(0.4);
    expect(getSkyWarmHorizonWeight(sunset.solarElevation, sunset.twilight)).toBeGreaterThan(0.6);
    for (const state of [midnight, noon]) {
      expect(getSkyBlueHourWeight(state.solarElevation, state.twilight)).toBe(0);
      expect(getSkyWarmHorizonWeight(state.solarElevation, state.twilight)).toBeLessThan(0.001);
    }
  });

  it('keeps solar palette transitions finite, bounded and symmetric at dawn', () => {
    let previousBlue = 0,
      previousWarm = 0;
    for (let hour = 0; hour <= 24; hour += 0.01) {
      const state = sampleAtmosphere(1, hour, 'clear');
      const blue = getSkyBlueHourWeight(state.solarElevation, state.twilight);
      const warm = getSkyWarmHorizonWeight(state.solarElevation, state.twilight);
      expect(blue).toBeGreaterThanOrEqual(0);
      expect(blue).toBeLessThanOrEqual(1);
      expect(warm).toBeGreaterThanOrEqual(0);
      expect(warm).toBeLessThanOrEqual(0.72);
      expect(Math.abs(blue - previousBlue)).toBeLessThan(0.03);
      expect(Math.abs(warm - previousWarm)).toBeLessThan(0.03);
      previousBlue = blue;
      previousWarm = warm;
    }
    const dawn = sampleAtmosphere(1, 5.45, 'clear');
    const dusk = sampleAtmosphere(1, 18.55, 'clear');
    expect(getSkyBlueHourWeight(dawn.solarElevation, dawn.twilight)).toBeCloseTo(
      getSkyBlueHourWeight(dusk.solarElevation, dusk.twilight),
      6
    );
  });
});

describe('ridge weather extinction', () => {
  it('keeps ordered depth layers in clear and storm conditions', () => {
    for (const cloudCoverage of [0.2, 0.52, 0.74, 0.9]) {
      const weights = [0.1, 0.2, 0.32].map((aerial) => getRidgeAerialWeight(aerial, cloudCoverage));
      expect(weights[0]).toBeLessThan(weights[1]);
      expect(weights[1]).toBeLessThan(weights[2]);
      expect(weights[0]).toBeGreaterThanOrEqual(0.1);
      expect(weights[2]).toBeLessThan(1);
    }
    expect(getRidgeAerialWeight(0.32, 0.2)).toBe(0.32);
    expect(getRidgeAerialWeight(0.32, 0.9)).toBeGreaterThan(0.7);
  });

  it('thickens the air with distance in rain instead of walling off the near hills', () => {
    // Rain put 0.57 / 0.60 / 0.68 on near / mid / far: the foothills behind the
    // village went to the same flat blue as the range, aerial perspective lost.
    const [near, mid, far] = [0.1, 0.2, 0.32].map((aerial) => getRidgeAerialWeight(aerial, 0.74));
    expect(near).toBeLessThan(0.35);
    expect(mid - near).toBeGreaterThan(0.15);
    expect(far - mid).toBeGreaterThan(0.15);
  });
});

describe('overcast sky palette', () => {
  const chroma = (colour: THREE.Color) =>
    Math.max(colour.r, colour.g, colour.b) - Math.min(colour.r, colour.g, colour.b);

  it('leaves fair weather exactly unchanged', () => {
    const horizon = new THREE.Color('#a3cce2');
    const before = horizon.clone();
    blendSkyOvercast(horizon, 'horizon', 1, sampleAtmosphere(0, 12, 'clear').cloudCoverage);
    expect(horizon.equals(before)).toBe(true);
  });

  it('greys a rain sky rather than only dimming it', () => {
    const rain = sampleAtmosphere(0, 12, 'rain');
    const daylight = rain.daylight * rain.lightMultiplier;
    for (const band of Object.keys(OVERCAST_SKY) as (keyof typeof OVERCAST_SKY)[]) {
      const colour = new THREE.Color('#70aed8');
      const blue = chroma(colour);
      blendSkyOvercast(colour, band, daylight, rain.cloudCoverage);
      expect(chroma(colour), band).toBeLessThan(blue * 0.45);
    }
  });

  // final5/r6-med-rain tank-farm and a look straight up at logistics-close:
  // under noon rain the sky was blue with white cumulus and a sun glow. The
  // palette pull stopped at 0.64 (0.9 x overcast 0.71) and the cloud field
  // kept its gaps. Rain and storm are a closed grey deck; clear and cloudy are
  // untouched.
  it('closes rain and storm into a grey deck, with no blue left in any band', () => {
    for (const weather of ['clear', 'cloudy'] as const) {
      expect(getOvercastDeck(sampleAtmosphere(0, 12, weather).cloudCoverage), weather).toBe(0);
    }
    for (const weather of ['rain', 'storm'] as const) {
      const atmosphere = sampleAtmosphere(0, 12, weather);
      expect(getOvercastDeck(atmosphere.cloudCoverage), weather).toBe(1);
      const daylight = atmosphere.daylight * atmosphere.lightMultiplier;
      for (const band of Object.keys(OVERCAST_SKY) as (keyof typeof OVERCAST_SKY)[]) {
        const colour = blendSkyOvercast(
          new THREE.Color('#70aed8'),
          band,
          daylight,
          atmosphere.cloudCoverage
        );
        // Exactly the neutral deck: no residue of the clear-sky blue.
        const deck = new THREE.Color('#0d1014').lerp(OVERCAST_SKY[band], daylight);
        expect(colour.r, `${weather} ${band}`).toBeCloseTo(deck.r, 6);
        expect(colour.b, `${weather} ${band}`).toBeCloseTo(deck.b, 6);
      }
    }
    // The cloudy pull is still the old, partial one.
    const cloudy = sampleAtmosphere(0, 12, 'cloudy');
    const colour = blendSkyOvercast(new THREE.Color('#70aed8'), 'top', 1, cloudy.cloudCoverage);
    expect(chroma(colour)).toBeGreaterThan(chroma(new THREE.Color('#70aed8')) * 0.8);
  });

  it('fills the cloud field into a deck in the sky shader, gated by the deck weight', () => {
    expect(OPTIMIZED_SKY_FRAGMENT_SHADER).toMatch(/uniform float uOvercastDeck;/);
    expect(OPTIMIZED_SKY_FRAGMENT_SHADER).toMatch(/mix\(\s*sky,\s*overcastDeck,\s*uOvercastDeck/);
  });

  it("softens the sun shadow under a deck and leaves fair weather on three's default", () => {
    expect(overcastShadowRadius(sampleAtmosphere(0, 12, 'clear').cloudCoverage)).toBe(1);
    expect(overcastShadowRadius(sampleAtmosphere(0, 12, 'rain').cloudCoverage)).toBeGreaterThan(3);
  });

  it('keeps an overcast night dark', () => {
    const colour = new THREE.Color('#071426');
    blendSkyOvercast(colour, 'top', 0, sampleAtmosphere(0, 0, 'storm').cloudCoverage);
    expect(colour.r + colour.g + colour.b).toBeLessThan(0.05);
  });
});

describe('solid fixed foothills', () => {
  it('keeps every wooded slope advancing outward without folded, back-facing strips', () => {
    let minimumAdvance = Infinity;
    for (const geometry of MOUNTAIN_RIDGE_GEOMETRIES.slice(1)) {
      const positions = geometry.getAttribute('position');
      const rows = positions.count / (MOUNTAIN_RIDGE_SEGMENTS + 1);
      for (let column = 0; column < MOUNTAIN_RIDGE_SEGMENTS; column++) {
        for (let row = 1; row < rows; row++) {
          const i = column * rows + row;
          minimumAdvance = Math.min(
            minimumAdvance,
            Math.hypot(positions.getX(i), positions.getZ(i)) -
              Math.hypot(positions.getX(i - 1), positions.getZ(i - 1))
          );
        }
      }
    }
    expect(minimumAdvance).toBeGreaterThan(0);
  });

  it('returns wooded hills to ground behind the crest instead of ending as an open shelf', () => {
    for (const geometry of MOUNTAIN_RIDGE_GEOMETRIES.slice(1)) {
      const positions = geometry.getAttribute('position');
      const rows = positions.count / (MOUNTAIN_RIDGE_SEGMENTS + 1);
      for (let column = 0; column < MOUNTAIN_RIDGE_SEGMENTS; column++) {
        const foot = column * rows;
        const back = foot + rows - 1;
        expect(positions.getY(back)).toBeLessThanOrEqual(positions.getY(foot) + 0.001);
      }
    }
  });

  it('writes opaque terrain depth without a height-based alpha hole', () => {
    for (const anchored of [false, true]) {
      const material = createRidgeMaterial(0.08, 'test-ridge', anchored);
      expect(material.transparent).toBe(false);
      expect(material.depthWrite).toBe(true);
      expect(material.fragmentShader).toContain('gl_FragColor = vec4(lit, 1.0)');
      expect(material.fragmentShader).not.toContain('groundBlend');
      expect(material.fragmentShader.match(/sampler\w*\s+\w+/g)).toEqual([
        'sampler2DArray uRidgeAtlas',
      ]);
      expect(material.fragmentShader).toContain('uniform highp sampler2DArray uRidgeAtlas;');
      expect(material.customProgramCacheKey()).toBe('millos-ridge-aerial-geology-v38');
      material.dispose();
    }
  });

  it('covers the reproduced lake-camera sky wedge with grounded solid slopes', () => {
    const eye = new THREE.Vector3(138, 1.7, 102);
    const bearing = Math.atan2(123 - eye.z, 120 - eye.x) - THREE.MathUtils.degToRad(42.8);
    const elevation = THREE.MathUtils.degToRad(3.5);
    const ray = new THREE.Raycaster(
      eye,
      new THREE.Vector3(
        Math.cos(bearing) * Math.cos(elevation),
        Math.sin(elevation),
        Math.sin(bearing) * Math.cos(elevation)
      )
    );
    // 2026-12-11: the mid ring's crest came down from 72 m to 48 m away from
    // the castle (midRingHeightScale), so this low ray may pass over it to the
    // far range; the near ring in front still meets it as solid land.
    const hits = MOUNTAIN_RIDGE_GEOMETRIES.slice(1).map((geometry) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
      mesh.updateMatrixWorld();
      return ray.intersectObject(mesh)[0];
    });
    expect(hits[1]).toBeDefined();
    for (const hit of hits) if (hit) expect(hit.point.y).toBeLessThan(23);
    for (const geometry of MOUNTAIN_RIDGE_GEOMETRIES.slice(1)) {
      const material = createRidgeMaterial(0.08, 'test-fixed', true);
      const positions = geometry.getAttribute('position');
      const rows = positions.count / (MOUNTAIN_RIDGE_SEGMENTS + 1);
      for (let column = 0; column < MOUNTAIN_RIDGE_SEGMENTS; column++) {
        const foot = column * rows;
        const x = positions.getX(foot),
          z = positions.getZ(foot);
        expect(positions.getY(foot)).toBeLessThan(sampleValleyGroundHeight(x, z, 128));
      }
      material.dispose();
    }
  });
});

it('isolates the default woodland finish per anchored material without touching the far range or shared surface controls', () => {
  const near = createRidgeMaterial(0.1, 'near', true),
    mid = createRidgeMaterial(0.2, 'mid', true),
    far = createRidgeMaterial(0.32, 'far');
  expect(near.uniforms.uWoodlandStrength.value).toBe(1);
  expect(mid.uniforms.uWoodlandStrength.value).toBe(1);
  expect(far.uniforms.uWoodlandStrength.value).toBe(0);
  expect(near.uniforms.uWoodlandStrength).not.toBe(mid.uniforms.uWoodlandStrength);
  expect(near.uniforms.uDetailStrength).toBe(mid.uniforms.uDetailStrength);
  expect(mid.uniforms.uSnowStrength).toBe(far.uniforms.uSnowStrength);
  const detail = near.uniforms.uDetailStrength.value,
    snow = far.uniforms.uSnowStrength.value,
    key = near.customProgramCacheKey();
  near.uniforms.uWoodlandStrength.value = 0;
  expect(mid.uniforms.uWoodlandStrength.value).toBe(1);
  expect(far.uniforms.uWoodlandStrength.value).toBe(0);
  expect(near.uniforms.uDetailStrength.value).toBe(detail);
  expect(far.uniforms.uSnowStrength.value).toBe(snow);
  expect(near.customProgramCacheKey()).toBe(key);
  for (const material of [near, mid, far]) material.dispose();
});

it('keeps every compact crown inside the actual neighboring-seed stencil with bounded overlap weights', () => {
  const { seedInset, radius, axis, amplitude } = RIDGE_CANOPY_PROFILE;
  expect(seedInset).toBeGreaterThan(0);
  expect(seedInset).toBeLessThan(0.5);
  expect(radius[0]).toBeGreaterThan(0);
  expect(axis[0]).toBeGreaterThan(0);
  expect(radius[1] * axis[1]).toBeLessThan(1 + seedInset);
  expect(amplitude[0]).toBeGreaterThan(0);
  expect(amplitude[1]).toBeLessThan(1);
});

describe('single sun/moon shadowed key', () => {
  it('rakes the sunrise key at about 7 degrees so long shadows reach the ground', () => {
    const dawn = sampleCelestial(sampleAtmosphere(0, 6, 'clear'));
    const key = celestialKeyDirection(
      new THREE.Vector3(),
      dawn.sunDirection,
      dawn.moonDirection,
      dawn.sunLightIntensity,
      dawn.moonLightIntensity
    );
    // At 4 degrees the slab took 7% of the key: no visible hall or silo shadow.
    expect(key.y).toBeGreaterThan(0.115);
    // Noon is the site's equinox sun (38.5 degrees at 51.5 N), not the zenith.
    const noon = sampleCelestial(sampleAtmosphere(0, 12, 'clear'));
    expect(noon.sunDirection[1]).toBeCloseTo(Math.cos((SITE_LATITUDE_DEG * Math.PI) / 180), 8);
  });

  it('retains noon sun and midnight moon directions with finite unit-length crossover', () => {
    for (let minute = 0; minute <= 1440; minute++) {
      const hour = minute / 60;
      const c = sampleCelestial(sampleAtmosphere(0, hour, 'clear'));
      const target = celestialKeyDirection(
        new THREE.Vector3(),
        c.sunDirection,
        c.moonDirection,
        c.sunLightIntensity,
        c.moonLightIntensity
      );
      expect(target.toArray().every(Number.isFinite)).toBe(true);
      expect(target.length()).toBeCloseTo(1, 10);
      expect(target.y).toBeGreaterThan(0);
      if (hour === 0 || hour === 12)
        expect(
          target.distanceTo(new THREE.Vector3(...(hour === 12 ? c.sunDirection : c.moonDirection)))
        ).toBeLessThan(1e-10);
    }
  });
});

it('keeps every drawn range free of snow, and explicit finite snow caps on the old far wall', () => {
  // Check every vertex without constructing a matcher chain for each bound.
  for (const [ridge, geometry] of MOUNTAIN_RIDGE_GEOMETRIES.entries()) {
    const snow = geometry.getAttribute('ridgeSnow');
    expect(snow.count).toBe(geometry.getAttribute('position').count);
    for (let i = 0; i < snow.count; i++) {
      const weight = snow.getX(i);
      assert.ok(weight >= 0, `ridge ${ridge}, vertex ${i}: snow ${weight} below zero`);
      assert.ok(weight <= 1, `ridge ${ridge}, vertex ${i}: snow ${weight} above one`);
    }
  }
  // The far range is an English moor (finHills).
  for (const geometry of MOUNTAIN_RIDGE_GEOMETRIES) {
    expect(Array.from(geometry.getAttribute('ridgeSnow').array).every((x) => x === 0)).toBe(true);
  }

  // The previous altitude mask passed the count check above while the actual
  // village view showed tiny summit tips. Its high peaks need covered upper
  // shoulders as well. Keep the lower range and every foothill snow-free.
  // Column/row layout of the legacy wall (the `atmRange` control).
  const far = LEGACY_FAR_RIDGE_GEOMETRY;
  const positions = far.getAttribute('position');
  const snow = far.getAttribute('ridgeSnow');
  const previous = createMountainRidgeGeometry({ ...FAR_MOUNTAIN_SPEC, snowLine: 0.46 });
  try {
    for (const attribute of ['position', 'color', 'normal', 'ridgeHeight']) {
      assert.deepStrictEqual(
        far.getAttribute(attribute).array,
        previous.getAttribute(attribute).array,
        attribute
      );
    }
    assert.deepStrictEqual(far.index!.array, previous.index!.array);
    for (let i = 0; i < positions.count; i++) {
      if (positions.getY(i) <= 55) assert.strictEqual(snow.getX(i), 0, `low snow at vertex ${i}`);
    }
  } finally {
    previous.dispose();
  }
  const camera = SITE_LAYOUT.cameras.village;
  const bearing = new THREE.Vector3(...camera.target)
    .sub(new THREE.Vector3(...camera.position))
    .setY(0)
    .normalize();
  let reviewedPeaks = 0;
  for (let column = 0; column < MOUNTAIN_RIDGE_SEGMENTS; column++) {
    const crest = column * MOUNTAIN_RIDGE_ROWS + MOUNTAIN_RIDGE_ROWS - 1;
    const direction = new THREE.Vector3(
      positions.getX(crest),
      0,
      positions.getZ(crest)
    ).normalize();
    if (positions.getY(crest) <= 90 || direction.dot(bearing) < Math.cos(Math.PI / 6)) continue;
    reviewedPeaks++;
    expect(snow.getX(column * MOUNTAIN_RIDGE_ROWS + 13)).toBeGreaterThan(0.7);
  }
  expect(reviewedPeaks).toBeGreaterThan(0);
});

it('isolates the alpine finish to each far material, preserving shared snow/detail and finished woodland controls', () => {
  const far = createRidgeMaterial(0.32, 'alpine'),
    sibling = createRidgeMaterial(0.32, 'other-far'),
    near = createRidgeMaterial(0.1, 'wooded', true);
  expect(far.uniforms.uAlpineStrength.value).toBe(1);
  expect(sibling.uniforms.uAlpineStrength.value).toBe(1);
  expect(near.uniforms.uAlpineStrength.value).toBe(0);
  expect(far.uniforms.uAlpineStrength).not.toBe(sibling.uniforms.uAlpineStrength);
  const detail = far.uniforms.uDetailStrength.value,
    snow = far.uniforms.uSnowStrength.value,
    key = far.customProgramCacheKey();
  far.uniforms.uAlpineStrength.value = 0;
  expect(sibling.uniforms.uAlpineStrength.value).toBe(1);
  expect(near.uniforms.uWoodlandStrength.value).toBe(1);
  expect(far.uniforms.uDetailStrength.value).toBe(detail);
  expect(far.uniforms.uSnowStrength.value).toBe(snow);
  expect(far.customProgramCacheKey()).toBe(key);
  for (const m of [far, sibling, near]) m.dispose();
});

it('breaks long skyline chords on the high range without subdividing the valley or the foothills', () => {
  // Only the paired control splits exposed chords. The drawn range is a full grid.
  expect(MOUNTAIN_RIDGE_GEOMETRIES[0].getAttribute('position').count).toBe((512 + 1) * (30 + 1));
  const far = LEGACY_FAR_RIDGE_GEOMETRY;
  const p = far.getAttribute('position');
  const n = far.getAttribute('normal');
  const base = (MOUNTAIN_RIDGE_SEGMENTS + 1) * MOUNTAIN_RIDGE_ROWS;
  const used = new Set(far.index!.array);
  let rough = 0;
  for (let i = base; i < p.count; i++) {
    assert.ok(used.has(i), 'isolated crest vertex');
    assert.ok(p.getY(i) > 34);
    assert.ok(n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i) < 0, 'outward face');
    const angle = Math.atan2(p.getZ(i), p.getX(i));
    const column =
      THREE.MathUtils.euclideanModulo(angle / (2 * Math.PI), 1) * MOUNTAIN_RIDGE_SEGMENTS;
    const left = (Math.floor(column) + 1) * MOUNTAIN_RIDGE_ROWS - 1;
    const line = THREE.MathUtils.lerp(p.getY(left), p.getY(left + MOUNTAIN_RIDGE_ROWS), column % 1);
    if (Math.abs(p.getY(i) - line) > 0.4) rough++;
  }
  expect(rough).toBeGreaterThan(180);
  expect(p.count - base).toBeLessThanOrEqual(MOUNTAIN_RIDGE_SEGMENTS);
  for (const hill of MOUNTAIN_RIDGE_GEOMETRIES.slice(1))
    expect(hill.getAttribute('position').count % (MOUNTAIN_RIDGE_SEGMENTS + 1)).toBe(0);
});

it('gives actual steep snowy faces a mineral substrate while retaining snow potential, summit caps and filtered metre relief', () => {
  const far = LEGACY_FAR_RIDGE_GEOMETRY,
    position = far.getAttribute('position'),
    normal = far.getAttribute('normal'),
    snow = far.getAttribute('ridgeSnow');
  let steepSnowy = 0;
  for (let i = 0; i < position.count; i++)
    if (
      position.getY(i) > 55 &&
      normal.getY(i) < Math.cos((55 * Math.PI) / 180) &&
      snow.getX(i) > 0.7
    )
      steepSnowy++;
  expect(steepSnowy).toBeGreaterThan(100);
  expect(RIDGE_ALPINE_PROFILE.steepSnow).toBeLessThan(0.2);
  expect(RIDGE_ALPINE_PROFILE.shoulderSnow).toBeGreaterThan(0.8);
  expect(RIDGE_ALPINE_PROFILE.reliefMetres / 10).toBeLessThan(0.06);
  expect(RIDGE_ALPINE_PROFILE.mineralShade[0]).toBeGreaterThan(0.5);
  expect(RIDGE_ALPINE_PROFILE.mineralShade[1]).toBeLessThan(1.3);
  const material = createRidgeMaterial(0.32, 'real-alpine');
  const branch = material.fragmentShader
    .split('} else if (uWorldAnchored < 0.5')[1]
    .split('} else {')[0];
  expect(branch).toContain('vec3 mineral = vRidgeColor * mix(');
  expect(branch).toContain('mix(lowSlope, mineral, max(rock, substrate))');
  expect(branch).toContain('smoothstep(0.35, 0.72, max(0.0, normal.y))');
  expect(branch).toContain('snowPotential * max(accumulation, summit)');
  expect(branch).toContain('max(length(dFdx(p)), length(dFdy(p)))');
  expect(branch).toContain('fineVisibility');
  expect(branch).toContain('(p.x + drift) * 0.065, p.y * 0.065');
  expect(branch).toContain('(veins - 0.5) * 0.08) * 0.40');
  expect(material.fragmentShader).toContain('smoothstep(0.0, 0.20, uSunDirection.y)');
  expect(material.fragmentShader).toContain(
    'mix(ndl, max(0.0, dot(normal, uSunDirection)), alpineSun)'
  );
  material.dispose();
});

it('carves broad peak-rooted basins inside the original envelope with exact skyline, topology and altitude-based snow', () => {
  const original = createMountainRidgeGeometry({ ...FAR_MOUNTAIN_SPEC, alpineReliefMetres: 0 }),
    sculpted = LEGACY_FAR_RIDGE_GEOMETRY,
    before = original.getAttribute('position'),
    after = sculpted.getAttribute('position'),
    snow = sculpted.getAttribute('ridgeSnow');
  try {
    expect(after.count).toBe(before.count);
    assert.deepStrictEqual(sculpted.index!.array, original.index!.array);
    for (const attribute of ['color', 'ridgeHeight'])
      assert.deepStrictEqual(
        sculpted.getAttribute(attribute).array,
        original.getAttribute(attribute).array,
        attribute
      );
    let changed = 0,
      greatestCarve = 0;
    for (let column = 0; column <= MOUNTAIN_RIDGE_SEGMENTS; column++) {
      const start = column * MOUNTAIN_RIDGE_ROWS;
      const oldRadii = Array.from({ length: MOUNTAIN_RIDGE_ROWS }, (_, row) =>
        Math.hypot(before.getX(start + row), before.getZ(start + row))
      );
      const inner = Math.min(...oldRadii) - 0.0001;
      const outer = Math.max(...oldRadii) + 0.0001;
      let previousHeight = -Infinity,
        previousRadius = -Infinity;
      for (let row = 0; row < MOUNTAIN_RIDGE_ROWS; row++) {
        const i = start + row,
          height = after.getY(i),
          carve = before.getY(i) - height;
        const radius = Math.hypot(after.getX(i), after.getZ(i));
        const at = `column ${column}, row ${row}`;
        assert.ok(radius >= inner, `${at}: radius ${radius} below ${inner}`);
        assert.ok(radius <= outer, `${at}: radius ${radius} above ${outer}`);
        if (height >= 0) assert.ok(radius > previousRadius, `${at}: radius did not increase`);
        assert.ok(carve >= 0, `${at}: negative carve ${carve}`);
        assert.ok(carve <= 30.0001, `${at}: excessive carve ${carve}`);
        if (row === 0 || row === MOUNTAIN_RIDGE_ROWS - 1)
          assert.strictEqual(height, before.getY(i), at);
        if (height >= 0) assert.ok(height > previousHeight, `${at}: height did not increase`);
        if (row > 0) {
          const expectedSnow = THREE.MathUtils.clamp(
            (height -
              (FAR_MOUNTAIN_SPEC.baseY +
                FAR_MOUNTAIN_SPEC.maxHeight * FAR_MOUNTAIN_SPEC.snowLine)) /
              12 +
              0.5,
            0,
            1
          );
          expect(snow.getX(i)).toBeCloseTo(expectedSnow, 5);
        }
        if (height < 55) assert.strictEqual(snow.getX(i), 0, at);
        if (carve > 0.1) changed++;
        greatestCarve = Math.max(greatestCarve, carve);
        previousHeight = height;
        previousRadius = radius;
      }
    }
    expect(changed).toBeGreaterThan(500);
    expect(greatestCarve).toBeGreaterThan(12);
    expect(sculpted.getAttribute('normal').array).not.toEqual(
      original.getAttribute('normal').array
    );
    expect(sculpted.getAttribute('ridgeSnow').array).not.toEqual(
      original.getAttribute('ridgeSnow').array
    );
  } finally {
    original.dispose();
  }
});

describe('procedural moon at display size', () => {
  it('keeps the maria and craters soft enough not to read as blotches', async () => {
    // At 18:30 the 70 px disc read as a face: dark maria at 0.72 of the way to
    // a lowland 0.44x the highland, and four craters weighted 0.28.
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('src/components/environment/OptimizedSkySystem.tsx', 'utf8');
    const shader = source.slice(source.indexOf('const moonFragmentShader'));
    const vec = (name: string) =>
      shader
        .match(new RegExp(`vec3 ${name} = vec3\\(([^)]*)\\)`))![1]
        .split(',')
        .map(Number);
    const luminance = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const mariaMix = Number(shader.match(/mix\(highland, lowland, maria \* ([0-9.]+)\)/)![1]);
    const craterWeight = Number(shader.match(/craters \* ([0-9.]+);/)![1]);
    const darkest =
      luminance(vec('highland')) +
      (luminance(vec('lowland')) - luminance(vec('highland'))) * mariaMix;
    expect(darkest / luminance(vec('highland'))).toBeGreaterThan(0.72);
    expect(craterWeight).toBeLessThanOrEqual(0.14);
    expect(source).toContain("'millos-procedural-moon-v2'");
  });
});

// village (0,130)-(2560,640), final-med-12: the backdrop hill is one dark-green
// gradient. The woodland albedo spans 0.047-0.067 linear red, a 1.3x range that
// aerial haze flattens to nothing at 150-300 m. Gentle slopes are farmed in a
// mill's hinterland: hedged parcels of pasture and hay with field trees.
const linearLuminance = ([r, g, b]: readonly number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
it('owns a bounded irregular parcel finish privately on each anchored hill', () => {
  const { parcelCraft, cell, hedgeMetres } = RIDGE_FIELD_PROFILE;
  expect(parcelCraft.cell.every((value, i) => value > 25 && value < cell[i])).toBe(true);
  expect(parcelCraft.hedgeMetres).toBeGreaterThan(0.3);
  expect(parcelCraft.hedgeMetres).toBeLessThan(hedgeMetres);
  expect(parcelCraft.jitter).toBeGreaterThanOrEqual(0.45);
  expect(parcelCraft.jitter).toBeLessThan(0.8);
  // Two in-stencil sites must beat every outside site even at maximal offsets.
  // Working if moving across a lattice edge never loses a valid nearest owner.
  expect((0.5 + parcelCraft.jitter / 2) * Math.hypot(...parcelCraft.cell)).toBeLessThan(
    (1.5 - parcelCraft.jitter / 2) * Math.min(...parcelCraft.cell)
  );
  expect(parcelCraft.woodlandMarginMetres).toBeLessThan(Math.min(...parcelCraft.cell) / 3);
  const [near, mid, far] = [
    createRidgeMaterial(0.1, 'near-parcels', true),
    createRidgeMaterial(0.2, 'mid-parcels', true),
    createRidgeMaterial(0.32, 'far-parcels'),
  ];
  try {
    expect(near.uniforms.uParcelCraftStrength.value).toBe(1);
    expect(mid.uniforms.uParcelCraftStrength.value).toBe(1);
    expect(far.uniforms.uParcelCraftStrength.value).toBe(0);
    expect(near.uniforms.uParcelCraftStrength).not.toBe(mid.uniforms.uParcelCraftStrength);
    near.uniforms.uParcelCraftStrength.value = 0;
    expect(mid.uniforms.uParcelCraftStrength.value).toBe(1);
    expect(near.uniforms.uWoodlandStrength.value).toBe(1);
    expect(near.uniforms.uDetailStrength).toBe(mid.uniforms.uDetailStrength);
    const partition = near.fragmentShader
      .split('if (uParcelCraftStrength > 0.5)')[1]
      .split('float edgeAa')[0];
    expect(partition).toContain('for (int x = -1; x <= 1; x++)');
    expect(partition).toContain('for (int z = -1; z <= 1; z++)');
    expect(partition).toContain('runnerUp - nearest');
    expect(partition).toContain('length(secondSite - firstSite)');
    expect(partition).not.toContain('texture(');
    expect(near.fragmentShader).toContain('fwidth(edge)');
    // maps2-final / runtime-triage-20261106: hard cell edges and dark seams.
    // Neighbouring crops blend across a bent boundary that the hedge follows,
    // hedge relief is a few centimetres, and contrast fades with distance.
    const craft = near.fragmentShader.split('if (uParcelCraftStrength > 0.5)')[1];
    expect(craft).toContain('neighbourId = id;');
    expect(craft).toContain('hedgeLine = abs(boundary);');
    expect(near.fragmentShader).toContain('hedgeWidth + edgeAa, hedgeLine)');
    expect(near.fragmentShader).toContain('hayShare = mix(hayShare,');
    expect(parcelCraft.blendMetres).toBeGreaterThan(parcelCraft.hedgeMetres * 4);
    expect(parcelCraft.blendMetres + parcelCraft.boundaryWarp).toBeLessThan(
      parcelCraft.woodlandMarginMetres
    );
    expect(parcelCraft.hedgeReliefMetres).toBeLessThan(parcelCraft.hedgeMetres / 4);
    expect(parcelCraft.contrastFarKeep).toBeGreaterThan(0.3);
  } finally {
    near.dispose();
    mid.dispose();
    far.dispose();
  }
});

it('parcels the gentle foothill slopes into hedged fields brighter than the woodland', () => {
  const { cell, hedgeMetres, pasture, hay, woodland } = RIDGE_FIELD_PROFILE;
  expect(cell[0]).toBeGreaterThanOrEqual(30);
  expect(cell[1]).toBeLessThanOrEqual(90);
  expect(hedgeMetres).toBeLessThan(Math.min(...cell) * 0.06);
  expect(linearLuminance(pasture)).toBeGreaterThan(linearLuminance(woodland) * 1.5);
  expect(linearLuminance(hay)).toBeGreaterThan(linearLuminance(pasture) * 1.1);
  const near = createRidgeMaterial(0.1, 'near', true);
  const branch = near.fragmentShader.slice(
    near.fragmentShader.indexOf('if (uWorldAnchored > 0.5 && uWoodlandStrength > 0.5)'),
    near.fragmentShader.indexOf('} else if (uWorldAnchored < 0.5 && uAlpineStrength > 0.5)')
  );
  expect(branch).toContain(`vec2(${cell[0].toFixed(1)}, ${cell[1].toFixed(1)})`);
  expect(branch).toContain('hedge');
  expect(branch).toContain('fwidth(edge)');
  expect(near.customProgramCacheKey()).toBe('millos-ridge-aerial-geology-v38');
  near.dispose();
});

// overview (0,290)-(780,450), final-med-12: the far range carried lit geology
// down to a dead-straight line at world y 56-59 and one flat blue-grey slab
// below it. The substrate switched from vegetation to mineral on vRidgeSnow's
// 0.05-0.30 ramp - 3 m of altitude at 12 m per unit - a fixed-height cut seen
// at constant distance on a camera-locked ring, with near-uniform vegetation
// albedo under it. The switch must be broken across many metres and the lower
// band must carry its own variation.
it('breaks the far range substrate across a wide noisy altitude band with varied lower slopes', () => {
  const { substrateRamp, substrateBreak, lowland, outcrop } = RIDGE_ALPINE_PROFILE;
  const metresPerSnowUnit = 12;
  const band = (substrateRamp[1] - substrateRamp[0] + substrateBreak) * metresPerSnowUnit;
  expect(band).toBeGreaterThanOrEqual(12);
  expect(substrateBreak / 2).toBeGreaterThan(substrateRamp[0]);
  expect(linearLuminance(lowland[1])).toBeGreaterThan(linearLuminance(lowland[0]) * 1.6);
  expect(outcrop[0]).toBeLessThan(outcrop[1]);
  const material = createRidgeMaterial(0.32, 'alpine-lowland');
  const branch = material.fragmentShader
    .split('} else if (uWorldAnchored < 0.5')[1]
    .split('} else {')[0];
  expect(branch).not.toContain('smoothstep(0.05, 0.30, vRidgeSnow)');
  // The visible line in the after-capture was the SNOW edge: a 3.6 m ramp on
  // the clamped vertex attribute at y 65-69. It needs the unclamped altitude
  // and a break of tens of metres, like a real snow line.
  expect(RIDGE_ALPINE_PROFILE.snowBreakMetres).toBeGreaterThanOrEqual(10);
  expect(material.uniforms.uSnowDatum.value).toBeCloseTo(
    FAR_MOUNTAIN_SPEC.baseY + FAR_MOUNTAIN_SPEC.maxHeight * FAR_MOUNTAIN_SPEC.snowLine,
    6
  );
  expect(branch).toContain('(p.y - uSnowDatum) / 12.0 + 0.5');
  expect(branch).toContain('snowAltitude + snowBreak');
  expect(branch).toContain('float outcrop =');
  expect(branch).toContain('float scrub =');
  material.dispose();
});

// village (0,120)-(2560,640), final-med-12: the patchwork stopped at hard
// horizontal seams against plain hill bands, and about 12 dark 40x15 px
// ellipses sat inside the fields. Each of the 17 terrace rows carries a
// near-constant slope, so a narrow normal.y gate (0.82-0.93) flipped along
// whole rows. The ellipses were the field trees: a flat 3.8 m disc of hedge
// tone on a slope seen at a grazing angle is a foreshortened hole, not a tree.
it('breaks the farmed/wooded edge across terrace rows and draws no isolated field discs', () => {
  const { slopeGate, edgeBreak, copse } = RIDGE_FIELD_PROFILE;
  expect(slopeGate[1] - slopeGate[0]).toBeGreaterThanOrEqual(0.15);
  expect(edgeBreak).toBeGreaterThanOrEqual(0.06);
  expect(copse[0]).toBeLessThan(copse[1]);
  expect('treeRadius' in RIDGE_FIELD_PROFILE).toBe(false);
  const near = createRidgeMaterial(0.1, 'near-fields', true);
  const branch = near.fragmentShader.slice(
    near.fragmentShader.indexOf('if (uWorldAnchored > 0.5 && uWoodlandStrength > 0.5)'),
    near.fragmentShader.indexOf('} else if (uWorldAnchored < 0.5 && uAlpineStrength > 0.5)')
  );
  expect(branch).not.toContain('smoothstep(0.82, 0.93, abs(normal.y))');
  expect(branch).toContain('abs(normal.y) + woodEdge');
  expect(branch).toContain('float copse =');
  expect(branch).not.toContain('treeDistance');
  // After the first pass (art3land-after-med12, village (0,300)-(1060,425)) the
  // ruled band was still there: every terrace row is gentler than normal.y
  // 0.88, so it was never the slope gate but a wholly wooded parcel, unhedged,
  // whose rotated grid edge lies near-horizontal on screen. Woods in a wooded
  // parcel now draw back from its boundary into ragged stands.
  expect(branch).not.toContain('* step(0.4, parcelUse)');
  expect(branch).toContain('float woods =');
  expect(near.customProgramCacheKey()).toBe('millos-ridge-aerial-geology-v38');
  near.dispose();
});

// overview (0,320)-(720,445), final-med-12: the far range's lower slopes stay
// one hazy blue-grey band. Two inputs were inert at that range: the lowland
// pair (1.6x luminance) survives the far ring's 0.32 aerial mix as about 1.1x,
// and the outcrops took `vRidgeColor`, whose low-row value ('#42574c' times the
// facet tint) is the vegetation's own green. The band needs albedo contrast
// that survives the haze and relief that turns faces to and from the sun.
it('gives the far lower slopes contrast that survives the aerial mix and real outcrop rock', () => {
  const { lowland, outcropAlbedo, spurMetres } = RIDGE_ALPINE_PROFILE;
  const inscatter = new THREE.Color('#b9dce7');
  const hazed = (albedo: readonly number[]) =>
    linearLuminance(albedo) * 0.68 +
    linearLuminance([inscatter.r, inscatter.g, inscatter.b]) * 0.32;
  expect(hazed(lowland[1]) / hazed(lowland[0])).toBeGreaterThan(1.22);
  const lowRow = new THREE.Color(FAR_MOUNTAIN_SPEC.colors[0]);
  expect(linearLuminance(outcropAlbedo)).toBeGreaterThan(
    linearLuminance([lowRow.r, lowRow.g, lowRow.b]) * 1.6
  );
  expect(spurMetres).toBeGreaterThanOrEqual(2);
  expect(spurMetres).toBeLessThanOrEqual(6);
  const material = createRidgeMaterial(0.32, 'alpine-spurs');
  const branch = material.fragmentShader
    .split('} else if (uWorldAnchored < 0.5')[1]
    .split('} else {')[0];
  expect(branch).toContain('float spur =');
  expect(branch).toContain(`mix(vegetation, ${glslVec3Literal(outcropAlbedo)}`);
  expect(branch).toContain('(spur - 0.5) *');
  // First pass (art3land-after-med12): the band's 25 px band-pass contrast
  // went 5.81 -> 5.87, i.e. nothing. The massifs' lower band is ROCK there
  // (vRidgeHeight carries 0.45 of the column profile, so rock is ~1 under the
  // big peaks) and the spurs were gated to vegetation. Spurs and couloirs cut
  // rock too: they must cover the whole band below the snow line.
  expect(branch).toContain('float lowBand =');
  // Second pass (art3land-after2-med12): 5.80 band-pass, still nothing. A probe
  // put the band at 540 m with lit radiance ~0.02-0.04 linear under a ~0.23
  // inscatter: a +/-28% multiply on a 0.05 albedo is ~1 level after the haze.
  // Only an albedo SPAN survives: pale scree ribs against dark forest runnels.
  expect(branch).toContain('float rib =');
  expect(branch).toContain('float runnel =');
  // Third pass (art3land-after3-med12): streaks arrived (column swing
  // 1.20 -> 1.73) but as soft vertical curtains that read as rain, not rock.
  // The 15 m veins break the 25 m spurs into crisper ribs and scree fans.
  expect(branch).toContain('float gully = spur * 0.6 + veins * 0.4;');
  expect(linearLuminance(RIDGE_ALPINE_PROFILE.ribAlbedo)).toBeGreaterThan(
    linearLuminance(lowland[0]) * 4
  );
  expect(branch).not.toContain('(1.0 - max(rock, substrate)))');
  expect(material.customProgramCacheKey()).toBe('millos-ridge-aerial-geology-v38');
  material.dispose();
});

function glslVec3Literal(value: readonly number[]): string {
  return `vec3(${value.map((v) => v.toFixed(3)).join(', ')})`;
}

// overview (0,320)-(720,440), art3land-after4-med12: the ribs, runnels and
// spurs reached the albedo but not the screen (column swing 1.20 -> 1.54). A
// probe put the band on the far ring at 540 m with uAerial 0.32 over a
// 0.03-0.05 lit radiance: the haze is ~90% of every pixel there. The far
// ring's aerial weight drops below the snow line only, on a wide ramp broken
// by the snow-line field, and stays full at the snow, the upper rock and the
// crest rows that make the horizon silhouette.
it('thins the far ring haze below the snow line only, keeping snow, upper rock and crest', () => {
  const { lowBandAerial, lowBandRamp, crestGuard } = RIDGE_ALPINE_PROFILE;
  expect(lowBandAerial).toBeGreaterThanOrEqual(0.4);
  expect(lowBandAerial).toBeLessThanOrEqual(0.75);
  // A ramp of at least 18 m (12 m per snow unit): no visible line.
  expect((lowBandRamp[1] - lowBandRamp[0]) * 12).toBeGreaterThanOrEqual(18);
  // Full haze before the snow even begins (its ramp starts at 0.35 units).
  expect(lowBandRamp[1]).toBeLessThanOrEqual(0);
  expect(crestGuard[0]).toBeLessThan(crestGuard[1]);
  const far = createRidgeMaterial(0.32, 'far-low-aerial');
  expect(far.uniforms.uRingRadius.value).toBeCloseTo(FAR_MOUNTAIN_SPEC.radius, 6);
  expect(far.uniforms.uSlopeDepth.value).toBeCloseTo(FAR_MOUNTAIN_SPEC.slopeDepth, 6);
  expect(far.uniforms.uLowAerialStrength.value).toBe(1);
  const shader = far.fragmentShader;
  expect(shader).toContain('float aerialScale = 1.0;');
  expect(shader).toContain('clamp(aerial * aerialScale * 0.80, 0.0, 1.0)');
  expect(shader).toContain('clamp(aerial * aerialScale * 1.20, 0.0, 1.0)');
  // Only the far (alpine) branch sets it: the foothills keep their haze.
  const alpine = shader.split('} else if (uWorldAnchored < 0.5')[1].split('} else {')[0];
  expect(alpine).toContain('aerialScale = mix(1.0,');
  expect(far.customProgramCacheKey()).toBe('millos-ridge-aerial-geology-v38');
  far.dispose();
});

// village, final3-med-19 against base-med-19 (the one scene the baseline won):
// large straight-edged red and purple facets across the dark hill. They are
// the hay and pasture parcels: the two differ mostly in red (0.122 / 0.080
// linear), and under the night key ('#39527a') and a warm twilight inscatter
// that red step survives as a hue step between cells while the hedges vanish.
// 18:30 shows the same, purple. Toward night the parcels keep one hue and a
// compressed luminance step; dawn (0.5 daylight) and rain noon keep full day.
it('draws the hill fields at one hue and a compressed tone toward night', () => {
  const { nightVariation, nightTone, fieldDaylight, fieldTone } = RIDGE_FIELD_PROFILE;
  expect(nightVariation).toBeGreaterThan(0);
  expect(nightVariation).toBeLessThanOrEqual(0.4);
  expect(fieldDaylight[0]).toBeLessThan(fieldDaylight[1]);
  expect(fieldTone[0]).toBeLessThan(fieldTone[1]);
  const daylightAt = (hour: number, weather: 'clear' | 'rain' = 'clear') =>
    sampleAtmosphere(1, hour, weather).daylight;
  const at = (hour: number, weather: 'clear' | 'rain' = 'clear') =>
    getRidgeFieldDaylight(daylightAt(hour, weather));
  const toneAt = (hour: number) => getRidgeFieldTone(daylightAt(hour));
  expect(at(12)).toBe(1);
  expect(at(6)).toBe(1);
  expect(at(12, 'rain')).toBe(1);
  // final4-med-1830 village lost to final3's patchwork: at 18:30 the hill had
  // already given up 70% of its hue and half its tonal step and went to one
  // near-black mass. Dusk keeps the fields' hue and full tone; the one-hue
  // night (which fixed the 19:00 red and purple facets) still holds by 19:00,
  // and the tonal step (patchwork and hedgerows) fades later than the hue.
  expect(at(18.5)).toBeGreaterThan(0.7);
  expect(toneAt(18.5)).toBe(1);
  expect(at(19)).toBe(0);
  // final5-med-19 village: half the tonal step kept at 19:00 brought the
  // hedgerow lines and parcel facets back as diagonal creases on the dark
  // hill. The step is gone by 19:00 (daylight 0.046), with margin both sides.
  expect(toneAt(19)).toBe(0);
  expect(RIDGE_FIELD_PROFILE.fieldTone[0]).toBeGreaterThan(daylightAt(19) + 0.01);
  expect(RIDGE_FIELD_PROFILE.fieldTone[1]).toBeLessThan(daylightAt(18.5) - 0.02);
  expect(at(22)).toBe(0);
  expect(toneAt(22)).toBe(0);
  // Compression keeps the palette's mean luminance: a darker night tone pulled
  // every parcel down 20-30% at dusk (final4 18:30 hill band 20% darker than
  // final3's).
  const lum = (c: readonly number[]) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const fieldMean = (lum(RIDGE_FIELD_PROFILE.hay) + lum(RIDGE_FIELD_PROFILE.pasture)) / 2;
  // Between the woods and the open fields, near the hill's area mean.
  expect(lum(nightTone)).toBeGreaterThan(fieldMean * 0.85);
  expect(lum(nightTone)).toBeLessThan(fieldMean);
  // Mirror of the shader's compression at full night: every parcel lands on
  // the night tone's hue, and the hay/pasture luminance step shrinks to
  // nightVariation of what it was.
  const night = (albedo: readonly number[]) => {
    const tone = lum(albedo) / lum(nightTone);
    return nightTone.map((mean) => mean + (mean * tone - mean) * nightVariation);
  };
  const [hay, pasture] = [night(RIDGE_FIELD_PROFILE.hay), night(RIDGE_FIELD_PROFILE.pasture)];
  expect(hay[0] / hay[1]).toBeCloseTo(pasture[0] / pasture[1], 6);
  expect(lum(hay) - lum(pasture)).toBeCloseTo(
    (lum(RIDGE_FIELD_PROFILE.hay) - lum(RIDGE_FIELD_PROFILE.pasture)) * nightVariation,
    9
  );
  const near = createRidgeMaterial(0.1, 'near-night', true);
  expect(near.uniforms.uFieldDaylight.value).toBe(1);
  expect(near.uniforms.uFieldTone.value).toBe(1);
  const branch = near.fragmentShader.slice(
    near.fragmentShader.indexOf('if (uWorldAnchored > 0.5 && uWoodlandStrength > 0.5)'),
    near.fragmentShader.indexOf('} else if (uWorldAnchored < 0.5 && uAlpineStrength > 0.5)')
  );
  expect(branch).toContain(`mix(${nightVariation.toFixed(2)}, 1.0, uFieldTone)`);
  expect(branch).toContain('mix(fieldMean * fieldTone, detailedAlbedo, uFieldDaylight)');
  near.dispose();
});

// village, final3-med-12 rubric and 18:30 judge: dark oval blotches on the
// fields, read as copses or cloud shadows (no cloud shadow is drawn on any
// terrain: they are the woods). At 150-450 m the 3.7 m crowns carried +/-11%
// albedo and 0.24 m of relief under the aerial mix, the outlines were a 40-50 m
// fbm threshold, and the canopy stopped on the field at full darkness.
it('draws woods as soft, coherent stands with a lighter fringe', () => {
  const {
    crownTone,
    crownReliefMetres,
    clump,
    clumpScale,
    clumpFootprint,
    rag,
    ragScale,
    standScale,
    woodsEdge,
    copse,
    strayFootprint,
    fringe,
    scrub,
    woodland,
  } = RIDGE_FIELD_PROFILE;
  // final4-med-06, low-12 and med-12 village ("noisy, blotchy", "hard
  // camouflage mottling"): at 0.5-1.5 m/px the 6 m and 2.4 m clump noise
  // resolved at +/-16%, the crowns swung 0.74-1.24, a 9 m rag wobbled every
  // outline and stray trees speckled the fringe. Clumps are now broad and
  // faint, crowns +/-12%, outlines wander slowly on wide ramps, stands are
  // larger, and strays only exist where single trees resolve. final5 low-12
  // and med-12 still read faintly as camouflage: crowns +/-9%, clumps +/-5%,
  // and stand edges and copse outlines ramp wider.
  expect(crownTone[1] / 2 / (crownTone[0] + crownTone[1] / 2)).toBeLessThanOrEqual(0.09);
  expect(crownReliefMetres).toBeGreaterThan(0.24);
  expect(clump).toBeLessThanOrEqual(0.05);
  expect(Math.max(...clumpScale)).toBeLessThanOrEqual(0.16);
  expect(clumpFootprint[0]).toBeLessThanOrEqual(1.0);
  expect(rag).toBeLessThanOrEqual(0.06);
  expect(ragScale).toBeLessThanOrEqual(0.06);
  expect(Math.max(...standScale)).toBeLessThanOrEqual(0.02);
  expect(woodsEdge[1] - woodsEdge[0]).toBeGreaterThanOrEqual(0.18);
  expect(copse[1] - copse[0]).toBeGreaterThanOrEqual(0.1);
  expect(strayFootprint[1]).toBeLessThanOrEqual(1.2);
  expect(fringe).toBeGreaterThan(0.03);
  expect(linearLuminance(scrub)).toBeGreaterThan(linearLuminance(woodland) * 1.3);
  const near = createRidgeMaterial(0.1, 'near-woods', true);
  const branch = near.fragmentShader.slice(
    near.fragmentShader.indexOf('if (uWorldAnchored > 0.5 && uWoodlandStrength > 0.5)'),
    near.fragmentShader.indexOf('} else if (uWorldAnchored < 0.5 && uAlpineStrength > 0.5)')
  );
  expect(branch).toContain('float clump =');
  expect(branch).toContain('float rag =');
  expect(branch).toContain('float fringe =');
  expect(branch).toContain('float strays =');
  expect(branch).toContain(`p.xz * ${ragScale.toFixed(3)}`);
  expect(branch).toContain(`p.xz * ${standScale[0].toFixed(3)}`);
  expect(branch).toContain(`p.xz * ${standScale[1].toFixed(3)}`);
  expect(branch).toContain(glslVec3Literal(scrub));
  expect(near.customProgramCacheKey()).toBe('millos-ridge-aerial-geology-v38');
  near.dispose();
});

// farm and village, final3-med-rain: a hard-edged pale arc cut across the
// mountains, which read translucent above it, with a dark ellipse floating at
// their base. Under rain cloud the far ring's lower band kept its clear-air
// thinning (0.766 x 0.55 = 0.42) while the mid foothills in front of it went
// to 0.53: nearer hills hazier than the range behind them - a fog band with an
// arced top - and near-ring hilltops at 0.28 standing dark on it. The far
// thinning now fades with the same cloudiness ramp, and the foothills take
// their haze from distance, so neither inversion can occur.
it('keeps rain haze ordered by distance from the near crest to the far lower slopes', () => {
  expect(getRidgeClearAir(0.2)).toBe(1);
  expect(getRidgeClearAir(0.9)).toBe(0);
  for (const cloudCoverage of [0.2, 0.52, 0.74, 0.9]) {
    const near = getRidgeAerialWeight(0.1, cloudCoverage);
    const mid = getRidgeAerialWeight(0.2, cloudCoverage);
    const far = getRidgeAerialWeight(0.32, cloudCoverage);
    const farLowBand =
      far * (1 + (RIDGE_ALPINE_PROFILE.lowBandAerial - 1) * getRidgeClearAir(cloudCoverage));
    // No foothill fragment, however far, is hazier than the range's lower
    // band under cloud; in clear air the farthest meet the range's own weight
    // at its distance (farm camera: a mid-ring crest at 631 m stood dark
    // above a far-ring valley at 572 m).
    const ceiling = getAnchoredRidgeAerial(1e6, near, mid, far);
    if (cloudCoverage > 0.5) expect(farLowBand).toBeGreaterThanOrEqual(ceiling - 1e-9);
    expect(getAnchoredRidgeAerial(545, near, mid, far)).toBeGreaterThan(far * 0.9);
    // The function is continuous and rises with distance.
    const [d0, d1] = RIDGE_ANCHORED_AERIAL.distances;
    expect(getAnchoredRidgeAerial(d0, near, mid)).toBeCloseTo(near, 9);
    expect(getAnchoredRidgeAerial(d1, near, mid)).toBeCloseTo(mid, 9);
    expect(getAnchoredRidgeAerial(d0 + 1, near, mid)).toBeGreaterThan(
      getAnchoredRidgeAerial(d0, near, mid)
    );
  }
  // Measured from the village camera (r4-land probe, columns x 600 and 1800):
  // the near crest at 265 / 351 m stands in front of the mid ring at 329 / 404 m.
  for (const [crest, behind] of [
    [265, 329],
    [351, 404],
  ]) {
    const step = getAnchoredRidgeAerial(behind, 0.1, 0.2) - getAnchoredRidgeAerial(crest, 0.1, 0.2);
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(0.05);
  }
  // final4-med-12 farm, overview, water, shipping, tank-farm: from every camera
  // but the village the foothills stand 450-650 m off, where the run reached
  // the far ring's FULL weight (0.32) while the range's own lower slopes behind
  // them sit at 0.32 x lowBandAerial in clear air: the foothills hazed over the
  // mountains and read as one flat blue-grey backdrop band. In clear air no
  // foothill fragment is hazier than the far lower band; under cloud the band
  // thickens back to the far weight and the rain ordering above still holds.
  const clear = sampleAtmosphere(1, 12, 'clear').cloudCoverage;
  const clearAir = getRidgeClearAir(clear);
  expect(clearAir).toBe(1);
  const [nearClear, midClear, farClear] = [0.1, 0.2, 0.32].map((weight) =>
    getRidgeAerialWeight(weight, clear)
  );
  const farLowBandClear = farClear * RIDGE_ALPINE_PROFILE.lowBandAerial;
  for (const distance of [450, 545, 631, 900]) {
    expect(
      getAnchoredRidgeAerial(distance, nearClear, midClear, farClear, clearAir)
    ).toBeLessThanOrEqual(farLowBandClear + 1e-9);
  }
  // Under rain cloud the far lower band is the full far weight again.
  const rainCover = sampleAtmosphere(1, 12, 'rain').cloudCoverage;
  const rainFar = getRidgeAerialWeight(0.32, rainCover);
  expect(
    getAnchoredRidgeAerial(
      1e6,
      getRidgeAerialWeight(0.1, rainCover),
      getRidgeAerialWeight(0.2, rainCover),
      rainFar,
      getRidgeClearAir(rainCover)
    )
  ).toBeCloseTo(rainFar, 9);
  const far = createRidgeMaterial(0.32, 'far-rain');
  const near = createRidgeMaterial(0.1, 'near-rain', true);
  expect(near.fragmentShader).toContain(
    `min(uAnchoredAerial.z * mix(${RIDGE_ALPINE_PROFILE.lowBandAerial.toFixed(2)}, 1.0, 1.0 - uClearAir),`
  );
  expect(far.uniforms.uClearAir.value).toBe(1);
  expect(near.uniforms.uAnchoredAerial).toBe(RIDGE_ANCHORED_AERIAL_SPAN);
  expect(near.uniforms.uDistanceAerialStrength.value).toBe(1);
  const alpine = far.fragmentShader
    .split('} else if (uWorldAnchored < 0.5')[1]
    .split('} else {')[0];
  expect(alpine).toContain('uLowAerialStrength * uClearAir');
  far.dispose();
  near.dispose();
});

// final5-med-22 farm, x 300-475 y 160-180: a dark lens on the far range's low
// left shoulder. The far ring is centred on the camera; the fixed foothill
// rings are not, so from the farm camera the far side of the mid ring stands
// 616-662 m out, behind the far range's 573 m crest, and its crest rows rise
// over a 35 m shoulder there. The lens was a HAZE inversion: those rows took
// the foothill cap (the far lower band, 0.32 x 0.55 in clear air) while the
// shoulder's crest rows in front of them keep the far ring's full 0.32, so the
// farther hill read about half as bright as the nearer range at 22:00.
//
// Round 6 sank every anchored vertex past the crest below the far foot
// instead. From the overview camera the mid ring's crest behind the silos
// stands 569-592 m out, just past the same crest, and it is NOT a lens: it
// continues the hill in front of the crest. Sinking it cut a pale hole behind
// the silo tops at 06:00 and a staircase silhouette at 19:00 (final6-med-06,
// final6-med-19 overview). No vertex moves now; past the crest the foothills
// take at least the far range's full haze, ramped so the overview hill line
// barely changes.
it('hazes fixed foothills behind the far crest like the range in front, without moving them', () => {
  // Measured against the legacy wall (the `atmRange` control): the alpine
  // range is taller and deeper, so no foothill stands over its skyline.
  const [, mid, near] = MOUNTAIN_RIDGE_GEOMETRIES;
  const far = LEGACY_FAR_RIDGE_GEOMETRY;
  const crest = FAR_MOUNTAIN_SPEC.radius + FAR_MOUNTAIN_SPEC.slopeDepth;
  const [rampStart, rampEnd] = RIDGE_BEHIND_RANGE_HAZE.ramp;
  // Nothing in front of the crest changes, and the ramp is soft.
  expect(getRidgeBehindRangeHaze(crest)).toBe(0);
  expect(getRidgeBehindRangeHaze(crest + rampStart)).toBe(0);
  expect(getRidgeBehindRangeHaze(crest + rampEnd)).toBe(1);
  expect(rampEnd - rampStart).toBeGreaterThanOrEqual(25);
  const clear = sampleAtmosphere(1, 12, 'clear').cloudCoverage;
  const clearAir = getRidgeClearAir(clear);
  const [nearW, midW, farW] = [0.1, 0.2, 0.32].map((w) => getRidgeAerialWeight(w, clear));
  const haze = (ground: number, distance: number) =>
    getRidgeBehindRangeAerial(
      ground,
      getAnchoredRidgeAerial(distance, nearW, midW, farW, clearAir),
      farW
    );
  const bins = MOUNTAIN_RIDGE_SEGMENTS;
  const binOf = (x: number, z: number) =>
    Math.round(((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * bins) % bins;
  const farPosition = far.getAttribute('position');
  const farHeights: Array<Array<[number, number]>> = Array.from({ length: bins }, () => []);
  for (let i = 0; i < farPosition.count; i++) {
    const x = farPosition.getX(i);
    const z = farPosition.getZ(i);
    farHeights[binOf(x, z)].push([Math.hypot(x, z), farPosition.getY(i)]);
  }
  // Foothill vertices standing over the far skyline, beyond the far crest.
  const overSkyline = (camera: readonly number[]) => {
    const skyline = farHeights.map((column) =>
      Math.max(...column.map(([r, h]) => Math.atan2(h - camera[1], r)))
    );
    const found: Array<{ ground: number; distance: number }> = [];
    for (const ring of [mid, near]) {
      const position = ring.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        const dx = position.getX(i) - camera[0];
        const dz = position.getZ(i) - camera[2];
        const ground = Math.hypot(dx, dz);
        if (ground <= crest) continue;
        const dy = position.getY(i) - camera[1];
        if (Math.atan2(dy, ground) > skyline[binOf(dx, dz)]) {
          found.push({ ground, distance: Math.hypot(ground, dy) });
        }
      }
    }
    return found;
  };
  // The farm lens: well past the crest, and before this fix about half the
  // far range's haze.
  // 2026-12-11: the wood canopy (hillCountry.ts) lifts a few mid-ring crest
  // vertices between the crest and the ramp's end over this legacy skyline.
  // That pairing (ridge shader with the legacy wall, `atmCountry` and
  // `atmRange` both 0) is a control only; the drawn hills take the fog's haze.
  // With the mid crest lowered (midRingHeightScale) the farm camera may find
  // no lens at all; any it finds still takes the range's haze.
  const lens = overSkyline(SITE_LAYOUT.cameras.farm.position).filter(
    ({ ground }) => ground > crest + rampEnd - 5
  );
  for (const { ground, distance } of lens) {
    expect(getAnchoredRidgeAerial(distance, nearW, midW, farW, clearAir)).toBeLessThan(farW * 0.6);
    expect(haze(ground, distance)).toBeGreaterThan(farW * 0.97);
  }
  // Every site camera: a foothill standing over the far range past the ramp
  // is never less hazy than the range in front of it.
  for (const pose of Object.values(SITE_LAYOUT.cameras) as Array<{ position?: number[] }>) {
    if (!pose.position) continue;
    for (const { ground, distance } of overSkyline(pose.position)) {
      if (ground >= crest + rampEnd) expect(haze(ground, distance)).toBeGreaterThan(farW * 0.97);
    }
  }
  // The overview hill behind the silos stays in place and nearly unchanged.
  // (Since the mid crest came down, 2026-12-11, little of it stands over the
  // legacy skyline from the overview; what does keeps its haze.)
  const overview = overSkyline(SITE_LAYOUT.cameras.overview.position);
  const shift = overview
    .filter(({ ground }) => ground < crest + 20)
    .map(
      ({ ground, distance }) =>
        haze(ground, distance) - getAnchoredRidgeAerial(distance, nearW, midW, farW, clearAir)
    );
  expect(Math.max(0, ...shift)).toBeLessThan(0.03);
  // The shader places every vertex where the geometry puts it.
  const material = createRidgeMaterial(0.2, 'mid-behind', true);
  expect(material.vertexShader).toContain('modelViewMatrix * vec4(position, 1.0)');
  expect(material.vertexShader).not.toContain('placed');
  expect(material.vertexShader).toContain('vRidgeGroundDistance');
  expect(material.fragmentShader).toContain('max(anchoredAerial, uAnchoredAerial.z)');
  expect(material.fragmentShader).toContain(
    `uRingRadius + uSlopeDepth + ${rampEnd.toFixed(1)}, vRidgeGroundDistance)`
  );
  material.dispose();
});

describe('8-bit sky output', () => {
  it('dithers the dome only under DITHERING, after the colour-space encode', () => {
    const encode = OPTIMIZED_SKY_FRAGMENT_SHADER.indexOf('#include <colorspace_fragment>');
    const dither = OPTIMIZED_SKY_FRAGMENT_SHADER.indexOf('#ifdef DITHERING');
    expect(encode).toBeGreaterThan(0);
    // The offset lands where the canvas rounds: encoded values, not linear.
    expect(dither).toBeGreaterThan(encode);
    // +-0.5 LSB, the same amplitude as three's <dithering_fragment>.
    expect(OPTIMIZED_SKY_FRAGMENT_SHADER).toMatch(
      /vec3\(\s*0\.25,\s*-0\.25,\s*0\.25\s*\)\s*\/\s*255\.0/
    );
  });

  it('declares the ridge dithering helper before the direct-canvas pass calls it', () => {
    const material = createRidgeMaterial(0.32, 'ridge-output-dither');
    try {
      const shader = material.fragmentShader;
      const common = shader.indexOf('#include <common>');
      const helper = shader.indexOf('#include <dithering_pars_fragment>');
      const encode = shader.indexOf('#include <colorspace_fragment>');
      expect(common).toBeGreaterThanOrEqual(0);
      expect(helper).toBeGreaterThan(common);
      expect(helper).toBeLessThan(shader.indexOf('void main()'));
      expect(encode).toBeGreaterThan(helper);
      expect(shader.indexOf('#include <dithering_fragment>')).toBeGreaterThan(encode);
    } finally {
      material.dispose();
    }
  });

  it('keeps the disc scene-referred above the display ceiling, brightest at noon', () => {
    // Below 1 the disc cannot out-shine the additive glare it sits in.
    expect(SUN_CORE_RADIANCE.golden).toBeGreaterThan(1);
    expect(SUN_CORE_RADIANCE.noon).toBeGreaterThan(SUN_CORE_RADIANCE.golden);
  });
});

describe('hill fields and the hill foot', () => {
  it("blends the near hill's foot to the site's own edge grass", () => {
    expect(HILL_FOOT_GRASS_HEX).toBe(GRASS_PALETTE.meadow);
  });

  it('keeps every crop warm: no field with blue over red', () => {
    // Mauve, maroon and slate cells were the blind read's palette complaint.
    for (const crop of [
      RIDGE_FIELD_PROFILE.pasture,
      RIDGE_FIELD_PROFILE.hay,
      ATM_HILL_PROFILE.stubble,
      ATM_HILL_PROFILE.plough,
      ATM_HILL_PROFILE.olive,
    ]) {
      expect(crop[2]).toBeLessThan(crop[0] * 0.6);
    }
    // Field contrast fades up the slope, and the jitter is below the old 0.18.
    expect(ATM_HILL_PROFILE.crestContrast[2]).toBeLessThanOrEqual(0.25);
    expect(ATM_HILL_PROFILE.parcelJitter).toBeLessThan(
      RIDGE_FIELD_PROFILE.parcelCraft.parcelJitter
    );
  });
});

describe('second pass backdrop (2026-12-11)', () => {
  it('shapes the dusk and night dome through their own terms', () => {
    expect(OPTIMIZED_SKY_FRAGMENT_SHADER).toContain('uniform float uAtmDusk;');
    expect(OPTIMIZED_SKY_FRAGMENT_SHADER).toContain('uniform float uAtmNightSky;');
    expect(OPTIMIZED_SKY_FRAGMENT_SHADER).toContain('clouds.rgb *= atmCloudWarm;');
  });

  it('lowers the mid crest everywhere but behind the castle', () => {
    const [x, , z] = SITE_LAYOUT.landmarks.castle.position;
    expect(midRingHeightScale(Math.atan2(z, x))).toBe(1);
    expect(midRingHeightScale(Math.atan2(z, x) + Math.PI)).toBeCloseTo(48 / 72, 6);
  });

  it('lights a few dozen farmsteads on open hill ground', () => {
    const lights = createFarmLightGeometry().getAttribute('position');
    expect(lights.count).toBeGreaterThan(20);
    expect(lights.count).toBeLessThan(120);
  });

  it('draws a clear layer only while something of it shows', () => {
    const stars = new THREE.PointsMaterial({ transparent: true, opacity: 0 });
    for (const [opacity, drawn] of [
      [0, false],
      [0.4, true],
      [1e-5, false],
    ] as const) {
      showLayer(stars, opacity);
      expect([stars.opacity, stars.visible]).toEqual([opacity, drawn]);
    }
  });
});
