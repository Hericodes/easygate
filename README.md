# Look4Event

Students at **OOU (Olabisi Onabanjo University)** discover campus events (parties, concerts, programs) and get their tickets in seconds.
Verified organizers create events, sell tickets through the Avenz Lab payment hub, and scan guests in at the door.

Campuses are listed in `web/src/lib/campus.ts`. Adding a school is one line there; campus pickers appear once there's more than one.

```
Look4Event/
├── web/      Next.js website + REST API (used by the website and the mobile app)
└── mobile/   Expo React Native app using the same API
```

## Run it locally

The app uses PostgreSQL. A free [Neon](https://neon.tech) database works well. Use a separate
**dev branch** for local work, so test data never mixes with real users.

```bash
cd web
npm install
cp .env.example .env     # then paste your dev database URLs into .env
npm run db:deploy        # creates the tables
npm run db:seed          # demo accounts + sample events (dev database only!)
npm run dev              # http://localhost:3000
npm test                 # tests, on a throwaway in-memory Postgres (never your .env database)
```

Never run `db:seed` against the production database: it creates demo accounts with a known password.

Demo accounts (password `password123`):

| Role      | Email                      |
| --------- | -------------------------- |
| Admin     | admin@easygate.test       |
| Organizer | organizer@easygate.test   |
| Student   | student@easygate.test     |
| Student with a pending organizer application | applicant@easygate.test |

## Roles and reviews

| Role | Can |
| --- | --- |
| Student | Browse events, buy tickets |
| Door staff | Any account an organizer adds to an event: can scan guests in for that event only |
| Organizer | Create, edit and cancel events, sell tickets, scan guests in, add door staff, get paid |
| Admin | Everything organizers can, plus the admin area: review events, verify organizers, change Student ↔ Organizer, look up and refund orders, send payouts, answer help requests, read the activity log |
| Super admin | Everything admins can, plus add and remove admins |

- Everyone signs up as a student. Anyone can become an organizer at **/organizers/apply** and create an event straight away.
- **A new organizer's events wait for review.** They stay hidden until an admin approves them at **/admin/events**. Events by
  verified organizers and admins go live straight away. Admins can also reject an event, or take a live one down, with a reason the organizer sees.
- **Verifying an organizer** (**/admin/applications**) means an admin has checked who they are: call or WhatsApp them, and match the
  bank account's name. It gives them the Verified badge, and no payout can be marked paid without it.
- Organizers can edit an event after it's approved. Admins see edited events under **Events → Edited** and can confirm or take them down.
  Changing the date, time or venue emails every ticket holder. Prices are locked once someone has bought.
- The admin area is at **/admin**: Overview, Events, Organizers, Users, Orders, Payouts, Help requests and Activity
  (a log of every approval, rejection, refund, role change and payout, with who did it).
- Admins are added by the super admin under **Admin → Users**. To create the first (super) admin, sign up, then run
  `npm run make-admin -- their@email.com --super` with `DATABASE_URL` in `.env` pointing at the database you want to change.

## Deploying (GitHub + Vercel)

1. Push this repository to GitHub.
2. On [vercel.com/new](https://vercel.com/new), import the repository and set **Root Directory** to `web`.
3. Add these environment variables in Vercel (Settings → Environment Variables):

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | Production database, pooled connection string |
   | `DATABASE_URL_UNPOOLED` | Production database, direct connection string (optional with Neon: worked out from `DATABASE_URL`) |
   | `AUTH_SECRET` | A new long random string, 32+ characters (not the dev one). The build refuses to deploy without it |
   | `AVENZ_BASE_URL` | The Avenz hub's address: the test hub with an `avz_test_` key, the live hub with an `avz_live_` key |
   | `AVENZ_PRODUCT_ID` | `look4event` |
   | `AVENZ_API_KEY`, `AVENZ_WEBHOOK_SECRET` | Shown once by the hub when the product is registered |
   | `AVENZ_LIVE_APPROVED` | `true` only when taking real money with a live key |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Same as local (optional) |
   | `APP_URL` | Optional, e.g. `https://look4event.vercel.app` |
   | `CRON_SECRET` | A long random string. Protects the daily job (see below) |
   | `RESEND_API_KEY`, `EMAIL_FROM` | Email (strongly recommended; see [Email](#email)) |
   | `SUPPORT_EMAIL`, `SUPPORT_WHATSAPP`, `LEGAL_NAME` | Shown on the Help and legal pages |
   | `BLOB_READ_WRITE_TOKEN` | Added for you when you create a Vercel Blob store (optional) |
   | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Error reports (optional) |

   `web/.env.example` explains each one.

4. Deploy. Every deploy runs `npm run vercel-build`, which applies database migrations, then builds.
5. After the first deploy:
   - Add `https://YOUR-DOMAIN/api/auth/google/callback` to the Google OAuth client's redirect URIs.
   - On the Avenz hub's admin, the product's webhook URL is `https://YOUR-DOMAIN/api/webhooks/avenz` and its success
     and cancel URLs are `https://YOUR-DOMAIN/api/payments/verify` (the exact main domain).
   - Sign up on the live site, then make yourself admin (see above, using the production database URL).

A daily job (`/api/cron/daily`, 08:00 UTC, set in `web/vercel.json`) releases expired seat holds, retries refunds
the payment hub didn't accept or lost, clears old rate-limit rows and emails "your event is tomorrow" reminders.

Every push to `main` deploys automatically. Servers run in Cleveland, US (`web/vercel.json`), next to the Neon database;
keep the database and the servers in the same region.

## Google sign-in

"Continue with Google" appears on the login and sign-up pages once these are set in `web/.env`:

1. Open [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials) and create a project if you don't have one.
2. Set up the **OAuth consent screen**: External, app name "Look4Event", your support email.
3. **Create credentials → OAuth client ID → Web application**, then add these **Authorized redirect URIs**:
   - `http://localhost:3000/api/auth/google/callback`
   - `https://YOUR-DOMAIN/api/auth/google/callback` (when you deploy)
4. Copy the client ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart `npm run dev`.

If a Google email matches an existing account, Google is linked to it. Otherwise a new student account is created.
Google-only accounts can add a password later on the Account page.

## Payments (Avenz Lab payment hub)

Avenz Lab, Look4Event's payment partner, takes the money through its payment hub (which runs the Paystack or OPay
checkout with Avenz Lab's own keys). Look4Event holds no payment-provider key.

- **No key set (development):** paid tickets go to a mock checkout page with "simulate success / failure" buttons.
- **Real payments:** set the `AVENZ_*` variables (see `web/.env.example`; use a test key on the test hub first).
  The product is registered on the hub as a partner product, with the webhook and return URLs above.

Tickets are issued only after the payment is checked with the hub, either when the buyer comes back
(`/api/payments/verify`) or when the hub's signed webhook arrives (`/api/webhooks/avenz`). The webhook is only a
trigger: the site always asks the hub for the payment's real status. Issuing is idempotent, so both can fire safely.

Payments taken through Paystack directly, before the switch to the hub, are brought onto the hub once: a super admin
downloads **Admin → Orders → Payments for Avenz Lab (Download CSV)**, and Avenz Lab imports it on the hub (Products →
Look4Event → Import old payments). The hub checks each payment with Paystack before recording it. After that, old orders
are refunded through the hub like new ones, and anyone charged without a ticket gets it. Importing again is safe.

- **Fees** (set in `web/src/lib/pricing.ts`): buyers pay a **7% service fee** on top of each paid ticket, shown in
  every price; the organizer keeps the full ticket price. An event where every ticket is free costs the organizer
  **₦500** to submit (paid through the hub, once per event; a rejected event can be resubmitted without paying again).
- **Seat holds:** starting checkout holds the seats for 15 minutes, so two people can never pay for the last seat.
  If a payment arrives after its hold ran out and the seats are gone, it's refunded automatically.
- **Limits:** each event has a per-account ticket limit (default 10, set by the organizer). Free tickets need a confirmed email
  (once email is set up), so one person can't grab them all with throwaway accounts.
- **Refunds** go through the hub's refund API and always return everything the buyer paid (service fee included). Cancelling an
  event refunds every paid order. If the organizer changes the start time or venue, earlier buyers get an **Ask for a refund**
  button (on the ticket and in Ticket history) until the event starts; requests wait under **Admin → Orders → Refund
  requests** to be approved or declined. Admins can also refund any order from there. Orders show "Refund on its way" until
  the hub confirms (`payment.refunded`). Each attempt has its own key, so a refund is never sent twice; if the hub
  reports `payment.refund_failed` (or a daily check finds it never arrived), the order shows **Retry refund** and the
  daily job tries again. A refund Avenz Lab makes from the hub's admin also voids the tickets here.
- **Payouts (organiser requests, admin pays):** all ticket money lands in Avenz Lab's balance at the hub. Organizers add
  a bank account at **/organizer/payouts** (the account name is checked with the bank through the hub) and a 4-digit
  withdrawal PIN, then request a payout: minimum ₦1,000, everything from events that have **ended**, plus 70% of upcoming
  events' ticket money for verified organizers (the rest covers refunds if the event is cancelled). The
  amount is set aside at once, so it can't be requested twice. An admin sends the money by bank transfer outside the
  app, then marks the request **Paid** with the transfer reference, or **Declines** it with a reason (the money goes back
  to the balance). A paid payout the bank sends back can be marked **Returned by bank**. For 24 hours after a bank account
  is added or changed, admins are told to call the organizer before paying, and the organizer is emailed about every
  change and every step.
  **Admin → Payouts** lists payout requests (oldest first, late ones flagged), what's held and what's available, and
  can also record money sent outside the app.

## Email

Set `RESEND_API_KEY` (from [resend.com](https://resend.com)) and `EMAIL_FROM` on a domain you've verified there.
Emails sent: confirm your email, password reset, receipts with ticket links, ticket transfers, door-staff invitations,
event changes and cancellations, refunds, application and event review results, new events from organizers you follow,
help-request copies to `SUPPORT_EMAIL`, payout and withdrawal notices, bank-account changes and day-before reminders.

Without a key, emails are printed in the server log, and email confirmation isn't required (there'd be no way to confirm).

## Features

- **Discovery:** search and filter upcoming events by type and campus, 24 at a time with "Load more".
- **Saved events and following:** students save events (**/saved**) and follow organizers (public page at **/organizers/:id**);
  followers are emailed when an organizer's new event goes live.
- **Tickets:** multiple ticket types (Regular, VIP, free), up to 10 per order, each with a unique QR code (`L4E-XXXXXXXXXX`).
- **Send a ticket to a friend:** the ticket gets a new code and the old one stops working, so screenshots can't be reused.
- **Check-in:** camera QR scanner plus manual code entry. Each ticket can be used only once, even with several scanners at the door.
  **Works offline:** the scanner downloads the guest list (codes are hashed), checks tickets without signal, and uploads
  the scans when it's back online. Organizers can add **door staff** by email, who see only the scanner for that event.
- **Organizer dashboard:** sales, revenue, earnings, a daily sales chart, check-in counts and attendee list per event.
  **Tracking links** (`/go/<code>`) show which shared link (Instagram bio, WhatsApp status…) brought clicks and sales.
- **Accounts:** forgot password, email confirmation, sign-out everywhere on password change, and limits on login and
  sign-up attempts.
- **Help and policies:** **/help** (FAQ and contact form), **/terms**, **/privacy**, **/refunds**.
  ⚠️ The policy pages are plain-language drafts written to match how the site works. Have a lawyer review them before launch.
- **Errors:** friendly error pages; with Sentry set up, crashes are reported (no passwords, cookies or personal details).
- **Search engines:** `/sitemap.xml` and `/robots.txt` are generated from the live events.
- **Promo codes:** a percentage or an amount off, with a number of uses, an end date and the ticket types it covers.
- **Private and code-only events:** guests join with an invite link or an access code and register without an account. They get
  a guest page with the meeting link and materials (files, links, notes), and reminders by email.
- **Ticket history** (`/tickets/history`): every order (paid, failed, not completed) with amount, date and payment reference, plus total spent, tickets bought and events attended.
- **Profile** (`/account`): profile photo, ticket stats, your next event, name/email/phone, sign-in methods and password, log out.
- **Flyers:** organizers upload the event flyer (no links). Students see the whole flyer on event cards and the event page, and can open it full screen.
- **Link previews:** sharing an event link on WhatsApp, X, Facebook, Telegram or iMessage shows the flyer (or a branded card with the event details) plus the date, venue and price. The picture is made by `/api/events/:slug/share-image`.

## Pictures (flyers and profile photos)

Pictures are shrunk in the browser before upload (flyers to 1600 px, profile photos to a 512 px square, as WebP),
so each is usually under 400 KB. Without Vercel Blob they're stored in the database (`Image` table); they're always served at `/api/images/:id` with a one-year cache,
so Vercel's CDN serves repeat views without touching the database. Only JPEG, PNG and WebP are accepted (checked from the file
itself), up to 3 MB, and at most 40 uploads per account per hour. Flyers that were uploaded but never used on an event are
deleted after a day; a replaced profile photo is deleted straight away.

**Vercel Blob:** create a Blob store in Vercel (Storage → Blob) and connect it to the project; that adds
`BLOB_READ_WRITE_TOKEN`. New pictures then go to Blob, and `/api/images/:id` redirects there, so old links keep working.
Move existing pictures out of the database with `node scripts/move-images-to-blob.mjs` (run from `web/`, with
`DATABASE_URL` and `BLOB_READ_WRITE_TOKEN` set; it's safe to run again).

## API (for the mobile app)

Login and signup return a `token`. Send it as `Authorization: Bearer <token>`. The web app uses a cookie instead.

| Method | Path                         | Who       | Purpose                                              |
| ------ | ---------------------------- | --------- | ---------------------------------------------------- |
| POST   | /api/auth/signup             | anyone    | `{name,email,password,campus?}` → `{token,user}`     |
| POST   | /api/auth/login              | anyone    | `{email,password}` → `{token,user}`                  |
| GET    | /api/auth/me                 | anyone    | current user or null                                 |
| GET    | /api/home                    | anyone    | everything on the home page: popular, picks, events by type and a few numbers |
| GET    | /api/campuses                | anyone    | the schools an event can be at                       |
| POST   | /api/auth/forgot-password    | anyone    | `{email}` → emails a reset link                      |
| POST   | /api/auth/reset-password     | anyone    | `{token,password}` → signs out other devices         |
| POST   | /api/auth/verify-email       | logged in | sends a new confirmation link                        |
| GET    | /api/events                  | anyone    | `?q=&category=&campus=&cursor=` → `{events,nextCursor}` |
| GET    | /api/events/:slug            | anyone    | event + ticket types (not live yet: its organizer and admins only) |
| GET    | /api/invites/:token          | anyone    | the event an invite link opens                       |
| POST   | /api/events                  | organizer | create event with `ticketTypes[]` and optional `imageUrl` (from /api/uploads) |
| POST   | /api/uploads                 | organizer | multipart `file` (flyer) → `{url}`                   |
| GET    | /api/images/:id              | anyone    | an uploaded picture                                  |
| POST   | /api/account/avatar          | logged in | multipart `file` → `{avatarUrl}`; DELETE removes it  |
| POST   | /api/orders                  | logged in | `{ticketTypeId,quantity,ref?}` → `{redirectUrl,reference}` (holds seats 15 min) |
| GET    | /api/orders/:reference       | logged in | one order's status and ticket codes                  |
| GET    | /api/orders                  | logged in | my order history + summary totals                    |
| GET    | /api/tickets                 | logged in | my tickets with QR data URLs                         |
| GET    | /api/tickets/:code           | logged in | one of my tickets in full, with its order and refund |
| GET    | /api/transactions            | logged in | everything I've paid: orders and event fees          |
| POST   | /api/tickets/:code/transfer  | logged in | `{email}`: send a ticket to a friend                 |
| POST / DELETE | /api/events/:slug/save | logged in | save / unsave; GET /api/saved lists them             |
| POST / DELETE | /api/organizers/:id/follow | logged in | follow / unfollow                                |
| GET    | /api/account                 | logged in | my numbers, next event and sign-in methods           |
| PATCH  | /api/account                 | logged in | `{name,email,phone?,campus?,bio?}`                   |
| POST   | /api/account/password        | logged in | `{currentPassword,newPassword}`                      |
| POST   | /api/checkin                 | organizer, door staff | `{eventId,code}` → VALID / ALREADY_USED / WRONG_EVENT / VOID / NOT_FOUND |
| GET    | /api/organizer/events/:id/guests | organizer, door staff | offline guest list (hashed codes)          |
| POST   | /api/checkin/sync            | organizer, door staff | `{eventId,scans:[{code,at}]}`: upload offline scans |
| GET    | /api/scan/events             | logged in | events I can scan for (my own + door duty)           |
| GET    | /api/organizer/dashboard    | organizer | totals, my events, fees still to pay and first steps |
| GET    | /api/organizer/events/:id/overview | organizer | one event's status, sales, check-ins and tools  |
| GET    | /api/organizer/events/:id/attendees | organizer | who has tickets                                |
| GET / POST | /api/organizer/events/:id/registrations | organizer | a private or code-only event's guests (`?format=csv` for a spreadsheet); send a link again, or remove someone |
| GET    | /api/organizer/events/:id/guest-preview | organizer | the guest page as guests see it             |
| GET / PATCH | /api/organizer/events/:id | organizer | edit an event                                       |
| POST   | /api/organizer/events/:id/cancel | organizer | `{reason}`: cancel and refund everyone           |
| GET / POST / DELETE | /api/organizer/events/:id/staff | organizer | door staff: `{email}`; DELETE `?userId=` |
| GET / POST / DELETE | /api/organizer/events/:id/links | organizer | tracking links: `{label}`; DELETE `?linkId=` |
| GET / PUT | /api/organizer/payout-account | organizer | `{bankCode,accountNumber,lookupOnly?}`; banks from GET /api/banks |
| GET / POST | /api/organizer/withdrawals | organizer | balance and history; withdraw `{amountNaira,pin}` |
| POST | /api/organizer/events/:id/activate | organizer | start the free-event fee payment |
| GET  | /api/organizer/fees/:reference | organizer | how that payment went |
| POST   | /api/support                 | anyone    | `{name,email,topic,reference?,message}`             |
| GET    | /api/organizer-applications  | logged in | my latest application                                |
| POST   | /api/organizer-applications  | logged in | `{orgName,phone,eventTypes,socialHandle?,message?}`  |
| GET    | /api/admin/overview          | admin     | what's waiting, totals and recent payments           |
| GET    | /api/admin/events, organizers, users, orders, support, activity | admin | the admin pages' lists: `?q=` and `status=` (users: `role=`, activity: `kind=`) |
| POST   | /api/admin/events/:id        | admin     | `{action: "APPROVE" or "REJECT", note?}`             |
| POST   | /api/admin/applications/:id  | admin     | `{action: "APPROVE" or "REJECT", note?}`             |
| POST   | /api/admin/organizers/:id    | admin     | `{verified}`                                         |
| POST   | /api/admin/users/:id         | admin     | `{role}`                                             |
| POST   | /api/admin/orders/:id/refund | admin     | `{reason}`                                           |
| POST   | /api/admin/orders/:id/refund-request | admin | `{approve,note?}`: answer a buyer's request       |
| GET / POST | /api/admin/payouts       | admin     | requests and balances; record `{organizerId,amountNaira,reference?,note?}` |
| PATCH  | /api/admin/payouts/:id       | admin     | `{action: "paid", reference}`, or `"decline"` or `"reversed"` with a `reason` |
| POST   | /api/admin/support/:id       | admin     | `{status: "OPEN" or "CLOSED"}`                       |

Too many attempts get `429` with a `Retry-After` header (login, sign-up, password reset, orders, transfers, help form).

## Not built yet

- WhatsApp ticket delivery

## Mobile app

The Expo (React Native) app is in `mobile/` and uses the API above. Quick start:

```bash
cd mobile
npm install
cp .env.example .env     # set EXPO_PUBLIC_API_URL; on a phone use your computer's LAN IP, not localhost
npx expo start           # scan the QR code with Expo Go
```

See `mobile/README.md` for what it includes and what's not built yet.
