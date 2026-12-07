import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, type User } from "./api";

type MeResponse = {
  user: User | null;
  admin: boolean;
  verification_pending?: boolean;
  intended_admin_email?: string;
  email_delivery_configured?: boolean;
  sessions_count?: number;
};

type AuthContextValue = {
  user: User | null;
  admin: boolean;
  loading: boolean;
  verificationPending: boolean;
  intendedAdminEmail?: string;
  emailDeliveryConfigured: boolean;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  signup: (payload: {
    email: string;
    password: string;
    full_name?: string;
  }) => Promise<{ user: User; verification?: { manual_link?: string | null } }>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MeResponse>({
    user: null,
    admin: false,
    email_delivery_configured: false,
  });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await api.get<MeResponse>("/api/auth/me");
      setState(me);
    } catch {
      setState({ user: null, admin: false, email_delivery_configured: false });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<{ user: User }>("/api/auth/login", { email, password });
      await refresh();
      return res.user;
    },
    [refresh],
  );

  const signup = useCallback(
    async (payload: { email: string; password: string; full_name?: string }) => {
      const res = await api.post<{
        user: User;
        verification?: { manual_link?: string | null; email_delivery_configured?: boolean };
      }>("/api/auth/signup", payload);
      await refresh();
      return res;
    },
    [refresh],
  );

  const logout = useCallback(async () => {
    await api.post("/api/auth/logout");
    setState({ user: null, admin: false, email_delivery_configured: false });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: state.user,
      admin: state.admin,
      loading,
      verificationPending: Boolean(state.user && !state.user.email_verified),
      intendedAdminEmail: state.intended_admin_email,
      emailDeliveryConfigured: Boolean(state.email_delivery_configured),
      refresh,
      login,
      signup,
      logout,
    }),
    [state, loading, refresh, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
