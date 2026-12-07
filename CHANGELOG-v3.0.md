# FlexUp v3.0

## Product direction

- The interface and new workout tracking are focused on Push-Ups.
- Historical untyped workout records remain intact and are shown as legacy activity; they are not assumed to be Push-Ups.

## Added

- Push-Up sessions with configurable sets, reps and an optional session note.
- Push-Up-specific totals, best set, session count and seven-day volume chart.
- XP levels with progress to the next level.
- New Push-Up milestones and XP rewards for newly unlocked achievements.
- Weekly training plan with selected days, sets, reps per set and daily target.
- Optional local notification reminder, checked while the app is open and permission is granted.
- Friends leaderboard limited to existing saved friends.
- Local profile/history cache and a persistent offline write queue.
- PWA shell cache, including best-effort caching of Firebase SDK scripts.
- More granular Realtime Database write rules; regular profile saves do not write the privileged role field.

## Compatibility and limitations

- Firebase project ID and Realtime Database paths are unchanged.
- No participant account, UID, or old workout record is migrated or deleted.
- Old workouts without `exercise: "pushups"` remain in legacy totals and calendar history.
- The reminder is not server-driven background push. It checks while FlexUp is foreground/open; background push requires additional push infrastructure.
- XP remains client-generated in this static app. A server-side trusted function would be needed to make rewards resistant to client tampering.
- The new `database.rules.json` must be reviewed and published to the existing Realtime Database. Existing admin role values are preserved; users cannot set their own role through the normal app save flow or the supplied rules.
