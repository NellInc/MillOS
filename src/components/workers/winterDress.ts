/**
 * WHAT THE VALLEY PUTS ON IN WINTER (art entry E17): a coat, a knitted hat, a scarf and
 * gloves, out of the wardrobe the early shift already has (C9). A man in short sleeves
 * and a straw hat at a snowed-in bed said that nobody there had noticed the snow.
 *
 * Data only: whoever wears work kit, an apron or a coat of their own keeps it, and so do
 * the people whose day is spent at a counter or a desk.
 */
import { useValleySeasonName } from '../../runtime/valleyYear';
import { SEASONS } from '../../shaders/seasonShade';
import type { WorkerAppearance } from './workerTypes';

const COATS = ['#3d5a4a', '#7a3b2e', '#33475f', '#5d4a38', '#6d5a78', '#8a6a35'] as const;
const KNITS = ['#b9562f', '#e3d3ae', '#35606b', '#c28f35', '#7d2f35'] as const;
const SCARVES = ['#c8923a', '#8e3425', '#dccfae', '#2f5d7c'] as const;

/** The gardener's own: an old green jacket, short enough to kneel in. */
const GARDENER = { coat: '#4c5a3a', knit: '#a8502c', jacket: true } as const;
const INDOORS = /^village-(hall|shopkeeper|baker)/;

const dressed = new WeakMap<WorkerAppearance, WorkerAppearance>();
const warmLooks = new WeakSet<WorkerAppearance>();

/**
 * The same person dressed for the cold. Always the same object for the same person. `short`
 * is for whoever sits, rides or climbs: a coat to the knee would stand off them like a board.
 */
export function winterDress(id: string, look: WorkerAppearance, short = false): WorkerAppearance {
  if (
    look.hasHardHat ||
    look.hasVest ||
    look.hasLabCoat ||
    look.apron ||
    look.coachRole ||
    look.workAction === 'bake' ||
    look.workAction === 'stocktake' ||
    INDOORS.test(id)
  )
    return look;
  let warm = dressed.get(look);
  if (!warm) {
    let own = 7;
    for (const letter of id) own = (own * 31 + letter.charCodeAt(0)) >>> 0;
    const garden = look.workAction === 'garden';
    warm = {
      ...look,
      hasLabCoat: true,
      badge: false,
      coatColor: garden ? GARDENER.coat : COATS[own % COATS.length],
      coatCut: short || garden || (own >>> 5) % 2 === 0 ? 'jacket' : undefined,
      hat: { cut: 'knit', dye: garden ? GARDENER.knit : KNITS[(own >>> 3) % KNITS.length] },
      kerchief: SCARVES[(own >>> 7) % SCARVES.length],
      hasGloves: true,
    };
    dressed.set(look, warm);
    warmLooks.add(warm);
  }
  return warm;
}

/** The key a body goes by: it is made anew for other clothes, and only then. */
export const dressKey = (look: WorkerAppearance) => (warmLooks.has(look) ? 'winter' : 'mild');

/** Whether people out of doors are dressed for winter now. Changes twice a year. */
export function useWinterDress(): boolean {
  return useValleySeasonName() === 'winter' && SEASONS;
}
