import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { admin } from "@/lib/admin";
import { stripe } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!stripe) return NextResponse.json({ error: "Stripe not configured" }, { status: 400 });
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  if (event.type === "checkout.session.completed") {
    const qid = (event.data.object as Stripe.Checkout.Session).metadata?.quest_id;
    if (qid) await admin.from("quests").update({ funded: true }).eq("id", qid);
  }
  return NextResponse.json({ received: true });
}
