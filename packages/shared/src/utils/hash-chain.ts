/**
 * Canonical JSON: stable key ordering for hash chain.
 * Keys sorted alphabetically at every level.
 */
export function canonicalJson(obj: unknown): string {
  return JSON.stringify(obj, (_, value) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.keys(value)
        .sort()
        .reduce<Record<string, unknown>>((sorted, key) => {
          sorted[key] = (value as Record<string, unknown>)[key];
          return sorted;
        }, {});
    }
    return value;
  });
}

/**
 * Compute eventHash = SHA256(prevHash + canonicalPayload)
 * Works in both Node.js and browser environments.
 */
export async function computeEventHash(
  prevHash: string,
  payload: {
    evidenceId: string;
    seq: number;
    eventTime: string;
    eventType: string;
    actor: string;
    details: Record<string, unknown>;
  },
): Promise<string> {
  const canonical = canonicalJson(payload);
  const input = prevHash + canonical;

  // Use Node.js crypto if available, fallback to Web Crypto
  if (typeof globalThis.crypto?.subtle !== "undefined") {
    const encoder = new TextEncoder();
    const data = encoder.encode(input);
    const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  // Node.js fallback
  const { createHash } = await import("crypto");
  return createHash("sha256").update(input).digest("hex");
}
