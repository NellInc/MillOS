import React, { useRef, useState, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame, ThreeEvent } from '@react-three/fiber';
import { HeartParticle } from '../effects/HeartParticle';
import { playCritterSound } from '../../utils/critterAudio';
import { shouldRunThisFrame } from '../../utils/frameThrottle';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { creatureCadence } from '../../simulation/creatureMotion';
import { CreatureBody, type CreatureRigHandle } from '../models/RiggedCreatureModel';
import { SleepingCatCraft, type SleepingCatHandle } from './SleepingCatCraft';
import { CurledCat, ON_THE_BALE } from './millCat/CurledCat';
import { MillCat } from './millCat/MillCat';
import { useCurledCat, useWalkingCat } from './millCat/useCats';

// Hover affordance for petting, matching every other clickable object in the
// scene.
const setPointerCursor = () => {
  document.body.style.cursor = 'pointer';
};
const resetCursor = () => {
  document.body.style.cursor = 'auto';
};

interface CatProps {
  position: [number, number, number];
  rotation?: number;
  color?: string;
  pose?: 'sitting' | 'sleeping';
}

/**
 * The sitting cat's primitive body, kept as the generated cat's fallback.
 *
 * Only the sitting pose is generated. The sleeping cat between the hay bales
 * has its own authored curled body: the generated asset is a sitting animal,
 * so its rig and pose remain untouched. `color` therefore still
 * selects a coat on the sleeping cat and on this fallback, but the generated
 * sitting cat is one grey tabby wherever it appears.
 */
const CAT_PRIMITIVE_GEOS = {
  body: new THREE.CylinderGeometry(0.3, 0.4, 1.2, 12),
  head: new THREE.SphereGeometry(0.35, 12, 12),
  ear: new THREE.ConeGeometry(0.08, 0.25, 8),
  tail: new THREE.TorusGeometry(0.4, 0.08, 6, 12, 2.5),
  eye: new THREE.SphereGeometry(0.04, 8, 8),
};

const CAT_EYE_CALM_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#fbbf24',
  emissive: '#fbbf24',
  emissiveIntensity: 0.5,
  roughness: 0.16,
});

const CAT_EYE_EXCITED_MATERIAL = new THREE.MeshStandardMaterial({
  color: '#ef4444',
  emissive: '#ef4444',
  emissiveIntensity: 0.5,
  roughness: 0.16,
});

const catCoatMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
function getCatCoatMaterial(color: string): THREE.MeshStandardMaterial {
  let mat = catCoatMaterialCache.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
    catCoatMaterialCache.set(color, mat);
  }
  return mat;
}

const CatSittingPrimitive: React.FC<{ color: string; isExcited: boolean }> = ({
  color,
  isExcited,
}) => {
  const coatMaterial = getCatCoatMaterial(color);
  const eyeMaterial = isExcited ? CAT_EYE_EXCITED_MATERIAL : CAT_EYE_CALM_MATERIAL;
  return (
    // The 0.4 lived on the Cat's own group until the generated cat arrived, where
    // it shrank a 0.5 m asset to 0.2 m. It belongs to the primitive, whose parts
    // are authored at 2.5x life size.
    <group scale={0.4}>
      <group>
        {/* Body (Sitting) */}
        <mesh
          position={[0, 0.6, 0]}
          geometry={CAT_PRIMITIVE_GEOS.body}
          material={coatMaterial}
          castShadow
          dispose={null}
        />
        {/* Head */}
        <mesh
          position={[0, 1.4, 0.2]}
          geometry={CAT_PRIMITIVE_GEOS.head}
          material={coatMaterial}
          castShadow
          dispose={null}
        />
        {/* Ears */}
        {[-0.15, 0.15].map((x, i) => (
          <mesh
            key={i}
            position={[x, 1.7, 0.2]}
            rotation={[0, 0, i === 0 ? 0.2 : -0.2]}
            geometry={CAT_PRIMITIVE_GEOS.ear}
            material={coatMaterial}
            dispose={null}
          />
        ))}
        {/* Tail (Curled around) */}
        <mesh
          position={[0.4, 0.2, 0.2]}
          rotation={[0, 0, -0.5]}
          geometry={CAT_PRIMITIVE_GEOS.tail}
          material={coatMaterial}
          dispose={null}
        />
        {/* Eyes (Glowing/Open) */}
        {[-0.12, 0.12].map((x, i) => (
          <mesh
            key={i}
            position={[x, 1.5, 0.48]}
            geometry={CAT_PRIMITIVE_GEOS.eye}
            material={eyeMaterial}
            dispose={null}
          />
        ))}
      </group>
    </group>
  );
};
CatSittingPrimitive.displayName = 'CatSittingPrimitive';

export const Cat = React.memo<CatProps>(
  ({ position, rotation = 0, color = '#1a1a1a', pose = 'sitting' }) => {
    const isSleeping = pose === 'sleeping';
    const walks = useWalkingCat() && !isSleeping;
    const curled = useCurledCat();
    const reducedMotion = useReducedMotion();
    const animationTime = useRef(0);
    const cadence = creatureCadence(Math.round(position[0] * 31 + position[2] * 17));
    const groupRef = useRef<THREE.Group>(null);
    // `CREATURE_SPECS.cat` is `bend: 0` on purpose - a sitting cat does not
    // graze - but `setHeadShake` is not scaled by the spec, so the rig is still
    // the right channel for the pet response. Without this the sitting cat is
    // the one creature in the roster whose skeleton is never driven at all.
    const rigRef = useRef<CreatureRigHandle>(null);
    const sleepingRef = useRef<SleepingCatHandle>(null);
    useEffect(() => {
      if (reducedMotion) sleepingRef.current?.setResting(0);
    }, [reducedMotion]);
    const heartCounter = useRef(0);
    const [isExcited, setIsExcited] = useState(false);
    const [hearts, setHearts] = useState<{ id: number; pos: [number, number, number] }[]>([]);

    // Handle Petting
    const handlePet = (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      playCritterSound('cat');
      setIsExcited(true);
      // Spawn heart above cat (monotonic id avoids key collisions on rapid pets)
      const id = heartCounter.current++;
      setHearts((prev) => [...prev, { id, pos: [0, 1.5, 0] }]);
    };

    // Remove heart
    const removeHeart = (id: number) => {
      setHearts((prev) => prev.filter((h) => h.id !== id));
    };

    // A cat unmounted while hovered must not leave the pointer cursor stuck.
    useEffect(() => resetCursor, []);

    // Reset excitement
    useEffect(() => {
      if (isExcited) {
        const timer = setTimeout(() => setIsExcited(false), 1000);
        return () => clearTimeout(timer);
      }
    }, [isExcited]);

    // A pet response must settle even if the simulation was paused meanwhile.
    useEffect(() => {
      if (isExcited) return;
      if (groupRef.current) {
        groupRef.current.rotation.z = 0;
        groupRef.current.position.y = 0;
      }
      rigRef.current?.setHeadShake(0);
    }, [isExcited]);

    // Animation
    useFrame((_state, delta) => {
      if (!groupRef.current) return;
      const { isTabVisible, gameSpeed } = useGameSimulationStore.getState();
      if (!isTabVisible || (!isExcited && gameSpeed <= 0)) return;
      if (reducedMotion) {
        groupRef.current.rotation.z = 0;
        groupRef.current.position.y = 0;
        sleepingRef.current?.setResting(0);
        return;
      }
      animationTime.current += Math.min(delta, 0.1);

      let yOffset = 0;
      let rOffset = 0;

      if (isExcited) {
        const t = animationTime.current * 20;
        // The curled cat keeps its paws and tail settled during petting.
        // Working if its root stays level while hearts acknowledge the pet.
        rOffset = isSleeping ? 0 : Math.sin(t) * 0.1;
        if (!isSleeping) {
          yOffset = Math.abs(Math.sin(t * 0.5)) * 0.2; // Little jumps if sitting
        }
      }

      groupRef.current.rotation.z = rOffset; // Wiggle side to side
      if (!isSleeping) groupRef.current.position.y = yOffset;

      // The sitting cat's head, on the rig rather than on the group.
      //
      // Excited: a fast lateral shake at half the group's wobble rate, so the
      // head lags the body instead of tracking it - a cat looking round at
      // whoever petted it, not a rigid model shaken as one piece.
      //
      // Idle: a slow, wide look-around. This is the whole of the sitting cat's
      // animation, so without it the one creature on the wishing well is the
      // only body in the roster that never moves at all - and a pet-only
      // response cannot be verified by a motion probe, because a probe does not
      // pet anything. The period is deliberately long and prime-ish against the
      // 0.35 s sample step so successive looks do not land on the same angle.
      if (isSleeping) {
        if (gameSpeed > 0) sleepingRef.current?.setResting(animationTime.current * cadence);
        return;
      }
      const rig = rigRef.current;
      if (!rig || isSleeping) return;
      if (!isExcited && !shouldRunThisFrame(4)) return;
      const time = animationTime.current;
      rig.setHeadShake(
        isExcited
          ? Math.sin(time * 10) * 0.3
          : Math.sin(time * 0.23 * cadence) * 0.45 + Math.sin(time * 0.61 * cadence) * 0.12
      );
    });

    // The sitting cat got up: it keeps this seat among the places of its day.
    if (walks) return <MillCat />;

    // Segment counts below stay where they are. The `onClick` on this group puts
    // every mesh under it into R3F's interaction list, so all of them are
    // raycast on each pointer move with no picking proxy to fall back on; and at
    // scale 0.4 the sitting fallback is intentionally faceted. The sleeping
    // branch is an authored, similarly bounded half-metre curled figure.
    return (
      <group
        name={isSleeping ? 'sleeping-farm-cat' : undefined}
        position={isSleeping && curled ? ON_THE_BALE : position}
        rotation={[0, rotation, 0]}
        onClick={handlePet}
        onPointerOver={setPointerCursor}
        onPointerOut={resetCursor}
      >
        <group ref={groupRef}>
          {isSleeping && curled ? (
            <CurledCat ref={sleepingRef} />
          ) : isSleeping ? (
            // ART G3: goes when G3 is on for good
            <SleepingCatCraft ref={sleepingRef} colour={color} />
          ) : (
            // ART G3: goes when G3 is on for good, with CatSittingPrimitive and the rig's head shake
            <CreatureBody
              creature="cat"
              ref={rigRef}
              fallback={<CatSittingPrimitive color={color} isExcited={isExcited} />}
            />
          )}
        </group>
        {/* Local Hearts */}
        {hearts.map((h) => (
          <HeartParticle key={h.id} position={h.pos} onComplete={() => removeHeart(h.id)} />
        ))}
      </group>
    );
  }
);

Cat.displayName = 'Cat';
