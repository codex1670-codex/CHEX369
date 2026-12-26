# CHEX369 AR Battle Arena: architecture and status
- Camera and 3D: browser camera plus three.js (`TagArena`, `ArScene`). Placement uses GPS and compass, not ARCore surface anchors.
- Server: Socket.IO rooms in `arTag.js` own health, loot, range and score. One server instance only.
- Records: `ar_matches` in SQLite (backed up by the existing MongoDB persistence). No coin rewards.

Working: two arenas (up to 20), private codes, rejoin, hit detection, lobby, leaderboard, history, missions, achievements, graphics settings.

Not built: detailed rigged characters and animations, character choice in arenas, third-person view, joystick, surface detection in arenas,
public matchmaking, friend invitations, dynamic environments, training and solo modes in the hub, native ARCore module.

Untested: any real Android phone, GPS outdoors, phone detection with a real camera, 20-player load.

Next: (1) device test and tune aiming; (2) original rigged character models (.glb) from an artist, with choice synced to opponents;
(3) native Android ARCore app if surface anchors are required.
