import type { Role, WorkOrderStatus } from '../api/types';

/** A button that moves a work order to another status. */
export interface FlowAction {
  to: WorkOrderStatus;
  label: 'approve' | 'start' | 'pause' | 'resume' | 'markDone' | 'cancel';
  color?: string;
  variant: 'filled' | 'default' | 'subtle';
  roles: Role[];
}

const STAFF: Role[] = ['owner', 'advisor'];
const EVERYONE: Role[] = ['owner', 'advisor', 'mechanic'];
const cancel: FlowAction = { to: 'cancelled', label: 'cancel', color: 'red', variant: 'subtle', roles: STAFF };

/** The buttons for each status, main action last. Mirrors the API's state machine; the API has the final say. */
const ACTIONS: Record<WorkOrderStatus, FlowAction[]> = {
  draft: [cancel, { to: 'approved', label: 'approve', variant: 'filled', roles: STAFF }],
  approved: [cancel, { to: 'in_progress', label: 'start', variant: 'filled', roles: EVERYONE }],
  in_progress: [
    { to: 'waiting', label: 'pause', variant: 'default', roles: EVERYONE },
    { to: 'done', label: 'markDone', color: 'green', variant: 'filled', roles: EVERYONE },
  ],
  waiting: [{ to: 'in_progress', label: 'resume', variant: 'filled', roles: EVERYONE }],
  done: [],
  invoiced: [],
  cancelled: [],
};

/** What this role may do with an order in this status: the other actions, and the main one (shown last). */
export function actionsFor(status: WorkOrderStatus, role: Role) {
  const allowed = ACTIONS[status].filter((a) => a.roles.includes(role));
  return { others: allowed.slice(0, -1), main: allowed.at(-1) };
}

/** Lines and details can change until the work is done. */
export const isEditable = (status: WorkOrderStatus) => ['draft', 'approved', 'in_progress', 'waiting'].includes(status);

/** Offer → repair → invoice: how many steps are behind the order. Cancelled orders have none (-1). */
export function flowStep(status: WorkOrderStatus) {
  const steps: Record<WorkOrderStatus, number> = { draft: 0, approved: 1, in_progress: 1, waiting: 1, done: 2, invoiced: 3, cancelled: -1 };
  return steps[status];
}
