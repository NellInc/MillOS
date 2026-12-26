import type { FarmVisitor } from './farmDay';

/**
 * Whoever moves about the farm besides the player, for the animals to notice:
 * a sheepdog, a tractor, a farmer with a bucket. World metres. Whoever adds one
 * keeps its place and speed up to date in its own frame loop, and takes it out
 * again when it goes. The player is not in here: the farm reads `firstPersonPose`.
 */
export const farmVisitors: Set<FarmVisitor> = new Set();
