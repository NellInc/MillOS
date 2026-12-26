import * as THREE from 'three';

/** Painted boards. World lettering, so it stays as painted in either language. */
const BOARDS = {
  books: { text: 'LOCK & LANTERN BOOKS', field: '#1f4a47', ink: '#ecd9a6', rows: 1 },
  post: { text: 'POST OFFICE', field: '#8f2a25', ink: '#f4e6c4', rows: 1 },
  tearooms: { text: 'THE COPPER KETTLE', field: '#33595c', ink: '#f3e3c2', rows: 1 },
  ironmonger: { text: 'WEIR LANE IRONMONGERS', field: '#2b2f31', ink: '#e0b45c', rows: 1 },
  flour: {
    text: 'MILLOS|FLOUR|STONE-GROUND BY THE CANAL',
    field: '#1f4f63',
    ink: '#f2e4bf',
    rows: 3,
  },
} as const;
export type Board = keyof typeof BOARDS;
const NAMES = Object.keys(BOARDS) as Board[];
const WIDTH = 1024,
  ROW = 128;
const HEIGHT = 1024;
const rowOf = (board: Board) =>
  NAMES.slice(0, NAMES.indexOf(board)).reduce((sum, name) => sum + BOARDS[name].rows, 0);

/** u0, v0, u1, v1 of a board's paint. The three-line one fills the left half of its rows. */
export function boardUv(board: Board): [number, number, number, number] {
  const top = rowOf(board) * ROW,
    { rows } = BOARDS[board];
  return [
    0.002,
    1 - (top + rows * ROW - 3) / HEIGHT,
    rows > 1 ? 0.498 : 0.998,
    1 - (top + 3) / HEIGHT,
  ];
}
export const boardField = (board: Board): string => BOARDS[board].field;

let lettering: THREE.CanvasTexture | undefined;
export function squareLettering(): THREE.Texture {
  if (lettering) return lettering;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const c = canvas.getContext('2d');
  if (c) {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const name of NAMES) {
      const { text, field, ink, rows } = BOARDS[name];
      const top = rowOf(name) * ROW;
      const width = rows > 1 ? WIDTH / 2 : WIDTH,
        height = rows * ROW;
      c.fillStyle = field;
      c.fillRect(0, top, width, height);
      c.strokeStyle = ink;
      c.lineWidth = 3;
      c.strokeRect(14, top + 14, width - 28, height - 28);
      const lines = text.split('|');
      lines.forEach((line, i) => {
        const big = rows > 1 ? [118, 128, 25][i] : 74;
        const y = rows > 1 ? top + [92, 214, 316][i] : top + height / 2 + 3;
        c.font = `bold ${big}px Georgia, serif`;
        // A signwriter's shade, down and to the right of every letter.
        c.fillStyle = 'rgba(12, 16, 16, 0.55)';
        c.fillText(line, width / 2 + big * 0.045, y + big * 0.045, width - 70);
        c.fillStyle = ink;
        c.fillText(line, width / 2, y, width - 70);
      });
    }
  }
  lettering = new THREE.CanvasTexture(canvas);
  lettering.colorSpace = THREE.SRGBColorSpace;
  lettering.anisotropy = 8;
  return lettering;
}
