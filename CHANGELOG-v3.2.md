# FlexUp 3.2 — Nova Rebuild

## New experience
- Rebuilt the Home dashboard with a new visual hierarchy, challenge ring, daily workout card, quick metrics, weekly activity, recent sessions and shortcuts.
- Rebuilt Analytics with push-up-only metrics, achievements and current challenge progress.
- Refreshed the global UI system: navigation dock, cards, controls, typography, forms, calendar, profile, friends, shop, modals and authentication surfaces.
- Added a dedicated challenge management card to the profile.

## Goal reset
- Users can start a new goal with a new challenge duration and daily push-up target.
- Reset records a new `goalStartDate` and `goalStartedAt` timestamp. Progress starts from that point.
- Workout logs, old history, XP, achievements, profile, friends and inventory are not removed.
- Goal counters count Push-Up sessions after the current goal start. The v3.2.1 compatibility patch includes earlier untyped records in Push-Up history based on the earlier Georgian app labels, without rewriting Firebase data.
- Firebase rules include write permission for the two new goal metadata fields, using the same owner/admin condition as other profile fields.

## Compatibility
- Existing Firebase project ID, database URL, auth provider, user IDs, data locations, workout schema and service worker auth proxy remain unchanged.
- No destructive database migration is performed.
