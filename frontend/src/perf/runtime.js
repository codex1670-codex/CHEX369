// CHEX SMOOTH — runtime flags the CSS uses to keep scrolling at full frame rate.
//
//   <html data-scrolling>      set while the page is moving, removed ~140 ms after it stops
//   <html data-page-hidden>    set while the tab / app is in the background
//
// perf.css uses them to pause purely decorative infinite animations and to drop live backdrop blur only while
// the content is actually moving. Nothing changes when the person is still, so the premium look is untouched.
//
// One passive capture listener on window sees scrolls of every scroller (feed, chat, modals), costs almost
// nothing, and does only two cheap things per event: reset a timer and (once per scroll burst) set an attribute.

export const SCROLL_IDLE_MS = 140;
let started = false;

export function initRuntimePerf(doc = typeof document !== 'undefined' ? document : null, win = typeof window !== 'undefined' ? window : null) {
  if (!doc || !win || started) return () => {};
  started = true;
  const root = doc.documentElement;
  let scrolling = false;
  let timer = 0;

  const stop = () => { scrolling = false; timer = 0; root.removeAttribute('data-scrolling'); };
  const onScroll = () => {
    if (!scrolling) { scrolling = true; root.setAttribute('data-scrolling', ''); }
    if (timer) win.clearTimeout(timer);
    timer = win.setTimeout(stop, SCROLL_IDLE_MS);
  };
  const onVis = () => {
    if (doc.visibilityState === 'hidden') root.setAttribute('data-page-hidden', '');
    else root.removeAttribute('data-page-hidden');
  };

  win.addEventListener('scroll', onScroll, { passive: true, capture: true });
  win.addEventListener('touchmove', onScroll, { passive: true, capture: true });
  doc.addEventListener('visibilitychange', onVis);
  onVis();

  return () => {
    started = false;
    if (timer) win.clearTimeout(timer);
    win.removeEventListener('scroll', onScroll, { capture: true });
    win.removeEventListener('touchmove', onScroll, { capture: true });
    doc.removeEventListener('visibilitychange', onVis);
    root.removeAttribute('data-scrolling');
    root.removeAttribute('data-page-hidden');
  };
}
