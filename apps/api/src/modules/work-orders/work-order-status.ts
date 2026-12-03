import type { UserRole, WorkOrderStatus } from '../../db/types';

/**
 * The work order lifecycle:
 *
 *   draft ⇄ in_progress ⇄ done → invoiced
 *     ↘         ↘
 *     cancelled  cancelled
 *
 * Approving the offer starts the repair. A repair can be paused while it waits
 * for something (the `waiting` flag); it stays in progress. Each step can be taken
 * back by one, to fix a mistake: an approval is withdrawn, a done order reopened
 * (its parts go back into stock).
 *
 * `invoiced` is only reached by issuing an invoice, and voiding that invoice
 * puts the order back to `done`; neither is an action here.
 *
 * This is the only place these rules live: each work order is sent with the
 * actions its reader may take, and the web app shows exactly those buttons.
 */
export const ACTIONS = ['approve', 'pause', 'resume', 'finish', 'backToOffer', 'reopen', 'cancel'] as const;
export type WorkOrderAction = (typeof ACTIONS)[number];

/** Mechanics may pause, resume and finish the jobs they work on; everything else is for the front desk. */
const MECHANIC_ACTIONS: readonly WorkOrderAction[] = ['pause', 'resume', 'finish'];

/** What can be done with an order in this state, by anyone. */
function actionsIn({ status, waiting }: { status: WorkOrderStatus; waiting: boolean }): WorkOrderAction[] {
  switch (status) {
    case 'draft':
      return ['approve', 'cancel'];
    case 'in_progress':
      return waiting ? ['resume'] : ['pause', 'finish', 'backToOffer', 'cancel'];
    case 'done':
      return ['reopen'];
    default:
      return [];
  }
}

/** What this role may do with the order now. */
export function allowedActions(order: { status: WorkOrderStatus; waiting: boolean }, role: UserRole) {
  return actionsIn(order).filter((a) => role !== 'mechanic' || MECHANIC_ACTIONS.includes(a));
}

/** Why an action can't be taken: not possible in this state (409), or not for this role (403). Null if it can. */
export function refusal(order: { status: WorkOrderStatus; waiting: boolean }, role: UserRole, action: WorkOrderAction) {
  if (!actionsIn(order).includes(action)) return 'state' as const;
  if (!allowedActions(order, role).includes(action)) return 'role' as const;
  return null;
}

/** The status an action leads to. Pausing and resuming keep the order in progress. */
export const STATUS_AFTER: Record<WorkOrderAction, WorkOrderStatus> = {
  approve: 'in_progress',
  pause: 'in_progress',
  resume: 'in_progress',
  finish: 'done',
  backToOffer: 'draft',
  reopen: 'in_progress',
  cancel: 'cancelled',
};

/** Header fields and lines can change until the work is done. */
export const isEditable = (status: WorkOrderStatus) => status === 'draft' || status === 'in_progress';
