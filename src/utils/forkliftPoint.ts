/**
 * The forklift whose card is open, for the scene to read each frame without a
 * render (art entry B8: its name floats only while somebody points at it or
 * has it selected). `App` writes it; session state only.
 */
export const forkliftPoint: { selectedId: string | null } = { selectedId: null };
