# PropTech Club — mobile app

PropTech Club is the LandTrack community app for Pakistan's real estate industry. Members sign up, build a profile, connect and message each other, read and publish articles, and register for events. The **Property Distribution** module adds a B2B marketplace: verified developers list projects and units, verified brokers sell them, and a LandTrack admin runs verification and pays commissions.

- **Platforms:** Android, iOS and web, from one Expo codebase
- **Backend:** Supabase (Postgres, Auth, Storage, Realtime). There is no separate server.
- **Android / iOS id:** `pk.landtrack.proptech.club`
- **Current version:** `1.1.0` (Android `versionCode` 11, iOS `buildNumber` 7), from `app.json`

---

## Contents

1. [Getting started](#getting-started)
2. [Tech stack](#tech-stack)
3. [Project structure](#project-structure)
4. [Features](#features)
5. [Property Distribution module](#property-distribution-module)
6. [Database and migrations](#database-and-migrations)
7. [Builds and releases](#builds-and-releases)
8. [Development standards](#development-standards)
9. [History of changes](#history-of-changes)
10. [Known gaps and next steps](#known-gaps-and-next-steps)

---

## Getting started

**You need:** Node.js 20 or newer, npm, Git, and the Expo Go app or a development build on your phone. EAS builds also need an Expo account with access to the `proptech-club` project.

```bash
git clone https://github.com/muneebbarry219/proptech-club-app-frontend.git
cd proptech-club-app-frontend
npm install
npm start          # Expo dev server (press a for Android, i for iOS, w for web)
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm run android` | Start and open on an Android device or emulator |
| `npm run ios` | Start and open on an iOS simulator (macOS only) |
| `npm run web` | Start in the browser |
| `npx tsc --noEmit` | Type-check the whole project. Must pass before every PR. |
| `npx expo start -c` | Start with a cleared cache. Use this when the app shows old code. |

**Supabase connection.** The project URL and the public (publishable) key live in `constants/supabase.ts`. That key is safe to ship in the app: what each user can read or write is enforced by Row Level Security in the database. **Never** put the `service_role` key in the app or in Git. Only the `delete-account` Edge Function uses it, reading it from the function's environment.

---

## Tech stack

| Area | Choice |
| --- | --- |
| Framework | Expo SDK 55, React Native 0.83, React 19 |
| Routing | `expo-router` (file-based: every file in `app/` is a screen) |
| Language | TypeScript (strict) |
| Backend | Supabase over REST: Auth (`/auth/v1`), PostgREST (`/rest/v1`), Storage (`/storage/v1`), Realtime |
| Web | `react-native-web`, Metro bundler, static output |
| Builds | EAS Build and EAS Submit (`eas.json`) |
| Fonts and icons | Outfit (Google Fonts), `lucide-react-native` |
| File handling | `expo-document-picker`, `expo-image-picker`, `expo-file-system`, `xlsx` for Excel imports |

---

## Project structure

```
app/                      Screens (expo-router). Folder = route.
  _layout.tsx             Root layout, fonts, auth provider
  index.tsx, onboarding.tsx, home.tsx
  auth/                   Sign-in, sign-up, forgot / reset password, profile
  members/                Member directory and profiles
  messages/               Inbox and chat
  articles/               Article list, reader and editor
  events/                 Event list, detail, create (admin)
  notifications/          In-app notification list
  distribution/           Property Distribution module (see below)
components/               Shared UI: layout shell, header, bottom nav, modals
constants/                Supabase config, theme
context/AuthContext.tsx   Session, profile, and apiFetch() for all Supabase calls
features/distribution/    Logic, types, API client and UI kit for Property Distribution
utils/                    Uploads, realtime subscriptions, Google auth, storage helpers
supabase/
  migrations/             Database changes, applied in filename order
  manual/                 One-off SQL scripts to paste into the Supabase SQL editor
  functions/              Edge Functions (delete-account)
assets/                   Icons, splash, images
```

---

## Features

**Community app**

- **Accounts:** email sign-up and sign-in, Google sign-in, password recovery, and in-app account deletion (required for App Store approval). Phone number is optional on iOS sign-up.
- **Profiles:** avatar upload, role (for example real estate developer, broker / consultant), company and bio.
- **Members and messaging:** member directory, connection requests, and real-time one-to-one chat.
- **Articles:** list, reader, and an editor with markdown-style formatting and a cover image.
- **Events:** list and detail. Admins create events with speakers, sponsors, a gallery, a registration deadline, member-only access and custom registration forms. The database enforces capacity.
- **Notifications:** an in-app notification list with read state is built but hidden for now.

**Property Distribution** (only for admins, developers and brokers; the card appears on the home screen for these roles)

- Developer company registration with NTN and CNIC document upload, verified by admin
- Admin panel: verify, approve, reject (with a note), suspend and reinstate companies and brokers; add brokers directly; remove wrong applications
- Projects with payment plans, commission rate and marketing material
- Inventory import from CSV, Excel or an API feed
- Broker project access, optionally with exclusive units
- Buyer registration with lead protection, 72-hour reservations, sales and commission payout
- One role per account: a developer account can never become a broker, and the reverse

---

## Property Distribution module

### Roles

| Role | Who | How they get the role |
| --- | --- | --- |
| **Admin** | LandTrack staff | A row in `dist_admins`. The platform migration seeds the first admin. |
| **Developer** | A real estate company | Registers the company in the app, then admin approves it |
| **Broker** | An agency or consultant | Applies in the app and admin approves, or admin adds them directly |

One login can hold only one of developer or broker. The database refuses the second role.

### The flow

```
DEVELOPER                         ADMIN                              BROKER
Register company  ──pending──▶  Verify NTN + CNIC
(NTN + CNIC upload) ◀─reject+note─┤
Company approved  ◀──approve────┘
                                                      ◀──pending──  Apply as broker
                                  Verify broker (or add directly)
                                                      ──approve──▶  Broker approved
Create project (plan + commission)
Upload units (CSV / Excel / API)
                   ──units live─▶ Grant project access ──access──▶  Sees inventory
                                  Allocate campaign leads ──────▶   Register buyer (lead protection)
                                                                    Request reservation
Approve / reject  ◀───────── unit Blocked for 72h ────────────────┘
Unit Reserved (booking + commission pending)
Confirm sale (unit Sold)
                 ──commission payable─▶ Mark commission paid ──▶    Commission Paid
```

### Unit and deal statuses

| Status | Meaning | What moves it on |
| --- | --- | --- |
| **Available** | Free to sell | A broker requests a reservation |
| **Blocked** | A broker has asked for it and the developer hasn't answered. Held for 72 hours. | Developer approves → Reserved. Developer rejects, broker withdraws, or 72 hours pass → Available. |
| **Reserved** | Developer approved. A booking (sale stage `booked`) and a **pending** commission exist. No timer. | Developer confirms sale → Sold. Developer cancels the booking → Available, commission **void**, lead **lost**. |
| **Sold** | Agreement signed. Commission becomes **earned** (payable). | Admin marks the commission **paid**. |

After Reserved the broker can't cancel, but the booking and commission stay in the broker's name, and the broker follows both on their dashboard.

### Where the code is

| Path | Purpose |
| --- | --- |
| `app/distribution/index.tsx` | Hub: shows the right entry for admin, developer or broker |
| `app/distribution/admin/index.tsx` | Admin panel (companies, brokers, access, leads, commissions) |
| `app/distribution/developer/*` | Company registration, dashboard, projects, unit import, API integration |
| `app/distribution/broker/*` | Broker application and dashboard |
| `app/distribution/project/[id].tsx`, `unit/[id].tsx`, `lead-form.tsx` | Shared project, unit and buyer screens |
| `features/distribution/remote.ts` | All Supabase calls for the module (tables, RPCs, storage) |
| `features/distribution/store.tsx` | React context that loads and refreshes module data |
| `features/distribution/logic.ts`, `selectors.ts` | Validation and derived data |
| `features/distribution/csv.ts`, `inventoryFile.ts`, `documentFile.ts` | File parsing and document picking |
| `features/distribution/ui.tsx` | Shared, responsive UI components for the module |

### Rules the database enforces, not just the app

Every state change goes through a `security definer` RPC, for example `dist_register_developer`, `dist_review_developer`, `dist_decide_reservation`, `dist_confirm_sale`, `dist_cancel_sale` and `dist_mark_commission_paid`. RLS and triggers block direct table writes. So neither a modified app nor a direct API call can:

- approve itself, skip document verification, or hold two roles
- see projects it wasn't given access to
- reserve a unit someone else is holding, or pay a commission before the sale is confirmed

KYC documents are kept in the private Storage bucket `dist-kyc` (PDF, JPG, PNG or WebP, up to 10 MB). Each user can upload only into their own folder. Only the owner and admins can read the files, through signed links that expire after 10 minutes.

---

## Database and migrations

All database changes are SQL files in `supabase/migrations/`, named `YYYYMMDDHHMMSS_short_name.sql` and applied in that order.

| Migration | What it adds |
| --- | --- |
| `20260717000000` – `20260720080000` | Events: admin write policy, registration deadline, speakers and sponsors, private speaker contacts, member-only events, gallery storage, registration forms, attendee alignment, profile snapshot, question types, capacity enforcement |
| `20261209000000_distribution_platform` | Property Distribution: tables, RLS, RPCs; seeds the first admin |
| `20261210000000_developer_verification` | Company verification status, KYC table, approved-only access |
| `20261211000000_one_role_per_account` | Triggers that stop a user holding both developer and broker roles |
| `20261212000000_remove_applications` | Admin removal of pending or rejected applications |
| `20261213000000_developer_documents` | NTN / CNIC file paths, the `dist-kyc` storage bucket and its policies |
| `20261214000000_signup_category_and_report` | `profiles.category` (the exact signup category) and `admin_signup_report()` for the admin Signups screen |
| `20261215000000_sync_app_brokers` | Every app member who signs up as Broker / Consultant joins the broker network as pending (existing ones imported once); brokers edit their own pending application; admin bulk approval. Run after `20261214…`. |
| `20261216000000_project_currency` | Each project is priced in USD (default) or PKR. Unit prices, sales and commissions are stored in the project's currency (columns keep their `_usd` names); totals that mix projects are converted to USD at the indicative rate. |
| `20261217000000_project_media` | Project photos, floor plans and location maps: public `dist-media` storage bucket (upload and delete by the project's developer team or admins) and the `dist_project_media` table. The first photo is the cover; a floor plan captioned like a unit's tower or type ("Tower A", "Type B") shows on that unit. |

**Setting up a new Supabase project.** Run the migrations in order in the SQL editor, or use `supabase db push` with the Supabase CLI. For a database that already has the distribution platform migration, `supabase/manual/developer_setup_all_in_one.sql` applies the four later migrations in one transaction. It is safe to run more than once.

**Production status.** All migrations above have been applied to the live project.

---

## Builds and releases

Profiles in `eas.json`:

| Profile | Output | Use |
| --- | --- | --- |
| `development` | APK with dev client | Day-to-day testing on a phone |
| `preview` | APK | Share a test build with the team |
| `production` | Android App Bundle / iOS build | Play Store and App Store |
| `production-apk` | APK | Production build installed directly |

```bash
npx eas build --profile preview --platform android
npx eas build --profile production --platform all
npx eas submit --profile production --platform ios
```

`appVersionSource` is `local` and `autoIncrement` is off, so **before every store build** raise `version`, `android.versionCode` and `ios.buildNumber` in `app.json` by hand. A store rejects a build number it has already seen.

---

## Development standards

These are the rules the team follows. They keep `main` always releasable and make every change easy to review and undo.

### 1. Branches

- `main` is the released code. **Nobody pushes to `main` directly.** All work goes through a pull request.
- Use one branch per piece of work, cut from the latest `main`:
  - `feature/<short-name>` for new features, for example `feature/property-distribution`
  - `fix/<short-name>` for bug fixes
  - `chore/<short-name>` for config, dependencies and docs
- Delete the branch after it is merged.

```bash
git checkout main && git pull
git checkout -b feature/my-change
# ...work, commit...
git push -u origin feature/my-change
# then open a pull request on GitHub
```

### 2. Commits

- One logical change per commit, with a message in the imperative that says what changed: `Add broker direct creation`, `Fix Android event form layout`.
- Not acceptable: `Save local changes`, `update`, `fix`. They tell the next developer nothing.
- Never commit `node_modules`, builds (`*.apk`, `dist/`), `.env` files, keystores (`*.jks`, `*.p12`, `*.p8`, `*.key`) or any secret. `.gitignore` already covers these.

### 3. Pull requests

A PR is ready to merge when:

- [ ] The **CI** check is green. It runs `npx tsc --noEmit` and bundles the app for Android, iOS and web (`.github/workflows/ci.yml`)
- [ ] The app starts and the changed screens were tried on Android, and on iOS or web where relevant
- [ ] The description says what changed, why, and how it was tested, with screenshots for UI changes
- [ ] Any database change is a new migration file (see below)
- [ ] No passwords, tokens or personal data are logged

Use **Squash and merge** for small PRs so `main` keeps one commit per change.

### 4. Database changes

- Every change is a **new** migration file. Never edit a migration that has already run on production; add a new one that alters it.
- Write migrations so they are safe to re-run where possible (`create … if not exists`, `drop … if exists`, `create or replace function`).
- Every new table gets RLS turned on, with its policies, in the same migration.
- Rules that must not be bypassed (permissions, money, status changes) belong in the database as RLS, triggers or RPCs, not only in the app.
- Test on a copy or branch database first. Apply to production only after the PR is approved, and note it in the PR.

### 5. Security

- Only the publishable key ships in the app. The `service_role` key lives only in Edge Function secrets.
- Don't log request bodies, passwords, tokens or personal data. `apiFetch` logs only the method and URL, and only in development.
- Private files such as KYC documents go in private buckets and are opened through short-lived signed URLs.
- Validate input on both sides: in the app for a friendly message, in the database for the real rule.

### 6. Code style

- TypeScript everywhere; avoid `any` in new code.
- Keep screens thin. Data access and business rules go in `features/<module>/`; `features/distribution` is the model to follow.
- All Supabase calls go through `apiFetch` from `AuthContext`, so auth headers and token refresh are handled in one place.
- UI must work from a 360 px phone up to a tablet and the web. Reuse the shared components in `features/distribution/ui.tsx` and `components/`.
- User-facing errors are plain language and say what to do next. Never show raw database errors.

### 7. Releases

1. Merge the release PRs into `main`.
2. Raise the version numbers in `app.json` in a PR of its own.
3. Build with the `production` profile and test the build on a real device.
4. Submit to the stores and tag the commit: `git tag v1.1.0 && git push --tags`.

---

## History of changes

| Date | Change |
| --- | --- |
| 2026-04-01 | Project created. Auth flow and first app screens. |
| 2026-04-03 | Profile UX, image picker, persisted auth and profile. First PR merged (#1). |
| 2026-04-05 | Member directory, sign-up flow, real-time messaging, splash screen, Expo config. |
| 2026-04-06 – 04-08 | Article publishing, avatar and media uploads, onboarding and navigation polish, Outfit typography. |
| 2026-04-10 | Real-time articles, members and messaging; app icon fitted to the launcher frame. |
| 2026-05-02 | In-app notification list added, then hidden until ready. |
| 2026-07-15 | Password recovery; local Expo files ignored in Git. |
| 2026-07-16 | Auth unified across platforms; in-app account deletion (Edge Function). |
| 2026-07-17 | Release 1.0.1. Event admin write policy and registration deadline. |
| 2026-07-20 – 07-23 | Live event management: speakers, sponsors, gallery, member-only events, registration forms, capacity limits. Android event form and splash fixes. |
| 2026-07-25 | Phone number optional during iOS sign-up. |
| 2026-12-10 | **Property Distribution module** (PR #2): developer self-registration with NTN / CNIC verification, admin panel with direct broker creation and application removal, inventory import, broker access, 72-hour reservations, sales and commissions, one role per account. Passwords and tokens no longer appear in logs. |

---

## Known gaps and next steps

- **Document upload on phones:** NTN / CNIC upload has been tested on web. It still needs a test on a real Android and iPhone build.
- **Next store release:** `app.json` is set to `1.1.0` (Android `versionCode` 11, iOS `buildNumber` 7). Raise it again before the release after that.
- **Admin identity:** the community admin is a hard-coded user id (`ADMIN_USER_ID`) in several screens, while Property Distribution uses the `dist_admins` table. Moving the whole app to the table would allow more than one admin.
- **Older tables:** the Property Distribution tables have full RLS. The older community tables should get the same RLS review.
- **Automated tests:** the repo has no test suite yet. Start with the business rules in `features/distribution/logic.ts`.
