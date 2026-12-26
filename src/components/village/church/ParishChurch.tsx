/**
 * The parish church as it stands in the churchyard (ART F4). Three draws: the
 * building, the porch with the lychgate, and the coloured glass, which
 * candlelight fills from within when the village's lamps come on. No light is
 * added.
 */
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { parishChurchGlass, parishChurchSheet } from '../../../textures/parishChurchTextures';
import { applyWorldSurface } from '../../../utils/worldSurface';
import { EXTERIOR_LAMP_LEVEL, ExteriorLampPool } from '../../exterior/ExteriorLighting';
import { SceneText } from '../../shared/SceneText';
import { CivicEntryLighting } from '../../scenery/VillageSignage';
import { PARISH_CHURCH } from '../../../constants/parishChurchLayout';
import { arrangeChurchyard, CHURCHYARD_POOLS } from './churchyardMoves';
import { parishChurchGeometry } from './parishChurchGeometry';
import { parishPorchGeometry } from './parishLychgate';
import { yardStonesGeometry } from './yardStones';

/** How brightly the glass stands in the dark; by day a trace of the hall behind. */
export const CHURCH_GLASS_GLOW = { day: 0.06, night: 1.9 } as const;

let materials: { body: THREE.MeshStandardMaterial; glass: THREE.MeshStandardMaterial } | null =
  null;
export function parishChurchMaterials() {
  if (materials) return materials;
  const sheet = parishChurchSheet();
  const body = applyWorldSurface(
    new THREE.MeshStandardMaterial({
      name: 'parish-church-body',
      map: sheet.color,
      normalMap: sheet.normal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: sheet.roughness,
      roughness: 1,
      metalness: 0,
      vertexColors: true,
    }),
    'masonry',
    { weatherWet: true }
  );
  const picture = parishChurchGlass();
  const glass = new THREE.MeshStandardMaterial({
    name: 'parish-church-glass',
    // Coloured glass is dark from outside by day: the hall behind it is dim.
    color: '#a3a7a8',
    map: picture,
    emissiveMap: picture,
    emissive: new THREE.Color('#ffd9a0'),
    emissiveIntensity: CHURCH_GLASS_GLOW.day,
    roughness: 0.22,
    metalness: 0,
  });
  materials = { body, glass };
  return materials;
}

export function ParishChurch() {
  const { body, glass } = parishChurchGeometry();
  const yardStones = yardStonesGeometry();
  const surface = parishChurchMaterials();
  useFrame(() => {
    const { day, night } = CHURCH_GLASS_GLOW;
    const glow = day + (night - day) * EXTERIOR_LAMP_LEVEL.value;
    if (surface.glass.emissiveIntensity !== glow) surface.glass.emissiveIntensity = glow;
  });
  return (
    <>
      <mesh name="parish-church" geometry={body} material={surface.body} castShadow receiveShadow />
      <mesh
        name="parish-church-porch"
        geometry={parishPorchGeometry()}
        material={surface.body}
        castShadow
        receiveShadow
      />
      {yardStones && (
        <mesh
          name="village-yard-stones"
          geometry={yardStones}
          material={surface.body}
          castShadow
          receiveShadow
        />
      )}
      <mesh
        name="parish-church-glass"
        geometry={glass}
        material={surface.glass}
        userData={{ noStaticBatch: true }}
      />
    </>
  );
}

/** The entry lanterns' fittings were measured against a wall at z 6.075. */
const LANTERN_WALL = 6.075;
/** What the stone at the south-west corner of the wall has always said. */
const NAME_STONE = [
  { text: "ST. MARY'S", y: 0.7, size: 0.078, color: '#f2e7ce', bold: true },
  { text: '· 1784 ·', y: 0.59, size: 0.058, color: '#dec896', bold: true },
  { text: 'PARISH CHURCH', y: 0.44, size: 0.042, color: '#d8cfb8', bold: false },
] as const;
let yard: { body: THREE.BufferGeometry; lens: THREE.BufferGeometry } | null = null;

/**
 * The church in its churchyard: the building, the yard's furniture moved round
 * it, the lamps at its west door and the pools under the lamps that moved.
 */
export function ParishChurchyard({
  craft,
  material,
  lensMaterial,
}: {
  craft: { body: THREE.BufferGeometry; lens: THREE.BufferGeometry };
  material: THREE.Material;
  lensMaterial: THREE.Material;
}) {
  yard ??= { body: arrangeChurchyard(craft.body), lens: arrangeChurchyard(craft.lens, 'lens') };
  return (
    <>
      <ParishChurch />
      <mesh
        name="churchyard-craft"
        geometry={yard.body}
        material={material}
        castShadow
        receiveShadow
        dispose={null}
      />
      <mesh
        name="churchyard-lantern-lens"
        geometry={yard.lens}
        material={lensMaterial}
        userData={{ noStaticBatch: true }}
        dispose={null}
      />
      <group position={[0, 0, PARISH_CHURCH.tower.z1 - LANTERN_WALL]}>
        <CivicEntryLighting building="church" />
      </group>
      {CHURCHYARD_POOLS.map(([x, y, z, radius]) => (
        <group key={`${x}:${z}`} position={[x, y, z]}>
          <ExteriorLampPool radius={radius} />
        </group>
      ))}
      <group position={[-10.05, 0, 9.75]} rotation={[0, -1.05, 0]}>
        {NAME_STONE.map(({ text, y, size, color, bold }) => (
          <SceneText
            key={text}
            position={[0, y, 0.19]}
            fontSize={size}
            color={color}
            anchorX="center"
            anchorY="middle"
            textAlign="center"
            fontWeight={bold ? 'bold' : undefined}
            surface="painted"
          >
            {text}
          </SceneText>
        ))}
      </group>
    </>
  );
}
