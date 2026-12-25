// Centralised, server-only access to required environment variables.
//
// Under Cloudflare Workers + OpenNext, `process.env` is populated only when
// `nodejs_compat` is on and `compatibility_date >= 2025-04-01` (see
// wrangler.jsonc). Reading keys through these helpers means a missing value
// fails fast with an actionable message instead of an opaque downstream error.
//
// NEVER import this from a client component — it touches server-only secrets.

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(
      `Missing required environment variable: ${name}. ` +
        `Set it in .env.local (local) or as a Worker secret (deployed). ` +
        `See README.md.`
    );
  }
  return value;
}

function optional(name: string, fallback = ""): string {
  const value = process.env[name];
  return value && value.trim() !== "" ? value : fallback;
}

export const serverEnv = {
  gemini: {
    get apiKey() {
      return required("GEMINI_API_KEY");
    },
    get model() {
      // Default model; override via env.
      return optional("GEMINI_MODEL", "gemini-2.5-flash");
    },
  },
  mfa: {
    get issuer() {
      return optional("MFA_ISSUER", "atta-staff");
    },
  },
  rememberDevice: {
    get days() {
      const raw = optional("REMEMBER_DEVICE_DAYS", "14");
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : 14;
    },
    get secret() {
      return required("REMEMBER_DEVICE_SECRET");
    },
  },
} as const;
