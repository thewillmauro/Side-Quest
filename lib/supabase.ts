import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export type Sponsor = { id: string; slug: string; name: string; color: string; emoji: string; wants: string | null };
export type Quest = { id: string; sponsor_id: string; title: string; detail: string | null; points: number; created_at: string; bounty_cents: number; funded: boolean };
export type Profile = {
  id: string; name: string; building: string; need: string; created_at: string;
  avatar_url?: string | null; luma_url?: string | null; opt_in?: boolean;
};
export type Pick = { profile_id: string; quest_id: string; reason: string | null };
export type Completion = { id: string; profile_id: string; quest_id: string; answer: string; status: "submitted" | "won"; created_at: string; awarded_at: string | null; paid_out: boolean };
export const PROFILE_COLS = "id,name,building,need,created_at,avatar_url,luma_url,opt_in";

export const usd = (cents: number) => `$${Math.round(cents / 100).toLocaleString()}`;
