import React from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SITE_LAYOUT } from '../../constants/siteLayout';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';
import { SIFTER_SUSPENSION } from '../machines/sifterSuspension';
import {
  GALLERY_THROAT_HALF,
  HALL_CABLE_TRAYS,
  HALL_PROPS,
  type HallCableTray,
} from './hallDressingLayout';

/**
 * THE HALL FROM BEHIND AND FROM BELOW (`finMills`, part 9): the sheets on a switchboard's
 * back, the cables on the ladder tray, and the plates that close the holes in the gallery's
 * deck round the sifters' socks. One still mesh.
 */
const SHEET = {
  gap: '#23282b',
  sheet: '#aeb3af',
  slot: '#2b3134',
  screw: '#d6dad8',
  duct: '#9aa1a5',
  seam: '#5d666b',
  yellow: '#e2b52c',
  black: '#17191a',
} as const;

/** One paint for all of it. */
const PAINTED = new THREE.MeshStandardMaterial({
  name: 'hall-backs-paint',
  color: '#ffffff',
  vertexColors: true,
  roughness: 0.55,
  metalness: 0.03,
});

/** Five sections of 0.8 m, as `MotorControlCentre` in `HallDressing.tsx` builds them. */
const MCC_LENGTH = 4;

/** A flat three-sided plate standing on a face that looks toward -z. */
const triangle = (radius: number, x: number, y: number, z: number) =>
  new THREE.CircleGeometry(radius, 3)
    .rotateZ(Math.PI / 2)
    .rotateY(Math.PI)
    .translate(x, y - radius * 0.2, z);

/**
 * The back of a motor-control centre, in the cabinet's own frame (front +z, back at -0.3):
 * two screwed sheets to a section with a shadow gap all round, slots where the air goes in
 * and out, one warning plate, and on top the channel its feeders leave by.
 */
function createSwitchboardBack(length: number): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const back = -0.3;
  const sections = 5;
  const pitch = length / sections;
  const width = pitch - 0.045;
  g.box([length - 0.05, 2.06, 0.006], [0, 1.15, back - 0.003], SHEET.gap);
  for (let i = 0; i < sections; i++) {
    const x = -length / 2 + pitch * (i + 0.5);
    for (const [y, height, slots] of [
      [0.7, 1.09, 0.4],
      [1.72, 0.87, 1.94],
    ] as const) {
      g.rolled([width, height, 0.026], [x, y, back - 0.016], SHEET.sheet, 0.008, 0.05);
      for (let k = 0; k < 5; k++)
        g.box([width * 0.62, 0.016, 0.004], [x, slots + k * 0.042, back - 0.03], SHEET.slot);
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          g.add(
            new THREE.CircleGeometry(0.014, 6)
              .rotateY(Math.PI)
              .translate(x + sx * (width / 2 - 0.045), y + sy * (height / 2 - 0.05), back - 0.0305),
            SHEET.screw
          );
    }
  }
  // One warning plate, at eye height on the middle sheet: a flash in a triangle.
  const sign = 1.56;
  g.add(triangle(0.17, 0, sign, back - 0.031), SHEET.black);
  g.add(triangle(0.138, 0, sign, back - 0.033), SHEET.yellow);
  for (const [w, h, x, y, lean] of [
    [0.03, 0.085, 0.012, 0.028, -0.42],
    [0.03, 0.085, -0.012, -0.042, -0.42],
    [0.062, 0.02, 0, -0.006, 0.25],
  ] as const)
    g.add(
      new THREE.PlaneGeometry(w, h)
        .rotateZ(lean)
        .rotateY(Math.PI)
        .translate(x, sign + y - 0.012, back - 0.035),
      SHEET.black
    );
  g.rolled([length - 0.5, 0.17, 0.26], [0, 2.385, 0.02], SHEET.duct, 0.01, 0.05);
  for (const s of [-1, 0, 1])
    g.box([0.03, 0.18, 0.27], [s * (length / 2 - 0.9), 2.385, 0.02], SHEET.seam);
  g.box([0.4, 0.09, 0.2], [0, 2.3, 0.02], SHEET.seam);
  return g.finish();
}

/** Across the tray, thickness, colour: seven cables laid side by side, none quite straight. */
const CABLES = [
  [-0.176, 0.026, '#4b5054'],
  [-0.118, 0.019, '#6d7377'],
  [-0.062, 0.029, '#3a3f43'],
  [0.002, 0.022, '#a35f30'],
  [0.056, 0.026, '#595f63'],
  [0.112, 0.018, '#3f4448'],
  [0.17, 0.028, '#747a7d'],
] as const;

/** The cables on a ladder, in world metres. They lie on the rungs' top. */
export function createLadderCables(tray: HallCableTray): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const from = Math.min(tray.fromX, tray.toX) + 0.05;
  const to = Math.max(tray.fromX, tray.toX) - 0.05;
  const steps = Math.ceil((to - from) / 2.4);
  CABLES.forEach(([across, radius, colour], n) => {
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const x = from + ((to - from) * i) / steps;
      return new THREE.Vector3(
        x,
        tray.y + 0.02 + radius,
        tray.z + across + 0.011 * Math.sin(x * 0.9 + n * 2.1) + 0.006 * Math.sin(x * 2.3 + n)
      );
    });
    const path = new THREE.CatmullRomCurve3(points);
    g.add(new THREE.TubeGeometry(path, steps, radius, 6, false), colour);
  });
  return g.finish();
}

/** The hole left round a sock, which swings with its sifter. */
export const DECK_COLLAR = {
  sock: SIFTER_SUSPENSION.sock.radius * 0.5,
  bore: SIFTER_SUSPENSION.sock.radius * 0.5 + 0.07,
} as const;

/**
 * Under each sifter the deck has a square hole of 1.1 m and a sock of 0.36 m in it. Four
 * angles trim the hole, a plate in two halves closes it to a hand's breadth round the sock,
 * and a black rubber skirt hides what is above.
 */
export function createDeckCollars(): THREE.BufferGeometry {
  const g = new PlotGeometry();
  const steel = '#2c4a4b';
  const plate = '#7c8584';
  const under = SITE_LAYOUT.datum.mezzanine - 0.15 - 0.16;
  const half = GALLERY_THROAT_HALF;
  const { bore, sock } = DECK_COLLAR;
  for (const { position } of SITE_LAYOUT.machines.sifters) {
    const [x, , z] = position;
    for (const s of [-1, 1]) {
      g.box([half * 2 + 0.2, 0.09, 0.1], [x, under - 0.045, z + s * (half + 0.05)], steel);
      g.box([0.1, 0.09, half * 2], [x + s * (half + 0.05), under - 0.045, z], steel);
      // Each half of the plate, cut to the bore, a finger from the other.
      const shape = new THREE.Shape();
      shape.moveTo(0.008, -half);
      shape.lineTo(half, -half);
      shape.lineTo(half, half);
      shape.lineTo(0.008, half);
      shape.lineTo(0.008, bore);
      shape.absarc(0, 0, bore, Math.PI / 2, -Math.PI / 2, true);
      shape.closePath();
      const sheet = new THREE.ExtrudeGeometry(shape, {
        depth: 0.02,
        bevelEnabled: false,
        curveSegments: 10,
      });
      g.add(
        sheet
          .rotateX(Math.PI / 2)
          .rotateY(s < 0 ? Math.PI : 0)
          .translate(x, under - 0.03, z),
        plate
      );
      // The two halves of the collar meet in a bolted lug.
      g.box([0.05, 0.11, 0.09], [x, under - 0.1, z + s * (bore + 0.07)], steel);
    }
    const ring = (profile: readonly (readonly [number, number])[], colour: string) =>
      g.add(
        new THREE.LatheGeometry(
          profile.map(([r, y]) => new THREE.Vector2(r, y)),
          16
        ).translate(x, under, z),
        colour
      );
    ring(
      [
        [bore, 0],
        [bore, -0.15],
        [bore + 0.03, -0.15],
        [bore + 0.03, -0.045],
      ],
      steel
    );
    ring(
      [
        [bore + 0.01, 0.06],
        [sock + 0.012, 0.1],
        [bore + 0.002, 0.02],
        [bore + 0.002, -0.05],
      ],
      '#121415'
    );
  }
  return g.finish();
}

/** All of it in one shape: it never moves, and one draw is enough. */
function createHallBacks(): THREE.BufferGeometry {
  const parts = [...HALL_CABLE_TRAYS.map(createLadderCables), createDeckCollars()];
  // The board by the packers has louvres and a channel already (`OptimizedFactoryInfrastructure.tsx`).
  for (const { id, x, baseY, z, rotation } of HALL_PROPS)
    if (id === 'mcc-milling')
      parts.push(createSwitchboardBack(MCC_LENGTH).rotateY(rotation).translate(x, baseY, z));
  const whole = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!whole) throw new Error('The backs in the hall do not go together');
  return whole;
}

let whole: THREE.BufferGeometry | null = null;
/** What each piece lies on casts the shadow already. */
export const HallBacks: React.FC = () => {
  whole ??= createHallBacks();
  return <mesh geometry={whole} material={PAINTED} receiveShadow dispose={null} />;
};
