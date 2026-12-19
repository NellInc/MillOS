import { createContext, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, useThree, type ThreeElements } from '@react-three/fiber';
import * as THREE from 'three';
import type { Alarm } from '../../scada/types';
import { getLocale } from '../../i18n';
import { peekSCADAService } from '../../scada/SCADAService';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useUIStore } from '../../stores/uiStore';
import { readDisplay, type Device, type Display } from './processDisplay';
import { useProcessReadout } from './ProcessReadout';
import { instrumentSight } from './instrumentSight';
import { registerWorldInteractable, type WorldInteractable } from '../../utils/worldInteractables';
import { lessonOpen, useRoomConsole } from '../../hooks/useWalkLesson';
import { galleryLift } from '../../stores/galleryLift';
import { visualTerm } from '../../runtime/visualTerms';

const scales = visualTerm('journeyInstruments');

const ink = { normal: '#83f5da', warning: '#ffda82', fault: '#ff9d8a' };
const WIDTH = 512;
const HEIGHT = 300;

export function paintInstrument(ctx: CanvasRenderingContext2D, display: Display) {
  const { title, source, state, tone, rows } = display;
  const calibrated = scales.value > 0;
  ctx.fillStyle = '#05131b';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#13363e';
  ctx.fillRect(0, 0, WIDTH, 65);
  ctx.fillStyle = ink[tone];
  ctx.fillRect(0, 63, WIDTH, 3);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f4fbff';
  ctx.font = 'bold 36px sans-serif';
  if (calibrated) {
    ctx.fillStyle = ink[tone];
    ctx.fillRect(0, 0, 8, 63);
    ctx.fillStyle = '#ffffff';
  }
  ctx.fillText(title, 18, 33, 292);
  ctx.fillStyle = ink[tone];
  ctx.textAlign = 'right';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(source.toUpperCase(), 494, 33, 168);
  if (state) {
    ctx.fillStyle = ink[tone];
    ctx.fillRect(0, 250, WIDTH, 50);
    ctx.fillStyle = '#06151d';
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(state.toUpperCase(), 256, 276, 474);
  }
  const height = ((state ? 250 : HEIGHT) - 66) / rows.length;
  rows.forEach((row, i) => {
    const top = 66 + height * i;
    const meter = calibrated ? row.span : undefined;
    const centre = top + (height - (meter !== undefined ? 7 : 0)) / 2;
    if (i % 2) {
      ctx.fillStyle = '#0b222c';
      ctx.fillRect(0, top, WIDTH, height);
    }
    const single = rows.length === 1;
    if (meter !== undefined) {
      const y = Math.round(top + height) - (single ? 23 : 8);
      const h = single ? 11 : 5;
      ctx.fillStyle = '#254550';
      ctx.fillRect(16, y, 480, h);
      ctx.fillStyle = ink[row.tone];
      ctx.fillRect(16, y, Math.round(meter * 480), h);
      ctx.fillStyle = '#06151d';
      for (let tick = 1; tick < 10; tick++) ctx.fillRect(16 + tick * 48, y, tick === 5 ? 4 : 2, h);
    }
    const size = Math.min(42, Math.floor(height * 0.68));
    ctx.textAlign = single ? 'center' : 'left';
    ctx.fillStyle = '#d5e9f4';
    ctx.font = `bold ${Math.min(size, 32)}px sans-serif`;
    ctx.fillText(
      row.label,
      single ? 256 : 18,
      single ? top + height * 0.25 : centre,
      single ? 476 : row.state ? 120 : 224
    );
    if (row.state) {
      ctx.fillStyle = ink[row.tone];
      ctx.font = 'bold 21px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(row.state, 207, centre, 122);
    }
    ctx.textAlign = single ? 'center' : 'right';
    ctx.fillStyle = ink[row.tone];
    ctx.font = `bold ${single ? 78 : size}px ${calibrated ? 'sans-serif' : 'monospace'}`;
    ctx.fillText(
      row.value,
      single ? 256 : 494,
      single ? top + height * 0.64 : centre,
      single ? 474 : row.state ? 211 : 241
    );
  });
}

// The hutch has 1.44 m x 90 mm glass. It shares the dispatch tags with
// the podium, never its 512 x 300 raster or its vertically stacked layout.
export function paintDispatchStrip(ctx: CanvasRenderingContext2D, display: Display) {
  const { title, source, state, tone, rows } = display;
  ctx.fillStyle = '#04151d';
  ctx.fillRect(0, 0, 1536, 96);
  ctx.fillStyle = '#12333d';
  ctx.fillRect(0, 0, 350, 96);
  ctx.fillStyle = ink[tone];
  ctx.fillRect(0, 0, 9, 96);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f4fbff';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(title, 26, 29, 300);
  ctx.font = 'bold 32px sans-serif';
  ctx.fillStyle = ink[tone];
  ctx.fillText(source, 26, 72, 300);
  const end = state ? 1248 : 1536;
  const width = (end - 350) / Math.max(1, rows.length);
  rows.forEach((row, i) => {
    const x = Math.round(350 + i * width);
    ctx.fillStyle = '#32535c';
    ctx.fillRect(x, 10, 3, 76);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cee3ee';
    ctx.font = 'bold 33px sans-serif';
    ctx.fillText(row.label, x + width / 2, 24, width - 24);
    ctx.fillStyle = ink[row.tone];
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(row.value, x + width / 2, 69, width - 24);
  });
  if (state) {
    ctx.fillStyle = ink[tone];
    ctx.fillRect(end, 0, 1536 - end, 96);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#09181e';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(state.toUpperCase(), 1392, 50, 252);
  }
}

function createScreen(device: Device, strip: boolean) {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const ctx = canvas?.getContext('2d');
  if (canvas) {
    canvas.width = strip ? 1536 : WIDTH;
    canvas.height = strip ? 96 : HEIGHT;
  }
  const map = canvas && ctx ? new THREE.CanvasTexture(canvas) : null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
  }
  const material = new THREE.MeshStandardMaterial({
    name: strip ? 'console-dispatch-strip-screen' : 'console-' + device + '-screen',
    color: map ? '#656d76' : '#0b222c',
    map,
    emissive: map ? '#ffffff' : '#000000',
    emissiveMap: map,
    emissiveIntensity: 0.78,
    envMapIntensity: 0.2,
    roughness: 0.22,
  });
  let display: Display;
  let signature = '';
  function refresh(alarms?: readonly Alarm[]) {
    const next = readDisplay(device, peekSCADAService(), alarms);
    const key = scales.value + JSON.stringify(next);
    if (signature === key) return;
    signature = key;
    display = next;
    material.userData.instrumentTone = display.tone;
    if (ctx && map) {
      if (strip) paintDispatchStrip(ctx, display);
      else paintInstrument(ctx, display);
      map.needsUpdate = true;
    }
  }
  refresh();
  return {
    material,
    refresh,
    device,
    faces: new Set<THREE.Mesh>(),
    get display() {
      return display;
    },
    dispose() {
      map?.dispose();
      material.dispose();
    },
  };
}

export function createBank() {
  const screens = new Map<Device | 'dispatch-strip', ReturnType<typeof createScreen>>();
  const sight = instrumentSight();
  const offset = new THREE.Vector3();
  let elapsed = 1;
  let lastFPS = false;
  let lastScales = scales.value;
  let lastPaused = false;
  let lastStopped = false;
  let restart:
    | ReturnType<typeof useGameSimulationStore.getState>['preEmergencyMachineStatuses']
    | undefined;
  let priorService: ReturnType<typeof peekSCADAService>;
  let priorMode: string | undefined;
  let priorLocale = '';
  let lastEnabled = false;
  const eye = new THREE.Vector3();
  let selected: Display | null = null;
  let origin: 'mill' | 'room' | 'other' = 'other';
  function publish(display: Display | null) {
    if (selected === display) return;
    selected = display;
    useProcessReadout.setState({ display });
  }
  function visible(camera: THREE.Camera, scene: THREE.Scene, face: THREE.Mesh, distance: number) {
    const gallery = face.name.startsWith('control-room-');
    if (gallery && (!galleryLift.upstairs || galleryLift.moving)) return false;
    // Read the wing displays across an occupied chair from the central aisle.
    const reach = gallery ? 3.45 : 2.2;
    return distance <= (reach + 0.75) ** 2 && sight(camera, scene, face, reach);
  }
  return {
    instrument(camera: THREE.Camera, scene: THREE.Scene): WorldInteractable {
      return {
        id: 'process-instruments',
        prompt: 'controlRoom',
        centre: eye,
        radius: 0,
        reach: 3.45,
        glass(press) {
          if (!useUIStore.getState().fpsMode || lessonOpen()) return false;
          if (!press) return selected !== null;
          camera.getWorldPosition(eye);
          for (const screen of screens.values()) {
            for (const face of screen.faces) {
              if (
                !visible(
                  camera,
                  scene,
                  face,
                  offset.setFromMatrixPosition(face.matrixWorld).distanceToSquared(eye)
                )
              )
                continue;
              // Capture the face actually hit on activation, not the device
              // shown by the last throttled readout or another copy of it.
              origin = face.name.startsWith('control-room-')
                ? 'room'
                : screen.device.startsWith('mill:')
                  ? 'mill'
                  : 'other';
              publish(screen.display);
              return true;
            }
          }
          publish(null);
          return false;
        },
        activate() {
          if (!selected || lessonOpen()) return false;
          useRoomConsole.setState({
            open: true,
            instrumentOrigin: origin,
            tagIds: selected.rows.map((row) => row.tagId),
          });
          return true;
        },
      };
    },
    install(device: Device, mesh: THREE.Mesh) {
      const strip = device === 'dispatch' && mesh.scale.x > mesh.scale.y * 10;
      const key = strip ? 'dispatch-strip' : device;
      const screen = screens.get(key) ?? createScreen(device, strip);
      screens.set(key, screen);
      screen.faces.add(mesh);
      mesh.material = screen.material;
      return () => {
        if (selected === screen.display) publish(null);
        screen.faces.delete(mesh);
        if (!screen.faces.size) {
          screens.delete(key);
          screen.dispose();
        }
      };
    },
    step(camera: THREE.Camera, scene: THREE.Scene, dt: number) {
      elapsed += dt;
      const fps = useUIStore.getState().fpsMode;
      const game = useGameSimulationStore.getState();
      const service = peekSCADAService();
      const mode = service?.getReadingSource();
      const locale = getLocale();
      const enabled = useGraphicsStore.getState().graphics.enableSCADA;
      const paused = game.gameSpeed === 0;
      const forced =
        lastFPS !== fps ||
        lastScales !== scales.value ||
        lastStopped !== game.emergencyActive ||
        restart !== game.preEmergencyMachineStatuses ||
        lastPaused !== paused ||
        priorService !== service ||
        priorMode !== mode ||
        priorLocale !== locale ||
        lastEnabled !== enabled;
      if (!forced && elapsed < 0.25) return;
      lastFPS = fps;
      lastScales = scales.value;
      lastStopped = game.emergencyActive;
      restart = game.preEmergencyMachineStatuses;
      lastPaused = paused;
      priorService = service;
      priorMode = mode;
      priorLocale = locale;
      lastEnabled = enabled;
      elapsed = 0;
      camera.getWorldPosition(eye);
      let next: Display | null = null;
      let alarms: readonly Alarm[] | undefined;
      for (const screen of screens.values()) {
        let close = forced;
        let aimed = false;
        for (const face of screen.faces) {
          const distance = offset.setFromMatrixPosition(face.matrixWorld).distanceToSquared(eye);
          if (distance <= 24 * 24) close = true;
          if (fps && visible(camera, scene, face, distance)) aimed = true;
        }
        if (close) {
          if (enabled && service) alarms ??= service.getActiveAlarms();
          screen.refresh(alarms);
        }
        if (aimed) next = screen.display;
      }
      publish(next);
    },
  };
}

const Bank = createContext<ReturnType<typeof createBank> | null>(null);
export function ProcessConsoles({ children }: { children: ReactNode }) {
  const bank = useMemo(createBank, []);
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  useLayoutEffect(
    () => registerWorldInteractable(bank.instrument(camera, scene)),
    [bank, camera, scene]
  );
  useFrame(({ camera, scene }, dt) => bank.step(camera, scene, dt));
  return <Bank.Provider value={bank}>{children}</Bank.Provider>;
}

export function ProcessScreen({
  device,
  ...props
}: Omit<ThreeElements['mesh'], 'material' | 'ref'> & { device: Device }) {
  const ref = useRef<THREE.Mesh>(null);
  const bank = useContext(Bank);
  useLayoutEffect(() => {
    if (!ref.current || !bank) return;
    return bank.install(device, ref.current);
  }, [bank, device]);
  return <mesh {...props} ref={ref} />;
}
