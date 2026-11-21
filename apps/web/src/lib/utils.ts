import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export function formatBytes(n: number): string {
  if (n === 0) return "0 B";
  const i = Math.floor(Math.log(n) / Math.log(1024));
  return `${parseFloat((n / Math.pow(1024, i)).toFixed(1))} ${["B", "KB", "MB", "GB"][i]}`;
}
