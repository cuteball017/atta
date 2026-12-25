import { NextResponse } from "next/server";
import { requireAdmin } from "@/utils/supabaseServer";

const MAX_LEAD_TIME = 60 * 60 * 24;

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const body = await req.json().catch(() => null);
    if (!body || (body.leadTime === undefined || body.leadTime === null)) {
      return NextResponse.json({ error: "leadTime is required" }, { status: 400 });
    }

    const raw = body.leadTime;
    const leadTimeNumber = typeof raw === "string" ? parseFloat(raw) : raw;
    if (typeof leadTimeNumber !== "number" || !Number.isFinite(leadTimeNumber) || leadTimeNumber < 0 || leadTimeNumber > MAX_LEAD_TIME) {
      return NextResponse.json(
        { error: "leadTime must be a valid number" },
        { status: 400 }
      );
    }

    const { error } = await supabase.from("evaluation_factor").insert({
      lead_time: leadTimeNumber,
    });

    if (error) {
      console.error("Evaluation factor insert error");
      return NextResponse.json({ error: "保存に失敗しました" }, { status: 500 });
    }

    return NextResponse.json({ response: "success" });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
