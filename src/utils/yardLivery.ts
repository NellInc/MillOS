import { MILL_LIVERY } from '../constants/millLivery';
import { artOn } from '../runtime/artSwitches';

/** A blue or slate board of the mill's, in the livery's deep green once D14 is on. */
// ART D14: goes, with the colours given to it, when D14 is on for good.
export const yardBlue = (before: string): string => (artOn('D14') ? MILL_LIVERY.greenDeep : before);
