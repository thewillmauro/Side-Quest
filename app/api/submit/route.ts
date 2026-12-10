import { NextResponse } from "next/server";
import { admin } from "@/lib/admin";

// Attendee submits a solution (link or short answer) to a sponsor's problem.
export async function POST(req: Request) {
  const { questId, answer, token } = await req.json();
  const { data: u } = await admin.auth.getUser(token);
  const uid = u.user?.id;
  if (!uid) return NextResponse.json({ error: "Join first" }, { status: 401 });
  const text = String(answer ?? "").trim().slice(0, 1000);
  if (text.length < 3) return NextResponse.json({ error: "Add a link or a few words" }, { status: 400 });

  const { data: existing } = await admin.from("completions").select("id,status").eq("profile_id", uid).eq("quest_id", questId).maybeSingle();
  if (existing?.status === "won") return NextResponse.json({ error: "Already won this one!" }, { status: 400 });
  const { error } = existing
    ? await admin.from("completions").update({ answer: text, created_at: new Date().toISOString() }).eq("id", existing.id)
    : await admin.from("completions").insert({ profile_id: uid, quest_id: questId, answer: text });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
