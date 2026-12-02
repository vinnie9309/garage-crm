/**
 * Generates one shop's worth of realistic sample data, in Bulgarian. Used by
 * the seed script (fixed random seed) and by private demo shops.
 *
 * Generated data keeps the same invariants the app enforces:
 * - parts.qty_on_hand = SUM(stock_movements.qty_delta), never negative
 * - invoice numbers are 1..n per shop with no gaps, in issue order
 * - a mechanic never has overlapping appointments
 */
import { randomUUID } from 'node:crypto';
import type { Insertable, Kysely, Transaction } from 'kysely';
import type { DB, PaymentMethod, UserRole, WorkOrderStatus } from '../db/types';

const VAT_BP = 2000; // 20% VAT, in basis points
const LABOR_RATE_CENTS = 6000; // €60 per hour
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// Tables in foreign-key order.
export const TABLES = [
  'shops', 'users', 'customers', 'vehicles', 'suppliers', 'parts', 'work_orders',
  'labor_lines', 'part_lines', 'stock_movements', 'invoice_counters', 'invoices',
  'payments', 'appointments', 'shop_part_orders',
] as const;
type SampleTable = (typeof TABLES)[number];
export type Rows = { [T in SampleTable]: Insertable<DB[T]>[] };

export const emptyRows = () => Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Rows;

// Price ranges are cost in cents; selling price is cost + 40%.
const PART_KINDS = {
  oil: { name: 'Двигателно масло 5W-30 1 л', cost: [600, 1200] },
  oilFilter: { name: 'Маслен филтър', cost: [400, 1200] },
  airFilter: { name: 'Въздушен филтър', cost: [800, 2000] },
  cabinFilter: { name: 'Филтър купе', cost: [700, 1800] },
  fuelFilter: { name: 'Горивен филтър', cost: [1000, 3000] },
  padsFront: { name: 'Предни накладки', cost: [2500, 6000] },
  padsRear: { name: 'Задни накладки', cost: [2000, 5000] },
  discFront: { name: 'Преден спирачен диск', cost: [3000, 8000] },
  sparkPlug: { name: 'Запалителна свещ', cost: [500, 1500] },
  glowPlug: { name: 'Подгревна свещ', cost: [1000, 2500] },
  battery: { name: 'Акумулатор 70 Ah', cost: [8000, 15000] },
  timingKit: { name: 'Комплект ангренаж', cost: [8000, 20000] },
  waterPump: { name: 'Водна помпа', cost: [4000, 12000] },
  coolant: { name: 'Антифриз 1 л', cost: [400, 900] },
  wheelBearing: { name: 'Колесен лагер', cost: [3000, 8000] },
  clutchKit: { name: 'Комплект съединител', cost: [15000, 35000] },
  shock: { name: 'Преден амортисьор', cost: [4000, 10000] },
  bulbH7: { name: 'Крушка H7', cost: [300, 1200] },
  wiper: { name: 'Перо за чистачка', cost: [800, 2500] },
  vBelt: { name: 'Пистов ремък', cost: [1500, 4000] },
} satisfies Record<string, { name: string; cost: [number, number] }>;
type PartKind = keyof typeof PART_KINDS;
const BRANDS = ['Bosch', 'Febi', 'TRW'];

const JOBS: { complaint: string; labor: string; hoursX100: number; parts: [PartKind, number][] }[] = [
  { complaint: 'Годишно обслужване', labor: 'Смяна на масло и филтри', hoursX100: 100, parts: [['oil', 5], ['oilFilter', 1], ['airFilter', 1], ['cabinFilter', 1]] },
  { complaint: 'Скърцат предните спирачки', labor: 'Смяна на предни накладки и дискове', hoursX100: 200, parts: [['padsFront', 1], ['discFront', 2]] },
  { complaint: 'Износени задни спирачки', labor: 'Смяна на задни накладки', hoursX100: 100, parts: [['padsRear', 1]] },
  { complaint: 'Свети лампа „Check engine“', labor: 'Диагностика и смяна на запалителни свещи', hoursX100: 120, parts: [['sparkPlug', 4]] },
  { complaint: 'Колата не пали сутрин', labor: 'Проверка и смяна на акумулатор', hoursX100: 50, parts: [['battery', 1]] },
  { complaint: 'Наближава смяна на ангренажа', labor: 'Смяна на ангренажен комплект и водна помпа', hoursX100: 400, parts: [['timingKit', 1], ['waterPump', 1], ['coolant', 5]] },
  { complaint: 'Бучене от предно колело', labor: 'Смяна на преден колесен лагер', hoursX100: 150, parts: [['wheelBearing', 1]] },
  { complaint: 'Съединителят буксува', labor: 'Смяна на комплект съединител', hoursX100: 500, parts: [['clutchKit', 1]] },
  { complaint: 'Колата подскача на неравности', labor: 'Смяна на предни амортисьори', hoursX100: 250, parts: [['shock', 2]] },
  { complaint: 'Не свети фар', labor: 'Смяна на крушка на фар', hoursX100: 30, parts: [['bulbH7', 1]] },
  { complaint: 'Трудно палене на студено', labor: 'Смяна на подгревни свещи', hoursX100: 150, parts: [['glowPlug', 4]] },
  { complaint: 'Свирене от двигателя', labor: 'Смяна на пистов ремък', hoursX100: 80, parts: [['vBelt', 1]] },
  { complaint: 'Загуба на мощност при ускорение', labor: 'Смяна на горивен филтър', hoursX100: 70, parts: [['fuelFilter', 1]] },
  { complaint: 'Климатикът не охлажда', labor: 'Обслужване и зареждане на климатик', hoursX100: 100, parts: [] },
  { complaint: 'Чистачките размазват', labor: 'Смяна на чистачки', hoursX100: 20, parts: [['wiper', 2]] },
];

const CARS: [string, string, string][] = [
  ['Volkswagen', 'Golf', '1.6 TDI'], ['Volkswagen', 'Passat', '2.0 TDI'], ['Opel', 'Astra', '1.4'],
  ['BMW', '320d', '2.0d'], ['Audi', 'A4', '2.0 TDI'], ['Toyota', 'Corolla', '1.8 Hybrid'],
  ['Toyota', 'Yaris', '1.5'], ['Skoda', 'Octavia', '1.6 TDI'], ['Ford', 'Focus', '1.0 EcoBoost'],
  ['Renault', 'Clio', '1.5 dCi'], ['Mercedes-Benz', 'C 220', '2.2 CDI'], ['Peugeot', '308', '1.6 HDi'],
  ['Dacia', 'Duster', '1.5 dCi'],
];

// Surnames are given in the male form; the female form adds "а".
const MALE_NAMES = ['Георги', 'Иван', 'Димитър', 'Николай', 'Петър', 'Христо', 'Стоян', 'Александър', 'Мартин', 'Васил', 'Тодор', 'Стефан', 'Калоян', 'Борис', 'Емил'];
const FEMALE_NAMES = ['Мария', 'Елена', 'Иванка', 'Десислава', 'Гергана', 'Петя', 'Николета', 'Цветелина', 'Радост', 'Виктория', 'Йорданка', 'Силвия', 'Теодора'];
const SURNAMES = ['Иванов', 'Георгиев', 'Димитров', 'Петров', 'Николов', 'Христов', 'Стоянов', 'Тодоров', 'Йорданов', 'Колев', 'Ангелов', 'Василев', 'Маринов', 'Попов', 'Илиев', 'Костов'];
const COMPANY_STEMS = ['Строй', 'Транс', 'Агро', 'Мега', 'Вега', 'Еко', 'Нова', 'Балкан', 'Витоша', 'Дунав'];
const COMPANY_ENDS = ['комерс', 'логистик', 'трейд', 'инвест', 'билд', 'тех'];
const COMPANY_FORMS = ['ООД', 'ЕООД', 'АД'];
const SHOP_SUPPLIES: [name: string, qty: number][] = [
  ['Моторно масло 5W-30, 20 л', 2],
  ['Спирачна течност DOT 4, 1 л', 6],
  ['Почистващ препарат за спирачки', 12],
  ['Ръкавици нитрилни, кутия', 4],
];
const WAITING_REASONS = ['Чака части от доставчика', 'Чака отговор от клиента за допълнителния ремонт', 'Чака части'];
const SUPPLIERS = ['Авточасти Север ООД', 'Ауто Партс Юг ЕООД', 'Резервни части Център ООД'];
const NOTES = [
  'Клиентът ще остави колата сутринта.',
  'Да се обадим преди да започнем работа.',
  'Клиентът носи собствени части.',
  'Иска оферта преди ремонта.',
  'Ще чака в сервиза.',
  'Да се провери и налягането в гумите.',
];

const LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'sht', ъ: 'a', ь: 'y', ю: 'yu', я: 'ya',
};
const toLatin = (s: string) => [...s.toLowerCase()].map((c) => LATIN[c] ?? c).join('');

/** Random helpers over a source of numbers in [0, 1). */
export class Random {
  constructor(private readonly next: () => number = Math.random, private readonly seeded = false) {}

  /** A repeatable sequence (mulberry32), for the seed script. */
  static seeded(seed: number) {
    let a = seed >>> 0;
    return new Random(() => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }, true);
  }

  int(min: number, max: number) {
    return min + Math.floor(this.next() * (max - min + 1));
  }
  pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length - 1)];
  }
  /** n distinct items. */
  pickMany<T>(items: readonly T[], n: number): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  }
  chance(probability: number) {
    return this.next() < probability;
  }
  weighted<T>(entries: [T, number][]): T {
    let r = this.next() * entries.reduce((sum, [, w]) => sum + w, 0);
    for (const [value, weight] of entries) if ((r -= weight) < 0) return value;
    return entries[entries.length - 1][0];
  }
  chars(alphabet: string, length: number) {
    return Array.from({ length }, () => alphabet[this.int(0, alphabet.length - 1)]).join('');
  }
  uuid() {
    if (!this.seeded) return randomUUID();
    const hex = this.chars('0123456789abcdef', 32).split('');
    hex[12] = '4';
    hex[16] = '89ab'[this.int(0, 3)];
    const h = hex.join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
}

export interface ShopSpec {
  name: string;
  /** Staff emails are role@<emailDomain>, e.g. owner@lozenets.test. */
  emailDomain: string;
  passwordHash: string;
  counts: { customers: number; vehicles: number; workOrders: number };
  /** How far back the job history goes. */
  historyDays: number;
  isDemo?: boolean;
}

/** Adds one shop's rows to `rows`. Returns the shop's id and its owner's id. */
export function generateShop(rows: Rows, spec: ShopSpec, rnd: Random, now: number) {
  const int = (min: number, max: number) => rnd.int(min, max);
  const pick = <T>(items: readonly T[]) => rnd.pick(items);
  const chance = (probability: number) => rnd.chance(probability);
  const uuid = () => rnd.uuid();
  const personName = () => {
    const female = chance(0.4);
    return `${pick(female ? FEMALE_NAMES : MALE_NAMES)} ${pick(SURNAMES)}${female ? 'а' : ''}`;
  };
  const phone = () => `+359 ${pick(['87', '88', '89', '98'])}${rnd.chars('0123456789', 1)} ${rnd.chars('0123456789', 3)} ${rnd.chars('0123456789', 3)}`;
  const vatNumber = () => `BG${rnd.chars('0123456789', 9)}`;

  const shopId = uuid();
  rows.shops.push({
    id: shopId, name: spec.name, vat_number: vatNumber(),
    default_vat_bp: VAT_BP, default_labor_rate_cents: LABOR_RATE_CENTS, is_demo: spec.isDemo ?? false,
  });

  // Users
  const addUser = (role: UserRole, local: string) => {
    const id = uuid();
    rows.users.push({ id, shop_id: shopId, email: `${local}@${spec.emailDomain}`, password_hash: spec.passwordHash, full_name: personName(), role });
    return id;
  };
  const ownerId = addUser('owner', 'owner');
  const advisorIds = [1, 2].map((i) => addUser('advisor', `advisor${i}`));
  const mechanicIds = [1, 2, 3, 4].map((i) => addUser('mechanic', `mechanic${i}`));

  // Customers and vehicles: every customer owns at least one car.
  const nextEmail = unique(() => `${toLatin(pick(MALE_NAMES))}.${toLatin(pick(SURNAMES))}${int(1, 99)}@${pick(['abv.bg', 'gmail.com', 'mail.bg'])}`);
  const customerIds = Array.from({ length: spec.counts.customers }, () => {
    const id = uuid();
    const company = chance(0.2);
    rows.customers.push({
      id, shop_id: shopId,
      type: company ? 'company' : 'person',
      name: company ? `${pick(COMPANY_STEMS)}${pick(COMPANY_ENDS)} ${pick(COMPANY_FORMS)}` : personName(),
      phone: phone(),
      email: chance(0.7) ? nextEmail() : null,
      vat_number: company ? vatNumber() : null,
    });
    return id;
  });
  // Bulgarian-style plate, e.g. CA1234KX (Latin letters that look Cyrillic).
  const nextPlate = unique(() => pick(['CA', 'CB', 'C', 'PB', 'B', 'A', 'E', 'H']) + rnd.chars('0123456789', 4) + rnd.chars('ABEKMHOPCTYX', 2));
  // VIN: 17 characters, never I, O or Q.
  const nextVin = unique(() => rnd.chars('ABCDEFGHJKLMNPRSTUVWXYZ0123456789', 17));
  const vehicles = Array.from({ length: spec.counts.vehicles }, (_, i) => {
    const [make, model, engine] = pick(CARS);
    const v = { id: uuid(), mileageKm: int(20_000, 350_000) };
    rows.vehicles.push({
      id: v.id, shop_id: shopId,
      customer_id: i < customerIds.length ? customerIds[i] : pick(customerIds),
      vin: chance(0.9) ? nextVin() : null,
      plate: nextPlate(), make, model, engine,
      year: int(2005, 2024), mileage_km: v.mileageKm,
    });
    return v;
  });

  // Suppliers and parts: one part per (kind, brand).
  const supplierIds = SUPPLIERS.map((name) => {
    const id = uuid();
    rows.suppliers.push({ id, shop_id: shopId, name, contact: phone() });
    return id;
  });
  const nextSku = unique(() => rnd.chars('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 8));
  const partsByKind = new Map<PartKind, { id: string; priceCents: number }[]>();
  const partRows = new Map<string, Insertable<DB['parts']>>();
  for (const [kind, def] of Object.entries(PART_KINDS) as [PartKind, (typeof PART_KINDS)[PartKind]][]) {
    partsByKind.set(kind, BRANDS.map((brand, b) => {
      const cost = int(def.cost[0], def.cost[1]);
      const row = {
        id: uuid(), shop_id: shopId, sku: nextSku(), name: `${def.name} ${brand}`,
        supplier_id: supplierIds[b], cost_cents: cost, price_cents: Math.round(cost * 1.4),
        qty_on_hand: 0, reorder_level: int(2, 10),
      };
      rows.parts.push(row);
      partRows.set(row.id, row);
      return { id: row.id, priceCents: row.price_cents };
    }));
  }

  // Work orders, oldest first so numbers follow opening order.
  const consumption: { at: number; partId: string; qty: number; workOrderId: string; userId: string }[] = [];
  const toInvoice: { workOrderId: string; completedAt: number; subtotal: number; vat: number }[] = [];
  const openedTimes = Array.from({ length: spec.counts.workOrders }, () => now - int(0, spec.historyDays * DAY)).sort((a, b) => a - b);

  openedTimes.forEach((openedAt, i) => {
    const woId = uuid();
    const recent = now - openedAt < 14 * DAY;
    const status: WorkOrderStatus = recent
      ? rnd.weighted([['draft', 2], ['approved', 2], ['in_progress', 3], ['waiting', 1], ['done', 2], ['invoiced', 3]])
      : rnd.weighted([['invoiced', 92], ['cancelled', 5], ['done', 3]]);
    const finished = status === 'done' || status === 'invoiced';
    const completedAt = finished ? openedAt + int(HOUR, Math.max(HOUR, Math.min(3 * DAY, now - openedAt))) : null;
    const vehicle = pick(vehicles);
    const jobs = rnd.pickMany(JOBS, chance(0.7) ? 1 : 2);
    const mechanicId = pick(mechanicIds);

    rows.work_orders.push({
      id: woId, shop_id: shopId, number: i + 1, vehicle_id: vehicle.id, status,
      complaint: jobs.map((j) => j.complaint).join('; '),
      diagnosis: status === 'draft' ? null : jobs.map((j) => j.labor).join('; '),
      mileage_in_km: Math.max(0, vehicle.mileageKm - Math.round(((now - openedAt) / DAY) * 40)),
      advisor_id: pick(advisorIds),
      opened_at: new Date(openedAt),
      completed_at: completedAt ? new Date(Math.min(now, completedAt)) : null,
      waiting_reason: status === 'waiting' ? pick(WAITING_REASONS) : null,
    });

    let subtotal = 0;
    let vat = 0;
    const addToTotals = (net: number) => {
      subtotal += net;
      vat += Math.round((net * VAT_BP) / 10_000); // VAT rounded per line
    };

    for (const job of jobs) {
      const hoursX100 = Math.max(10, job.hoursX100 + int(-2, 4) * 10);
      rows.labor_lines.push({
        id: uuid(), shop_id: shopId, work_order_id: woId, mechanic_id: mechanicId,
        description: job.labor, hours_x100: hoursX100, rate_cents: LABOR_RATE_CENTS, vat_bp: VAT_BP,
      });
      addToTotals(Math.round((hoursX100 * LABOR_RATE_CENTS) / 100));
    }

    // One brand per part kind per order; a kind used by two jobs becomes a higher qty.
    const partQty = new Map<string, { qty: number; priceCents: number }>();
    for (const [kind, qty] of jobs.flatMap((j) => j.parts)) {
      const part = pick(partsByKind.get(kind)!);
      const line = partQty.get(part.id) ?? { qty: 0, priceCents: part.priceCents };
      line.qty += qty;
      partQty.set(part.id, line);
    }
    // Cars in repair are partly still waiting for their parts; a paused one always is.
    const inRepair = status === 'approved' || status === 'in_progress' || status === 'waiting';
    for (const [partId, { qty, priceCents }] of partQty) {
      const orderStatus = !inRepair ? 'received' : status === 'waiting' ? 'ordered' : rnd.weighted([['received', 3], ['ordered', 2], ['needed', 1]] as const);
      const ordered = orderStatus === 'ordered';
      rows.part_lines.push({
        id: uuid(), shop_id: shopId, work_order_id: woId, part_id: partId,
        qty, unit_price_cents: priceCents, vat_bp: VAT_BP, order_status: orderStatus,
        supplier_id: ordered ? pick(supplierIds) : null,
        // Some are already late.
        expected_on: ordered ? new Date(now + int(-1, 4) * DAY).toISOString().slice(0, 10) : null,
      });
      addToTotals(qty * priceCents);
      if (completedAt) consumption.push({ at: Math.min(now, completedAt), partId, qty, workOrderId: woId, userId: mechanicId });
    }

    if (status === 'invoiced') toInvoice.push({ workOrderId: woId, completedAt: Math.min(now, completedAt!), subtotal, vat });
  });

  // A couple of supplies the shop ordered for itself.
  for (const [name, qty] of rnd.pickMany(SHOP_SUPPLIES, 2)) {
    rows.shop_part_orders.push({
      shop_id: shopId, name, qty, supplier_id: pick(supplierIds),
      expected_on: new Date(now + int(0, 3) * DAY).toISOString().slice(0, 10),
    });
  }

  // Stock ledger: an opening purchase per part, then usage in time order,
  // with a restock just before any usage the shelf can't cover.
  const stock = new Map<string, number>();
  for (const partId of partRows.keys()) {
    const qty = int(20, 60);
    stock.set(partId, qty);
    rows.stock_movements.push({
      shop_id: shopId, part_id: partId, qty_delta: qty, reason: 'purchase',
      user_id: ownerId, created_at: new Date(now - (spec.historyDays + 1) * DAY),
    });
  }
  for (const use of consumption.sort((a, b) => a.at - b.at)) {
    let onHand = stock.get(use.partId)!;
    if (onHand < use.qty) {
      const restock = 40 + use.qty;
      onHand += restock;
      rows.stock_movements.push({
        shop_id: shopId, part_id: use.partId, qty_delta: restock, reason: 'purchase',
        user_id: ownerId, created_at: new Date(use.at - HOUR),
      });
    }
    stock.set(use.partId, onHand - use.qty);
    rows.stock_movements.push({
      shop_id: shopId, part_id: use.partId, qty_delta: -use.qty, reason: 'work_order',
      work_order_id: use.workOrderId, user_id: use.userId, created_at: new Date(use.at),
    });
  }
  for (const [partId, qty] of stock) partRows.get(partId)!.qty_on_hand = qty;

  // Invoices numbered 1..n in issue order, and their payments.
  const issued = toInvoice
    .map((inv) => ({ ...inv, issuedAt: Math.min(now, inv.completedAt + int(0, 2 * HOUR)) }))
    .sort((a, b) => a.issuedAt - b.issuedAt);
  issued.forEach((inv, i) => {
    const invoiceId = uuid();
    const total = inv.subtotal + inv.vat;
    const old = now - inv.issuedAt > 7 * DAY;
    const paidShare = rnd.weighted<number>(old ? [[1, 95], [0.5, 3], [0, 2]] : [[1, 60], [0.5, 15], [0, 25]]);

    rows.invoices.push({
      id: invoiceId, shop_id: shopId, work_order_id: inv.workOrderId, number: i + 1,
      issued_at: new Date(inv.issuedAt), subtotal_cents: inv.subtotal, vat_cents: inv.vat,
      total_cents: total, status: paidShare === 1 ? 'paid' : 'issued',
    });

    const paidAmount = Math.round(total * paidShare);
    if (paidAmount > 0) {
      // Sometimes split a full payment into two.
      const half = Math.round(paidAmount / 2);
      const amounts = paidShare === 1 && chance(0.15) ? [half, paidAmount - half] : [paidAmount];
      for (const amount of amounts) {
        rows.payments.push({
          shop_id: shopId, invoice_id: invoiceId, amount_cents: amount,
          method: pick<PaymentMethod>(['cash', 'card', 'transfer']),
          paid_at: new Date(Math.min(now, inv.issuedAt + int(0, 10 * DAY))),
        });
      }
    }
  });
  rows.invoice_counters.push({ shop_id: shopId, last_number: issued.length });

  // Appointments two weeks back and forward, back to back within each
  // mechanic's day (06:00–16:00 UTC = 08:00–18:00 in Sofia), so they never overlap.
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  for (const mechanicId of mechanicIds) {
    for (let d = -14; d <= 14; d++) {
      const day = today.getTime() + d * DAY;
      if (new Date(day).getUTCDay() === 0) continue; // closed on Sundays
      let t = day + 6 * HOUR + int(0, 2) * HOUR;
      for (let n = int(0, 3); n > 0; n--) {
        const end = t + int(1, 3) * HOUR;
        if (end > day + 16 * HOUR) break;
        rows.appointments.push({
          shop_id: shopId, vehicle_id: pick(vehicles).id, mechanic_id: mechanicId,
          starts_at: new Date(t), ends_at: new Date(end),
          status: end < now ? (chance(0.9) ? 'done' : 'cancelled') : (chance(0.95) ? 'booked' : 'cancelled'),
          note: chance(0.3) ? pick(NOTES) : null,
        });
        t = end + int(0, 1) * HOUR;
      }
    }
  }

  return { shopId, ownerId };
}

/** Calls make() until it returns a value not seen before. */
function unique(make: () => string) {
  const seen = new Set<string>();
  return () => {
    let v: string;
    do v = make(); while (seen.has(v));
    seen.add(v);
    return v;
  };
}

export async function insertRows(db: Kysely<DB> | Transaction<DB>, rows: Rows) {
  for (const table of TABLES) {
    const all = rows[table];
    for (let i = 0; i < all.length; i += 500) {
      // Each table's rows are typed by Rows; the union of tables is too wide for Kysely's overloads.
      await db.insertInto(table).values(all.slice(i, i + 500) as never).execute();
    }
  }
}
