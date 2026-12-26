/**
 * The shade where the avenue's trees meet the grass (finWater). It lay on the ground as
 * whole patches, pulled toward the eye so that the grass would not swallow them, and the
 * trunk standing in the middle of one wore its front edge: a dark hoop round every white
 * birch. These patches have the trunk cut out of them.
 */
import * as THREE from 'three';
import { WAY_TREES } from '../../constants/meadowWay';
import { foliageJitter } from './InstancedFoliage';
import { fieldPlace } from './valleyTrees/oldPlaces';
import { placeTree } from './valleyTrees/placing';

const SIDES = 10;
/** A trunk at the ground, metres, before its tree's own scale. */
const TRUNK = 0.28;

export function treeContact(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const rgba: number[] = [];
  for (const [x, z, scale] of WAY_TREES) {
    const at: [number, number, number] = [x, 0, z];
    const stands = fieldPlace(at, 'oak', scale * foliageJitter(at).scaleJitter);
    const trunk = TRUNK * placeTree(stands, x, z).scale[0];
    for (const [rx, rz, opacity] of [
      [0.95 * scale, 0.95 * scale, 0.71],
      [3.37 * scale, 2.75 * scale, 0.29],
    ]) {
      const put = (i: number, rim: boolean) => {
        const a = (i / SIDES) * Math.PI * 2;
        // The outer corners reach past the picture's round, whose edge is nothing.
        const [u, v] = rim
          ? [Math.cos(a) * 1.06, Math.sin(a) * 1.06]
          : [(Math.cos(a) * trunk) / rx, (Math.sin(a) * trunk) / rz];
        pos.push(x + u * rx, 0, z + v * rz);
        uv.push((u + 1) / 2, (v + 1) / 2);
        rgba.push(1, 1, 1, opacity);
      };
      for (let i = 0; i < SIDES; i++) {
        put(i, false);
        put(i + 1, false);
        put(i, true);
        put(i, true);
        put(i + 1, false);
        put(i + 1, true);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  g.computeVertexNormals();
  return g;
}
