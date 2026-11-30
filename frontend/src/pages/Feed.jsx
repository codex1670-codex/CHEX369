import { useCallback, useEffect, useRef, useState } from 'react';
import { useLive } from '../live.js';
import { createPortal } from 'react-dom';
import { api } from '../api.js';
import PostCard from '../components/PostCard.jsx';
import ReelFeedCard from '../components/ReelFeedCard.jsx';
import FeedItem from '../components/FeedItem.jsx';
import { mergeFirstPage, appendPage, removeById, keepIfSame } from '../perf/feedMerge.js';
import { useStableCallback } from '../perf/useStableCallback.js';
import { observeVisible } from '../perf/viewport.js';
import Avatar from '../components/Avatar.jsx';
import { useAuth } from '../AuthContext.jsx';
import StoriesBar from '../components/StoriesBar.jsx';
import MediaPicker from '../components/MediaPicker.jsx';
import CameraCapture, { cameraSupported } from '../components/CameraCapture.jsx';
import { defaultEdits, fileKind, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from '../editSettings.js';

export default function Feed({ onOpenProfile, onOpenStickies, onOpenLearn, onOpenAdmin }) {
  const { user } = useAuth();
  const [tab, setTab] = useState('following');
  const [posts, setPosts] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [caption, setCaption] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const [coinNote, setCoinNote] = useState('');
  const [media, setMedia] = useState(null);       // { file, kind, edits, … } from MediaPicker
  const [showMedia, setShowMedia] = useState(false);
  const [audience, setAudience] = useState('public'); // 'public' | 'followers'
  const [cameraOpen, setCameraOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false); // the composer is collapsed into a ＋ Post button until opened
  const camInputRef = useRef(null);

  // Live camera: take a photo or record a video, then it's attached to the post like any picked file.
  const useCapturedFile = (file) => {
    setCameraOpen(false);
    const kind = file && fileKind(file);
    if (!kind) return;
    if (kind === 'image' && file.size > MAX_IMAGE_BYTES) { setError(`That photo is too large — photos must be under ${MAX_IMAGE_BYTES / 1048576}MB.`); return; }
    if (kind === 'video' && file.size > MAX_VIDEO_BYTES) { setError(`That video is too large — videos must be under ${Math.round(MAX_VIDEO_BYTES / 1048576)}MB.`); return; }
    setError(''); setShowMedia(true);
    setMedia({ file, originalFile: file, kind, edits: kind === 'video' ? defaultEdits() : null, duration: 0 });
  };
  const openCamera = () => { if (cameraSupported()) setCameraOpen(true); else camInputRef.current?.click(); };

  // Every request carries a ticket; a slow answer for a tab the person already left is dropped instead of
  // overwriting the tab they are looking at now (previously a fast Following → For You switch could show the wrong feed).
  const ticket = useRef(0);
  const cursorRef = useRef(null);
  const busyMore = useRef(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const fetcherFor = (t) => (t === 'following' ? api.feedFollowing : api.feedForYou);

  const load = async (reset = true) => {
    const mine = reset ? ++ticket.current : ticket.current;
    try {
      const res = await fetcherFor(tab)(reset ? null : cursorRef.current);
      if (mine !== ticket.current) return;          // superseded by a newer request
      setPosts(old => (reset ? res.posts : appendPage(old, res.posts)));
      cursorRef.current = res.nextCursor;
      setCursor(res.nextCursor);
      setLoadFailed(false);
    } catch {
      if (mine !== ticket.current) return;
      if (reset) setLoadFailed(true);
    }
  };

  useEffect(() => { setPosts(null); setLoadFailed(false); cursorRef.current = null; setCursor(null); load(true); /* eslint-disable-next-line */ }, [tab]);

  const loadMore = async () => {
    if (busyMore.current || !cursorRef.current) return;
    busyMore.current = true; setLoadingMore(true);
    try { await load(false); } finally { busyMore.current = false; setLoadingMore(false); }
  };

  // Keep scrolling and the next page is already there: fetch when the end is ~1.5 screens away (the button stays as a fallback).
  const sentinelRef = useRef(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !cursor) return undefined;
    return observeVisible(el, (e) => { if (e.isIntersecting) loadMore(); }, { rootMargin: '0px 0px 150% 0px' });
    // eslint-disable-next-line
  }, [cursor, posts?.length]);

  // Stable identities for the cards (they are memoised: new function objects every render would defeat that).
  const openProfile = useStableCallback((u) => onOpenProfile?.(u));
  const drop = useCallback((id) => setPosts(list => removeById(list, id)), []);
  const sync = useCallback((item) => setPosts(list => (list ? list.map(x => (x.id === item.id ? keepIfSame(x, { ...item, kind: x.kind ?? item.kind }) : x)) : list)), []);

  // Live: when anyone posts / likes / comments / edits / deletes, quietly merge a fresh first page into
  // what is on screen. Scroll position, loaded older posts and open comment boxes are kept.
  useLive(['posts', 'reels', 'users', 'feed'], async (ev) => {
    // A deleted post disappears at once; a deactivated/deleted account's posts vanish too (no refresh).
    const goneId = ev?.postId || ev?.reelId;
    if (ev?.action === 'delete' && goneId) setPosts(old => removeById(old, goneId));
    if (ev?.action === 'account' && ev.status !== 'active') setPosts(old => (old ? old.filter(x => x.author?.id !== ev.userId) : old));
    // Nobody is looking → don't spend battery / data; the tab-visible event re-syncs the moment they return.
    if (typeof document !== 'undefined' && document.hidden) return;
    try {
      const res = await fetcherFor(tab)(null);
      // Unchanged posts keep their old object, so only cards that really changed re-render.
      setPosts(old => mergeFirstPage(old, res.posts, {
        goneId: ev?.action === 'delete' ? goneId : null,
        goneUserId: ev?.action === 'account' && ev.status !== 'active' ? ev.userId : null,
      }));
    } catch { /* offline — next event will catch up */ }
  });

  const submitPost = async (e) => {
    e.preventDefault();
    if (!caption.trim() && !media) return;
    setPosting(true);
    setError('');
    try {
      const res = media
        ? await api.uploadPost(media.file, caption.trim(), media.kind === 'video' ? media.edits : undefined, audience)
        : await api.createPost({ caption: caption.trim(), audience });
      setCaption('');
      setMedia(null);
      setShowMedia(false);
      setComposerOpen(false);
      if (tab === 'following') setPosts(p => [res.post, ...(p || [])]);
      const note = res.coinsEarned ? `🪙 You earned ${res.coinsEarned} CHEX coins for sharing 30 public posts this month!`
        : res.post?.audience === 'public' && res.coinStatus?.reason === 'repeat' ? 'This post repeats something you already shared, so it won’t count toward your 30-post coin goal.'
        : res.post?.audience === 'public' && res.coinStatus?.reason === 'copy' ? 'This post matches something already shared on CHEX, so it won’t count toward your 30-post coin goal.'
        : '';
      if (note) { setCoinNote(note); setTimeout(() => setCoinNote(''), 9000); }
    } catch (err) {
      setError(err.message);
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="page-narrow">
      {/* The CHEX logo: tap = back to top · long-press = call your AI pet back (the owl listens for [data-owl-home]) */}
      <button type="button" className="home-logo" data-owl-home="" aria-label="CHEX. Tap for the top, hold to call your AI pet" title="CHEX · hold to call your pet"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
        <img src="/logo.png" alt="" width="34" height="34" draggable="false" /><span>CHEX</span>
      </button>
      <StoriesBar />
      <div className="feed-tabs">
        <button className={tab === 'following' ? 'active' : ''} onClick={() => setTab('following')}>Following</button>
        <button className={tab === 'foryou' ? 'active' : ''} onClick={() => setTab('foryou')}>For You</button>
      </div>

      {!composerOpen && (
        <div className="feed-quick">
          <button type="button" className="btn-primary composer-toggle" onClick={() => setComposerOpen(true)} aria-expanded="false" aria-label="Write a new post">
            <span aria-hidden="true">＋</span> Post
          </button>
          {onOpenStickies && <button type="button" className="btn-ghost" style={{ width: 'auto', padding: '9px 16px' }} onClick={onOpenStickies} aria-label="Open sticky notes">📌 Sticky notes</button>}
          {onOpenLearn && <button type="button" className="btn-ghost" style={{ width: 'auto', padding: '9px 16px' }} onClick={onOpenLearn} aria-label="Open CHEX learn">🌍 CHEX learn</button>}
          {user.isAdmin && onOpenAdmin && <button type="button" className="btn-primary" style={{ width: 'auto', padding: '9px 16px' }} onClick={onOpenAdmin} aria-label="Open the admin panel">🛡️ Admin</button>}
        </div>
      )}

      {composerOpen && <form className="glass-card composer" onSubmit={submitPost}>
        <div style={{ display: 'flex', gap: 10 }}>
          <Avatar user={user} size={38} />
          <textarea
            placeholder="What's happening?"
            value={caption}
            onChange={e => setCaption(e.target.value)}
            maxLength={2200}
          />
        </div>
        {showMedia && (
          <div style={{ marginTop: 10 }}>
            <MediaPicker value={media} onChange={setMedia} disabled={posting} />
          </div>
        )}
        {error && <div className="error-banner" style={{ marginTop: 10 }}>{error}</div>}
        {coinNote && <div className="coin-toast" role="status">{coinNote}</div>}
        <div className="audience-picker" role="radiogroup" aria-label="Who can see this post">
          <span className="audience-label">Who can see this?</span>
          <button type="button" role="radio" aria-checked={audience === 'public'} className={audience === 'public' ? 'on' : ''} onClick={() => setAudience('public')}>
            <span aria-hidden="true">🌐</span> Public
          </button>
          <button type="button" role="radio" aria-checked={audience === 'followers'} className={audience === 'followers' ? 'on' : ''} onClick={() => setAudience('followers')}>
            <span aria-hidden="true">👥</span> Followers
          </button>
        </div>
        <div className="audience-hint">
          {audience === 'public' ? 'Anyone on CHEX can see this post.' : 'Only people who follow you can see this post.'}
        </div>
        <div className="composer-footer">
          {!media && <button type="button" className="btn-ghost" disabled={posting} onClick={openCamera} aria-label="Open camera to take a photo or video">📷 Camera</button>}
          {!showMedia && <button type="button" className="btn-ghost" onClick={() => setShowMedia(true)}>🖼️ Photo / video</button>}
          {showMedia && !media && <button type="button" className="btn-ghost" onClick={() => setShowMedia(false)}>Cancel media</button>}
          <button type="button" className="btn-ghost" disabled={posting} onClick={() => setComposerOpen(false)} aria-label="Close composer">Close</button>
          <button className="btn-primary" style={{ width: 'auto', padding: '9px 20px' }} disabled={posting || (!caption.trim() && !media)}>
            {posting ? (media ? 'Uploading…' : 'Posting…') : 'Post'}
          </button>
        </div>
        {cameraOpen && createPortal(
          <CameraCapture onCapture={useCapturedFile} onClose={() => setCameraOpen(false)} onFallback={() => { setCameraOpen(false); camInputRef.current?.click(); }} />,
          document.body)}
        <input ref={camInputRef} type="file" accept="image/*,video/*" capture="environment" hidden onChange={e => { useCapturedFile(e.target.files?.[0]); e.target.value = ''; }} />
      </form>}

      {posts === null && !loadFailed && <div className="empty-state"><span className="loading-dot" /> Loading feed…</div>}

      {posts !== null && posts.length === 0 && (
        <div className="empty-state">
          <div className="glyph">✨</div>
          {tab === 'following' ? 'Follow people to see their posts here.' : 'Nothing to show yet.'}
        </div>
      )}

      {posts === null && loadFailed && (
        <div className="empty-state">
          Couldn’t load the feed. <button type="button" className="btn-ghost" style={{ width: 'auto', padding: '6px 14px' }} onClick={() => { setLoadFailed(false); load(true); }}>Try again</button>
        </div>
      )}

      {posts?.map((p, i) => (
        <FeedItem key={p.kind === 'reel' ? `reel-${p.id}` : p.id} eager={i < 3}>
          {p.kind === 'reel'
            ? <ReelFeedCard reel={p} onOpenProfile={openProfile} onDeleted={drop} onSync={sync} />
            : <PostCard post={p} onOpenProfile={openProfile} onDeleted={drop} onSync={sync} />}
        </FeedItem>
      ))}

      {cursor && posts?.length > 0 && (
        <div style={{ textAlign: 'center' }} ref={sentinelRef}>
          <button className="btn-ghost" disabled={loadingMore} onClick={loadMore}>
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
}
