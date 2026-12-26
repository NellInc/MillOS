/** Numbers the spots that the corners of a shape stand at: all of a corner that a shadow map has a use for. */
export function createSpots() {
  let places = new Float32Array(0);
  /** The same again, to be told apart by their bits: one that is no number is still found again. */
  let bits = new Int32Array(0);
  /** By what a spot's numbers hash to: which spot, or -1. */
  let cells = new Int32Array(0);
  let mask = 0;
  let count = 0;

  return {
    /** Start on a shape of so many corners. */
    begin(corners: number): void {
      // At most three quarters full, were no two at one spot: there is always a free cell, and never far.
      const size = 2 ** Math.ceil(Math.log2((corners * 4) / 3 + 1));
      if (cells.length < size) cells = new Int32Array(size);
      if (places.length < (corners + 1) * 3) {
        places = new Float32Array((corners + 1) * 3);
        bits = new Int32Array(places.buffer);
      }
      cells.fill(-1, 0, size);
      mask = size - 1;
      count = 0;
    },
    /** The number of a corner's spot. The first spot is 0, and a new one the next. */
    at(x: number, y: number, z: number): number {
      const i = count * 3;
      // A zero is a zero, whatever its sign.
      places[i] = x + 0;
      places[i + 1] = y + 0;
      places[i + 2] = z + 0;
      const a = bits[i];
      const b = bits[i + 1];
      const c = bits[i + 2];
      // Round numbers have nothing but zeros in their low bits, so the high ones are folded in.
      let hash = Math.imul(a, 0x9e3779b1);
      hash = Math.imul(hash ^ (hash >>> 15) ^ b, 0x9e3779b1);
      hash = Math.imul(hash ^ (hash >>> 15) ^ c, 0x9e3779b1);
      let cell = (hash ^ (hash >>> 15)) & mask;
      for (; cells[cell] >= 0; cell = (cell + 1) & mask) {
        const j = cells[cell] * 3;
        if (bits[j] === a && bits[j + 1] === b && bits[j + 2] === c) return cells[cell];
      }
      return (cells[cell] = count++);
    },
    /** How many there are. */
    get count(): number {
      return count;
    },
    /** Where they are, three numbers to each. */
    places: (): Float32Array => places.subarray(0, count * 3),
  };
}
