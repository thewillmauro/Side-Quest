import { NextResponse } from "next/server";
import { generateText } from "ai";
import { admin } from "@/lib/admin";

export const runtime = "nodejs";
export const maxDuration = 30;
const MODEL = process.env.PICK_MODEL || "anthropic/claude-haiku-4.5";

// AI picks the 3 quests (sponsor conversations) that fit this builder best.
export async function POST(req: Request) {
  const { id } = await req.json();
  const { data: me } = await admin.from("profiles").select("name,building,need").eq("id", id).single();
  if (!me) return NextResponse.json({ error: "no profile" }, { status: 404 });
  const { data: quests } = await admin.from("quests").select("id,title,detail,points,sponsors(name,wants)");
  if (!quests?.length) return NextResponse.json({ picks: 0 });

  type Q = { id: string; title: string; detail: string | null; sponsors: { name: string; wants: string | null } | null };
  const qs = quests as unknown as Q[];
  let picks: { quest_id: string; reason: string }[] = [];

  try {
    const { text } = await generateText({
      model: MODEL,
      prompt: `You match builders at a NYC hackathon with real problems posted by sponsors. Solving one wins points and starts a relationship with that sponsor.
Builder: ${me.name}.${me.building ? ` About them: ${me.building}.` : " We know nothing else about them, so pick a varied, beginner-friendly mix."}
Quests:
${qs.map((q, i) => `${i}. [${q.sponsors?.name}] ${q.title} — ${q.detail ?? ""} (sponsor wants to meet: ${q.sponsors?.wants ?? "anyone"})`).join("\n")}
Pick the 3 problems this builder is best placed to solve, preferring different sponsors. For each, write one punchy sentence (max 18 words, no emojis) on why they are the right person for it.
Return ONLY JSON: [{"i": number, "reason": string}]`,
    });
    const arr = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)) as { i: number; reason: string }[];
    picks = arr.filter((x) => qs[x.i]).slice(0, 3).map((x) => ({ quest_id: qs[x.i].id, reason: String(x.reason) }));
  } catch (e) {
    console.error("AI pick failed, using fallback", e);
  }
  if (picks.length === 0) {
    const seen = new Set<string>();
    picks = qs.filter((q) => { const s = q.sponsors?.name ?? ""; if (seen.has(s)) return false; seen.add(s); return true; })
      .slice(0, 3).map((q) => ({ quest_id: q.id, reason: me.building ? `${q.sponsors?.name} wants to meet people building things like ${me.building}.` : `${q.sponsors?.name} wants builders like you on this one.` }));
  }

  await admin.from("picks").upsert(picks.map((p) => ({ profile_id: id, ...p })));
  return NextResponse.json({ picks: picks.length });
}
