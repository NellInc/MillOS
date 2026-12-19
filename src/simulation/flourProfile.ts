import type { ProcessSample } from '../stores/materialFlowStore';

// Mill School game parameters. These are illustrative customer briefs, not
// commercial standards. Ash and damage are percentages, particle size in µm.
export const flourCustomers = ['bread', 'biscuit', 'noodle', 'artisan', 'community'] as const;
export type FlourCustomer = (typeof flourCustomers)[number];

export const flourBriefs = {
  bread: { minProtein: 12, maxProtein: 15, maxAsh: 0.65, maxSize: 145, maxDamage: 9 },
  biscuit: { minProtein: 8, maxProtein: 11.5, maxAsh: 0.56, maxSize: 120, maxDamage: 5 },
  noodle: { minProtein: 10.5, maxProtein: 12.5, maxAsh: 0.52, maxSize: 125, maxDamage: 6 },
  artisan: { minProtein: 11.5, maxProtein: 14, maxAsh: 0.8, maxSize: 170, maxDamage: 8 },
  community: { minProtein: 9, maxProtein: 15, maxAsh: 0.85, maxSize: 180, maxDamage: 10 },
} satisfies Record<FlourCustomer, object>;

export function flourProfile(
  input: ProcessSample & {
    moisturePct: number;
    proteinPct: number;
  }
) {
  const { moisturePct, proteinPct, rate, sieveEfficiency, restHours } = input;
  // Less rest leaves bran brittle; more load and poorer separation carry
  // larger fragments through. Protein stands in for grain hardness here.
  const brittle = Math.max(0, 13.2 - moisturePct) + Math.max(0, 12 - restHours) / 4;
  const carry = (95 - sieveEfficiency) / 10 + (rate - 1);
  const hardness = proteinPct - 11.8;
  return {
    proteinPct,
    ashContent: Math.round(Math.max(35, 52 + 4 * brittle + 7 * carry + hardness)) / 100,
    particleSize: Math.round(Math.max(65, 120 + 5 * hardness + 4 * brittle + 20 * carry)),
    damagedStarch:
      Math.round(Math.max(10, 55 + 10 * hardness + 6 * brittle + 18 * (rate - 1))) / 10,
  };
}

export function customerFit(
  profile: ReturnType<typeof flourProfile>,
  customer: FlourCustomer
): boolean {
  const brief = flourBriefs[customer];
  return (
    profile.proteinPct >= brief.minProtein &&
    profile.proteinPct <= brief.maxProtein &&
    profile.ashContent <= brief.maxAsh &&
    profile.particleSize <= brief.maxSize &&
    profile.damagedStarch <= brief.maxDamage
  );
}
