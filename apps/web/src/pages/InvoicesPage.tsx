import { useEffect, useState } from "react";
import type {
  CreateInvoiceInput,
  Invoice,
  InvoiceAction,
  UpdateInvoiceInput,
} from "@aurabooks/shared";
import {
  ApiError,
  accessDeniedMessage,
  can,
  client,
  formatMoney,
  statusLabel,
} from "../lib/api";
import { useAuth } from "../lib/auth";
import { InvoiceFormModal } from "../components/InvoiceFormModal";

type DemoAction = {
  key: string;
  label: string;
  permission: InvoiceAction;
  className?: string;
  run: (invoice: Invoice) => Promise<unknown>;
  openEdit?: boolean;
};

export function InvoicesPage() {
  const { user, logout, switchTenant } = useAuth();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [tenants, setTenants] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modal, setModal] = useState<
    | { mode: "create" }
    | { mode: "edit"; invoice: Invoice }
    | null
  >(null);

  const tenantId = user!.tenantId;

  async function refresh() {
    const [inv, ten] = await Promise.all([
      client.listInvoices(tenantId),
      client.listTenants(),
    ]);
    setInvoices(inv.invoices);
    setTenants(ten.tenants);
  }

  useEffect(() => {
    setError(null);
    setAccessDenied(false);
    refresh().catch((err: Error) => setError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  function showError(err: unknown, action?: InvoiceAction) {
    if (err instanceof ApiError && err.isAccessDenied) {
      setAccessDenied(true);
      setError(
        err.message ||
          accessDeniedMessage(action ?? "view", user!.role),
      );
      return;
    }
    setAccessDenied(false);
    setError(err instanceof Error ? err.message : "Action failed");
  }

  async function runAction(
    id: string,
    permission: InvoiceAction,
    fn: () => Promise<unknown>,
  ) {
    setBusyId(id);
    setError(null);
    setAccessDenied(false);
    try {
      // Always hit the API — even when the UI already knows the role lacks
      // permission — so the demo surfaces a real OpenAura denial.
      await fn();
      await refresh();
    } catch (err) {
      showError(err, permission);
    } finally {
      setBusyId(null);
    }
  }

  function onDeniedClick(action: InvoiceAction) {
    setAccessDenied(true);
    setError(accessDeniedMessage(action, user!.role));
  }

  async function onSave(input: CreateInvoiceInput | UpdateInvoiceInput) {
    if (modal?.mode === "create") {
      await client.createInvoice(tenantId, input as CreateInvoiceInput);
    } else if (modal?.mode === "edit") {
      await client.updateInvoice(tenantId, modal.invoice.id, input);
    }
    setModal(null);
    await refresh();
  }

  const rowActions: DemoAction[] = [
    {
      key: "edit",
      label: "Edit",
      permission: "update",
      className: "ghost",
      openEdit: true,
      run: async () => undefined,
    },
    {
      key: "submit",
      label: "Submit",
      permission: "update",
      className: "ghost",
      run: (inv) => client.submitInvoice(tenantId, inv.id),
    },
    {
      key: "approve",
      label: "Approve",
      permission: "approve",
      run: (inv) => client.approveInvoice(tenantId, inv.id),
    },
    {
      key: "reject",
      label: "Reject",
      permission: "approve",
      className: "danger",
      run: (inv) => client.rejectInvoice(tenantId, inv.id),
    },
    {
      key: "authorize",
      label: "Authorize",
      permission: "authorize",
      // Keep authorized (allowed) styling on-brand — not orange.
      // Orange is reserved for role-denied (.denied) controls.
      run: (inv) => client.authorizeInvoice(tenantId, inv.id),
    },
    {
      key: "delete",
      label: "Delete",
      permission: "delete",
      className: "danger",
      run: (inv) => client.deleteInvoice(tenantId, inv.id),
    },
  ];

  const canCreate = can(user, "create");

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-mark">
          Aura<span>Books</span>
        </div>
        <div className="topbar-meta">
          <select
            aria-label="Tenant"
            value={tenantId}
            onChange={(e) => {
              switchTenant(e.target.value).catch((err: Error) =>
                setError(err.message),
              );
            }}
            style={{
              border: "1px solid var(--line)",
              borderRadius: 10,
              padding: "0.4rem 0.6rem",
              background: "white",
            }}
          >
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <span className={`pill role-${user!.role}`}>{user!.role}</span>
          <span className="pill">{user!.name}</span>
          <button className="btn ghost small" type="button" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      <main className="main">
        <div className="page-head">
          <div>
            <h1>Invoices</h1>
            <p>
              Demo mode: every action is visible.{" "}
              <span className="denied-inline">Orange</span> means your role
              lacks OpenAura permission on resource <code>invoices</code> —
              click one to see the live access denial.
            </p>
          </div>
          <button
            className={`btn ${canCreate ? "" : "denied"}`.trim()}
            type="button"
            title={
              canCreate
                ? "Create invoice"
                : accessDeniedMessage("create", user!.role)
            }
            onClick={() => {
              if (!canCreate) {
                onDeniedClick("create");
                // Still call the API so OpenAura denial is exercised.
                void runAction("create", "create", () =>
                  client.createInvoice(tenantId, {
                    customerName: "Demo blocked create",
                    amountCents: 100,
                  }),
                );
                return;
              }
              setModal({ mode: "create" });
            }}
          >
            New invoice
            {!canCreate && <span className="denied-tag">no access</span>}
          </button>
        </div>

        <div className="demo-legend" role="note">
          <span className="demo-swatch" />
          <span>
            <strong>Orange = not actionable for role “{user!.role}”</strong>
            {" — "}
            UI still shows the control; OpenAura{" "}
            <code>POST /access/check</code> returns{" "}
            <code>allowed: false</code>.
          </span>
        </div>

        {error && (
          <div
            className={`error-banner ${accessDenied ? "access-denied" : ""}`}
            role="alert"
          >
            {accessDenied && (
              <div className="error-banner-label">OpenAura access denied</div>
            )}
            {error}
          </div>
        )}

        <div className="panel">
          {invoices.length === 0 ? (
            <div className="empty">No invoices in this tenant yet.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th className="hide-sm">Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td>{inv.number}</td>
                    <td>{inv.customerName}</td>
                    <td className="money">
                      {formatMoney(inv.amountCents, inv.currency)}
                    </td>
                    <td className="hide-sm">
                      <span className={`status ${inv.status}`}>
                        {statusLabel(inv.status)}
                      </span>
                    </td>
                    <td>
                      <div className="row-actions">
                        {rowActions.map((action) => {
                          const allowed = can(user, action.permission);
                          return (
                            <button
                              key={action.key}
                              className={`btn small ${action.className ?? ""} ${
                                allowed ? "" : "denied"
                              }`.trim()}
                              type="button"
                              disabled={busyId === inv.id}
                              title={
                                allowed
                                  ? action.label
                                  : accessDeniedMessage(
                                      action.permission,
                                      user!.role,
                                    )
                              }
                              onClick={() => {
                                if (action.openEdit) {
                                  if (!allowed) {
                                    onDeniedClick(action.permission);
                                    void runAction(inv.id, action.permission, () =>
                                      client.updateInvoice(tenantId, inv.id, {
                                        notes: inv.notes,
                                      }),
                                    );
                                    return;
                                  }
                                  setModal({ mode: "edit", invoice: inv });
                                  return;
                                }
                                void runAction(inv.id, action.permission, () =>
                                  action.run(inv),
                                );
                              }}
                            >
                              {action.label}
                              {!allowed && (
                                <span className="denied-tag">no access</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>

      {modal && (
        <InvoiceFormModal
          mode={modal.mode}
          initial={modal.mode === "edit" ? modal.invoice : undefined}
          onClose={() => setModal(null)}
          onSave={onSave}
        />
      )}
    </div>
  );
}
