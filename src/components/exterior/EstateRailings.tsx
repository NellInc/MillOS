import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { artOn } from '../../runtime/artSwitches';
import { RENDER_ORDER } from '../../constants/renderLayers';
import { applyWorldSurface } from '../../utils/worldSurface';
import { useInstanceDistanceLod } from '../performance/DistanceLod';
import {
  RAILING_PICTURE,
  RAILING_PIERS,
  RAILING_VEIL,
  railingFarPostGeometry,
  railingFrameGeometry,
  railingPanelGeometry,
  railingPicture,
  railingPierGeometry,
  railingPlan,
  railingPostGeometry,
  railingSheetGeometry,
} from './estateRailing';

/** Metres from the eye at which a panel's bars become its sheet. */
const NEAR = 15;
/** And at which a post loses its foot plate and shoulders, by then two points tall. */
const NEAR_POST = 22;

/**
 * The far panels' veil: a picture of how much of each point the bars cover. They
 * stand evenly and are as deep as wide, so a point covers more of the view behind
 * it as the line of sight leans along the fence, until the bars close up.
 */
function sheetMaterial(): THREE.MeshStandardMaterial {
  const picture = new THREE.DataTexture(
    railingPicture(),
    RAILING_PICTURE.width,
    RAILING_PICTURE.height,
    THREE.RGBAFormat
  );
  picture.wrapS = THREE.RepeatWrapping;
  picture.magFilter = THREE.LinearFilter;
  picture.minFilter = THREE.LinearMipmapLinearFilter;
  picture.generateMipmaps = true;
  picture.anisotropy = 8;
  picture.needsUpdate = true;
  const material = new THREE.MeshStandardMaterial({
    name: 'estate-railing-sheet',
    color: RAILING_VEIL,
    roughness: 0.62,
    metalness: 0,
    alphaMap: picture,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphamap_fragment>',
      `vec3 railingUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
      vec3 railingSight = vViewPosition - railingUp * dot( vViewPosition, railingUp );
      float railingFace = abs( dot( normalize( vNormal ), railingSight ) ) / max( length( railingSight ), 1e-4 );
      diffuseColor.a *= min( texture2D( alphaMap, vAlphaMapUv ).r / max( railingFace, 0.05 ), 0.92 );`
    );
  };
  material.customProgramCacheKey = () => 'millos-estate-railing-sheet-v2';
  return material;
}

function placed(mesh: THREE.InstancedMesh | null, matrices: readonly THREE.Matrix4[]) {
  if (!mesh) return;
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

/** The whole fence and its gate piers in six draws, where the rails and posts took twenty-two. */
const EstateRailings: React.FC = () => {
  const plan = useMemo(() => {
    const { posts, panels } = railingPlan();
    const piers = RAILING_PIERS.map(([x, z]) => new THREE.Matrix4().makeTranslation(x, 0, z));
    return { posts: [...posts], panels: [...panels], piers };
  }, []);
  const made = useMemo(
    () => ({
      post: railingPostGeometry(),
      farPost: railingFarPostGeometry(),
      pier: railingPierGeometry(),
      frame: railingFrameGeometry(),
      panel: railingPanelGeometry(),
      sheet: railingSheetGeometry(),
      iron: applyWorldSurface(
        new THREE.MeshStandardMaterial({
          name: 'estate-railing-iron',
          vertexColors: true,
          roughness: 0.52,
          metalness: 0.1,
        }),
        'painted'
      ),
      veil: sheetMaterial(),
    }),
    []
  );
  useEffect(
    () => () => {
      made.veil.alphaMap?.dispose();
      Object.values(made).forEach((thing) => thing.dispose());
    },
    [made]
  );
  const posts = useRef<THREE.InstancedMesh>(null);
  const farPosts = useRef<THREE.InstancedMesh>(null);
  const piers = useRef<THREE.InstancedMesh>(null);
  const frames = useRef<THREE.InstancedMesh>(null);
  const near = useRef<THREE.InstancedMesh>(null);
  const far = useRef<THREE.InstancedMesh>(null);
  const levels = useMemo(() => ({ near: [near], far: [far, frames] }), []);
  const postLevels = useMemo(() => ({ near: [posts], far: [farPosts] }), []);
  useLayoutEffect(() => {
    placed(posts.current, plan.posts);
    placed(piers.current, plan.piers);
    placed(near.current, plan.panels);
  }, [plan]);
  useInstanceDistanceLod({
    near: levels.near,
    far: levels.far,
    matrices: plan.panels,
    distance: NEAR,
    hysteresis: 0.08,
  });
  useInstanceDistanceLod({
    near: postLevels.near,
    far: postLevels.far,
    matrices: plan.posts,
    distance: NEAR_POST,
    hysteresis: 0.08,
  });
  return (
    <group name="estate-railings">
      <instancedMesh
        ref={posts}
        name="estate-railing-posts"
        args={[made.post, made.iron, plan.posts.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={farPosts}
        name="estate-railing-far-posts"
        args={[made.farPost, made.iron, plan.posts.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={piers}
        name="estate-railing-piers"
        args={[made.pier, made.iron, plan.piers.length]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={frames}
        name="estate-railing-frames"
        args={[made.frame, made.iron, plan.panels.length]}
        receiveShadow
      />
      <instancedMesh
        ref={near}
        name="estate-railing-panels"
        args={[made.panel, made.iron, plan.panels.length]}
        castShadow
        receiveShadow
      />
      {/* After the water, which writes no depth for it to be hidden by. */}
      <instancedMesh
        ref={far}
        name="estate-railing-sheets"
        args={[made.sheet, made.veil, plan.panels.length]}
        renderOrder={RENDER_ORDER.vehicleGlass}
        receiveShadow
      />
    </group>
  );
};

/** The mill's fence: the railings, or with D18 off the rails and posts given to it. */
export const PerimeterFence: React.FC<{ children: React.ReactNode }> = ({ children }) =>
  // ART D18: the children go, with `FenceSection`, when D18 is on for good.
  artOn('D18') ? <EstateRailings /> : <group>{children}</group>;
