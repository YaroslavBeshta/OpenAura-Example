import { Router } from "express";
import { z } from "zod";
import {
  RolePermissions,
  type RoleName,
  type UserProfile,
} from "@aurabooks/shared";
import { db } from "../db.js";
import {
  permissionsFor,
  requireAuth,
  requireTenant,
  signToken,
} from "../middleware/auth.js";

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  tenantId: z.string().min(1),
});

authRouter.get("/demo-accounts", (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.email, u.name, u.role_name AS role, t.id AS tenantId, t.name AS tenantName
       FROM local_users u
       CROSS JOIN local_tenants t
       ORDER BY t.name, u.role_name`,
    )
    .all() as Array<{
    email: string;
    name: string;
    role: RoleName;
    tenantId: string;
    tenantName: string;
  }>;

  // Demo: each user is assigned to every tenant with their fixed role.
  // Seed creates one assignment per (user, tenant) in OpenAura.
  res.json({ accounts: users });
});

authRouter.post("/login", (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { email, tenantId } = parsed.data;

  const user = db
    .prepare(
      `SELECT id, openaura_user_id, email, name, role_name
       FROM local_users WHERE lower(email) = lower(?)`,
    )
    .get(email) as
    | {
        id: string;
        openaura_user_id: string;
        email: string;
        name: string;
        role_name: RoleName;
      }
    | undefined;

  if (!user) {
    res.status(401).json({ error: "Unknown email. Use a seeded demo account." });
    return;
  }

  const tenant = db
    .prepare(`SELECT id, name FROM local_tenants WHERE id = ?`)
    .get(tenantId) as { id: string; name: string } | undefined;

  if (!tenant) {
    res.status(404).json({ error: "Tenant not found" });
    return;
  }

  const token = signToken({
    id: user.id,
    email: user.email,
    name: user.name,
    roleName: user.role_name,
    openauraUserId: user.openaura_user_id,
  });

  const profile: UserProfile = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role_name,
    tenantId: tenant.id,
    tenantName: tenant.name,
    permissions: permissionsFor(user.role_name),
  };

  res.json({ token, user: profile });
});

authRouter.get("/me", requireAuth, requireTenant, (req, res) => {
  const profile: UserProfile = {
    id: req.user!.localUserId,
    email: req.user!.email,
    name: req.user!.name,
    role: req.user!.roleName,
    tenantId: req.tenant!.localTenantId,
    tenantName: req.tenant!.name,
    permissions: [...RolePermissions[req.user!.roleName]],
  };
  res.json({ user: profile });
});

authRouter.get("/tenants", requireAuth, (_req, res) => {
  const tenants = db
    .prepare(`SELECT id, name FROM local_tenants ORDER BY name`)
    .all() as Array<{ id: string; name: string }>;
  res.json({ tenants });
});
