import { NextResponse } from "next/server";
import { requireUser } from "@/utils/supabaseServer";

export const runtime = "nodejs";

// Upper bound (1 day in seconds) — guards against bad clocks / absurd values.
const MAX_LEAD_TIME = 60 * 60 * 24;

// Records the lead time (seconds) from when AI analysis starts to when the
// registration completes, into the `evaluation_factor` table. The form calls
// this best-effort right after a successful register, so a failure here never
// undoes the registration.
export async function POST(req: Request) {
  try {
    const auth = await requireUser();
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const body = await req.json().catch(() => null);
    if (!body || body.leadTime === undefined || body.leadTime === null) {
      return NextResponse.json({ error: "leadTime is required" }, { status: 400 });
    }

    const raw = body.leadTime;
    const leadTime = typeof raw === "string" ? parseFloat(raw) : raw;
    if (
      typeof leadTime !== "number" ||
      !Number.isFinite(leadTime) ||
      leadTime < 0 ||
      leadTime > MAX_LEAD_TIME
    ) {
      return NextResponse.json(
        { error: "leadTime must be a valid number" },
        { status: 400 }
      );
    }

    const { error } = await supabase
      .from("evaluation_factor")
      .insert({ lead_time: leadTime });

    if (error) {
      console.error("[evaluation-factor] insert error:", error.message);
      return NextResponse.json({ error: "保存に失敗しました" }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
