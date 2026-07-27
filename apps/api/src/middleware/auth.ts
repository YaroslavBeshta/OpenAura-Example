import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import {
  INVOICE_RESOURCE,
  RolePermissions,
  type InvoiceAction,
  type RoleName,
} from "@aurabooks/shared";
import { config } from "../config.js";
import { db } from "../db.js";
import { openaura, OpenAuraError } from "../openaura/client.js";

export interface AuthUser {
  localUserId: string;
  openauraUserId: string;
  email: string;
  name: string;
  roleName: RoleName;
}

export interface AuthTenant {
  localTenantId: string;
  openauraTenantId: string;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      tenant?: AuthTenant;
    }
  }
}

interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: RoleName;
  openauraUserId: string;
}

export function signToken(user: {
  id: string;
  email: string;
  name: string;
  roleName: RoleName;
  openauraUserId: string;
}): string {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.roleName,
    openauraUserId: user.openauraUserId,
  };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: "12h" });
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing bearer token" });
    return;
  }

  try {
    const payload = jwt.verify(
      header.slice(7),
      config.jwtSecret,
    ) as JwtPayload;

    const row = db
      .prepare(
        `SELECT id, openaura_user_id, email, name, role_name
         FROM local_users WHERE id = ?`,
      )
      .get(payload.sub) as
      | {
          id: string;
          openaura_user_id: string;
          email: string;
          name: string;
          role_name: RoleName;
        }
      | undefined;

    if (!row) {
      res.status(401).json({ error: "Unknown user" });
      return;
    }

    req.user = {
      localUserId: row.id,
      openauraUserId: row.openaura_user_id,
      email: row.email,
      name: row.name,
      roleName: row.role_name,
    };
    next();
  } catch {
    res.status(401).json({ error: "Invalid token" });
  }
}

export function requireTenant(req: Request, res: Response, next: NextFunction) {
  const tenantId =
    (req.headers["x-tenant-id"] as string | undefined) ??
    (typeof req.query.tenantId === "string" ? req.query.tenantId : undefined) ??
    req.params.tenantId;

  if (!tenantId) {
    res.status(400).json({ error: "X-Tenant-Id header is required" });
    return;
  }

  const row = db
    .prepare(
      `SELECT id, openaura_tenant_id, name FROM local_tenants WHERE id = ?`,
    )
    .get(tenantId) as
    | { id: string; openaura_tenant_id: string; name: string }
    | undefined;

  if (!row) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }

  req.tenant = {
    localTenantId: row.id,
    openauraTenantId: row.openaura_tenant_id,
    name: row.name,
  };
  next();
}

/** Enforce OpenAura access for invoices.<action> in the current tenant. */
export function requireInvoiceAccess(action: InvoiceAction) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !req.tenant) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    try {
      const allowed = await openaura.checkAccess({
        userId: req.user.openauraUserId,
        tenantId: req.tenant.openauraTenantId,
        resource: INVOICE_RESOURCE,
        action,
      });

      if (!allowed) {
        res.status(403).json({
          error:
            `Access denied by OpenAura: your role (${req.user.roleName}) cannot ` +
            `"${action}" the "${INVOICE_RESOURCE}" resource in this tenant. ` +
            `OpenAura POST /access/check returned allowed: false.`,
          code: "OPENAURA_ACCESS_DENIED",
          action,
          resource: INVOICE_RESOURCE,
          role: req.user.roleName,
          openaura: {
            check: "POST /access/check",
            allowed: false,
            user_id: req.user.openauraUserId,
            tenant_id: req.tenant.openauraTenantId,
          },
        });
        return;
      }

      next();
    } catch (err) {
      if (err instanceof OpenAuraError) {
        res.status(502).json({
          error: "Authorization service unavailable",
          detail: err.message,
        });
        return;
      }
      next(err);
    }
  };
}

export function permissionsFor(role: RoleName): InvoiceAction[] {
  return [...RolePermissions[role]];
}
