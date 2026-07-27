/**
 * Bootstraps OpenAura RBAC for AuraBooks and writes local id mappings.
 *
 * Prerequisites: a running OpenAura instance
 * (https://github.com/YaroslavBeshta/OpenAura) with an admin API key set
 * as OPENAURA_ADMIN_API_KEY in this project's .env.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  INVOICE_RESOURCE,
  InvoiceActions,
  RoleNames,
  RolePermissions,
  type RoleName,
} from "@aurabooks/shared";
import { config } from "./config.js";
import { db, setMeta } from "./db.js";
import { openaura } from "./openaura/client.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const envPath = path.join(root, ".env");

const DEMO_TENANTS = [
  { key: "northwind", name: "Northwind Trading" },
  { key: "contoso", name: "Contoso Retail" },
] as const;

const DEMO_USERS: Array<{
  email: string;
  name: string;
  role: RoleName;
}> = [
  { email: "manager@aurabooks.dev", name: "Morgan Manager", role: "manager" },
  { email: "operator@aurabooks.dev", name: "Olivia Operator", role: "operator" },
  { email: "analyst@aurabooks.dev", name: "Alex Analyst", role: "analyst" },
];

function upsertEnvKey(key: string, value: string) {
  let contents = "";
  if (fs.existsSync(envPath)) {
    contents = fs.readFileSync(envPath, "utf8");
  } else if (fs.existsSync(path.join(root, ".env.example"))) {
    contents = fs.readFileSync(path.join(root, ".env.example"), "utf8");
  }

  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, "m");
  if (re.test(contents)) {
    contents = contents.replace(re, line);
  } else {
    contents = `${contents.trimEnd()}\n${line}\n`;
  }
  fs.writeFileSync(envPath, contents);
  process.env[key] = value;
  config.openaura.appApiKey = value;
}

async function waitForOpenAura(attempts = 30) {
  for (let i = 0; i < attempts; i++) {
    try {
      await openaura.health();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error(
    `OpenAura not reachable at ${config.openaura.url}. ` +
      `Start OpenAura first: https://github.com/YaroslavBeshta/OpenAura`,
  );
}

async function main() {
  console.log("Waiting for OpenAura…");
  await waitForOpenAura();
  console.log("OpenAura is healthy.");

  // Clear local mapping tables (keep invoice demo data optional — wipe for clean seed)
  db.exec(`
    DELETE FROM invoices;
    DELETE FROM local_users;
    DELETE FROM local_tenants;
    DELETE FROM role_map;
    DELETE FROM app_meta;
  `);

  console.log("Creating OpenAura app…");
  const app = await openaura.adminCreateApp("aurabooks", {
    product: "AuraBooks",
    env: "dev",
  });
  setMeta("openaura_app_id", app.id);

  const appKey = await openaura.adminCreateAppKey(app.id, "aurabooks-api");
  if (!appKey.key) {
    throw new Error("OpenAura did not return an app API key");
  }
  upsertEnvKey("OPENAURA_APP_API_KEY", appKey.key);
  console.log("Wrote OPENAURA_APP_API_KEY to .env");

  // Resource + actions
  const resource = await openaura.createResource(INVOICE_RESOURCE, {
    description: "Tenant invoices",
  });
  setMeta("resource_invoices_id", resource.id);

  const actionIds: Record<string, string> = {};
  for (const action of Object.values(InvoiceActions)) {
    const created = await openaura.createAction(action);
    actionIds[action] = created.id;
    setMeta(`action_${action}_id`, created.id);
  }
  console.log("Registered invoices resource and actions.");

  // Roles + permissions
  const roleIds: Record<RoleName, string> = {
    manager: "",
    operator: "",
    analyst: "",
  };

  for (const roleName of Object.values(RoleNames)) {
    const role = await openaura.createRole({ name: roleName });
    roleIds[roleName] = role.id;
    db.prepare(
      `INSERT INTO role_map (role_name, openaura_role_id) VALUES (?, ?)`,
    ).run(roleName, role.id);

    for (const action of RolePermissions[roleName]) {
      await openaura.grantPermission(role.id, resource.id, actionIds[action]);
    }
    console.log(
      `Role ${roleName}: ${RolePermissions[roleName].join(", ")}`,
    );
  }

  // Tenants
  const tenantLocalIds: Record<string, string> = {};
  for (const t of DEMO_TENANTS) {
    const oaTenant = await openaura.createTenant({ name: t.name, slug: t.key });
    const localId = t.key;
    db.prepare(
      `INSERT INTO local_tenants (id, openaura_tenant_id, name) VALUES (?, ?, ?)`,
    ).run(localId, oaTenant.id, t.name);
    tenantLocalIds[t.key] = oaTenant.id;
    console.log(`Tenant ${t.name} → ${oaTenant.id}`);
  }

  // Users + assignments on every tenant
  for (const u of DEMO_USERS) {
    const oaUser = await openaura.createUser(u.email, { name: u.name });
    db.prepare(
      `INSERT INTO local_users (id, openaura_user_id, email, name, role_name)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(u.email.split("@")[0], oaUser.id, u.email, u.name, u.role);

    for (const t of DEMO_TENANTS) {
      await openaura.assignRole(oaUser.id, roleIds[u.role], tenantLocalIds[t.key]);
    }
    console.log(`User ${u.email} (${u.role}) assigned to all tenants`);
  }

  // Sample invoices for Northwind
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO invoices (
      id, tenant_id, number, customer_name, amount_cents, currency, status,
      notes, created_by_user_id, created_at, updated_at
    ) VALUES
      ('inv_demo_1', 'northwind', 'INV-0001', 'Blue Harbor Co.', 125000, 'USD', 'pending_approval', 'Q2 supplies', 'operator', ?, ?),
      ('inv_demo_2', 'northwind', 'INV-0002', 'Cedar Labs', 48000, 'USD', 'approved', 'Software renewal', 'operator', ?, ?),
      ('inv_demo_3', 'northwind', 'INV-0003', 'Maple Freight', 91000, 'USD', 'draft', NULL, 'manager', ?, ?)`,
  ).run(now, now, now, now, now, now);

  console.log("\nSeed complete.");
  console.log("Demo logins:");
  for (const u of DEMO_USERS) {
    console.log(`  ${u.role.padEnd(9)} ${u.email}`);
  }
  console.log("Tenants: northwind, contoso");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
