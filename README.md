# Independent Moving Lead Gen

A near-zero-cost web app for a small moving company to capture its own local leads
instead of paying a moving-labor marketplace for dispatched jobs. Customers get an
instant price estimate; the lead is saved to a database and dispatch gets an
instant phone alert.

## How it works

```
Customer fills 3-step form ──▶ POST /api/leads
                                 1. Validate (same Zod schema as the browser)
                                 2. Price it   (src/lib/pricing.ts)
                                 3. Save it    (Supabase — never lose a lead)
                                 4. Alert      (Telegram and/or email-to-SMS)
                                    + optional Grok notes & suggested reply
                               ◀── returns quote → shown to customer
```

## Tech Stack
- **Framework:** Next.js 14 (App Router) + TypeScript
- **Styling:** Tailwind CSS + lightweight Shadcn-style primitives (no Radix dependency)
- **Validation:** Zod + React Hook Form (shared client/server schema, per-step validation)
- **Backend / API:** Next.js serverless API route
- **Storage:** Supabase (free tier), via its REST API — no SDK needed
- **Notifications:** Telegram bot (free, recommended) and/or email-to-SMS via Resend (backup)
- **AI assist (optional):** xAI Grok via the Responses API, plain `fetch`

## Project layout

| Path | What it does |
|---|---|
| `src/lib/schema.ts` | Form fields + validation rules (shared by browser and API) |
| `src/lib/pricing.ts` | Quote formula — **all numbers are placeholders, tune to real rates** |
| `src/lib/zips.ts` | ZIP → coordinates for the service area (used for distance pricing) |
| `src/lib/db.ts` | Saves leads to Supabase |
| `src/lib/notify.ts` | Sends the lead alert to dispatch |
| `src/lib/grok.ts` | Optional Grok notes + suggested customer reply added to the Telegram alert |
| `src/app/api/leads/route.ts` | Validate → price → save → alert |
| `src/components/lead-form/*` | The 3-step wizard |
| `src/lib/business.ts` | Business name/address/phone (NAP), review link, hours: **one place for all of it** |
| `src/content/locations.ts` | Local SEO city/service landing pages (e.g. `/labor-only-movers-columbus-wi`) |
| `src/app/review` | `yoursite.com/review` → redirects to the Google review form |
| `src/app/sitemap.ts`, `robots.ts` | Auto-generated sitemap including published city pages |
| `supabase/schema.sql` | Run once in Supabase to create the `leads` table |
| `docs/google-business-playbook.md` | Step-by-step Google Business Profile + local SEO plan |

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in:
   - **Supabase:** create a free project, run `supabase/schema.sql` in the SQL editor,
     then copy the project URL and **service role** key (Settings → API).
   - **Telegram alerts:** message `@BotFather` → `/newbot` → copy the token. Send your bot
     a message, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` to find your `chat.id`.
   - **Email-to-SMS (optional):** needs a domain verified in Resend. Note AT&T shut its
     gateway down in 2025 and others are unreliable — use as a backup only.
   - **Grok notes (optional):** set `XAI_API_KEY` (from console.x.ai). Each Telegram alert then
     ends with a one-line job summary, up to 3 things to confirm, and a drafted reply
     (a call script if the customer didn't opt in to texts). Nothing is sent to the customer
     automatically. Only job details and the first name go to xAI. If the key is missing, the
     call errors, or it takes over 7s, the alert goes out without the notes.
3. `npm run dev` → http://localhost:3000

Without Supabase/alert settings, dev mode still works: leads are printed to the terminal.
In production, a missing Supabase config makes the API return an error rather than silently drop leads.

## Deploy on Netlify

1. Sign in at app.netlify.com → **Add new site → Import an existing project → GitHub**.
2. Pick this repo. Netlify reads `netlify.toml`, so the build settings fill in themselves.
3. Click **Deploy**. You get a link like `https://your-site.netlify.app`.

The site runs live: add the Supabase and Telegram variables (and optionally `XAI_API_KEY`) in
Netlify under Project configuration → Environment variables. For a no-accounts demo (quotes work,
nothing is saved or sent), set `NEXT_PUBLIC_DEMO_MODE = "true"` in `netlify.toml`.

## Code reviews by Grok (for developers)

`.claude/settings.json` sets up the [Grok Build plugin for Claude Code](https://github.com/xai-org/grok-build-plugin-cc),
so Claude Code can hand code reviews on this repo to Grok. It only affects people working on the
code; the website doesn't use it.

One-time setup on your computer:

1. Install the Grok Build CLI: `curl -fsSL https://x.ai/cli/install.sh | bash`
   (Windows: `irm https://x.ai/cli/install.ps1 | iex`), then run `grok` once to sign in.
2. Open this folder in Claude Code and accept the prompt to install the `grok-build` plugin
   (or run `/plugin install grok-build@xai-grok-build`), then `/reload-plugins`.
3. Run `/grok-build:check`. It should say the CLI and sign-in are ready.

Then, in Claude Code:

| Command | What it does |
|---|---|
| `/grok-build:review --wait` | Grok reviews your uncommitted changes (read-only) |
| `/grok-build:review --base main` | Grok reviews everything on your branch vs `main` |
| `/grok-build:critique --wait` | Tougher design/risk critique of the same changes |
| `/grok-build:runs`, `/grok-build:show`, `/grok-build:stop` | Check, read or stop background reviews |

Reviews run Grok in read-only mode, so it can't change files. The plugin also has
`/grok-build:delegate`, which *can* edit files. Use that only on purpose.

## Before launch

- [ ] Replace the placeholder prices in `src/lib/pricing.ts` with the owner's real rates
- [ ] Fill `src/lib/zips.ts` with the ZIP codes actually served (unknown ZIPs get flagged `needs_review`)
- [ ] Fill in `src/lib/business.ts` (must match the Google Business Profile exactly)
- [ ] Write real content for at least 1–2 pages in `src/content/locations.ts` and set `draft: false`
- [ ] Deploy on a host whose free tier allows commercial use (e.g. Netlify, Cloudflare).
      Vercel's free Hobby plan is non-commercial only.
- [ ] Send a test lead and confirm it lands in Supabase and on the phone

## Roadmap ideas
- Owner dashboard to move leads through `new → contacted → quoted → booked → completed`
- Auto-text the customer their quote (Twilio; requires A2P 10DLC registration)
- Deposit / booking calendar to lock in dates
- Compare `quote_min/max` vs `final_price` to tune the pricing formula
