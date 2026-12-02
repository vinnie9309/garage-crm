/**
 * Wipes the database and fills it with two demo shops and a year of history.
 * Every user's password is DEMO_PASSWORD; emails look like owner@lozenets.test.
 *
 * Generated data keeps the same invariants the app will enforce:
 * - parts.qty_on_hand = SUM(stock_movements.qty_delta), never negative
 * - invoice numbers are 1..n per shop with no gaps, in issue order
 * - a mechanic never has overlapping appointments
 */
import { faker } from '@faker-js/faker';
import { hash } from '@node-rs/argon2';
import { sql, type Insertable, type Kysely } from 'kysely';
import { createDb } from './src/db/database';
import type { DB, PaymentMethod, UserRole, WorkOrderStatus } from './src/db/types';

const DEMO_PASSWORD = 'password123';
const VAT_BP = 2000; // 20% VAT, in basis points
const LABOR_RATE_CENTS = 6000; // €60 per hour
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const SHOPS = [
  { name: 'Autoservice Lozenets', slug: 'lozenets' },
  { name: 'Garage Mladost', slug: 'mladost' },
];
const COUNTS = { customers: 100, vehicles: 150, workOrders: 500 }; // per shop

// Tables in foreign-key order.
const TABLES = [
  'shops', 'users', 'customers', 'vehicles', 'suppliers', 'parts', 'work_orders',
  'labor_lines', 'part_lines', 'stock_movements', 'invoice_counters', 'invoices',
  'payments', 'appointments',
] as const;
type SeedTable = (typeof TABLES)[number];
type Rows = { [T in SeedTable]: Insertable<DB[T]>[] };

// Price ranges are cost in cents; selling price is cost + 40%.
const PART_KINDS = {
  oil: { name: 'Engine oil 5W-30 1L', cost: [600, 1200] },
  oilFilter: { name: 'Oil filter', cost: [400, 1200] },
  airFilter: { name: 'Air filter', cost: [800, 2000] },
  cabinFilter: { name: 'Cabin filter', cost: [700, 1800] },
  fuelFilter: { name: 'Fuel filter', cost: [1000, 3000] },
  padsFront: { name: 'Brake pads front', cost: [2500, 6000] },
  padsRear: { name: 'Brake pads rear', cost: [2000, 5000] },
  discFront: { name: 'Brake disc front', cost: [3000, 8000] },
  sparkPlug: { name: 'Spark plug', cost: [500, 1500] },
  glowPlug: { name: 'Glow plug', cost: [1000, 2500] },
  battery: { name: 'Battery 70Ah', cost: [8000, 15000] },
  timingKit: { name: 'Timing belt kit', cost: [8000, 20000] },
  waterPump: { name: 'Water pump', cost: [4000, 12000] },
  coolant: { name: 'Coolant 1L', cost: [400, 900] },
  wheelBearing: { name: 'Wheel bearing', cost: [3000, 8000] },
  clutchKit: { name: 'Clutch kit', cost: [15000, 35000] },
  shock: { name: 'Shock absorber front', cost: [4000, 10000] },
  bulbH7: { name: 'Headlight bulb H7', cost: [300, 1200] },
  wiper: { name: 'Wiper blade', cost: [800, 2500] },
  vBelt: { name: 'Auxiliary belt', cost: [1500, 4000] },
} satisfies Record<string, { name: string; cost: [number, number] }>;
type PartKind = keyof typeof PART_KINDS;
const BRANDS = ['Bosch', 'Febi', 'TRW'];

const JOBS: { complaint: string; labor: string; hoursX100: number; parts: [PartKind, number][] }[] = [
  { complaint: 'Annual service due', labor: 'Oil and filters service', hoursX100: 100, parts: [['oil', 5], ['oilFilter', 1], ['airFilter', 1], ['cabinFilter', 1]] },
  { complaint: 'Squeaking brakes at the front', labor: 'Replace front brake pads and discs', hoursX100: 200, parts: [['padsFront', 1], ['discFront', 2]] },
  { complaint: 'Rear brakes worn', labor: 'Replace rear brake pads', hoursX100: 100, parts: [['padsRear', 1]] },
  { complaint: 'Check engine light on', labor: 'Diagnostics and spark plug replacement', hoursX100: 120, parts: [['sparkPlug', 4]] },
  { complaint: 'Car does not start in the morning', labor: 'Battery test and replacement', hoursX100: 50, parts: [['battery', 1]] },
  { complaint: 'Timing belt replacement due', labor: 'Replace timing belt kit and water pump', hoursX100: 400, parts: [['timingKit', 1], ['waterPump', 1], ['coolant', 5]] },
  { complaint: 'Humming noise from front wheel', labor: 'Replace front wheel bearing', hoursX100: 150, parts: [['wheelBearing', 1]] },
  { complaint: 'Clutch slipping', labor: 'Replace clutch kit', hoursX100: 500, parts: [['clutchKit', 1]] },
  { complaint: 'Car bounces over bumps', labor: 'Replace front shock absorbers', hoursX100: 250, parts: [['shock', 2]] },
  { complaint: 'Headlight not working', labor: 'Replace headlight bulb', hoursX100: 30, parts: [['bulbH7', 1]] },
  { complaint: 'Hard starting when cold', labor: 'Replace glow plugs', hoursX100: 150, parts: [['glowPlug', 4]] },
  { complaint: 'Squealing noise from engine bay', labor: 'Replace auxiliary belt', hoursX100: 80, parts: [['vBelt', 1]] },
  { complaint: 'Loss of power when accelerating', labor: 'Replace fuel filter', hoursX100: 70, parts: [['fuelFilter', 1]] },
  { complaint: 'Air conditioning not cooling', labor: 'A/C service and refill', hoursX100: 100, parts: [] },
  { complaint: 'Wipers smearing', labor: 'Replace wiper blades', hoursX100: 20, parts: [['wiper', 2]] },
];

const CARS: [string, string, string][] = [
  ['Volkswagen', 'Golf', '1.6 TDI'], ['Volkswagen', 'Passat', '2.0 TDI'], ['Opel', 'Astra', '1.4'],
  ['BMW', '320d', '2.0d'], ['Audi', 'A4', '2.0 TDI'], ['Toyota', 'Corolla', '1.8 Hybrid'],
  ['Toyota', 'Yaris', '1.5'], ['Skoda', 'Octavia', '1.6 TDI'], ['Ford', 'Focus', '1.0 EcoBoost'],
  ['Renault', 'Clio', '1.5 dCi'], ['Mercedes-Benz', 'C 220', '2.2 CDI'], ['Peugeot', '308', '1.6 HDi'],
  ['Dacia', 'Duster', '1.5 dCi'],
];

const uuid = () => faker.string.uuid();
const int = (min: number, max: number) => faker.number.int({ min, max });
const pick = <T>(items: readonly T[]) => faker.helpers.arrayElement(items);
const chance = (probability: number) => faker.datatype.boolean({ probability });
const weighted = <T>(entries: [T, number][]) =>
  faker.helpers.weightedArrayElement(entries.map(([value, weight]) => ({ value, weight })));

/** Bulgarian-style plate, e.g. CA1234KX (Latin letters that look Cyrillic). */
function plate() {
  const letters = 'ABEKMHOPCTYX';
  return pick(['CA', 'CB', 'C', 'PB', 'B', 'A', 'E', 'H']) + faker.string.numeric(4) +
    faker.string.fromCharacters(letters, 2);
}

function vin() {
  let v: string;
  do v = faker.vehicle.vin(); while (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v));
  return v;
}

/** Calls make() until it returns a value not seen before. */
function uniqueFactory(make: () => string) {
  const seen = new Set<string>();
  return () => {
    let v: string;
    do v = make(); while (seen.has(v));
    seen.add(v);
    return v;
  };
}

function seedShop(rows: Rows, shop: (typeof SHOPS)[number], passwordHash: string, now: number) {
  const shopId = uuid();
  rows.shops.push({
    id: shopId, name: shop.name, vat_number: `BG${faker.string.numeric(9)}`,
    default_vat_bp: VAT_BP, default_labor_rate_cents: LABOR_RATE_CENTS,
  });

  // Users
  const addUser = (role: UserRole, email: string) => {
    const id = uuid();
    rows.users.push({ id, shop_id: shopId, email, password_hash: passwordHash, full_name: faker.person.fullName(), role });
    return id;
  };
  const ownerId = addUser('owner', `owner@${shop.slug}.test`);
  const advisorIds = [1, 2].map((i) => addUser('advisor', `advisor${i}@${shop.slug}.test`));
  const mechanicIds = [1, 2, 3, 4].map((i) => addUser('mechanic', `mechanic${i}@${shop.slug}.test`));

  // Customers and vehicles: every customer owns at least one car.
  const customerIds = Array.from({ length: COUNTS.customers }, () => {
    const id = uuid();
    const company = chance(0.2);
    rows.customers.push({
      id, shop_id: shopId,
      type: company ? 'company' : 'person',
      name: company ? faker.company.name() : faker.person.fullName(),
      phone: faker.phone.number({ style: 'international' }),
      email: chance(0.7) ? faker.internet.email().toLowerCase() : null,
      vat_number: company ? `BG${faker.string.numeric(9)}` : null,
    });
    return id;
  });
  const nextPlate = uniqueFactory(plate);
  const nextVin = uniqueFactory(vin);
  const vehicles = Array.from({ length: COUNTS.vehicles }, (_, i) => {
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
  const supplierIds = Array.from({ length: 3 }, () => {
    const id = uuid();
    rows.suppliers.push({ id, shop_id: shopId, name: faker.company.name(), contact: faker.phone.number({ style: 'international' }) });
    return id;
  });
  const nextSku = uniqueFactory(() => faker.string.alphanumeric({ length: 8, casing: 'upper' }));
  const partsByKind = new Map<PartKind, { id: string; priceCents: number }[]>();
  const partRows = new Map<string, Insertable<DB['parts']>>();
  for (const [kind, def] of Object.entries(PART_KINDS) as [PartKind, (typeof PART_KINDS)[PartKind]][]) {
    partsByKind.set(kind, BRANDS.map((brand, b) => {
      const cost = int(def.cost[0], def.cost[1]);
      const row = {
        id: uuid(), shop_id: shopId, sku: nextSku(), name: `${brand} ${def.name}`,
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
  const openedTimes = Array.from({ length: COUNTS.workOrders }, () => now - int(0, 365 * DAY)).sort((a, b) => a - b);

  openedTimes.forEach((openedAt, i) => {
    const woId = uuid();
    const recent = now - openedAt < 14 * DAY;
    const status: WorkOrderStatus = recent
      ? weighted([['draft', 2], ['approved', 2], ['in_progress', 3], ['done', 2], ['invoiced', 3]])
      : weighted([['invoiced', 92], ['cancelled', 5], ['done', 3]]);
    const finished = status === 'done' || status === 'invoiced';
    const completedAt = finished ? openedAt + int(HOUR, Math.min(3 * DAY, now - openedAt)) : null;
    const vehicle = pick(vehicles);
    const jobs = faker.helpers.arrayElements(JOBS, chance(0.7) ? 1 : 2);
    const mechanicId = pick(mechanicIds);

    rows.work_orders.push({
      id: woId, shop_id: shopId, number: i + 1, vehicle_id: vehicle.id, status,
      complaint: jobs.map((j) => j.complaint).join('; '),
      diagnosis: status === 'draft' ? null : jobs.map((j) => j.labor).join('; '),
      mileage_in_km: Math.max(0, vehicle.mileageKm - Math.round(((now - openedAt) / DAY) * 40)),
      advisor_id: pick(advisorIds),
      opened_at: new Date(openedAt),
      completed_at: completedAt ? new Date(completedAt) : null,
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
    for (const [partId, { qty, priceCents }] of partQty) {
      rows.part_lines.push({
        id: uuid(), shop_id: shopId, work_order_id: woId, part_id: partId,
        qty, unit_price_cents: priceCents, vat_bp: VAT_BP,
      });
      addToTotals(qty * priceCents);
      if (completedAt) consumption.push({ at: completedAt, partId, qty, workOrderId: woId, userId: mechanicId });
    }

    if (status === 'invoiced') toInvoice.push({ workOrderId: woId, completedAt: completedAt!, subtotal, vat });
  });

  // Stock ledger: an opening purchase per part, then usage in time order,
  // with a restock just before any usage the shelf can't cover.
  const stock = new Map<string, number>();
  for (const partId of partRows.keys()) {
    const qty = int(20, 60);
    stock.set(partId, qty);
    rows.stock_movements.push({
      shop_id: shopId, part_id: partId, qty_delta: qty, reason: 'purchase',
      user_id: ownerId, created_at: new Date(now - 366 * DAY),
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
    const paidShare = weighted<number>(old ? [[1, 95], [0.5, 3], [0, 2]] : [[1, 60], [0.5, 15], [0, 25]]);

    rows.invoices.push({
      id: invoiceId, shop_id: shopId, work_order_id: inv.workOrderId, number: i + 1,
      issued_at: new Date(inv.issuedAt), subtotal_cents: inv.subtotal, vat_cents: inv.vat,
      total_cents: total, status: paidShare === 1 ? 'paid' : 'issued',
    });

    const paidAmount = Math.round(total * paidShare);
    if (paidAmount > 0) {
      // Sometimes split a full payment into two.
      const parts = paidShare === 1 && chance(0.15) ? [Math.round(paidAmount / 2), paidAmount - Math.round(paidAmount / 2)] : [paidAmount];
      for (const amount of parts) {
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
          note: chance(0.3) ? faker.lorem.sentence() : null,
        });
        t = end + int(0, 1) * HOUR;
      }
    }
  }
}

async function insertAll(db: Kysely<DB>, rows: Rows) {
  for (const table of TABLES) {
    const all = rows[table];
    for (let i = 0; i < all.length; i += 500) {
      // Each table's rows are typed by Rows; the union of tables is too wide for Kysely's overloads.
      await db.insertInto(table).values(all.slice(i, i + 500) as never).execute();
    }
  }
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database');

  faker.seed(42);
  const now = Date.now();
  const passwordHash = await hash(DEMO_PASSWORD);
  const rows = Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Rows;
  for (const shop of SHOPS) seedShop(rows, shop, passwordHash, now);

  // The seed truncates and bulk-loads every table, so it runs as the owner role.
  const db = createDb(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL);
  try {
    await db.transaction().execute(async (trx) => {
      await sql`TRUNCATE shops RESTART IDENTITY CASCADE`.execute(trx);
      await insertAll(trx, rows);
    });

    for (const table of TABLES) {
      const { n } = await db.selectFrom(table).select(db.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
      console.log(`${table.padEnd(18)} ${n}`);
    }
    const { rows: [check] } = await sql<{ mismatches: string }>`
      SELECT count(*) AS mismatches FROM parts p
      WHERE p.qty_on_hand <> (SELECT coalesce(sum(m.qty_delta), 0) FROM stock_movements m WHERE m.part_id = p.id)
    `.execute(db);
    console.log(`\nStock ledger mismatches: ${check.mismatches}`);
    console.log(`Log in as owner@${SHOPS[0].slug}.test / ${DEMO_PASSWORD}`);
  } finally {
    await db.destroy();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
