import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

// Lightweight endpoint used by client-side visibility checks
// (e.g., tab returns to foreground) to confirm a valid session exists.
export async function GET() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) {
      return NextResponse.json({ error: "no-session" }, { status: 401 });
    }
    return NextResponse.json({ user: { id: data.user.id, email: data.user.email } });
  } catch {
    return NextResponse.json({ error: "server-error" }, { status: 500 });
  }
}
