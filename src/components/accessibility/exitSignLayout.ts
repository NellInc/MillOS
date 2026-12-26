/**
 * THE FOUR EXIT SIGNS (art entry A16): where they hang and how bright they are.
 *
 * Every way out of the hall has one lit running-figure sign over it. In a drill
 * the sign of an exit that has not been checked yet swells and fades, and the lamp
 * under it is amber; once its zone is checked the sign holds steady and bright and
 * the lamp is green. That is all the drill shows at the doors (D-010: exits being
 * checked, never people leaving).
 */
import { PERSONNEL_DOORS } from '../../constants/accessibilityLayout';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { artOn } from '../../runtime/artSwitches';

export interface ExitSignPlace {
  /** The zone in `SERVICE_EGRESS_POINTS` whose exit it hangs over. */
  readonly zone: 'front' | 'back' | 'west' | 'east';
  /** Middle of the lit face, and the yaw it faces into the hall with. */
  readonly at: readonly [number, number, number];
  readonly yaw: number;
  /** Width of the face; it is half as high. */
  readonly width: number;
}

/**
 * Inner face of the service doors' steel head, from the wall line: the brackets on the
 * girder (`SERVICE_DOOR.stiffener`), or the old boxes (`buildFactoryPortalFrames`).
 * ART endFloor: the second number goes when endFloor is on for good.
 */
const SERVICE_HEAD_FACE = artOn('endFloor') ? 0.405 : 0.64 + 0.45;
/** The box behind a face. */
export const SIGN_BOX_DEPTH = 0.08;

const service = (zone: 'west' | 'east'): ExitSignPlace => {
  const { centre, normal, height } =
    SITE_LAYOUT.portals[zone === 'west' ? 'westService' : 'eastService'];
  return {
    zone,
    at: [
      centre[0] - normal[0] * (SERVICE_HEAD_FACE + SIGN_BOX_DEPTH + 0.001),
      height + 0.36,
      centre[2],
    ],
    yaw: normal[0] < 0 ? Math.PI / 2 : -Math.PI / 2,
    width: 1.04,
  };
};

export const EXIT_SIGNS: readonly ExitSignPlace[] = [
  ...PERSONNEL_DOORS.map(
    (door): ExitSignPlace => ({
      zone: door.id,
      at: [door.x, 2.78, door.wallZ - door.outward * (0.26 + 0.041)],
      yaw: door.outward > 0 ? Math.PI : 0,
      width: 0.6,
    })
  ),
  service('west'),
  service('east'),
];

/** Swells and fades in this many seconds: far slower than the three flashes a second that harm. */
export const SIGN_PULSE_SECONDS = 1.6;
export const SIGN_LEVEL = { everyday: 1, low: 0.45, high: 1.7, checked: 1.7, still: 0.5 } as const;

export type SignState = 'everyday' | 'waiting' | 'checked';

/** What a zone's sign has to say. A zone the drill does not cover keeps its everyday sign. */
export function signState(
  zone: string,
  drillZones: readonly string[] | null,
  verified: readonly string[]
): SignState {
  if (!drillZones?.includes(zone)) return 'everyday';
  return verified.includes(zone) ? 'checked' : 'waiting';
}

/** The sign's brightness at `seconds` on the render clock. Reduced motion holds a waiting sign dim. */
export function signLevel(state: SignState, seconds: number, reducedMotion: boolean): number {
  if (state === 'everyday') return SIGN_LEVEL.everyday;
  if (state === 'checked') return SIGN_LEVEL.checked;
  if (reducedMotion) return SIGN_LEVEL.still;
  const wave = 0.5 - 0.5 * Math.cos((seconds / SIGN_PULSE_SECONDS) * Math.PI * 2);
  return SIGN_LEVEL.low + (SIGN_LEVEL.high - SIGN_LEVEL.low) * wave;
}
