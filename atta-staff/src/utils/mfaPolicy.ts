// Switch for MFA (two-factor) enforcement.
//
// When `true`, both gates require aal2 (a TOTP code has been entered):
//   - page gate → src/middleware.ts                       (redirects to /auth/mfa[/enroll])
//   - API gate  → src/utils/supabaseServer.ts requireUser() (401 without aal2)
// When `false`, staff sign in with their password only.
//
// Typed as `boolean` (not the literal type) so both branches keep being
// type-checked whichever value is set.
export const MFA_ENFORCED: boolean = false;
