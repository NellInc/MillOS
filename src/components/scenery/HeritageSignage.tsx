import { useTexture } from '@react-three/drei';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { useFrame } from '@react-three/fiber';
import { communityBusNotice } from '../../simulation/communityLife';
import { EXTERIOR_LAMP_LEVEL } from '../exterior/ExteriorLighting';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { artOn } from '../../runtime/artSwitches';
import { SceneText } from '../shared/SceneText';
import { BUSINESS_BRANDS, HERITAGE_ART, HERITAGE_PRINT_ART } from '../../constants/worldAssetUrls';

// The village's existing display face. Operating notices retain local Inter.
export const HERITAGE_LETTERING_FONT = `${import.meta.env.BASE_URL}fonts/MedievalSharp.ttf`;

/** Painted enamel contours, not another texture or transparency layer.
 * Working if rounded edges and inset holes stay inside their measured seats.
 */
export function createEnamelGeometry(width: number, height: number, radius: number, stroke = 0) {
  const contour = (path: THREE.Path, w: number, h: number, r: number) => {
    const x = w / 2,
      y = h / 2;
    r = Math.max(0, Math.min(r, x, y));
    path.moveTo(-x + r, -y);
    path.lineTo(x - r, -y);
    path.quadraticCurveTo(x, -y, x, -y + r);
    path.lineTo(x, y - r);
    path.quadraticCurveTo(x, y, x - r, y);
    path.lineTo(-x + r, y);
    path.quadraticCurveTo(-x, y, -x, y - r);
    path.lineTo(-x, -y + r);
    path.quadraticCurveTo(-x, -y, -x + r, -y);
    path.closePath();
  };
  const shape = new THREE.Shape();
  contour(shape, width, height, radius);
  if (stroke > 0) {
    const hole = new THREE.Path();
    contour(hole, width - stroke * 2, height - stroke * 2, radius - stroke);
    shape.holes.push(hole);
  }
  return new THREE.ShapeGeometry(shape, 8);
}

// The URL tables live in a dependency-free leaf so App can start these
// downloads before the scene chunk evaluates (utils/startupAssetPreload.ts).
export { HERITAGE_ART, HERITAGE_PRINT_ART, BUSINESS_BRANDS };
export type HeritagePrintKind = keyof typeof HERITAGE_PRINT_ART;
export type BusinessBrandKind = keyof typeof BUSINESS_BRANDS;

export function transportBrandForCompany(company: string): 'flourExpress' | 'grainCo' | null {
  return company === 'FLOUR EXPRESS' ? 'flourExpress' : company === 'GRAIN CO' ? 'grainCo' : null;
}

/** Contain the print without stretching letters or clipping its perimeter. */
export function heritagePrintSize(
  width: number,
  height: number,
  imageWidth: number,
  imageHeight: number
) {
  const aspect = imageWidth / imageHeight;
  const w = Math.min(width, height * aspect);
  return [w, w / aspect] as [number, number];
}

type RasterSignProps = {
  width: number;
  height: number;
  name?: string;
  position?: [number, number, number];
  backlit?: boolean;
  surfaceRadius?: number;
  /** A sheet pasted on a wall: it stands in that wall's shade. */
  receiveShadow?: boolean;
  /** Print it on the board's other face too, `deep` metres behind, from `from` of its height up. */
  back?: { deep: number; from: number };
};

export function HeritageRasterPrint({
  art,
  ...props
}: RasterSignProps & { art: HeritagePrintKind }) {
  return <RasterSignPrint {...props} url={HERITAGE_PRINT_ART[art]} printId={art} />;
}

export function BusinessBrandMark({
  brand,
  variant = 'primary',
  ...props
}: RasterSignProps & { brand: BusinessBrandKind; variant?: 'primary' | 'fascia' | 'pylon' }) {
  const identity = BUSINESS_BRANDS[brand];
  const url =
    variant === 'pylon' && brand === 'dino'
      ? BUSINESS_BRANDS.dino.pylon
      : variant === 'fascia'
        ? identity.fascia
        : identity.primary;
  return <RasterSignPrint {...props} url={url} printId={`brand-${brand}-${variant}`} />;
}

/**
 * One print on both faces of a board, for one draw. The back leaves out what lies below
 * `from` of the picture's height (the poster's blank for the running notice) and hangs
 * in the middle.
 */
export function twoFacedPrint(wide: number, high: number, deep: number, from: number) {
  const front = new THREE.PlaneGeometry(wide, high);
  const back = new THREE.PlaneGeometry(wide, high * (1 - from));
  const uv = back.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, from + uv.getY(i) * (1 - from));
  back.rotateY(Math.PI).translate(0, 0, -deep);
  const both = mergeGeometries([front, back])!;
  front.dispose();
  back.dispose();
  return both;
}

function RasterSignPrint({
  url,
  printId,
  width,
  height,
  name,
  position = [0, 0, 0],
  backlit = true,
  surfaceRadius,
  receiveShadow = false,
  back,
}: RasterSignProps & { url: string; printId: string }) {
  const texture = useTexture(url);
  const material = useSignMaterial('#ffffff', texture, backlit);
  useLayoutEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }, [texture]);
  // useTexture resolves the actual image before this component mounts.
  const image = texture.image as { width: number; height: number };
  const size = heritagePrintSize(width, height, image.width, image.height);
  const angle = surfaceRadius ? size[0] / surfaceRadius : 0;
  const [wide, high] = size;
  const { deep = 0, from = 0 } = back ?? {};
  const bothFaces = useMemo(
    () => (deep ? twoFacedPrint(wide, high, deep, from) : null),
    [wide, high, deep, from]
  );
  useEffect(() => () => bothFaces?.dispose(), [bothFaces]);
  return (
    <mesh
      name={name ?? `heritage-${printId}-raster-print`}
      position={position}
      material={material}
      receiveShadow={receiveShadow}
      userData={{ noStaticBatch: backlit, heritagePrint: printId }}
    >
      {surfaceRadius ? (
        <cylinderGeometry
          args={[surfaceRadius, surfaceRadius, size[1], 32, 1, true, -angle / 2, angle]}
        />
      ) : bothFaces ? (
        <primitive object={bothFaces} attach="geometry" />
      ) : (
        <planeGeometry args={size} />
      )}
    </mesh>
  );
}

/** Backlighting follows the shared dusk/weather dimmer. Keep these materials
 * outside static batching: its cloned output would freeze the initial value.
 * Matching the emission colour/map to the print preserves dark ink and artwork.
 */
export function createSignMaterial(colour: string, map: THREE.Texture | null = null) {
  const material = new THREE.MeshStandardMaterial({
    color: colour,
    emissive: colour,
    emissiveIntensity: 0,
    map,
    emissiveMap: map,
    alphaTest: map ? 0.5 : 0,
    roughness: 0.74,
  });
  material.name = 'sign-backlight';
  return material;
}

function useSignMaterial(colour: string, map: THREE.Texture | null = null, backlit = true) {
  const material = useMemo(() => createSignMaterial(colour, map), [colour, map]);
  useFrame(() => {
    const next = backlit ? EXTERIOR_LAMP_LEVEL.value * 0.85 : 0;
    if (material.emissiveIntensity !== next) {
      material.emissiveIntensity = next;
    }
  });
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

export function IlluminatedSignText({
  color,
  ...props
}: Omit<ComponentProps<typeof SceneText>, 'color' | 'material'> & { color: string }) {
  const material = useSignMaterial(color);
  return <SceneText {...props} color={color} material={material} />;
}

/** Printed enamel/ink, with opt-in lightbox illumination. The same marks serve
 * every sign face. Alpha test keeps the graphic in the opaque pass.
 * useTexture participates in the existing startup barrier.
 */
export function HeritageEmblem({
  kind,
  width,
  position = [0, 0, 0],
  colour = '#ffffff',
  backlit = false,
}: {
  kind: keyof typeof HERITAGE_ART;
  width: number;
  position?: [number, number, number];
  colour?: string;
  backlit?: boolean;
}) {
  const texture = useTexture(HERITAGE_ART[kind]);
  const material = useSignMaterial(colour, texture, backlit);
  useLayoutEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }, [texture]);
  return (
    <mesh
      name={`heritage-${kind}-printed-emblem`}
      position={position}
      material={material}
      userData={{ noStaticBatch: backlit }}
    >
      <planeGeometry args={[width, kind === 'dino' ? (width * 683) / 1024 : width]} />
    </mesh>
  );
}

/** Coordinates are in metres, preserving the shelter's measured panel seats. */
export function HeritagePoster({
  brand,
  width = 1.4,
  height = 2,
  pasted = false,
}: {
  brand: 'dino' | 'flour';
  width?: number;
  height?: number;
  /** Paper on a wall: no lamp behind it, and the wall's shade falls on it. */
  pasted?: boolean;
}) {
  return (
    <group name={`heritage-${brand}-poster`} userData={{ noStaticBatch: true }}>
      <HeritageRasterPrint
        art={brand}
        width={width}
        height={height}
        {...(pasted && { backlit: false, receiveShadow: true })}
      />
    </group>
  );
}

export function DeadDinoPylonFace() {
  const fieldMaterial = useSignMaterial(BUSINESS_BRANDS.dino.field);
  return (
    <group name="dead-dino-enamel-pylon-face" userData={{ noStaticBatch: true }}>
      <mesh material={fieldMaterial}>
        <planeGeometry args={[3.7, 4.7]} />
      </mesh>
      <BusinessBrandMark
        brand="dino"
        variant="pylon"
        width={3.7}
        height={4.7}
        position={[0, 0, 0.01]}
      />
    </group>
  );
}

/** Enamel route board seated above the bench. The notice reads the actual bus
 * controller, including delay holds. Working if day/dusk print stays in its
 * measured frame, service notices agree with the bus, and no light is added.
 */
const arrivalText = new THREE.MeshBasicMaterial({ color: '#ffc064', toneMapped: false });
/** F11: the shelter's back is clear glass, so whoever walks behind it sees the board's back. */
const SHELTER_GLASS = artOn('F11');
const _busNoticeScratch = { serviceOpen: false, doorsOpen: false };

export function TransitServiceBoard() {
  const bus = useRef<THREE.Object3D | null>(null);
  const lookup = useRef(0);
  const [notice, setNotice] = useState('ROUTE INFORMATION');
  const last = useRef(notice);
  useFrame(({ scene }) => {
    if (!bus.current?.parent && lookup.current-- <= 0) {
      lookup.current = 120;
      bus.current = scene.getObjectByName('community-autonomous-village-bus') ?? null;
    }
    let source: THREE.Object3D | null = bus.current,
      attached = false,
      visible = true;
    for (let node = source?.parent; node; node = node.parent) {
      visible = visible && node.visible;
      attached = attached || node === scene;
    }
    if (!attached || !visible) source = null;
    let value: string;
    if (source) {
      _busNoticeScratch.serviceOpen = source.userData.communityServiceOpen;
      _busNoticeScratch.doorsOpen = source.userData.communityDoorsOpen;
      value = communityBusNotice(_busNoticeScratch);
    } else {
      value = communityBusNotice(null);
    }
    if (value !== last.current) {
      last.current = value;
      setNotice(value);
    }
  });
  return (
    <group name="bus-service-board" position={[0, 1.65, -0.84]} userData={{ noStaticBatch: true }}>
      <mesh position={[0, 0, -0.04]}>
        <boxGeometry args={[0.88, 1.12, 0.055]} />
        <meshStandardMaterial color="#294b3c" roughness={0.38} metalness={0.18} />
      </mesh>
      <HeritageRasterPrint
        art="route"
        name="bus-route-raster-print"
        width={0.78}
        height={1.02}
        back={SHELTER_GLASS ? { deep: 0.0695, from: 0.258 } : undefined}
      />
      <IlluminatedSignText
        name="bus-service-notice"
        position={[0, -0.35, 0.012]}
        fontSize={0.055}
        maxWidth={0.59}
        lineHeight={1.3}
        textAlign="center"
        color="#283f49"
        anchorX="center"
        anchorY="middle"
        surface="painted"
        characters="ROUTE INFORMATIONBUS AT THE STOPSERVICE HOURS06:00 TO 22:00"
      >
        {notice}
      </IlluminatedSignText>
      {/* Street side, on the same controller as the paper display above the bench. */}
      <SceneText
        name="bus-shelter-arrivals"
        position={[0, 0.69, 2.064]}
        fontSize={notice.includes('\n') ? 0.074 : 0.095}
        maxWidth={1.14}
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        lineHeight={1.08}
        material={arrivalText}
      >
        {notice}
      </SceneText>
    </group>
  );
}
