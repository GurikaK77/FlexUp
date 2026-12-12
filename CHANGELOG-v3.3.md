# FlexUp v3.3 — Premium Start & More

- Replaced the initial login flash with an immersive FlexUp loading screen.
- Waits for Firebase authentication state before exposing the login form.
- Keeps the splash visible while the authenticated profile and initial account data load.
- Shows a retry state if account data cannot be loaded.
- Rebuilt the More page with a profile summary, quick access shortcuts, preferences, connection status, notebook and account actions.
- Added premium-experience.css and premium-experience.js to the service-worker shell; bumped cache version.
- Preserved existing Firebase configuration and all user-data paths.
