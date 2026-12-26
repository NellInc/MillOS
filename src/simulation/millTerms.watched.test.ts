import { describe, expect, it } from 'vitest';
import { bookingEnd, emptyBook, metersWork, offer, readBook, result, stepBook } from './millTerms';

const work = (overrides = {}) => ({
  grain: 0,
  packed: 0,
  shipped: 0,
  power: 0,
  screened: 0,
  premium: 0,
  ...overrides,
});

describe('an offer nobody signed, measured for the record', () => {
  it('reads the same meters as a signed one and moves no money', () => {
    const start = { ...emptyBook(), watched: [offer('grid', 0, false)] };
    let signed = { ...emptyBook(), active: offer('grid', 0, false) } as ReturnType<
      typeof emptyBook
    >;
    let unsigned: ReturnType<typeof emptyBook> = start;
    let paid = 0;
    for (let minute = 30; minute <= 150; minute += 30) {
      const tick = work({ shipped: minute === 90 ? 5000 : 0, power: 125 });
      paid += stepBook(signed, minute, 30, tick).amount;
      signed = stepBook(signed, minute, 30, tick).book;
      const step = stepBook(unsigned, minute, 30, tick);
      expect(step.amount).toBe(0);
      unsigned = step.book;
    }
    expect(paid).toBe(205);
    expect(unsigned.watched).toHaveLength(1);
    expect(unsigned.watched![0].work).toEqual(signed.closed[0].work);
    expect(result(unsigned.watched![0])).toBe(205);
    // It earns no larger offer and never counts as settled.
    expect(unsigned.invitations).toEqual([]);
    expect(unsigned.closed).toEqual([]);
  });

  it('goes on being measured beside a signed contract, and is let go eight hours after its end', () => {
    const watched = offer('growers', 0, false);
    const both = { ...emptyBook(), active: offer('grid', 10, false), watched: [watched] };
    expect(metersWork(both)).toBe(true);
    const { book } = stepBook(both, 130, 10, work({ grain: 500, shipped: 100, power: 10 }));
    expect(book.closed).toHaveLength(1);
    expect(book.watched).toHaveLength(1);
    const end = bookingEnd(watched);
    expect(stepBook(book, end + 479, 1, work()).book.watched).toHaveLength(1);
    const later = stepBook(book, end + 482, 1, work()).book;
    expect(later.watched).toBeUndefined();
    expect(metersWork(later)).toBe(false);
  });

  it('reads back from a save; an unreadable one is dropped and the book kept', () => {
    const good = offer('grid', 5, false);
    const bad = { ...offer('growers', 5, false), work: { ...good.work, grain: -1 } };
    const book = { ...emptyBook(), invitations: ['grid' as const], watched: [good, bad] };
    expect(readBook(book, 20)?.watched).toEqual([good]);
    expect(readBook({ ...book, watched: [bad] }, 20)).toEqual({
      ...emptyBook(),
      invitations: ['grid'],
    });
    expect(readBook({ ...book, watched: 'x' } as never, 20)?.invitations).toEqual(['grid']);
    // A book saved before unsigned offers were measured.
    expect(readBook(emptyBook(), 20)).toEqual(emptyBook());
  });
});
