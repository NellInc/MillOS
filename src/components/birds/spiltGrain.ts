/**
 * What the pigeons come down for (art entry G2): a thin scatter of wheat swept
 * out beside the dock. A few hundred loose grains lying flat, thick in the
 * middle and one here and there at the edge. No heap, no picture file.
 */
import * as THREE from 'three';
import { chance } from './birdAir';

const COUNT = 620;
/** Half a grain, metres; a little larger than life, or it is gone at arm's length. */
const LONG = 0.0075,
  WIDE = 0.0036,
  HIGH = 0.0052;

export function spiltGrainGeometry(rx: number, rz: number): THREE.BufferGeometry {
  const position = new Float32Array(COUNT * 5 * 3),
    normal = new Float32Array(COUNT * 5 * 3),
    colour = new Float32Array(COUNT * 5 * 3);
  const index: number[] = [];
  const dye = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    // Six sweeps of the broom, each a loose trail.
    const sweep = i % 6;
    const a = sweep * 1.13 + 0.4,
      along = (chance(i, 101) - 0.5) * 1.5,
      off = (chance(i, 102) + chance(i, 103) + chance(i, 104) - 1.5) * 0.42;
    const cx = (chance(sweep, 105) - 0.5) * 0.9,
      cz = (chance(sweep, 106) - 0.5) * 0.9;
    const x = (cx + Math.cos(a) * along * 0.62 - Math.sin(a) * off * 0.5) * rx,
      z = (cz + Math.sin(a) * along * 0.62 + Math.cos(a) * off * 0.5) * rz;
    const turn = chance(i, 107) * Math.PI,
      size = 0.8 + 0.5 * chance(i, 108);
    const c = Math.cos(turn) * size,
      s = Math.sin(turn) * size;
    dye.setHSL(0.095 + 0.02 * chance(i, 109), 0.62, 0.44 + 0.2 * chance(i, 110));
    const corners = [
      [LONG, 0, 0],
      [0, 0, WIDE],
      [-LONG, 0, 0],
      [0, 0, -WIDE],
      [0, HIGH, 0],
    ];
    corners.forEach(([px, py, pz], k) => {
      const at = (i * 5 + k) * 3;
      position.set([x + px * c - pz * s, py * size, z + px * s + pz * c], at);
      const nx = (px / LONG) * 0.4,
        nz = (pz / WIDE) * 0.7;
      const n = Math.hypot(nx, 0.8, nz);
      normal.set([(nx * c - nz * s) / size / n, 0.8 / n, (nx * s + nz * c) / size / n], at);
      const lit = k === 4 ? 1.08 : 0.9;
      colour.set([dye.r * lit, dye.g * lit, dye.b * lit], at);
    });
    for (let k = 0; k < 4; k++) index.push(i * 5 + ((k + 1) % 4), i * 5 + k, i * 5 + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'spilt-grain';
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
