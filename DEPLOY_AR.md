# Before releasing CHEX369 AR games
1. Set `NEXA_MASTER_PASS1_HASH` and `NEXA_MASTER_PASS2_HASH` (see ADMIN.md). Do not keep the built-in ones.
2. Set your own production token secrets and allowed origins. Serve over HTTPS (camera and AR need it).
3. Back up `nexa.db`. New `ar_*` tables are created at startup.
4. Run one server instance: squad rooms live in memory.
5. `npm run build`, then `npm test`. 16 frontend tests already failed on the original project; fix or review them.
6. Device tests: AR checklist in the plan; an arena match on a low-end Android; a squad match on two phones, including dropping Wi-Fi.
7. Load test squad matches before inviting many players.
8. Keep the previous build and database backup so you can roll back.
