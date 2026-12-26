import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import * as surfaces from './machineSurfaces';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { setVisualTerm, visualTerm } from '../../runtime/visualTerms';
import { SUN_KEY_NOON } from '../../simulation/atmosphere';
import { LOW_SUN_KEY_GAIN_APPLIED, keyLightColour, lowSunKeyGain } from '../environment/keyLight';

const { MACHINE_MATERIALS } = surfaces;

/** Run a material's injection over three's real standard shader source. */
function compile(material: THREE.Material) {
  const shader = {
    uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms),
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  };
  material.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    null as unknown as THREE.WebGLRenderer
  );
  return shader;
}

describe('galvanised silo skin (final-med-12: matte pale-cyan paint, no form shading)', () => {
  it('is a neutral silver, not a blue-green F0 that multiplies the sky', () => {
    const c = MACHINE_MATERIALS.silo.color;
    const max = Math.max(c.r, c.g, c.b);
    const min = Math.min(c.r, c.g, c.b);
    expect((max - min) / max).toBeLessThan(0.15);
  });

  it('trades metalness for a diffuse patina so the drum shades under the key', () => {
    const silo = MACHINE_MATERIALS.silo;
    expect(silo.defines?.MACHINE_GALVANISED).toBe('');
    const galv = silo.userData.machineGalvanised as { value: THREE.Vector4 };
    // patina share, spangle roughness multiplier, aureole, drips
    expect(galv.value.x).toBeGreaterThanOrEqual(0.2);
    expect(galv.value.x).toBeLessThanOrEqual(0.8);
    // ORM roughness 0.56-0.66 times this lands the bare spangle near 0.25-0.4.
    expect(0.61 * galv.value.y).toBeGreaterThan(0.2);
    expect(0.61 * galv.value.y).toBeLessThan(0.5);
    expect(galv.value.z).toBeGreaterThan(0);
    expect(galv.value.w).toBeGreaterThan(0);
  });

  it('keeps every other worn material on its own byte-identical, define-free program', () => {
    for (const [name, material] of Object.entries(MACHINE_MATERIALS)) {
      // siloStiffener: the ring stock plus the sub-pixel seam filter.
      // siloCage: the bin axis and pad-lit reflection only (SILO_CAGE_FADE).
      if (
        name === 'silo' ||
        name === 'siloRoof' ||
        name === 'siloSkirt' ||
        name === 'siloRing' ||
        name === 'siloStiffener' ||
        name === 'siloCage'
      )
        continue;
      const defines = (material as THREE.Material & { defines?: Record<string, unknown> }).defines;
      expect(defines?.MACHINE_GALVANISED, name).toBeUndefined();
    }
  });

  it('injects the drum terms before the wear layer and the aureole after the lights', () => {
    const shader = compile(MACHINE_MATERIALS.silo);
    const fragment = shader.fragmentShader;
    const galv = fragment.indexOf('float galvPatina =');
    const wear = fragment.indexOf('float machineGround =');
    expect(galv).toBeGreaterThan(fragment.indexOf('#include <normal_fragment_maps>'));
    expect(wear).toBeGreaterThan(galv);
    expect(fragment.indexOf('galvAureole +=')).toBeGreaterThan(
      fragment.indexOf('#include <lights_fragment_end>')
    );
    expect(shader.vertexShader).toContain('vMachineObject = transformed;');
    expect(shader.uniforms.uMachineGalv).toBe(MACHINE_MATERIALS.silo.userData.machineGalvanised);
  });

  it('does not mirror the grass outside onto the lower drum', () => {
    // crops/silos-base-vs-t2.png: a green-brown blotch on the bottom third. A
    // vertical drum seen from above reflects the environment's LOWER band,
    // which is the grass albedo; the battery stands on a concrete pad.
    const { neutraliseSiloGround, siloGroundWeight, SILO_GROUND_BOUNCE } = surfaces;
    const chroma = (c: THREE.Color) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const grass = new THREE.Color('#6f806c');
    const reflected = neutraliseSiloGround(grass.clone(), siloGroundWeight(-0.4));
    expect(chroma(reflected)).toBeLessThan(chroma(grass) * 0.3);
    expect(lum(reflected)).toBeCloseTo(lum(grass), 6);
    // A reflection of the sky above the horizon keeps its colour.
    expect(siloGroundWeight(0.3)).toBe(0);
    // The diffuse bounce on the patina is pulled most of the way as well.
    expect(SILO_GROUND_BOUNCE).toBeGreaterThanOrEqual(0.6);
    const shader = compile(MACHINE_MATERIALS.silo);
    expect(shader.fragmentShader).toContain('reflectedLight.indirectSpecular = mix(');
    expect(shader.uniforms.uMachineGalvGround).toBe(
      MACHINE_MATERIALS.silo.userData.machineGalvanisedGround
    );
  });

  it('gives the roof trim the same neutral, grass-free reflection', () => {
    // Final silos frame at 12:00: with the skin neutral, the stiffener rings
    // (then siloRoof, a full conductor at '#c2c9c7') still mirrored the grass
    // band as teal stripes. The rings now have their own siloRing (below).
    const trim = MACHINE_MATERIALS.siloRoof;
    const c = trim.color;
    expect(
      (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) / Math.max(c.r, c.g, c.b)
    ).toBeLessThan(0.12);
    expect(trim.defines?.MACHINE_GALVANISED).toBe('');
    const galv = trim.userData.machineGalvanised as { value: THREE.Vector4 };
    // Trim stays bare metal: no patina, no streaks of its own.
    expect(galv.value.x).toBe(0);
    expect(galv.value.w).toBe(0);
    expect(trim.userData.machineGalvanisedGround.value).toBe(1);
  });

  it('keeps the run-off sparse and irregular, not a smeared stripe texture', () => {
    // At 38% of 180 columns, each with the same width and centre, the streaks
    // read as a regular smear across the upper drum.
    expect(surfaces.SILO_STREAK_LIVE_FRACTION).toBeLessThanOrEqual(0.2);
    expect(surfaces.SILO_STREAK_LIVE_FRACTION).toBeGreaterThan(0.05);
    const fragment = compile(MACHINE_MATERIALS.silo).fragmentShader;
    // Each live streak takes its own centre, width and length.
    expect(fragment).toContain('streakCentre');
    expect(fragment).toContain('streakWidth');
  });

  it('starts the run-off streaks under each stiffener ring and at the eave', () => {
    const { SILO_DRIP_DATUMS_UNIT, SILO_RING_HEIGHTS, SILO_SHELL_SPAN } = surfaces;
    expect(SILO_DRIP_DATUMS_UNIT).toHaveLength(4);
    SILO_RING_HEIGHTS.forEach((ring, index) => {
      const datum = SILO_SHELL_SPAN.centreY + SILO_DRIP_DATUMS_UNIT[index] * SILO_SHELL_SPAN.height;
      // The ring band is 0.1 m tall; the streak starts at its lower edge.
      expect(datum).toBeCloseTo(ring - 0.05, 6);
    });
    expect(SILO_DRIP_DATUMS_UNIT[3]).toBe(0.5);
    const shader = compile(MACHINE_MATERIALS.silo);
    expect((shader.uniforms.uMachineRings.value as THREE.Vector4).toArray()).toEqual([
      ...SILO_DRIP_DATUMS_UNIT,
    ]);
  });
});

const corrugationOf = (material: THREE.Material) =>
  (material.userData.machineCorrugation as { value: THREE.Vector2 } | undefined)?.value;

describe('silo corrugation (final3: smeared horizontal brown bands, wavy at mid distance)', () => {
  it('shades the wall from the bin axis, not from the 0.625 m shell wave', () => {
    // One page load (r4 silo probe): with the lathe's vertex normals smoothed,
    // the bands were gone. Their 0.12 slope swung the reflected ray 14 degrees
    // either way, across the horizon from a camera above the battery, so each
    // wave flipped between sky and the brown hills. A third of that slope
    // banded just as hard, so the wave keeps the silhouette and nothing else.
    const source = readFileSync('src/components/machines/CompactMachines.tsx', 'utf8');
    const ridges = Number(/const RIDGES = (\d+);/.exec(source)?.[1]);
    const depth = Number(/const RIDGE_DEPTH = ([\d.]+);/.exec(source)?.[1]);
    expect(ridges).toBe(surfaces.SILO_SHELL_PROFILE.ridges);
    expect(depth).toBe(surfaces.SILO_SHELL_PROFILE.depth);
    const geometricSlope =
      (surfaces.SILO_DRUM_RADIUS * depth * Math.PI * ridges) / surfaces.SILO_DRUM_SHELL_HEIGHT;
    expect(2 * THREE.MathUtils.radToDeg(Math.atan(geometricSlope))).toBeGreaterThan(13);

    expect(corrugationOf(MACHINE_MATERIALS.silo)?.toArray()).toEqual([
      surfaces.SILO_FINE_RIDGES,
      1,
    ]);
    const fragment = compile(MACHINE_MATERIALS.silo).fragmentShader;
    // The plain cylinder normal, plus only what the maps added to the vertex normal.
    expect(fragment).toContain(
      'normalize( galvRadial + ( normal - nonPerturbedNormal ) * galvFineFade )'
    );
  });

  it('fades the fine corrugation to its mean as the ridges near a pixel', () => {
    const { siloCorrugationFade } = surfaces;
    expect(siloCorrugationFade(1 / 8)).toBe(1); // an 8 px ridge is drawn in full
    expect(siloCorrugationFade(1 / 2)).toBe(0); // 2 px: it could only alias
    let previous = 1;
    for (let cpp = 0; cpp <= 1; cpp += 0.01) {
      const fade = siloCorrugationFade(cpp);
      expect(fade).toBeLessThanOrEqual(previous);
      previous = fade;
    }
    const silo = MACHINE_MATERIALS.silo;
    const shader = compile(silo);
    expect(shader.fragmentShader).toContain('fwidth( galvFinePhase )');
    // The maps' perturbation (the fine corrugation) is faded, not dropped.
    expect(shader.fragmentShader).toContain('( normal - nonPerturbedNormal ) * galvFineFade');
    // The wall normal comes from the bin axis, not the lathe's vertex normal.
    expect(shader.vertexShader).toContain('vMachineAxis = ( modelMatrix * machineAxis ).xz;');
    expect(shader.uniforms.uMachineCorrugation).toBe(silo.userData.machineCorrugation);
    // The fine count is the bound map's: 20 ridges per tile.
    expect(silo.normalMap!.repeat.y * 20).toBe(surfaces.SILO_FINE_RIDGES);
  });

  it('corrugates the drum only: roof, rings and skirt keep their own normals', () => {
    expect(corrugationOf(MACHINE_MATERIALS.siloRoof)?.y).toBe(0);
    expect(corrugationOf(MACHINE_MATERIALS.siloSkirt)?.y).toBe(0);
  });

  it('keeps the patina a low-contrast film, not metal and matte patches that read as folds', () => {
    // r4 fold probe (tune-d4yard12, one page load): the drums at 12:00 read as
    // crumpled foil; patina 0 alone left a rigid cylinder, while the maps,
    // the axis shading, the aureole and the ground pull did not. The field
    // switched each patch between a sky-mirroring conductor and a sunlit
    // matte grey: smoothstep( 0.2, 0.8 ) ran the share from 0 to 0.8.
    const { siloPatinaCoverage } = surfaces;
    const galv = (MACHINE_MATERIALS.silo.userData.machineGalvanised as { value: THREE.Vector4 })
      .value;
    const swing = Math.abs(siloPatinaCoverage(0.8, galv.x) - siloPatinaCoverage(0.2, galv.x));
    expect(swing).toBeLessThanOrEqual(0.15);
    // Enough patina that the drum keeps its Lambert form under the sun, but
    // mostly metal: at 0.56 coverage (~0.44 metal) every final4 judge read the
    // drums as matte plaster; the rubric asks for 0.6-0.8 metal.
    expect(siloPatinaCoverage(0.5, galv.x)).toBeGreaterThanOrEqual(0.12);
    expect(1 - siloPatinaCoverage(0.5, galv.x)).toBeGreaterThanOrEqual(0.6);
    expect(1 - siloPatinaCoverage(0.5, galv.x)).toBeLessThanOrEqual(0.9);
    const shader = compile(MACHINE_MATERIALS.silo);
    expect(shader.fragmentShader).not.toContain('smoothstep( 0.2, 0.8, galvPatinaField )');
    expect(shader.uniforms.uMachinePatina).toBe(MACHINE_MATERIALS.silo.userData.machinePatina);
    // The skirt carries the same film, so the seam stays invisible.
    expect(MACHINE_MATERIALS.siloSkirt.userData.machinePatina.value.toArray()).toEqual(
      MACHINE_MATERIALS.silo.userData.machinePatina.value.toArray()
    );
  });

  it('runs the patina down the drum, the way weathering runs, not round it', () => {
    const fragment = compile(MACHINE_MATERIALS.silo).fragmentShader;
    const octaves = [
      ...fragment.matchAll(
        /machineGalvNoise\( vMachineWorldPos \* vec3\( ([\d.]+), ([\d.]+), ([\d.]+) \)/g
      ),
    ];
    expect(octaves).toHaveLength(2);
    for (const [, x, y, z] of octaves) {
      expect(Number(x)).toBe(Number(z));
      // At least four times as long down the drum as it is wide.
      expect(Number(x) / Number(y)).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('silo skirt (final3-med-12: a flat grey band under a warm drum)', () => {
  it('shares the skin galvanised response, without the ring run-off', () => {
    const skin = MACHINE_MATERIALS.silo;
    const skirt = MACHINE_MATERIALS.siloSkirt;
    expect(skirt.defines?.MACHINE_GALVANISED).toBe('');
    expect(skirt.color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeCloseTo(
      skin.color.getHSL({ h: 0, s: 0, l: 0 }).l,
      1
    );
    expect(skirt.metalness).toBe(skin.metalness);
    const skinGalv = (skin.userData.machineGalvanised as { value: THREE.Vector4 }).value;
    const skirtGalv = (skirt.userData.machineGalvanised as { value: THREE.Vector4 }).value;
    expect(skirtGalv.x).toBe(skinGalv.x);
    expect(skirtGalv.y).toBe(skinGalv.y);
    expect(skirtGalv.z).toBe(skinGalv.z);
    expect(skirtGalv.w).toBe(0);
    expect(skirt.userData.machineGalvanisedGround.value).toBe(1);
  });

  it('carries visible splash grime in the bottom half-metre (final4-med-12 verdict: none)', () => {
    const wear = MACHINE_MATERIALS.siloSkirt.userData.machineWear as {
      grime: number;
      grimeHeight: number;
    };
    expect(wear.grime).toBeGreaterThanOrEqual(0.25);
    expect(wear.grimeHeight).toBeGreaterThanOrEqual(0.5);
    expect(wear.grimeHeight).toBeLessThanOrEqual(1);
  });

  it('is what the discharge enclosure renders with', () => {
    const source = readFileSync('src/components/machines/CompactMachines.tsx', 'utf8');
    expect(source).toMatch(/geometry=\{SILO_OUTLET\}\s*material=\{MATERIALS\.siloSkirt\}/);
  });
});

describe('stiffener rings (final3/final4 silos med-12: a cyan line across all five drums)', () => {
  // The top ring sits at 25.8-26.0 m and the silos camera at y 26, so every
  // drum's ring lands on the horizon row, seen edge-on. As bare trim (patina 0,
  // a full mirror) its outer face reflected nothing but the environment's
  // horizon band: a flat cyan line. The drum around it at the same row, half
  // patina, did not. Same stock, same exposure: the rings take the drum's film.
  it('weather like the drum they are bolted to, not like bare trim', () => {
    const skin = (MACHINE_MATERIALS.silo.userData.machineGalvanised as { value: THREE.Vector4 })
      .value;
    const ring = MACHINE_MATERIALS.siloRing;
    expect(ring.defines?.MACHINE_GALVANISED).toBe('');
    const galv = (ring.userData.machineGalvanised as { value: THREE.Vector4 }).value;
    expect(galv.x).toBe(skin.x);
    expect(galv.y).toBe(skin.y);
    expect(galv.z).toBe(skin.z);
    // No run-off or corrugation of their own; same grass-free reflection.
    expect(galv.w).toBe(0);
    expect(ring.userData.machineCorrugation.value.y).toBe(0);
    expect(ring.userData.machineGalvanisedGround.value).toBe(1);
    // The roof keeps the bare trim.
    expect(
      (MACHINE_MATERIALS.siloRoof.userData.machineGalvanised as { value: THREE.Vector4 }).value.x
    ).toBe(0);
  });

  it('is what the stiffener rings render with', () => {
    const source = readFileSync('src/components/machines/CompactMachines.tsx', 'utf8');
    expect(source).toMatch(/args=\{\[SILO_RING, MATERIALS\.siloRing,/);
  });
});

const vec4Of = (material: THREE.Material, key: string) =>
  (material.userData[key] as { value: THREE.Vector4 } | undefined)?.value;

describe('silo drums at distance (final4-med-12 overview and farm: five drums as flat white plaster)', () => {
  it('hands the fine ribs over to a filtered tone band at the lathe wave as they fade', () => {
    const { siloRibBand, siloCorrugationFade } = surfaces;
    // Overview distance: the fine 15.6 cm ribs at ~2 px are gone; the 0.625 m
    // wave is four times as long, ~8 px, and must still read.
    const coarse = 0.12;
    const fine = coarse * (surfaces.SILO_FINE_RIDGES / surfaces.SILO_SHELL_PROFILE.ridges);
    expect(siloCorrugationFade(fine)).toBe(0);
    expect(Math.abs(siloRibBand(0.25, coarse, siloCorrugationFade(fine)))).toBeGreaterThan(0.9);
    // Close up, where the fine ribs are drawn, the band is off (no close-range smear).
    expect(siloRibBand(0.25, 0.02, siloCorrugationFade(0.08))).toBe(0);
    // Below ~2 px a period it is gone rather than aliasing.
    expect(siloRibBand(0.25, 0.5, 0)).toBe(0);
    // Mean-preserving at every footprint: no tone shift, only the band.
    for (const w of [0.02, 0.1, 0.2, 0.3, 0.4]) {
      let sum = 0;
      for (let i = 0; i < 400; i++) sum += siloRibBand(i / 400, w, 0);
      expect(Math.abs(sum / 400), `w ${w}`).toBeLessThan(1e-9);
    }
    // The up-facing flank (radius falling with height) is the bright one.
    expect(siloRibBand(0.25, 0.05, 0)).toBeGreaterThan(0);
  });

  it('never strengthens the ribbed read with distance (final5-med-12 silos 2-5: 4.9 -> 8.7)', () => {
    // The fine ribs' contrast falls as they fade, and the band takes over. If
    // the band is stronger than the ribs it replaces, the drum gets MORE
    // striped the farther it is: the silos camera measured hp 4.9-8.7 on bins
    // 2-5 against 1.1-1.6 in final4, at a 12.5-25 px period.
    const { siloRibContrast, siloRibBand, siloCorrugationFade, SILO_RIB_TONE } = surfaces;
    const ratio = surfaces.SILO_FINE_RIDGES / surfaces.SILO_SHELL_PROFILE.ridges;
    let previous = Infinity;
    for (let w = 0.005; w <= 0.7; w += 0.001) {
      const total = siloRibContrast(w);
      expect(total, `w ${w.toFixed(3)}`).toBeLessThanOrEqual(previous + 1e-12);
      previous = total;
    }
    // Once the fine ribs are gone the band alone must not grow either.
    let band = Infinity;
    for (let w = 0.12; w <= 0.7; w += 0.001) {
      const amp =
        SILO_RIB_TONE.albedo * Math.abs(siloRibBand(0.25, w, siloCorrugationFade(w * ratio)));
      expect(amp, `w ${w.toFixed(3)}`).toBeLessThanOrEqual(band + 1e-12);
      band = amp;
    }
    // And it is gone before Nyquist (2 px a period), not left to alias.
    expect(siloRibBand(0.25, 0.45, 0)).toBe(0);
  });

  it('carries the band on the drum only, as tone and roughness, never as a normal', () => {
    const skin = vec4Of(MACHINE_MATERIALS.silo, 'machineRib');
    expect(skin?.x).toBeGreaterThan(0.02);
    expect(skin?.y).toBeGreaterThan(0.02);
    expect(vec4Of(MACHINE_MATERIALS.siloSkirt, 'machineRib')?.x).toBe(0);
    expect(vec4Of(MACHINE_MATERIALS.siloRoof, 'machineRib')?.x).toBe(0);
    const shader = compile(MACHINE_MATERIALS.silo);
    expect(shader.uniforms.uMachineRib).toBe(MACHINE_MATERIALS.silo.userData.machineRib);
    const fragment = shader.fragmentShader;
    expect(fragment).toContain('fwidth( galvCoarsePhase )');
    expect(fragment).toContain('diffuseColor.rgb *= 1.0 + uMachineRib.x * galvRibBand;');
    expect(fragment).not.toMatch(/normal\s*=[^;]*galvRibBand/);
  });

  it('weathers the drum with run-off broad enough to survive distance', () => {
    const { SILO_STAIN } = surfaces;
    const columnWidth = (2 * Math.PI * surfaces.SILO_DRUM_RADIUS) / SILO_STAIN.columns;
    expect(columnWidth).toBeGreaterThan(0.6);
    expect(vec4Of(MACHINE_MATERIALS.silo, 'machineRib')?.z).toBeGreaterThan(0);
    expect(vec4Of(MACHINE_MATERIALS.siloSkirt, 'machineRib')?.z).toBe(0);
    expect(compile(MACHINE_MATERIALS.silo).fragmentShader).toContain('fwidth( galvStainColumns )');
  });

  it('gives each bin its own run-off, not the same streaks on all five (final5-med-12 silos)', () => {
    // The double dark streak under the first ring sat at the same place on
    // silos 2-5: the column hash took no instance term.
    const { siloWeatherSeed, siloLiveColumns, SILO_STAIN } = surfaces;
    const silos = SITE_LAYOUT.machines.silos;
    const seeds = silos.map(({ position: [x, , z] }) => siloWeatherSeed(x, z));
    expect(new Set(seeds).size).toBe(silos.length);
    for (const [columns, live, salt] of [
      [180, surfaces.SILO_STREAK_LIVE_FRACTION, 3],
      [SILO_STAIN.columns, SILO_STAIN.liveFraction, 23],
    ] as const) {
      const sets = seeds.map((seed) => siloLiveColumns(seed, columns, live, 0, salt).join(','));
      expect(new Set(sets).size, `${columns} columns`).toBe(silos.length);
    }
    const fragment = compile(MACHINE_MATERIALS.silo).fragmentShader;
    expect(fragment).toContain(
      'float galvSiloSeed = floor( vMachineAxis.x * 3.0 + vMachineAxis.y * 7.0 + 0.5 );'
    );
    expect(fragment).toContain('galvColumn + galvSiloSeed');
    expect(fragment).toContain('galvStainColumn + galvSiloSeed');
  });

  it('lights the thinner patina film as brightly under the floods as round 4 did', () => {
    // Patina 0.8 -> 0.5 cut the drum's diffuse share, which is what the floods
    // land on: final5-med-22 silos read ~0.895 of final4 in sRGB on every bin
    // (about 0.78 in linear light). The flood term alone is rebalanced.
    const gain = surfaces.SILO_FLOOD_PATINA_GAIN;
    expect(gain * 0.78).toBeGreaterThan(0.95);
    expect(gain * 0.78).toBeLessThan(1.08);
    const fragment = compile(MACHINE_MATERIALS.silo).fragmentShader;
    expect(fragment).toMatch(
      new RegExp(`galvFlood\\.color = [^;]*\\* ${gain.toFixed(3).replace('.', '\\.')};`)
    );
  });

  it('darkens the valley between neighbouring bins, and only there', () => {
    const { siloValleyOcclusion, siloBatteryExtent } = surfaces;
    const [zMin, zMax, pitch] = siloBatteryExtent();
    expect(pitch).toBeGreaterThan(12);
    const middle = (zMin + zMax) / 2;
    expect(siloValleyOcclusion([0, 1], middle)).toBeLessThanOrEqual(0.6);
    expect(siloValleyOcclusion([0, -1], middle)).toBeLessThanOrEqual(0.6);
    expect(siloValleyOcclusion([1, 0], middle)).toBe(1);
    expect(siloValleyOcclusion([-1, 0], middle)).toBe(1);
    // The end bins' outer faces look at open yard.
    expect(siloValleyOcclusion([0, -1], zMin)).toBe(1);
    expect(siloValleyOcclusion([0, 1], zMax)).toBe(1);
    expect(siloValleyOcclusion([0, 1], zMin)).toBeLessThanOrEqual(0.6);
    for (const name of ['silo', 'siloSkirt'] as const) {
      expect(vec4Of(MACHINE_MATERIALS[name], 'machineBattery')?.w, name).toBeGreaterThan(0);
    }
    expect(compile(MACHINE_MATERIALS.silo).fragmentShader).toContain(
      'reflectedLight.indirectDiffuse *= galvValley;'
    );
  });

  it('holds the aureole at the level it was tuned at under the 3.1 key', () => {
    // The ratio's 5.1 is the energy contract's noon key (D-124).
    expect(surfaces.SILO_AUREOLE_KEY_RATIO).toBeCloseTo(3.1 / SUN_KEY_NOON, 9);
    const skin = (MACHINE_MATERIALS.silo.userData.machineGalvanised as { value: THREE.Vector4 })
      .value;
    const ring = (MACHINE_MATERIALS.siloRing.userData.machineGalvanised as { value: THREE.Vector4 })
      .value;
    const scaled = skin.z;
    expect(scaled).toBeGreaterThan(0.1);
    expect(scaled).toBeLessThan(0.2);
    // The term gives the unscaled fraction back, on every galvanised part at once.
    expect(setVisualTerm('mchAureoleKey', 0)).toBe(true);
    expect(skin.z).toBeCloseTo(scaled / surfaces.SILO_AUREOLE_KEY_RATIO, 9);
    expect(ring.z).toBe(skin.z);
    expect(setVisualTerm('mchAureoleKey', 1)).toBe(true);
    expect(skin.z).toBeCloseTo(scaled, 9);
    expect(ring.z).toBe(skin.z);
  });

  it('divides the low-sun gain on the key back out of the sky glow', () => {
    // The glow is the sky round the sun. Raising the key at a low sun widened the
    // band of the drum that clips in red (1.37% of `overview` at 17.25 against 0.95%).
    const shader = compile(MACHINE_MATERIALS.silo);
    expect(shader.fragmentShader).toContain(
      'uMachineGalv.z / mix( 1.0, uKeyLowSunGain, uMchAureoleKey )'
    );
    // Shared objects: the key light's one write reaches every galvanised part.
    expect(shader.uniforms.uKeyLowSunGain).toBe(LOW_SUN_KEY_GAIN_APPLIED);
    expect(shader.uniforms.uMchAureoleKey).toBe(visualTerm('mchAureoleKey'));
    expect(setVisualTerm('litLowSun', 1)).toBe(true);
    const colour = new THREE.Color();
    keyLightColour(colour, 0, 0);
    expect(LOW_SUN_KEY_GAIN_APPLIED.value).toBe(1);
    keyLightColour(colour, 0.83, 0);
    expect(LOW_SUN_KEY_GAIN_APPLIED.value).toBeGreaterThan(1);
    expect(LOW_SUN_KEY_GAIN_APPLIED.value).toBeCloseTo(lowSunKeyGain(0.83), 9);
    // Moonlight carries none of it.
    keyLightColour(colour, 0.83, 1);
    expect(LOW_SUN_KEY_GAIN_APPLIED.value).toBe(1);
    keyLightColour(colour, 0, 0);
  });

  it('compresses the specular above a knee, and only under the low-sun gain', () => {
    // At 17.25 the drums clipped in red, one flat band each (1.2% of `overview`).
    const shader = compile(MACHINE_MATERIALS.silo);
    const { knee, soft, hue, fullGain, roofFade } = surfaces.SILO_SPEC_SHOULDER;
    const { wallTop } = surfaces.SILO_SEAM_FILTER;
    // Weight 0 while the key carries no low-sun gain: noon and night are untouched.
    expect(shader.fragmentShader).toContain(
      `clamp( ( uKeyLowSunGain - 1.0 ) / ${fullGain.toFixed(3)}, 0.0, 1.0 ) * uMchSpecShoulder * galvWall`
    );
    // The drum only: the roof and its ribs, above the wall top, keep their glints.
    expect(shader.fragmentShader).toContain(
      `float galvWall = 1.0 - smoothstep( ${(wallTop - roofFade).toFixed(2)}, ${wallTop.toFixed(2)}, vMachineWorldPos.y );`
    );
    expect(roofFade).toBeGreaterThan(0);
    expect(roofFade).toBeLessThan(1);
    expect(shader.fragmentShader).toContain(`galvLow > 0.0 && galvPeak > ${knee.toFixed(3)}`);
    // After the floods, so nothing specular is added behind it.
    expect(shader.fragmentShader.indexOf('float galvLow =')).toBeGreaterThan(
      shader.fragmentShader.indexOf('RE_Direct( galvFlood')
    );
    expect(shader.uniforms.uMchSpecShoulder).toBe(visualTerm('mchSpecShoulder'));
    expect(knee).toBeGreaterThan(0);
    expect(knee).toBeLessThan(1);
    expect(soft).toBeGreaterThan(0);
    expect(soft).toBeLessThan(knee);
    expect(hue).toBeGreaterThanOrEqual(0);
    expect(hue).toBeLessThanOrEqual(1);
  });
});

describe('silo cast shadow (final5-med-12 yard and silos: the battery lost its plinth shadow)', () => {
  it('flags the drum, its roof and skirt as casters and the silo pad as a receiver', () => {
    const machines = readFileSync('src/components/machines/CompactMachines.tsx', 'utf8');
    // InteractiveInstances (drum and skirt) casts unless told otherwise.
    expect(machines).toMatch(/castShadow = true,\s*receiveShadow = true,/);
    const drum = /<InteractiveInstances\s+meshRef=\{siloBodyRef\}[\s\S]*?\/>/.exec(machines)?.[0];
    expect(drum).toBeDefined();
    expect(drum).not.toMatch(/castShadow=\{false\}/);
    const skirt = /<InteractiveInstances\s+meshRef=\{siloOutletRef\}[\s\S]*?\/>/.exec(
      machines
    )?.[0];
    expect(skirt).not.toMatch(/castShadow=\{false\}/);
    expect(machines).toMatch(
      /args=\{\[SILO_ROOF, MATERIALS\.siloRoof, subsets\.silos\.length\]\}\s*castShadow/
    );
    const infra = readFileSync(
      'src/components/infrastructure/OptimizedFactoryInfrastructure.tsx',
      'utf8'
    );
    expect(infra).toMatch(
      /instances=\{plinths\}\s*material=\{MATERIALS\.plinth\}\s*castShadow\s*receiveShadow/
    );
  });
});

describe('sub-pixel seam filter (stiffeners and cage as dashes at distance)', () => {
  it('declares the cage fade uniforms outside the galvanised block, and binds them', () => {
    // The cage is not galvanised: a uniform declared under MACHINE_GALVANISED
    // is undeclared there, and the program fails to link.
    const fragment = compile(MACHINE_MATERIALS.siloCage).fragmentShader;
    const declared = fragment.indexOf('uniform vec2 uMchFadeWidth;');
    expect(declared).toBeGreaterThan(-1);
    expect(declared).toBeLessThan(fragment.indexOf('#ifdef MACHINE_GALVANISED'));
    // The low-sun band and the gain that brings it in are the cage's too.
    for (const line of ['uniform vec2 uMchFadeWidthLow;', 'uniform float uKeyLowSunGain;']) {
      expect(fragment.indexOf(line), line).toBeGreaterThan(-1);
      expect(fragment.indexOf(line), line).toBeLessThan(
        fragment.indexOf('#ifdef MACHINE_GALVANISED')
      );
    }
    const cage = compile(MACHINE_MATERIALS.siloCage);
    expect(cage.uniforms.uKeyLowSunGain).toBe(LOW_SUN_KEY_GAIN_APPLIED);
    const day = (cage.uniforms.uMchFadeWidth as { value: THREE.Vector2 }).value;
    const low = (cage.uniforms.uMchFadeWidthLow as { value: THREE.Vector2 }).value;
    // By day the cage keeps its colour to a coarser footprint than under a low sun.
    expect(day.x).toBeGreaterThan(low.y);
    expect(day.y).toBeGreaterThan(day.x);
    expect(low.y).toBeGreaterThan(low.x);
    expect(MACHINE_MATERIALS.siloCage.defines?.MCH_SUBPIXEL_FADE).toBe('');
    expect(MACHINE_MATERIALS.siloStiffener.defines?.MCH_SEAM_FILTER).toBe('');
  });

  it('hands a sub-pixel bar over to the drum, and leaves the paint alone until then', () => {
    // D-129: matt grey dots still beaded the cage at 17.25 from `yard`.
    const cage = MACHINE_MATERIALS.siloCage;
    expect(cage.defines?.MACHINE_GALVANISED).toBe('');
    expect(cage.vertexColors).toBe(true);
    const galv = (cage.userData.machineGalvanised as { value: THREE.Vector4 }).value;
    // No patina, no spangle change, no glow, no run-off: the paint as authored.
    expect(galv.toArray()).toEqual([0, 1, 0, 0]);
    const shader = compile(cage);
    expect(shader.uniforms.uMchCageDrum).toBe(visualTerm('mchCageDrum'));
    const fragment = shader.fragmentShader;
    expect(fragment).toContain('normal = normalize( mix( normal, mchRadialS, mchDrumS ) );');
    expect(fragment).toContain(
      `metalnessFactor = mix( metalnessFactor, ${surfaces.SILO_CAGE_FADE.metalness.toFixed(3)} * uMchCageDrum, mchFadeS );`
    );
  });
});

describe('bolted zinc (second pass: quilted panels, orange weeps, louvred ribs)', () => {
  it('gives the first pass back at 0 and the authored zinc at 1', () => {
    const { siloZincFactors, SILO_ZINC } = surfaces;
    const before = siloZincFactors(0);
    expect([before.tone, before.lap, before.weep, before.lapFade]).toEqual([1, 1, 1, 0]);
    expect(before.rust).toEqual([...SILO_ZINC.rust.before]);
    const after = siloZincFactors(1);
    expect(after.tone).toBe(SILO_ZINC.tone.after);
    expect(after.lapFade).toBe(1);
    // Weeps toward a grey-brown run-off, not an orange rust.
    const [r, g, b] = after.rust;
    expect((r - b) / r).toBeLessThan(0.25);
  });

  it('switches the drum, skirt and stiffeners on one page', () => {
    const { silo, siloSkirt, siloStiffener } = MACHINE_MATERIALS;
    const { SILO_ZINC, SILO_SKIRT_ZINC } = surfaces;
    expect(setVisualTerm('mchSiloZinc', 0)).toBe(true);
    expect(silo.color.getHexString()).toBe(SILO_ZINC.colour.before.slice(1));
    expect(siloSkirt.color.getHexString()).toBe(SILO_SKIRT_ZINC.before.slice(1));
    expect(silo.normalScale.x).toBe(SILO_ZINC.normalScale.before);
    expect(setVisualTerm('mchSiloZinc', 1)).toBe(true);
    expect(silo.color.getHexString()).toBe(SILO_ZINC.colour.after.slice(1));
    expect(silo.normalScale.x).toBe(SILO_ZINC.normalScale.after);
    const stiffener = (siloStiffener.userData.machineGalvanised as { value: THREE.Vector4 }).value;
    expect(stiffener.y).toBe(SILO_ZINC.stiffenerRoughness.after);
    // The skirt's seam with the drum stays unseen.
    const l = (c: THREE.Color) => c.getHSL({ h: 0, s: 0, l: 0 }).l;
    expect(Math.abs(l(siloSkirt.color) - l(silo.color))).toBeLessThan(0.03);
    const shader = compile(silo);
    expect(shader.uniforms.uMchZinc).toBe(compile(siloSkirt).uniforms.uMchZinc);
    expect(shader.fragmentShader).toContain('mchTint * uMchRust');
  });

  it('mirrors the lit pad below the horizon, through the environment BRDF', () => {
    const shader = compile(MACHINE_MATERIALS.silo);
    expect(shader.uniforms.uMchGroundLit).toBe(visualTerm('mchSiloGroundLit'));
    const fragment = shader.fragmentShader;
    expect(fragment).toContain('EnvironmentBRDF( geometryNormal, geometryViewDir');
    expect(fragment).toContain(
      'reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, galvGroundSpec, galvGround );'
    );
    expect(surfaces.SILO_GROUND_LIT.sunShare).toBeGreaterThan(0);
    expect(surfaces.SILO_GROUND_LIT.sunShare).toBeLessThanOrEqual(1);
  });
});

describe('silo sheet fasteners (second pass: white speck pairs mid-bay)', () => {
  it('draws the anchor shoes without the 45-degree fastener pairs while mchSiloSpecks is on', async () => {
    const { SILO_ANCHOR_SHOES, SILO_HARDWARE } = await import('./CompactMachines');
    const count = (g: THREE.BufferGeometry) => g.index?.count ?? g.getAttribute('position').count;
    // The shell's fittings carry 2 seams x 12 rows x 2 heads, 8 triangles each; the feet of the posts
    // (art entry B10) none, and nothing of them stands higher than a gusset.
    expect(count(SILO_HARDWARE)).toBeGreaterThan(48 * 8 * 3);
    expect(SILO_ANCHOR_SHOES.name).toBe('silo-post-feet');
    expect(SILO_ANCHOR_SHOES.boundingBox!.max.y).toBeLessThan(1);
    const source = readFileSync('src/components/machines/CompactMachines.tsx', 'utf8');
    expect(source).toContain(
      'args={[SILO_ANCHOR_SHOES, MATERIALS.hardware, subsets.silos.length]}'
    );
  });
});

describe('specular anti-aliasing on the worn machines', () => {
  it('widens the lobe by the shading normal spread, on every worn material', () => {
    const fragment = compile(MACHINE_MATERIALS.mill).fragmentShader;
    expect(fragment).toContain('vec3 mchDnx = dFdx( normal );');
    expect(compile(MACHINE_MATERIALS.mill).uniforms.uMchSpecAA).toBe(visualTerm('mchSpecAA'));
    expect(surfaces.MCH_SPEC_AA.cap).toBeLessThan(0.5);
  });
});
