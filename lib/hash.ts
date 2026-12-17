import { createHash } from "node:crypto";

const DEFAULT_DEV_SALT = "pds-global-dev-salt";
const INSECURE_PLACEHOLDER_SALTS = new Set([
  "",
  "change-me-in-production",
  DEFAULT_DEV_SALT,
]);

function resolveIpHashSalt(): string {
  const raw = process.env.IP_HASH_SALT?.trim() ?? "";
  if (process.env.NODE_ENV === "production") {
    if (INSECURE_PLACEHOLDER_SALTS.has(raw)) {
      throw new Error(
        "IP_HASH_SALT must be set to a non-default secret in production.",
      );
    }
    return raw;
  }
  return raw || DEFAULT_DEV_SALT;
}

/**
 * Salted, truncated SHA-256 of the client IP (or identifier). Fails closed in
 * production when IP_HASH_SALT is unset or left at a placeholder value; falls
 * back to a development salt outside production.
 */
export function hashIp(ip: string): string {
  const salt = resolveIpHashSalt();
  return createHash("sha256")
    .update(`${salt}|${ip}`)
    .digest("hex")
    .slice(0, 32);
}

/** Mask a mobile number for logs: keeps last 4 digits only. */
export function maskMobile(mobile: string): string {
  return mobile.replace(/\d(?=\d{4})/g, "•");
}

/** Mask a PAN for logs/notifications previews: ABCDE1234F → AB•••••••F. */
export function maskPan(pan: string): string {
  if (pan.length < 3) return "•••";
  return pan[0] + pan[1] + "•".repeat(pan.length - 3) + pan[pan.length - 1];
}
