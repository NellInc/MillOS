import * as THREE from 'three';
import { FORKLIFT_CAB_FLOOR } from '../../constants/forkliftCab';
import { FORKLIFT_SEAT_VIEW } from '../../constants/forkliftSeatView';

/**
 * The forklift's dash (art entry D2), in vehicle metres: a hooded cowl on the
 * toe board's lip, a console at the driver's right with two levers in rubber
 * boots, and a solid step under the floor plate, which used to hang over the
 * deck as a thin slab. Merged into the guard, so it costs no draw of its own.
 */

/** A lever on its pivot at the origin, up along +y. */
export function createForkliftLever(): THREE.BufferGeometry[] {
  const { length, knob } = FORKLIFT_SEAT_VIEW.levers;
  return [
    new THREE.CylinderGeometry(0.0055, 0.0075, length, 10).translate(0, length / 2, 0),
    new THREE.CylinderGeometry(0.011, 0.008, 0.02, 12).translate(0, length - 0.018, 0),
    new THREE.SphereGeometry(knob, 18, 12).scale(1, 1.12, 1).translate(0, length + 0.006, 0),
  ];
}

export function createForkliftDash(withLevers: boolean): THREE.BufferGeometry[] {
  const { dash, console: box, levers } = FORKLIFT_SEAT_VIEW;
  const parts: THREE.BufferGeometry[] = [];
  const shape = new THREE.Shape(dash.profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const edge = 0.007;
  const width = dash.halfWidth * 2 - edge * 2;
  parts.push(
    new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: edge,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
      // Drawn in (z, y): stood across the cab.
      .rotateY(-Math.PI / 2)
      .translate(width / 2, 0, 0)
  );
  // The console: a box with its top edges taken off, and a leg down to the deck.
  const side = new THREE.Shape();
  side.moveTo(box.minZ + 0.02, box.bottom);
  side.lineTo(box.minZ, box.top - 0.03);
  side.lineTo(box.minZ + 0.022, box.top);
  side.lineTo(box.maxZ - 0.03, box.top);
  side.lineTo(box.maxZ, box.top - 0.04);
  side.lineTo(box.maxZ, box.bottom);
  const across = box.maxX - box.minX - 0.012;
  parts.push(
    new THREE.ExtrudeGeometry(side, {
      depth: across,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
      .rotateY(-Math.PI / 2)
      .translate(box.maxX - 0.006, 0, 0)
  );
  parts.push(
    new THREE.BoxGeometry(0.07, box.bottom - 0.64, 0.055).translate(
      (box.minX + box.maxX) / 2 - 0.02,
      (box.bottom + 0.64) / 2,
      box.maxZ - 0.045
    )
  );
  for (const x of levers.xs) {
    // The boot: three folds of rubber up the lever's foot.
    for (let i = 0; i < 3; i += 1)
      parts.push(
        new THREE.CylinderGeometry(0.0155 - i * 0.003, 0.023 - i * 0.004, 0.013, 16).translate(
          x,
          levers.y + 0.01 + i * 0.012,
          levers.z - i * 0.0045
        )
      );
    if (withLevers)
      for (const part of createForkliftLever())
        parts.push(part.rotateX(levers.lean).translate(x, levers.y, levers.z));
  }
  // The step: the floor plate stands on the deck instead of over it.
  const F = FORKLIFT_CAB_FLOOR;
  parts.push(
    new THREE.BoxGeometry(F.halfWidth * 2 + 0.026, F.top - 0.022 - 0.62, F.maxZ - F.minZ).translate(
      0,
      (F.top - 0.022 + 0.62) / 2,
      (F.maxZ + F.minZ) / 2
    )
  );
  return parts;
}
