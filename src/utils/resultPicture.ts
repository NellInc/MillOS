/**
 * Draws a result as one picture somebody can be sent (finding FH7): the scene
 * as it stands, and under it the words from pictureWords.ts on a plain dark
 * ground, so they read the same over noon and midnight. It is looked at in a
 * chat on a phone, about 360 px wide, which divides every size here by 3.3:
 * nothing is set under 34 px and the result itself is 84.
 *
 * `layoutPicture` is pure: it takes the words and a way to measure them, wraps
 * every line whole and says where each goes. `drawResultPicture` paints that on
 * a 2D canvas. The picture is 1200 px wide and as tall as its words need.
 * Working if no line is cut or wider than its column in either language.
 */
import { pictureText, type PictureWords } from './pictureWords';

export const PICTURE_WIDTH = 1200;
export const PICTURE_MIN_HEIGHT = 675;
/** 3 by 4: past it a third deed is left off, whole, and then the scene gives way. */
const TALLEST = 1600;
const SCENE_HEIGHT = { full: 675, least: 480 };
const FEWEST_DEEDS = 2;

const MARGIN = 72;
const COLUMN = PICTURE_WIDTH - 2 * MARGIN;
const PAD = { top: 48, bottom: 52 };
/** The rule beside a deed, and how far its words stand off from it. */
const RULE = { width: 6, indent: 30 };
const MARK = 56;

export const PICTURE_COLOURS = {
  ground: '#07131d',
  white: '#ffffff',
  body: '#d3dee8',
  intro: '#8fdcec',
  wheat: '#f2c766',
} as const;

interface TextStyle {
  size: number;
  weight: 500 | 600 | 700 | 800;
  leading: number;
  colour: string;
}
const { white, body, intro, wheat } = PICTURE_COLOURS;
export const PICTURE_STYLES = {
  intro: { size: 36, weight: 600, leading: 46, colour: intro },
  headline: { size: 84, weight: 800, leading: 92, colour: white },
  lead: { size: 44, weight: 600, leading: 56, colour: white },
  line: { size: 38, weight: 500, leading: 50, colour: body },
  heading: { size: 34, weight: 600, leading: 44, colour: wheat },
  did: { size: 40, weight: 700, leading: 50, colour: white },
  then: { size: 36, weight: 500, leading: 47, colour: body },
  site: { size: 34, weight: 600, leading: 44, colour: body },
} as const satisfies Record<string, TextStyle>;

const FAMILY = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";
export const pictureFont = ({ size, weight }: Pick<TextStyle, 'size' | 'weight'>): string =>
  `${weight} ${size}px ${FAMILY}`;

export type Measure = (text: string, font: string) => number;

export interface PlacedText {
  text: string;
  x: number;
  baseline: number;
  style: TextStyle;
}
export interface PictureLayout {
  width: number;
  height: number;
  /** The scene fills the top of the picture down to here; 0 without one. */
  sceneHeight: number;
  texts: PlacedText[];
  rules: { x: number; y: number; width: number; height: number }[];
  mark: { x: number; y: number; size: number };
  /** The words as set: the deeds that did not fit are not in them. */
  words: PictureWords;
}

/** Breaks a line at its spaces, never at a no-break one; a word too long for the column breaks inside. */
export function wrapWords(text: string, width: number, font: string, measure: Measure): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/ +/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (measure(longer, font) <= width) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const letter of word) {
      if (line && measure(line + letter, font) > width) {
        lines.push(line);
        line = '';
      }
      line += letter;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function layoutPicture(
  words: PictureWords,
  measure: Measure,
  hasScene: boolean
): PictureLayout {
  const texts: PlacedText[] = [];
  const rules: PictureLayout['rules'] = [];
  let y = PAD.top;
  const set = (text: string, style: TextStyle, x = MARGIN, width = COLUMN) => {
    for (const line of wrapWords(text, width, pictureFont(style), measure)) {
      // Inter's capitals are 0.73 em: this centres them in their leading.
      const baseline = y + (style.leading + style.size * 0.73) / 2;
      texts.push({ text: line, x, baseline, style });
      y += style.leading;
    }
  };

  const styles = PICTURE_STYLES;
  set(words.intro, styles.intro);
  y += 14;
  set(words.headline, styles.headline);
  y += 10;
  words.lines.forEach((line, index) => set(line, index === 0 ? styles.lead : styles.line));
  if (words.deeds.length) y += 30;
  if (words.heading) set(words.heading, styles.heading);
  for (const { did, then } of words.deeds) {
    y += 12;
    const from = y;
    const indent = [MARGIN + RULE.indent, COLUMN - RULE.indent] as const;
    set(did, styles.did, ...indent);
    if (then) set(then, styles.then, ...indent);
    rules.push({ x: MARGIN, y: from + 5, width: RULE.width, height: y - from - 10 });
    y += 6;
  }
  y += 28;
  const mark = { x: MARGIN, y, size: MARK };
  texts.push({
    text: words.site,
    x: MARGIN + MARK + 18,
    baseline: y + (MARK + styles.site.size * 0.73) / 2,
    style: styles.site,
  });
  y += MARK + PAD.bottom;

  const room = hasScene ? TALLEST - SCENE_HEIGHT.least : TALLEST;
  if (y > room && words.deeds.length > FEWEST_DEEDS)
    return layoutPicture({ ...words, deeds: words.deeds.slice(0, -1) }, measure, hasScene);

  const sceneHeight = hasScene
    ? Math.max(SCENE_HEIGHT.least, Math.min(SCENE_HEIGHT.full, TALLEST - y))
    : 0;
  const height = Math.max(PICTURE_MIN_HEIGHT, sceneHeight + y);
  // The scene sits above; without one, a few words stand in the middle.
  const down = hasScene ? sceneHeight : (height - y) / 2;
  for (const text of texts) text.baseline += down;
  for (const rule of rules) rule.y += down;
  mark.y += down;
  return { width: PICTURE_WIDTH, height, sceneHeight, texts, rules, mark, words };
}

/** Paints a layout. The scene covers its window, cropped about its middle. */
export function paintPicture(
  ctx: CanvasRenderingContext2D,
  layout: PictureLayout,
  scene: HTMLImageElement | null,
  mark: HTMLImageElement | null
): void {
  const { width, height, sceneHeight } = layout;
  ctx.fillStyle = PICTURE_COLOURS.ground;
  ctx.fillRect(0, 0, width, height);
  if (scene && sceneHeight > 0) {
    const scale = Math.max(width / scene.naturalWidth, sceneHeight / scene.naturalHeight);
    const cropWidth = width / scale;
    const cropHeight = sceneHeight / scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      scene,
      (scene.naturalWidth - cropWidth) / 2,
      (scene.naturalHeight - cropHeight) / 2,
      cropWidth,
      cropHeight,
      0,
      0,
      width,
      sceneHeight
    );
    ctx.fillStyle = PICTURE_COLOURS.wheat;
    ctx.fillRect(0, sceneHeight - RULE.width, width, RULE.width);
  }
  ctx.fillStyle = PICTURE_COLOURS.wheat;
  for (const rule of layout.rules) ctx.fillRect(rule.x, rule.y, rule.width, rule.height);
  if (mark) ctx.drawImage(mark, layout.mark.x, layout.mark.y, layout.mark.size, layout.mark.size);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (const { text, x, baseline, style } of layout.texts) {
    ctx.font = pictureFont(style);
    ctx.fillStyle = style.colour;
    ctx.fillText(text, x, baseline);
  }
}

/** How long a font or an image may keep the picture waiting before it is drawn without. */
const PATIENCE_MS = 1500;

const orNull = <T>(work: Promise<T>): Promise<T | null> =>
  Promise.race([
    work.catch(() => null),
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), PATIENCE_MS)),
  ]);

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => (image.naturalWidth > 0 ? resolve(image) : reject(new Error('empty')));
    image.onerror = () => reject(new Error('unreadable'));
    image.src = source;
  });
}

/** A canvas draws in whatever face is loaded when it draws, so each weight is asked for first. */
async function pageFonts(): Promise<void> {
  if (!document.fonts?.load) return;
  const fonts = new Set(Object.values(PICTURE_STYLES).map(pictureFont));
  await Promise.all([...fonts].map((font) => document.fonts.load(font, 'Moinho 84 ção £')));
}

export interface ResultPicture {
  blob: Blob;
  /** The words on it, for whoever cannot see it. */
  text: string;
}

/**
 * The finished PNG, or null when this browser gives no canvas. `scene` is a
 * frame just drawn (requestScenePng); without one the words stand alone.
 */
export async function drawResultPicture(
  words: PictureWords,
  scene: string | null
): Promise<ResultPicture | null> {
  const [frame, mark] = await Promise.all([
    scene ? orNull(loadImage(scene)) : null,
    orNull(loadImage(`${import.meta.env.BASE_URL}textures/signage/millos-mark-v1.webp`)),
    orNull(pageFonts()),
  ]);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const measure: Measure = (text, font) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
  const layout = layoutPicture(words, measure, frame !== null);
  canvas.width = layout.width;
  canvas.height = layout.height;
  paintPicture(ctx, layout, frame, mark);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob && { blob, text: pictureText(layout.words) };
}
