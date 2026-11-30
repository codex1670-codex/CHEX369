# DuoSync

DuoSync replaces the old **Private space** (the hidden second profile). It links **two real accounts** so each partner
can open the other's account — with full access **except messaging**.

## How people connect (both must consent)
1. **Person A** ticks the consent box and creates a one-time code (`XXXX-XXXX`, valid 10 minutes, single use).
2. **Person B** enters the code and ticks consent. That only sends a *request* — nothing is shared yet.
3. **Person A** sees who entered the code and approves (explicit consent). Now both consents are recorded and the link is `active`.
Either person can **disconnect at any time** (or cancel / decline a pending request). A pending request expires after 30 minutes.
One connection per person. Both people always see the status (DuoSync page, plus a chip while the partner is viewing).

## What a connected partner gets
* **Open the account** (DuoSync → *Open … account*): Home, Search, Reels, Chats, Alerts, Profile, Activity — everything behaves like the account itself.
* **Chats are live but view-only.** Sending, replying, forwarding, reacting, editing, deleting, pinning, group changes and calling are refused by the server. Viewing also leaves no trace: nothing is marked read, no "seen"/typing signals, no story-view receipts, and the owner's notifications are not marked read.
* **Live online activity** — online/offline of the partner, "partner opened/closed your account".
* **Deleted-content notifications** — when the partner deletes a message, photo or video (chat media, posts, reels, stories) a notification pops up live and an entry with a **preview** is kept in *Activity*.
* Not available inside a view (always refused): sign-in security (`/api/auth/*`: password, e-mail, 2FA, sessions, deactivate/delete account), push registration, the admin panel, calls, and managing DuoSync itself. An admin/master account is never inherited (`isAdmin` is always false in a view).

## Security design
* **Server-side authorization only.** A view is a *separate token type* (`typ: duosync-view`) signed with a key derived from the access secret: it cannot be used as a normal login and a normal token cannot be used as a view. It is re-validated against the database on **every request** (link `active`, viewer is a member, the viewed account is the other member, both accounts active) — disconnecting or deactivating cuts access on the very next request. TTL 1 hour.
* **Three layers keep messaging off:** (1) `middleware/duosyncGate.js` applies `viewPolicy()` (non-GET under `/messages`, all `/calls`, `/auth`, `/push`, `/admin`, `/duosync` are refused; case-insensitive); (2) `sendDirectMessage()` itself refuses inside a view context (AsyncLocalStorage), which also covers Notes replies, Games invites and Codex; (3) the realtime socket for a view gets none of the interactive handlers (no typing, calls, games) and never counts as the owner being online.
* **Codes:** 8 characters from a 31-letter/digit alphabet, stored only as an HMAC, single use, 10-minute expiry; 5 wrong guesses lock the person out for 15 minutes; every failure returns the same generic message (blocked/unavailable accounts are indistinguishable from wrong codes).
* **Previews** are copied into a *private* folder (`backend/duosync-private/`, override with `NEXA_DUOSYNC_DIR`) that is never served as a static file; they are delivered only by `GET /api/duosync/activity/:id/media` to the two members of an active link, max 30 MB each, kept 30 days (300 entries per link), and **erased when the link ends** or either account is deleted.
* Everything shared is visible to the person it is about (their own Activity feed lists the same items).

## API (`/api/duosync`, normal login required)
`GET /status` · `POST /code {consent:true}` · `DELETE /code` · `POST /connect {code, consent:true}` · `POST /accept {consent:true}` · `POST /decline` · `DELETE /link` · `POST /session` · `GET /activity?before=` · `GET /activity/:id/media`

Realtime events: `duosync:status`, `duosync:presence`, `duosync:viewing`, `duosync:activity`, `duosync:activity-removed`.

## Old Private space
On boot `legacyPrivateSpace.js` hands chats that were "moved to the second space" back to the normal Messages list and **deactivates** the old hidden profiles (their rows are kept; nothing is deleted). The legacy tables stay in the schema only so existing databases keep working.

## Tests
`backend/test/duosync.test.mjs` (28 tests: consent, code security, lockout, view token, view-only enforcement incl. case tricks, no read receipts, presence, deletion capture, private previews, disconnect erasure, expiry, legacy migration) and `frontend/test/duosync.test.jsx`.
