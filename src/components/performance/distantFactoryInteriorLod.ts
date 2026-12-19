export const DISTANT_FACTORY_INTERIOR_LOD = {
  hideDistance: 200,
  showDistance: 190,
  sampleEveryFrames: 12,
} as const;

/**
 * Resolve distant factory-detail visibility with a ten-metre hysteresis band.
 * Distances use the factory-centred world X/Z plane because camera height does
 * not affect whether the shell occludes interior process detail.
 */
export function resolveFactoryInteriorDetailVisibility(
  currentlyVisible: boolean,
  cameraX: number,
  cameraZ: number,
  focalPixels?: number
): boolean {
  // On foot the 75-degree lens projects much less detail. Even allowing
  // 50 metres for the near end of the line, a 22 cm spout is below one
  // pixel at this distance. Retain the original gate for overview cameras.
  const hide =
    focalPixels && focalPixels > 0
      ? Math.min(DISTANT_FACTORY_INTERIOR_LOD.hideDistance, Math.max(130, 50 + 0.22 * focalPixels))
      : DISTANT_FACTORY_INTERIOR_LOD.hideDistance;
  const band =
    DISTANT_FACTORY_INTERIOR_LOD.hideDistance - DISTANT_FACTORY_INTERIOR_LOD.showDistance;
  const threshold = currentlyVisible ? hide : hide - band;

  return cameraX ** 2 + cameraZ ** 2 < threshold ** 2;
}
