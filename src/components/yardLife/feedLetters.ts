/**
 * Painted capitals for the feed merchant's tanker and the bin it loads from
 * (art entry D19): the truck wash's face, with the four letters it lacks. Cut
 * from the same font by the same rule, in thousandths of the capital height.
 */
import type * as THREE from 'three';
import { lettering } from '../truckbay/truckWashBody';
import { WASH_GLYPHS } from '../truckbay/truckWashGlyphs';

const GLYPHS: typeof WASH_GLYPHS = {
  ...WASH_GLYPHS,
  B: {
    advance: 843,
    contours: [
      [
        735, 768, 715, 670, 691, 626, 657, 589, 616, 561, 566, 545, 629, 529, 682, 498, 724, 456,
        755, 404, 774, 345, 780, 280, 772, 199, 747, 135, 708, 86, 658, 50, 598, 25, 532, 10, 461,
        3, 389, 0, 117, 0, 117, 909, 98, 1000, 431, 1000, 489, 997, 545, 990, 596, 975, 642, 953,
        681, 923, 710, 883, 729, 832,
      ],
      [
        602, 765, 596, 814, 578, 850, 550, 876, 514, 893, 472, 902, 427, 905, 245, 905, 245, 587,
        391, 587, 452, 591, 503, 603, 544, 625, 576, 659, 595, 705,
      ],
      [
        644, 301, 635, 364, 608, 413, 566, 449, 514, 473, 457, 487, 397, 492, 245, 492, 245, 95,
        397, 95, 465, 99, 525, 112, 575, 136, 613, 174, 636, 229,
      ],
    ],
  },
  I: { advance: 372, contours: [[122, 1000, 250, 1000, 250, 0, 122, 0]] },
  D: {
    advance: 960,
    contours: [
      [
        897, 497, 885, 361, 848, 241, 787, 141, 699, 65, 585, 16, 444, 0, 118, 0, 118, 909, 99,
        1000, 356, 1000, 475, 993, 581, 972, 674, 936, 752, 884, 814, 815, 860, 729, 888, 623,
      ],
      [
        764, 500, 757, 601, 737, 685, 704, 755, 657, 811, 598, 853, 527, 883, 443, 900, 346, 905,
        246, 905, 246, 95, 427, 95, 539, 109, 626, 150, 689, 214, 731, 297, 756, 394,
      ],
    ],
  },
  M: {
    advance: 1151,
    contours: [
      [
        287, 1000, 566, 248, 578, 207, 589, 246, 865, 1000, 1032, 1000, 1032, 0, 905, 0, 905, 724,
        909, 824, 604, -1, 527, -1, 255, 739, 223, 824, 227, 731, 227, 0, 122, 0, 122, 909, 102,
        1000,
      ],
    ],
  },
  '&': {
    advance: 908,
    contours: [
      [
        817, 449, 738, 247, 630, 103, 494, 16, 328, -12, 240, -3, 168, 25, 111, 69, 71, 124, 47,
        187, 38, 254, 54, 348, 100, 436, 178, 512, 290, 571, 326, 488, 259, 456, 209, 409, 178, 349,
        168, 275, 173, 226, 188, 179, 214, 138, 249, 104, 295, 83, 352, 76, 429, 86, 503, 119, 571,
        173, 631, 249, 678, 348, 709, 468,
      ],
      [
        929, -3, 880, -9, 834, -11, 743, -5, 661, 12, 586, 41, 519, 81, 433, 157, 354, 250, 287,
        357, 235, 473, 202, 595, 191, 717, 194, 777, 205, 832, 222, 883, 247, 927, 279, 963, 318,
        990, 365, 1008, 420, 1014, 496, 1002, 554, 965, 590, 908, 602, 834, 595, 774, 573, 711, 537,
        649, 485, 589, 416, 536, 330, 490, 301, 573, 359, 603, 405, 642, 438, 687, 462, 734, 475,
        781, 479, 826, 475, 868, 464, 900, 443, 919, 412, 926, 371, 914, 341, 878, 323, 820, 317,
        738, 327, 621, 358, 508, 405, 401, 466, 305, 538, 223, 615, 159, 670, 128, 725, 106, 782,
        92, 839, 88, 877, 90, 913, 95,
      ],
    ],
  },
};

/**
 * A line of painted capitals, `height` tall about (0, 0), read from +z. The
 * ampersand is two strokes, not a letter and its hole, so it is laid as two.
 */
export function painted(words: string, height: number, weight = 30): THREE.BufferGeometry[] {
  const shapes = lettering(words, height, 0, 110, weight, SOLID);
  const loops = lettering(words, height, 0, 110, weight, TAILS);
  return words.includes('&') ? [...shapes, loops[words.replaceAll(' ', '').indexOf('&')]] : shapes;
}
const and = GLYPHS['&'];
const SOLID: typeof WASH_GLYPHS = {
  ...GLYPHS,
  '&': { advance: and.advance, contours: [and.contours[0]] },
};
const TAILS: typeof WASH_GLYPHS = {
  ...GLYPHS,
  '&': { advance: and.advance, contours: [and.contours[1]] },
};
