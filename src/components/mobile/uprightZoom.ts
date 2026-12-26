/** As wide as the upright view may open, top to bottom, before the mill looks stretched. */
const WIDEST_UPRIGHT_FOV = 75;
const halfTan = (degrees: number) => Math.tan((degrees * Math.PI) / 360);

/**
 * How far to open the lens on a screen taller than it is wide, as a camera
 * zoom (1 leaves it alone). A camera's field of view is its height, so the
 * overview's 45 degrees left a 390 by 844 phone 59 m of mill across, less than
 * half the hall; this makes it 109 m. Landscape and square views are untouched.
 */
export function uprightZoom(fov: number, aspect: number): number {
  if (!(aspect > 0) || aspect >= 1 || !(fov > 0) || fov >= WIDEST_UPRIGHT_FOV) return 1;
  const wanted = Math.min(halfTan(fov) / aspect, halfTan(WIDEST_UPRIGHT_FOV));
  return halfTan(fov) / wanted;
}
