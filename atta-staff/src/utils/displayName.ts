import type { User } from "@supabase/supabase-js";

// Best-effort display name for a staff member: a `name`/`full_name` set in user
// metadata, otherwise the local part of the email. Shown in the home greeting
// and on the registration form ("登録スタッフ"). Not persisted to the DB.
export function displayName(user: User | null | undefined): string {
  if (!user) return "";
  const meta = user.user_metadata ?? {};
  const fromMeta =
    (typeof meta.name === "string" && meta.name) ||
    (typeof meta.full_name === "string" && meta.full_name) ||
    "";
  if (fromMeta) return fromMeta;
  if (user.email) return user.email.split("@")[0];
  return "スタッフ";
}
