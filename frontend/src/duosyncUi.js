// Plain helpers for the DuoSync screens (kept free of React so they are easy to test).

// What both people agree to — shown before a code is created / entered / approved.
export const CONSENT_POINTS = [
  'Each of you can open the other\'s account, with full access EXCEPT messaging.',
  'Chats and messages can be viewed live, but nobody can send, reply, react or call from the connected account.',
  'You each see the other\'s live online activity, and get a notification (with a preview) when a message, photo or video is deleted.',
  'Everything shared is also visible to the person it is about. Either of you can disconnect at any time, which erases the activity history and previews.',
];

export const CONSENT_LABEL = 'I understand and agree to connect my account with this partner.';

/** Accepts "abcd efgh", "ABCD-EFGH" … and returns the typed code as "ABCD-EFGH" while it is being typed. */
export function formatCodeInput(raw) {
  const c = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}
export const isCompleteCode = (raw) => String(raw || '').replace(/[^A-Za-z0-9]/g, '').length === 8;

export function timeAgo(iso, now = Date.now()) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

const SOURCE_WORD = { chat: 'chat', post: 'post', reel: 'reel', story: 'story' };

/** One line for an activity-history item. `partnerName` is the partner's display name. */
export function describeActivity(item, partnerName = 'Your partner') {
  const who = item.isYou ? 'You' : partnerName;
  const whose = item.isYou ? 'your' : `${partnerName}'s`;
  const m = item.meta || {};
  switch (item.kind) {
    case 'online': return { icon: '🟢', text: `${who} came online` };
    case 'offline': return { icon: '⚪', text: `${who} went offline` };
    case 'session_opened': return { icon: '👁', text: item.isYou ? `${partnerName} opened your account (view-only chats)` : `You opened ${whose} account` };
    case 'session_closed': return { icon: '🚪', text: item.isYou ? `${partnerName} closed the view of your account` : `You closed the view of ${whose} account` };
    case 'message_deleted': return { icon: '🗑️', text: `${who} deleted a message${m.chat ? ` in the chat with ${m.chat}` : ''}${m.forMeOnly ? ' (for themselves)' : ''}` };
    case 'photo_deleted': return { icon: '🖼️', text: `${who} deleted a photo${item.source && item.source !== 'chat' ? ` (${SOURCE_WORD[item.source] || item.source})` : m.chat ? ` in the chat with ${m.chat}` : ''}` };
    case 'video_deleted': return { icon: '🎞️', text: `${who} deleted a video${item.source && item.source !== 'chat' ? ` (${SOURCE_WORD[item.source] || item.source})` : m.chat ? ` in the chat with ${m.chat}` : ''}` };
    default: return { icon: '•', text: 'Activity' };
  }
}

/** Deleted-content items are the ones worth a pop-up. */
export const isDeletionKind = (kind) => kind === 'message_deleted' || kind === 'photo_deleted' || kind === 'video_deleted';
