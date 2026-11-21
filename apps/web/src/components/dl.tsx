import type { ReactNode } from "react";

export const Dt = ({ children }: { children: ReactNode }) => (
  <dt className="font-semibold text-muted-foreground">{children}</dt>
);
export const Dd = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <dd className={`m-0 ${className}`}>{children}</dd>
);
