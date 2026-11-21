"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { completeNewPassword, signIn } from "@/lib/cognito";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser, stubMode } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [needsNewPassword, setNeedsNewPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (stubMode) router.replace("/cases");
  }, [stubMode, router]);
  if (stubMode) return null;

  async function run(fn: () => ReturnType<typeof signIn>, failMsg: string) {
    setError(null);
    setSubmitting(true);
    try {
      const r = await fn();
      if (!r.success && r.newPasswordRequired) setNeedsNewPassword(true);
      else if (r.success) {
        await refreshUser();
        router.replace("/cases");
      } else setError(r.error ?? failMsg);
    } catch (e) {
      setError(e instanceof Error ? e.message : failMsg);
    } finally {
      setSubmitting(false);
    }
  }

  const onSignIn = (e: FormEvent) => {
    e.preventDefault();
    return run(() => signIn(email, password), "Sign in failed");
  };
  const onNewPassword = (e: FormEvent) => {
    e.preventDefault();
    return run(() => completeNewPassword(newPassword), "Password change failed");
  };

  return (
    <Card className="max-w-[400px] mx-auto mt-16">
      <CardContent className="pt-6">
        <h2 className="mt-0 mb-6 text-xl font-semibold">Sign In</h2>
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {needsNewPassword ? (
          <form onSubmit={onNewPassword}>
            <p className="text-muted-foreground text-sm mb-4">You must set a new password before continuing.</p>
            <div className="mb-6 space-y-1.5">
              <Label htmlFor="newPassword">New Password</Label>
              <Input
                id="newPassword"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                autoComplete="new-password"
              />
            </div>
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? "Setting password..." : "Set Password & Continue"}
            </Button>
          </form>
        ) : (
          <form onSubmit={onSignIn}>
            <div className="mb-4 space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="username"
              />
            </div>
            <div className="mb-6 space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
            </div>
            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? "Signing in..." : "Sign In"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
