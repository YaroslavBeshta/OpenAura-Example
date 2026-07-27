/** Invoice resource + actions registered in OpenAura */
export const INVOICE_RESOURCE = "invoices" as const;

export const InvoiceActions = {
  create: "create",
  update: "update",
  delete: "delete",
  view: "view",
  approve: "approve",
  authorize: "authorize",
} as const;

export type InvoiceAction = (typeof InvoiceActions)[keyof typeof InvoiceActions];

export const RoleNames = {
  manager: "manager",
  operator: "operator",
  analyst: "analyst",
} as const;

export type RoleName = (typeof RoleNames)[keyof typeof RoleNames];

/** Permissions granted per role (OpenAura resource: invoices) */
export const RolePermissions: Record<RoleName, InvoiceAction[]> = {
  manager: ["create", "update", "delete", "view", "approve", "authorize"],
  operator: ["create", "update", "view", "approve"],
  analyst: ["view"],
};

export type InvoiceStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "authorized"
  | "rejected";

export interface Invoice {
  id: string;
  tenantId: string;
  number: string;
  customerName: string;
  amountCents: number;
  currency: string;
  status: InvoiceStatus;
  notes: string | null;
  createdByUserId: string;
  approvedByUserId: string | null;
  authorizedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateInvoiceInput {
  customerName: string;
  amountCents: number;
  currency?: string;
  notes?: string;
}

export interface UpdateInvoiceInput {
  customerName?: string;
  amountCents?: number;
  currency?: string;
  notes?: string | null;
}

export interface TenantSummary {
  id: string;
  name: string;
  role: RoleName | null;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: RoleName | null;
  tenantId: string;
  tenantName: string;
  permissions: InvoiceAction[];
}

export interface AuthSession {
  token: string;
  user: UserProfile;
}

export interface LoginRequest {
  email: string;
  tenantId: string;
}

export interface DemoAccount {
  email: string;
  name: string;
  role: RoleName;
  tenantName: string;
}
