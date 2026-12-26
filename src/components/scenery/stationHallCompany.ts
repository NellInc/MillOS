import * as THREE from 'three';
import { createLinearDataTexture } from '../../utils/textureGenerator';
import { HallParts, LAMP, SKY, lightHeld } from './stationHallLight';
import { endPeople } from '../workers/endPeople';

/**
 * What the five people in Riverside Station's rooms (art entry F6) need from
 * the rooms: the rooms' own light, and something to read.
 *
 * Everybody is lit by the yard's sun and sky, which left these five black
 * against lamplit walls. They get the light map's light instead, one texel of
 * it, and a small picture of the room to reflect: cream above, green panels,
 * pale tiles below, and the pendants. No light is added to the scene and no
 * other person's paint is touched.
 */
const CEILING = new THREE.Color('#fff0d2');
const WALL = new THREE.Color('#f6e2bb');
const PANEL = new THREE.Color('#5f6d4e');
const FLOOR = new THREE.Color('#d9c6a2');
const PENDANT = new THREE.Color('#ffe2ad');

/** `width` sets the size of the blurred copies: the sky's own, so that no shader is new. */
function paintRoom(width: number): THREE.DataTexture {
  const height = width / 2;
  const data = new Float32Array(width * height * 4);
  const row = new THREE.Color();
  const colour = new THREE.Color();
  const { smoothstep } = THREE.MathUtils;
  for (let y = 0; y < height; y++) {
    const up = Math.sin(((y + 0.5) / height - 0.5) * Math.PI);
    row
      .copy(FLOOR)
      .lerp(PANEL, smoothstep(up, -0.62, -0.4))
      .lerp(WALL, smoothstep(up, -0.12, 0.02))
      .lerp(CEILING, smoothstep(up, 0.45, 0.62));
    for (let x = 0; x < width; x++) {
      const round = ((x + 0.5) / width) * Math.PI * 2;
      // Two pendants, off to either side, to model a face and a shoulder by.
      const lamp =
        Math.max(0, Math.cos(round - 0.9)) ** 14 + 0.7 * Math.max(0, Math.cos(round - 3.7)) ** 14;
      const near = lamp * Math.exp(-(((up - 0.56) / 0.2) ** 2));
      colour.copy(row).lerp(PENDANT, Math.min(1, near));
      colour.multiplyScalar(1 + 5 * near).toArray(data, 4 * (y * width + x));
      data[4 * (y * width + x) + 3] = 1;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.name = 'station-hall-room-light';
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

let room: THREE.DataTexture | undefined;
let level = 0;
const texel = new Uint8Array(4).fill(255);
const AROUND = createLinearDataTexture(texel, 1, 1);
/** What falls on somebody in the middle of the floor, all lamps up or at noon. */
const LAMPLIGHT = LAMP.map((c) => 0.46 * c);
const SKYLIGHT = SKY.map((c) => 0.36 * c);
const STRENGTH = 6;
const indoors = new Set<THREE.MeshStandardMaterial>();
/**
 * What a person has to themselves, by mesh and by the name `WorkerModel` gives
 * a paint it has made for them. The rest of the model is everybody's.
 */
const OWN = new Set(['worker-authored-hair', 'worker-authored-mouth', 'worker-orbital-folds']);
const MADE = /-(masculine|feminine)$|^worker-distant-workwear$/;
let warmth = 1;
/**
 * ART endPeople: the paint of a face lifts what falls on it in shade, up to 1.8 times,
 * for the light a wall would give back. In here the walls' light is counted already, so
 * the palest faces came out the colour of the lamps. The old measure, 1, goes when
 * endPeople is on for good.
 */
const share = (material: THREE.Material) =>
  /^Skin-/.test(material.name) && endPeople('dark') ? 0.62 : 1;

function lightMesh(object: THREE.Object3D) {
  const mesh = object as THREE.SkinnedMesh;
  if (!mesh.isMesh || !room) return;
  const own = OWN.has(mesh.name);
  for (const one of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    const material = one as THREE.MeshStandardMaterial;
    if (!material.isMeshStandardMaterial || material.envMap === room) continue;
    if (!own && !MADE.test(material.name)) continue;
    material.envMap = room;
    material.envMapIntensity = level * (share(material) < 1 ? 0.7 : 1);
    material.lightMap = AROUND;
    material.lightMapIntensity = STRENGTH * warmth * share(material);
    material.needsUpdate = true;
    indoors.add(material);
    material.addEventListener('dispose', () => indoors.delete(material));
  }
}

/** Gives everything a person owns under `root` the room's light. Cheap to repeat. */
export function bringIndoors(root: THREE.Object3D, scene: THREE.Scene, firelight = 0) {
  warmth = 1 + firelight;
  const sky = scene.environment?.image as { height?: number } | undefined;
  room ??= paintRoom(sky?.height ?? 128);
  root.traverse(lightMesh);
}

/** As `setHallLight`: how far the lamps are up, and the sky's share. */
export function setIndoorLight(lamps: number, sky: number) {
  const now = 0.62 * lamps + 0.7 * sky;
  if (Math.abs(now - level) < 0.002) return;
  level = now;
  for (const material of indoors)
    material.envMapIntensity = level * (share(material) < 1 ? 0.7 : 1);
  for (let c = 0; c < 3; c++)
    texel[c] = Math.min(255, Math.round(LAMPLIGHT[c] * lamps + SKYLIGHT[c] * sky));
  AROUND.needsUpdate = true;
}

const PAPER = '#efe9da';
const INK = '#7d7a72';
const HEADLINE = '#33322f';

/** A sheet from the fold outwards, falling a little towards the reader. */
function wing(b: HallParts, side: 1 | -1, reach: number, height: number, printed: boolean) {
  const bow = (x: number) => 0.2 * x - 0.32 * x * x;
  for (const back of [0, 1]) {
    const g = new THREE.PlaneGeometry(reach, height, 8, 1);
    if (back) g.rotateY(Math.PI);
    g.translate((side * reach) / 2, height / 2, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++)
      p.setZ(i, bow(Math.abs(p.getX(i))) * -1 + (back ? -0.003 : 0.001));
    g.computeVertexNormals();
    b.add(g, PAPER);
    if (!printed) continue;
    const strip = (from: number, to: number, y0: number, y1: number, colour: string) => {
      const s = new THREE.PlaneGeometry(to - from, y1 - y0, 3, 1);
      if (back) s.rotateY(Math.PI);
      s.translate(side * ((from + to) / 2), (y0 + y1) / 2, 0);
      const q = s.attributes.position;
      for (let i = 0; i < q.count; i++)
        q.setZ(i, bow(Math.abs(q.getX(i))) * -1 + (back ? -0.0055 : 0.0035));
      s.computeVertexNormals();
      b.add(s, colour);
    };
    // Lines of type, a headline and a picture: print from a metre off.
    const front = back === 1 && side === 1;
    strip(0.03, reach - 0.025, height - (front ? 0.085 : 0.05), height - 0.03, HEADLINE);
    const column = (reach - 0.065) / 3;
    for (let c = 0; c < 3; c++) {
      const from = 0.03 + c * (column + 0.005);
      const picture = c === (front ? 1 : 2);
      if (picture)
        strip(
          from,
          from + column - 0.012,
          height * 0.5,
          height - (front ? 0.105 : 0.07),
          '#a39c8c'
        );
      const top = picture ? height * 0.47 : height - (front ? 0.105 : 0.07);
      for (let y = top; y > 0.035; y -= 0.0165)
        strip(from, from + (column - 0.012) * (y - 0.0165 > 0.035 ? 1 : 0.6), y - 0.0085, y, INK);
    }
  }
}

/** Open and upright: the fold at x 0, its lower edge at y 0, the reader on +z. */
export function openNewspaper(): THREE.BufferGeometry {
  const b = new HallParts();
  wing(b, 1, 0.3, 0.4, true);
  wing(b, -1, 0.3, 0.4, true);
  const g = lightHeld(b, 0.3, 0.24);
  g.name = 'station-hall-newspaper';
  return g;
}

/** The same way up: a green cloth cover and a few cream leaves. */
export function openBook(): THREE.BufferGeometry {
  const b = new HallParts();
  for (const side of [1, -1] as const) {
    const tilt = side * -0.3;
    const leaf = (w: number, h: number, d: number, z: number, colour: string) =>
      b.add(
        new THREE.BoxGeometry(w, h, d).translate((side * w) / 2, h / 2, z).rotateY(tilt),
        colour
      );
    leaf(0.136, 0.2, 0.004, -0.012, '#2c5a45');
    leaf(0.13, 0.19, 0.016, -0.001, PAPER);
    for (let y = 0.17; y > 0.02; y -= 0.011) {
      const line = new THREE.PlaneGeometry(0.1, 0.0045)
        .translate(side * 0.066, y, 0.0085)
        .rotateY(tilt);
      b.add(line, INK);
    }
  }
  const g = lightHeld(b, 0.3, 0.24);
  g.name = 'station-hall-book';
  return g;
}
