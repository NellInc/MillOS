import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { playCritterSound } from '../../utils/critterAudio';
import { WATER_VISUAL_TIME } from '../../utils/waterAppearance';
import { HeartParticle } from '../effects/HeartParticle';
import { LAKE_BASIN } from '../terrain/lakeBasin';
import { birdAt, birdsOf, type BirdPlace, type Reach } from './Waterfowl';

/** Round a swan, neck and all, in its own frame. */
const BOX = new THREE.BoxGeometry(0.62, 0.9, 1.25);
const UNSEEN = new THREE.MeshBasicMaterial();

/**
 * Click boxes that swim with the swans (ART A17). The honk came from two still
 * geese on the lake and two at the lock, which are gone. A box draws nothing
 * (`visible={false}`), and neither three's raycaster nor R3F asks about that.
 * Working if a click on a moving swan honks once and a heart rises where it is.
 */
export const SwanHonkTargets = memo(function SwanHonkTargets({ reach }: { reach: Reach }) {
  const swans = useMemo(() => birdsOf(reach).filter((bird) => bird.tall), [reach]);
  const boxes = useRef<(THREE.Mesh | null)[]>([]);
  const at = useRef<BirdPlace>({ x: 0, z: 0, heading: 0, speed: 0 });
  const over = useRef(false);
  const count = useRef(0);
  const [hearts, setHearts] = useState<{ id: number; pos: [number, number, number] }[]>([]);
  const level = reach === 'lake' ? LAKE_BASIN.waterLevel : 0.15;
  const point = (on: boolean) => {
    if (over.current === on) return;
    over.current = on;
    document.body.style.cursor = on ? 'pointer' : 'auto';
  };
  // Only a swan that set the cursor puts it back.
  useEffect(() => () => point(false), []);
  useFrame(() => {
    for (let i = 0; i < swans.length; i++) {
      const box = boxes.current[i];
      if (!box) continue;
      birdAt(swans[i], WATER_VISUAL_TIME.value, at.current);
      box.position.set(at.current.x, level + 0.4, at.current.z);
      box.rotation.y = at.current.heading;
    }
  });
  const honk = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    playCritterSound('goose');
    const { x, y, z } = event.object.position;
    const id = ++count.current;
    setHearts((now) => [...now, { id, pos: [x, y + 0.65, z] }]);
  };
  return (
    <group
      name={`${reach}-swan-honk-targets`}
      userData={{ noStaticBatch: true }}
      onPointerOver={(event) => {
        event.stopPropagation();
        point(true);
      }}
      onPointerOut={() => point(false)}
    >
      {swans.map((_, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            boxes.current[i] = mesh;
          }}
          visible={false}
          geometry={BOX}
          material={UNSEEN}
          onClick={honk}
          dispose={null}
        />
      ))}
      {hearts.map((heart) => (
        <HeartParticle
          key={heart.id}
          position={heart.pos}
          onComplete={() => setHearts((now) => now.filter(({ id }) => id !== heart.id))}
        />
      ))}
    </group>
  );
});
