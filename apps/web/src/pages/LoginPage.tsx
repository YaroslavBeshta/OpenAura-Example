import { FormEvent, useEffect, useMemo, useState } from "react";
import { client } from "../lib/api";
import { useAuth } from "../lib/auth";

interface AccountOption {
  email: string;
  name: string;
  role: string;
  tenantId: string;
  tenantName: string;
}

export function LoginPage() {
  const { login } = useAuth();
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [email, setEmail] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    client
      .listDemoAccounts()
      .then((res) => {
        setAccounts(res.accounts);
        if (res.accounts[0]) {
          setEmail(res.accounts[0].email);
          setTenantId(res.accounts[0].tenantId);
        }
      })
      .catch((err: Error) =>
        setError(
          err.message.includes("fetch")
            ? "API unreachable. Start the API and run npm run seed."
            : err.message,
        ),
      );
  }, []);

  const tenants = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of accounts) map.set(a.tenantId, a.tenantName);
    return [...map.entries()];
  }, [accounts]);

  const users = useMemo(() => {
    const map = new Map<string, AccountOption>();
    for (const a of accounts) {
      if (!map.has(a.email)) map.set(a.email, a);
    }
    return [...map.values()];
  }, [accounts]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, tenantId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="brand-mark">
          Aura<span>Books</span>
        </div>
        <p className="lede">
          Multitenant invoices with roles enforced by{" "}
          <a href="https://github.com/YaroslavBeshta/OpenAura" target="_blank" rel="noreferrer">
            OpenAura
          </a>
          .
        </p>

        {error && <div className="error-banner">{error}</div>}

        <form className="form-grid" onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="email">Demo user</label>
            <select
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            >
              {users.map((u) => (
                <option key={u.email} value={u.email}>
                  {u.name} — {u.role}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="tenant">Tenant</label>
            <select
              id="tenant"
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              required
            >
              {tenants.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <button className="btn" type="submit" disabled={submitting || !email}>
            {submitting ? "Signing in…" : "Enter workspace"}
          </button>
        </form>

        <p className="hint">
          Demo UI shows every action. Orange controls mean your role lacks
          OpenAura permission on <code>invoices</code> — click them to see a
          live <code>allowed: false</code> denial. Manager can authorize &amp;
          delete; Operator can create/update/approve; Analyst is view-only.
        </p>
      </div>
    </div>
  );
}
