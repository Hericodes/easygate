# Look4Event mobile app

The Look4Event app for Android and iPhone, built with [Expo](https://expo.dev) (React Native, TypeScript, Expo Router).
It uses the same REST API as the website in `../web`, so the website has to be running somewhere the phone can reach.

## Run it

1. Start the website and API (see the main README): `cd ../web && npm run dev`.
2. Install and configure the app:

   ```bash
   cd mobile
   npm install
   cp .env.example .env
   ```

3. In `.env`, set `EXPO_PUBLIC_API_URL` to where the API runs:

   | Where the app runs | Value |
   | --- | --- |
   | A real phone with Expo Go | Your computer's LAN address, e.g. `http://192.168.1.20:3000` (phone and computer on the same Wi-Fi). `localhost` won't work: on a phone it means the phone. |
   | Android emulator | `http://10.0.2.2:3000` |
   | iOS simulator | `http://localhost:3000` |
   | The live site | `https://your-domain` |

   Find your LAN address with `ipconfig` (Windows, "IPv4 Address") or `ipconfig getifaddr en0` (Mac).
   If the phone can't connect, allow Node.js through the Windows firewall on private networks.
   After changing `.env`, restart with `npx expo start --clear`.

4. Start the app:

   ```bash
   npx expo start
   ```

   Install **Expo Go** from the Play Store or App Store and scan the QR code shown in the terminal.
   Most of the app works there. Saving a ticket to the phone's photos and "Continue with Google" need a real build.

Demo accounts from `npm run db:seed` in `web` work here too (password `password123`), e.g. `student@easygate.test`
or `organizer@easygate.test` (who can also scan tickets).

Checks:

```bash
npx tsc --noEmit                      # type check
npx expo-doctor                       # dependency and config check
npx expo export --platform android    # bundles the app, to catch build errors
```

## Build it for a phone

The app ID is `com.look4event.app` (permanent once it's in a store). `eas.json` points builds at https://look4event.com.
With an [Expo](https://expo.dev) account, from this folder:

```bash
npx eas-cli@latest login
npx eas-cli@latest init                                        # first time only: links the project (commit app.json)
npx eas-cli@latest build --platform android --profile preview  # an APK to install from a link
```

`--profile production` makes the file for Google Play instead.

**Links that open the app:** on Android, https://look4event.com links to events, invites and organizers open here
(`android.intentFilters` in `app.json`; `src/lib/links.ts` picks the screen). Android only allows it for the signing certificate
listed in `web/public/.well-known/assetlinks.json`, and checks when the app is installed, so the website has to be live with that
file first. Google Play signs the app with its own certificate: add its SHA-256 fingerprint to the file (Play Console, App
integrity) before releasing there. iPhones need a similar setup (associated domains), which takes an Apple developer account.

## Send an update to phones that already have the app

Builds from version 1.1.0 on include Expo Update, so most changes (screens, wording, fixes) don't need a new build:

```bash
npx eas-cli@latest update --channel preview --environment preview --message "What changed"
```

Use `--channel production --environment production` for the store version. The app fetches the update when it starts and
normally shows it the next time it's opened after that.

A change to native parts (a new package with native code, permissions, the icon, an Expo upgrade) needs a new build (version
1.2.0 added saving to photos, sharing files, choosing documents and the date picker). **Raise `version` in `app.json` whenever
that happens**: updates only go to builds with the same version, which keeps new
code off builds that can't run it. Installing the new build over the old one keeps people signed in.

## What's in it

The app covers what the website does, for guests, organizers and admins.

**Everyone (no account needed)**

- **Home:** the week's top events, picks, events by type and a few numbers, as on the website. **Explore:** search, type filters,
  endless scrolling and pull to refresh.
- **Event page:** flyer (tap for full screen), countdown, share (link, or the flyer as a picture), details, organizer, ticket types
  with what's left, and "Find my ticket" with an emailed code. Logging in from an event brings you back to it.
- **Private and code-only events:** invite links open in the app; guests enter a code or register without an account.
- **Organizers' share links** still count: the app remembers the code in the link for 7 days and sends it with the order
  (`lib/share-links.ts`).
- **Accounts:** log in, sign up, forgot password. "Continue with Google" opens the website's Google sign-in in a secure browser
  window and comes back with a one-time code (needs a real build: Expo Go doesn't open `look4event://` links). The reset link is
  emailed and opens the website. The login token is kept in the phone's secure storage; if the API rejects it (401), the app signs out.

**Students**

- **Buying:** promo codes, then free tickets go straight to My tickets and paid ones open the secure checkout inside the app
  (`components/WebPage.tsx`). Afterwards the app checks the order every 2 seconds for up to a minute and shows paid, failed,
  refunded or still processing. Seats are held for 15 minutes.
- **My tickets:** upcoming and past, a large QR code per ticket (the screen stays on while it's open), save it to the phone's
  photos, send it to a friend, and ask for a refund when the event's date or venue changed. The last ticket list is saved on
  the phone, so tickets open at the gate with no signal.
- **Transactions:** every order and event fee, with totals, receipts and "Check payment" for one that's still pending.
- **Profile:** your numbers and next event, saved events, notifications, photo and details, password, log out, and delete the
  account (the rules are in `web/src/lib/delete-account.ts`).

**Organizers** (anyone can start hosting from Profile)

- **Dashboard:** sales, upcoming and past events, fees still to pay and first steps.
- **Create and edit events** with the phone's calendar and photos, and pay the free-event fee in the app.
- **Each event:** sales chart, attendees or guests, share links, promo codes, door staff, invites and access codes, guest materials
  (files go straight to private storage), the guest page preview, and cancelling with refunds.
- **Earnings:** balance, bank account, withdrawal PIN, payout requests, and asking to be verified.
- **Scan** (also for door staff): scan QR codes with the camera or type a code. Works offline like the website's scanner: download
  the guest list (ticket codes are SHA-256 hashed), scans are decided on the phone and queued, then uploaded when the connection
  returns. Check-ins the server didn't accept are listed. The same code read again within 4 seconds is ignored, and each
  result buzzes the phone.

**Admins**

- **Admin panel** (from Profile): what's waiting, events to review, organizers to verify, orders and refunds, payouts, help
  requests, users and roles, and the activity log. The lists come from `web/src/lib/admin-lists.ts`, which the website's admin
  pages use too.

## Code layout

```
src/
  app/                 Screens (Expo Router: every file is a route)
    _layout.tsx        Fonts, auth provider, and who can open what (most screens need an account; admin/ needs an admin)
    (tabs)/            Home, My tickets, the quick button, Explore (organizers: Dashboard), Profile
    event/[slug].tsx, invite/[token].tsx, organizer/[id].tsx
    payment/[reference].tsx  Checkout and payment status
    ticket/[code].tsx  One ticket with its QR code
    manage/            Creating an event, and an organizer's tools for each one
    host.tsx, earnings.tsx, bank-account.tsx
    admin/             The admin panel
    scanner/[eventId].tsx    Door scanner
    web.tsx            Website pages shown inside the app (help, terms)
    +native-intent.ts  Turns look4event.com links into screens
  components/          Shared UI (ui.tsx has buttons, fields, cards and notices)
  context/auth.tsx     Signed-in user, token storage, log out on 401
  hooks/               Loading, saving and refreshing data (useApi, useAction, useReloadOnFocus), useDoorScanner
  lib/                 API clients and types (api.ts, organizer-api.ts, admin-api.ts), formatting (naira, Lagos time),
                       links, sharing, uploads, ticket cache, offline scan logic
  theme.ts             Colours, fonts and spacing (matches web/src/app/globals.css)
plugins/               Changes to the Android project made at build time (purple for Android's own pieces)
```

## Not built yet

- **Push notifications** (e.g. event reminders, "your ticket was sent to you").
- **Store release.** Needs Google Play and Apple developer accounts. Google Play also asks for a web address for deleting an
  account: https://look4event.com/delete-account.
