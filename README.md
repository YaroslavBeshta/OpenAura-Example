# AuraBooks — OpenAura demo

**AuraBooks is not a production invoice product.** It is a small multitenant demoware app whose only job is to show how [OpenAura](https://github.com/YaroslavBeshta/OpenAura) works as an authorization data plane.

Your app still owns login, invoices, and workflows. OpenAura stores users, tenants, roles, and permissions, then answers one question on every sensitive action:

> May this user perform this **action** on this **resource** inside this **tenant**?

AuraBooks calls that check (`POST /access/check`) from the API before create / update / delete / approve / authorize / view on invoices.

![Operator clicking Authorize — OpenAura access denied](docs/images/operator-access-denied.png)

*Operator role in Contoso Retail: Authorize and Delete are orange (“no access”). Clicking Authorize produces a live OpenAura denial banner.*

---

## Prerequisite: OpenAura

This repo does **not** run OpenAura for you. Start [OpenAura](https://github.com/YaroslavBeshta/OpenAura) separately first (its own Postgres, migrations, and API).

From the OpenAura repository:

```bash
cp .env.example .env
# Set BOOTSTRAP_ADMIN_API_KEY in that .env, then:
docker compose up --build
```

Confirm it is up (default port **8080**):

```bash
curl -s http://localhost:8080/healthz
# {"status":"ok"}
```

Put the same admin key into this project's `.env` as `OPENAURA_ADMIN_API_KEY`, and set `OPENAURA_URL` if OpenAura is not on `http://localhost:8080`.

---

## What the orange controls mean

For demoware clarity, the UI **does not hide** actions the current role cannot perform. Every invoice action stays on screen so you can compare roles side by side.

| UI cue | Meaning |
|---|---|
| **Normal button** (green / ghost / red outline) | Your role is allowed this action on resource `invoices`. The API will call OpenAura and expect `allowed: true`. |
| **Orange button + “NO ACCESS”** | Your role is **not** allowed this action. The control is still clickable on purpose. |
| **Orange “OpenAura access denied” banner** | You clicked a denied control (or the API rejected you). OpenAura returned `allowed: false`. |

Orange is **not** a soft warning about invoice status (draft vs approved). It means: **permission missing for this role on this resource.**

### What happens on a failed permission check

1. The browser still sends the request (demo mode always exercises the real path).
2. AuraBooks middleware calls OpenAura:

   ```http
   POST /access/check
   X-API-Version: 1
   X-API-Key: <app-key>

   {
     "user_id": "<openaura-user-uuid>",
     "tenant_id": "<openaura-tenant-uuid>",
     "resource": "invoices",
     "action": "authorize"
   }
   ```

3. OpenAura responds with HTTP 200 and `{ "allowed": false }` (denial is not a 4xx from OpenAura).
4. AuraBooks turns that into **HTTP 403** and a clear error, for example:

   > Access denied by OpenAura: your role (operator) cannot "authorize" the "invoices" resource in this tenant. OpenAura POST /access/check returned allowed: false.

Try it: sign in as **operator**, click **Authorize** or **Delete** — both are orange and should fail. Sign in as **manager** — those same buttons are normal and succeed (when the invoice workflow allows it).

---

## Roles seeded for this demo

Resource name in OpenAura: **`invoices`**

| Role | Allowed actions |
|---|---|
| **Manager** | create, update, delete, view, approve, **authorize** |
| **Operator** | create, update, view, approve |
| **Analyst** | view only |

| Email | Role |
|---|---|
| `manager@aurabooks.dev` | manager |
| `operator@aurabooks.dev` | operator |
| `analyst@aurabooks.dev` | analyst |

Tenants: **Northwind Trading**, **Contoso Retail**. Each demo user has the same role in both tenants.

Invoice workflow (separate from RBAC):  
`draft` → submit → `pending_approval` → approve/reject → `approved` → authorize (manager) → `authorized`

---

## Quick start

With OpenAura already running:

```bash
cp .env.example .env
# Match OPENAURA_ADMIN_API_KEY to OpenAura's BOOTSTRAP_ADMIN_API_KEY
# Adjust OPENAURA_URL if needed

npm install
npm run seed          # creates OpenAura app, roles, permissions, demo users
npm run dev:api       # http://localhost:3001
npm run dev:web       # http://localhost:5173
```

`npm run seed` writes `OPENAURA_APP_API_KEY` into `.env`.

Invoice rows live in a local **SQLite** file (`DATABASE_PATH`, default `./data/aurabooks.db`). That database is only for AuraBooks app data — authorization state lives in OpenAura.

---

## How the pieces fit together

```
Browser (React)  →  AuraBooks API (Express)  →  OpenAura (access/check)
                         │
                         └─ SQLite (invoice rows only)
```

1. **Seed** registers the `invoices` resource, actions, roles, tenants, users, and role assignments inside OpenAura, and maps those IDs locally.
2. **Login** is demo-only (pick email + tenant). AuraBooks issues a JWT that includes the OpenAura `user_id`.
3. **Every invoice mutation** goes through `requireInvoiceAccess(action)` which calls OpenAura. The UI may already paint a button orange from the known role matrix, but the **source of truth** for the 403 is still OpenAura.

---

## Project layout

```
apps/api            Express API, OpenAura client, seed script
apps/web            React demoware UI (orange = no access)
packages/shared     Shared roles, actions, types
data/               Local SQLite DB for invoices (gitignored *.db)
docs/images/        Screenshots used in this README
```

---

## Config

See `.env.example`. Important variables:

| Variable | Purpose |
|---|---|
| `OPENAURA_URL` | Running OpenAura base URL (default `http://localhost:8080`) |
| `OPENAURA_ADMIN_API_KEY` | Admin key on that OpenAura instance (seed creates the app) |
| `OPENAURA_APP_API_KEY` | App key used for access checks (set by seed) |
| `DATABASE_PATH` | AuraBooks SQLite file for invoices |
| `JWT_SECRET` | Signs AuraBooks demo sessions |

---

## Learn more about OpenAura

- Repo: [YaroslavBeshta/OpenAura](https://github.com/YaroslavBeshta/OpenAura)
- Getting started: [docs/tutorials/getting-started.md](https://github.com/YaroslavBeshta/OpenAura/blob/main/docs/tutorials/getting-started.md)
- Checking access from a backend: [docs/how-to/check-access.md](https://github.com/YaroslavBeshta/OpenAura/blob/main/docs/how-to/check-access.md)
