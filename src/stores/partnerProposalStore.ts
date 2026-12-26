/**
 * The partner's proposals: those open, those resolved (who decided, and an
 * hour later both prices), and per kind whether the partner asks or decides
 * and tells. Data only: the runtime (systems/partnerProposalRuntime.ts) raises,
 * answers and expires them, and carries out what an answer does.
 *
 * Saved with the plant in the physical session record (utils/physicalSession.ts),
 * not in a store of its own: a proposal names a unit's wear prediction, a
 * programme count and a game minute, so it is only true of the plant it was
 * raised in. One record keeps them together, and a reset of the plant ends them.
 */
import { create } from 'zustand';
import {
  closesAtMinute,
  defaultDelegationFor,
  MAX_RESOLVED_PROPOSALS,
  MAX_SETTLED_SUBJECTS,
  PROPOSAL_KIND_IDS,
  sanitizeProposal,
  type Delegation,
  type PartnerProposal,
  type ProposalKind,
} from '../simulation/partnerProposals';
import {
  answerOpenMatter,
  dropAgreedAnswer,
  readPartnerMemory,
  settingChanged,
  type KindSettings,
  type PartnerMemory,
} from '../simulation/partnerMemory';

type Instruction = Delegation | 'grade';

function validInstruction(kind: ProposalKind, value: unknown): value is Instruction {
  return value === 'ask' || value === 'decide' || (kind === 'intake' && value === 'grade');
}

export interface PartnerProposalState {
  proposals: PartnerProposal[];
  delegation: Record<ProposalKind, Instruction>;
  /**
   * The kinds whose delegation the player set (setDelegation). Only these are
   * restored from a save as saved; every other kind takes its default by the
   * rule (defaultDelegationFor), so a changed default reaches old saves.
   * Optional: a save from before it has none (readSavedProposals).
   */
  delegationChosen?: ProposalKind[];
  /** Id sequence; never reused within a session. */
  sequence: number;
  /** `kind:subject` of settled proposals dropped from the list (raiseProposals skips them). */
  settledSubjects: string[];
  /**
   * How the judged comparisons came out, the matter the partner raises and what
   * was agreed (partnerMemory.ts). Absent until the first comparison is filed,
   * on a save from before it was kept, and once wiped.
   */
  memory?: PartnerMemory;
}

export interface PartnerProposalStore extends PartnerProposalState {
  /** Replace the list (the runtime's one write per step). Resolved ones past the cap are dropped, oldest first. */
  setProposals: (proposals: PartnerProposal[], sequence?: number) => void;
  setDelegation: (kind: ProposalKind, delegation: Instruction) => void;
  setMemory: (memory: PartnerMemory | undefined) => void;
  /** The player's answer to the matter the partner raised; the only one that changes a setting. */
  answerMatter: (yes: boolean) => void;
  /** The partner goes back to its own judgement on a kind whose answer was agreed. */
  dropAgreement: (kind: ProposalKind) => void;
  /** The record and everything agreed go; the cards it was read from with them. */
  wipeMemory: () => void;
  reset: () => void;
  /** A saved record's proposals, read tolerantly; anything unreadable is dropped. */
  restoreSaved: (saved: unknown) => void;
}

const defaultDelegation = (): Record<ProposalKind, Delegation> =>
  Object.fromEntries(PROPOSAL_KIND_IDS.map((kind) => [kind, defaultDelegationFor(kind)])) as Record<
    ProposalKind,
    Delegation
  >;

export const initialPartnerProposalState = (): PartnerProposalState => ({
  proposals: [],
  delegation: defaultDelegation(),
  delegationChosen: [],
  sequence: 0,
  settledSubjects: [],
  memory: undefined,
});

/** How each kind is settled now, for the matters (partnerMemory.ts). */
export const kindSettings = (
  state: Pick<PartnerProposalState, 'delegation' | 'delegationChosen'>
): KindSettings =>
  Object.fromEntries(
    PROPOSAL_KIND_IDS.map((kind) => [
      kind,
      kind === 'incident' && !(state.delegationChosen ?? []).includes(kind)
        ? 'either'
        : state.delegation[kind] === 'decide'
          ? 'decide'
          : 'ask',
    ])
  ) as Record<ProposalKind, 'ask' | 'decide' | 'either'>;

/**
 * The cards still waiting for the player, soonest to close first: open, and not
 * a grain route already booked (which stays open until its lot clears). The one
 * reading of "the partner is asking" for the HUD, the pause and the pace.
 */
export function openQuestions(proposals: readonly PartnerProposal[]): PartnerProposal[] {
  return proposals
    .filter((proposal) => proposal.status === 'open' && !proposal.bookedIntake)
    .sort((a, b) => closesAtMinute(a) - closesAtMinute(b));
}

/**
 * Every open proposal and every one awaiting its comparison, then the newest
 * whose record is written, within the cap; order is kept.
 */
export function boundProposals(proposals: PartnerProposal[]): PartnerProposal[] {
  const settled = proposals.filter(
    (proposal) =>
      proposal.status === 'withdrawn' || (proposal.status === 'resolved' && !!proposal.comparison)
  );
  if (settled.length <= MAX_RESOLVED_PROPOSALS) return proposals;
  const drop = new Set(settled.slice(0, settled.length - MAX_RESOLVED_PROPOSALS));
  return proposals.filter((proposal) => !drop.has(proposal));
}

export const usePartnerProposalStore = create<PartnerProposalStore>()((set) => ({
  ...initialPartnerProposalState(),
  setProposals: (proposals, sequence) =>
    set((state) => {
      const kept = boundProposals(proposals);
      const dropped = proposals
        .filter((proposal) => !kept.includes(proposal))
        .map((proposal) => `${proposal.kind}:${proposal.subject}`);
      return {
        proposals: kept,
        sequence:
          typeof sequence === 'number' && Number.isFinite(sequence)
            ? Math.max(0, Math.floor(sequence))
            : state.sequence,
        ...(dropped.length > 0
          ? {
              settledSubjects: [...state.settledSubjects, ...dropped].slice(-MAX_SETTLED_SUBJECTS),
            }
          : {}),
      };
    }),
  setDelegation: (kind, delegation) =>
    set((state) => {
      if (
        !Object.prototype.hasOwnProperty.call(state.delegation, kind) ||
        !validInstruction(kind, delegation)
      )
        return {};
      const chosen = state.delegationChosen ?? [];
      if (state.delegation[kind] === delegation && chosen.includes(kind)) return {};
      return {
        delegation: { ...state.delegation, [kind]: delegation },
        delegationChosen: chosen.includes(kind) ? chosen : [...chosen, kind],
        ...(state.memory ? { memory: settingChanged(state.memory, kind, delegation) } : {}),
      };
    }),
  setMemory: (memory) => set({ memory }),
  answerMatter: (yes) =>
    set((state) => {
      if (!state.memory?.matter) return {};
      const { memory, setting } = answerOpenMatter(state.memory, yes);
      if (!setting) return { memory };
      const chosen = state.delegationChosen ?? [];
      return {
        memory,
        delegation: { ...state.delegation, [setting.kind]: setting.value },
        delegationChosen: chosen.includes(setting.kind) ? chosen : [...chosen, setting.kind],
      };
    }),
  dropAgreement: (kind) =>
    set((state) => (state.memory ? { memory: dropAgreedAnswer(state.memory, kind) } : {})),
  wipeMemory: () =>
    set((state) => {
      // A setting made by agreeing to it goes back to its default with the agreement.
      const agreed = PROPOSAL_KIND_IDS.filter((kind) => state.memory?.agreements[kind]?.setting);
      const compared = state.proposals.filter((proposal) => proposal.comparison);
      return {
        memory: undefined,
        delegation: {
          ...state.delegation,
          ...Object.fromEntries(agreed.map((kind) => [kind, defaultDelegationFor(kind)])),
        },
        delegationChosen: (state.delegationChosen ?? []).filter((kind) => !agreed.includes(kind)),
        proposals: state.proposals.filter((proposal) => !proposal.comparison),
        // Still settled, or the plant would raise them again.
        settledSubjects: [
          ...state.settledSubjects,
          ...compared.map((proposal) => `${proposal.kind}:${proposal.subject}`),
        ].slice(-MAX_SETTLED_SUBJECTS),
      };
    }),
  reset: () => set(initialPartnerProposalState()),
  restoreSaved: (saved) => set(readSavedProposals(saved)),
}));

/** What the physical session saves. */
export function captureSavedProposals(): PartnerProposalState {
  const { proposals, delegation, delegationChosen, sequence, settledSubjects, memory } =
    usePartnerProposalStore.getState();
  return structuredClone({
    proposals,
    delegation,
    delegationChosen: delegationChosen ?? [],
    sequence,
    settledSubjects,
    ...(memory ? { memory } : {}),
  });
}

/**
 * A saved proposals record, read tolerantly. Absent (a save from before this
 * store existed) or unreadable, it is a fresh state; an unreadable proposal is
 * dropped and the rest are kept; an unknown delegation is "ask".
 */
export function readSavedProposals(saved: unknown): PartnerProposalState {
  const fresh = initialPartnerProposalState();
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return fresh;
  const record = saved as Record<string, unknown>;
  const proposals = Array.isArray(record.proposals)
    ? record.proposals
        .map(sanitizeProposal)
        .filter((proposal): proposal is PartnerProposal => proposal !== null)
    : [];
  // A kind the player set keeps the setting; every other kind takes its
  // default by the rule. A save from before `delegationChosen` wrote every
  // kind's setting, and "ask" was then every kind's default, so only a saved
  // "decide" there can have been the player's choice.
  const delegation = fresh.delegation;
  const chosenList = Array.isArray(record.delegationChosen)
    ? record.delegationChosen.filter((kind): kind is ProposalKind =>
        (PROPOSAL_KIND_IDS as readonly unknown[]).includes(kind)
      )
    : null;
  const delegationChosen: ProposalKind[] = [];
  if (
    record.delegation &&
    typeof record.delegation === 'object' &&
    !Array.isArray(record.delegation)
  ) {
    const savedDelegation = record.delegation as Record<string, unknown>;
    for (const kind of PROPOSAL_KIND_IDS) {
      if (!Object.prototype.hasOwnProperty.call(savedDelegation, kind)) continue;
      const value = savedDelegation[kind];
      if (!validInstruction(kind, value)) continue;
      const chosen = chosenList ? chosenList.includes(kind) : value === 'decide';
      if (!chosen) continue;
      delegation[kind] = value;
      delegationChosen.push(kind);
    }
  }
  // The id sequence never runs behind the ids it has issued.
  const highest = proposals.reduce((max, proposal) => {
    const n = Number(/(\d+)$/.exec(proposal.id)?.[1]);
    return Number.isFinite(n) ? Math.max(max, n) : max;
  }, 0);
  const sequence =
    typeof record.sequence === 'number' && Number.isFinite(record.sequence)
      ? Math.max(Math.floor(record.sequence), highest)
      : highest;
  const settledSubjects = Array.isArray(record.settledSubjects)
    ? record.settledSubjects
        .filter((subject): subject is string => typeof subject === 'string')
        .slice(-MAX_SETTLED_SUBJECTS)
    : [];
  return {
    proposals: boundProposals(proposals),
    delegation,
    delegationChosen,
    sequence,
    settledSubjects,
    // Named even when absent: a restore merges, and must not keep another game's.
    memory: readPartnerMemory(record.memory),
  };
}
