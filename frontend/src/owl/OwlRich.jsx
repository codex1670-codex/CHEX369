import { memo } from 'react';

// Rich content for the companion's speech bubble: pictures, videos, audio and tappable links.
// Only http(s) and same-site (/…) addresses are ever used, so a reply can never smuggle in javascript: or data: links.
const SAFE = /^(https?:\/\/|\/(?!\/))/i;
const IMG = /\.(png|jpe?g|gif|webp|avif)(\?[^\s]*)?$/i;
const VID = /\.(mp4|webm|mov|m4v)(\?[^\s]*)?$/i;
const AUD = /\.(mp3|wav|ogg|m4a)(\?[^\s]*)?$/i;
const URL_RE = /(https?:\/\/[^\s<>"')\]]+)/g;
const trimUrl = (u) => u.replace(/[.,;:!?]+$/, '');

export const mediaKind = (m) => m?.kind || (IMG.test(m?.url || '') ? 'image' : VID.test(m?.url || '') ? 'video' : AUD.test(m?.url || '') ? 'audio' : '');

export const OwlMedia = memo(function OwlMedia({ m }) {
  const url = m?.url; if (!url || !SAFE.test(url)) return null;
  const kind = mediaKind(m);
  if (kind === 'image') return <a className="owl-media" href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={m.prompt || 'Picture'} loading="lazy" decoding="async" onError={(e) => { e.currentTarget.parentNode.style.display = 'none'; }} /></a>;
  if (kind === 'video') return <div className="owl-media"><video src={url} controls playsInline loop preload="metadata" /></div>;
  if (kind === 'audio') return <div className="owl-media aud"><audio src={url} controls preload="none" /></div>;
  return null;
});

/** Plain text with tappable links; a bare picture / video address becomes the picture / video itself. */
function OwlRich({ text = '' }) {
  const out = []; let last = 0, k = 0, m;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text))) {
    const url = trimUrl(m[1]); if (m.index > last) out.push(text.slice(last, m.index));
    const kind = IMG.test(url) ? 'image' : VID.test(url) ? 'video' : AUD.test(url) ? 'audio' : '';
    out.push(kind ? <OwlMedia key={k++} m={{ url, kind }} /> : <a key={k++} className="owl-link" href={url} target="_blank" rel="noopener noreferrer">{url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42)}</a>);
    last = m.index + url.length; URL_RE.lastIndex = last;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}
export default memo(OwlRich);
