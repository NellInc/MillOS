import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useProductionStore } from '../../stores/productionStore';
import { formatFixed, useT } from '../../i18n';
import { DOCK_BOARD, DOCK_BOARD_FACE, paintBoard } from './dockBoardFace';
import { dockLampBoardMessages } from './DockLampBoard.messages';
import type { DockId } from './dockServiceMotion';

const STILL = { noStaticBatch: true };
/** Farther than this its letters are under two rows of the picture each. */
const DRAWN_WITHIN_METRES = 70;
let faceGeometry: THREE.PlaneGeometry | undefined;
const face = () =>
  (faceGeometry ??= new THREE.PlaneGeometry(DOCK_BOARD_FACE.width, DOCK_BOARD_FACE.height));
const place = new THREE.Vector3();

/**
 * The lamps of one dock's board (art B8), read off the same schedule as the
 * dock's card. Hall side only: from the yard and from far off it is not drawn.
 */
export const DockLampBoard: React.FC<{ dock: DockId }> = ({ dock }) => {
  const t = useT(dockLampBoardMessages);
  const { status, etaMinutes } = useProductionStore((state) => state.dockStatus[dock]);
  const word = status === 'loading' && dock === 'receiving' ? t('unloading') : t(status);
  const second =
    status === 'clear' && etaMinutes > 0
      ? t('next', { minutes: formatFixed(Math.min(999, etaMinutes), 0) })
      : '';
  const mesh = useRef<THREE.Mesh>(null);
  const { texture, material } = useMemo(() => {
    const { columns, rows, pixels } = DOCK_BOARD;
    const data = new Uint8Array(columns * pixels * rows * pixels * 4);
    const picture = new THREE.DataTexture(data, columns * pixels, rows * pixels);
    picture.colorSpace = THREE.SRGBColorSpace;
    picture.minFilter = THREE.LinearMipmapLinearFilter;
    picture.magFilter = THREE.LinearFilter;
    picture.generateMipmaps = true;
    picture.anisotropy = 8;
    return {
      texture: picture,
      material: new THREE.MeshStandardMaterial({
        name: `dock-lamp-board-${dock}`,
        map: picture,
        emissiveMap: picture,
        emissive: '#ffffff',
        emissiveIntensity: 1.35,
        roughness: 0.4,
        metalness: 0,
      }),
    };
  }, [dock]);
  useEffect(
    () => () => {
      texture.dispose();
      material.dispose();
    },
    [texture, material]
  );
  useLayoutEffect(() => {
    paintBoard([word, second], texture.image.data as Uint8Array);
    texture.needsUpdate = true;
  }, [texture, word, second]);
  useFrame(({ camera }) => {
    const board = mesh.current;
    if (!board) return;
    board.getWorldPosition(place);
    board.visible =
      Math.abs(camera.position.z) < Math.abs(place.z) &&
      camera.position.distanceToSquared(place) < DRAWN_WITHIN_METRES ** 2;
  });
  return (
    <mesh
      ref={mesh}
      name="dock-lamp-board"
      geometry={face()}
      material={material}
      position={[DOCK_BOARD.x, DOCK_BOARD.y, DOCK_BOARD_FACE.z]}
      rotation={[0, Math.PI, 0]}
      userData={STILL}
      dispose={null}
    />
  );
};
