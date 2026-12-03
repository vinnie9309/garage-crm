import type { WorkOrder, WorkOrderAction, WorkOrderStatus } from '../api/types';

/** How an action's button looks, and where it sits: before the others (a step back), among them, or last (the main one). */
interface ActionStyle {
  place: 'back' | 'other' | 'main';
  color?: string;
  variant: 'filled' | 'default' | 'subtle';
}

/**
 * Only the look of each action. Which actions an order offers, and to whom, is the
 * API's to decide: every work order comes with the actions its reader may take.
 */
const STYLES: Record<WorkOrderAction, ActionStyle> = {
  backToOffer: { place: 'back', variant: 'subtle' },
  reopen: { place: 'back', variant: 'subtle' },
  cancel: { place: 'other', color: 'red', variant: 'subtle' },
  pause: { place: 'other', variant: 'default' },
  approve: { place: 'main', variant: 'filled' },
  resume: { place: 'main', variant: 'filled' },
  finish: { place: 'main', color: 'green', variant: 'filled' },
};

export interface FlowAction extends ActionStyle {
  action: WorkOrderAction;
}

/** The order's actions laid out as buttons: a step back, the other actions, and the main one (shown last). */
export function arrangeActions(actions: WorkOrderAction[]) {
  const all: FlowAction[] = actions.map((action) => ({ action, ...STYLES[action] }));
  return {
    back: all.find((a) => a.place === 'back'),
    others: all.filter((a) => a.place === 'other'),
    main: all.find((a) => a.place === 'main'),
  };
}

/** The status a badge shows: a paused repair shows as waiting. */
export const badgeStatus = (wo: Pick<WorkOrder, 'status' | 'waiting'>) => (wo.waiting ? 'waiting' : wo.status);

/** What the labour is called at this stage: planned in the offer, done once the repair is finished. */
export function workLabel(status: WorkOrderStatus) {
  const step = flowStep(status);
  if (step === 0) return 'workPlanned';
  return step >= 2 ? 'workDone' : 'work';
}

/** Offer → repair → invoice: how many steps are behind the order. Cancelled orders have none (-1). */
export function flowStep(status: WorkOrderStatus) {
  const steps: Record<WorkOrderStatus, number> = { draft: 0, in_progress: 1, done: 2, invoiced: 3, cancelled: -1 };
  return steps[status];
}
