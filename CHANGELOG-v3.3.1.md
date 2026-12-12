# FlexUp v3.3.1 — Live Server startup fix

- Loads the Premium Experience boot controller before the main application script so Firebase auth callbacks always have the splash controller available.
- Adds a recoverable startup timeout instead of leaving the app on an endless animated splash. When Firebase SDK is available, users can open the sign-in screen manually.
- Adds visible handling for JavaScript startup errors and unhandled startup promise rejections.
- Explicitly reveals the sign-in screen when Firebase reports a signed-out user.
- Bumps the service-worker cache to v3.3.1 so previously cached startup scripts are replaced.
- Keeps Firebase project configuration, database paths, account records, and workout data unchanged.
