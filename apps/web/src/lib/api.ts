import type {
  AuthSession,
  CreateInvoiceInput,
  Invoice,
  InvoiceAction,
  UpdateInvoiceInput,
  UserProfile,
} from "@aurabooks/shared";

const TOKEN_KEY = "aurabooks_token";
const TENANT_KEY = "aurabooks_tenant";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }

  get isAccessDenied(): boolean {
    return this.status === 403 || this.code === "OPENAURA_ACCESS_DENIED";
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredTenantId(): string | null {
  return localStorage.getItem(TENANT_KEY);
}

export function storeSession(token: string, tenantId: string) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(TENANT_KEY, tenantId);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TENANT_KEY);
}

async function api<T>(
  path: string,
  options: RequestInit & { tenantId?: string } = {},
): Promise<T> {
  const { tenantId, headers, ...rest } = options;
  const token = getStoredToken();
  const res = await fetch(path, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(tenantId ? { "X-Tenant-Id": tenantId } : {}),
      ...headers,
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`,
      res.status,
      typeof data.code === "string" ? data.code : undefined,
      data,
    );
  }
  return data as T;
}

export const client = {
  listDemoAccounts: () =>
    api<{
      accounts: Array<{
        email: string;
        name: string;
        role: string;
        tenantId: string;
        tenantName: string;
      }>;
    }>("/api/auth/demo-accounts"),

  login: (email: string, tenantId: string) =>
    api<AuthSession>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, tenantId }),
    }),

  me: (tenantId: string) =>
    api<{ user: UserProfile }>("/api/auth/me", { tenantId }),

  listTenants: () =>
    api<{ tenants: Array<{ id: string; name: string }> }>("/api/auth/tenants"),

  listInvoices: (tenantId: string) =>
    api<{ invoices: Invoice[] }>(`/api/tenants/${tenantId}/invoices`, {
      tenantId,
    }),

  createInvoice: (tenantId: string, input: CreateInvoiceInput) =>
    api<{ invoice: Invoice }>(`/api/tenants/${tenantId}/invoices`, {
      method: "POST",
      tenantId,
      body: JSON.stringify(input),
    }),

  updateInvoice: (tenantId: string, id: string, input: UpdateInvoiceInput) =>
    api<{ invoice: Invoice }>(`/api/tenants/${tenantId}/invoices/${id}`, {
      method: "PATCH",
      tenantId,
      body: JSON.stringify(input),
    }),

  deleteInvoice: (tenantId: string, id: string) =>
    api<void>(`/api/tenants/${tenantId}/invoices/${id}`, {
      method: "DELETE",
      tenantId,
    }),

  submitInvoice: (tenantId: string, id: string) =>
    api<{ invoice: Invoice }>(`/api/tenants/${tenantId}/invoices/${id}/submit`, {
      method: "POST",
      tenantId,
    }),

  approveInvoice: (tenantId: string, id: string) =>
    api<{ invoice: Invoice }>(`/api/tenants/${tenantId}/invoices/${id}/approve`, {
      method: "POST",
      tenantId,
    }),

  rejectInvoice: (tenantId: string, id: string) =>
    api<{ invoice: Invoice }>(`/api/tenants/${tenantId}/invoices/${id}/reject`, {
      method: "POST",
      tenantId,
    }),

  authorizeInvoice: (tenantId: string, id: string) =>
    api<{ invoice: Invoice }>(
      `/api/tenants/${tenantId}/invoices/${id}/authorize`,
      { method: "POST", tenantId },
    ),
};

export function can(user: UserProfile | null, action: InvoiceAction): boolean {
  return Boolean(user?.permissions.includes(action));
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).format(cents / 100);
}

export function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

export function accessDeniedMessage(
  action: InvoiceAction,
  role: string | null | undefined,
): string {
  return (
    `Access denied — OpenAura blocked "${action}" on resource "invoices". ` +
    `Your role (${role ?? "unknown"}) does not have permission for this action. ` +
    `Orange controls are visible for the demo but are not actionable for this user.`
  );
}
