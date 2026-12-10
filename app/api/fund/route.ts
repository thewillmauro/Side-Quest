import { NextResponse } from "next/server";
import { admin } from "@/lib/admin";
import { stripe, site } from "@/lib/stripe";

// Sponsor funds the cash prize on one of their problems via Stripe Checkout.
export async function POST(req: Request) {
  const { pin, slug, questId } = await req.json();
  if ((process.env.SPONSOR_PIN || "1234") !== pin) return NextResponse.json({ error: "Wrong PIN" }, { status: 401 });
  const { data: q } = await admin.from("quests").select("id,title,bounty_cents,funded,sponsors(slug,name)").eq("id", questId).single();
  const sp = (q as unknown as { sponsors: { slug: string; name: string } } | null)?.sponsors;
  if (!q || sp?.slug !== slug) return NextResponse.json({ error: "Not your problem" }, { status: 403 });
  if (q.funded) return NextResponse.json({ ok: true });

  if (!stripe) { // demo mode
    await admin.from("quests").update({ funded: true }).eq("id", questId);
    return NextResponse.json({ ok: true });
  }
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: q.bounty_cents,
      product_data: { name: `Side Quest prize: ${q.title}`, description: `${sp?.name} bounty at Builder Day NYC` } } }],
    metadata: { quest_id: q.id },
    success_url: `${site()}/sponsor?funded=1`,
    cancel_url: `${site()}/sponsor`,
  });
  return NextResponse.json({ url: session.url });
}
