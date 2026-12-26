import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { passByHidden } from './passByHidden';

/** A group of two people, each with a body group and a hand, the way the village's stand in it. */
function crowd() {
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  group.position.set(3, 1, -2);
  scene.add(group);
  const people = [0, 1].map((i) => {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const hand = new THREE.Bone();
    root.position.set(i * 2, 0, i);
    root.rotation.y = 0.4 + i;
    body.position.y = 0.9;
    hand.position.set(0.3, 0.4, 0.1);
    hand.rotation.x = 0.7;
    body.add(hand);
    root.add(body);
    group.add(root);
    return { root, body, hand };
  });
  return { scene, group, people };
}

const where = ({ matrixWorld }: THREE.Object3D) => [...matrixWorld.elements];

describe('a group that passes by its hidden children', () => {
  it('stands where three would have put it, with everybody who is shown', () => {
    const stock = crowd();
    const ours = crowd();
    const back = passByHidden(ours.group);
    for (const world of [stock, ours]) {
      // One who places himself, and a second frame with everybody somewhere else.
      const { root } = world.people[1];
      root.matrixAutoUpdate = false;
      root.matrix.makeTranslation(1, 0, 5);
      world.scene.updateMatrixWorld();
      world.group.position.x = -4;
      world.group.scale.setScalar(1.2);
      world.people[0].root.position.z = 6;
      world.people[0].hand.rotation.x = -0.2;
      root.matrix.makeRotationY(0.8);
      world.scene.updateMatrixWorld();
    }
    expect(where(ours.group)).toEqual(where(stock.group));
    ours.people.forEach((person, i) => {
      expect(where(person.root)).toEqual(where(stock.people[i].root));
      expect(where(person.hand)).toEqual(where(stock.people[i].hand));
    });
    back?.();
    expect(Object.hasOwn(ours.group, 'updateMatrixWorld')).toBe(false);
  });

  it('works out nothing below somebody hidden, and all of it once they are shown again', () => {
    const { scene, group, people } = crowd();
    passByHidden(group);
    scene.updateMatrixWorld();
    const [{ root, hand }, other] = people;
    const before = where(hand);
    root.visible = false;
    root.position.x = 9;
    hand.rotation.x = 1.4;
    other.root.position.x = 5;
    scene.updateMatrixWorld();
    expect(where(hand)).toEqual(before);
    expect(other.root.matrixWorld.elements[12]).toBe(group.position.x + 5);

    root.visible = true;
    scene.updateMatrixWorld();
    const now = where(hand);
    expect(now).not.toEqual(before);
    scene.updateMatrixWorld(true);
    expect(where(hand)).toEqual(now);
  });

  it('answers whoever asks for the place of somebody hidden', () => {
    const { scene, group, people } = crowd();
    passByHidden(group);
    scene.updateMatrixWorld();
    const [{ root, hand }] = people;
    root.visible = false;
    root.position.x = 9;
    scene.updateMatrixWorld();
    const asked = hand.getWorldPosition(new THREE.Vector3());
    root.visible = true;
    scene.updateMatrixWorld();
    expect(asked.distanceTo(new THREE.Vector3().setFromMatrixPosition(hand.matrixWorld))).toBe(0);
  });

  // From a distance the crowd's one skin is drawn from the bones of the hidden near body.
  it('keeps moving a body that is hidden inside somebody shown', () => {
    const { scene, group, people } = crowd();
    passByHidden(group);
    people[0].body.visible = false;
    scene.updateMatrixWorld();
    const before = where(people[0].hand);
    people[0].hand.rotation.x = -1;
    scene.updateMatrixWorld();
    expect(where(people[0].hand)).not.toEqual(before);
  });

  // Working if the four groups with the most hidden people have it: 6,900 objects a frame.
  it.each([
    ['villageLife/PeopleAbout.tsx', 'name={name}'],
    ['market/AtTheirWork.tsx', 'name="market-keepers"'],
    ['yardLife/FrontYardWork.tsx', 'name="front-yard-work"'],
    ['exterior/CanalCrew.tsx', 'name="canal-crew"'],
  ])('is what the people of %s stand in', (file, name) => {
    const source = readFileSync(resolve('src/components', file), 'utf8');
    const groups = source.match(/<group\b[^>]*>/g) ?? [];
    const theirs = groups.filter((group) => group.includes(name));
    expect(theirs).toHaveLength(1);
    expect(theirs[0]).toContain('ref={passByHidden}');
  });
});
