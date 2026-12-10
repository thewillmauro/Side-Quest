import Stripe from "stripe";
// No key = demo mode: funding and payouts happen instantly without Stripe.
export const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
export const site = () => process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
