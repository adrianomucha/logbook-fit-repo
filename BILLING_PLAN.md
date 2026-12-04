# Paid plans: how coaches pay

Written 2026-12-04, after the pricing decision in `JANUARY_RELEASE.md`
section 0. Nothing here is built yet; section 7 of that file is the checklist.

## The decision in short

- Free through the January launch. No charge on February 1.
- Prices and the founding price published by February 1, with an email to
  every beta coach.
- Billing built in February, live in March together with open registration.
- New coaches from March: a 30-day free trial, no card up front.
- Beta coaches: free until April 1, 2027, then the founding price for as long
  as they keep their account.
- A coach who doesn't pay goes read-only. Nothing is deleted.

## Who pays, and for what

- **Coaches pay. Clients never do.** The iPhone app is client-only and shows
  no prices, plans or buy links anywhere. That keeps it a free companion to a
  paid web tool, which Apple allows without in-app purchase (App Review
  Guideline 3.1.3(f)), as long as the app neither sells nor points to a sale.
- **Tiers by active clients,** as coaching platforms usually price, each a
  flat monthly amount (amounts are yours to decide). A coach's bill only
  changes when they choose a different tier, never by surprise.
- **Active client** means an `ACTIVE` coach-client relationship, not counting
  the sample client (`src/lib/sample-client.ts`). Pending invites count toward
  the limit when a new invite is sent, so the limit can't be overshot by
  inviting many at once.
- **Monthly only** at first. An annual option (two months free is the usual
  offer) can come later without changing anything below.

## How the price lock works

The promise is "a founding price, lower than the regular one, for as long as
they stay". Two pieces make it hold.

**1. Stripe never moves an existing subscription.** A subscription stays on
the Price it started with until we deliberately switch it. So:

- Stripe holds two price lists, each Price found by a lookup key rather than
  a hard-coded id: `coach_<tier>_monthly` (regular) and
  `founding_<tier>_monthly` (founding).
- Raising regular prices later: create a new Price and move the regular lookup
  key onto it. New subscriptions get the new price; existing coaches stay
  where they are unless we choose to move them, with notice. That protects
  regular coaches too.
- Founding lookup keys are never moved, and founding Prices are never edited
  or archived. That is the lock.

**2. Our database says who is founding.** A `foundingCoach` flag on
`CoachProfile` decides which price list a coach is shown at checkout and when
changing tier. It is set:

- by a one-off migration, for every coach account that exists the day
  registration opens;
- at signup, for anyone whose waitlist row is older than that day (they
  joined during the beta and only waited for an invite). This is the
  generous reading of "coaches who join during the beta"; drop it if you
  want the line to be accounts only.

Rules that follow from it, to state in the terms:

- Moving up or down a tier keeps the founding price for the new tier.
- Cancelling and coming back later keeps it, because it belongs to the
  account. Deleting the account ends it.
- The terms name the actual founding amounts, not just "lower".

## How charging works

Stripe Billing, using Stripe's hosted pages so we build almost no payment UI
and never touch card numbers.

- **Stripe Checkout** for the first subscription: card entry, tax, receipt.
  Our route picks the Price by lookup key (tier plus founding flag), reuses
  or creates the Stripe customer, turns on automatic tax, and sets
  `client_reference_id` to the coach profile id. If the coach is still inside
  their free period, it sets `trial_end` to the end of that period, so a beta
  coach who subscribes in March is first charged on April 1, not that day.
- **Stripe Customer Portal** for card changes, cancelling and invoices.
- **Tier changes from our own Billing screen,** not the portal, because only
  we know the coach's client count and founding status. The route swaps the
  subscription's Price (the founding one if they're founding) and Stripe
  prorates the difference. It refuses a tier below their active clients; to
  go down, they end clients first.
- **One webhook** (`/api/webhooks/stripe`, next to the existing
  `webhooks/cal`) keeps our database in step: checkout completed, subscription
  created, updated and deleted, invoice paid and payment failed. It verifies
  Stripe's signature on the raw body, and is safe to receive twice (it upserts
  by subscription id), since Stripe retries anything that isn't a 2xx.
- **Failed payments:** Stripe's Smart Retries try the card over about two
  weeks and email the coach (turn on its failed-payment, card-expiring and
  receipt emails in Stripe's settings). Access stays on during the retries.
  When Stripe gives up, the subscription ends and the coach goes read-only.
- **Cancelling** takes effect at the end of the paid month. No partial refunds
  by default; refund by hand from Stripe when it's the right thing to do.

## The one access rule

One function, in `packages/shared`, answers "does this coach have full
access right now?": yes if the account is exempt, or still inside its free
period, or the subscription is active or being retried. Otherwise read-only.
Everything below asks that function, so the rule lives in one place.

Where it is enforced (on the server, not only in the UI):

- **`withCoach`** in `src/lib/middleware/withAuth.ts`, the wrapper the
  coach-only routes already go through: a read-only coach's writes get a 402
  with a plain message. Reads still work, so they can see and export
  everything. The billing routes, `/api/account/*` and account deletion
  (`/api/me`) don't use the wrapper, so they stay open.
- **`/api/messages`**, which both roles share and which doesn't use
  `withCoach`: the same check when the sender is a coach.
- **Invite route:** refuses an invite past the tier's client limit, with an
  upgrade prompt. No limit during the free period.
- **Check-in cron:** skips read-only coaches, so their clients aren't sent
  check-ins nobody will answer.

What read-only means for clients: nothing changes in the app. They keep the
plan they have and can keep logging, so nobody's training stops overnight.
That also keeps billing out of the iPhone app entirely. (Web and native
parity: billing screens are coach-only and the native app is client-only, so
there is no app screen to mirror.)

## Data model

One migration on `CoachProfile`:

| Field | Meaning |
|-------|---------|
| `freeUntil` | End of free access. Signup plus 30 days for new coaches; April 1, 2027 for beta coaches. |
| `foundingCoach` | Which price list they get. See above. |
| `billingExempt` | Never locks: your own account, the App Review reviewer pair, QA accounts. Set from `/admin`. |
| `stripeCustomerId` | Unique, set at first checkout. |
| `stripeSubscriptionId` | Unique, set by the webhook. |
| `subscriptionStatus` | Stripe's status, mirrored by the webhook. |
| `planTier` | The tier they pay for, which sets the client limit. |
| `currentPeriodEnd` | When the paid month ends; shown as the next charge date. |

## Screens and emails (web only)

- **Pricing page** (public), live by February 1 even though checkout comes
  later: tiers, amounts, founding prices, the trial.
- **Coach Settings, Billing:** current tier, next charge, "Change tier", and
  "Manage billing" (opens the portal); or "Choose a plan" (opens checkout).
- **Banners:** free period ending in 7 days and in 1 day; read-only, with a
  link to choose a plan.
- **`/admin`:** billing status per coach, and the exempt switch.
- **Our emails** (Resend, like the rest): the February 1 announcement to beta
  coaches; "paid plans are live" in March; 7 days and 1 day before
  `freeUntil`; "your account is read-only". Stripe sends receipts and
  payment-failure emails itself.

## What you do (accounts and legal)

- Open the Stripe account in live mode: legal entity, business details, bank
  account, statement descriptor (for example `LOGBOOK.FIT`), Checkout and
  portal branding.
- Turn on Stripe Tax, and ask an accountant where you must register for sales
  tax or VAT, given where your coaches are.
- Decide tiers, amounts and the founding price.
- Approve the terms and privacy changes before February 1.
- After everything is built: one real charge on your own card in live mode,
  then refund it.

## What gets built (February, in this order)

1. Migration, the access rule with unit tests, and the gates in `withCoach`,
   the invite route and the check-in cron, all behind `BILLING_ENABLED`
   (unset means today's behaviour).
2. Checkout, tier change, portal and webhook routes on staging against Stripe
   test mode, with the Stripe CLI forwarding webhooks locally, and Stripe test
   clocks to run a trial ending and a renewal without waiting a month. Route
   tests next to `src/app/api/__tests__/data-guard-smoke.test.ts`.
3. Settings screen, banners, `/admin` column, emails.
4. Stripe env (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
   `BILLING_ENABLED`) added to the `/admin` health panel and to the env table
   in `DEVELOPMENT.md`.
5. Products and Prices created by a script in test mode, then the same script
   in live mode once the amounts are final.

The pricing page and the terms are copy, so they can go out by February 1
while the rest is still being built.

## Open questions (defaults chosen; change them here)

- Waitlist rows older than open registration count as founding: **yes**.
- A read-only coach can still send messages: **no** (otherwise chat-only
  coaching stays free). Their clients can still message them.
- Annual plans at launch: **no**, monthly only.
