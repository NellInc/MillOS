/**
 * One picture melting into the next, for a camera that jumps (art entries H1
 * and H3). The last finished frame is copied off the canvas before the camera
 * moves, and drawn over the following ones as it fades.
 *
 * It works on the finished picture, after every pass and on every quality tier,
 * so it knows nothing of the composer. At rest it draws nothing and holds no
 * texture.
 */
import { addAfterEffect } from '@react-three/fiber';
import {
  FramebufferTexture,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RGBFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
} from 'three';

export const DISSOLVE_SECONDS = 0.55;

const size = new Vector2();
let stop: (() => void) | null = null;

/**
 * Keeps the frame now on the canvas and melts it away. `now` is the render
 * clock in seconds, read each frame; `atCut` runs once the frame is kept, which
 * is when the camera may jump. `hold` keeps it whole for that long first.
 */
export function dissolveView(
  gl: WebGLRenderer,
  now: () => number,
  atCut: () => void,
  seconds = DISSOLVE_SECONDS,
  hold = 0.1
): void {
  stop?.();
  let kept: FramebufferTexture | null = null;
  let start = 0;
  const material = new ShaderMaterial({
    uniforms: { kept: { value: null }, amount: { value: 1 } },
    vertexShader:
      'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // The copy holds display values already, so they go back exactly as they were.
    fragmentShader:
      'uniform sampler2D kept; uniform float amount; varying vec2 at; void main() { gl_FragColor = vec4(texture2D(kept, at).rgb, amount); }',
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const sheet = new PlaneGeometry(2, 2);
  const scene = new Scene();
  const quad = new Mesh(sheet, material);
  quad.frustumCulled = false;
  scene.add(quad);
  const camera = new OrthographicCamera();

  const leave = addAfterEffect(() => {
    if (!kept) {
      gl.getDrawingBufferSize(size);
      kept = new FramebufferTexture(size.x, size.y);
      // The canvas has no alpha channel, and WebGL copies only what is there.
      kept.format = RGBFormat;
      kept.internalFormat = 'RGB8';
      const target = gl.getRenderTarget();
      gl.setRenderTarget(null);
      gl.copyFramebufferToTexture(kept);
      gl.setRenderTarget(target);
      material.uniforms.kept.value = kept;
      // The first pictures from the new place are held back a moment, while
      // things there change from their far shapes to their near ones.
      start = now() + hold;
      atCut();
      return;
    }
    const t = Math.min(1, Math.max(0, (now() - start) / seconds));
    if (t >= 1) {
      stop?.();
      return;
    }
    material.uniforms.amount.value = 1 - t * t * (3 - 2 * t);
    const target = gl.getRenderTarget();
    const clears = gl.autoClear;
    gl.autoClear = false;
    gl.setRenderTarget(null);
    gl.render(scene, camera);
    gl.setRenderTarget(target);
    gl.autoClear = clears;
  });
  stop = () => {
    stop = null;
    leave();
    kept?.dispose();
    material.dispose();
    sheet.dispose();
  };
}

/** Drops a melting frame at once, when the canvas goes. */
export const endDissolve = () => stop?.();
