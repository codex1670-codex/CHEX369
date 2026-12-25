# CHEX369 AR Battle Royale: plan and status

Status words: **Built** = code written, not yet proven on a phone. **Part** = some of it. **To do** = nothing yet.
A section is "done" only after it passes tests on a supported device.

## Architecture
- Frontend: React + Vite, three.js loaded only when AR opens. AR lives in `frontend/src/pages/ArSurvival.jsx`, rules in `arRules.js`.
- Multiplayer (next): the existing Express + Socket.IO backend owns match state; the phone sends requests, never scores.
- Storage: use the backend's existing data layer, with MongoDB models added after it is reviewed.
- Shared AR: each phone has its own coordinates, so players must align on a common marker or spot before positions are synced.

## All 30 sections
| # | Section | Phase | Status |
|---|---|---|---|
| 1 | Inspect project | 1 | Part: camera, AR, Games, tests checked; auth and database not reviewed |
| 2 | Live camera AR | 1 | Part: camera, hit test, anchors, depth request, cleanup. No light estimation or virtual arena |
| 3 | Game modes (12) | 3-4 | Part: AR and arena modes, squad match, private rooms |
| 4 | Lobby and matchmaking | 4 | Part: quick match, room codes, ready, countdown, reconnect. No invites |
| 5 | Survival loop | 3 | Part: arena match with safe zone, drones, results |
| 6 | Medkits and supplies | 2 | Part: rarity, sound, last-game history. No respawn rules |
| 7 | Health and shield | 2 | Part: health, shield, energy. No revive |
| 8 | Characters | 3 | Part: body, outfit, hair, glasses; walk, idle, jump |
| 9 | Abilities | 3 | Part: Scanner Pulse (AR), Speed Boost (arena) |
| 10 | Pets (reuse existing CHEX Pets) | 3 | Part: four simple pets that follow |
| 11 | Maps | 3 | Part: one training map |
| 12 | Objectives and interaction | 2 | Part: tap to collect, item-count mission |
| 13 | Inventory | 5 | Part: inventory saved from squad matches. No equip or capacity |
| 14 | Team Clash, Custom, Challenge | 4 | To do |
| 15 | Friends and safety tools | 5 | Part: existing blocks respected in rooms |
| 16 | Guilds | 6 | Part: create, join, leave, announcement, ranking. No emblems, roles or invites |
| 17 | Progression and ranks | 5 | Part: XP, leaderboards, ranks, daily and weekly missions |
| 18 | Battle pass | 6 | Part: free season track with titles (not yet shown on profiles). No premium track |
| 19 | Events | 6 | Part: admin double-points event |
| 20 | HUD and controls | 2 | Part: health, shield, score, pause, exit |
| 21 | Audio and effects | 6 | To do |
| 22 | Networking | 4 | Part: server-run 2-4 player match, single server, not load tested |
| 23 | Backend and database | 4-5 | Part: AR tables in the existing SQLite database |
| 24 | Performance | 8 | Part: lazy load, shared meshes, database index. Not measured |
| 25 | Privacy and safety | 1 | Built: permission on start, no recording, pause, play-area limit |
| 26 | CHEX369 UI | 1 | Part: entry button and glass cards |
| 27 | Admin | 7 | Part: stats, event, squad on/off, ban, suspicious games |
| 28 | Testing | all | Part: server tests and build; no device or load test |
| 29 | Phases | all | Phases 1-3 have a first version; device checks pending |
| 30 | Acceptance | 8 | Not met |

## Phase 1 device check (Android with ARCore, Chrome, HTTPS)
1. Start each mode; allow the camera. Deny it once and check the message.
2. Move the phone over a floor and a table: items should appear only on flat surfaces and stay put.
3. Collect each item type; use a medkit and watch the bar and cooldown.
4. Walk past the limit (Training 1.5 m, others 4 m): the game should pause, then resume on return.
5. Press Pause, switch apps, come back. Exit and restart five times without slowdown.

## Existing test failures
16 tests in 6 files fail on the original upload too. They should be fixed before release.
