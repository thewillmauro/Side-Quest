# Side Quest 🗺️
Sponsors post real problems. Builders scan in, AI picks the 3 problems each person is best placed to solve, they submit solutions, sponsors award points live on the big screen, and sponsors walk away with warm leads.

## Pages
- `/live`: projector. QR code, leaderboard, live feed, sponsor engagement bars, "PROBLEM SOLVED" overlay with announcer voice. Click once to turn on sound. Press **F** for a 5-minute Final Round.
- `/join`: attendee signup (anonymous, Luma profile prefill, follow-up opt-in)
- `/me`: your AI-picked problems, submit a link or answer, watch for the win
- `/organizer`: organizer setup (PIN). Set the grand prizes for the top of the leaderboard (e.g. $10k / $5k / $2.5k) and which company puts up each one, add sponsors with their GitHub accounts, and add or edit their problems
- `/sponsor`: sponsor HQ (PIN). Review and award solutions, "Go find" list of builders the AI picked for your problems, leads with CSV copy (opted-in only)

## Setup (~10 min)
1. **Supabase**: new project → SQL Editor → run `supabase/schema.sql` (already set up? just run `supabase/prizes.sql` to add grand prizes and sponsor GitHub) (creates tables and seeds Supabase, Vercel and Codex with sample problems. Edit the seed to match the real sponsors).
   Authentication → Sign In / Providers → enable **Anonymous sign-ins**.
2. `npm install`, copy `.env.example` to `.env.local`, fill in keys and a `SPONSOR_PIN`.
3. **Vercel**: `npx vercel`, add the same env vars, set `NEXT_PUBLIC_SITE_URL` to the production URL, redeploy.
   AI picks use Vercel AI Gateway (no key needed on Vercel). If AI fails, everyone still gets one problem per sponsor.

## 💰 Stripe prizes (optional; demo mode without keys)
- Add `STRIPE_SECRET_KEY` (test mode) and turn on **Connect** in the Stripe dashboard.
- Webhook: `https://YOUR-URL/api/stripe-webhook`, event `checkout.session.completed` → `STRIPE_WEBHOOK_SECRET`.
- Sponsors fund prizes in Sponsor HQ → 💰 Prizes. Pay with test card **4000 0000 0000 0077** so the money is instantly available for payouts.
- Winners tap **Claim with Stripe**, finish Express onboarding (test data is fine), and the transfer goes through.

## Demo script
1. Open `/live`, click PRESS START. Room scans.
2. On your phone, open `/sponsor`, pick Supabase, enter the PIN.
3. Submit a solution from another phone → it shows up in Sponsor HQ → tap Award → the big screen explodes.
4. Close with: "Sponsors pay for events and leave with badge scans. Side Quest gives them solved problems and warm leads."
