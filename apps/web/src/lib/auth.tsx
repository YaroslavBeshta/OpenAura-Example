import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { UserProfile } from "@aurabooks/shared";
import {
  clearSession,
  client,
  getStoredTenantId,
  getStoredToken,
  storeSession,
} from "./api";

interface AuthState {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, tenantId: string) => Promise<void>;
  switchTenant: (tenantId: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getStoredToken();
    const tenantId = getStoredTenantId();
    if (!token || !tenantId) {
      setLoading(false);
      return;
    }

    client
      .me(tenantId)
      .then((res) => setUser(res.user))
      .catch(() => clearSession())
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, tenantId: string) => {
    const session = await client.login(email, tenantId);
    storeSession(session.token, tenantId);
    setUser(session.user);
  }, []);

  const switchTenant = useCallback(async (tenantId: string) => {
    const token = getStoredToken();
    if (!token || !user) return;
    storeSession(token, tenantId);
    const res = await client.me(tenantId);
    setUser(res.user);
  }, [user]);

  const logout = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, switchTenant, logout }),
    [user, loading, login, switchTenant, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
