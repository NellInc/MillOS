/**
 * The dark under somebody's boots (endLife). In the sun's shadow map a leg is thinner than
 * one point, so its shade begins at the hips and from a few steps off people seem to float.
 * One soft oval each, all in one draw.
 */
import * as THREE from 'three';
import { POLYGON_OFFSET } from '../../constants/renderLayers';

const DARK = 0.5;
const [WIDE, LONG] = [0.36, 0.27];
const SIDES = 12;

function oval(): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const ring = (reach: number, dark: number) => {
    for (let i = 0; i < SIDES; i++) {
      const turn = (i / SIDES) * 2 * Math.PI;
      position.push(Math.sin(turn) * WIDE * reach, 0, Math.cos(turn) * LONG * reach);
      color.push(0, 0, 0, dark);
    }
  };
  position.push(0, 0, 0);
  color.push(0, 0, 0, DARK);
  ring(0.5, DARK * 0.75);
  ring(1, 0);
  for (let i = 0; i < SIDES; i++) {
    const [a, b] = [1 + i, 1 + ((i + 1) % SIDES)];
    index.push(0, a, b, a, a + SIDES, b + SIDES, a, b + SIDES, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const { factor, units } = POLYGON_OFFSET.exteriorOverlay;
const SHADE = new THREE.MeshBasicMaterial({
  name: 'foot-shade',
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: factor,
  polygonOffsetUnits: units,
});

const spot = new THREE.Matrix4();

export class FootShade {
  readonly mesh: THREE.InstancedMesh;
  constructor(most: number) {
    this.mesh = new THREE.InstancedMesh(oval(), SHADE, most);
    this.mesh.name = 'foot-shade';
    this.mesh.count = 0;
    // Under whoever is there today, anywhere in the place.
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  /** Begin again, once a frame. */
  clear() {
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  under({ position: { x, y, z }, rotation }: THREE.Object3D) {
    spot.makeRotationY(rotation.y).setPosition(x, y + 0.012, z);
    this.mesh.setMatrixAt(this.mesh.count++, spot);
    this.mesh.visible = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
