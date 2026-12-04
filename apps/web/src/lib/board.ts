import type { Page, WorkOrderListItem, WorkOrderStatus } from '../api/types';

type Pages = Partial<Record<WorkOrderStatus, Page<WorkOrderListItem>>>;

/** True if the job's number, plate, make, model or complaint contains `needle` (already lower-case). */
export function matchesSearch(wo: WorkOrderListItem, needle: string) {
  if (!needle) return true;
  const fields = [String(wo.number), wo.vehicle.plate, wo.vehicle.make, wo.vehicle.model, wo.complaint];
  return fields.some((s) => s?.toLowerCase().includes(needle));
}

/** The jobs in these statuses that match the search, newest first. */
export function boardRows(pages: Pages, statuses: WorkOrderStatus[], search: string) {
  const needle = search.trim().toLowerCase();
  return statuses
    .flatMap((status) => pages[status]?.items ?? [])
    .filter((wo) => matchesSearch(wo, needle))
    .sort((a, b) => b.number - a.number);
}

/** True once every status has loaded and none has a job: the shop has no open work orders. */
export function noJobs(pages: Pages, statuses: WorkOrderStatus[]) {
  return statuses.every((s) => pages[s]?.items.length === 0);
}

/** A tab's count: "…" while loading, and "100+" when there are more than one page holds. */
export function countLabel(page: Page<unknown> | undefined) {
  if (!page) return '…';
  return `${page.items.length}${page.nextCursor ? '+' : ''}`;
}

/** All jobs across the statuses, or "…" until every status has loaded. */
export function totalLabel(pages: Pages, statuses: WorkOrderStatus[]) {
  const loaded = statuses.map((s) => pages[s]);
  if (loaded.some((p) => !p)) return '…';
  return String(loaded.reduce((sum, p) => sum + p!.items.length, 0));
}
