import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserPool,
  type CognitoUserSession,
} from "amazon-cognito-identity-js";
import { AUTH_MODE } from "./config";
import type { SessionUser } from "./types";

let pool: CognitoUserPool | null = null;
function getPool() {
  if (!pool) {
    const UserPoolId = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID;
    const ClientId = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID;
    if (!UserPoolId || !ClientId) throw new Error("Cognito env vars not configured");
    pool = new CognitoUserPool({ UserPoolId, ClientId });
  }
  return pool;
}

export const isStubMode = () => AUTH_MODE === "stub";

export type SignInResult =
  | { success: true; user: SessionUser }
  | { success: false; error?: string; newPasswordRequired?: boolean };

// Holds the user between a NEW_PASSWORD_REQUIRED challenge and its completion.
let pendingUser: CognitoUser | null = null;

function toUser(payload: Record<string, unknown>): SessionUser {
  const groups = payload["cognito:groups"];
  return {
    email: (payload.email as string) ?? "",
    userId: (payload.sub as string) ?? "",
    tenantId: (payload["custom:tenantId"] as string) ?? "",
    roles: Array.isArray(groups) ? groups : typeof groups === "string" ? groups.split(",") : [],
  };
}

export function signIn(email: string, password: string): Promise<SignInResult> {
  return new Promise((resolve) => {
    const user = new CognitoUser({ Username: email, Pool: getPool() });
    user.setAuthenticationFlowType("USER_SRP_AUTH");
    user.authenticateUser(new AuthenticationDetails({ Username: email, Password: password }), {
      onSuccess: (s) => resolve({ success: true, user: toUser(s.getIdToken().decodePayload()) }),
      onFailure: (err) => resolve({ success: false, error: err.message }),
      newPasswordRequired: () => {
        pendingUser = user;
        resolve({ success: false, newPasswordRequired: true });
      },
    });
  });
}

export function completeNewPassword(newPassword: string): Promise<SignInResult> {
  return new Promise((resolve) => {
    if (!pendingUser) return resolve({ success: false, error: "No pending password challenge" });
    pendingUser.completeNewPasswordChallenge(
      newPassword,
      {},
      {
        onSuccess: (s) => {
          pendingUser = null;
          resolve({ success: true, user: toUser(s.getIdToken().decodePayload()) });
        },
        onFailure: (err) => resolve({ success: false, error: err.message }),
      },
    );
  });
}

export function signOut() {
  try {
    getPool().getCurrentUser()?.signOut();
  } catch {
    /* not configured / not signed in */
  }
}

function currentSession(): Promise<CognitoUserSession | null> {
  return new Promise((resolve) => {
    try {
      const user = getPool().getCurrentUser();
      if (!user) return resolve(null);
      user.getSession((err: Error | null, s: CognitoUserSession | null) =>
        resolve(err || !s || !s.isValid() ? null : s),
      );
    } catch {
      resolve(null);
    }
  });
}

export const getIdToken = async () => (await currentSession())?.getIdToken().getJwtToken() ?? null;
export const getCurrentUser = async () => {
  const s = await currentSession();
  return s ? toUser(s.getIdToken().decodePayload()) : null;
};
