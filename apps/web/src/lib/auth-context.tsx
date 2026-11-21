"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { setTokenProvider } from "./api";
import { getCurrentUser, getIdToken, isStubMode, signOut } from "./cognito";
import type { SessionUser } from "./types";

interface AuthState {
  user: SessionUser | null;
  loading: boolean;
  stubMode: boolean;
  getToken: () => Promise<string | null>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const STUB_USER: SessionUser = {
  email: "dev@localhost",
  userId: "user-001",
  tenantId: "tenant-001",
  roles: ["ADMIN"],
};

const AuthContext = createContext<AuthState>({
  user: null,
  loading: true,
  stubMode: true,
  getToken: async () => null,
  logout: () => {},
  refreshUser: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const stubMode = isStubMode();
  const [user, setUser] = useState<SessionUser | null>(stubMode ? STUB_USER : null);
  const [loading, setLoading] = useState(!stubMode);

  const refreshUser = useCallback(async () => {
    if (stubMode) return setUser(STUB_USER);
    setUser(await getCurrentUser().catch(() => null));
  }, [stubMode]);

  useEffect(() => {
    if (stubMode) return;
    setTokenProvider(getIdToken);
    getCurrentUser()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, [stubMode]);

  const getToken = useCallback(async () => (stubMode ? null : getIdToken()), [stubMode]);
  const logout = useCallback(() => {
    if (!stubMode) signOut();
    setUser(null);
  }, [stubMode]);

  return (
    <AuthContext.Provider value={{ user, loading, stubMode, getToken, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}
