import { useEffect, useMemo } from 'react';
import { WORK_METAL, WORK_PAINT } from './workMaterials';
import { buildWorkPosts } from './workPostGeometry';

/** The rounds' instrument posts and the shift desk (art entry C1): two draws for all of them. */
export function WorkPosts() {
  const posts = useMemo(buildWorkPosts, []);
  useEffect(
    () => () => {
      posts.paint.dispose();
      posts.metal.dispose();
    },
    [posts]
  );
  return (
    <group name="work-posts">
      <mesh
        name="work-posts-paint"
        geometry={posts.paint}
        material={WORK_PAINT}
        castShadow
        receiveShadow
      />
      <mesh name="work-posts-metal" geometry={posts.metal} material={WORK_METAL} receiveShadow />
    </group>
  );
}
