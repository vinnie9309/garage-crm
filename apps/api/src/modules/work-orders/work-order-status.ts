import type { UserRole, WorkOrderStatus } from '../../db/types';

/**
 * The work order lifecycle:
 *
 *   draft → approved → in_progress → done → invoiced
 *     ↘        ↘          ↓↑
 *     cancelled  cancelled  waiting
 *
 * `waiting` pauses the repair (for a part, or the customer's answer).
 *
 * `invoiced` is only reached by issuing an invoice, and voiding that invoice
 * puts the order back to `done`; neither goes through the transition endpoint.
 */
const NEXT: Record<WorkOrderStatus, readonly WorkOrderStatus[]> = {
  draft: ['approved', 'cancelled'],
  approved: ['in_progress', 'cancelled'],
  in_progress: ['waiting', 'done'],
  waiting: ['in_progress'],
  done: ['invoiced'],
  invoiced: [],
  cancelled: [],
};

/** Statuses a client can request through the transition endpoint. */
export const REQUESTABLE = ['approved', 'in_progress', 'waiting', 'done', 'cancelled'] as const;

/** Mechanics may start, pause and finish the jobs they work on; everything else is for the front desk. */
const MECHANIC_MAY_SET: readonly WorkOrderStatus[] = ['in_progress', 'waiting', 'done'];

/** Header fields and lines can change until the work is done. */
const EDITABLE: readonly WorkOrderStatus[] = ['draft', 'approved', 'in_progress', 'waiting'];

export const canTransition = (from: WorkOrderStatus, to: WorkOrderStatus) => NEXT[from].includes(to);
export const roleMaySet = (role: UserRole, to: WorkOrderStatus) => role !== 'mechanic' || MECHANIC_MAY_SET.includes(to);
export const isEditable = (status: WorkOrderStatus) => EDITABLE.includes(status);
