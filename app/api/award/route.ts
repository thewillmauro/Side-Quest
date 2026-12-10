import { NextResponse } from "next/server";
import { admin } from "@/lib/admin";

// Sponsor rep marks a submission as solved. Points only count once a sponsor awards them.
export async function POST(req: Request) {
  const { pin, completionId, slug } = await req.json();
  if ((process.env.SPONSOR_PIN || "1234") !== pin) return NextResponse.json({ error: "Wrong PIN" }, { status: 401 });
  const { data: c } = await admin.from("completions").select("id,quests(sponsors(slug))").eq("id", completionId).single();
  const owner = (c as unknown as { quests: { sponsors: { slug: string } } } | null)?.quests?.sponsors?.slug;
  if (!c || owner !== slug) return NextResponse.json({ error: "Not your problem" }, { status: 403 });
  await admin.from("completions").update({ status: "won", awarded_at: new Date().toISOString() }).eq("id", completionId);
  return NextResponse.json({ ok: true });
}
