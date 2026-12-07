# FlexUp 3.0 — Push-Up Tracker

FlexUp is a mobile-first push-up workout and progress tracker.

## Data safety and compatibility

- The Firebase project remains `ironpull`; keep the existing Firebase Authentication users, Realtime Database URL, API key, project ID, messaging sender ID and app ID.
- The existing `users/{uid}` records, logs, friends, XP, inventory, themes, titles, frames and achievements remain in place. No bulk migration or deletion is performed.
- Historical v1/v2 workout entries without an `exercise` field are included in Push-Up totals for backwards compatibility with the earlier Georgian UI, which labelled the logged activity as აჯიმანიები. The app does not rewrite these records in Firebase. Selecting one in the calendar opens a read-only detail view, protecting its original sets and totals. Explicitly tagged non-Push-Up records remain excluded. New sessions are saved with `exercise: "pushups"` and `schemaVersion: 2`.
- User profile writes use partial `update()` operations. Logs are written per date so updating one day does not replace the complete history. The role field is never included in normal profile saves.
- An optional local offline queue stores pending profile/log changes in localStorage and sends them when connectivity returns. A cached profile/history snapshot allows the app shell and previously loaded data to be viewed offline on the same device.

## Features in this release

- Push-up-only workout logging with sets, rep counts and optional session notes.
- Personal best set, tracked push-up totals, weekly volume and seven-day chart.
- XP levels, progress bars and additional push-up achievements.
- Weekly training plan with selected training days, sets, reps per set and daily target.
- Optional notification reminder while the app is open and notification permission is granted. This is not server-driven background push; background reminders need separate push infrastructure.
- Friends leaderboard, limited to the friends already saved in the user profile.
- PWA shell caching and offline write queue.
- English and Georgian UI.

## Firebase setup

1. Use the existing Firebase project (`ironpull`). Do not create a replacement project or change its Realtime Database URL.
2. Keep Google sign-in enabled. The deployed hostname `flex-up.netlify.app` must be listed in Authentication → Settings → Authorized domains.
3. Keep the Google OAuth Web client currently connected to the Firebase Google provider. Its authorized redirect URI list should include `https://flex-up.netlify.app/__/auth/handler` and retain the existing `https://ironpull.firebaseapp.com/__/auth/handler`.
4. Keep the Netlify `_redirects` file at the published site root. It proxies `/__/auth/*` to the original Firebase helper domain for Safari/iOS redirect sign-in.
5. `database.rules.json` has been tightened so users cannot write their own `role` field. Review it carefully and publish it to the same existing Realtime Database when ready. Existing admin accounts keep their role value. Test sign-in, profile save, logs, friends and admin access after publishing.

## Deploy to Netlify

Publish the contents of this folder as the site root. Include `_redirects`, `sw.js`, `enhancements.js`, `site.webmanifest`, `favicon.svg` and `icon-512.png`.

## Run locally

Serve this folder with a local web server (not `file://`):

```bash
python -m http.server 8000
```

Open `http://localhost:8000` and make sure `localhost` is present in Firebase Authorized domains.


## Visual refresh v3.1

The default appearance now uses the Midnight Pulse palette: midnight navy surfaces, electric violet primary accents, cyan secondary accents, and lime success states. Existing pages, Firebase integration, user data paths, and push-up-only workout behavior remain unchanged. The service-worker cache was incremented so installed PWAs can receive the new visual assets.


## Visual rebuild v3.2 — Nova

- The Home and Analytics screens have been rebuilt with a new app-style layout and updated navigation, cards, forms, charts and responsive surfaces.
- A goal can be reset from Home or Profile. The user chooses a new duration and daily push-up target.
- Reset stores `goalStartDate` and `goalStartedAt`. It does not remove workout logs, history, XP, achievements, friends or inventory.
- Current goal progress counts Push-Up sessions recorded after the reset timestamp, including earlier untyped sessions when their date falls inside the active goal period. Lifetime totals include all earlier untyped workout records. No legacy Firebase log is rewritten or deleted.
- The database rules file includes owner/admin write rules for `goalStartDate` and `goalStartedAt`; review and publish it to the existing Firebase project when ready.


## Compatibility fix v3.2.1 — Legacy history restore

- Restored historical workout totals and sessions in Home/Analytics by recognizing the earlier `{ type: 'workout', sets, total, timestamp }` schema as legacy Push-Up history, consistent with the older Georgian UI labels.
- Calendar taps on these older dates now open a read-only workout detail modal instead of showing an alert and refusing to open.
- Legacy records are protected from overwrite by new workout or rest-day actions. Firebase records remain unchanged; no bulk migration is performed.
- Explicitly tagged workouts for another exercise are still excluded from Push-Up metrics.
- Service-worker cache version increased to ensure installed Home Screen apps receive the compatibility fix.
