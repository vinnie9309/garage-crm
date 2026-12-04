/** Shapes of the API's responses. Money is always integer cents; dates are ISO strings. */

export type Role = 'owner' | 'advisor' | 'mechanic';
export type WorkOrderStatus = 'draft' | 'in_progress' | 'done' | 'invoiced' | 'cancelled';
/** What can be done with a work order; the API says which ones each order offers its reader. */
export type WorkOrderAction = 'approve' | 'pause' | 'resume' | 'finish' | 'backToOffer' | 'reopen' | 'cancel';
export type InvoiceStatus = 'issued' | 'paid' | 'void';
export type AppointmentStatus = 'booked' | 'cancelled' | 'done';
export type PartOrderStatus = 'needed' | 'ordered' | 'received';
export type PaymentMethod = 'cash' | 'card' | 'transfer';

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  active: boolean;
  /** Deleted people stay in the list only so past work can show their names. */
  deleted: boolean;
  createdAt: string;
  /** The operator of CaRM (ADMIN_EMAILS on the API): approves new shops. */
  isAdmin?: boolean;
}

/** An approved shop as the operator sees it: usage counts only, never the shop's own data. */
export interface AdminShop {
  shopId: string;
  shopName: string;
  vatNumber: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  createdAt: string;
  suspended: boolean;
  /** The last login or session refresh by anyone in the shop; null if nobody has logged in. */
  lastActive: string | null;
  people: number;
  workOrders30d: number;
  /** The operator's own shop, which can't be suspended. */
  own: boolean;
}

/** A shop that signed up and waits for the operator's approval. */
export interface PendingSignup {
  shopId: string;
  shopName: string;
  vatNumber: string | null;
  ownerName: string;
  ownerEmail: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  type: 'person' | 'company';
  name: string;
  phone: string | null;
  email: string | null;
  vatNumber: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDetail extends Customer {
  vehicles: { id: string; plate: string | null; make: string; model: string | null; year: number | null }[];
}

export interface Vehicle {
  id: string;
  customerId: string;
  plate: string | null;
  vin: string | null;
  make: string;
  model: string | null;
  year: number | null;
  engine: string | null;
  mileageKm: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleDetail extends Vehicle {
  customer: { id: string; name: string; phone: string | null; email: string | null };
}

export interface VehicleHistoryItem {
  id: string;
  number: number;
  status: WorkOrderStatus;
  complaint: string;
  diagnosis: string | null;
  mileageInKm: number | null;
  openedAt: string;
  completedAt: string | null;
}

export interface WorkOrder {
  id: string;
  number: number;
  status: WorkOrderStatus;
  vehicleId: string;
  complaint: string;
  diagnosis: string | null;
  mileageInKm: number | null;
  advisorId: string | null;
  openedAt: string;
  completedAt: string | null;
  /** The total with VAT the customer approved; null until approved. */
  approvedTotalCents: number | null;
  /** A repair paused while it waits for something (a part, the customer's answer). */
  waiting: boolean;
  /** What a paused repair waits for; only set while it waits. */
  waitingReason: string | null;
  /** The actions the current user may take now, decided by the API. */
  actions: WorkOrderAction[];
  /** Whether details and lines can still change (until the work is done). */
  editable: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkOrderListItem extends WorkOrder {
  vehicle: { id: string; plate: string | null; make: string; model: string | null };
}

export interface LaborLine {
  id: string;
  mechanicId: string | null;
  description: string;
  hours: number;
  rateCents: number;
  vatBp: number;
}

/** A catalogue part (partId set) or one typed in with its own name and price. */
export interface PartLine {
  id: string;
  partId: string | null;
  sku: string | null;
  name: string;
  qty: number;
  unitPriceCents: number;
  vatBp: number;
  orderStatus: PartOrderStatus;
  supplierName: string | null;
  /** YYYY-MM-DD */
  expectedOn: string | null;
}

/** A part still to order or on its way: for a car (with its work order), or for the shop itself (both null). */
export type PartOrder = Pick<PartLine, 'id' | 'partId' | 'sku' | 'name' | 'qty' | 'orderStatus' | 'supplierName' | 'expectedOn'> & {
  workOrder: { id: string; number: number } | null;
  vehicle: { plate: string | null; make: string; model: string | null } | null;
};

export interface WorkOrderDetail extends WorkOrder {
  vehicle: { id: string; plate: string | null; make: string; model: string | null; customerId: string };
  customer: { name: string; phone: string | null };
  shop: { name: string; vatNumber: string | null };
  laborLines: LaborLine[];
  partLines: PartLine[];
}

/** The user's shop and its settings. */
export interface Shop {
  name: string;
  vatNumber: string | null;
  /** Off for most shops, which buy parts for each job. */
  keepsStock: boolean;
}

/** A part to suggest while its name is typed on a work order. */
export interface PartSuggestion {
  name: string;
  sku: string | null;
  priceCents: number;
}

export interface Part {
  id: string;
  sku: string;
  name: string;
  supplierId: string | null;
  costCents: number;
  priceCents: number;
  qtyOnHand: number;
  reorderLevel: number;
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id: string;
  number: number;
  status: InvoiceStatus;
  workOrderId: string;
  issuedAt: string;
  subtotalCents: number;
  vatCents: number;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceDetail extends Invoice {
  seller: { name: string; vatNumber: string | null };
  buyer: { id: string; name: string; vatNumber: string | null };
  vehicle: { id: string; plate: string | null; make: string; model: string | null; vin: string | null };
  workOrderNumber: number;
  lines: {
    kind: 'labor' | 'part';
    description: string;
    qty: number;
    unitPriceCents: number;
    netCents: number;
    vatBp: number;
    vatCents: number;
  }[];
  payments: { id: string; amountCents: number; method: PaymentMethod; paidAt: string }[];
}

export interface Appointment {
  id: string;
  vehicleId: string;
  mechanicId: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentListItem extends Appointment {
  vehicle: { id: string; plate: string | null; make: string; model: string | null };
}
