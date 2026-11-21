"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

function Header() {
  const { user, loading, stubMode, logout } = useAuth();
  const router = useRouter();
  return (
    <header className="bg-gray-900 text-white px-6 py-3 -mx-8 -mt-4 mb-6 flex justify-between items-center">
      <h1 className="m-0 text-2xl font-bold">
        <a href="/cases" className="no-underline text-yellow-400 hover:text-yellow-300 transition-colors">
          Evidence Vault
        </a>
      </h1>
      {!loading && user && (
        <div className="flex items-center gap-3 text-sm">
          <span className="text-gray-300">
            {user.email}
            {stubMode && (
              <Badge
                variant="outline"
                className="ml-2 bg-yellow-400/20 text-yellow-300 border-yellow-500/50 text-[0.6875rem]"
              >
                DEV
              </Badge>
            )}
          </span>
          {!stubMode && (
            <Button
              variant="outline"
              size="sm"
              className="border-gray-600 text-gray-300 hover:bg-gray-800 hover:text-white"
              onClick={() => {
                logout();
                router.replace("/login");
              }}
            >
              Sign Out
            </Button>
          )}
        </div>
      )}
    </header>
  );
}

const PUBLIC_PATHS = ["/login", "/share"];

function AuthGuard({ children }: { children: ReactNode }) {
  const { user, loading, stubMode } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  useEffect(() => {
    if (!loading && !stubMode && !isPublic && !user) router.replace("/login");
  }, [user, loading, stubMode, isPublic, router]);

  if (loading) return <p className="text-muted-foreground">Loading...</p>;
  return stubMode || user || isPublic ? <>{children}</> : null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <Header />
      <main>
        <AuthGuard>{children}</AuthGuard>
      </main>
    </AuthProvider>
  );
}
