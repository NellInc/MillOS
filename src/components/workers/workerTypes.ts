/** Role cues and stable per-person variation for the shared authored bodies. */
import { artOn } from '../../runtime/artSwitches';
import { dressForWork } from './workerWardrobe';
import { FACES, type FaceLook } from './face/faceLooks';
import { CAST } from './workerCast';

/** Analytic route-owned seat support, in current actor-root metres/radians.
 * Working if a turning/moving root leaves fully supported boots at the seat.
 */
export interface WorkerSeatCue {
  coach?: boolean;
  side?: number;
  bellReach?: number;
  lapel?: number;
  amount: number;
  support: number;
  x: number;
  z: number;
  yaw: number;
}

/** Root advances this object before the renderer's frame callback. */
export interface WorkerMotionState {
  /** Entire vehicle is absent from all passes, including reflections and shadows. */
  saloonHidden?: boolean;
  /** How many times sooner than usual the one-piece far body takes over (1: at 80 m). */
  farSooner?: number;
  activity: 'working' | 'break' | 'idle' | 'walking';
  groundSpeed: number;
  /** Alignment of measured ground travel to the facing, absent for clips
   * played in place or old recordings without root displacements. */
  forwardTransfer?: number;
  /** C2: both boots on planned prints, from the root (workerFootwork.ts). Absent
   * for anybody who sits, rides or wheels, and in recordings from before. */
  steps?: import('./workerFootwork').WorkerSteps;
  /** How many times faster than real time the root's clock runs (pace / standard
   * pace). Picks the gait from real-time speed; absent in older saves, read as 1. */
  gaitScale?: number;
  seated: boolean;
  phase: number;
  enabled: boolean;
  /** Skeletal sampling budget; root movement still updates every display frame. */
  animationInterval?: number;
  cycling?: boolean;
  /** Brief empty-hand greeting at an authored social stop; never a plant action. */
  greeting?: boolean;
  /** Paid briefing attention only; omitted legacy motion retains ordinary idle. */
  briefing?: boolean;
  inspection?: import('../../stores/breakdownStore').MaintenanceWorkOrder['phase'];
  /** Actual anonymous recipient and bounded relative bearing, retained through holds. */
  greetingTargetId?: string | null;
  greetingYaw?: number;
  /** Optional live attention cue; older motion/replay shapes remain neutral. */
  attentionYaw?: number;
  /** A nod belongs to a real encounter. No new work state or memory of a person. */
  encounterId?: string | null;
  encounterPitch?: number;
  /** Empty-hand beat shared on the canal walk. Absent on older replays. */
  walkingAside?: 'tell' | 'reply';
  cartGrip?: 'push' | 'pull';
  seatFloorOffset?: number;
  /** Passenger cues, independent of named schedules and driving controls. */
  passenger?: {
    bend: number;
    brake: number;
    door: number;
    side: number;
    sails?: number;
    crossing?: number;
    arrival?: number;
  };
  /** Missing old motion/replay shapes retain the original seated pose. */
  seat?: WorkerSeatCue;
  /** Parent-owned crank angle in radians; no independent pedalling clock. */
  cyclePhase?: number;
  /** C12: the foot down at a stop, 0 to 1, where the head turns, and how the bicycle leans (radians, left). */
  ride?: { down: number; look: number; lean: number };
  /** The stop's own work loop, where a role has more than one; absent = default. */
  workVariant?: WorkerWorkVariant;
  /**
   * A mobility aid the person uses (agreedAdjustments.ts). A wheelchair user
   * also sets `cycling` (seated, wheeled, self-propelled) with `cyclePhase` as
   * the push cycle; a long cane is held in the right hand. Absent for most.
   */
  mobility?: 'wheelchair' | 'long-cane';
  /** Wheelchair: 0 hands on the push rims, 1 hands forward at the work surface. */
  wheelReach?: number;
  /** The test in progress at the flour laboratory's bench (flourTest.ts, B18). */
  labTest?: import('./flourTest').FlourTestCue;
  /** C3, B6people: how they hold themselves over what they do (company.ts). */
  bearing?: import('./bearing').WorkerBearing;
  /** C4: the mouth opened by talk or a laugh, 0 to 1. Absent for everybody else. */
  mouth?: number;
  /** Long cane: the tip's sweep across the path, -1 (right) to 1 (left). */
  caneSweep?: number;
  /** Seated at a vehicle's controls: hands on its wheel, eyes on the way (forkliftCrew.ts). */
  drive?: WorkerDriveCue;
  /** Staffed wing of the gallery desk. Sign points outwards. */
  consoleSide?: -1 | 1;
  /** Both wings time their exchange from the same plant transition, in render seconds. */
  consoleWatch?: {
    state: 'ordinary' | 'stop' | 'waiting';
    age: number;
    incidentId?: string;
    service?: WorkerMotionState['inspection'];
    serviceId?: string;
    serviceWing?: -1 | 0 | 1;
    serviceAge?: number;
    alarm?: { id: string; wing: -1 | 0 | 1; upper: boolean };
    alarmAge?: number;
    reporter?: -1 | 1;
    /** Plant minutes since the shift report closed, independent of render age. */
    handoverMinute?: number;
    handoverLead?: -1 | 1;
  };
}

/**
 * A steering wheel in the actor's own metres (its root, before scale), the
 * rim's turn, and where the head looks. Hands grip the rim at ten and two.
 */
export interface WorkerDriveCue {
  wheelX: number;
  wheelY: number;
  wheelZ: number;
  radius: number;
  /** The wheel plane's tilt back from vertical, radians. */
  tilt: number;
  /** Radians the rim has turned; the hands go round with it. */
  rimTurn: number;
  /** Head yaw, radians. */
  lookYaw: number;
  /** And a nod or a look down over the forks' (art entry C3). */
  lookPitch?: number;
  /** The rim's tube, actor metres: both hands close right round it (art D1). */
  tube?: number;
  /** Feet this far ahead of their resting place, on the pedals, actor metres. */
  feetAhead?: number;
}

export type HairStyle = 'bald' | 'short' | 'medium' | 'curly' | 'ponytail';
export type WorkerBodyType = 'masculine' | 'feminine';

export type ToolType =
  | 'clipboard'
  | 'tablet'
  | 'radio'
  | 'wrench'
  | 'magnifier'
  | 'sample-kit'
  | 'trowel'
  | 'bread-tray'
  | 'none';

export type WorkerWorkAction =
  | 'supervise'
  | 'inspect'
  | 'operate'
  | 'sample'
  | 'repair'
  | 'radio'
  | 'garden'
  | 'bake'
  | 'stocktake'
  | 'cartcheck'
  | 'none';

/** A second loop for a role at one particular stop (the baker at the street). */
export type WorkerWorkVariant = 'serve';

export interface WorkerAppearance {
  coachRole?: 'driver' | 'post' | 'reader';
  bodyType: WorkerBodyType;
  uniformColor: string;
  skinTone: string;
  hatColor: string;
  hasVest: boolean;
  pantsColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  /** Head-space fit in mm, independent of stature, kit and colouring. */
  likeness?: readonly [jaw: number, chin: number, cheek: number, tip: number];
  moustache?: 'natural' | 'neat' | 'swept' | 'clean';
  /** C8: the figure on this person's rig (workerBuild.ts); absent keeps the rig's own. */
  build?: import('./workerBuild').WorkerBuildName;
  /** C8: how far they lean over at the shoulders, radians. */
  stoop?: number;
  beard?: import('./workerBeard').WorkerBeard;
  /** C8: a warehouse coat's cloth; absent is the laboratory's white. */
  coatColor?: string;
  /** C9: a coat cut short, to the hip; absent is the long one. */
  coatCut?: 'jacket';
  /** E17: false where the coat is their own and nobody's uniform. */
  badge?: false;
  /** C9: what they wear on their head out of doors, in this cloth; a knitted hat may have a bobble. */
  hat?: { readonly cut: 'cap' | 'knit'; readonly dye: string; readonly bobble?: string };
  /** C9: what they carry to work (workerJourney.ts). */
  bag?: { readonly cut: 'satchel' | 'rucksack'; readonly dye: string };
  /** C6: the face, its mood and the cut of the hair; absent is drawn from the rest. */
  face?: FaceLook;
  /** C10: a stallholder's or a server's apron, in this cloth. */
  apron?: string;
  /** B4: how floury the work has left their clothes, 0 to 1. */
  flour?: number;
  /** The kerchief's dye, or none at all, where a look says so (art entry C10). */
  kerchief?: string | null;
  /** Dressed for the hall with the hard hat taken off (C4): the same clothes, bareheaded. */
  hatOff?: boolean;
  tool: ToolType;
  eyeColor: string;
  accentColor: string;
  heightScale: number;
  bodyScale: number;
  headScale: number;
  hasHardHat: boolean;
  hasSafetyGlasses: boolean;
  hasHearingProtection: boolean;
  hasGloves: boolean;
  hasLabCoat: boolean;
  hasToolBelt: boolean;
  hasRadio: boolean;
  workAction: WorkerWorkAction;
}

export const SKIN_TONES = [
  '#f5d0c5',
  '#c99e85',
  '#80523d',
  '#b77d60',
  '#d3a080',
  '#f2cbb5',
  '#e4b399',
  '#bc876d',
] as const;

export const HAIR_COLORS = [
  '#151312',
  '#2d1810',
  '#4a2b1a',
  '#6b4423',
  '#a06a3b',
  '#c59a5b',
  '#5a1f18',
] as const;

export const HAIR_STYLES: HairStyle[] = ['bald', 'short', 'medium', 'curly', 'ponytail'];

const ROLE_DEFAULTS: Record<string, WorkerAppearance> = {
  Supervisor: {
    bodyType: 'masculine',
    uniformColor: '#1d4ed8',
    skinTone: '#c99e85',
    hatColor: '#2563eb',
    hasVest: true,
    pantsColor: '#172033',
    hairColor: '#151312',
    hairStyle: 'short',
    tool: 'clipboard',
    eyeColor: '#3b2a20',
    accentColor: '#60a5fa',
    heightScale: 1.03,
    bodyScale: 1.02,
    headScale: 1,
    hasHardHat: true,
    hasSafetyGlasses: false,
    hasHearingProtection: false,
    hasGloves: false,
    hasLabCoat: false,
    hasToolBelt: false,
    hasRadio: true,
    workAction: 'supervise',
  },
  Engineer: {
    bodyType: 'feminine',
    uniformColor: '#334155',
    skinTone: '#e4b399',
    hatColor: '#f8fafc',
    hasVest: false,
    pantsColor: '#1e293b',
    hairColor: '#4a2b1a',
    hairStyle: 'ponytail',
    tool: 'tablet',
    eyeColor: '#456174',
    accentColor: '#38bdf8',
    heightScale: 1,
    bodyScale: 0.97,
    headScale: 1,
    hasHardHat: true,
    hasSafetyGlasses: true,
    hasHearingProtection: false,
    hasGloves: false,
    hasLabCoat: false,
    hasToolBelt: true,
    hasRadio: false,
    workAction: 'inspect',
  },
  Operator: {
    bodyType: 'masculine',
    uniformColor: '#475569',
    skinTone: '#b77d60',
    hatColor: '#eab308',
    hasVest: true,
    pantsColor: '#1e3a5f',
    hairColor: '#151312',
    hairStyle: 'short',
    tool: 'none',
    eyeColor: '#3b2a20',
    accentColor: '#facc15',
    heightScale: 1,
    bodyScale: 1,
    headScale: 1,
    hasHardHat: true,
    hasSafetyGlasses: false,
    hasHearingProtection: true,
    hasGloves: true,
    hasLabCoat: false,
    hasToolBelt: false,
    hasRadio: false,
    workAction: 'operate',
  },
  'Safety Officer': {
    bodyType: 'feminine',
    uniformColor: '#166534',
    skinTone: '#c99e85',
    hatColor: '#22c55e',
    hasVest: true,
    pantsColor: '#173b2b',
    hairColor: '#4a2b1a',
    hairStyle: 'ponytail',
    tool: 'radio',
    eyeColor: '#425c4c',
    accentColor: '#4ade80',
    heightScale: 0.98,
    bodyScale: 0.96,
    headScale: 1,
    hasHardHat: true,
    hasSafetyGlasses: true,
    hasHearingProtection: false,
    hasGloves: true,
    hasLabCoat: false,
    hasToolBelt: false,
    hasRadio: true,
    workAction: 'radio',
  },
  'Quality Control': {
    bodyType: 'feminine',
    uniformColor: '#f8fafc',
    skinTone: '#f5d0c5',
    hatColor: '#f8fafc',
    hasVest: false,
    pantsColor: '#312e81',
    hairColor: '#5a1f18',
    hairStyle: 'medium',
    tool: 'sample-kit',
    eyeColor: '#536b7a',
    accentColor: '#8b5cf6',
    heightScale: 0.97,
    bodyScale: 0.95,
    headScale: 1.01,
    hasHardHat: true,
    hasSafetyGlasses: true,
    hasHearingProtection: false,
    hasGloves: true,
    hasLabCoat: true,
    hasToolBelt: false,
    hasRadio: false,
    workAction: 'sample',
  },
  Maintenance: {
    bodyType: 'masculine',
    uniformColor: '#9a3412',
    skinTone: '#d3a080',
    hatColor: '#f97316',
    hasVest: true,
    pantsColor: '#3f2a22',
    hairColor: '#151312',
    hairStyle: 'short',
    tool: 'wrench',
    eyeColor: '#3b2a20',
    accentColor: '#fb923c',
    heightScale: 1.01,
    bodyScale: 1.04,
    headScale: 1,
    hasHardHat: true,
    hasSafetyGlasses: true,
    hasHearingProtection: false,
    hasGloves: true,
    hasLabCoat: false,
    hasToolBelt: true,
    hasRadio: false,
    workAction: 'repair',
  },
};

const NAMED_PERSONNEL_PROFILES: Record<string, Partial<WorkerAppearance>> = {
  w1: {
    bodyType: 'masculine',
    skinTone: '#c99e85',
    hairColor: '#151312',
    hairStyle: 'short',
    eyeColor: '#33251f',
    heightScale: 1.06,
    bodyScale: 1.04,
  },
  w2: {
    bodyType: 'feminine',
    skinTone: '#e4b399',
    hairColor: '#6b4423',
    hairStyle: 'ponytail',
    eyeColor: '#44677d',
    heightScale: 0.99,
    bodyScale: 0.96,
  },
  w3: {
    bodyType: 'masculine',
    skinTone: '#b77d60',
    hairColor: '#151312',
    hairStyle: 'curly',
    eyeColor: '#35231b',
    heightScale: 1.03,
    bodyScale: 1.02,
  },
  w4: {
    bodyType: 'feminine',
    skinTone: '#f5d0c5',
    hairColor: '#5a1f18',
    hairStyle: 'medium',
    eyeColor: '#4e6678',
    heightScale: 0.96,
    bodyScale: 0.94,
  },
  w5: {
    bodyType: 'masculine',
    skinTone: '#d3a080',
    hairColor: '#151312',
    hairStyle: 'short',
    eyeColor: '#2e2923',
    heightScale: 1.01,
    bodyScale: 1.05,
  },
  w6: {
    bodyType: 'feminine',
    skinTone: '#c99e85',
    hairColor: '#4a2b1a',
    hairStyle: 'ponytail',
    eyeColor: '#385445',
    heightScale: 0.98,
    bodyScale: 0.96,
  },
  w7: {
    bodyType: 'masculine',
    skinTone: '#80523d',
    hairColor: '#151312',
    hairStyle: 'curly',
    eyeColor: '#2c211b',
    heightScale: 1.05,
    bodyScale: 1.03,
  },
  w8: {
    bodyType: 'feminine',
    skinTone: '#f5d0c5',
    hairColor: '#c59a5b',
    hairStyle: 'ponytail',
    eyeColor: '#506f83',
    heightScale: 1.02,
    bodyScale: 0.95,
  },
  w9: {
    bodyType: 'masculine',
    skinTone: '#c99e85',
    hairColor: '#2d1810',
    hairStyle: 'bald',
    eyeColor: '#3d3026',
    heightScale: 1.08,
    bodyScale: 1.06,
  },
  w10: {
    bodyType: 'feminine',
    skinTone: '#d3a080',
    hairColor: '#151312',
    hairStyle: 'medium',
    eyeColor: '#3c3029',
    heightScale: 0.95,
    bodyScale: 0.94,
  },
};

// Civilian workwear shares the authored body but has individual cloth colours.
// Working if village/bus identities stay stable and industrial PPE is untouched.
const CIVILIAN_TROUSERS = ['#353e35', '#384558', '#51483e', '#3e384b', '#4e574d'] as const;
// Deliberate silhouettes for the actual roster, with stable fallback variation.
// Working if all five cuts occur in-world and tied hair is worn by active residents.
const CIVILIAN_HAIR: Readonly<Record<string, HairStyle>> = {
  'village-baker': 'ponytail',
  'village-shopkeeper': 'short',
  'village-gardener': 'curly',
  'village-neighbour': 'medium',
  'village-cyclist': 'ponytail',
  'bus-arriving': 'short',
  'bus-departing': 'bald',
};

const PORTRAITS = [
  [9, -3, 7, -1.8],
  [-6, 5, 5, 1.5],
  [9, 7, 0, 1.4],
  [-7, 3, -5, 1.2],
  [6, -3, -3, -1.3],
  [1, 6, 6, 1.5],
  [10, 1, 5, 1],
  [-8, -3, 8, 0],
  [2, -4, -6, 1.2],
] as const;

// These people meet at eye level. Distinct outlines read through the
// coach windows; the irises come into focus across a seat or a counter.
const VALLEY_FACES: Readonly<Record<string, readonly [number, string]>> = {
  'meadow-traveller': [0, '#426458'],
  'meadow-post': [1, '#75401f'],
  'village-shopkeeper': [2, '#435979'],
  'village-neighbour': [3, '#352d21'],
  'bus-arriving': [4, '#426c73'],
  'bus-departing': [5, '#60331c'],
  'village-gardener': [6, '#69472d'],
  'village-cyclist': [7, '#68432c'],
  'village-baker': [8, '#57672e'],
};

const COMMUNITY_ROLES = new Set([
  'Baker',
  'Gardener',
  'Shopkeeper',
  'Stallholder',
  'Resident',
  'Passenger',
  'Cyclist',
]);

export function getWorkerAppearance(role: string, color: string, id: string): WorkerAppearance {
  let hash = 2166136261;
  for (const character of id) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  const profile = NAMED_PERSONNEL_PROFILES[id] ?? {
    bodyType: hash % 2 === 0 ? ('masculine' as const) : ('feminine' as const),
    skinTone: SKIN_TONES[hash % SKIN_TONES.length],
    hairColor: HAIR_COLORS[(hash >>> 3) % HAIR_COLORS.length],
    heightScale: 0.96 + (hash % 9) * 0.01,
    bodyScale: 0.96 + ((hash >>> 5) % 8) * 0.01,
  };
  const canonicalRole =
    role === 'Quality' ? 'Quality Control' : role === 'Logistics' ? 'Operator' : role;
  const base = ROLE_DEFAULTS[canonicalRole] ?? ROLE_DEFAULTS.Operator;
  const appearance: WorkerAppearance = {
    ...base,
    ...profile,
    uniformColor: color || base.uniformColor,
  };
  const local = Object.hasOwn(VALLEY_FACES, id) ? VALLEY_FACES[id] : undefined;
  appearance.likeness = PORTRAITS[local?.[0] ?? (hash >>> 18) % PORTRAITS.length];
  if (local) appearance.eyeColor = local[1];
  if (role === 'Passenger') {
    // Explicit sRGB undertones for the three faces seen across the aisle.
    // The same swatch also dresses their lids, hands, neck and distant mesh.
    if (id === 'route-42-driver') {
      appearance.coachRole = 'driver';
      appearance.skinTone = '#deaf97';
    } else if (id === 'meadow-traveller') {
      appearance.coachRole = 'reader';
      appearance.skinTone = '#d9a184';
    } else if (id === 'meadow-post') {
      appearance.coachRole = 'post';
      appearance.skinTone = '#bc846b';
    }
  }
  // Use separate identity bits from the body, scalp and palette. Named staff
  // and old appearances keep the original full cut.
  if (appearance.bodyType === 'masculine' && !NAMED_PERSONNEL_PROFILES[id])
    appearance.moustache = (['neat', 'natural', 'swept', 'clean'] as const)[(hash >>> 27) & 3];
  // The courier wears the operator's kit but has her own work: checking the
  // handcart. Assigned by role, so the mill operators keep their inspect clip.
  if (role === 'Logistics') appearance.workAction = 'cartcheck';
  if (COMMUNITY_ROLES.has(role)) {
    Object.assign(appearance, {
      hairStyle:
        NAMED_PERSONNEL_PROFILES[id]?.hairStyle ??
        CIVILIAN_HAIR[id] ??
        HAIR_STYLES[(hash >>> 13) % HAIR_STYLES.length],
      hasHardHat: false,
      hasVest: false,
      hasSafetyGlasses: false,
      hasHearingProtection: false,
      hasGloves: false,
      hasLabCoat: false,
      hasToolBelt: false,
      hasRadio: false,
      tool: 'none',
      workAction: 'none',
      pantsColor:
        role === 'Baker' ? '#3e4658' : CIVILIAN_TROUSERS[(hash >>> 7) % CIVILIAN_TROUSERS.length],
      hatColor: color || '#726a4b',
    });
    if (role === 'Gardener') Object.assign(appearance, { tool: 'trowel', workAction: 'garden' });
    if (role === 'Baker')
      Object.assign(appearance, {
        tool: 'bread-tray',
        workAction: 'bake',
        uniformColor: '#e4d4b3',
      });
    if (role === 'Shopkeeper')
      Object.assign(appearance, { tool: 'clipboard', workAction: 'stocktake' });
  }
  // ART C8: looks drawn from the id go when C8 is on for good, for everybody in CAST.
  if (artOn('C8') && Object.hasOwn(CAST, id)) Object.assign(appearance, CAST[id]);
  if (artOn('C6') && Object.hasOwn(FACES, id)) appearance.face = FACES[id];
  if (artOn('C7')) dressForWork(appearance, role, id);
  return appearance;
}

export function getPersonnelProfileIds(): string[] {
  return Object.keys(NAMED_PERSONNEL_PROFILES);
}
