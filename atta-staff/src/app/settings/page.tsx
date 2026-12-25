import { createClient } from "@/utils/supabase/server";
import SettingsView from "./settingsView";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return <SettingsView email={user?.email ?? ""} />;
}
