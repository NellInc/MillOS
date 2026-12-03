import { create } from 'zustand';
import {
  FACTORY_BOUNDS as SITE_FACTORY_BOUNDS,
  SITE_LAYOUT,
  isPointInPortalTransition,
} from '../constants/siteLayout';

/**
 * Camera Position Store
 *
 * Tracks the camera's relationship to the factory and nearby spatial cells.
 * Consumers may use this for controls, diagnostics, quality hints, and local
 * effects. It must never decide whether an authored world district exists or
 * is visible: MillOS is one continuous interior and exterior scene.
 *
 * Factory bounds (from Environment.tsx walls):
 * - X: -60 to +60 (left/right walls)
 * - Z: -50 to +50 (front/back walls)
 * - Y: 0 to 32 (floor to ceiling)
 *
 * Dock zones (open-air loading docks):
 * - Front dock (shipping): Z > 48, |X| < 12
 * - Back dock (receiving): Z < -48, |X| < 12
 * - Side doorways: At X = ±60, Z = ±20 (3m wide openings)
 */

// Factory boundary constants
export const FACTORY_BOUNDS = SITE_FACTORY_BOUNDS;

// Dock opening dimensions (for transition zone detection)
export const DOCK_OPENINGS = {
  frontDock: {
    z: SITE_LAYOUT.portals.shipping.centre[2],
    halfWidth: SITE_LAYOUT.portals.shipping.halfWidth,
  },
  backDock: {
    z: SITE_LAYOUT.portals.receiving.centre[2],
    halfWidth: SITE_LAYOUT.portals.receiving.halfWidth,
  },
  transitionDepth: SITE_LAYOUT.portals.shipping.transitionDepth,
} as const;

interface CameraPositionStore {
  /** Whether the camera is currently inside the factory bounds */
  isCameraInside: boolean;
  /** Whether the camera is in a dock transition zone (show both interior + exterior) */
  isCameraInDockZone: boolean;
  /** Spatial cells near the current view, for diagnostics and quality hints only. */
  visibleCells: string[];
  /** Update the camera inside/outside state */
  setIsCameraInside: (inside: boolean) => void;
  /** Update the dock zone state */
  setIsCameraInDockZone: (inDockZone: boolean) => void;
  setVisibleCells: (cells: string[]) => void;
}

export const useCameraPositionStore = create<CameraPositionStore>((set) => ({
  // Default to inside (most common starting position)
  isCameraInside: true,
  isCameraInDockZone: false,
  visibleCells: ['interior'],
  setIsCameraInside: (inside) =>
    set((state) => (state.isCameraInside === inside ? state : { isCameraInside: inside })),
  setIsCameraInDockZone: (inDockZone) =>
    set((state) =>
      state.isCameraInDockZone === inDockZone ? state : { isCameraInDockZone: inDockZone }
    ),
  setVisibleCells: (visibleCells) =>
    set((state) =>
      state.visibleCells.length === visibleCells.length &&
      state.visibleCells.every((cell, index) => cell === visibleCells[index])
        ? state
        : { visibleCells }
    ),
}));

/**
 * Check if a position is inside the factory bounds
 * Includes a small buffer to prevent flickering at boundaries
 */
export const isPositionInsideFactory = (
  x: number,
  y: number,
  z: number,
  bufferOverride?: number
): boolean => {
  const buffer =
    typeof bufferOverride === 'number' && Number.isFinite(bufferOverride) ? bufferOverride : 2;
  return (
    x >= FACTORY_BOUNDS.minX + buffer &&
    x <= FACTORY_BOUNDS.maxX - buffer &&
    z >= FACTORY_BOUNDS.minZ + buffer &&
    z <= FACTORY_BOUNDS.maxZ - buffer &&
    y >= FACTORY_BOUNDS.minY &&
    y <= FACTORY_BOUNDS.maxY + buffer
  );
};

/**
 * Check if a position is in a dock transition zone
 * These are areas near open dock openings where both interior
 * and exterior should be visible simultaneously
 */
export const isPositionInDockZone = (x: number, z: number): boolean => {
  return (
    isPointInPortalTransition(SITE_LAYOUT.portals.shipping, x, z) ||
    isPointInPortalTransition(SITE_LAYOUT.portals.receiving, x, z)
  );
};
