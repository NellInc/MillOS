import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRecordingGl } from '../../test/recordingGl';
import { drawOnceAnywhere } from './drawnFromTheStart';

const drawn = (mesh: THREE.Mesh) => (mesh.onAfterRender as unknown as () => void).call(mesh);

describe('drawn from the start', () => {
  it('draws every part once, then leaves it out of view like anything else', () => {
    const root = new THREE.Group();
    const parts = [new THREE.Mesh(), new THREE.Mesh()];
    const always = new THREE.Mesh();
    always.frustumCulled = false;
    root.add(...parts, always);
    const first = drawOnceAnywhere(root);
    expect(parts.map((p) => p.frustumCulled)).toEqual([false, false]);
    drawn(parts[0]);
    expect(first.waiting()).toBe(true);
    drawn(parts[1]);
    expect(first.waiting()).toBe(false);
    expect(parts.map((p) => p.frustumCulled)).toEqual([true, true]);
    // The draw packer passes over a mesh with a hook of its own.
    expect(parts.some((p) => Object.hasOwn(p, 'onAfterRender'))).toBe(false);
    expect(always.frustumCulled).toBe(false);
  });

  it('does not wait for a part that was replaced before it was drawn', () => {
    const root = new THREE.Group();
    const gone = new THREE.Mesh();
    root.add(gone);
    const first = drawOnceAnywhere(root);
    expect(first.waiting()).toBe(true);
    root.remove(gone);
    expect(first.waiting()).toBe(false);
  });

  it('puts everything back when it is stopped', () => {
    const root = new THREE.Group();
    const part = new THREE.Mesh();
    root.add(part);
    const first = drawOnceAnywhere(root);
    first.stop();
    expect(part.frustumCulled).toBe(true);
    expect(first.waiting()).toBe(false);
  });

  /** Shapes on the card, which is what the loading cover watches, after each of three pictures. */
  function shapesAfterEachPicture(fromTheStart: boolean) {
    const { canvas, context } = createRecordingGl();
    const renderer = new THREE.WebGLRenderer({ canvas, context });
    renderer.setSize(64, 64, false);
    const scene = new THREE.Scene();
    const lorry = new THREE.Group();
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const door = new THREE.Mesh(new THREE.PlaneGeometry(), lamp.material);
    door.position.x = 40;
    lorry.add(lamp, door);
    scene.add(lorry);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 50);
    if (fromTheStart) drawOnceAnywhere(lorry);
    const count = () => {
      renderer.render(scene, camera);
      return renderer.info.memory.geometries;
    };
    const first = count();
    // A lamp that lights changes a number and no shape.
    lamp.material.emissiveIntensity = 4;
    const lit = count();
    camera.lookAt(0, 0, 0);
    const lampSeen = count();
    camera.lookAt(40, 0, 0);
    const doorSeen = count();
    return [first, lit, lampSeen, doorSeen];
  }

  it('sends every shape with the first picture, so none comes later', () => {
    const [none, lit, lamp, door] = shapesAfterEachPicture(false);
    expect([lit - none, lamp - none, door - none]).toEqual([0, 1, 2]);
    const [first, ...later] = shapesAfterEachPicture(true);
    expect(first - none).toBe(2);
    expect(later).toEqual([first, first, first]);
  });
});
