import { createClient } from "@/utils/supabase/server";
import { displayName } from "@/utils/displayName";
import HomeView from "./homeView";

export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const name = displayName(user);

  return <HomeView name={name} />;
}
