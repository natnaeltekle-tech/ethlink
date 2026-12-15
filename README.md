# Eth-Links

Ethiopian local-services marketplace (Next.js App Router, Supabase, Capacitor, Gemini, Tailwind). Customers find and book providers; payments go through **Chapa** and are held in escrow until the job is done.

## Architecture

- **App**: Next.js App Router with server actions for bookings, services, payments, chat, and admin workflows.
- **Data**: Supabase Postgres with RLS, storage, realtime messages, and SQL migrations in `supabase/migrations`.
- **Payments**: Chapa only (no cash or manual confirmation). `lib/chapa.ts` is the only file that talks to Chapa and runs in one of three modes:
  - **live** — `CHAPA_SECRET_KEY` is set.
  - **sandbox** — no live key, `CHAPA_SANDBOX_SECRET` set (always on in `next dev` and tests). Nothing leaves the server; the ledger is real.
  - **disabled** — neither is set in production: checkout, payouts and refunds refuse to run.
- **Escrow**: a payment is held until the customer marks the job complete, the 48h auto-release cron runs, or an admin resolves a dispute. Eth-Links keeps a **7% commission** (`commission_rules`); the rest becomes the provider's balance, paid out via Chapa transfers. Refunds go back through Chapa and are only shown as refunded once Chapa confirms them.
- **AI**: Gemini-powered search extraction with rule-based fallback.
- **PWA / Android**: Capacitor loads the live site (`https://ethlink-app.vercel.app`) in a WebView.

## Environment

Copy `.env.example` to `.env.local` and set real values. Never commit secrets.

Payment-related variables:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_BASE_URL` | Public site URL, e.g. `https://ethlink-app.vercel.app` (used for callbacks, canonical URLs and share images) |
| `CHAPA_SECRET_KEY` / `CHAPA_PUBLIC_KEY` | Live Chapa keys |
| `CHAPA_WEBHOOK_SECRET` | Verifies the `x-chapa-signature` HMAC on webhooks |
| `CHAPA_TRANSFER_APPROVAL_SECRET` | Verifies payout transfer-approval callbacks |
| `CHAPA_SANDBOX_SECRET` | 32+ random chars; enables sandbox mode on a production build without live keys |
| `CHAPA_API_VERSION` | `v1` (default, api.chapa.co) or `v2` (api.chapa.global) |
| `CRON_SECRET` | Auth for the Vercel crons (`/api/cron/*`) |

See `.env.example` for the full list (Supabase, admin, Gemini, Upstash, Sentry, Resend).

## Local Setup

```bash
npm install
npm run dev
```

```bash
npm run security:check
npm test
npm run build
```

Regenerate the web icons and share image (`public/icon-*.png`, `app/opengraph-image.jpg`) with `npm run assets:web`, and the Android icons/splash with `npm run assets:android`. Both render from `assets/logo-mark.svg`.

## Deployment

1. Set production env vars on Vercel (no secrets in git), including `NEXT_PUBLIC_BASE_URL`.
2. Apply Supabase migrations in order (`supabase/migrations`).
3. In the Chapa dashboard set:
   - Webhook URL: `${NEXT_PUBLIC_BASE_URL}/api/webhooks/chapa`
   - Transfer approval URL: `${NEXT_PUBLIC_BASE_URL}/api/webhooks/chapa/transfer-approval`
4. Optional: Upstash for distributed rate limits; Sentry DSN for error monitoring.
