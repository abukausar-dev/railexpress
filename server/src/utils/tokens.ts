import { createHash, randomBytes } from "node:crypto";

export interface OpaqueTokenPair {
  rawToken: string;
  tokenHash: string;
}

export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateOpaqueToken(byteLength: number = 32): OpaqueTokenPair {
  const rawToken = randomBytes(byteLength).toString("hex");
  return {
    rawToken,
    tokenHash: hashToken(rawToken),
  };
}
