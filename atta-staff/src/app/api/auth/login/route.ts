import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

// Email/password sign-in. Self sign-up is disabled at the Supabase project
// level (accounts are issued by an administrator), so there is no register
// endpoint. After this succeeds the client does a full reload; middleware then
// routes the user to the MFA step if their session is not yet aal2.
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email : null;
    const password = typeof body?.password === "string" ? body.password : null;

    if (!email || !password) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Session cookies are written by the SSR helper's setAll().
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
