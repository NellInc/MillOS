import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { setTextureGenerationRecorder } from '../../utils/textureGenerator';
import { STARTUP_TEXTURE_RECIPES } from '../../utils/startupTextureRecipes';
import { ROOM_KINDS, ROOM_PICTURE } from './villageRoomPictures';
import { applyVillageRooms } from './villageRooms';

afterEach(() => {
  setTextureGenerationRecorder(null);
  vi.unstubAllGlobals();
});

it('has the rooms painted by the startup worker, and the windows take that sheet as it is', () => {
  // A worker: no document, and a canvas of its own.
  let read = 0;
  const pen = new Proxy({} as Record<string, unknown>, {
    get: (own, name: string) =>
      name === 'getImageData'
        ? (_x: number, _y: number, width: number, height: number) => ({
            data: new Uint8ClampedArray(width * height * 4).fill((read += 1)),
          })
        : (own[name] ?? (() => ({ addColorStop: () => {} }))),
  });
  vi.stubGlobal('document', undefined);
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => pen;
    }
  );
  const layers = ROOM_KINDS.length * 2;
  const sent: THREE.DataTexture[] = [];
  setTextureGenerationRecorder((_key, texture) => sent.push(texture));
  STARTUP_TEXTURE_RECIPES.villageRooms();
  expect(sent).toHaveLength(1);
  expect(sent[0].image).toMatchObject({
    width: ROOM_PICTURE.width,
    height: ROOM_PICTURE.height * layers,
  });

  const material = new THREE.MeshStandardMaterial();
  applyVillageRooms(material);
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' } as unknown as Parameters<
    THREE.Material['onBeforeCompile']
  >[0];
  material.onBeforeCompile(shader, null as never);
  const { image } = shader.uniforms.roomPictures.value as THREE.DataArrayTexture;
  expect(image).toMatchObject({ ...ROOM_PICTURE, depth: layers });
  expect(image.data).toBe(sent[0].image.data);
  expect(read).toBe(layers);
});
