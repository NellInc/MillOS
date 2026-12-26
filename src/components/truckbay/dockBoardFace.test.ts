import { describe, expect, it } from 'vitest';
import { DOCK_END_PLANS } from '../infrastructure/dockEndWall';
import { boardLamps, DOCK_BOARD, DOCK_BOARD_FACE, paintBoard } from './dockBoardFace';
import { DOCK_DOORWAY, DOCK_V } from './dockDoorParts';
import { DOCK_WALL } from '../infrastructure/dockEndWall';
import { dockLampBoardMessages } from './DockLampBoard.messages';

const wordsIn = (locale: 'en' | 'pt-BR') =>
  Object.values(dockLampBoardMessages[locale]).map((text) =>
    String(text).replace('{minutes}', '188')
  );

describe('the lamp board at each dock (B8)', () => {
  it('has a lamp shape for every letter of both languages, and room for every word', () => {
    for (const locale of ['en', 'pt-BR'] as const)
      for (const word of wordsIn(locale)) {
        expect(word.length * 6 - 1).toBeLessThanOrEqual(DOCK_BOARD.columns - 2);
        for (const letter of word.replace(/ /g, ''))
          expect(boardLamps([letter]).some(Boolean), letter).toBe(true);
      }
  });

  it('keeps two lines apart and both on the board', () => {
    const lamps = boardLamps(['CLEAR', 'NEXT 12 MIN']);
    const rows = Array.from({ length: DOCK_BOARD.rows }, (_, row) =>
      lamps.slice(row * DOCK_BOARD.columns, (row + 1) * DOCK_BOARD.columns).some(Boolean)
    );
    expect(rows.slice(2, 16).every(Boolean)).toBe(true);
    expect(rows.slice(16, 19).some(Boolean)).toBe(false);
    expect(rows.slice(19, 26).every(Boolean)).toBe(true);
    expect(boardLamps([]).some(Boolean)).toBe(false);
  });

  it('gives the English words and most Brazilian ones the big letters', () => {
    const across = (word: string) => {
      const lamps = boardLamps([word]);
      const lit = Array.from(lamps.keys()).filter((i) => lamps[i]);
      const columns = lit.map((i) => i % DOCK_BOARD.columns);
      return Math.max(...columns) - Math.min(...columns) + 1;
    };
    for (const word of ['UNLOADING', 'DEPARTING', 'INCOMING', 'CHEGANDO', 'CARREGANDO'])
      expect(across(word), word).toBeGreaterThan(word.length * 10);
    expect(across('DESCARREGANDO')).toBeLessThan(DOCK_BOARD.columns);
  });

  it('paints it the right way up, lit lamps brighter than dark ones', () => {
    const { columns, rows, pixels } = DOCK_BOARD;
    const data = new Uint8Array(columns * rows * pixels * pixels * 4);
    paintBoard(['L'], data);
    const lamps = boardLamps(['L']);
    const red = (column: number, row: number) => {
      const y = rows * pixels - 1 - (row * pixels + pixels / 2);
      return data[(y * columns * pixels + column * pixels + pixels / 2) * 4];
    };
    for (let i = 0; i < lamps.length; i += 1) {
      const value = red(i % columns, Math.floor(i / columns));
      if (lamps[i]) expect(value).toBeGreaterThan(200);
      else expect(value).toBeLessThan(80);
    }
  });

  it("hangs on the brick between the door's track and the next column, at both docks", () => {
    const half = DOCK_BOARD.width / 2;
    expect(DOCK_BOARD.wall).toBeCloseTo(DOCK_WALL.inner - DOCK_V, 6);
    expect(DOCK_BOARD.x + half).toBeLessThan(-DOCK_DOORWAY.half - 0.24);
    for (const plan of Object.values(DOCK_END_PLANS))
      expect(DOCK_BOARD.x - half).toBeGreaterThan(Math.min(...plan.columns) + 0.2);
    expect(DOCK_BOARD_FACE.width).toBeLessThan(DOCK_BOARD.width);
    expect(DOCK_BOARD_FACE.height).toBeLessThan(DOCK_BOARD.height);
    // Over anybody's head.
    expect(DOCK_BOARD.y - DOCK_BOARD.height / 2).toBeGreaterThan(2.4);
  });
});
