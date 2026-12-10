import { NextResponse } from "next/server";
import { admin } from "@/lib/admin";
import { stripe, site } from "@/lib/stripe";

// Winner claims cash. First time: Stripe Connect Express onboarding. Then: transfer.
export async function POST(req: Request) {
  const { completionId, token } = await req.json();
  const { data: u } = await admin.auth.getUser(token);
  const uid = u.user?.id;
  if (!uid) return NextResponse.json({ error: "Join first" }, { status: 401 });

  const { data: c } = await admin.from("completions").select("id,profile_id,status,paid_out,quests(title,bounty_cents,funded)").eq("id", completionId).single();
  const q = (c as unknown as { quests: { title: string; bounty_cents: number; funded: boolean } } | null)?.quests;
  if (!c || c.profile_id !== uid) return NextResponse.json({ error: "Not yours" }, { status: 403 });
  if (c.status !== "won") return NextResponse.json({ error: "Not awarded yet" }, { status: 400 });
  if (!q?.funded) return NextResponse.json({ error: "The sponsor hasn't funded this prize yet" }, { status: 400 });
  if (c.paid_out) return NextResponse.json({ ok: true, paid: true });

  if (!stripe) { // demo mode
    await admin.from("completions").update({ paid_out: true }).eq("id", completionId);
    return NextResponse.json({ ok: true, paid: true });
  }

  const { data: me } = await admin.from("profiles").select("name,stripe_account").eq("id", uid).single();
  let acct = me?.stripe_account as string | null;
  if (!acct) {
    const a = await stripe.accounts.create({ type: "express", capabilities: { transfers: { requested: true } }, business_profile: { name: me?.name } });
    acct = a.id;
    await admin.from("profiles").update({ stripe_account: acct }).eq("id", uid);
  }
  const account = await stripe.accounts.retrieve(acct);
  if (!account.details_submitted || account.capabilities?.transfers !== "active") {
    const link = await stripe.accountLinks.create({ account: acct, type: "account_onboarding",
      refresh_url: `${site()}/me`, return_url: `${site()}/me?claim=${completionId}` });
    return NextResponse.json({ url: link.url });
  }
  let t;
  try {
    t = await stripe.transfers.create({ amount: q.bounty_cents, currency: "usd", destination: acct,
      description: `Side Quest prize: ${q.title}` }, { idempotencyKey: `prize-${completionId}` });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Stripe transfer failed" }, { status: 500 });
  }
  await admin.from("completions").update({ paid_out: true, transfer_id: t.id }).eq("id", completionId);
  return NextResponse.json({ ok: true, paid: true });
}
