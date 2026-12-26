/** A hot-air balloon over the valley at dawn (art E18): three draws, only while it flies. */
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createPresentedClock, stepPresentedClock } from '../../simulation/presentedClock';
import { balloonAt, createBalloonPose } from '../../simulation/rareFlights';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import {
  balloonBasket,
  balloonCloth,
  balloonEnvelope,
  balloonFlame,
  FLAME_FOOT,
} from './balloonShape';
import { RARE_THINGS } from './craft';
import type { RareDayProps } from './RareDays';
import { createStage } from './stage';

const pose = createBalloonPose();
/** Metres: past this it is a speck in the haze, and may come or go. */
const FAR = 620;

export function Balloon({ on, standing }: RareDayProps) {
  const clock = useMemo(() => {
    const { gameDay, gameTime } = useGameSimulationStore.getState();
    return createPresentedClock(gameDay * 24 + gameTime);
  }, []);
  const parts = useMemo(() => {
    const { map, glow } = balloonCloth();
    const cloth = new THREE.MeshStandardMaterial({
      name: 'rare-balloon-cloth',
      map,
      emissiveMap: glow,
      emissive: '#ffb066',
      emissiveIntensity: 0,
      roughness: 0.62,
      side: THREE.DoubleSide,
    });
    const fire = new THREE.MeshBasicMaterial({
      name: 'rare-balloon-fire',
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const envelope = new THREE.Mesh(balloonEnvelope(), cloth);
    const basket = new THREE.Mesh(balloonBasket(), RARE_THINGS);
    const flame = new THREE.Mesh(balloonFlame(), fire);
    flame.position.y = FLAME_FOOT;
    const balloon = new THREE.Group();
    balloon.name = 'rare-balloon';
    balloon.add(envelope, basket, flame);
    balloon.visible = false;
    balloon.traverse((part) => {
      part.raycast = () => {};
    });
    const place = new THREE.Sphere(new THREE.Vector3(), 13);
    return { balloon, envelope, basket, flame, cloth, fire, map, glow, place };
  }, []);
  const stage = useMemo(() => createStage(parts.place, FAR), [parts]);
  useEffect(
    () => () => {
      for (const part of [parts.envelope, parts.basket, parts.flame]) part.geometry.dispose();
      for (const part of [parts.cloth, parts.fire, parts.map, parts.glow]) part.dispose();
      standing(false);
    },
    [parts, standing]
  );

  useFrame(({ camera }, delta) => {
    stepPresentedClock(clock, useGameSimulationStore.getState(), delta);
    const hour = ((clock.hour % 24) + 24) % 24;
    const flies = on && balloonAt(hour, pose);
    const { balloon, place, flame, fire, cloth } = parts;
    if (flies) {
      balloon.position.set(pose.x, pose.y, pose.z);
      // It leans a hair as it swings under its own top.
      balloon.rotation.set(0.012 * Math.sin(hour * 97), pose.yaw, 0.012 * Math.cos(hour * 83));
      place.center.set(pose.x, pose.y + 12, pose.z);
    }
    balloon.visible = stage.step(flies, camera, clock.cut);
    standing(balloon.visible);
    if (!balloon.visible) return;
    const lit = flies ? pose.flame : 0;
    flame.visible = lit > 0.02;
    flame.scale.set(1, 0.35 + 0.65 * lit, 1);
    fire.opacity = 0.85 * lit;
    // By day the cloth lets a little of the sky through; the burner fills it with light,
    // which shows less the higher the sun is.
    const day = THREE.MathUtils.smoothstep(hour, 5.7, 7.6);
    cloth.emissiveIntensity = 0.05 + 0.16 * day + lit * (1.5 - 0.95 * day);
  });

  return <primitive object={parts.balloon} dispose={null} />;
}
