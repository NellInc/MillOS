import { createContext, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import * as THREE from 'three';
import { getLocale } from '../../i18n';
import { peekSCADAService } from '../../scada/SCADAService';
import { useGameSimulationStore } from '../../stores/gameSimulationStore';
import { useGraphicsStore } from '../../stores/graphicsStore';
import { useUIStore } from '../../stores/uiStore';
import { readDisplay, type Device, type Display } from './processDisplay';
import { useProcessReadout } from './ProcessReadout';
import { instrumentSight } from './instrumentSight';

const ink = { normal: '#83f5da', warning: '#ffda82', fault: '#ff9d8a' };
const WIDTH = 512;
const HEIGHT = 300;

export function paintInstrument(ctx: CanvasRenderingContext2D, display: Display) {
  const { title, source, state, tone, rows } = display;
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
    const centre = top + height / 2;
    if (i % 2) {
      ctx.fillStyle = '#0b222c';
      ctx.fillRect(0, top, WIDTH, height);
    }
    const single = rows.length === 1;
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
    ctx.font = `bold ${single ? 78 : size}px monospace`;
    ctx.fillText(
      row.value,
      single ? 256 : 494,
      single ? top + height * 0.64 : centre,
      single ? 474 : row.state ? 211 : 241
    );
  });
}

function createScreen(device: Device) {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const ctx = canvas?.getContext('2d');
  if (canvas) {
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
  }
  const map = canvas && ctx ? new THREE.CanvasTexture(canvas) : null;
  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
  }
  const material = new THREE.MeshStandardMaterial({
    name: 'console-' + device + '-screen',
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
  function refresh() {
    const next = readDisplay(device);
    const key = JSON.stringify(next);
    if (signature === key) return;
    signature = key;
    display = next;
    if (ctx && map) {
      paintInstrument(ctx, display);
      map.needsUpdate = true;
    }
  }
  refresh();
  return {
    material,
    refresh,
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

function createBank() {
  const screens = new Map<Device, ReturnType<typeof createScreen>>();
  const sight = instrumentSight();
  const offset = new THREE.Vector3();
  let elapsed = 1;
  let lastFPS = false;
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
  function publish(display: Display | null) {
    if (selected === display) return;
    selected = display;
    useProcessReadout.setState({ display });
  }
  return {
    install(device: Device, mesh: THREE.Mesh) {
      const screen = screens.get(device) ?? createScreen(device);
      screens.set(device, screen);
      screen.faces.add(mesh);
      mesh.material = screen.material;
      return () => {
        if (selected === screen.display) publish(null);
        screen.faces.delete(mesh);
        if (!screen.faces.size) {
          screens.delete(device);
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
        lastStopped !== game.emergencyActive ||
        restart !== game.preEmergencyMachineStatuses ||
        lastPaused !== paused ||
        priorService !== service ||
        priorMode !== mode ||
        priorLocale !== locale ||
        lastEnabled !== enabled;
      if (!forced && elapsed < 0.25) return;
      lastFPS = fps;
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
      for (const screen of screens.values()) {
        let close = forced;
        let aimed = false;
        for (const face of screen.faces) {
          const distance = offset.setFromMatrixPosition(face.matrixWorld).distanceToSquared(eye);
          if (distance <= 24 * 24) close = true;
          if (fps && distance <= 2.5 * 2.5 && sight(camera, scene, face)) aimed = true;
        }
        if (close) screen.refresh();
        if (aimed) next = screen.display;
      }
      publish(next);
    },
  };
}

const Bank = createContext<ReturnType<typeof createBank> | null>(null);
export function ProcessConsoles({ children }: { children: ReactNode }) {
  const bank = useMemo(createBank, []);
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
