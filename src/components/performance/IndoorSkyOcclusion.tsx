import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  GLAZING_ON_DEFINE,
  HALL_ENV_OFF_DEFINE,
  INDOOR_SKY_OFF_DEFINE,
  UPLIGHT_ON_DEFINE,
  MEZZANINE_OFF_DEFINE,
  NIGHT_POOLS_OFF_DEFINE,
  SUN_FACING_OFF_DEFINE,
} from '../../shaders/interiorLighting';
import { onVisualTerm, visualTerm } from '../../runtime/visualTerms';

/**
 * Same-page control for the indoor sky visibility term (D-063), which D-124
 * compiles into every program. At 0 every lit material is tagged with
 * `MILLOS_INDOOR_SKY_OFF` and recompiles without it (seconds, once); at 1 the
 * tags come off and the programs it had come back. `InteriorLightRig` reads the
 * same term so the banks return to their pre-contract curve with it.
 */
export const INDOOR_SKY_TERM = visualTerm('litIndoorSky');

/**
 * The switch (formerly the experiment's; now the control's).
 *
 * The term lives in the global `lights_fragment_end` chunk
 * (`shaders/interiorLighting.ts` part 3). A chunk
 * edit cannot reach programs already compiled, and built-in materials upload
 * no uniform a chunk declares, so the switch has to enter through the program
 * cache key: `material.defines` is part of it for every material
 * (`WebGLPrograms.getProgramCacheKey`). Tagging a material recompiles it with
 * the term; untagging puts back the program it had.
 *
 * Re-swept by FRAME COUNT, not time: under `holdFrame` the clock is stopped
 * but `advance()` still runs this, and lazily mounted machines, vehicles and
 * workers bring their own materials long after the first sweep.
 *
 * So normal play must tag nothing. A term authored off is compiled out unless
 * a define asks for it: while these two were tagged off instead, whatever
 * mounted between two sweeps was compiled with the dead term and then again
 * without it, 25 of the 459 programs of a first start, and each late tag sent
 * the whole prepared world back to be submitted again. Working if no lit
 * material carries one of these defines with every control at rest.
 */

const RESWEEP_FRAMES = 30;
const MAX_RESWEEP_FRAMES = 480;
const QUIET_SWEEPS_BEFORE_BACKOFF = 3;

/**
 * Sun-facing gate control (`shaders/interiorLighting.ts`, D-125): the same
 * define switch, for `MILLOS_SUN_FACING_OFF`. At 0 every lit material
 * recompiles without the gate.
 */
export const SUN_FACING_TERM = visualTerm('litSunFacing');

/**
 * Night pools control (`NIGHT_POOLS` in `shaders/interiorLighting.ts`):
 * the same define switch, for `MILLOS_NIGHT_POOLS_OFF`.
 */
export const NIGHT_POOLS_TERM = visualTerm('litNightPools');

/** The hall's own environment (`HALL_ENV`): the same define switch, `MILLOS_HALL_ENV_OFF`. */
export const HALL_ENV_TERM = visualTerm('litHallEnv');
/** The gallery's shade on the rows (`MEZZANINE_SHADE`), `MILLOS_MEZZANINE_OFF`. */
export const MEZZANINE_TERM = visualTerm('litMezzanine');
/** Garden uplighters light upward only (`UPLIGHT_DECAY`), `MILLOS_UPLIGHT_ON`. */
export const UPLIGHT_TERM = visualTerm('litUplight');
// Authored off: with it the village uplighters lost their pools on the grass
// and read as floating amber specks; two blind readers preferred the frames
// without it at 22:00 (D-142).
UPLIGHT_TERM.value = 0;
/** The facade glazing's share of a low sun indoors (`GLAZING`), `MILLOS_GLAZING_ON`. */
export const GLAZING_TERM = visualTerm('litGlazing');
// Authored off: it took the raking low sun off the hall floor, and the hall at
// 17.25 then read as noon. `interior` and `milling` at dusk lost their blind
// read to the frames without it, in both orders (D-142).
GLAZING_TERM.value = 0;

interface Tagged {
  /** Whether the material had a `defines` object before it was tagged. */
  hadDefines: boolean;
}

export interface IndoorSkyOcclusionReport {
  /**
   * Materials currently compiled WITHOUT the term: tagged with
   * `MILLOS_INDOOR_SKY_OFF` by the `litIndoorSky` control at 0. Zero in normal
   * play, where the term is compiled into every lit program; above zero exactly
   * when the control's off arm took.
   */
  tagged: number;
}

/** Materials whose fragment shader assembles three's indirect light. */
function isLit(material: THREE.Material): boolean {
  const lit = material as THREE.Material & {
    isMeshStandardMaterial?: boolean;
    isMeshLambertMaterial?: boolean;
    isMeshPhongMaterial?: boolean;
    isMeshToonMaterial?: boolean;
    isShaderMaterial?: boolean;
    lights?: boolean;
  };
  return Boolean(
    lit.isMeshStandardMaterial ||
    lit.isMeshLambertMaterial ||
    lit.isMeshPhongMaterial ||
    lit.isMeshToonMaterial ||
    (lit.isShaderMaterial && lit.lights)
  );
}

type WithDefines = THREE.Material & { defines?: Record<string, unknown> };

/** Adds one define to every lit material in a graph, and takes it off again. */
class DefineSwitch {
  readonly tagged = new Map<THREE.Material, Tagged>();

  constructor(private readonly define: string) {}

  private readonly tag = (material: THREE.Material): void => {
    if (this.tagged.has(material) || !isLit(material)) return;
    const withDefines = material as WithDefines;
    this.tagged.set(material, { hadDefines: withDefines.defines !== undefined });
    withDefines.defines = withDefines.defines ?? {};
    withDefines.defines[this.define] = '';
    material.needsUpdate = true;
  };

  private readonly visit = (object: THREE.Object3D): void => {
    const material = (object as THREE.Mesh).material;
    if (!material) return;
    if (Array.isArray(material)) material.forEach(this.tag);
    else this.tag(material);
  };

  sweep(root: THREE.Object3D): number {
    const before = this.tagged.size;
    root.traverse(this.visit);
    return this.tagged.size - before;
  }

  release(): void {
    this.tagged.forEach(({ hadDefines }, material) => {
      const withDefines = material as WithDefines;
      if (withDefines.defines) delete withDefines.defines[this.define];
      // Another switch may still hold a define on the same material.
      if (!hadDefines && withDefines.defines && Object.keys(withDefines.defines).length === 0)
        withDefines.defines = undefined;
      material.needsUpdate = true;
    });
    this.tagged.clear();
  }
}

const indoorSkySwitch = new DefineSwitch(INDOOR_SKY_OFF_DEFINE);
const sunFacingSwitch = new DefineSwitch(SUN_FACING_OFF_DEFINE);
const nightPoolsSwitch = new DefineSwitch(NIGHT_POOLS_OFF_DEFINE);
const hallEnvSwitch = new DefineSwitch(HALL_ENV_OFF_DEFINE);
const mezzanineSwitch = new DefineSwitch(MEZZANINE_OFF_DEFINE);
const uplightSwitch = new DefineSwitch(UPLIGHT_ON_DEFINE);
const glazingSwitch = new DefineSwitch(GLAZING_ON_DEFINE);

export function readIndoorSkyOcclusionReport(): IndoorSkyOcclusionReport {
  return { tagged: indoorSkySwitch.tagged.size };
}

export function sweepIndoorSkyOcclusion(root: THREE.Object3D): number {
  return indoorSkySwitch.sweep(root);
}

export function releaseIndoorSkyOcclusion(): void {
  indoorSkySwitch.release();
}

type Authored = 'on' | 'off';

/** The chunks compile a term as authored; a tag asks for the other state. */
const tagsAt = (authored: Authored, value: number): boolean =>
  authored === 'on' ? value <= 0 : value > 0;

/** One term's define switch, held while its control asks for a tag and re-swept for late materials. */
function useDefineControl(
  term: string,
  current: number,
  control: DefineSwitch,
  authored: Authored = 'on'
): void {
  const scene = useThree((state) => state.scene);
  const [enabled, setEnabled] = useState(tagsAt(authored, current));
  const framesUntilSweep = useRef(0);
  const sweepInterval = useRef(RESWEEP_FRAMES);
  const quietSweeps = useRef(0);

  useEffect(
    () =>
      onVisualTerm(term, (value) => {
        const tagged = tagsAt(authored, value);
        // Applied synchronously so the next held frame already shows it.
        if (tagged) {
          control.sweep(scene);
          sweepInterval.current = RESWEEP_FRAMES;
          quietSweeps.current = 0;
          framesUntilSweep.current = RESWEEP_FRAMES;
        } else {
          control.release();
        }
        setEnabled(tagged);
      }),
    [scene, term, control, authored]
  );

  useEffect(() => {
    if (!enabled) return;
    control.sweep(scene);
    sweepInterval.current = RESWEEP_FRAMES;
    quietSweeps.current = 0;
    framesUntilSweep.current = RESWEEP_FRAMES;
    return () => control.release();
  }, [enabled, scene, control]);

  useFrame(() => {
    if (!enabled) return;
    framesUntilSweep.current -= 1;
    if (framesUntilSweep.current > 0) return;
    const newlyTagged = control.sweep(scene);
    const batchesSettled =
      typeof document === 'undefined' ||
      document.documentElement.dataset.millosStaticBatchesPending === '0';
    if (newlyTagged > 0 || !batchesSettled) {
      quietSweeps.current = 0;
      sweepInterval.current = RESWEEP_FRAMES;
    } else {
      quietSweeps.current += 1;
      if (quietSweeps.current >= QUIET_SWEEPS_BEFORE_BACKOFF) {
        sweepInterval.current = Math.min(MAX_RESWEEP_FRAMES, sweepInterval.current * 2);
      }
    }
    framesUntilSweep.current = sweepInterval.current;
  });
}

export function IndoorSkyOcclusion() {
  useDefineControl('litIndoorSky', INDOOR_SKY_TERM.value, indoorSkySwitch);
  useDefineControl('litSunFacing', SUN_FACING_TERM.value, sunFacingSwitch);
  useDefineControl('litNightPools', NIGHT_POOLS_TERM.value, nightPoolsSwitch);
  useDefineControl('litHallEnv', HALL_ENV_TERM.value, hallEnvSwitch);
  useDefineControl('litMezzanine', MEZZANINE_TERM.value, mezzanineSwitch);
  useDefineControl('litUplight', UPLIGHT_TERM.value, uplightSwitch, 'off');
  useDefineControl('litGlazing', GLAZING_TERM.value, glazingSwitch, 'off');
  return null;
}

export default IndoorSkyOcclusion;
