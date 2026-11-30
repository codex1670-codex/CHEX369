import { memo, useEffect, useRef, useState } from 'react';
import { observeVisible, viewportSupported } from '../perf/viewport.js';
import { getPerf } from '../perf/perfProfile.js';

// CHEX SMOOTH — feed windowing ("virtualisation") for variable-height cards.
//
// A real fixed-row virtual list can't be used here: posts have unknown, changing heights (photos, videos, 3D,
// open comment boxes). So each card gets a thin wrapper that keeps its place in the page but only mounts the
// card's real content while it is within a few screens of the viewport. Far away, the card is replaced by an
// empty box of exactly the height it had, so:
//   • scroll position and scrollbar length never jump (the height is measured, not guessed),
//   • images, videos, 3D viewers, observers and timers of far-away cards cost nothing (memory + CPU),
//   • DOM node count stays flat however far the person scrolls.
//
// Safety rules (a card is NEVER unmounted while…):
//   • it holds keyboard focus, or has interactive UI open (comments, menus, editors, share sheet – the cards mark
//     themselves with data-keep-mounted)
//   • it has not been measured yet
// Cards report local changes (like/save/edit) up to the feed list (onSync), so a card remounts with the same state.

export const FEED_ESTIMATE_PX = 560;

/** How many viewport-heights to keep mounted above and below the screen, by device tier. */
export function windowMarginFor(tier) {
  return tier === 'high' ? 300 : tier === 'low' ? 100 : 180;   // % of viewport height
}

function FeedItem({ children, eager = false, estimate = FEED_ESTIMATE_PX }) {
  const ref = useRef(null);
  const measured = useRef(0);
  // No IntersectionObserver (old browser / tests): everything stays mounted, exactly like before.
  const [near, setNear] = useState(eager || !viewportSupported());
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || !viewportSupported()) return undefined;
    const pct = windowMarginFor(getPerf().tier);
    return observeVisible(el, (entry) => {
      if (entry.isIntersecting) { setNear(true); return; }
      // Leaving the window: keep it if the person is using this card.
      if (el.contains(document.activeElement) || el.querySelector('[data-keep-mounted]')) return;
      const h = el.getBoundingClientRect().height;
      if (h > 0) measured.current = h;
      if (measured.current > 0) setNear(false);   // never collapse an unmeasured card
    }, { rootMargin: `${pct}% 0px ${pct}% 0px` });
  }, []);

  // After a card (re)mounts, hold its old height for a moment so late-loading media can't shove the page around.
  useEffect(() => {
    if (!near || !measured.current) return undefined;
    setSettling(true);
    const t = setTimeout(() => setSettling(false), 1800);
    return () => clearTimeout(t);
  }, [near]);

  const style = near
    ? (settling && measured.current ? { minHeight: measured.current } : undefined)
    : { height: measured.current || estimate };

  return (
    <div ref={ref} className="feed-item" data-windowed={near ? undefined : ''} style={style}>
      {near ? children : null}
    </div>
  );
}

export default memo(FeedItem);
