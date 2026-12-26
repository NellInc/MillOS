/**
 * THE HAULIER'S BADGE ON THE GRAIN LORRY (art entry D6). Its printed mark holds
 * two beans split down the middle, which read as coffee. Here an ear of wheat
 * stands in their place, on the same field and in the same gold.
 */

/** Everything below is in the printed picture's own pixels, 1536 x 371. */
const PICTURE_WIDTH = 1536;
const FIELD = '#124236';
const GOLD = '#dca638';
const PALE = '#f0cd78';
/** The two beans: middle, half length and width, and turn. */
const BEANS = [
  [143, 198, 74, 52, 0.93],
  [206, 143, 60, 36, 1.08],
] as const;

/** The ear: where its stem leaves the field, where its top grain begins, and its pairs of grains. */
export const EAR = { foot: [160, 270], bend: [160, 210], tip: [178, 128], pairs: 4 } as const;

/** A point up the ear, 0 at the foot and 1 at the tip, and the way it runs there. */
export function alongEar(t: number): { x: number; y: number; turn: number } {
  const { foot, bend, tip } = EAR;
  const s = 1 - t;
  const dx = 2 * (s * (bend[0] - foot[0]) + t * (tip[0] - bend[0]));
  const dy = 2 * (s * (bend[1] - foot[1]) + t * (tip[1] - bend[1]));
  return {
    x: s * s * foot[0] + 2 * s * t * bend[0] + t * t * tip[0],
    y: s * s * foot[1] + 2 * s * t * bend[1] + t * t * tip[1],
    turn: Math.atan2(dy, dx),
  };
}

/** One grain: a drop, its foot at the origin of (x, y) and its point along `turn`. */
function grain(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  turn: number,
  long: number,
  wide: number
) {
  context.save();
  context.translate(x, y);
  context.rotate(turn);
  context.beginPath();
  context.moveTo(0, 0);
  context.bezierCurveTo(long * 0.2, -wide, long * 0.7, -wide * 0.9, long, 0);
  context.bezierCurveTo(long * 0.7, wide * 0.9, long * 0.2, wide, 0, 0);
  context.fill();
  context.restore();
}

/** Paints the ear over the beans of a mark already drawn at (left, top), `width` wide. */
export function paintEarOfWheat(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number
): void {
  const k = width / PICTURE_WIDTH;
  context.save();
  context.translate(left, top);
  context.scale(k, k);
  context.fillStyle = FIELD;
  for (const [x, y, long, wide, turn] of BEANS) {
    context.beginPath();
    context.ellipse(x, y, long, wide, turn, 0, Math.PI * 2);
    context.fill();
  }
  context.strokeStyle = GOLD;
  context.lineCap = 'round';
  context.lineWidth = 9;
  context.beginPath();
  context.moveTo(EAR.foot[0], EAR.foot[1]);
  context.quadraticCurveTo(EAR.bend[0], EAR.bend[1], EAR.tip[0], EAR.tip[1]);
  context.stroke();
  for (let i = 0; i < EAR.pairs; i += 1) {
    const at = alongEar(0.26 + (0.62 * i) / (EAR.pairs - 1));
    for (const side of [-1, 1]) {
      context.fillStyle = side < 0 ? PALE : GOLD;
      grain(context, at.x, at.y, at.turn + side * 0.6, 56 - 3 * i, 16);
    }
  }
  const last = alongEar(1);
  context.fillStyle = GOLD;
  grain(context, last.x, last.y + 6, last.turn, 50, 17);
  context.restore();
}
