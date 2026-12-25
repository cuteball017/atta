// "Remember this device for N days" — lets a browser skip the MFA step after a
// successful aal2 verification, for REMEMBER_DEVICE_DAYS.
//
// We store the last-MFA-pass timestamp in an httpOnly cookie, HMAC-signed with
// a server secret so the client can't forge or extend it. Verification is done
// in middleware on every protected navigation. Uses Web Crypto (SubtleCrypto),
// which is available in both the Workers runtime and Node, so the same code
// runs in middleware and route handlers.

import { serverEnv } from "@/utils/env";

export const REMEMBER_DEVICE_COOKIE = "atta_staff_rd";

const encoder = new TextEncoder();

async function hmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(serverEnv.rememberDevice.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Produce a signed token `"<timestampMs>.<hmacHex>"` for the given time. */
export async function signRememberToken(timestampMs: number): Promise<string> {
  const payload = String(timestampMs);
  const key = await hmacKey();
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `${payload}.${toHex(sig)}`;
}

/** Return the embedded timestamp if the signature is valid, else null. */
export async function verifyRememberToken(
  token: string | undefined | null
): Promise<number | null> {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);

  const key = await hmacKey();
  const expected = toHex(
    await crypto.subtle.sign("HMAC", key, encoder.encode(payload))
  );
  if (!timingSafeEqual(sig, expected)) return null;

  const ts = Number(payload);
  return Number.isFinite(ts) ? ts : null;
}

/**
 * True when `token` is validly signed AND its timestamp is within the
 * configured remember window. Pass `nowMs` for testability.
 */
export async function isRememberValid(
  token: string | undefined | null,
  nowMs: number
): Promise<boolean> {
  const ts = await verifyRememberToken(token);
  if (ts === null) return false;
  const days = serverEnv.rememberDevice.days;
  if (days <= 0) return false; // 0 disables the feature (forces MFA every time)
  const windowMs = days * 24 * 60 * 60 * 1000;
  return nowMs - ts < windowMs && nowMs - ts >= 0;
}

/** Max-age (seconds) for the cookie, matching the remember window. */
export function rememberCookieMaxAge(): number {
  return serverEnv.rememberDevice.days * 24 * 60 * 60;
}
