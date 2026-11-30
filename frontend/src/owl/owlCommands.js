// Voice commands the owl understands locally (instant, offline, English + Tamil). Anything it does not recognise goes to the AI chat.
// parseCommand(text) -> { type, ... } | null.   Types: nav, ai, screen, tour, circle, bye, dance, sleep, hello, stop, lang.
const NAV = [
  ['feed', /\b(home|feed|main page)\b|முகப்பு/], ['search', /\b(search|find|explore)\b|தேடல்|தேடு/], ['reels', /\b(reels?|videos?)\b|ரீல்ஸ்|வீடியோ/],
  ['messages', /\b(messages?|chats?|inbox)\b|செய்தி|அரட்டை|மெசேஜ்/], ['notifications', /\b(notifications?|alerts?)\b|அறிவிப்பு/], ['games', /\b(games?|play)\b|விளையாட்டு/],
  ['profile', /\b(profile|my account)\b|சுயவிவரம்|ப்ரொஃபைல்/], ['settings', /\b(settings?|preferences)\b|அமைப்பு/], ['learn', /\b(learn|lessons?|study)\b|பாடம்|கற்க/],
  ['snap', /\b(camera|snap)\b|கேமரா/], ['gallery', /\bgallery\b|கேலரி/], ['stickies', /\b(sticky|stickies|notes?)\b|குறிப்பு/], ['coins', /\bcoins?\b|நாணயம்/],
  ['sim3d', /\b(3d|simulation)\b/], ['mylife', /\b(duo ?sync|my life)\b/],
];
export const NAV_LABEL = { feed: 'Home', search: 'Search', reels: 'Reels', messages: 'Messages', notifications: 'Notifications', games: 'Games', profile: 'your profile', settings: 'Settings', learn: 'Learn', snap: 'the camera', gallery: 'the Gallery', stickies: 'Sticky notes', coins: 'CHEX Coins', sim3d: 'CHEX Simulation', mylife: 'DuoSync' };
const OPEN = /\b(open|go to|goto|go|show( me)?|take me( to)?|launch|switch to|visit|navigate( to)?)\b|திற|செல்|காட்டு|போ/;

export function parseCommand(raw) {
  const t = String(raw || '').toLowerCase().replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const words = t.split(' ').length;
  if (/^(stop|quiet|shut up|enough|silence|be quiet|நிறுத்து)$/.test(t)) return { type: 'stop' };
  if (/\b(speak|talk|reply|answer|switch|change)\b.*\b(tamil)\b|தமிழில்/.test(t)) return { type: 'lang', lang: 'ta' };
  if (/\b(speak|talk|reply|answer|switch|change)\b.*\b(english)\b|ஆங்கிலத்தில்/.test(t)) return { type: 'lang', lang: 'en' };
  if (/\b(bye|goodbye|go away|fly away|leave|see you|take off)\b|போய் வா|பை பை|விடை/.test(t)) return { type: 'bye' };
  if (/\b(dance|celebrate|party|do a trick|jump)\b|நடனம்|ஆடு/.test(t)) return { type: 'dance' };
  if (/\b(sleep|good ?night|take a nap)\b|தூங்கு/.test(t)) return { type: 'sleep' };
  if (/\bcircle\b|வட்டம/.test(t)) return { type: 'circle' };
  if (/what can (chex|you|i|this app) do|your features|help me|how do (i|you) use|என்ன செய்ய/.test(t)) return { type: 'tour' };
  if (/(explain|describe|what'?s|what is|tell me about).*\b(screen|page)\b|where am i|(திரை|பக்கம்).*(விளக்கு|என்ன)/.test(t)) return { type: 'screen' };
  if (/\b(open|start|call|wake)\b.*\b(chex ai|assistant|ai chat|command bar)\b/.test(t)) return { type: 'ai' };
  if (words <= 3 && /^(hi|hello|hey|hai|hola|vanakkam|good (morning|evening|afternoon))\b|^வணக்கம்/.test(t)) return { type: 'hello' };
  if (OPEN.test(t) || words <= 2) { for (const [route, rx] of NAV) if (rx.test(t)) return { type: 'nav', route }; }
  return null;
}
