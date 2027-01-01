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
   Every package used is included in Expo Go, so no custom build is needed for development.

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

## Send an update to phones that already have the app

Builds from version 1.1.0 on include Expo Update, so most changes (screens, wording, fixes) don't need a new build:

```bash
npx eas-cli@latest update --channel preview --environment preview --message "What changed"
```

Use `--channel production --environment production` for the store version. The app fetches the update when it starts and
normally shows it the next time it's opened after that.

A change to native parts (a new package with native code, permissions, the icon, an Expo upgrade) needs a new build. **Raise
`version` in `app.json` whenever that happens**: updates only go to builds with the same version, which keeps new
code off builds that can't run it. Installing the new build over the old one keeps people signed in.

## What's in it

- **Without an account:** browse events, open event and organizer pages, share, and read Help, Terms and the policies. Logging in
  from an event brings you back to it.
- **Accounts:** log in, sign up, forgot password. "Continue with Google" opens the website's Google sign-in in a secure browser
  window and comes back with a one-time code (needs a real build: Expo Go doesn't open `look4event://` links). The reset link is emailed and opens the website, where the new
  password is set. The login token is kept in the phone's secure storage; if the API rejects it (401), the app signs out.
- **Explore:** upcoming events with search, type filters, endless scrolling and pull to refresh.
- **Event page:** flyer (tap for full screen), share button, details, organizer (follow/unfollow), save with the heart, ticket types with what's left,
  quantity (up to 10 per order and the event's per-person limit). Cancelled and ended events can't be bought.
- **Buying:** free tickets go straight to My tickets. Paid tickets open the secure checkout inside the app
  (`components/WebPage.tsx`). Afterwards the app checks the order every 2 seconds for up to a minute and shows paid, failed,
  refunded or still processing.
  Seats are held for 15 minutes. Errors from the API (sold out, per-person limit, confirm your email) are shown as sent.
- **My tickets:** upcoming and past, a large QR code per ticket (the screen stays on while it's open), status
  (valid, used, event ended, refunded or cancelled), and "Send to a friend" with a confirm step.
  The last ticket list is saved on the phone, so tickets open at the gate with no signal.
- **Order history** with totals and every order status, "Check payment" for one that's still pending, and refund requests when an
  event's date or venue changed.
- **Organizer page:** photo, bio, verified badge, followers, follow button and events.
- **Saved:** saved events and the organizers you follow.
- **Profile:** edit photo, name, email, phone and bio, change password (the app keeps the new token the API returns), resend
  the email confirmation link, log out, and delete the account (with the password, or an emailed code for Google accounts; the
  rules are in `web/src/lib/delete-account.ts`).
- **Scan** (only shown to organizers and door staff with events to scan): pick an event, then scan QR codes with the
  camera or type a code. Works offline like the website's scanner: download the guest list (ticket codes are SHA-256
  hashed), scans are decided on the phone and queued, then uploaded when the connection returns. Check-ins the server
  didn't accept (usually because another door let the same ticket in first) are listed. The same code read again
  within 4 seconds is ignored, and each result buzzes the phone.

## Code layout

```
src/
  app/                 Screens (Expo Router: every file is a route)
    _layout.tsx        Fonts, auth provider, and which screens need you signed in (tabs, events and organizers don't)
    (tabs)/            Explore, My tickets, Saved, Scan, Profile
    event/[slug].tsx   Event page and buying
    organizer/[id].tsx Organizer page
    web.tsx            Website pages shown inside the app (help, terms)
    payment/[reference].tsx  Checkout and payment status
    ticket/[code].tsx  One ticket with its QR code and "Send to a friend"
    scanner/[eventId].tsx    Door scanner
  components/          Shared UI (buttons, fields, cards, event card)
  context/auth.tsx     Signed-in user, token storage, log out on 401
  hooks/               useApi (loading/error/refresh), useDoorScanner (online + offline check-in)
  lib/                 API client and types, formatting (naira, Lagos time), ticket cache, offline scan logic
  theme.ts             Colours, fonts and spacing (matches web/src/app/globals.css)
```

## Not built yet

- **Push notifications** (e.g. event reminders, "your ticket was sent to you").
- **Store release.** Needs Google Play and Apple developer accounts. Google Play also asks for a web address for deleting an
  account: https://look4event.com/delete-account.
- Organizer tools (creating events, sales dashboard, payouts), and the organizer application stay on the website.
