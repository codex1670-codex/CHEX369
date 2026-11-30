// The old "Private space" (a second hidden, password-protected profile) was replaced by DuoSync. Existing databases
// may still contain its data, so on every boot (idempotent, cheap) we make sure nothing is left half-working:
//   * chats that were "moved to the second space" are handed back to the owner's normal Messages list, and
//   * the hidden second identities are DEACTIVATED (not deleted — their data stays in the database), so they can no
//     longer be seen, searched, followed, messaged or signed into by anyone.
// The legacy tables themselves are left untouched.
import db from './db.js';
import persistence from './persistence.js';

export function retireLegacyPrivateSpace() {
  try {
    const moved = db.prepare('DELETE FROM space_chats').run().changes;
    const hidden = db.prepare("UPDATE users SET account_status = 'deactivated' WHERE private_owner_id IS NOT NULL AND account_status = 'active'").run().changes;
    if (hidden) persistence.syncUsersSoon();
    if (moved || hidden) console.log(`[nexa] Private space retired: ${moved} moved chat(s) restored, ${hidden} hidden profile(s) deactivated.`);
  } catch (err) {
    console.warn('[nexa] could not retire the legacy private space:', err.message);
  }
}
