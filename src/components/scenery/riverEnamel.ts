import * as THREE from 'three';
import { createColorDataTexture } from '../../utils/textureGenerator';
const ink = '#122e3b',
  chalk = '#fff4cc',
  blue = '#286979',
  amber = '#edaa38';

// Enamel artwork uses millimetres. Resolve the cut colours once onto a
// single sheet: steep views need mip filtering, and interleaved colour
// layers on a lectern glitter from the other side of the water.
function plate(width: number, height: number) {
  const shapes: { layer: number; shade: string; points: number[] }[] = [];
  const inlay = { left: 0, cut, oval, print };
  function cut(layer: number, shade: string, ...points: number[]) {
    for (let i = 0; i < points.length; i += 2) points[i] += inlay.left;
    shapes.push({ layer, shade, points });
  }
  function print() {
    const pixels = new Uint8Array(width * height * 4);
    const packed = new Uint32Array(pixels.buffer);
    const inkWord = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return new Uint32Array(new Uint8Array([n >> 16, n >> 8, n, 255]).buffer)[0];
    };
    packed.fill(inkWord('#e8e0cc'));
    const stops: number[] = [];
    for (const { shade, points: p } of shapes.sort((a, b) => a.layer - b.layer)) {
      const ys = p.filter((_, i) => i % 2);
      const start = Math.max(0, Math.floor(Math.min(...ys))),
        end = Math.min(height, Math.ceil(Math.max(...ys)));
      const word = inkWord(shade);
      for (let row = start; row < end; row++) {
        const y = row + 0.5,
          offset = (height - 1 - row) * width;
        stops.length = 0;
        for (let i = 0; i < p.length; i += 2) {
          const j = (i + 2) % p.length;
          if (p[i + 1] > y !== p[j + 1] > y)
            stops.push(p[i] + ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]));
        }
        stops.sort((a, b) => a - b);
        for (let i = 0; i < stops.length; i += 2) {
          const x0 = Math.max(0, Math.round(stops[i])),
            x1 = Math.min(width, Math.round(stops[i + 1]));
          packed.fill(word, offset + x0, offset + x1);
        }
      }
    }
    const map = createColorDataTexture(pixels, width, height);
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    return {
      geometry: new THREE.PlaneGeometry(width / 1000, height / 1000),
      material: new THREE.MeshStandardMaterial({ map, roughness: 0.65, metalness: 0.035 }),
    };
  }

  function oval(
    layer: number,
    shade: string,
    x: number,
    y: number,
    rx: number,
    ry = rx,
    facets = 14
  ) {
    const p: number[] = [];
    for (let i = 0; i < facets; i++) {
      const a = (i * Math.PI) / (facets / 2);
      p.push(x + rx * Math.cos(a), y + ry * Math.sin(a));
    }
    cut(layer, shade, ...p);
  }

  return inlay;
}

// Wildlife triptych. Retain the existing title and species key.
function riverEnamel() {
  const inlay = plate(894, 204);
  const { cut, oval } = inlay;
  function scene(offset: number, sky: string, reed: string, sun: number) {
    inlay.left = offset + 447;
    cut(0, ink, 0, 14, 14, 0, 264, 0, 278, 14, 278, 190, 264, 204, 14, 204, 0, 190);
    cut(1, sky, 5, 16, 16, 5, 262, 5, 273, 16, 273, 188, 262, 199, 16, 199, 5, 188);
    oval(2, '#ffe4a1', sun, 53, 32);
    cut(3, reed, 5, 123, 40, 101, 88, 114, 155, 88, 235, 103, 273, 86, 273, 168, 5, 168);
    cut(4, blue, 5, 139, 273, 139, 273, 188, 262, 199, 16, 199, 5, 188);
    for (let i = 0; i < 4; i++) {
      const x = 22 + ((i * 67 + sun) % 152),
        y = 148 + i * 13;
      cut(5, '#8bc5b3', x, y, x + 44, y - 3, x + 78, y, x + 25, y + 2);
    }
    // A couple of overhanging sedge leaves frame each waterline.
    for (const x of [10, 268]) {
      const sign = x < 100 ? 1 : -1;
      cut(6, '#18544f', x, 188, x, 94, x + sign * 12, 161, x + sign * 32, 122, x + sign * 11, 193);
    }
  }

  // Common kingfisher, poised on a willow snag.
  scene(-447, '#96c7bf', '#4b9081', 210);
  cut(
    7,
    '#76452a',
    18,
    192,
    78,
    153,
    62,
    128,
    87,
    148,
    197,
    119,
    213,
    106,
    207,
    124,
    115,
    159,
    72,
    193
  );
  cut(
    8,
    ink,
    39,
    149,
    66,
    116,
    86,
    73,
    85,
    62,
    71,
    49,
    100,
    49,
    123,
    24,
    151,
    19,
    171,
    30,
    186,
    46,
    255,
    78,
    179,
    64,
    160,
    79,
    154,
    113,
    130,
    138,
    101,
    142,
    58,
    157
  );
  cut(
    9,
    '#ee7420',
    98,
    132,
    140,
    68,
    166,
    70,
    152,
    111,
    128,
    133,
    118,
    136,
    126,
    150,
    115,
    151,
    110,
    138
  );
  cut(10, chalk, 135, 75, 153, 56, 175, 62, 162, 77, 154, 94, 143, 83);
  cut(10, '#136c99', 58, 137, 91, 79, 111, 65, 134, 72, 136, 97, 104, 119);
  cut(11, '#36b7c6', 70, 117, 87, 76, 108, 56, 81, 53, 126, 29, 153, 24, 171, 39, 130, 45, 114, 64);
  cut(11, '#f88731', 112, 50, 152, 48, 139, 61, 128, 63);
  cut(11, blue, 75, 122, 110, 83, 131, 76, 119, 95);
  for (let i = 0; i < 3; i++)
    cut(12, '#95e0db', 90 + i * 11, 104 - i * 4, 112 + i * 9, 78 - i * 2, 110 + i * 10, 88 - i * 2);
  oval(12, ink, 159, 47, 8);
  oval(13, chalk, 161, 45, 3);

  // Grey heron. Leave sky between the S of the neck and the folded wing.
  scene(-139, '#f6ce8d', '#84966d', 66);
  cut(7, '#d28a2a', 142, 120, 146, 120, 141, 175, 117, 180, 136, 173);
  cut(7, '#e9aa49', 156, 121, 162, 118, 184, 149, 154, 175, 178, 148);
  cut(
    8,
    ink,
    105,
    78,
    119,
    56,
    106,
    47,
    81,
    46,
    98,
    26,
    122,
    24,
    168,
    42,
    123,
    36,
    142,
    54,
    130,
    76,
    180,
    89,
    238,
    136,
    150,
    139,
    104,
    126,
    91,
    100
  );
  cut(
    9,
    chalk,
    92,
    38,
    108,
    29,
    123,
    36,
    133,
    53,
    112,
    88,
    126,
    102,
    119,
    128,
    99,
    117,
    98,
    97,
    123,
    55,
    111,
    42
  );
  cut(10, '#879dab', 115, 98, 145, 82, 171, 90, 213, 125, 170, 118, 186, 129, 143, 122, 124, 114);
  cut(11, '#d5d9d9', 128, 94, 151, 84, 175, 95, 200, 117, 159, 101, 153, 107);
  cut(10, amber, 24, 51, 93, 36, 99, 42, 83, 45);
  oval(11, amber, 105, 36, 5);
  oval(12, ink, 104, 36, 2.8);

  // A swimming otter. A double wake breaks across the lower edge of the coat.
  scene(169, '#9fbabf', '#749668', 215);
  const coat = '#673d2e',
    fur = '#9d6140',
    cream = '#f6d69b';
  cut(7, coat, 97, 131, 137, 107, 184, 102, 211, 110, 246, 143, 211, 146, 171, 142, 119, 153);
  cut(8, fur, 132, 118, 162, 106, 196, 110, 213, 123, 177, 117);
  oval(8, coat, 60, 85, 17, 19);
  oval(8, coat, 160, 83, 16, 18);
  oval(9, coat, 110, 105, 61, 52);
  oval(10, fur, 107, 91, 51, 35);
  oval(11, cream, 100, 126, 48, 27);
  oval(12, '#402623', 95, 136, 14, 6);
  for (const s of [-1, 1]) {
    oval(12, chalk, 96 + s * 15, 122, 21, 14);
    oval(12, '#201e22', 102 + s * 27, 99, 7, 8);
    oval(13, chalk, 104 + s * 27, 96, 2.6);
    for (let i = 0; i < 3; i++)
      cut(13, chalk, 96 + s * 29, 119 + 5 * i, 96 + s * 66, 109 + 15 * i, 96 + s * 30, 122 + 5 * i);
  }
  cut(14, '#241c20', 82, 113, 88, 108, 103, 108, 110, 113, 100, 123, 91, 123);
  cut(15, '#6eb6ad', 38, 145, 148, 154, 202, 143, 235, 151, 138, 165, 79, 159);
  cut(16, chalk, 29, 151, 72, 152, 116, 162, 54, 157);
  return inlay.print();
}

// Side elevation of Flourish and the adjoining length of canal. The plan
// runs upstream to downstream: footbridge, west berth, mitre gates.
function wharfEnamel() {
  const { cut, oval, print } = plate(1060, 386);
  const claret = '#ab3831',
    dark = '#0f474a',
    gold = '#f2ba51';
  function panel(x: number, w: number, shade: string) {
    cut(0, ink, x, 0, x + w, 0, x + w, 386, x, 386);
    cut(1, shade, x + 6, 6, x + w - 6, 6, x + w - 6, 380, x + 6, 380);
  }
  panel(0, 728, '#f79f70');
  oval(2, '#fff1ab', 534, 110, 84, 84, 24);
  cut(3, chalk, 18, 63, 93, 56, 138, 57, 177, 63, 254, 65, 137, 67);
  cut(3, chalk, 355, 81, 386, 75, 502, 76, 554, 85, 443, 80);
  cut(
    4,
    '#546d82',
    6,
    115,
    85,
    93,
    122,
    100,
    262,
    29,
    299,
    67,
    336,
    57,
    432,
    113,
    508,
    99,
    590,
    119,
    661,
    85,
    722,
    91,
    722,
    214,
    6,
    214
  );
  cut(
    5,
    '#ffeac9',
    195,
    63,
    262,
    29,
    299,
    67,
    336,
    57,
    380,
    83,
    344,
    72,
    335,
    80,
    319,
    70,
    284,
    79,
    262,
    48,
    246,
    71,
    235,
    56
  );
  cut(
    6,
    '#3c6463',
    6,
    109,
    153,
    145,
    221,
    111,
    251,
    118,
    316,
    101,
    417,
    150,
    537,
    125,
    605,
    139,
    722,
    111,
    722,
    226,
    6,
    226
  );
  cut(7, '#89a061', 6, 145, 100, 152, 258, 154, 421, 166, 603, 154, 722, 139, 722, 235, 6, 235);
  for (const [x, h, w] of [
    [38, 121, 28],
    [75, 163, 24],
    [103, 91, 34],
    [624, 84, 34],
    [659, 135, 31],
    [698, 96, 21],
  ]) {
    cut(8, dark, x - w, 216, x, 216 - h, x + w, 216);
  }
  // Mill clock tower, arcade and lantern roof.
  cut(
    8,
    '#a94b36',
    125,
    219,
    125,
    161,
    153,
    148,
    201,
    148,
    201,
    117,
    243,
    117,
    243,
    148,
    300,
    148,
    324,
    161,
    324,
    219
  );
  cut(9, ink, 119, 163, 153, 141, 201, 141, 201, 154, 153, 154);
  cut(9, ink, 191, 119, 222, 93, 253, 119);
  cut(9, ink, 243, 141, 300, 141, 331, 162, 297, 154, 243, 154);
  oval(9, chalk, 222, 136, 12);
  cut(10, ink, 220, 126, 223, 126, 223, 135, 230, 140, 229, 142, 220, 137);
  for (let x = 138; x < 315; x += 21)
    cut(9, chalk, x, 185, x, 166, x + 5, 162, x + 11, 166, x + 11, 185);
  cut(10, blue, 6, 206, 722, 206, 722, 380, 6, 380);
  cut(11, '#549d9b', 6, 207, 291, 209, 247, 215, 175, 218, 201, 226, 6, 241);
  cut(
    11,
    '#efb66b',
    389,
    209,
    707,
    208,
    533,
    221,
    619,
    222,
    591,
    229,
    544,
    230,
    656,
    253,
    565,
    258
  );
  cut(11, '#194758', 102, 322, 669, 296, 609, 327, 406, 332, 567, 347, 233, 349);
  cut(12, '#c46945', 215, 311, 533, 310, 482, 323, 545, 327, 327, 328, 389, 323, 277, 320);
  for (const [x, y, w] of [
    [23, 294, 74],
    [34, 354, 193],
    [487, 361, 118],
    [355, 334, 206],
    [634, 326, 70],
    [31, 254, 90],
  ])
    cut(13, '#9bd8bf', x, y, x + w * 0.28, y - 4, x + w, y, x + w * 0.39, y + 3);
  // Raised bow, counter stern and fine double rubbing strake.
  cut(
    14,
    ink,
    75,
    240,
    228,
    249,
    551,
    249,
    640,
    228,
    676,
    220,
    660,
    254,
    598,
    309,
    151,
    309,
    92,
    284
  );
  cut(15, gold, 83, 250, 179, 260, 556, 260, 663, 235, 659, 243, 557, 267, 178, 267, 86, 257);
  cut(15, claret, 121, 293, 611, 293, 597, 309, 152, 309);
  cut(15, claret, 171, 254, 179, 184, 540, 184, 566, 253);
  cut(16, ink, 160, 189, 178, 176, 545, 176, 563, 189);
  cut(16, gold, 176, 241, 557, 241, 560, 248, 175, 248);
  cut(15, ink, 335, 180, 330, 125, 357, 125, 353, 180);
  cut(17, gold, 329, 133, 357, 133, 356, 140, 330, 140);
  cut(16, ink, 193, 241, 194, 196, 233, 196, 233, 241);
  cut(17, '#7ab7b1', 200, 200, 227, 200, 227, 221, 200, 221);
  for (const x of [275, 343, 411, 479]) {
    oval(17, gold, x, 215, 19);
    oval(18, '#195268', x, 215, 13);
    cut(19, chalk, x - 11, 215, x - 7, 207, x, 203, x + 7, 205);
  }
  cut(16, ink, 484, 176, 484, 155, 497, 145, 510, 156, 510, 176);
  cut(17, gold, 489, 158, 505, 158, 505, 170, 489, 170);
  for (const x of [104, 605]) {
    oval(16, dark, x, 277, 17);
    oval(17, '#da9946', x, 277, 9);
  }
  cut(16, ink, 98, 246, 98, 196, 57, 185, 57, 177, 108, 189, 108, 246);
  cut(17, gold, 57, 185, 57, 177, 88, 184, 87, 192);
  // A north-up plan, 2.55 mm per metre along the reach. Lettering stays
  // on the real enamel title. The compass, bridge and gates are silhouettes.
  panel(746, 314, '#eedeaf');
  cut(2, '#aab477', 752, 6, 862, 6, 862, 85, 799, 129, 752, 127);
  cut(2, '#95ad70', 752, 144, 807, 149, 869, 98, 869, 269, 752, 285);
  cut(2, '#b8b269', 752, 303, 871, 285, 873, 380, 752, 380);
  cut(2, '#9aaf7b', 946, 9, 1054, 9, 1054, 101, 946, 123);
  cut(2, '#bcb477', 946, 142, 1054, 117, 1054, 199, 946, 227);
  cut(2, '#91ac74', 946, 242, 1054, 217, 1054, 380, 946, 380);
  cut(
    3,
    '#9b7042',
    789,
    6,
    809,
    6,
    861,
    118,
    861,
    195,
    876,
    207,
    876,
    248,
    792,
    380,
    772,
    380,
    855,
    239,
    853,
    213,
    844,
    201,
    844,
    127
  );
  cut(3, dark, 872, 6, 928, 6, 928, 380, 872, 380);
  cut(4, '#318497', 878, 6, 922, 6, 922, 380, 878, 380);
  cut(5, '#8ac5bd', 908, 21, 917, 83, 909, 206, 914, 279, 907, 353, 902, 243);
  const north = 202;
  const at = (z: number) => north + z * 2.55;
  const bridge = at(-50),
    berth = at(15),
    lock = at(50);
  cut(6, ink, 821, bridge - 11, 969, bridge - 11, 969, bridge + 11, 821, bridge + 11);
  cut(7, chalk, 829, bridge - 5, 963, bridge - 5, 963, bridge + 5, 829, bridge + 5);
  cut(
    6,
    ink,
    869,
    lock - 15,
    900,
    lock - 3,
    931,
    lock - 15,
    931,
    lock - 4,
    900,
    lock + 8,
    869,
    lock - 4
  );
  cut(6, ink, 879, berth - 23, 894, berth - 23, 894, berth + 14, 887, berth + 23, 879, berth + 14);
  cut(7, claret, 882, berth - 18, 891, berth - 18, 891, berth + 8, 882, berth + 8);
  oval(8, ink, 852, berth, 15);
  oval(9, chalk, 852, berth, 11);
  oval(10, claret, 852, berth, 7);
  oval(4, chalk, 990, 175, 39);
  oval(5, ink, 990, 175, 33);
  oval(6, chalk, 990, 175, 29);
  cut(7, ink, 990, 124, 997, 168, 1031, 175, 997, 182, 990, 218, 983, 182, 949, 175, 983, 168);
  cut(8, claret, 990, 124, 990, 175, 983, 168);
  oval(9, gold, 990, 175, 6);
  for (const [x, y] of [
    [821, 184],
    [799, 167],
    [779, 196],
    [1001, 264],
    [1016, 287],
    [966, 279],
    [781, 44],
    [803, 78],
    [975, 34],
    [1012, 48],
    [980, 336],
  ]) {
    oval(5, '#1c5141', x, y, 13, 13, 8);
    oval(6, '#54825a', x - 3, y - 4, 9, 9, 8);
  }
  return print();
}

export const RIVER_ENAMEL = riverEnamel();
export const QUAY_ENAMEL = wharfEnamel();
