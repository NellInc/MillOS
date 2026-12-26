import type { AIDecisionDisposition } from '../../../types';
import { getSCADAService, peekSCADAService } from '../../../scada/SCADAService';
import { acknowledgeAlarmBellRows } from '../../../scada/alarmBell';
import {
  missingPartsForOrder,
  useBreakdownStore,
  type MaintenanceWorkOrder,
  type PartsInventory,
} from '../../../stores/breakdownStore';
import {
  isPlayerHold,
  selectChosenPace,
  selectPaceUnderPause,
  useGameSimulationStore,
} from '../../../stores/gameSimulationStore';
import { useMaterialFlowStore } from '../../../stores/materialFlowStore';
import {
  recordOperatorAction,
  useOperationsCampaignStore,
} from '../../../stores/operationsCampaignStore';
import { useProductionStore } from '../../../stores/productionStore';
import { useTruckScheduleStore } from '../../../stores/truckScheduleStore';
import { useWorkplaceStore, workplaceHoldsNow } from '../../../stores/workplaceStore';
import { workplaceStoreMessages } from '../../../stores/workplaceStore.messages';
import { workplaceReadiness } from '../../../simulation/bilateralWorkplace';
import { applyDecisionEffects } from '../../../utils/aiEngine';
import { usePartnerProposalStore } from '../../../stores/partnerProposalStore';
import { answerPartnerProposal } from '../../../systems/partnerProposalRuntime';
import {
  dispositionForOption,
  proposalOptionForDisposition,
  type ProposalDisposition,
} from '../../../simulation/partnerProposalDecision';
import { aiEngineMessages } from '../../../utils/aiEngine.messages';
import { translate } from '../../../i18n';
import type {
  AgentCommandEnvelope,
  AgentVerificationResult,
} from '../../contracts/commandContracts';
import type { AgentJsonValue } from '../../contracts/queryContracts';
import { parseSemanticUri } from '../../ontology/semanticUri.js';
import type { AgentCommandHandler, AgentCommandInspection } from '../../command/commandKernel';
import { HUMAN_OPERATOR_URI } from '../../command/authority';

export function createMillOSRuntimeCommandHandlers(): AgentCommandHandler[] {
  return [
    workplacePlanHandler(),
    activateOrderHandler(),
    acknowledgeIncidentHandler(),
    mitigateIncidentHandler(),
    respondToDecisionHandler(),
    requestRepairHandler(),
    requestRestartHandler(),
    holdBatchHandler(),
    releaseBatchHandler(),
    releaseDispatchHandler(),
    setSimulationSpeedHandler(),
    startFireDrillHandler(),
    acknowledgeAlarmHandler(),
    writeSetpointHandler(),
  ];
}

function workplacePlanHandler(): AgentCommandHandler {
  return {
    capabilityId: 'workplace.activate-plan',
    allowedDomains: ['experience'],
    inspect: (command, capture) => {
      const state = useWorkplaceStore.getState().workplace;
      const readiness = workplaceReadiness(state);
      return inspection(
        ['Run the exact agreed plan, with protected rest and funded obligations.'],
        ['Role inputs are synthetic or facilitated, never authenticated workplace consent.'],
        [
          check(
            'PRE.WORKPLACE.TARGET',
            command.targetUri === 'millos://simulation/local',
            'Local simulation only.'
          ),
          check(
            'PRE.WORKPLACE.REVISION',
            command.parameters.revision === state.revision,
            'Agreement terms must still be current.'
          ),
          check(
            'PRE.WORKPLACE.READY',
            readiness.allowed,
            readiness.reasons.join(' ') || 'Consent, understanding, objections and funding checked.'
          ),
          check(
            'PRE.WORKPLACE.GAME',
            state.mode === 'game',
            'Workshop and Pilot preparation have no plant control.'
          ),
          // D-096: the store refuses while the line awaits RESTART LINE
          // (restartLineFirst); say so here, not as a commit that throws. The
          // store's own copy, in the reader's language, as the player's Approve
          // button showed it when the refusal came from execute.
          check(
            'PRE.WORKPLACE.LINE_RESTARTED',
            state.mode !== 'game' || record(capture.domains.simulation).restartPending !== true,
            translate(workplaceStoreMessages, 'restartLineFirst')
          ),
        ],
        [
          check(
            'INV.SAFETY.EMERGENCY_DOMINANCE',
            record(capture.domains.simulation).emergencyActive !== true,
            'No new work during an emergency.'
          ),
        ]
      );
    },
    execute: (command) => {
      // Recheck here: preview is asynchronous and clocks/consent may change.
      if (useGameSimulationStore.getState().emergencyActive) {
        throw new Error('The safety stop holds this agreement.');
      }
      const result = useWorkplaceStore.getState().activate(Number(command.parameters.revision));
      if (!result.changed) throw new Error(result.reason || 'Agreement did not activate.');
      return { ...result };
    },
    verify: (_command, _before, after) => [
      verify(
        'VERIFY.WORKPLACE.ACTIVE',
        record(record(after.domains.experience).workplace).phase === 'active',
        'The agreed local plan is active.'
      ),
    ],
  };
}

function activateOrderHandler(): AgentCommandHandler {
  return {
    capabilityId: 'operations.activate-order',
    allowedDomains: ['campaign'],
    inspect: (command, capture) => {
      const id = localId(command.targetUri, 'order');
      const campaign = record(capture.domains.campaign);
      const order = arrayOfRecords(campaign.orders).find((candidate) => candidate.id === id);
      const simulation = record(capture.domains.simulation);
      return inspection(
        [
          'Make the target order active.',
          'Move any previous active order back to planned.',
          'Reset the execution recipe to planning.',
        ],
        ['Future production and dispatch consequences occur on later central ticks.'],
        [
          check('PRE.ORDER.EXISTS', Boolean(order), `Order ${id} must exist.`),
          check(
            'PRE.ORDER.ACTIVATABLE',
            Boolean(order && order.status !== 'fulfilled' && order.status !== 'cancelled'),
            'Order must be planned, active, or late.'
          ),
          check(
            'PRE.ORDER.TARGET_MATCH',
            command.parameters.orderUri === command.targetUri,
            'orderUri must equal targetUri.'
          ),
          // The store leaves the order in hand as it is (a loading truck keeps
          // its stage), so activating it again changed nothing yet verified.
          check(
            'PRE.ORDER.NOT_CURRENT',
            !(campaign.activeOrderId === id && record(campaign.execution).orderId === id),
            'Order is already the active order.'
          ),
          // The store holds the customer during a recovery challenge; the
          // projection lacks activeChallenge, so read the live store.
          check(
            'PRE.ORDER.NO_CHALLENGE',
            (() => {
              const run = useOperationsCampaignStore.getState().activeChallenge;
              return !run || run.orderId === id;
            })(),
            'Order switching is held until the recovery challenge ends.'
          ),
          // The player's own lock (workplaceHolds): a running season measures
          // the order in hand, and a handoff trial or a replay rests on it.
          check(
            'PRE.ORDER.NOT_HELD',
            workplaceHoldsNow().customer === null,
            'Order switching is held while the workplace measures the order in hand.'
          ),
        ],
        [
          check(
            'INV.SAFETY.EMERGENCY_DOMINANCE',
            simulation.emergencyActive !== true,
            'Order activation is held during an emergency.'
          ),
          check(
            'INV.RESOURCE.BOUNDED',
            // The logbook is not part of the projected campaign domain, so the
            // bound is read from the live store rather than an absent field.
            useOperationsCampaignStore.getState().logbook.length <= 160,
            'Campaign logbook remains within its 160-entry bound.'
          ),
        ]
      );
    },
    execute: (command) => {
      const orderId = localId(command.targetUri, 'order');
      const before = useOperationsCampaignStore.getState();
      before.activateOrder(orderId, commandActor(command));
      const after = useOperationsCampaignStore.getState();
      return {
        changed: before.activeOrderId !== after.activeOrderId,
        activeOrderId: after.activeOrderId,
      };
    },
    verify: (command, _before, after) => {
      const orderId = localId(command.targetUri, 'order');
      const campaign = record(after.domains.campaign);
      const orders = arrayOfRecords(campaign.orders);
      const selected = orders.find((order) => order.id === orderId);
      // The current order counts as active even when the tick has marked it
      // late; the store identifies it by activeOrderId.
      const active = orders.filter(
        (order) =>
          order.status === 'active' ||
          (order.status === 'late' && order.id === campaign.activeOrderId)
      );
      const execution = record(campaign.execution);
      return [
        verify(
          'VERIFY.ORDER.ACTIVE_ID',
          campaign.activeOrderId === orderId,
          'Active order ID matches the command target.'
        ),
        verify(
          'VERIFY.ORDER.SINGLE_ACTIVE',
          active.length === 1 && active[0]?.id === orderId,
          'Exactly one order is active.'
        ),
        verify(
          'VERIFY.ORDER.RECIPE',
          execution.orderId === orderId && execution.recipeId === record(selected?.recipe).id,
          'Execution recipe matches the selected order.'
        ),
      ];
    },
  };
}

function acknowledgeIncidentHandler(): AgentCommandHandler {
  return incidentHandler('incident.acknowledge', 'raised', (id, actor) =>
    useOperationsCampaignStore.getState().acknowledgeIncident(id, actor)
  );
}

function mitigateIncidentHandler(): AgentCommandHandler {
  return incidentHandler('incident.mitigate', 'unmitigated', (id, actor) =>
    useOperationsCampaignStore.getState().mitigateIncident(id, actor)
  );
}

function incidentHandler(
  capabilityId: 'incident.acknowledge' | 'incident.mitigate',
  requiredPhase: 'raised' | 'unmitigated',
  action: (incidentId: string, actor: 'operator' | 'agent') => void
): AgentCommandHandler {
  const finalPhase = capabilityId === 'incident.acknowledge' ? 'acknowledged' : 'mitigated';
  return {
    capabilityId,
    allowedDomains: ['campaign'],
    inspect: (command, capture) => {
      const id = localId(command.targetUri, 'incident');
      const incident = arrayOfRecords(record(capture.domains.campaign).incidents).find(
        (item) => item.id === id
      );
      // The store mitigates only a raised or acknowledged incident; one already
      // mitigated changed nothing yet verified as mitigated, spending a command.
      const phaseAllowed =
        requiredPhase === 'raised'
          ? incident?.phase === 'raised'
          : incident?.phase === 'raised' || incident?.phase === 'acknowledged';
      return inspection(
        [`Move incident ${id} to ${finalPhase}.`],
        capabilityId === 'incident.mitigate'
          ? [
              'Mitigation reduces the current simulated process effect; later ticks reveal the operational outcome.',
            ]
          : [],
        [
          check('PRE.INCIDENT.EXISTS', Boolean(incident), `Incident ${id} must exist.`),
          check(
            'PRE.INCIDENT.PHASE',
            Boolean(incident && phaseAllowed),
            `Incident must be ${requiredPhase}.`
          ),
          // The store refuses to mitigate a recovery challenge's incident
          // before it is acknowledged; say so here rather than as a failed
          // verification after a command that changed nothing.
          ...(capabilityId === 'incident.mitigate'
            ? [
                check(
                  'PRE.INCIDENT.CHALLENGE_ACKNOWLEDGED',
                  useOperationsCampaignStore.getState().activeChallenge?.incidentId !== id ||
                    incident?.phase === 'acknowledged',
                  'A recovery challenge incident must be acknowledged before mitigation.'
                ),
              ]
            : []),
        ],
        [
          check(
            'INV.TRUTH.MODE_LABEL',
            command.mode === capture.mode,
            'Command and capture modes agree.'
          ),
        ]
      );
    },
    execute: (command) => {
      const id = localId(command.targetUri, 'incident');
      const before = useOperationsCampaignStore
        .getState()
        .incidents.find((item) => item.id === id)?.phase;
      action(id, commandActor(command));
      const after = useOperationsCampaignStore
        .getState()
        .incidents.find((item) => item.id === id)?.phase;
      return { changed: before !== after, phase: after ?? null };
    },
    verify: (command, _before, after) => {
      const id = localId(command.targetUri, 'incident');
      const incident = arrayOfRecords(record(after.domains.campaign).incidents).find(
        (item) => item.id === id
      );
      return [
        verify(
          'VERIFY.INCIDENT.PHASE',
          incident?.phase === finalPhase,
          `Incident phase is ${finalPhase}.`
        ),
      ];
    },
  };
}

function respondToDecisionHandler(): AgentCommandHandler {
  return {
    capabilityId: 'ai.respond-to-decision',
    // The command writes its own production record only; a partner proposal's
    // answer then runs the owning store's action, declared as side effects:
    // a service (maintenance), a programme taken or forfeited (campaign), an
    // intake lot received or refused (material, campaign, logistics), an
    // incident met with a relief lorry, a filter or a recall (logistics,
    // maintenance, quality, material). A card's answer touches production only.
    allowedDomains: ['production', 'maintenance', 'campaign', 'material', 'quality', 'logistics'],
    inspect: (command, capture) => {
      const id = localId(command.targetUri, 'decision');
      const decision = arrayOfRecords(record(capture.domains.production).aiDecisions).find(
        (item) => item.id === id
      );
      return inspection(
        [`Record ${String(command.parameters.disposition)} for decision ${id}.`],
        ['Accepted recommendations use the existing production-domain effect interpreter.'],
        [
          check('PRE.DECISION.EXISTS', Boolean(decision), `Decision ${id} must exist.`),
          check(
            'PRE.DECISION.PENDING',
            decision?.status === 'pending',
            'Decision must still be pending.'
          ),
          // A partner proposal (plan 3.0) is answered with one of its options;
          // its window is its deferral, so it cannot be deferred.
          ...(decision?.type === 'proposal'
            ? [
                check(
                  'PRE.PROPOSAL.OPTION',
                  Array.isArray(decision.options) &&
                    proposalOptionForDisposition(
                      {
                        options: arrayOfRecords(decision.options).map((option) => ({
                          id: String(option.id),
                        })),
                        defaultOptionId: String(decision.action),
                      },
                      command.parameters.disposition as ProposalDisposition,
                      stringParameter(command, 'modifiedAction')
                    ) !== null,
                  "A proposal is answered accepted (the partner's choice), rejected (the other of two) or modified (modifiedAction names an option)."
                ),
              ]
            : []),
          // As in the panel: a card is deferred once, and the engine brings it back.
          ...(command.parameters.disposition === 'deferred' && decision?.type !== 'proposal'
            ? [
                check(
                  'PRE.DECISION.NOT_DEFERRED',
                  record(decision?.response).disposition !== 'deferred',
                  'A deferred decision is deferred once; accept or reject it.'
                ),
              ]
            : []),
          // Execute records nothing without the replacement (it never runs the
          // AI's original instead), so say so before Commit spends a command.
          ...(command.parameters.disposition === 'modified'
            ? [
                check(
                  'PRE.DECISION.MODIFIED_ACTION',
                  Boolean(stringParameter(command, 'modifiedAction')?.trim()),
                  'A modified response needs the replacement action.'
                ),
              ]
            : []),
        ],
        [
          check(
            'INV.TRUTH.MODE_LABEL',
            command.mode === capture.mode,
            'Decision response keeps the current truth label.'
          ),
        ]
      );
    },
    execute: (command) => {
      const id = localId(command.targetUri, 'decision');
      const store = useProductionStore.getState();
      const decision = store.aiDecisions.find((candidate) => candidate.id === id);
      const disposition = command.parameters.disposition as AIDecisionDisposition;
      if (!decision) {
        const proposal = usePartnerProposalStore
          .getState()
          .proposals.find((candidate) => candidate.id === id);
        if (!proposal) return json({ changed: false, reason: 'decision_not_found' });
        // 'automatic' is the engine's own disposition, never an answer.
        const optionId =
          disposition === 'automatic'
            ? null
            : proposalOptionForDisposition(
                proposal,
                disposition,
                stringParameter(command, 'modifiedAction')
              );
        if (!optionId) return json({ changed: false, reason: 'proposal_option_required' });
        const answered = answerPartnerProposal(id, optionId, commandActor(command));
        return json(
          answered
            ? { changed: true, disposition, optionId }
            : { changed: false, reason: 'proposal_not_open' }
        );
      }
      if (disposition === 'modified') {
        // Without the replacement action there is nothing to apply; running the
        // AI's original recommendation instead would be an unauthorised effect.
        const modifiedAction = stringParameter(command, 'modifiedAction');
        if (!modifiedAction?.trim()) {
          return json({ changed: false, reason: 'modified_action_required' });
        }
        // Record the replacement and close the decision without running the
        // original recommendation's machine effect: the operator replaced it.
        store.recordDecisionResponse(id, 'modified', {
          modifiedAction,
          note: stringParameter(command, 'note'),
        });
        useProductionStore
          .getState()
          .updateDecisionStatus(id, 'completed', translate(aiEngineMessages, 'completedModified'));
      } else if (disposition === 'accepted') {
        applyDecisionEffects(decision, 'accepted', { note: stringParameter(command, 'note') });
      } else {
        store.recordDecisionResponse(id, disposition, { note: stringParameter(command, 'note') });
      }
      return json({ changed: true, disposition });
    },
    verify: (command, _before, after, result) => {
      const id = localId(command.targetUri, 'decision');
      const decision = arrayOfRecords(record(after.domains.production).aiDecisions).find(
        (item) => item.id === id
      );
      // A proposal reads its answer back by option: "modified" naming the
      // other of two answers is recorded as "rejected", the same answer.
      const optionId = record(result).optionId;
      const disposition =
        decision?.type === 'proposal' && typeof optionId === 'string'
          ? dispositionForOption(
              {
                options: arrayOfRecords(decision.options).map((option) => ({
                  id: String(option.id),
                })),
                defaultOptionId: String(decision.action),
              },
              optionId
            )
          : command.parameters.disposition;
      return [
        verify(
          'VERIFY.DECISION.RESPONSE',
          record(decision?.response).disposition === disposition,
          'Decision response matches the command.'
        ),
      ];
    },
  };
}

function requestRepairHandler(): AgentCommandHandler {
  return {
    capabilityId: 'maintenance.request-repair',
    allowedDomains: ['maintenance'],
    inspect: (command, capture) => {
      const id = localId(command.targetUri, 'breakdown');
      const maintenance = record(capture.domains.maintenance);
      const breakdown = arrayOfRecords(maintenance.activeBreakdowns).find((item) => item.id === id);
      const workOrder = arrayOfRecords(maintenance.workOrders).find(
        (item) => item.breakdownId === id
      );
      const parts = record(maintenance.partsInventory);
      // Reservations bind: stock held for an older diagnosed order is not free
      // to this one, exactly as startRepair decides on execute.
      const missing = workOrder
        ? missingPartsForOrder(
            arrayOfRecords(maintenance.workOrders) as unknown as MaintenanceWorkOrder[],
            parts as unknown as PartsInventory,
            workOrder as unknown as MaintenanceWorkOrder
          )
        : [];
      return inspection(
        ['Consume the required simulated parts and move the work order to repairing.'],
        [
          'Repair completion and far-side restart remain separate commands and central-tick consequences.',
        ],
        [
          check('PRE.REPAIR.BREAKDOWN', Boolean(breakdown), `Breakdown ${id} must be active.`),
          check(
            'PRE.REPAIR.PHASE',
            workOrder?.phase === 'diagnosed' || workOrder?.phase === 'awaiting_parts',
            'Work order must be diagnosed or awaiting parts.'
          ),
          check(
            'PRE.REPAIR.PARTS',
            missing.length === 0,
            missing.length === 0
              ? 'Required parts are available.'
              : `Missing parts: ${missing.join(', ')}.`
          ),
        ],
        [
          check(
            'INV.SAFETY.MAINTENANCE_LOCKOUT',
            workOrder?.phase !== 'returned_to_service',
            'Returned equipment cannot re-enter repair through this command.'
          ),
        ]
      );
    },
    execute: (command) =>
      json(useBreakdownStore.getState().startRepair(localId(command.targetUri, 'breakdown'))),
    verify: (command, _before, after, result) => {
      const id = localId(command.targetUri, 'breakdown');
      const workOrder = arrayOfRecords(record(after.domains.maintenance).workOrders).find(
        (item) => item.breakdownId === id
      );
      return [
        verify(
          'VERIFY.REPAIR.STARTED',
          record(result).started === true && workOrder?.phase === 'repairing',
          'Repair result and work-order phase agree.'
        ),
      ];
    },
  };
}

function requestRestartHandler(): AgentCommandHandler {
  return {
    capabilityId: 'maintenance.request-restart',
    allowedDomains: ['maintenance'],
    inspect: (command, capture) => {
      const id = localId(command.targetUri, 'breakdown');
      const workOrder = arrayOfRecords(record(capture.domains.maintenance).workOrders).find(
        (item) => item.breakdownId === id
      );
      return inspection(
        ['Move the verified work order to restart_requested.'],
        [
          'The central tick owns far-side machine status restoration.',
          // D-096: the tick holds the restart during a stop and while the line
          // awaits RESTART LINE, which only a person presses.
          'The tick holds the restart during a stop, and while simulation.restartPending is true it waits for a person to press RESTART LINE.',
        ],
        [
          check(
            'PRE.RESTART.VERIFIED',
            workOrder?.phase === 'ready_to_restart',
            'Repair must be independently verified first.'
          ),
        ],
        [
          check(
            'INV.SAFETY.MAINTENANCE_LOCKOUT',
            workOrder?.phase === 'ready_to_restart',
            'Restart cannot bypass repair verification.'
          ),
        ]
      );
    },
    execute: (command) => {
      const breakdownId = localId(command.targetUri, 'breakdown');
      const changed = useBreakdownStore.getState().requestMachineRestart(breakdownId);
      if (changed) {
        const order = useBreakdownStore
          .getState()
          .workOrders.find((item) => item.breakdownId === breakdownId);
        if (order)
          recordOperatorAction(
            { kind: 'restart', machine: order.machineName },
            command.actorUri === HUMAN_OPERATOR_URI ? 'operator' : 'agent'
          );
      }
      return { changed };
    },
    verify: (command, _before, after) => {
      const id = localId(command.targetUri, 'breakdown');
      const workOrder = arrayOfRecords(record(after.domains.maintenance).workOrders).find(
        (item) => item.breakdownId === id
      );
      return [
        verify(
          'VERIFY.RESTART.REQUESTED',
          workOrder?.phase === 'restart_requested',
          'Work order is queued for controlled restart.'
        ),
      ];
    },
  };
}

function holdBatchHandler(): AgentCommandHandler {
  return batchDispositionHandler('quality.hold-batch', 'hold');
}

function releaseBatchHandler(): AgentCommandHandler {
  return batchDispositionHandler('quality.release-batch', 'released');
}

function batchDispositionHandler(
  capabilityId: 'quality.hold-batch' | 'quality.release-batch',
  disposition: 'hold' | 'released'
): AgentCommandHandler {
  return {
    capabilityId,
    allowedDomains: ['material', 'quality'],
    inspect: (command, capture) => {
      const id = localId(command.targetUri, 'batch');
      const batch = arrayOfRecords(record(capture.domains.material).productionBatches).find(
        (item) => item.id === id
      );
      const alerts = arrayOfRecords(record(capture.domains.quality).contaminationAlerts);
      // An open alert holds a batch it names, and one milled from a lot it
      // names (plan 1.9): the lot is released only with the alert.
      const batchLots = new Set(
        arrayOfRecords(batch?.sourceContributions).map((source) => source.lotId)
      );
      const contaminationBlocks = alerts.some(
        (alert) =>
          alert.resolved !== true &&
          ((Array.isArray(alert.batchIds) && alert.batchIds.includes(id)) ||
            (Array.isArray(alert.sourceLotIds) &&
              alert.sourceLotIds.some((lotId) => batchLots.has(lotId))))
      );
      const canChange =
        disposition === 'hold'
          ? batch?.disposition !== 'shipped' && batch?.disposition !== 'recalled'
          : batch?.disposition === 'hold' && !contaminationBlocks;
      return inspection(
        [`Set batch ${id} disposition to ${disposition}.`],
        disposition === 'released'
          ? ['Dispatch remains held until every current quality interlock passes.']
          : [],
        [
          check('PRE.BATCH.EXISTS', Boolean(batch), `Batch ${id} must exist.`),
          check(
            'PRE.BATCH.DISPOSITION',
            Boolean(batch && canChange),
            disposition === 'hold'
              ? 'Shipped or recalled product cannot be held.'
              : 'Only a non-contaminated hold may be released.'
          ),
          check(
            'PRE.BATCH.REASON',
            Boolean(stringParameter(command, 'reason')?.trim()),
            'A disposition reason is required.'
          ),
        ],
        [
          check(
            'INV.QUALITY.DISPATCH_RELEASE',
            batch?.disposition !== 'recalled',
            'A recall cannot be reversed by release.'
          ),
        ]
      );
    },
    execute: (command) => {
      const id = localId(command.targetUri, 'batch');
      const changedIds = useMaterialFlowStore
        .getState()
        .setBatchDisposition(
          [id],
          disposition,
          stringParameter(command, 'reason') ?? command.reason
        );
      return { changed: changedIds.includes(id), changedIds };
    },
    verify: (command, _before, after) => {
      const id = localId(command.targetUri, 'batch');
      const batch = arrayOfRecords(record(after.domains.material).productionBatches).find(
        (item) => item.id === id
      );
      return [
        verify(
          'VERIFY.BATCH.DISPOSITION',
          batch?.disposition === disposition,
          `Batch disposition is ${disposition}.`
        ),
      ];
    },
  };
}

function releaseDispatchHandler(): AgentCommandHandler {
  return {
    capabilityId: 'dispatch.release',
    allowedDomains: ['logistics'],
    inspect: (_command, capture) => {
      const logistics = record(capture.domains.logistics);
      const shipping = record(logistics.shipping);
      const quality = record(capture.domains.quality);
      return inspection(
        ['Set shipping transfer readiness for the current docked truck.'],
        ['The truck controller and central tick own physical loading and departure.'],
        [
          check(
            'PRE.DISPATCH.DOCKED',
            shipping.truckDocked === true,
            'A shipping truck must be docked.'
          ),
          check(
            'PRE.DISPATCH.QUALITY',
            quality.dispatchReleased === true,
            `Quality dispatch release is required; current reason: ${String(quality.dispatchHoldReason ?? 'none')}.`
          ),
          // The truck bay releases a servable truck itself; releasing it again
          // changed nothing yet verified.
          check(
            'PRE.DISPATCH.NOT_RELEASED',
            shipping.transferReady !== true,
            'Shipping transfer is already released.'
          ),
        ],
        [
          check(
            'INV.QUALITY.DISPATCH_RELEASE',
            quality.dispatchReleased === true,
            'Held or recalled material cannot dispatch.'
          ),
        ]
      );
    },
    execute: () => {
      const store = useTruckScheduleStore.getState();
      const before = store.truckSchedule.shipping.transferReady;
      store.setTruckTransferReady('shipping', true);
      const after = useTruckScheduleStore.getState().truckSchedule.shipping.transferReady;
      return { changed: before !== after, transferReady: after };
    },
    verify: (_command, _before, after) => [
      verify(
        'VERIFY.DISPATCH.TRANSFER_READY',
        record(record(after.domains.logistics).shipping).transferReady === true,
        'Shipping transfer is ready.'
      ),
    ],
  };
}

function setSimulationSpeedHandler(): AgentCommandHandler {
  return {
    capabilityId: 'simulation.set-speed',
    allowedDomains: ['simulation'],
    inspect: (command, capture) => {
      const sim = useGameSimulationStore.getState();
      // Every pause the player made or asked for ahead of time (isPlayerHold)
      // leaves a hold; an empty stack is a direct setState.
      const playerPaused =
        sim.gameSpeed === 0 &&
        (sim.clockHolds.length === 0 || sim.clockHolds.some((hold) => isPlayerHold(hold.holder)));
      const requestedSpeed = Number(command.parameters.speed);
      const unpausingPlayer =
        command.actorUri !== HUMAN_OPERATOR_URI && playerPaused && requestedSpeed > 0;
      return inspection(
        [`Set simulation speed to ${String(command.parameters.speed)}.`],
        ['Changing speed affects future ticks; it does not replay elapsed wall time.'],
        [
          check(
            'PRE.SPEED.FINITE',
            typeof command.parameters.speed === 'number' &&
              Number.isFinite(command.parameters.speed),
            'Speed must be finite.'
          ),
          check(
            'PRE.SPEED.PLAYER_PAUSE',
            !unpausingPlayer,
            'The player paused the simulation clock; an agent cannot unpause it.'
          ),
        ],
        [
          check(
            'INV.TRUTH.MODE_LABEL',
            capture.mode === 'simulation' || capture.mode === 'shadow',
            'Speed control is local to simulation or shadow mode.'
          ),
        ]
      );
    },
    execute: (command) => {
      // Under the shift handoff's hold a chosen pace waits as the resume pace,
      // as it does for the player's own pace control (selectChosenPace).
      const before = selectChosenPace(useGameSimulationStore.getState());
      const underBefore = selectPaceUnderPause(useGameSimulationStore.getState());
      useGameSimulationStore.getState().setGameSpeed(Number(command.parameters.speed));
      const after = selectChosenPace(useGameSimulationStore.getState());
      // A new running pace is a shift decision, as from the player's controls.
      if (after > 0 && after !== underBefore)
        recordOperatorAction(
          { kind: 'pace', gameSpeed: after },
          command.actorUri === HUMAN_OPERATOR_URI ? 'operator' : 'agent'
        );
      return { changed: before !== after, speed: after };
    },
    verify: (command, _before, after) => [
      verify(
        'VERIFY.SPEED.VALUE',
        record(after.domains.simulation).chosenPace === command.parameters.speed,
        'Simulation speed matches the request.'
      ),
    ],
  };
}

function startFireDrillHandler(): AgentCommandHandler {
  return {
    capabilityId: 'simulation.start-fire-drill',
    allowedDomains: ['simulation', 'production', 'safety'],
    inspect: (_command, capture) => {
      const simulation = record(capture.domains.simulation);
      return inspection(
        [
          'Activate the simulated fire-drill interlock and egress metrics.',
          'Stop simulated production and mobile equipment.',
          // D13: the drill's end releases the interlock, not the line. No
          // agent command restarts it; the operator's RESTART LINE does.
          'Leave production idle after the drill until an operator restarts the line.',
        ],
        ['Audio and animated movement are presentation consequences verified separately.'],
        [
          check(
            'PRE.DRILL.CLEAR',
            simulation.emergencyActive !== true && record(simulation.crisis).active !== true,
            'No emergency or crisis may already be active.'
          ),
        ],
        [
          check(
            'INV.SAFETY.EMERGENCY_DOMINANCE',
            simulation.emergencyActive !== true,
            'The drill cannot override an active emergency.'
          ),
        ]
      );
    },
    execute: (command) => {
      const before = useGameSimulationStore.getState().emergencyDrillMode;
      const totalZones = command.parameters.totalZones;
      useGameSimulationStore
        .getState()
        .startEmergencyDrill(
          typeof totalZones === 'number' && Number.isFinite(totalZones) ? totalZones : undefined
        );
      const changed = before !== useGameSimulationStore.getState().emergencyDrillMode;
      // A drill started is a decision in the shift review, credited to whoever
      // issued the command, as a setpoint write is.
      if (changed)
        recordOperatorAction(
          { kind: 'drillStarted' },
          command.actorUri === HUMAN_OPERATOR_URI ? 'operator' : 'agent'
        );
      return { changed };
    },
    verify: (_command, _before, after) => {
      const simulation = record(after.domains.simulation);
      return [
        verify(
          'VERIFY.DRILL.ACTIVE',
          simulation.emergencyDrillMode === true,
          'Fire drill mode is active.'
        ),
        verify(
          'VERIFY.DRILL.METRICS',
          record(simulation.drillMetrics).active === true,
          'Drill metrics are active.'
        ),
      ];
    },
  };
}

function acknowledgeAlarmHandler(): AgentCommandHandler {
  return {
    capabilityId: 'scada.acknowledge-alarm',
    allowedDomains: ['scada'],
    inspect: (command) => {
      const alarmId = localId(command.targetUri, 'alarm');
      const service = peekSCADAService();
      const alarm = service?.getActiveAlarms().find((candidate) => candidate.id === alarmId);
      return inspection(
        [`Acknowledge alarm ${alarmId} without clearing its process condition.`],
        [],
        [
          check(
            'PRE.SCADA.CONNECTED',
            service?.getState().connected === true,
            'SCADA simulation service must be connected.'
          ),
          check('PRE.ALARM.ACTIVE', Boolean(alarm), 'Alarm must be active.'),
          check(
            'PRE.ALARM.UNACKNOWLEDGED',
            alarm?.acknowledgedAt === undefined,
            'Alarm must be unacknowledged.'
          ),
        ],
        [
          check(
            'INV.TRUTH.MODE_LABEL',
            service?.getState().mode === 'simulation',
            'Agent acknowledgement is restricted to the SimulationAdapter.'
          ),
        ]
      );
    },
    execute: (command) => {
      const alarmId = localId(command.targetUri, 'alarm');
      const changed = getSCADAService().acknowledgeAlarm(
        alarmId,
        command.actorUri,
        stringParameter(command, 'note') ?? command.reason
      );
      // A returned alarm is archived by this, which the bell bridge cannot see.
      if (changed) acknowledgeAlarmBellRows([alarmId]);
      return { changed };
    },
    verify: (command, _before, _after, result) => {
      // An alarm that had already returned to normal is archived by the
      // acknowledgement and leaves the active set, so accept either the
      // active-alarm record or the acknowledge() result itself.
      const alarm = peekSCADAService()
        ?.getActiveAlarms()
        .find((candidate) => candidate.id === localId(command.targetUri, 'alarm'));
      const acknowledged =
        alarm?.acknowledgedAt !== undefined ||
        (alarm === undefined && record(result).changed === true);
      return [
        verify('VERIFY.ALARM.ACKNOWLEDGED', acknowledged, 'Alarm acknowledgement is recorded.'),
      ];
    },
  };
}

function writeSetpointHandler(): AgentCommandHandler {
  return {
    capabilityId: 'scada.write-setpoint',
    allowedDomains: ['scada'],
    inspect: (command) => {
      const tagId = localId(command.targetUri, 'tag');
      const service = peekSCADAService();
      const tag = service?.getTagDefinition(tagId);
      const state = service?.getState();
      return inspection(
        [`Write ${String(command.parameters.value)} to simulated tag ${tagId} and read it back.`],
        [
          'Live, hybrid, disconnected, and unverified external adapters are intentionally excluded.',
        ],
        [
          check(
            'PRE.SCADA.CONNECTED',
            state?.connected === true,
            'SCADA service must be connected.'
          ),
          check(
            'PRE.SCADA.SIMULATION',
            state?.mode === 'simulation',
            'Only SimulationAdapter writes are authorized.'
          ),
          check(
            'PRE.TAG.WRITABLE',
            Boolean(tag && tag.accessMode !== 'READ'),
            'Tag must exist and be writable.'
          ),
          check(
            'PRE.TAG.RANGE',
            Boolean(
              tag &&
              typeof command.parameters.value === 'number' &&
              Number.isFinite(command.parameters.value) &&
              command.parameters.value >= tag.engLow &&
              command.parameters.value <= tag.engHigh
            ),
            'Value must lie within the tag engineering range.'
          ),
        ],
        [
          check(
            'INV.AUTHORITY.DEFAULT_DENY',
            command.mode !== 'live-external',
            'Live external command mode remains denied.'
          ),
          check(
            'INV.TRUTH.MODE_LABEL',
            state?.mode === 'simulation',
            'Setpoint truth label remains simulated.'
          ),
        ]
      );
    },
    execute: async (command) => {
      const tagId = localId(command.targetUri, 'tag');
      // Only the agent driver holds this grant today; a command the human
      // operator issues is still logged as the operator's decision.
      const changed = await getSCADAService().writeSetpoint(
        tagId,
        Number(command.parameters.value),
        command.actorUri === HUMAN_OPERATOR_URI ? 'operator' : 'agent'
      );
      const readback = getSCADAService().getValue(tagId)?.value ?? null;
      return { changed, readback: json(readback) };
    },
    verify: (command, _before, _after, result) => [
      verify(
        'VERIFY.SCADA.SETPOINT_READBACK',
        record(result).changed === true &&
          typeof record(result).readback === 'number' &&
          Number.isFinite(record(result).readback) &&
          typeof command.parameters.value === 'number' &&
          Math.abs(Number(record(result).readback) - command.parameters.value) <= 1e-6,
        'SimulationAdapter readback matches the requested setpoint.'
      ),
    ],
  };
}

function inspection(
  effects: string[],
  uncertainties: string[],
  preconditions: AgentCommandInspection['preconditions'],
  invariants: AgentCommandInspection['invariants']
): AgentCommandInspection {
  return { effects, uncertainties, preconditions, invariants };
}

function check(id: string, satisfied: boolean, detail: string) {
  return { id, satisfied, detail };
}

function verify(id: string, passed: boolean, detail: string): AgentVerificationResult {
  return { id, passed, detail };
}

/**
 * Who the record names: the human operator's command is the player's own, any
 * other actor's the agent's. The kernel refuses a draft whose actor does not
 * own its grant, so the window handle cannot name the person (D-077).
 */
function commandActor(command: AgentCommandEnvelope): 'operator' | 'agent' {
  return command.actorUri === HUMAN_OPERATOR_URI ? 'operator' : 'agent';
}

function localId(uri: string, expectedKind: string): string {
  const parsed = parseSemanticUri(uri);
  if (parsed.kind !== expectedKind)
    throw new Error(`Expected ${expectedKind} URI, received ${parsed.kind}.`);
  return parsed.localId;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function arrayOfRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function stringParameter(command: AgentCommandEnvelope, name: string): string | undefined {
  const value = command.parameters[name];
  return typeof value === 'string' ? value : undefined;
}

function json(value: unknown): AgentJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as AgentJsonValue;
}
