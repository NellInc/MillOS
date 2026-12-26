import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useMillMemory } from '../../runtime/millMemoryNow';
import { PHOTOGRAPHS, type Photograph } from '../../simulation/millMemory';
import { buildPhotographs, NAILS, paintPrint, SHEET } from './photographWall';

const noPick = () => {};

/** The sheet of prints, filled as their pictures come in. */
function newSheet() {
  const canvas = document.createElement('canvas');
  canvas.width = SHEET.width;
  canvas.height = SHEET.height;
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, SHEET.width, SHEET.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'mill-photographs';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { pen, texture };
}

/**
 * Photographs of good shifts on the staff room wall (art entry B25), one draw for
 * all that hang. A picture that cannot be fetched is not hung.
 */
export function MillPhotographs({
  finish,
}: {
  /** Puts the room's own lamplight into the material (`withRoomGlow`). */
  finish: (material: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial;
}) {
  const { photographs } = useMillMemory();
  const wanted = photographs.join(' ');
  const [printed, setPrinted] = useState<ReadonlySet<Photograph>>(() => new Set());
  const some = photographs.length > 0;
  const wall = useMemo(() => {
    const sheet = some ? newSheet() : null;
    if (!sheet) return null;
    const material = finish(
      new THREE.MeshStandardMaterial({
        name: 'mill-photographs',
        vertexColors: true,
        roughness: 0.55,
        map: sheet.texture,
      })
    );
    return { ...sheet, material };
  }, [some, finish]);

  useEffect(() => {
    if (!wall) return;
    let gone = false;
    const done = new Set<Photograph>();
    for (const kind of PHOTOGRAPHS.filter((k) => wanted.split(' ').includes(k))) {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        if (gone) return;
        paintPrint(wall.pen, image, kind);
        wall.texture.needsUpdate = true;
        done.add(kind);
        setPrinted(new Set(done));
      };
      image.src = `${import.meta.env.BASE_URL}landing/media/${NAILS[kind].file}`;
    }
    return () => {
      gone = true;
    };
  }, [wall, wanted]);

  const geometry = useMemo(
    () => buildPhotographs(PHOTOGRAPHS.filter((k) => printed.has(k) && wanted.includes(k))),
    [printed, wanted]
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  useEffect(
    () => () => {
      wall?.texture.dispose();
      wall?.material.dispose();
    },
    [wall]
  );
  if (!wall || !geometry) return null;
  return (
    <mesh
      name="mill-photographs"
      geometry={geometry}
      material={wall.material}
      receiveShadow
      raycast={noPick}
      userData={{ noStaticBatch: true }}
      dispose={null}
    />
  );
}
