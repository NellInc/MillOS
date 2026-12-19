import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { route42 } from '../../stores/route42Ride';
import { visualTerm } from '../../runtime/visualTerms';
import { PlotGeometry } from '../../utils/authoredPlotGeometry';

const lettering = visualTerm('journeyCoach');

// The silk blind is read through the windscreen, above it from the outside,
// and above the kerbside opening light. All three faces use the same roller.
function makeBlind() {
  const b = new PlotGeometry();
  b.add(new THREE.PlaneGeometry(1.53, 0.228).translate(0, 2.612, 4.015), '#ffffff');
  b.add(
    new THREE.PlaneGeometry(1.53, 0.228).rotateY(Math.PI).translate(0, 2.609, 3.887),
    '#ffffff'
  );
  b.add(
    new THREE.PlaneGeometry(1.04, 0.156).rotateY(-Math.PI / 2).translate(-1.102, 2.545, 0.3),
    '#ffffff'
  );
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 232;
  const ink = canvas.getContext('2d')!;
  // Fixed enamelled place names, as on the vehicle and the stop flags.
  for (const [row, name] of ['MEADOW', 'MILL'].entries()) {
    ink.save();
    ink.translate(0, row * 116);
    ink.fillStyle = '#091913';
    ink.fillRect(0, 0, 768, 116);
    ink.strokeStyle = '#ae8640';
    ink.lineWidth = 3;
    ink.strokeRect(5, 5, 758, 106);
    ink.fillStyle = '#ffda7d';
    ink.fillRect(12, 12, 147, 92);
    ink.fillStyle = '#132c28';
    ink.textBaseline = 'middle';
    ink.textAlign = 'center';
    ink.font = '900 101px Arial, sans-serif';
    ink.fillText('42', 85, 65);
    ink.font = 'bold 94px Arial, sans-serif';
    ink.fillStyle = '#fff3d4';
    ink.fillText(name, 461, 65, 566);
    ink.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.repeat.y = 0.5;
  const material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  return { geometry: b.finish(), material, map };
}

let blind: ReturnType<typeof makeBlind> | undefined;
export function CoachBlind({ children }: { children: ReactNode }) {
  const service = useRef<THREE.Group>(null);
  const trip = useRef<THREE.Mesh>(null);
  const panels = (blind ??= makeBlind());
  useFrame(() => {
    const destination = lettering.value > 0 ? route42.destination : null;
    if (!service.current || !trip.current) return;
    service.current.visible = destination === null;
    trip.current.visible = destination !== null;
    if (destination) panels.map.offset.y = destination === 'mill' ? 0 : 0.5;
  });
  return (
    <>
      <group ref={service}>{children}</group>
      <mesh
        ref={trip}
        name="coach-destination"
        geometry={panels.geometry}
        material={panels.material}
        visible={false}
        dispose={null}
      />
    </>
  );
}
