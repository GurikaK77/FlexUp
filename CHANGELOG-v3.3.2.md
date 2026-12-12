# FlexUp v3.3.2 — Account startup completion hotfix

- Fixes the actual startup hang: the v3.3.1 enhancements layer replaced `syncFromFirebase` but did not dismiss the premium splash after a successful account/quest load.
- Explicitly completes the splash on signed-out, missing-profile/onboarding, successful profile load, and local-cache fallback paths.
- Adds bounded timeouts for the Firebase profile and quest reads, with visible recoverable error handling.
- Uses cached account data when the network read fails, without overwriting server data.
- Updates the core console version marker and service-worker cache name.
- Does not change Firebase project ID, database URL, user paths, or existing workout records.
