/**
 * Whether a release carries the external machine texture set, 18 MB of the
 * 200 MB it may weigh. No quality tier uses the set (the `enableMachineTextures`
 * hold in `stores/graphicsStore.ts`), so for now it stays in the repository only.
 *
 * The build (`vite.config.ts`) and the loader (`utils/machineTextures.ts`) both
 * read this one line. The loader needs it as well as the tiers: v0.20 had the
 * flag on at High and saved its settings under the same key, so a player who
 * comes from there would still ask for the files.
 *
 * To lift the hold, turn this on together with the tier that wants the set.
 */
export const SHIP_MACHINE_TEXTURES = false;

/** Relative to `public/`. */
export const MACHINE_TEXTURE_FOLDERS = ['textures/machines', 'textures/compressed'];
