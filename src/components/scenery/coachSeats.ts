import { BUS_PORTAL } from '../../constants/publicRealmLayout';

export const COACH_ROWS = [-2.6, -1.3, 0, 1.2] as const;

// The boot rests on the deck, not on the cushion. Seat the actual trouser
// surface with 2 mm of give and leave room for the coat to twist at the back.
// The rider's local origin is behind the hip joint by 85 mm.
export function coachSeat(side: number) {
  const post = side > 0;
  const row = post ? COACH_ROWS[2] : COACH_ROWS[1];
  const origin: [number, number, number] = [
    side * 0.65,
    BUS_PORTAL.floor,
    row - (post ? 0.225 : 0.215),
  ];
  return {
    row,
    origin,
    surface: BUS_PORTAL.floor + (post ? 0.512 : 0.537),
    boot: origin[2] + (post ? 0.58 : 0.548),
    stance: post ? 0.092 : 0.111,
  };
}
