# ADR-0017: Permanent Deletion

- accepted - 2026-11-29

## Decision

- Deleting from Trash removes entries from the document on all synced devices. Trash is emptied only manually.
- A project is deleted with its to-dos, a reference list with its items.
- Deletion wins over a concurrent offline restore or edit. Content added offline to a deleted project or list is kept: to-dos lose their project, items move to Inbox.
- Entries hidden by earlier versions reappear in Trash.
- Change history is not compacted.
