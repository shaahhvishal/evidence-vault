export const AUTH_MODE: "cognito" | "stub" =
  process.env.NEXT_PUBLIC_AUTH_MODE === "stub" ? "stub" : "cognito";
