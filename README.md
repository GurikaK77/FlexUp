# FlexUp

FlexUp is a workout and progress-tracking web app.

## Data safety

This build intentionally keeps the existing Firebase project configuration (project ID: `ironpull`) and the existing Realtime Database paths (`users/{uid}` and `challenges`). Do **not** create a new Firebase project or change the Firebase `apiKey`, `authDomain`, `databaseURL`, `projectId`, `messagingSenderId`, or `appId` when deploying this version if you need existing participants' accounts and workout history to remain available.

No migration or deletion of participant data is performed by this update. Existing Firebase Authentication users keep their Firebase UIDs, and their saved profile, logs, XP, friends, inventory, and achievements remain in the same database locations. Profile writes use Realtime Database `update()` rather than replacing the whole user record, so fields unknown to this app version (including any legacy/custom fields) are not wiped during a profile save.

## Enable Google sign-in

The app now attempts Google popup sign-in and automatically falls back to redirect sign-in when the browser blocks popups. Firebase Console settings are still required:

1. Open the existing Firebase project (project ID: `ironpull`) in Firebase Console. You can change its display name to **FlexUp** in project settings; do not change the project ID or create a replacement project.
2. Go to **Authentication → Sign-in method** and enable **Google**. Select a support email and save.
3. Go to **Authentication → Settings → Authorized domains** and add the exact hostname used to open the app (for example, your deployed `*.netlify.app` hostname). Add `localhost` too if testing locally.
4. Keep the existing Realtime Database and its data. The provided `database.rules.json` is a copy of the rules supplied with this project; publish it only to the same existing database if you intend to update its rules.

If Firebase reports `auth/unauthorized-domain`, the hostname in the error must be added to Authorized domains. If it reports `auth/operation-not-allowed`, Google provider has not been enabled in the existing project.

Also add `flex-up.netlify.app` exactly (without `https://` or a trailing slash) to **Authentication → Settings → Authorized domains**. This is required for Google sign-in on the live Netlify site.

## Run locally

This is a static web app. Serve this folder through a local web server (not by opening `index.html` as a `file://` URL), then open the local URL in a browser. For example, with Python installed:

```bash
python -m http.server 8000
```

Open `http://localhost:8000` and make sure `localhost` is in Firebase Authorized domains.

## Files

- `index.html` — FlexUp page and app shell
- `script.js` — app, Firebase configuration, authentication, and data sync
- `script_patch.js` — retained legacy patch file; it is not loaded by `index.html`
- `styles.css` — visual styles
- `database.rules.json` — supplied Realtime Database rules
