"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { useToast } from "@/components/ToastProvider";
import { authClient } from "@/lib/authClient";
import type { PublicUser, UserRole } from "@/types/auth";

interface AuthContextValue {
  user: PublicUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapSessionUser(raw: Record<string, unknown> | undefined | null): PublicUser | null {
  if (!raw || typeof raw.id !== "string" || typeof raw.email !== "string") {
    return null;
  }
  const role: UserRole = raw.role === "ADMIN" ? "ADMIN" : "USER";
  return {
    id: raw.id,
    name: typeof raw.name === "string" ? raw.name : "",
    email: raw.email,
    phone: typeof raw.phone === "string" ? raw.phone : null,
    emailVerified: Boolean(raw.emailVerified),
    role,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending, refetch } = authClient.useSession();
  const toast = useToast();

  const user = useMemo(
    () => mapSessionUser(session?.user as Record<string, unknown> | undefined),
    [session]
  );

  const refreshUser = useCallback(async () => {
    await refetch();
  }, [refetch]);

  const logout = useCallback(async () => {
    try {
      await authClient.signOut();
      toast.info("Signed out", "Your session has been closed.");
    } catch {
      toast.error("Sign out failed", "Unable to close your session.");
    } finally {
      await refetch();
    }
  }, [refetch, toast]);

  return (
    <AuthContext.Provider value={{ user, loading: isPending, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
