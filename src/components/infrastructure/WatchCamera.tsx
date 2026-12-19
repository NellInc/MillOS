import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { PerspectiveCamera, SRGBColorSpace, WebGLRenderTarget } from 'three';
import { SITE_LAYOUT, type Vec3Tuple } from '../../constants/siteLayout';
import { useT } from '../../i18n';
import { scadaPanelMessages } from '../SCADAPanel.messages';

import { WATCH_STATIONS as stations, useRoomConsole } from '../../hooks/useWalkLesson';
type Station = (typeof stations)[number];
const width = 416,
  height = 234;

function openFeed(canvas: HTMLCanvasElement, station: Station, fail: () => void) {
  const context = canvas.getContext('2d');
  if (!context) {
    fail();
    return;
  }
  const lens: { position: Vec3Tuple; target: Vec3Tuple; fov?: number } =
    SITE_LAYOUT.cameras[station];
  const camera = new PerspectiveCamera(lens.fov ?? 52, width / height, 0.3, 240);
  camera.position.set(...lens.position);
  camera.lookAt(...lens.target);
  const target = new WebGLRenderTarget(width, height, { colorSpace: SRGBColorSpace });
  const frame = context.createImageData(width, height);
  const pixels = new Uint8Array(frame.data.buffer);
  const view = {
    camera,
    target,
    pixels,
    busy: false,
    elapsed: 1,
    fail,
    present: () => context.putImageData(frame, 0, 0),
  };
  feed = view;
  return () => {
    if (feed === view) feed = undefined;
    if (!view.busy) target.dispose();
  };
}
let feed:
  | {
      camera: PerspectiveCamera;
      target: WebGLRenderTarget;
      pixels: Uint8Array;
      busy: boolean;
      elapsed: number;
      fail: () => void;
      present: () => void;
    }
  | undefined;

// One opt-in monitor. Never take control of the player's lens, clock or
// shadow update. A slow read drops samples rather than queueing more work.
export function WatchCamera() {
  useFrame(({ gl, scene }, delta) => {
    const view = feed;
    if (!view || view.busy || document.hidden || gl.xr.isPresenting) return;
    view.elapsed += delta;
    if (view.elapsed < 0.5) return;
    view.elapsed = 0;
    const old = gl.getRenderTarget(),
      face = gl.getActiveCubeFace(),
      mip = gl.getActiveMipmapLevel();
    const shadows = gl.shadowMap.autoUpdate,
      update = gl.shadowMap.needsUpdate;
    try {
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = false;
      gl.setRenderTarget(view.target);
      gl.clear();
      gl.render(scene, view.camera);
      const read = gl.readRenderTargetPixelsAsync(view.target, 0, 0, width, height, view.pixels);
      view.busy = true;
      void read
        .then(() => {
          if (feed === view) view.present();
        })
        .catch(() => {
          if (feed === view) view.fail();
        })
        .finally(() => {
          view.busy = false;
          if (feed !== view) view.target.dispose();
        });
    } catch {
      view.fail();
    } finally {
      gl.setRenderTarget(old, face, mip);
      gl.shadowMap.autoUpdate = shadows;
      gl.shadowMap.needsUpdate = update;
    }
  });
  return null;
}

export function WatchMonitor() {
  const t = useT(scadaPanelMessages);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(() => !!useRoomConsole.getState().camera);
  const [station, setStation] = useState<Station>(
    () => useRoomConsole.getState().camera ?? 'milling'
  );
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (open && !failed && canvas.current)
      return openFeed(canvas.current, station, () => setFailed(true));
  }, [open, station, failed]);
  return (
    <details
      open={open}
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        setFailed(false);
      }}
      className="rounded-lg bg-slate-900/70 px-3 py-1 text-sm text-slate-200"
    >
      <summary className="cursor-pointer py-3">{t('watchCamera')}</summary>
      {open && (
        <>
          <select
            aria-label={t('watchCamera')}
            value={station}
            className="min-h-11 rounded bg-slate-800 px-2"
            onChange={(e) => {
              setStation(e.target.value as Station);
              setFailed(false);
            }}
          >
            {stations.map((id) => (
              <option key={id} value={id}>
                {t(`watch_${id}` as const)}
              </option>
            ))}
          </select>
          {failed ? (
            <p role="status">{t('watchFailed')}</p>
          ) : (
            <canvas
              key={station}
              ref={canvas}
              className="my-2 w-full max-w-md -scale-y-100"
              aria-label={t(`watch_${station}` as const)}
              width={width}
              height={height}
            />
          )}
        </>
      )}
    </details>
  );
}
