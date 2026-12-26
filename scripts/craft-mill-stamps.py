"""Trace the MillOS mark, its wordmark and a bold Inter alphabet into outlines.

Writes src/textures/millStampShapes.ts: closed rings of whole numbers that
src/textures/millStamps.ts fills at any size, so one small module prints the
mill's sacks, crates and boards with no picture file and no canvas.

Sources: public/textures/signage/brand-millos-v1.webp (the mark and wordmark)
and public/fonts/Inter-Regular.ttf (OFL, thickened to a stencil-weight bold).

    python3 scripts/craft-mill-stamps.py [--preview FILE.png]
"""

import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / 'public/textures/signage/brand-millos-v1.webp'
FONT = ROOT / 'public/fonts/Inter-Regular.ttf'
OUT = ROOT / 'src/textures/millStampShapes.ts'
CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&-.kgno'
LAYERS = ('dark', 'teal', 'light', 'gold', 'seam')
CAP = 200  # glyph units per capital height


def rings(mask, scale, origin, epsilon):
    """Even-odd rings of a 0/255 mask, simplified, in whole output units."""
    soft = cv2.GaussianBlur(mask, (0, 0), 1.6)
    contours, _ = cv2.findContours(
        (soft > 127).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE
    )
    out = []
    for contour in contours:
        if cv2.contourArea(contour) < 60:
            continue
        points = cv2.approxPolyDP(contour, epsilon, True)[:, 0, :]
        ring = []
        for x, y in points:
            ring += [round((x + 0.5 - origin[0]) * scale), round((y + 0.5 - origin[1]) * scale)]
        if len(ring) >= 6:
            out.append(ring)
    return out


def smooth(points, steps=5):
    """A Catmull-Rom curve through the points, ends held."""
    p = [points[0], *points, points[-1]]
    out = []
    for i in range(1, len(p) - 2):
        for k in range(steps):
            t = k / steps
            out.append(
                tuple(
                    0.5
                    * (
                        2 * p[i][a]
                        + (p[i + 1][a] - p[i - 1][a]) * t
                        + (2 * p[i - 1][a] - 5 * p[i][a] + 4 * p[i + 1][a] - p[i + 2][a]) * t * t
                        + (3 * p[i][a] - p[i - 1][a] - 3 * p[i + 1][a] + p[i + 2][a]) * t**3
                    )
                    for a in (0, 1)
                )
            )
    return [*out, points[-1]]


def arc(cx, cy, radius, start, end, steps=22):
    angles = np.radians(np.linspace(start, end, steps + 1))
    return [(cx + radius * np.cos(a), cy + radius * np.sin(a)) for a in angles]


def mark():
    """The mark, redrawn over the brand picture in its own pixels as flat inks."""
    crest = smooth([(192, 20), (222, 25), (250, 43), (276, 74), (300, 110), (330, 162), (355, 195),
                    (387, 212), (415, 200), (440, 165), (460, 131), (480, 104), (500, 86),
                    (525, 74), (545, 73), (560, 81)])
    under = smooth([(560, 155), (540, 156), (520, 163), (500, 178), (480, 199), (450, 233),
                    (420, 271), (398, 299), (384, 312)])
    inner = smooth([(384, 312), (355, 275), (300, 207), (270, 173), (247, 155)])
    wave_top = smooth([(72, 270), (100, 250), (130, 241), (157, 239), (192, 244), (247, 266),
                       (300, 293), (350, 309), (384, 312)])
    hull = smooth([(384, 312), (370, 324), (340, 341), (300, 353), (245, 359), (200, 357),
                   (150, 347), (100, 324), (72, 303), (56, 288)])
    wave_under = smooth([(384, 312), (360, 324), (335, 327), (305, 323), (270, 310), (230, 290),
                         (200, 275), (165, 261), (130, 257), (100, 261), (72, 270)])
    low_top = smooth([(57, 288), (85, 277), (115, 274), (150, 280), (200, 300), (250, 328),
                      (290, 341), (320, 344), (345, 341)])
    low_under = smooth([(345, 341), (310, 352), (270, 357), (235, 352), (190, 330), (150, 310),
                        (120, 300), (95, 297), (70, 300)])
    grain = smooth([(387, 30), (416, 62), (434, 100), (436, 134), (420, 172), (387, 202)])
    grain += smooth([(387, 202), (353, 172), (337, 134), (339, 100), (358, 62), (387, 30)])
    seam = smooth([(387, 34), (394, 110), (387, 198)]) + smooth([(387, 198), (380, 110), (387, 34)])
    layers = {
        # Spokes, the shaded legs and the water.
        'dark': [
            [(171, 58), (192, 58), (192, 152), (171, 152)],
            [(60, 173), (150, 173), (150, 203), (60, 203)],
            [(110, 94), (168, 152), (147, 173), (89, 115)],
            [(147, 203), (168, 224), (142, 250), (86, 260)],
            [(247, 155), *inner[::-1][1:11], (301, 209), (301, 296), (247, 270)],
            [(465, 215), (480, 199), (500, 178), (523, 162), (523, 338), (465, 338)],
            [*wave_top, *hull, (56, 288)],
        ],
        # The wheel's rim and hub, and the M.
        'teal': [
            [*arc(192, 190, 170, 270, 145), *arc(192, 190, 135, 145, 270)],
            [*arc(182, 188, 38, 285, 75), *arc(182, 188, 20, 60, 300)],
            [*crest, *under, *inner, (247, 268), (192, 246)],
            [(523, 162), (540, 156), (560, 155), (560, 338), (523, 338)],
        ],
        'light': [[*wave_top, *wave_under], [*low_top, *low_under]],
        'gold': [grain],
        'seam': [seam],
    }
    x0, y0, x1, y1 = 21, 20, 560, 360
    unit = 400 / (y1 - y0)
    out = {'width': round((x1 - x0) * unit), 'height': 400}
    for name, polygons in layers.items():
        out[name] = []
        for polygon in polygons:
            ring = []
            for x, y in polygon:
                point = [round((x - x0) * unit), round((y - y0) * unit)]
                if ring[-2:] != point:
                    ring += point
            out[name].append(ring)
    return out


def brand():
    image = Image.open(BRAND).convert('RGB')
    image = image.resize((image.width * 3, image.height * 3), Image.LANCZOS)
    rgb = np.asarray(image).astype(np.int32)
    r = rgb[..., 0]
    split = int(image.width * 0.378)
    word = (np.arange(image.width)[None, :] >= split) & (r > 150)
    ys, xs = np.nonzero(word)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    unit = 200 / (y1 - y0)
    wordmark = {
        'width': round((x1 - x0) * unit),
        'height': 200,
        'ink': rings((word * 255).astype(np.uint8), unit, (x0, y0), 1.4),
    }
    return wordmark


def glyphs():
    size = 1200
    font = ImageFont.truetype(str(FONT), size)
    bold = 26  # px either side: Inter Regular to about a 750 weight
    left, top, right, bottom = font.getbbox('H', stroke_width=bold)
    unit = CAP / (bottom - top)
    table = {}
    for char in CHARS:
        advance = font.getlength(char) + bold * 1.5
        image = Image.new('L', (size * 2, size * 2), 0)
        ImageDraw.Draw(image).text((200, 200), char, 255, font=font, stroke_width=bold)
        origin = (200 - bold * 0.75, 200 + top)
        table[char] = (round(advance * unit), rings(np.asarray(image), unit, origin, 2.6))
    return table


def flat(value):
    return '[' + ', '.join('[' + ', '.join(map(str, ring)) + ']' for ring in value) + ']'


def main():
    sign, word = mark(), brand()
    table = glyphs()
    lines = [
        '/**',
        ' * GENERATED by scripts/craft-mill-stamps.py: do not edit by hand.',
        ' *',
        ' * Closed outlines (x, y, x, y, ... with y down) of the MillOS mark, its wordmark',
        ' * and a bold Inter alphabet. `millStamps.ts` fills them by the even-odd rule.',
        ' */',
        '',
        'export type StampRings = readonly (readonly number[])[];',
        '',
        '/** The wheel, river and M in its flat inks, laid in this order. */',
        '// prettier-ignore',
        'export const MILL_MARK: {',
        '  readonly width: number;',
        '  readonly height: number;',
        *(f'  readonly {key}: StampRings;' for key in LAYERS),
        '} = {',
        f"  width: {sign['width']},",
        f"  height: {sign['height']},",
        *(f'  {key}: {flat(sign[key])},' for key in LAYERS),
        '};',
        '',
        '// prettier-ignore',
        'export const MILL_WORDMARK: {',
        '  readonly width: number;',
        '  readonly height: number;',
        '  readonly ink: StampRings;',
        '} = {',
        f"  width: {word['width']},",
        f"  height: {word['height']},",
        f"  ink: {flat(word['ink'])},",
        '};',
        '',
        f'/** Glyph units in a capital\'s height. */',
        f'export const STAMP_CAP_HEIGHT = {CAP};',
        '',
        '/** Advance width, then the outline, measured from the capital line down. */',
        '// prettier-ignore',
        'export const STAMP_GLYPHS: Readonly<Record<string, readonly [number, StampRings]>> = {',
        *(f"  '{char}': [{advance}, {flat(ring)}]," for char, (advance, ring) in table.items()),
        '};',
        '',
    ]
    OUT.write_text('\n'.join(lines))
    print(OUT, OUT.stat().st_size, 'bytes', sum(len(r) for r in sign['teal']) // 2)
    if '--preview' in sys.argv:
        canvas = np.full((900, 1500, 3), 235, np.uint8)
        def draw(value, x, y, s, colour):
            polys = [(np.array(r, float).reshape(-1, 2) * s + (x, y)).round().astype(np.int32) for r in value]
            cv2.fillPoly(canvas, polys, colour, cv2.LINE_AA)
        for key, ink in zip(LAYERS, ((90, 84, 16), (150, 145, 30), (200, 205, 90), (43, 143, 201), (20, 80, 130))):
            for ring in sign[key]:
                draw([ring], 20, 20, 0.8, ink)
        draw(word['ink'], 600, 80, 0.9, (74, 70, 25))
        x, y = 20, 420
        for char, (advance, ring) in table.items():
            if x + advance * 0.6 > 1480:
                x, y = 20, y + 170
            draw(ring, x, y, 0.6, (60, 50, 30))
            x += advance * 0.6
        cv2.imwrite(sys.argv[sys.argv.index('--preview') + 1], canvas)


main()
