import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Evidence Vault",
  description: "Multi-tenant evidence management system",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="m-0 px-8 py-4">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
