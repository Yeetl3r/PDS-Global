import type { NextRequest } from "next/server";

/**
 * Extract the client IP safely for rate limiting and abuse triage.
 *
 * Prefer single-value headers overwritten by the platform or reverse proxy
 * (`cf-connecting-ip`, `x-real-ip`) over `x-forwarded-for`. When falling back
 * to `x-forwarded-for`, take the rightmost non-empty entry appended by the
 * trusted edge proxy rather than the leftmost entry, which unauthenticated
 * clients can spoof to bypass per-IP rate limits.
 */
export function getClientIp(req: NextRequest): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }

  return "0.0.0.0";
}

/**
 * Verify a Cloudflare Turnstile token when TURNSTILE_SECRET_KEY is configured.
 * Fails open on network errors so a third-party captcha outage does not block
 * borrowers, while rejecting missing or invalid tokens whenever enabled.
 */
export async function verifyTurnstile(
  token: string | undefined,
  ip: string,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true; // captcha not enabled
  if (!token) return false;
  try {
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret, response: token, remoteip: ip }),
      },
    );
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return true; // fail open - captcha outage must not block borrowers
  }
}
