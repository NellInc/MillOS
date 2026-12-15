import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

// One atlas for both coach sides and both faces of the rear headbox.
// A gutter keeps the frieze out of the crests when the mip level changes.
const BOARD_TOP = 384 + 16;
const ATLAS_HEIGHT = BOARD_TOP + 192;
export function coachTransfers() {
  const b = new PlotGeometry();
  for (const side of [-1, 1]) {
    for (const [from, to, z, w, h] of [
      [0, 0.8, -0.725, 2.31, 0.863],
      [0.8, 1, -3.342, 0.522, 0.78],
    ]) {
      const patch = new THREE.PlaneGeometry(w, h)
        .rotateY((side * Math.PI) / 2)
        .translate(side * 1.099, 0.911, z);
      const uv = patch.getAttribute('uv');
      for (let i = 0; i < uv.count; i++)
        uv.setXY(
          i,
          THREE.MathUtils.lerp(from, to, uv.getX(i)),
          1 - ((1 - uv.getY(i)) * 384) / ATLAS_HEIGHT
        );
      b.add(patch, '#ffffff');
    }
    const panel = new THREE.PlaneGeometry(1.596, 0.232)
      .rotateY(side === 1 ? 0 : Math.PI)
      .translate(0, 2.565, side === 1 ? -3.88 : -4.002);
    const uv = panel.getAttribute('uv');
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (6 + 1268 * uv.getX(i)) / 1280, (4 + 184 * uv.getY(i)) / ATLAS_HEIGHT);
    b.add(panel, '#ffffff');
  }
  return b.finish();
}

// A screen-printed view of the line in the rear headbox. The clock,
// lantern, glazed arcade and five silo caps echo the mill across the cut.
function valleyPrint(ctx: CanvasRenderingContext2D) {
  const pine = '#0c3135',
    cream = '#fff1bc',
    gold = '#ffcf68',
    tile = '#b94f30';
  const path = (colour: string, d: string) => {
    ctx.fillStyle = colour;
    ctx.fill(new Path2D(d));
  };
  const rect = (colour: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  };
  const disc = (colour: string, x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = colour;
    ctx.fill();
  };
  ctx.save();
  ctx.translate(0, BOARD_TOP);
  rect(pine, 0, 0, 1280, 192);
  rect(gold, 13, 9, 1254, 174);
  rect(pine, 18, 14, 1244, 164);
  rect('#ef9160', 23, 19, 1234, 154);
  path('#ffc674', 'M23 57 Q240 19 406 64L572 72L335 76L23 101Z M767 65 Q1029 36 1257 43V133H734Z');
  disc(cream, 727, 94, 65);
  path(cream, 'M96 48L170 43Q203 27 237 42L348 48Z M842 49L967 45Q993 31 1027 44L1153 50Z');
  path(
    '#537c87',
    'M23 79L116 57L213 88L358 49L406 62L485 27L515 51L543 45L604 84L660 72L733 102L863 54L917 77L1085 34L1133 57L1257 66V152H23Z'
  );
  path(
    cream,
    'M403 73L485 27L515 51L543 45L581 71L542 56L523 68L484 41L480 57L452 55Z M1002 56L1085 34L1133 57L1078 46L1087 57L1064 49Z'
  );
  path(
    '#25565a',
    'M23 109L127 79Q266 96 378 85T682 113Q762 113 835 91L938 97L1055 72L1160 85L1257 55V173H23Z'
  );
  // Field strips follow the slope; the river opens out below the mill.
  path('#8a9a53', 'M23 121Q332 81 670 116Q939 113 1257 83V173H23Z');
  path('#e39234', 'M624 130Q991 86 1257 107V173H717Z M23 168Q263 128 666 128L562 173H23Z');
  path(
    gold,
    'M814 123Q1016 103 1257 116L1257 153Q1059 121 814 123M838 134Q1049 134 1167 173H937Z M23 151Q278 120 532 138Q303 134 151 173H23Z'
  );
  path(
    '#bf6627',
    'M772 143L905 173H885Z M817 143L997 173H974Z M864 144L1053 173H1031Z M459 141L252 173H193Z M492 143L332 173H294Z'
  );
  path('#63b6b1', 'M617 115Q856 125 728 136Q631 146 927 173H394Q422 151 627 136Q755 126 617 115Z');
  path(cream, 'M606 114Q849 124 718 136Q803 124 606 114M527 150L671 147L591 153L642 157L462 160Z');
  for (let i = 0; i < 5; i++) {
    const x = 133 + 30 * i;
    rect('#f1c881', x, 84, 29, 50);
    rect('#a77354', x, 84, 9, 50);
    rect(cream, x + 19, 84, 4, 50);
    path(pine, `M${x - 2} 85l16-12 17 12Z`);
  }
  rect(tile, 258, 87, 207, 46);
  path(pine, 'M243 89L270 70H394L412 59L482 89Z');
  path(tile, 'M378 90L412 67L447 90Z');
  disc(gold, 412, 81, 5);
  rect(tile, 312, 55, 48, 44);
  rect('#76392e', 312, 55, 11, 44);
  path(pine, 'M303 60L329 40V32L336 22L343 32V40L369 60Z');
  rect(cream, 333, 33, 6, 8);
  disc(pine, 339, 76, 15);
  disc(cream, 339, 76, 12);
  path(pine, 'M338 66H341V75L348 78L347 81L338 77Z');
  for (let x = 264; x < 458; x += 22) {
    path(pine, `M${x} 133v-21a9 12 0 0 1 18 0v21Z`);
    rect(gold, x + 4, 109, 4, 20);
    rect(cream, x + 11, 106, 3, 23);
  }
  path(
    pine,
    'M23 119Q196 140 404 129L554 128L516 135L258 141L121 173H23Z M1257 123Q1072 156 893 123Q1069 164 1117 173H1257Z'
  );
  path(tile, 'M927 105 H974 V126 H927Z');
  path(pine, 'M923 106L938 92H969L981 106Z');
  path(cream, 'M954 126V106L967 96L978 106V126Z');
  rect(pine, 963, 114, 7, 12);
  for (const [x, y, h] of [
    [52, 145, 79],
    [78, 145, 109],
    [113, 139, 61],
    [489, 131, 48],
    [512, 131, 67],
    [991, 129, 45],
    [1007, 131, 67],
    [1174, 146, 69],
    [1201, 146, 104],
    [1234, 144, 76],
  ]) {
    path(pine, `M${x} ${y - h}l${-h * 0.21} ${h}h${h * 0.42}Z`);
  }
  path(
    pine,
    'M797 33Q808 28 816 36Q823 27 839 29Q824 33 817 44Q810 34 797 33M845 54Q854 48 863 55Q870 48 882 51Q869 53 863 62Q856 55 845 54'
  );
  ctx.restore();
}

let enamel: THREE.MeshStandardMaterial | undefined;

export function transferPaint() {
  if (enamel) return enamel;
  const board = document.createElement('canvas');
  board.width = 1280;
  board.height = ATLAS_HEIGHT;
  const ctx = board.getContext('2d')!;
  const ink = '#0c302e',
    paper = '#fff1c5',
    shadow = '#061a20';
  const gilt = ctx.createLinearGradient(0, 0, 0, 375);
  ['#ffeab3', '#fdc061', '#fef2b0', '#e19534', '#f6d169'].forEach((c, i) =>
    gilt.addColorStop(i / 4, c)
  );
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Coach lines terminating in ears of barley.
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(512, 192);
    ctx.scale(sign, 1);
    ctx.fillStyle = ink;
    ctx.strokeStyle = gilt;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(58, -75);
    ctx.bezierCurveTo(232, -35, 330, -42, 478, -63);
    ctx.quadraticCurveTo(452, 6, 330, 36);
    ctx.lineTo(77, 81);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    for (let j = 0; j < 3; j++) {
      ctx.beginPath();
      ctx.moveTo(126, -14 + 23 * j);
      ctx.quadraticCurveTo(248, -3 + 18 * j, 369 - j * 40, -31 + 28 * j);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(150, 113);
    ctx.quadraticCurveTo(349, 85, 471, 32);
    ctx.stroke();
    ctx.fillStyle = gilt;
    for (let i = 0; i < 7; i++)
      for (const row of [-1, 1]) {
        const t = i / 7;
        ctx.beginPath();
        ctx.ellipse(
          205 + 242 * t,
          104 - 55 * t - 17 * t * t + row * 13,
          22,
          7.8,
          -0.23 + 0.53 * row,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    ctx.restore();
  }
  for (const [r, c] of [
    [177, shadow],
    [170, gilt],
    [154, ink],
    [142, paper],
    [137, '#9e3721'],
    [126, ink],
  ] as const) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(512, 192, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 194px Georgia, serif';
  ctx.fillStyle = shadow;
  ctx.fillText('42', 516, 211);
  ctx.fillStyle = paper;
  ctx.fillText('42', 512, 206);

  ctx.lineWidth = 5;
  ctx.strokeStyle = '#5b9885';
  ctx.fillStyle = '#124338';
  ctx.beginPath();
  ctx.roundRect(1040, 42, 222, 297, 23);
  ctx.fill();
  ctx.stroke();
  for (let j = 0; j < 10; j++) {
    const y = 77 + 24 * j;
    ctx.fillStyle = shadow;
    ctx.fillRect(1062, y, 178, 15);
    ctx.fillStyle = '#6ba58e';
    ctx.fillRect(1062, y, 178, 5);
  }
  for (const y of [59, 322])
    for (const x of [1059, 1243]) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = gilt;
      ctx.fill();
    }

  valleyPrint(ctx);
  const map = new THREE.CanvasTexture(board);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  enamel = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.39,
    metalness: 0.12,
    alphaTest: 0.49,
    polygonOffset: true,
    polygonOffsetFactor: POLYGON_OFFSET.moderate.factor,
    polygonOffsetUnits: POLYGON_OFFSET.moderate.units,
  });
  return enamel;
}
