# FlexUp 3.0 — Push-Up Tracker

FlexUp is a mobile-first push-up workout and progress tracker.

## Data safety and compatibility

- The Firebase project remains `ironpull`; keep the existing Firebase Authentication users, Realtime Database URL, API key, project ID, messaging sender ID and app ID.
- The existing `users/{uid}` records, logs, friends, XP, inventory, themes, titles, frames and achievements remain in place. No bulk migration or deletion is performed.
- Historical workout entries without an `exercise` field are treated as legacy history. They remain in the calendar and overall rep history, but are not automatically relabeled as push-ups. New sessions are saved with `exercise: "pushups"` and `schemaVersion: 2`.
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
- Current goal progress counts explicitly tagged push-up sessions recorded after the reset timestamp. Legacy untyped workout history remains unchanged and is not reclassified.
- The database rules file includes owner/admin write rules for `goalStartDate` and `goalStartedAt`; review and publish it to the existing Firebase project when ready.


## Premium startup + More refresh v3.3

- Added an immersive branded startup screen. The login form remains hidden until Firebase resolves the persisted authentication state, preventing a brief login-screen flash for returning users.
- When a user is authenticated, the splash remains visible while the profile and initial account data load. Database load errors show a retry state instead of presenting a misleading login screen.
- Rebuilt the More page with a compact account card, training-plan and inventory shortcuts, language selector, connection status, notebook, help, UID copy and sign-out actions.
- Added `premium-experience.css` and `premium-experience.js`; both are included in the service-worker app shell. Cache version updated to `flexup-shell-v3.3-premium`.
- No Firebase project configuration, database paths, profile fields, logs or existing workout records were changed by this UI update.
