# FlexUp

FlexUp is a workout and progress-tracking web app.

## Data safety

This build keeps the existing Firebase project (project ID: `ironpull`) and Realtime Database paths (`users/{uid}` and `challenges`). The `authDomain` is intentionally set to `flex-up.netlify.app` and proxied through Netlify so iOS Safari/Home Screen sign-in can use the same origin. Keep the existing `apiKey`, `databaseURL`, `projectId`, `messagingSenderId`, and `appId`; do not create a new Firebase project or database.

No migration or deletion of participant data is performed by this update. Existing Firebase Authentication users keep their Firebase UIDs, and their saved profile, logs, XP, friends, inventory, and achievements remain in the same database locations. Profile writes use Realtime Database `update()` rather than replacing the whole user record, so fields unknown to this app version (including any legacy/custom fields) are not wiped during a profile save.

## Enable Google sign-in

The app uses redirect sign-in directly on iOS and popup sign-in on other browsers (with redirect fallback if a popup is blocked). Netlify must proxy Firebase Auth helper paths through the app's own domain; the included `_redirects` file does this. This is required for redirect sign-in to work reliably in browsers that block third-party storage, including Safari 16.1+.

1. Open the existing Firebase project (project ID: `ironpull`) in Firebase Console. You can change its display name to **FlexUp** in project settings; do not change the project ID or create a replacement project.
2. Go to **Authentication → Sign-in method** and enable **Google**. Select a support email and save.
3. Go to **Authentication → Settings → Authorized domains** and add the exact hostname used to open the app (for example, your deployed `*.netlify.app` hostname). Add `localhost` too if testing locally.
4. In Google Cloud Console, open **APIs & Services → Credentials**, choose the Web OAuth 2.0 client used by the Firebase Google provider, and add this Authorized redirect URI: `https://flex-up.netlify.app/__/auth/handler`. Keep the existing `https://ironpull.firebaseapp.com/__/auth/handler` URI too.
5. Keep the existing Realtime Database and its data. The provided `database.rules.json` is a copy of the rules supplied with this project; publish it only to the same existing database if you intend to update its rules.
6. Deploy the project root to Netlify so the included `_redirects` file is published. Do not remove that file.

If Firebase reports `auth/unauthorized-domain`, the hostname in the error must be added to Authorized domains. If it reports `auth/operation-not-allowed`, Google provider has not been enabled in the existing project.

The hostname `flex-up.netlify.app` must be present in **Authentication → Settings → Authorized domains**. The app's `authDomain` is now `flex-up.netlify.app`; the rest of the Firebase project identity and database configuration remains unchanged.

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
