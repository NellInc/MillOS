/**
 * World targets the first-person controllers find in the scene and register
 * for aiming (worldInteractables): every resident (report 04 P5), the farm
 * windmill and the henhouse (P9). The owners need no change: residents are the
 * children of CommunityLife's `world-personnel` group, keyed by
 * `userData.communityId`; the farm models are the groups FarmArea names
 * `farm-windmill` and `farm-henhouse`.
 *
 * The controllers call `linkSceneInteractables` every frame. It looks the
 * groups up by name at most once a second until it has them, and again only
 * when one leaves the scene (a remount), so it neither traverses nor
 * allocates on an ordinary frame.
 */
import * as THREE from 'three';
import { registerWorldInteractable } from './worldInteractables';
import { useWorldCardStore } from '../components/worldCard/worldCardStore';
import { useWindmillLearningStore } from '../stores/windmillLearningStore';
import { useProcessInspectionStore } from '../stores/processInspectionStore';
import { useUIStore } from '../stores/uiStore';
import { route42 } from '../stores/route42Ride';
import { galleryLift } from '../stores/galleryLift';
import { useForkliftDriveStore } from '../stores/forkliftDriveStore';
import type { MachineData } from '../types';
import { getMachineAssemblyScale } from '../constants/siteLayout';
import { MILL_AUTHORED, MILL_BANK, MILL_BANKS_ON } from '../constants/millBank';
import type { MachineInspectionCameraKind } from '../components/machines/machineInspectionCamera';

/** Only mounted subjects offer a lesson. Aim at the case, not distant pipework. */
export function registerInspectionTarget(
  machine: Pick<MachineData, 'id' | 'name' | 'type' | 'position' | 'size'>,
  kind: MachineInspectionCameraKind
) {
  const [x, y, z] = machine.position;
  const [sx, sy, sz] = getMachineAssemblyScale(machine);
  const [width, height, depth] = {
    mill: [MILL_BANKS_ON ? MILL_BANK.plinth.length * MILL_AUTHORED : 4.8, 5.05, 3.8],
    sifter: [6.5, 5.95, 5.65],
    packer: [3.7, 5.025, 3.45],
    silo: [4.5, 15, 4.5],
  }[kind];
  const centre = new THREE.Vector3(x, y + height * sy * 0.5, z);
  const size = new THREE.Vector3(width * sx, height * sy, depth * sz);
  const { id, name } = machine;
  return registerWorldInteractable({
    id: 'inspection-' + id,
    name,
    centre,
    casing: new THREE.Box3().setFromCenterAndSize(centre, size),
    radius: size.length() / 2,
    reach: 4,
    prompt: 'inspectMachine',
    activate: () => useProcessInspectionStore.getState().start(id, 'walk'),
  });
}

/** Chest height on a standing resident, and the aim sphere round it, m. */
const RESIDENT_AIM_HEIGHT = 1.2;
const RESIDENT_AIM_RADIUS = 0.45;
/** Greeting distance: a conversation, not a shout. */
const RESIDENT_REACH = 4;
/** Frames between lookups while something is still missing. */
const PROBE_FRAMES = 60;

interface Link {
  object: THREE.Object3D;
  dispose: () => void;
}
const links: Record<'personnel' | 'windmill' | 'henhouse', Link | null> = {
  personnel: null,
  windmill: null,
  henhouse: null,
};
let countdown = 0;

const openWorkspace = () =>
  window.dispatchEvent(new CustomEvent('millos:open-operations-workspace', { detail: 'overview' }));

function linkResidents(group: THREE.Object3D): () => void {
  const disposers = group.children.flatMap((root) => {
    const personId = root.userData?.communityId;
    if (typeof personId !== 'string') return [];
    const id = `resident-${personId}`;
    return [
      registerWorldInteractable({
        id,
        prompt: 'greet',
        centre: new THREE.Vector3(),
        radius: RESIDENT_AIM_RADIUS,
        reach: RESIDENT_REACH,
        follow: root,
        followHeight: RESIDENT_AIM_HEIGHT,
        activate: () => {
          const cards = useWorldCardStore.getState();
          if (cards.card?.kind === 'resident' && cards.card.personId === personId) {
            cards.close();
            return true;
          }
          cards.show({
            kind: 'resident',
            personId,
            task: String(root.userData.task ?? ''),
            interactableId: id,
          });
          return true;
        },
      }),
    ];
  });
  return () => disposers.forEach((dispose) => dispose());
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();

/** A static farm model: its bounds give the aim sphere, once. */
function linkFarmModel(
  object: THREE.Object3D,
  id: string,
  prompt: 'windmillLesson' | 'henhouseInspection',
  activate: () => boolean
): () => void {
  object.updateWorldMatrix(true, true);
  _box.setFromObject(object);
  const centre = new THREE.Vector3();
  if (_box.isEmpty()) object.getWorldPosition(centre);
  else _box.getCenter(centre);
  const radius = _box.isEmpty() ? 1.5 : Math.max(1, Math.min(_box.getSize(_size).x, _size.z) / 2);
  return registerWorldInteractable({ id, prompt, centre, radius, reach: radius + 6, activate });
}

// A tap on the model and E at the crosshair must use the same lens.
// The coach, lift and driven cab have their own camera writers.
const canInspectHere = () =>
  !route42.riding && !galleryLift.moving && !useForkliftDriveStore.getState().drivenId;

export function startWindmillLesson(): boolean {
  const windmill = useWindmillLearningStore.getState();
  if (!windmill.ready) return false;
  if (useUIStore.getState().fpsMode)
    return (
      canInspectHere() && !useProcessInspectionStore.getState().active && windmill.start('walk')
    );
  openWorkspace();
  useProcessInspectionStore.getState().close();
  return windmill.start();
}

export function startHenhouseInspection(): boolean {
  const lessons = useProcessInspectionStore.getState();
  if (!lessons.available.henhouse) return false;
  if (useUIStore.getState().fpsMode) return canInspectHere() && lessons.start('henhouse', 'walk');
  openWorkspace();
  return lessons.start('henhouse');
}

const live = (link: Link | null) => link !== null && link.object.parent !== null;

export function linkSceneInteractables(scene: THREE.Object3D | null | undefined): void {
  if (!scene) return;
  if (live(links.personnel) && live(links.windmill) && live(links.henhouse)) return;
  if (--countdown > 0) return;
  countdown = PROBE_FRAMES;
  const relink = (
    key: keyof typeof links,
    name: string,
    attach: (object: THREE.Object3D) => () => void
  ) => {
    if (live(links[key])) return;
    links[key]?.dispose();
    links[key] = null;
    const object = scene.getObjectByName(name);
    if (object) links[key] = { object, dispose: attach(object) };
  };
  relink('personnel', 'world-personnel', linkResidents);
  relink('windmill', 'farm-windmill', (o) =>
    linkFarmModel(o, 'farm-windmill', 'windmillLesson', startWindmillLesson)
  );
  relink('henhouse', 'farm-henhouse', (o) =>
    linkFarmModel(o, 'farm-henhouse', 'henhouseInspection', startHenhouseInspection)
  );
}

/** Forget every scene target (the controller is leaving first person). */
export function unlinkSceneInteractables(): void {
  for (const key of Object.keys(links) as (keyof typeof links)[]) {
    links[key]?.dispose();
    links[key] = null;
  }
  countdown = 0;
  useWorldCardStore.getState().close();
}
