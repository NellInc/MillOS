import * as THREE from 'three';

/**
 * Makes everything drawn in a picture solid (ART E5, the river's mirror).
 *
 * Leaves are cut by alpha to coverage: on the page's four-sample target the alpha they
 * write only says how many samples to fill. This picture has one sample, so the same alpha
 * stayed in it, and the water took a crown for thin glass: sky mixed into every leaf, pale
 * blue trees under dark green ones. One triangle at the far plane, which passes only where
 * something nearer has been drawn, writes full alpha there and leaves the colours alone.
 */
let pass: { scene: THREE.Scene; camera: THREE.Camera } | undefined;

function makePass() {
  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)
  );
  const solid = new THREE.ShaderMaterial({
    name: 'MillOS solid picture',
    vertexShader: 'void main() { gl_Position = vec4( position.xy, 1.0, 1.0 ); }',
    fragmentShader: 'void main() { gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); }',
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.ZeroFactor,
  });
  const mesh = new THREE.Mesh(triangle, solid);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  return { scene, camera: new THREE.Camera() };
}

/** Leaves the renderer on `target`; the caller puts its own target back. */
export function makePictureSolid(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
  pass ??= makePass();
  const autoClear = renderer.autoClear;
  renderer.autoClear = false;
  try {
    renderer.setRenderTarget(target);
    renderer.render(pass.scene, pass.camera);
  } finally {
    renderer.autoClear = autoClear;
  }
}
