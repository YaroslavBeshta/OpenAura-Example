import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { Invoice, InvoiceStatus } from "@aurabooks/shared";
import { db } from "../db.js";
import {
  requireAuth,
  requireInvoiceAccess,
  requireTenant,
} from "../middleware/auth.js";

export const invoicesRouter = Router({ mergeParams: true });

invoicesRouter.use(requireAuth, requireTenant);

interface InvoiceRow {
  id: string;
  tenant_id: string;
  number: string;
  customer_name: string;
  amount_cents: number;
  currency: string;
  status: InvoiceStatus;
  notes: string | null;
  created_by_user_id: string;
  approved_by_user_id: string | null;
  authorized_by_user_id: string | null;
  created_at: string;
  updated_at: string;
}

function mapInvoice(row: InvoiceRow): Invoice {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    number: row.number,
    customerName: row.customer_name,
    amountCents: row.amount_cents,
    currency: row.currency,
    status: row.status,
    notes: row.notes,
    createdByUserId: row.created_by_user_id,
    approvedByUserId: row.approved_by_user_id,
    authorizedByUserId: row.authorized_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function nextNumber(tenantId: string): string {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS c FROM invoices WHERE tenant_id = ?`,
    )
    .get(tenantId) as { c: number };
  return `INV-${String(row.c + 1).padStart(4, "0")}`;
}

const createSchema = z.object({
  customerName: z.string().min(1).max(200),
  amountCents: z.number().int().positive(),
  currency: z.string().length(3).default("USD"),
  notes: z.string().max(2000).optional(),
});

const updateSchema = z.object({
  customerName: z.string().min(1).max(200).optional(),
  amountCents: z.number().int().positive().optional(),
  currency: z.string().length(3).optional(),
  notes: z.string().max(2000).nullable().optional(),
});

invoicesRouter.get("/", requireInvoiceAccess("view"), (req, res) => {
  const rows = db
    .prepare(
      `SELECT * FROM invoices WHERE tenant_id = ? ORDER BY created_at DESC`,
    )
    .all(req.tenant!.localTenantId) as InvoiceRow[];
  res.json({ invoices: rows.map(mapInvoice) });
});

invoicesRouter.get("/:id", requireInvoiceAccess("view"), (req, res) => {
  const row = db
    .prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`)
    .get(req.params.id, req.tenant!.localTenantId) as InvoiceRow | undefined;

  if (!row) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }
  res.json({ invoice: mapInvoice(row) });
});

invoicesRouter.post("/", requireInvoiceAccess("create"), (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const now = new Date().toISOString();
  const id = nanoid();
  const number = nextNumber(req.tenant!.localTenantId);

  db.prepare(
    `INSERT INTO invoices (
      id, tenant_id, number, customer_name, amount_cents, currency, status,
      notes, created_by_user_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
  ).run(
    id,
    req.tenant!.localTenantId,
    number,
    parsed.data.customerName,
    parsed.data.amountCents,
    parsed.data.currency.toUpperCase(),
    parsed.data.notes ?? null,
    req.user!.localUserId,
    now,
    now,
  );

  const row = db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id) as InvoiceRow;
  res.status(201).json({ invoice: mapInvoice(row) });
});

invoicesRouter.patch("/:id", requireInvoiceAccess("update"), (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const existing = db
    .prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`)
    .get(req.params.id, req.tenant!.localTenantId) as InvoiceRow | undefined;

  if (!existing) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }

  if (existing.status === "authorized") {
    res.status(409).json({ error: "Authorized invoices cannot be edited" });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE invoices SET
      customer_name = COALESCE(?, customer_name),
      amount_cents = COALESCE(?, amount_cents),
      currency = COALESCE(?, currency),
      notes = CASE WHEN ? IS NULL THEN notes ELSE ? END,
      updated_at = ?
     WHERE id = ?`,
  ).run(
    parsed.data.customerName ?? null,
    parsed.data.amountCents ?? null,
    parsed.data.currency?.toUpperCase() ?? null,
    parsed.data.notes === undefined ? null : "set",
    parsed.data.notes === undefined ? null : parsed.data.notes,
    now,
    existing.id,
  );

  const row = db
    .prepare(`SELECT * FROM invoices WHERE id = ?`)
    .get(existing.id) as InvoiceRow;
  res.json({ invoice: mapInvoice(row) });
});

invoicesRouter.delete("/:id", requireInvoiceAccess("delete"), (req, res) => {
  const existing = db
    .prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`)
    .get(req.params.id, req.tenant!.localTenantId) as InvoiceRow | undefined;

  if (!existing) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }

  db.prepare(`DELETE FROM invoices WHERE id = ?`).run(existing.id);
  res.status(204).send();
});

invoicesRouter.post(
  "/:id/submit",
  requireInvoiceAccess("update"),
  (req, res) => {
    const existing = db
      .prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`)
      .get(req.params.id, req.tenant!.localTenantId) as InvoiceRow | undefined;

    if (!existing) {
      res.status(404).json({ error: "Invoice not found" });
      return;
    }
    if (existing.status !== "draft" && existing.status !== "rejected") {
      res.status(409).json({ error: "Only draft/rejected invoices can be submitted" });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE invoices SET status = 'pending_approval', updated_at = ? WHERE id = ?`,
    ).run(now, existing.id);

    const row = db
      .prepare(`SELECT * FROM invoices WHERE id = ?`)
      .get(existing.id) as InvoiceRow;
    res.json({ invoice: mapInvoice(row) });
  },
);

invoicesRouter.post(
  "/:id/approve",
  requireInvoiceAccess("approve"),
  (req, res) => {
    const existing = db
      .prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`)
      .get(req.params.id, req.tenant!.localTenantId) as InvoiceRow | undefined;

    if (!existing) {
      res.status(404).json({ error: "Invoice not found" });
      return;
    }
    if (existing.status !== "pending_approval") {
      res.status(409).json({ error: "Only pending invoices can be approved" });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE invoices SET status = 'approved', approved_by_user_id = ?, updated_at = ? WHERE id = ?`,
    ).run(req.user!.localUserId, now, existing.id);

    const row = db
      .prepare(`SELECT * FROM invoices WHERE id = ?`)
      .get(existing.id) as InvoiceRow;
    res.json({ invoice: mapInvoice(row) });
  },
);

invoicesRouter.post(
  "/:id/reject",
  requireInvoiceAccess("approve"),
  (req, res) => {
    const existing = db
      .prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`)
      .get(req.params.id, req.tenant!.localTenantId) as InvoiceRow | undefined;

    if (!existing) {
      res.status(404).json({ error: "Invoice not found" });
      return;
    }
    if (existing.status !== "pending_approval") {
      res.status(409).json({ error: "Only pending invoices can be rejected" });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE invoices SET status = 'rejected', updated_at = ? WHERE id = ?`,
    ).run(now, existing.id);

    const row = db
      .prepare(`SELECT * FROM invoices WHERE id = ?`)
      .get(existing.id) as InvoiceRow;
    res.json({ invoice: mapInvoice(row) });
  },
);

invoicesRouter.post(
  "/:id/authorize",
  requireInvoiceAccess("authorize"),
  (req, res) => {
    const existing = db
      .prepare(`SELECT * FROM invoices WHERE id = ? AND tenant_id = ?`)
      .get(req.params.id, req.tenant!.localTenantId) as InvoiceRow | undefined;

    if (!existing) {
      res.status(404).json({ error: "Invoice not found" });
      return;
    }
    if (existing.status !== "approved") {
      res.status(409).json({ error: "Only approved invoices can be authorized" });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE invoices SET status = 'authorized', authorized_by_user_id = ?, updated_at = ? WHERE id = ?`,
    ).run(req.user!.localUserId, now, existing.id);

    const row = db
      .prepare(`SELECT * FROM invoices WHERE id = ?`)
      .get(existing.id) as InvoiceRow;
    res.json({ invoice: mapInvoice(row) });
  },
);
