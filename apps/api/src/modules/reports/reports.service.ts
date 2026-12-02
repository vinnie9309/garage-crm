import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantDb } from '../../db/tenant-db';
import type { RevenueInput, TopPartsInput, UtilisationInput } from './reports.schemas';

/**
 * Every shop is in Bulgaria today, so dates and months are Sofia time. If
 * shops abroad are added, this becomes a column on shops.
 */
const SHOP_TIME_ZONE = 'Europe/Sofia';

/** pg returns bigint and numeric as strings (they can exceed JS precision); these sums fit easily. */
const num = (v: string | number | null) => (v === null ? null : Number(v));

/**
 * Reporting queries, written as plain SQL to show CTEs and window functions.
 * Revenue counts every invoice that isn't void, by the date it was issued.
 * RLS scopes every table to the caller's shop, so no query mentions shop_id.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly tenantDb: TenantDb) {}

  async revenue({ from, to, groupBy }: RevenueInput) {
    return groupBy === 'month' ? this.revenueByMonth(from, to) : this.revenueByMechanic(from, to);
  }

  /** Invoiced totals per month, with a running total across the range. */
  private async revenueByMonth(from: string, to: string) {
    const { rows } = await sql<{
      month: string; invoices: number; net: string; vat: string; total: string; running_total: string;
    }>`
      WITH monthly AS (
        SELECT date_trunc('month', issued_at AT TIME ZONE ${SHOP_TIME_ZONE}) AS month,
               count(*)::int        AS invoices,
               sum(subtotal_cents)  AS net,
               sum(vat_cents)       AS vat,
               sum(total_cents)     AS total
        FROM invoices
        WHERE status <> 'void' AND ${inRange('issued_at', from, to)}
        GROUP BY 1
      )
      SELECT to_char(month, 'YYYY-MM') AS month, invoices, net, vat, total,
             sum(total) OVER (ORDER BY month) AS running_total
      FROM monthly
      ORDER BY month
    `.execute(this.tenantDb.trx);
    return {
      from, to, groupBy: 'month' as const,
      items: rows.map((r) => ({
        month: r.month,
        invoices: r.invoices,
        netCents: num(r.net),
        vatCents: num(r.vat),
        totalCents: num(r.total),
        runningTotalCents: num(r.running_total),
      })),
    };
  }

  /**
   * Labour revenue (net) per mechanic, ranked, with each mechanic's share.
   * Labour lines with no mechanic are left out.
   */
  private async revenueByMechanic(from: string, to: string) {
    const { rows } = await sql<{
      mechanic_id: string; full_name: string; hours: string; net: string; rank: string; share_pct: string;
    }>`
      WITH labor AS (
        SELECT ll.mechanic_id,
               sum(ll.hours_x100) / 100.0                         AS hours,
               sum(round(ll.hours_x100 * ll.rate_cents / 100.0))  AS net
        FROM invoices i
        JOIN labor_lines ll ON ll.work_order_id = i.work_order_id
        WHERE i.status <> 'void' AND ${inRange('i.issued_at', from, to)} AND ll.mechanic_id IS NOT NULL
        GROUP BY ll.mechanic_id
      )
      SELECT l.mechanic_id, u.full_name, l.hours, l.net,
             rank() OVER (ORDER BY l.net DESC)                    AS rank,
             round(100 * l.net / nullif(sum(l.net) OVER (), 0), 1) AS share_pct
      FROM labor l
      JOIN users u ON u.id = l.mechanic_id
      ORDER BY rank, u.full_name
    `.execute(this.tenantDb.trx);
    return {
      from, to, groupBy: 'mechanic' as const,
      items: rows.map((r) => ({
        mechanicId: r.mechanic_id,
        name: r.full_name,
        hours: num(r.hours),
        laborNetCents: num(r.net),
        rank: num(r.rank),
        sharePct: num(r.share_pct),
      })),
    };
  }

  /**
   * Per mechanic: hours booked in the calendar (cancelled appointments excluded,
   * clipped to the range) against labour hours on work orders they finished in
   * the range. Utilisation is billed ÷ booked; null when nothing was booked.
   */
  async utilisation({ from, to }: UtilisationInput) {
    const { rows } = await sql<{
      mechanic_id: string; full_name: string; booked: string; billed: string; utilisation_pct: string | null;
    }>`
      WITH bounds AS (
        SELECT ${dayStart(from)} AS lo, ${dayStart(to)} + interval '1 day' AS hi
      ),
      booked AS (
        SELECT a.mechanic_id,
               sum(extract(epoch FROM least(a.ends_at, b.hi) - greatest(a.starts_at, b.lo))) / 3600 AS hours
        FROM appointments a CROSS JOIN bounds b
        WHERE a.status <> 'cancelled' AND a.starts_at < b.hi AND a.ends_at > b.lo
        GROUP BY a.mechanic_id
      ),
      billed AS (
        SELECT ll.mechanic_id, sum(ll.hours_x100) / 100.0 AS hours
        FROM work_orders wo
        JOIN labor_lines ll ON ll.work_order_id = wo.id
        CROSS JOIN bounds b
        WHERE wo.completed_at >= b.lo AND wo.completed_at < b.hi AND ll.mechanic_id IS NOT NULL
        GROUP BY ll.mechanic_id
      )
      SELECT u.id AS mechanic_id, u.full_name,
             round(coalesce(bk.hours, 0), 2) AS booked,
             coalesce(bl.hours, 0)           AS billed,
             round(100 * coalesce(bl.hours, 0) / nullif(bk.hours, 0), 1) AS utilisation_pct
      FROM users u
      LEFT JOIN booked bk ON bk.mechanic_id = u.id
      LEFT JOIN billed bl ON bl.mechanic_id = u.id
      WHERE u.role = 'mechanic' AND (u.active OR bk.hours IS NOT NULL OR bl.hours IS NOT NULL)
      ORDER BY u.full_name, u.id
    `.execute(this.tenantDb.trx);
    return {
      from, to,
      items: rows.map((r) => ({
        mechanicId: r.mechanic_id,
        name: r.full_name,
        bookedHours: num(r.booked),
        billedHours: num(r.billed),
        utilisationPct: num(r.utilisation_pct),
      })),
    };
  }

  /** Best-selling parts by net revenue on invoices in the range, with each part's share of all part revenue. */
  async topParts({ from, to, limit }: TopPartsInput) {
    const { rows } = await sql<{
      part_id: string | null; sku: string | null; name: string; qty: string; revenue: string; share_pct: string;
    }>`
      SELECT p.id AS part_id, coalesce(p.sku, pl.sku) AS sku, coalesce(p.name, pl.name) AS name,
             sum(pl.qty) AS qty,
             sum(pl.qty::bigint * pl.unit_price_cents) AS revenue,
             round(100 * sum(pl.qty::bigint * pl.unit_price_cents)
                       / nullif(sum(sum(pl.qty::bigint * pl.unit_price_cents)) OVER (), 0), 1) AS share_pct
      FROM invoices i
      JOIN part_lines pl ON pl.work_order_id = i.work_order_id
      LEFT JOIN parts p ON p.id = pl.part_id
      WHERE i.status <> 'void' AND ${inRange('i.issued_at', from, to)}
      -- Typed-in parts count together when their name and number match.
      GROUP BY p.id, coalesce(p.sku, pl.sku), coalesce(p.name, pl.name)
      ORDER BY revenue DESC, sku, name
      LIMIT ${limit}
    `.execute(this.tenantDb.trx);
    return {
      from, to,
      items: rows.map((r) => ({
        partId: r.part_id,
        sku: r.sku,
        name: r.name,
        qty: num(r.qty),
        revenueCents: num(r.revenue),
        sharePct: num(r.share_pct),
      })),
    };
  }
}

/** Midnight at the start of a shop-local calendar date, as timestamptz. */
const dayStart = (date: string) => sql`(${date}::date)::timestamp AT TIME ZONE ${SHOP_TIME_ZONE}`;

/** column falls on a shop-local date from `from` to `to`, inclusive. */
const inRange = (column: string, from: string, to: string) =>
  sql`${sql.ref(column)} >= ${dayStart(from)} AND ${sql.ref(column)} < ${dayStart(to)} + interval '1 day'`;
