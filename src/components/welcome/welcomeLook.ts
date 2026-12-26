import { artOn } from '../../runtime/artSwitches';
import { getWorkerAppearance, type WorkerAppearance } from '../workers/workerTypes';

/**
 * How the welcomer looks (art entry C16). Somebody a newcomer could describe
 * afterwards, and find again across the yard: tall, silver hair cut close, a long
 * saffron coat that nobody else at the mill wears, and a green kerchief.
 */
export function welcomerAppearance(): WorkerAppearance {
  return {
    ...getWorkerAppearance('Resident', '#2f6f73', 'mill-welcomer'),
    bodyType: 'feminine',
    skinTone: '#7a4a35',
    hairColor: '#b5b0a7',
    hairStyle: 'short',
    eyeColor: '#2f2119',
    uniformColor: '#f1ead9',
    pantsColor: '#2b3a4c',
    hasLabCoat: true,
    coatColor: '#e0a126',
    kerchief: '#2f7a55',
    heightScale: 1.06,
    bodyScale: 1,
    likeness: [2, 1, 6, 1],
    ...(artOn('C8') && { build: 'rangy' as const }),
    ...(artOn('C6') && {
      face: {
        mood: 'warm' as const,
        cut: 'crop' as const,
        shape: { bone: 0.7, lips: 0.8, noseWide: 0.6, mouthWide: 0.6, age: 0.7 },
        brows: 0.1,
        ruddy: 0.2,
        stubble: 0,
      },
    }),
  };
}
