import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { MILL_LIVERY } from '../../constants/millLivery';
import { applyWorldSurface } from '../../utils/worldSurface';
import { artOn } from '../../runtime/artSwitches';
import { useDracoGLTF } from '../../utils/dracoLoader';
import { GENERATED_ASSET_PATHS } from '../../utils/modelLoader';
import { withoutBayDoors } from './garage/garageRoom';
import {
  archBadgeGeometry,
  barrierLiveryGeometry,
  binLiveryGeometry,
  millSignGeometry,
  scaleHutLiveryGeometry,
  tractorBadgeGeometry,
  type SignSpec,
} from './millSigns';

let paint: THREE.MeshStandardMaterial | null = null;
/** Enamel for boards, badges and station furniture: one material, so the still batcher joins them. */
export const millPaint = (): THREE.MeshStandardMaterial =>
  (paint ??= applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'mill-sign-paint',
      vertexColors: true,
      // Enamel gone matt: at 0.6 a low sun turned the whole board white.
      roughness: 0.95,
      metalness: 0,
    }),
    'painted'
  ));

type Place = Pick<React.JSX.IntrinsicElements['mesh'], 'position' | 'rotation' | 'castShadow'>;

/** A shape made once for this mount, in the mill's paint. What lies flat on a wall or a machine throws no shadow of its own. */
export const Painted: React.FC<Place & { make: () => THREE.BufferGeometry }> = ({
  make,
  ...place
}) => {
  const geometry = useMemo(make, [make]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      name={geometry.name}
      geometry={geometry}
      material={millPaint()}
      castShadow
      receiveShadow
      dispose={null}
      {...place}
    />
  );
};

/** One of the mill's boards (`millSignList.ts`), about its own middle, facing +z. */
export const MillSign: React.FC<Place & { sign: SignSpec }> = ({ sign, ...place }) => {
  const make = useMemo(() => () => millSignGeometry(sign), [sign]);
  return <Painted make={make} {...place} />;
};

/** The great wheat badge in the arch over a dock, about the glass it is bolted through. */
export const ArchBadge: React.FC<Place> = (place) => (
  <Painted make={archBadgeGeometry} castShadow={false} {...place} />
);

/** Cream and gold lines, and the badge, on the back yard's two wheeled bins. */
export const BinLivery: React.FC<Place> = (place) => (
  <Painted make={binLiveryGeometry} castShadow={false} {...place} />
);
/** On a gate barrier's post. */
export const BarrierLivery: React.FC<Place> = (place) => (
  <Painted make={barrierLiveryGeometry} castShadow={false} {...place} />
);
/** A green dado and a gold line round the weighing hut in the yard. */
export const ScaleHutLivery: React.FC<Place> = (place) => (
  <Painted make={scaleHutLiveryGeometry} castShadow={false} {...place} />
);

/** The yard tractor's own badge. */
export const TractorBadge: React.FC = () => (
  <Painted make={tractorBadgeGeometry} castShadow={false} />
);

/** Slate blue and blue grey, by a colour's own red, green and blue. */
const slate = (r: number, g: number, b: number) => b > r * 1.18 && b >= g * 0.94;

/** Nothing lighter than this is a pane. */
const GLASS = 0.012;
/** On a pillar, nothing darker than this is its own paint. */
const WARNING_BLACK = 0.06;

/**
 * The garage's delivered model with its slate blue painted out in the livery's green
 * (D14), and without its painted doors where the bays have real ones (D12).
 */
export const GarageBody: React.FC = () => {
  const { scene } = useDracoGLTF(GENERATED_ASSET_PATHS.yardMaintenanceBody);
  const painted = useMemo(() => {
    const model = scene.clone(true);
    const owned: { dispose: () => void }[] = [];
    const green = new THREE.Color(MILL_LIVERY.green);
    const light = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const c = new THREE.Color();
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const inks = mesh.geometry.getAttribute('color');
      if (!inks) return;
      const at = mesh.geometry.getAttribute('position');
      const geometry = mesh.geometry.clone();
      if (artOn('D12')) withoutBayDoors(geometry);
      const paintwork = new Float32Array(inks.count * 3);
      for (let i = 0; i < inks.count; i += 1) {
        c.fromBufferAttribute(inks, i).toArray(paintwork, i * 3);
        // Every shade keeps its own depth, so ribs, doors and gutters still part.
        const depth = light(c);
        if (artOn('D14') && slate(c.r, c.g, c.b) && depth > GLASS) {
          const pillar = Math.abs(at.getX(i)) > 4.4 && at.getZ(i) > 4.7 && at.getY(i) < 5.3;
          // The black of a pillar's yellow and black band is a warning, and stays.
          if (pillar && depth < WARNING_BLACK) continue;
          if (pillar) c.set(MILL_LIVERY.cream).multiplyScalar(0.82);
          else c.copy(green).multiplyScalar((0.72 * depth) / light(green));
        }
        c.toArray(paintwork, i * 3);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(paintwork, 3));
      mesh.geometry = geometry;
      owned.push(geometry);
      if (artOn('D12')) {
        // ART D12: paint is no metal. The delivered map makes the painted steel half metal, and
        // the lamps over the doors ran down it as a hard bright line.
        const matt = (mesh.material as THREE.MeshStandardMaterial).clone();
        matt.metalness = 0.12;
        mesh.material = matt;
        owned.push(matt);
      }
    });
    return { model, owned };
  }, [scene]);
  useEffect(() => () => painted.owned.forEach((made) => made.dispose()), [painted]);
  return <primitive object={painted.model} />;
};
