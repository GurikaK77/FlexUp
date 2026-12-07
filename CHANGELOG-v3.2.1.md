# FlexUp 3.2.1 — Legacy History Restore

- Restores earlier workout totals and sessions in the Push-Up dashboard and Analytics.
- Recognizes the v1/v2 shape `{ type: 'workout', sets, total, timestamp }` as legacy Push-Up history, consistent with the Georgian UI labels in the previous version.
- Calendar selection opens a read-only historical workout detail modal rather than blocking with an alert.
- Historical untyped records are protected from overwrite by new workout and rest-day actions.
- Firebase data is not migrated, rewritten or deleted. Explicitly tagged non-Push-Up sessions remain excluded from Push-Up totals.
- Service-worker cache version is incremented for installed PWA updates.
