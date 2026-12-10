import { NextResponse } from "next/server";
import { admin } from "@/lib/admin";

// Sponsor rep view: submissions to review, who to go find, and leads.
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  if ((process.env.SPONSOR_PIN || "1234") !== sp.get("pin")) return NextResponse.json({ error: "Wrong PIN" }, { status: 401 });
  const { data: sponsor } = await admin.from("sponsors").select("*").eq("slug", sp.get("slug")).single();
  if (!sponsor) return NextResponse.json({ error: "No sponsor" }, { status: 404 });

  const { data: quests } = await admin.from("quests").select("id,title,points,bounty_cents,funded").eq("sponsor_id", sponsor.id).order("points", { ascending: false });
  const qids = (quests ?? []).map((q) => q.id);
  const none = ["00000000-0000-0000-0000-000000000000"];
  const [{ data: subs }, { data: picks }] = await Promise.all([
    admin.from("completions").select("*").in("quest_id", qids.length ? qids : none).order("created_at", { ascending: false }),
    admin.from("picks").select("profile_id,quest_id,reason").in("quest_id", qids.length ? qids : none),
  ]);
  const pids = [...new Set([...(subs ?? []), ...(picks ?? [])].map((x) => x.profile_id))];
  const { data: people } = await admin.from("profiles").select("id,name,building,need,avatar_url,luma_url,opt_in").in("id", pids.length ? pids : none);
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  const quest = new Map((quests ?? []).map((q) => [q.id, q]));
  const subbed = new Set((subs ?? []).map((c) => c.profile_id));

  const submissions = (subs ?? []).map((c) => {
    const p = byId.get(c.profile_id);
    return p && {
      id: c.id, status: c.status, answer: c.answer, at: c.created_at,
      quest: quest.get(c.quest_id)?.title, points: quest.get(c.quest_id)?.points,
      name: p.name, building: p.building, need: p.need, avatar_url: p.avatar_url,
      luma_url: p.opt_in ? p.luma_url : null, opt_in: p.opt_in,
    };
  }).filter(Boolean);

  const toFind = (picks ?? []).filter((p) => !subbed.has(p.profile_id)).map((p) => {
    const x = byId.get(p.profile_id);
    return x && { name: x.name, building: x.building, avatar_url: x.avatar_url, quest: quest.get(p.quest_id)?.title, why: p.reason };
  }).filter(Boolean);

  return NextResponse.json({ sponsor, quests, submissions, toFind });
}
