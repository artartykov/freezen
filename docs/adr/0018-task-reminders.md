# ADR-0018: Task Reminders

- accepted - 2026-11-29

## Decision

- Schedule reminders locally on each device: `tauri-plugin-notification` on Android, the Notification API in an open browser tab.
- Reminders sync and fire on every device that has them.
- A reminder fires once and clears `remindAt`. A missed reminder fires on the next start.
