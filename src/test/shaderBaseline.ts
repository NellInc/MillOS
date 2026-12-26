/**
 * What `appShaders.ts` needs before any of the app loads: three's shader parts as three wrote
 * them, and every entry of the art report switched on, as `?terms=all` has them. What holds for
 * all of that work holds for the part of it that has shipped.
 */
import { ShaderChunk } from 'three';
import { ART_ENTRIES, type ArtEntry, artTerm } from '../runtime/artSwitches';

export const THREES_OWN: Readonly<Record<string, string>> = { ...ShaderChunk };

for (const entry of ART_ENTRIES) artTerm(entry as ArtEntry).value = 1;
