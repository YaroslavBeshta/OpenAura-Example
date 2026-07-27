import { config } from "../config.js";

export class OpenAuraError extends Error {
  constructor(
    message: string,
    public status: number,
    public body?: unknown,
  ) {
    super(message);
    this.name = "OpenAuraError";
  }
}

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  apiKey?: string;
}

async function request<T>(
  path: string,
  { method = "GET", body, apiKey }: RequestOptions = {},
): Promise<T> {
  const key = apiKey ?? config.openaura.appApiKey;
  if (!key) {
    throw new OpenAuraError(
      "OPENAURA_APP_API_KEY is not set. Run npm run seed first.",
      500,
    );
  }

  const res = await fetch(`${config.openaura.url}${path}`, {
    method,
    headers: {
      "X-API-Version": "1",
      "X-API-Key": key,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `OpenAura ${method} ${path} failed (${res.status})`;
    throw new OpenAuraError(message, res.status, data);
  }

  return data as T;
}

export interface OaUser {
  id: string;
  email: string;
  metadata?: Record<string, unknown>;
}

export interface OaTenant {
  id: string;
  metadata?: Record<string, unknown>;
}

export interface OaRole {
  id: string;
  metadata?: Record<string, unknown>;
}

export interface OaResource {
  id: string;
  name: string;
}

export interface OaAction {
  id: string;
  name: string;
}

export interface OaApp {
  id: string;
  name: string;
}

export interface OaApiKey {
  id: string;
  key?: string;
  name?: string;
}

export const openaura = {
  health: async () => {
    const res = await fetch(`${config.openaura.url}/healthz`);
    if (!res.ok) throw new OpenAuraError("OpenAura unhealthy", res.status);
    return (await res.json()) as { status: string };
  },

  adminCreateApp: (name: string, metadata?: Record<string, unknown>) =>
    request<OaApp>("/admin/apps", {
      method: "POST",
      body: { name, metadata },
      apiKey: config.openaura.adminApiKey,
    }),

  adminCreateAppKey: (appId: string, name: string) =>
    request<OaApiKey>(`/admin/apps/${appId}/api_keys`, {
      method: "POST",
      body: { name },
      apiKey: config.openaura.adminApiKey,
    }),

  createUser: (email: string, metadata?: Record<string, unknown>) =>
    request<OaUser>("/users", { method: "POST", body: { email, metadata } }),

  listUsers: () => request<{ users: OaUser[] }>("/users"),

  createTenant: (metadata?: Record<string, unknown>) =>
    request<OaTenant>("/tenants", { method: "POST", body: { metadata } }),

  createRole: (metadata?: Record<string, unknown>) =>
    request<OaRole>("/roles", { method: "POST", body: { metadata } }),

  createResource: (name: string, metadata?: Record<string, unknown>) =>
    request<OaResource>("/resources", {
      method: "POST",
      body: { name, metadata },
    }),

  createAction: (name: string, metadata?: Record<string, unknown>) =>
    request<OaAction>("/actions", { method: "POST", body: { name, metadata } }),

  grantPermission: (roleId: string, resourceId: string, actionId: string) =>
    request(`/roles/${roleId}/permissions`, {
      method: "POST",
      body: { resource_id: resourceId, action_id: actionId },
    }),

  assignRole: (userId: string, roleId: string, tenantId: string) =>
    request("/roleassignments", {
      method: "POST",
      body: { user_id: userId, role_id: roleId, tenant_id: tenantId },
    }),

  checkAccess: async (input: {
    userId: string;
    tenantId: string;
    resource: string;
    action: string;
  }): Promise<boolean> => {
    const result = await request<{ allowed: boolean }>("/access/check", {
      method: "POST",
      body: {
        user_id: input.userId,
        tenant_id: input.tenantId,
        resource: input.resource,
        action: input.action,
      },
    });
    return result.allowed;
  },
};
