/**
 * Smooth painted steel for the machines (art entry B10).
 *
 * THE TILES. Close to, the black service doors, the grey sifter casing, the
 * packers and the trim all showed a regular grid, as if faced with bathroom
 * tiles. Two shared pictures drew it: the shell's 4-panel pressed-metal normal
 * (`generateMachinePanelNormal`) and the brushed-stock ORM, whose occlusion
 * channel carries the same panel lines. Both are cut for a 12 m sheet of
 * cladding. On a 1.6 m door they are a pattern no sheet-metal shop makes, and
 * the door's real seams were lost among the false ones.
 *
 * Painted steel is flat with a very fine orange peel. Its only lines are the
 * edges of its own parts, so those are modelled (`machineDoorCraft.ts`) and
 * nothing is printed on the sheet between them.
 *
 * Every slot that held a map still holds one, so the shader program does not
 * change with the switch; with the switch at 0 each material holds the very
 * objects and numbers it was made with.
 */
import * as THREE from 'three';

interface Paint {
  /** Relief of the orange peel. Below 0.35 it shows only along a highlight's edge. */
  readonly peel?: number;
  /** Swap the brushed-stock ORM for even satin. The mean roughness is the same (0.58). */
  readonly satin?: true;
  readonly roughness?: number;
  readonly envMapIntensity?: number;
}

/** Which materials are painted sheet, and how each is finished. */
export const SMOOTH_PAINT = {
  /** The black doors: a satin black that holds a soft highlight, not a matt void. */
  recess: { peel: 0.2, satin: true, roughness: 0.7, envMapIntensity: 1.15 },
  sifter: { peel: 0.24 },
  packer: { peel: 0.2 },
  packerTrim: { peel: 0.26, satin: true },
  millTrim: { peel: 0.26, satin: true },
  millPanel: { satin: true },
  sifterTray: { satin: true },
  siloLeg: { satin: true },
  maintenancePlate: { satin: true },
  motor: { satin: true },
} as const satisfies Record<string, Paint>;

export interface PaintMaps {
  /** Fine orange peel, already tiled. */
  readonly peel: THREE.Texture;
  /** Even satin roughness with no occlusion, already tiled. */
  readonly satin: THREE.Texture;
}

/** A listener for the switch: 0 is every material exactly as it was made. */
export function smoothPaint(
  materials: Readonly<Record<keyof typeof SMOOTH_PAINT, THREE.MeshStandardMaterial>>,
  maps: PaintMaps
): (strength: number) => void {
  const coats = (Object.entries(SMOOTH_PAINT) as [keyof typeof SMOOTH_PAINT, Paint][]).map(
    ([name, paint]) => {
      const material = materials[name];
      return {
        material,
        paint,
        normalMap: material.normalMap,
        roughnessMap: material.roughnessMap,
        aoMap: material.aoMap,
        relief: material.normalScale.x,
        roughness: material.roughness,
        env: material.envMapIntensity,
      };
    }
  );
  return (strength) => {
    const t = THREE.MathUtils.clamp(strength, 0, 1);
    const on = t > 0;
    for (const { material, paint, ...made } of coats) {
      const satin = on && paint.satin;
      if (made.normalMap && paint.peel !== undefined) {
        material.normalMap = on ? maps.peel : made.normalMap;
        material.normalScale.setScalar(THREE.MathUtils.lerp(made.relief, paint.peel, t));
      }
      if (made.roughnessMap) material.roughnessMap = satin ? maps.satin : made.roughnessMap;
      if (made.aoMap) material.aoMap = satin ? maps.satin : made.aoMap;
      material.roughness = THREE.MathUtils.lerp(
        made.roughness,
        paint.roughness ?? made.roughness,
        t
      );
      material.envMapIntensity = THREE.MathUtils.lerp(
        made.env,
        paint.envMapIntensity ?? made.env,
        t
      );
    }
  };
}
