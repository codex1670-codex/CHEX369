## CHEX 3D pets — soft fur + artist-model pipeline
- **Soft fur:** the pointed triangular fur locks are now wide, rounded, flat-lying tufts with surface-following normals and root colours blended into the coat. Same rig, clips and face layer; GLBs ~+15% size (~510 KB before `pets:optimize`). `petDefs.json` version 2 (cache-bust).
- **Pipeline for authored models:** `npm run pets:import -- file.glb petId [--install]` validates a GLB against the rig/clip/budget contract (`docs/PET_ART_DIRECTION.md`) and installs it. Reference art saved in `docs/pets/reference/`.
- Reference previews of the 9 pets (idle, curious, sad) in `frontend/scripts/pets/previews/`. Still stylised procedural models, not a match for the reference art; that needs artist-made textured models via the pipeline above.

## CHEX pet — stands ON TOP of the menu bar (bug fix)
- **Bug:** on phones the pet was drawn about one pet-height *below* its box, so it sat on / behind the bottom bar and half off the screen. Cause: an empty block-level WebGL `<canvas>` (left over from boot, before the 2D sprite was chosen) sat in the same box and pushed the sprite's SVG down.
- **Fix:** the canvas is removed as soon as a 2D pet / fallback is used, is `position:absolute` (out of the layout flow) and hidden for sprite/fallback modes; the sprite fills its box. The pet now stands 2px above the bar's top edge (was 8px), and the drag-to-reposition maths uses the same value.
- Verified in a real browser against the real app (390x800 phone: pet feet at y=723, bar top at y=726; desktop too). New test in `test/owl.test.jsx`.
- Files: `owl/OwlCompanion.jsx`, `owl/owl.css`.

## CHEX pet — logo summon + remembers "sent away"
- **Home now has a CHEX logo** (top of the feed). Tap = scroll to top; **long-press = call the pet back** (same `data-owl-home` hook as the Home icon, so the click after a long-press never navigates).
- **"Sent away" is remembered** (`chex.owl.away`): after a double-tap (or "bye") the pet stays gone after a reload / sign-in; only a long-press on the logo / Home icon (or `chex:owl-open`) brings it back. Settings changes and presence switches no longer pull it back by themselves.
- Files: `pages/Feed.jsx`, `styles.css`, `owl/OwlCompanion.jsx`, `owl/owlStore.js`, `test/owl.test.jsx` (+1 test), `OWL.md`.

## CHEX OWL — premium 3D AI companion
- **Spec round 2:** welcome wave on first landing, owl **points at circled content** (Circle-to-Ask), small celebratory jump, notifications glide in from the left edge (visit mode), **interruption policy** (8 s cooldown, 4 per 5 min, held while typing, merged bursts), *Hide details in bubbles* privacy option, Auto never defaults to Ultra, owl **pauses rendering while you scroll / tap / type**, owl chunk + three.js not downloaded when the owl is off, GPU + WebGL context released when switched off for good. Real-app before/after benchmark in `OWL.md` (`scripts/owl/app-bench.py`).
- **Four real 3D owls** (Hoot, Frost, Sage, Nova): skinned GLB models (~148 KB each, meshopt-compressed, 4 draw calls, no textures) with 15 baked clips plus a procedural face/beak layer. Fly in and land beside the chat, listen, think, speak, explain, five emotions, sleep, wave and fly away.
- **Replaces the falling emoji** for notifications (glass bubble with Explain / Open). The emoji rain still runs when the owl is off. Tap the owl for a mini assistant (text + voice, English + Tamil, explain screen / picture / circled content). Hold to drag it; it avoids the nav rail / bar and the chat panel.
- **Real-state sync:** the beak, ears and gestures follow the app's actual speech-synthesis, microphone and AI-streaming events (`announce.js`, `ChexAI`, `Codex`, `CircleAsk` emit them).
- **Performance:** one shared WebGL renderer; lazy chunks; render loop stops when asleep / hidden / off-page; Eco / Normal / Ultra + Auto with a slow-device governor; 2D SVG fallback; Data Saver skips 3D. Entry bundle +2.9 KB gzip; three.js (149 KB gzip) now loads after idle (it was page-only before).
- Privacy: mic only on tap, owl chats not saved, redacted screen text only, pictures only after explicit Explain, reduced motion respected.
- Settings → CHEX Owl. Docs: `OWL.md`. Tests: `test/owl.test.jsx` (27). New dev-only deps: `@gltf-transform/*`, `meshoptimizer`. Existing tests: no new failures (same 12 as before).

## CHEX SMOOTH v2 — feed windowing, lazy modules, leaner API
- **three.js no longer loads at startup.** `PostCard` imported the 3D viewer statically, so 149 KB gzip of three.js was preloaded on every launch. It is now lazy (loads when a 3D post is on screen). Entry bundle 887 KB -> 640 KB (272 -> 199 KB gzip). Games, Settings, Admin, Coins, Stickies, DuoSync, Codex, CHEX AI and Circle to Ask are code-split too; Games/Settings/Stickies/Coins are prefetched when idle (not on Saver, slow networks or low-end devices).
- **Feed windowing** (`components/FeedItem.jsx`): cards far from the screen are replaced by an empty box of their exact measured height, so DOM, images, videos, 3D and timers stay flat however far you scroll. Margin depends on device tier. Never unmounts a card that has focus or open UI (comments, menus, editors, share sheet). Cards sync local changes (likes, saves, edits) up to the list, so they come back unchanged.
- **Fewer re-renders:** PostCard / ReelFeedCard are memoised with stable callbacks; live refreshes keep the old object for unchanged posts (`perf/feedMerge.js`), so only changed cards render. Refreshes are skipped while the tab is hidden.
- **One shared IntersectionObserver** (`perf/viewport.js`) instead of two per card.
- **Feed fixes:** stale responses (fast Following/For You switch) can no longer overwrite the current tab; pages are de-duplicated; next page prefetches near the end ("Load more" stays as fallback); a failed first load shows "Try again" instead of an endless spinner.
- **Media:** feed/grid images load lazily and decode async; feed videos fetch metadata only and start when on screen; the blurred reel backdrop stops repainting when paused and is hidden on slow devices.
- **Runtime CSS flags** (`perf/runtime.js`): `data-scrolling` pauses decorative infinite animations while the page moves; `data-page-hidden` pauses all animation in the background. Nothing changes while idle.
- **API client:** identical simultaneous GETs share one network call (each caller gets its own copy; no caching).
- **Backend:** gzip/deflate compression (SSE excluded); year-long immutable caching for UUID-named uploads (others 5 min, revalidated); index on `reel_likes(reel_id)` (like-counts were a full table scan) and `reels(user_id, created_at)`; prepared-statement cache for post/reel DTOs.
- Tests: `perfInfra`, `feedItem`, `feedPerf`, `apiDedupe` (frontend, 31) and `perfBackend` (4, includes a real-server header check).
- No UI, theme or feature removed. New dependency: `compression` (backend).

## CHEX DUOSYNC — replaces Private space
- **Removed** the Private space (hidden second profile, private gallery, moved chats, "Save to private gallery" buttons). Moved chats return to Messages and the old hidden profiles are deactivated (data kept) on boot.
- **New DuoSync** (Orbit / nav entry "DuoSync"): link two accounts with a one-time code; **both people must explicitly consent**; connection status is always visible; either can disconnect at any time (history and previews are erased).
- A connected partner can open the other's account with **full access except messaging**: chats/messages are visible live but sending, replying, reacting and calling are disabled — enforced on the server (view token re-checked per request, request gate, message-send guard, view-only socket). Viewing leaves no read receipts.
- **Live online activity** and **notifications for deleted messages, photos and videos**, with deleted-content previews in the activity history (private store, member-only endpoint, erased on disconnect).
- New: `backend/src/duosync.js`, `duosyncSession.js`, `legacyPrivateSpace.js`, `middleware/duosyncGate.js`, `routes/duosync.js`, `frontend/src/pages/DuoSync.jsx`, `components/DuoSyncChip.jsx`, `duosyncUi.js`, `duosync.css`, `docs/DUOSYNC.md`, tests `duosync.test.mjs` / `duosync.test.jsx`.
- Touched only where the feature needs it: auth middleware, index.js, messages.js (read-only guards, capture), posts/reels/stories delete handlers (capture), stories view receipt, Codex, accountService, schema.sql, and the Private entries in App/Orbit/Settings/Profile/Reels/PostCard/Messages.

## CHEX ORBIT — Customize menu tab
- New **Customize** button in Orbit's header opens a glass panel with two tabs: **Cards** (what sits on the ring) and **Quick actions** (what the orb shows).
- Reorder with ↑ / ↓, hide with −, add with ＋. Any CHEX module can become a ring card: Games, Learn, 3D, Notes, Private, Coins and Settings (Admin only for admins). 3 to 12 cards, at least 2 quick actions. Changes apply live behind the panel; Escape closes only the panel.
- Saved on this device (`chex.orbit.menu`), separate from the existing on/off + 3D setting. Bad or old data falls back to the default menu. "Reset to default" in the panel, and "Reset menu to default" in Settings → CHEX Orbit.
- The ring keeps facing the same card when the list changes; Orbit opens facing the page you are on, using your order.
- New `orbit/OrbitCustomize.jsx`, `test/orbitCustomize.test.jsx` (16 tests). Touched: orbitStore.js (menu model), Orbit.jsx, OrbitIcon.jsx (6 icons), orbit.css, OrbitSettings.jsx.

## CHEX SMOOTH — adaptive 60 / 120 FPS (device-capability based)
- New `frontend/src/perf/` (perfProfile.js, usePerf.js, PerfSettings.jsx, perf.css) + `test/perf.test.jsx` (18 tests).
- **Measures the real screen refresh rate** (rAF sampling, snapped to 60/90/120) and reads memory, CPU cores, data-saver, reduced-motion and battery, then picks a frame target (30/60/120) and an effects level (`lite` / `balanced` / `ultra`). Published on `<html data-perf data-fps>` and as `--fps` / `--frame-ms`.
- **Live watchdog:** while the person scrolls or drags it samples real frame times; 2 bad windows step down (120→60, then ultra→balanced→lite, then 30), 5 good windows step back up. Sampling is short and never runs in the background.
- **Remembered on this device** (`chex.perf.cache`, 14 days, or until the screen changes): the next launch is smooth from the first frame with no re-test.
- `balanced` and `ultra` keep today's look unchanged. Only `lite` (slow devices, reduced motion, low battery, Saver) drops live blur, drifting orbs, sheen/grain and spinning frame loops.
- Games: `useLoop` now goes through a frame gate, so a 120 Hz phone that cannot hold 120 draws every 2nd frame, and game speed is identical at any rate. Page transitions fade only on `lite`.
- Settings → Smooth performance: Auto / 120 FPS / 60 FPS / Saver, live status line, "Test my device again".
- Touched: main.tsx (css + initPerf), Settings.jsx, games/ui.jsx, motion/PageTransition.tsx, motion/variants.ts.

## CHEX ORBIT — 3D spatial launcher (double-tap any screen)
- New `frontend/src/orbit/` (Orbit.jsx, orbitStore.js, OrbitIcon.jsx, OrbitSettings.jsx, orbit.css) + `test/orbit.test.jsx`.
- Double-tap / double-click a quiet part of any screen to open ORBIT (photos, videos, reels, buttons, fields and game boards keep their own taps, so double-tap-to-like is untouched).
- 3D glass ring of Home, Messages, Codex, Gallery, Reels, Profile, Alerts, Search with drag/inertia/wheel/keyboard, swipe-down to close, swipe-up or tap to expand into a live workspace; floating satellite cards for the rest; radial quick-action orb.
- Settings → CHEX Orbit: on/off and Automatic / 3D / Flat. Reduced motion, no-3D browsers and slow GPUs get the flat grid or a no-blur look automatically.
- Touched: GestureHub.jsx (mounts Orbit), App.jsx (passes `route`), Settings.jsx (settings card), main.tsx (css import).

# Elegant glass on every page (v5.20)

- **Elegant glass section appended to `frontend/src/premiumglass.css`** (single glass file, imported last in `main.tsx`): one glass material for the whole app, in both light and dark themes.
- **Posts:** curved 30px glass boxes with a bright rim and top sheen; the picture sits inside with its own rounded, rimmed frame; like/comment/save buttons sit in a glass pill.
- **Reels:** the video is now a curved glass frame on phones too (it was a flat black slab). Author row, caption and side buttons are glass; the black backdrop is gone so the soft background shows around the frame.
- **Games lobby:** rows, category pills, chips and Play buttons are glass (gold-tinted for the main action).
- **Game boards (full screen):** the candy-3D look is replaced by glass: soft light background, frosted game panel, glass header/stats/buttons, rounded boards, calm start / game-over overlay. Follows light and dark theme.
- **Everywhere else:** page titles, primary buttons (gold glass), other buttons (frosted pills), tabs, chat bubbles, nav highlight, Learn page buttons and answer cards.
- **Tuning:** `--eg-card-blur` (default 14px) controls real blur behind cards; set `0px` on slow phones. `--eg-radius` sets the main curve.
- No component or logic changes.

# Premium store, gift fee, no AI page

- **3D Scanning Studio is premium: 5,000 CHEX coins** (store item `scan-studio`). The Studio tab in CHEX Simulation shows a lock card with an Unlock button until it is bought; the server also refuses every `/api/scan3d/*` request without the unlock (HTTP 403 `STUDIO_LOCKED`). Quick 3D from a photo stays free.
- **Themes and frames are bought one at a time:** each premium theme = 1,000 coins (`theme:<id>`), each profile frame = 2,000 coins (`frame:<id>`). Settings shows a lock + price on every card; you can only wear a frame you own. Accounts that bought the old whole packs keep every theme and frame.
- **Gifts:** a gift is now ONE theme (1,000), ONE frame (2,000), ONE language (1,000) or coins (1-500, 500/day). **Every gift also costs a 10-coin fee** (shown as its own line in the sender's history; the master account still gifts for free). The receiver can't be gifted something they already own.
- **Admin:** the gift-item control now picks any single store item (theme, frame or the Studio).
- **CODEX AI page removed:** the menu entry, the page, the `?open=codexai` link and the 🧠 shortcut in the floating assistant are gone. The floating assistant, Circle to Ask and the admin AI-provider settings are untouched.

# Tripo AI + Quick 3D crop

- **Meshy is off, Tripo is on.** The single-photo AI engine in the 3D Scanning Studio now uses Tripo (`TRIPO_API_KEY`, optional `TRIPO_MODEL`, default `v3.1-20260211`). `MESHY_API_KEY` is ignored. Speeds map to Tripo options: Fastest = shape only, Fast = coloured texture, Best quality = PBR. With no key, the API still answers HTTP 503 honestly.
- **Where to put the key:** `backend/.env` (`TRIPO_API_KEY=...`) or the Render dashboard (`render.yaml` now lists it).
- **Quick 3D crop:** new **🔲 Crop** tab. Drag the box, drag any handle, pick Free / Original / 1:1 / 4:3 / 3:4 / 16:9, or trim each edge with sliders. The cut-out and 3D shape update from the cropped area; Reset crop restores the whole photo. Files: `sim3d/CropTool.jsx`, `pages/Sim3D.jsx`, `sim3d/sim3d.css`.

## Compact mode — smart navigation, icon buttons, short notes
- **Phone menu bar:** icons only; the current page shows its one-word name (Home, Find, Reels, Chats, Alerts, Games, Me). It slides away while you scroll down and returns when you scroll up, change page, or reach the end of the page.
- **New ⋯ launcher:** phones had no way to reach Private space, CODEX AI, CHEX learn, 3D, Sticky notes, Admin, Coins or Settings. They are now one tap away in a grid of one-word tiles (plus sound on/off and Log out). On desktop the ＋ menu is the same grid instead of a long list. Esc closes it.
- **Desktop rail:** "Log out" is icon-only; every icon has a tooltip.
- **Icon buttons:** plain-text action buttons (Save, Cancel, Delete, Follow, Send, Try again …) show one icon with the word as tooltip. Sign-in, tabs, filters and switches keep their words. Only attributes change, never text, so screen readers and tests are unaffected (`src/compact.js`, `src/compact.css`).
- **Short notes:** long explanation paragraphs fold to one line; tap to read the rest. Dialogs, chat and posts are never folded.
- **Settings → Appearance → Compact / Full** switches all of this off and on (kept on the device; on by default).
- To give a button an icon, add its word to `ICONS` in `src/compact.js`. To keep a button as words, put `data-keep-text` on it or its container.
- Tests: `test/compact.test.jsx` (12).

## Switch AI provider: Ollama → Groq
- The backend now reads an optional `backend/.env` file (copy `backend/.env.example`), so keys don't have to be typed into the terminal each time. Real environment variables still win. `.env` is git-ignored.
- Default vision model is `qwen/qwen3.8-27b` (Groq retired Qwen 3.6 and Llama 4 Scout; the text default `openai/gpt-oss-120b` replaces Llama 3.3 70B). Groq changes its model list often: list the models your key can use with `GET https://api.groq.com/openai/v1/models` or check console.groq.com/docs/deprecations.
- Server log for a failed Circle to Ask request now ends with Groq's short error code, e.g. `Vision provider error 404 (model_not_found)`.
- Text AI, Vision AI and Circle to Ask now use **Groq** (OpenAI-compatible API) instead of Ollama. Ollama support was removed.
- Set `GROQ_API_KEY` (console.groq.com → API Keys). Optional: `GROQ_BASE_URL`, `GROQ_TEXT_MODEL` (default `openai/gpt-oss-120b`), `GROQ_VISION_MODEL` (default `qwen/qwen3.8-27b`), `GROQ_CONCURRENCY` (default 4), `GROQ_TIMEOUT_MS`. All `OLLAMA_*` variables are no longer read.
- New `backend/src/codexai/providers/groq.js` (replaces `ollama.js`); admin endpoint renamed `/api/admin/ai/ollama-models` → `/api/admin/ai/groq-models`; Admin → AI card now shows Groq. Updated `render.yaml`, `docker-compose.yml`, docs, `ai:check` and tests.
- A model name saved in Admin → AI while on Ollama (e.g. `gpt-oss:20b`) is ignored for Text/Vision, so the Groq defaults apply until you pick a Groq model.

## CODEX AI — unified Text / Vision / Image / Video / Audio / Memory platform
- New page **CODEX AI** (☰ menu, 🧠 on the Codex bar, `/?open=codexai` PWA shortcut): streaming chat, automatic engine routing with a visible "routed to …" badge, image/audio/video previews, picture attach, 🎤 voice input, temporary chats, history, approved-only memory, gallery, live limits view.
- Engines: Text + Vision = Ollama Cloud; Image + Speech-to-text + Text-to-speech = Cloudflare Workers AI; Video = Pollinations (experimental, off by default); Memory = MongoDB (local DB fallback).
- Free-only by design: `FREE_ONLY_MODE=true`, no paid fallback (incl. Anthropic), self-imposed Cloudflare neuron cap (8,000 of 10,000/day), per-user + shared daily limits, one-at-a-time queue for Ollama's free tier, automatic pauses on provider 429s, plain-language limitation messages.
- Admin → 🧠 AI: provider health, model + limit editing, enable/disable, live *Test connection*, usage today, top users, recent errors, neuron meter. Secrets are never sent to the browser.
- Safety: only harmless UI commands auto-route to the old command engine (the legacy parser read "Tell me about owls" as *send message*); `/do …` for the rest, still confirmed. Memory saves need approval and refuse private details. Uploads validated by content.
- New: `backend/src/codexai/*`, `routes/ai.js`, `routes/aiAdmin.js`, `scripts/ai-check.mjs` (`npm run ai:check`), `frontend/src/pages/CodexAI.jsx`, `AiAdmin.jsx`, `docs/CODEX_AI.md`. Touched: `index.js` (mounts routes), `api.js` (SSE client + methods), `App.jsx`, `Admin.jsx`, `Codex.jsx`, manifest, `render.yaml`, `docker-compose.yml`, Circle to Ask (shares `OLLAMA_VISION_MODEL`).

## Circle to Ask — circle part of the screen and ask Codex about it
- New opt-in feature (Settings → ⭕ Circle to Ask, **off by default**). Press and hold ~0.8 s on an empty part of any page (or tap ⭕ on the Codex bar), circle something, approve a preview, then ask.
- Help types: Explain, Simplify, Deep Explain, Translate (your language), Show Steps, Take Me There (asks before it navigates) — plus a free question box and quick questions (What is this? Why is this used? How does it work? What happens if I click it? How can I fix this? Give me an example) and follow-up suggestions.
- Privacy by design: permission before capture, a preview before anything is sent, only the circled area, picture kept in memory only and wiped on close. Passwords/card/OTP fields, `data-sensitive` elements and chat bubbles are blacked out of a COPY of the page before it is drawn; typed text is cleared; Private space and Admin are never shared; Messages / Coin store / Settings share button and heading labels only (no pictures). Card numbers, codes, passwords, emails, phone/ID numbers are scrubbed from text on the device and again on the server.
- Server: `POST /api/codex/circle` (auth + the existing Codex rate limit; consent required for any picture; magic-byte image check; 1.4 MB cap; nothing stored or logged; navigation suggestions limited to a fixed list of real screens; screen text is treated as data, not instructions). Model: **Ollama by default** (`OLLAMA_BASE_URL`, `OLLAMA_MODEL`, optional `OLLAMA_API_KEY`); also any OpenAI-compatible server (`CIRCLE_PROVIDER=openai`) or Anthropic (`CIRCLE_PROVIDER=anthropic`). See `docs/CIRCLE_TO_ASK.md`.
- New files: frontend `src/circleAsk/*`, backend `src/routes/circle.js` + `src/circle/*`, tests `frontend/test/circleAsk*.test.js(x)`, `backend/test/circleAsk.test.mjs`. Touched: `App.jsx`, `Codex.jsx` (⭕ button), `Settings.jsx`, `api.js`, `useLongPress.js` (adds `data-longpress` so the two long-presses never both fire), `routes/codex.js` (mounts the route), `package.json` (+`html2canvas`, loaded only on first capture).

## CHEX Simulation — turn a photo of any object into a rotatable 3D post
- New page **CHEX Simulation** (＋ menu → 🧊 CHEX Simulation, or `/?open=sim3d`). Take a photo, choose one from the gallery, or try the built-in sample. The object is cut out of its background and inflated into a solid 3D shape, on the device (nothing is uploaded until you post).
- Rotate it 360° by dragging (pinch / wheel to zoom); Front / Side / Back / Top buttons and an auto-spin toggle.
- Modify it: Cutout (background-removal strength, or keep the whole photo), Shape (depth, roundness, width, height, twist, bend, wave + one-tap presets), Look (matte / glossy / metal, tint, clay, wireframe), Scene (background colour, spin speed). Reset restores everything.
- Post it: the transparent PNG cut-out is uploaded as the post's image and the shape/look settings are stored in a new `posts.model3d` column. Every viewer rebuilds the same object and can spin it round in the feed; the profile grid shows a still with a '3D' badge. Older clients just see the cut-out picture.
- Honest limits: this is an 'inflated silhouette' 3D (the back is a mirror of the front), not a camera scan, and the cut-out works best on a plain, contrasting background. HEIC photos only open on browsers that can decode them.
- Feeds only keep a WebGL scene alive for posts that are on screen (a still picture otherwise), and vertical swipes scroll the feed instead of rotating.
- Server: `sanitizeModel3d` (uploads.js) clamps every number, whitelists the finish, accepts only #rrggbb colours; changing a 3D post's picture turns it back into a normal photo post.
- New: backend/test/model3d.test.mjs, frontend/test/sim3d.test.js. Files: frontend/src/pages/Sim3D.jsx, src/sim3d/{model3d.js,Model3DViewer.jsx,sim3d.css}, PostCard.jsx, PostGrid.jsx, App.jsx, api.js; backend uploads.js, routes/posts.js, db.js.

## Floating AI bar off by default + phone notification fixes
- The floating AI (Codex) bar is OFF by default. Settings → Floating AI bar switches it on (it then shows on every page) and off again. Setting is kept on the device.
- Notifications, made to work on more phones:
  - The service worker no longer hides an alert just because the page reports 'visible' (some phones say that while the app is in the background); it skips only when CHEX is open AND focused. iPhone/iPad always get the alert (they revoke silent pushes).
  - A subscription made with other server keys (the cause of 403 errors) is detected and replaced; dead subscriptions (401/403/404/410) are removed. Phones re-register when the app returns to the front and when the browser replaces a subscription (`pushsubscriptionchange`).
  - Temporary push-service failures are retried (15 s, then 60 s) instead of losing the alert; messages and calls are sent at high urgency so Android delivers them in battery-saving mode. Only the last 15 minutes of unread items are pushed, so a server restart can't resend old ones.
  - Incoming calls now ring the phone even when CHEX is closed.
  - Signing out stops this phone getting that account's notifications.
  - The in-app chime wakes the phone's audio engine before playing (it was silently skipped after the app had been in the background).
  - Settings → Permissions: 'Send a test notification' button, plus iPhone 'Add to Home Screen' and Android battery tips.
- New: backend/test/push.test.mjs; frontend tests updated. Files: frontend/src/push.js, public/sw.js, announce.js, floatingAi.js, Codex.jsx, Settings.jsx, PermissionsPanel.jsx; backend/src/push.js, routes/push.js, callEngine.js.

## CHEX learn: first language free, other languages Premium
- The Learn page now first asks the person to choose ONE language (free). It is chosen once and kept on the server.
- Every other language is Premium (shown with a lock). It unlocks when all the languages you own have 100 finished levels, and costs 100 CHEX coins (charged atomically from the wallet).
- The server enforces it: levels/coins for a locked language are refused (`locked`). People who already studied keep the languages they started.
- New endpoints: GET /api/life/learn/languages, POST /api/life/learn/language, POST /api/life/learn/unlock. New table: learn_langs.
- Files: backend/src/coins.js, routes/life.js, schema.sql, test/life.test.mjs; frontend/src/learn/Learn.jsx, learn.css, api.js.

## v85 – Responsive pass (phones, tablets, desktop)
- New `frontend/src/responsive.css` (loaded last): nothing scrolls sideways, long words wrap, media/dialogs/sheets always fit the screen, fluid text sizes, reduced-motion support.
- Touch screens: buttons, chips, selects and links are at least 36-40px so they are easy to tap (post actions, game chips, sticky chips, Codex mini-bar, profile stats, login link, emoji picker).
- The floating "Ask Codex" bar is now wide enough to type in on phones; hidden on landscape phones.
- Very small phones (<=360px): tighter padding, smaller menu labels, no edge overflow.
- Desktop: Home, Notifications, Coins and Settings keep a readable width, centered.
- Checked at 320 / 360 / 390 / 768 / 1280 px on Home, Search, Reels, Notifications, Games, Settings, Coins, Stickies, My Life, Messages, Profile and Login: no horizontal overflow, no undersized phone tap targets.

## v84 – Glossy 3D emoji (like the reference)
- New `components/Emoji3D.jsx`: hand-drawn glossy "inflated" 3D emoji (shaded sphere, rim shadow, gloss highlight) – 14 faces (😀 😄 😍 🥰 😂 😋 😎 😉 🤩 🥳 😭 😢 😠 😮) and 9 objects (💖 ⭐ 🔥 🔔 ✨ 💎 🪙 🎈 🏆).
- Any other emoji the user types is shown on a matching glossy 3D pearl bubble, so every emoji looks 3D.
- Used in the falling/floating effect (gentle 3D wobble, sway, soft glow) and in Settings → Emoji effects (palette + chips). New default set: 😍 💖 ⭐ 🥳.

## v83 – Premium solid 3D emoji
- The falling/floating emoji are now small solid 3D objects (stacked, shaded depth layers that slowly turn), with a soft colored glow and smooth sway. Smaller and slower for a more premium feel.

## v82 – 3D emoji effects (Settings → Emoji effects)
- New Settings card: 3D emoji fall from the top and float up the screen when a new notification arrives. Switch it on/off, optionally keep gentle emoji floating in the background, and choose Falling / Floating / Both.
- Emoji are customizable: tap any from the palette, remove chips, or type/paste your own (up to 10). Preview button and Reset included. Saved on this device.
- Respects the phone's "reduce motion" setting.

## v81 – Full-screen games + 3D win animation
- While a game is being played (online room active/finished, and every built-in game) it now fills the whole screen. The room code / Copy code / Share invite block is hidden once the match starts; it only shows in the waiting lobby.
- New 3D win celebration (spinning trophy, extruded "YOU WIN!", tumbling confetti) for online wins and for every built-in game's win screen. Not shown for losses or "CPU wins".

## v80 – Game Store redesign
- Game Store rows now use one layout for every game: logo tile, title, details, **Start tournament** and **Play online**, grouped under Card / Racing / Arcade / Puzzle / Party / Board headers.
- Added 27 game logos in `frontend/public/game-logos/` (the 24 built-in games plus Checkers, Chess, Reversi).
- Removed the duplicate "clone" cards: each game appears once. Offline play (vs CPU / 2 players on one device) is kept as small chips under each row.

# My life: Alarm without a song (v79)

- The alarm song picker and song playback are removed. An alarm is now a notification: a phone / desktop notification when
  CHEX is closed, and a Stop / Snooze alarm card (chime + spoken alert) when CHEX is open.

# My life: Alarm notifications while the app is closed (v78)

- Every enabled alarm now has a server-side alert, so a **phone / desktop notification** goes out at the alarm time even
  when CHEX is closed (same Web Push as sticky reminders; tap it to open CHEX). Repeating alarms re-arm for their next day
  automatically; one-time alarms switch themselves off after they fire. The notification expires after 10 minutes so a
  late alarm never arrives hours afterwards.
- When CHEX is open the song plays as before and no duplicate notification or voice alert is shown.
- The Alarm tab shows whether notifications are on and has an **Enable notifications** button.
- A notification cannot play your chosen song itself (browsers don't allow it); it uses the device's notification sound
  and vibration. If you tap it and CHEX opens within 2 minutes of the alarm time, the song then starts playing.

# My life: Alarm (v77)

- New **Alarm** tab in My life. Set a time, a label and repeat days (once / weekdays / every day / custom), then pick
  **any song** from the same Tamil + English search used in Notes (trending list, song / lyrics / artist / movie search,
  ▶ preview before choosing). At the alarm time the song plays on a loop with a full-screen **Stop** / **Snooze 5 min**
  card, anywhere in the app. No song chosen (or the song cannot play) → chime + spoken alert.
- One-time alarms switch themselves off after ringing; each alarm has an On/Off switch.
- Backend: `life_items.kind` accepts `alarm` (30 per person, https-only song links). Existing databases are migrated
  automatically on boot (table rebuilt once, rows kept).
- The song is a ~30 s catalog preview, looped. The app must be open (or installed) for the alarm to ring.

# My life: alerts on every tab + Home button removed (v76)

- **Every tab now notifies, with voice.** Anything with a time becomes a linked reminder on the same scheduler as sticky notes, so it is read aloud, shown as a ringing card (Done / Snooze / replay / Dismiss) and sent as a phone notification, even with the app closed:
  - 📅 Planner task with a time → at that time.
  - 🗓️ Class → **10 minutes before it starts**, repeating every week.
  - 📚 Assignment with a due date → **8:00 am on the due date** (not if already done).
  - 🔥 Habit with a new "remind me every day at" time → daily; if already ticked today, it waits until tomorrow.
  - 🎯 Focus timer → alert when the session ends (cancelled when you stop; the open app speaks it itself).
  - ⏰ Smart reminders / 📌 Sticky notes → unchanged.
  Editing, ticking done or deleting an item moves or removes its alert. Alert cards show the tab name (Planner, Class, Assignment, Habit, Focus timer); notifications open My life.
- **Home:** the "🌟 My life" button is gone from the Home page. My life is still in the ＋ menu, Settings and via Codex ("open my life").
- Server: new `backend/src/lifeAlerts.js`; `POST/DELETE /api/life/focus-alert`; habits gain `remindTime`; linked alerts are hidden from the Sticky notes board and don't count towards its 100-note limit. Tests extended in `life.test.mjs` and `myLife.test.jsx`.

# My life hub (v75)

- **🌟 My life** (Home → "🌟 My life", the ＋ menu, Settings, or tell Codex "open my life" / "planner" / "habit tracker"): one page with seven sections.
  - **⏰ Smart reminders** – reminders with a time (Once / Every day / Every week), spoken aloud with a phone notification, as before; Codex still makes them from "remind me to … at 5pm".
  - **📌 Sticky notes** – the existing coloured note board.
  - **📅 Daily planner** – tasks per day with optional time and priority, tick-off, progress bar, "Move to today" for missed tasks.
  - **🗓️ Study timetable** – weekly grid (Monday first, today highlighted) with subject, start/end, room and colour.
  - **📚 Assignments** – To do / In progress / Done columns, due dates with Overdue / Due today / Due soon labels.
  - **🎯 Focus timer** – 25 / 45 / 5 / 15 min presets or custom, ring progress, chime + voice at the end; keeps counting if you leave the page or reload; finished focus sessions add up to "today".
  - **🔥 Habit tracker** – tick the last 7 days, current and best streak.
- **Server:** new table `life_items` (kind + JSON), API `GET/POST /api/life`, `PATCH/DELETE /api/life/:id`; all input validated, private per user, per-kind limits. Codex navigate screen `mylife`.
- New: `backend/src/routes/life.js`, `frontend/src/pages/MyLife.jsx`, `lifeUtils.js`, `life.css`; tests `backend/test/life.test.mjs`, `frontend/test/myLife.test.jsx`. `Stickies` gained `embedded` and `mode` props; the old Sticky notes page still works.

# Sticky notes with voice reminders + Codex (v74)

- **📌 Sticky notes** page (Home → "📌 Sticky notes", Settings, the ＋ menu, or ask Codex): coloured notes with an optional reminder time, **Once / Every day / Every week**, quick chips (In 10 min · In 1 hour · Tonight 8 pm · Tomorrow 9 am), edit, done/undo, delete and a Done list.
- **Voice:** when a reminder comes due CHEX plays a chime and **reads it out loud** ("Reminder. Call mom"), shows a ringing note card with **Done · Snooze 10 min · 🔊 replay · Dismiss**, and repeats it every 45 s (up to 4 times) until you act. Own **🔊 Voice reminders on/off** switch and a **Test voice** button, independent of the "AI alerts" switch. Tamil/Hindi text picks a matching voice when the phone has one.
- **Phone notification:** a due reminder also goes out as a Web Push (stays on screen until tapped, opens the notes page); skipped while the app is open and speaking. Reminders that rang while the app was closed are read out the moment you open it.
- **Codex makes them for you** — "remind me to call mom at 5pm", "remind me tomorrow 9am to submit the report", "sticky note: buy milk in 30 minutes", "remind me every day at 8am to take medicine", "remind me every monday 7am to water the plants", "remind me to pay rent on 5 nov at 10am". Understands in 10 minutes / an hour / half an hour, at 5pm / 17:30 / "at 5", noon, midnight, tonight, morning/evening, weekdays, dates, daily/weekly. No time = a plain sticky note. "open my sticky notes" opens the board. Times are read in the **device's time zone** (sent with every Codex command). Works with or without an AI key.
- **Server:** a scheduler checks every 10 s, rings each note once, advances repeating notes, honours snooze without losing the repeat schedule, and catches up after a restart. API: `GET/POST /api/stickies`, `PATCH/DELETE /api/stickies/:id`, `POST /api/stickies/:id/snooze|dismiss`, `GET /api/stickies/ringing`; socket event `sticky:due`; Codex tool `create_reminder`. Max 100 active notes, 200 characters each; notes are private to their owner. New table `sticky_notes`.
- New: `backend/src/reminders.js`, `routes/stickies.js`, `frontend/src/pages/Stickies.jsx`, `components/StickyAlerts.jsx`, `stickyVoice.js`, `stickies.css`; tests `backend/test/reminders.test.mjs`, `frontend/test/stickies.test.jsx`.

# Premium animated profile frames (v73)

- **12 animated profile frames** — Golden Halo, Aurora Spin, Neon Pulse, Royal Crown, Emerald Flame, Rainbow Orbit, Diamond Sparkle, Inferno, Ocean Wave, Cherry Blossom, Cyber Glitch, Galaxy Orbit. Pure CSS (transform/opacity only), so they stay light on phones; they stop when **Animations off** or the phone's reduce-motion is on.
- **Prices:** frames are a one-time **2,000 CHEX coins** unlock (all 12); premium themes stay a one-time **1,000 CHEX coins** unlock (all 9). Both are charged on the server, atomically, and can't be bought twice.
- **Pick a frame:** Settings → Appearance → 🖼️ Premium profile frames (locked cards open the CHEX Coins store). "Remove my frame" clears it.
- **Shown everywhere your avatar appears** — posts, comments, stories, messages, search, notifications, game rooms — and around the big picture on your profile page, for every viewer.
- API: `POST /api/coins/frame` `{ frame: id | null }`; `GET /api/coins/me` now includes `frame`; new store item `premium-frames`; users gain `profile_frame` and public user objects carry `frame`. Frame ids live in `PROFILE_FRAMES` (`backend/src/coins.js`) and `src/profileFrames.js`; artwork in `src/frames.css`.
- New test in `backend/test/coins.test.mjs`.

# 30-day posting streak (v72)

- **Settings → 🔥 30-day posting streak** with a **Start** button. Pressing it makes today **Day 1**. Share a post or a reel every day for 30 days in a row → **100 CHEX coins** (paid the moment day 30 is done; you can run it again afterwards).
- **One missed day ends it** and the card shows "Start again" — it restarts from Day 1. A post/reel you already shared earlier on the start day counts for Day 1.
- Days follow the time zone of the device when Start was pressed. Repeated or copied posts/reels, and deleted ones, don't count.
- Reels now get the same repeat/copy check as posts (same video again, or a video someone else posted first); a post and a reel with the same video also match.
- The card shows 30 dots (done / today / ahead), today's status and best run; the CHEX Coins store mentions it too. A toast appears when the streak is completed.
- API: `POST /api/coins/streak/start`; `GET /api/coins/me` now includes `streak`. New table `coin_streaks`; reels gain `media_hash`, `coin_eligible`, `coin_skip_reason`. Rules in `COIN_RULES` (`streakDays`, `streakReward`).

# Game-win coins + repeated/copied post rules (v71)

- **Game wins pay 1 CHEX coin** (every game that ends with a real winner, including tournament matches). Once per game, up to **20 a day**; draws, solo rooms and walk-over wins (opponent left) don't pay. The winner sees a "🪙 +1 CHEX coin" toast instantly.
- **Repeated / copied posts don't count toward the 30-public-posts goal.** The post is still published; the poster is told why. Rules: the same picture/video again (or, for text posts, the same words again) = *repeat*; the same picture/video, or a long identical text (25+ letters), that someone else posted first = *copy*. Case, spacing, emoji and links are ignored for text. Only exact matches are caught, and only against content already on CHEX — real copyright checking against the outside world isn't possible here.
- Existing posts are fingerprinted in the background on first start, so older posts count as originals.
- Tunable in `backend/src/coins.js` → `COIN_RULES` (`gameWinReward`, `gameWinDailyCap`, `copiedCaptionMinLength`, monthly goal/reward).
- New: `backend/src/contentHash.js`; posts gain `caption_hash`, `media_hash`, `coin_eligible`, `coin_skip_reason`; new tests in `backend/test/coins.test.mjs`.

# CHEX Coins store (v70.1)

- **Fix:** "CHEX hit an unexpected problem" screen after login. The coin-unlock check hook sat below App's early splash/login returns, so React saw a different number of hooks once you were signed in. Moved above them; `test/appHooksOrder.test.jsx` now guards against it.

- **CHEX Coins store** (Settings → Appearance → "Open CHEX Coins store"): balance, progress to this month's reward, the store, and recent activity.
- **Premium themes & animations are locked** until unlocked once for **1,000 CHEX coins** (all 9 themes). Locked cards show a 🔒 and open the store. The unlock is charged on the server (atomic, can't be bought twice, can't go below zero) and is tied to the account.
- **Earning**: share **30 public posts in a calendar month (UTC)** → **100 CHEX coins**, once per month. Followers-only posts and deleted posts don't count. A "🪙 You earned 100 CHEX coins" note shows after the post that reaches 30. Tunable in `backend/src/coins.js` (`COIN_RULES`, `STORE_ITEMS`).
- **Removed** from Appearance: Colour combinations, Make your own (colour pickers, gradient direction), the contrast checker and "Reset to … default". Light/Dark, premium themes, Animations on/off and 3D/Flat stay.
- Logging in on a browser that still has a premium theme saved from an account that hasn't unlocked it drops back to plain Light/Dark.
- API: `GET /api/coins/me`, `POST /api/coins/unlock`; new tables `coin_ledger`, `coin_unlocks`; test `backend/test/coins.test.mjs`.

# Premium animated themes (v69)

- **Amber Noir** and **Teal Slate** themes, styled after the supplied references: warm black-brown glow with frosted cards and a floating rounded dock; soft slate raised surfaces with teal→blue gradient bubbles, pill search/input and rounded send button. Styling only: no buttons, text or components added or removed.

- **Settings → Appearance → ✨ Premium themes**: 7 one-tap themes — Aurora, Obsidian Gold, Neon Noir, Emerald Velvet (dark) and Sunset Glass, Rose Quartz, Ocean Pearl (light). Each card shows a live animated preview.
- **Motion**: drifting colour-orb background with light sheen and film grain, Instagram-style **rotating gradient story rings**, flowing-gradient buttons and active tabs, glass cards with gradient hairlines and hover lift, animated gradient wordmark/titles, springy mobile nav, glowing heart-like pop, pulsing online/unread dots, staggered page entrance and scroll-reveal for posts.
- **Animations on/off** switch in Settings; also honours the phone's "reduce motion". Motion uses transforms/opacity only.
- Light / Dark / custom colours are unchanged; tapping Dark, Light or a colour combination leaves the premium theme.
- New: `src/premiumThemes.js`, `src/premium.css`; changed: `AppBackground.jsx`, `theme.js`, `main.jsx`, `pages/Settings.jsx`.

# Compact home composer and Game Store join (v66)

- Home: the post box is collapsed into a **＋ Post** button; tap it to open the composer (a Close button collapses it again, and it closes after posting).
- Game Store → Discover: the "Have a room code?" box is now a **🔑 Join** button at the start of the category row; tap it to show the room-code field.

# Unread badges in Messages (v65)

- Each chat in the Messages list now shows a count badge for messages you haven't opened yet (99+ cap; grey when the chat is muted). The chat's name and preview turn bold while it has unread messages.
- Backend: `GET /messages/conversations` returns `unreadCount` per chat (other people's visible messages newer than your last read). New `POST /messages/conversations/:id/read` marks a chat read.
- The badge clears as soon as you open the chat, and stays at zero while a new message arrives in the chat you have open.
- Test: `backend/test/unreadBadges.test.mjs`.

# Unreleased — Codex questions, search shortcuts, white & gold default

- **Default theme is white & gold** (light). Dark (navy & gold) is unchanged and still saved if chosen. New "White gold" colour preset.
- **Codex follows the theme**: its mini box, reply card and panel use theme colours instead of a fixed dark box.
- **`search <userid>`** opens that profile (exact username or your nickname); other text opens the Search screen. Previously the word "search" matched the Google app alias and opened Google.
- **`search reel`** opens Reels; **`search reel <words>`** plays the best matching reel (blocked/private users excluded). Search page has All / People / Reels chips.
- **Questions go to Google in any language** (`what is…`, `python enna`, `kya hai…`, `என்ன…`, `qué es…`, `open <unknown>`): new `ask_google` action, opened in a new tab (falls back to the same tab if blocked). Small talk ("how are you", "what's up") is answered, not searched.
- Test change: "what time is it" now opens Google instead of being ignored.

# Changes in v57

## Added
- **Delete a post.** Your own posts now have a ⋯ menu (Edit · Save · Share · Delete). Delete asks first, then removes the
  post for everyone — feed, profile, saved lists, shared cards — and deletes its photo/video file. Others see Report instead.
- **Long-press a chat in Messages** (right-click on desktop, ⋯ on hover): **Delete chat · Mute · Block · Restrict**.
  - *Delete chat* clears it for you only; the other person keeps theirs and it returns if either of you writes again.
  - *Mute* silences alerts for that chat only (messages still arrive). *Restrict* silences that person's chat alerts.
  - *Block* now also closes the existing chat for both people (before, a blocked person could keep messaging an old chat).
    The chat shows "You blocked …" with an Unblock button.
- **Message menu.** Long-press (or right-click) any message: react, Copy, Pin, Edit (yours), **Delete for me**, **Unsend** (yours).
  Unsend and edits now also update live for the other person.
- **Group chats.** "New group" in Messages (pick 2+ people, optional name). Group rows show stacked avatars; messages show who
  sent them. Group info: rename, add people, remove people (admins), mute, leave. If the last admin leaves, the next member is
  promoted. Groups hold up to 50 people. Delete chat in a group means leave.

## Changed — phone layout
- Posts are edge-to-edge like Instagram with one ⋯ button; Save moved next to like/comment/share.
- Buttons no longer break into one letter per line; the composer, tabs and rows wrap cleanly; no sideways scrolling on any page
  from 320px to 430px wide. Buttons are flat and borders thin on phones. Profile header is compact.
- Chat opens full screen; the floating Ask bar is hidden inside a chat and no longer covers the end of long pages.

## Fixed
- After a long-press, the next normal tap on the same item was swallowed.

## Database
- Upgrades itself on first start (adds `muted` / `cleared_at` to chat members and a `message_hidden` table). Nothing is lost.

# Changes in v56

## Changed
- **Login / sign-up:** field hints are now plain words (Username, Password, Email, Display name) instead of sample values,
  and the "Demo accounts" line is gone.

## Fixed — voice & video calls now really work between two phones
- The call screen was never connected to the live connection (so nothing rang), the caller never learned its call id,
  network candidates that arrived early were thrown away, and the video elements did not exist when the streams arrived.
  All rewritten: the call screen now ringtones, asks for microphone/camera first, connects phone-to-phone (same wifi works
  directly), shows a full-screen video call with a small self-view, mute / camera-off / end buttons and a timer.
- Cancelling or missing a call now closes the other person's ringing screen; calls from your own notes chat are refused.
- `GET /api/calls/ice` serves the connection helpers. For calls across different networks / mobile data, set `TURN_URL`
  (and `TURN_USERNAME`, `TURN_CREDENTIAL`) on the server.
- Note: browsers only allow camera/microphone on **https** (or localhost) — the deployed https site is fine; plain
  `http://192.168.x.x` addresses are blocked by the phone's browser.

# Changes in v55

## Added
- **Profile posts as a grid.** Posts (and saved posts) show as a 3-column grid of square thumbnails — photo, video (▶ badge)
  or the caption for text posts. Tap a tile to open the full post (like, comment, react, share) in a popup.
- **Note → Open conversation** now opens the chat with the person who posted the note (their existing conversation if you
  already have one, otherwise a new chat). The same applies to people you pick from the Messages search.
- **Self chat.** A pinned "You" row at the top of Messages opens a private chat with yourself (notes, links, shared reels).
  Backend: `POST /api/messages/self`; messaging your own username now opens it instead of failing.
- **Share posts and reels.** New ↗ Share button on every post and reel. It lists the people you follow and who follow you
  (plus yourself), has search (also finds anyone else), supports picking several people and an optional message, and sends a
  tappable card into each chat. Tapping the card opens the post (popup) or the reel. Backend: `POST /api/messages/share`,
  `messages.shared_kind/shared_id` columns. People you haven't chatted with get it as a message request (text only).
- **Reels: press and hold** anywhere on a reel (or right-click on desktop) opens its comments.
- Tests: 4 backend + 3 frontend.

# Changes in v50

## Added: safety lists, story highlights and history in Settings
- **Settings → Blocked, muted & restricted.** Three tabs listing everyone you've limited, with a one-tap Unblock / Unmute /
  Unrestrict. Muted and restricted people also have a View button. Lists are always your own — nobody can see who limited them.
  API: `GET /api/users/me/blocked | muted | restricted`.
- **Settings → Story highlights.** Create, rename, add/remove stories, pick a cover, or delete highlights. Highlights stay on your
  profile after the 24 hours are up; deleting a highlight never deletes the stories. Highlights show on every profile and respect
  each story's audience (everyone / followers / close friends), blocks and private accounts.
  API: `/api/highlights` (`GET /archive`, `GET /user/:username`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`).
- **Settings → History** (private to you): story archive (expired stories are kept for you), reels watched / liked / saved / posted, and call log.
- **Profile menu (•••) now remembers.** Mute / Restrict show the saved state (Unmute / Unrestrict) when you reopen a profile, with a
  Muted / Restricted tag. Block asks first, then shows an Undo screen with a link to Settings. Profiles now return `isMuted`,
  `isRestricted`, `isCloseFriend` (only ever about *your own* choices).
- **Muting someone now also hides their stories** from your story tray (it already hid their posts and notes).
- New DB tables `story_highlights`, `story_highlight_items` (created automatically on boot). Files: `routes/highlights.js`,
  `components/SafetyLists.jsx`, `HighlightsRow.jsx`, `HighlightEditor.jsx`, `HistoryPanel.jsx`.
- Tests: `backend/test/safetyHighlights.test.mjs`, `frontend/test/safety.test.jsx`.

# Changes in v44

## Added
- **Live camera in Messages.** The ＋ → Camera button now opens a full-screen live camera inside CHEX instead of the phone's
  camera app. Choose Photo or Video, tap the round button (video: tap to start, tap again to stop, up to 10:00), flip front/back
  camera, then Retake or Use. The result lands in the message box like any attachment, with an optional caption, and sends as usual.
  If the browser can't open a live camera (no https, camera blocked) it offers the phone camera app instead.
  Files: `components/CameraCapture.jsx`, `pages/Messages.jsx`.
- Server note: video recordings arrive as `video/webm;codecs=...`; the upload check already ignores the codec part (v42).

# Changes in v43

## Added / fixed: screen fit on phone and desktop
- **Phone menu is now a horizontal bar at the bottom** (Home, Search, Reels, Messages, Alerts, Games, Profile, with unread badges).
  The old side rail and floating ＋ menu are hidden on phones, every page gets full width, and content has room above the
  bar so no page or button is covered. It respects the phone's bottom safe area.
- **Messages on phone:** the list shows alone; tapping a person opens the chat **full screen** (list, notes and menu bar hidden)
  with a ← button back to the list. The keyboard now resizes the page so the message box is never hidden behind it.
- **Desktop:** the menu rail sits at the left edge and pages use the whole screen (content up to 1180px, Messages full width)
  instead of a narrow centered column. Message bubbles are wider and wrap long words.
- Phones: inputs use 16px text (no zoom-on-focus), bigger tap targets, wrapping profile header, chess/board grid shrinks to fit narrow screens.
- Settings has a **Log out** button (the rail's Log out is not visible on phones).
- Pages use dynamic viewport height so mobile browser bars don't cut the page.

# Changes in v42

## Added
- **Voice notes in Messages.** When the message box is empty the send button becomes a 🎤. Tap it to record
  (timer + delete + send, auto-sends at 5:00, cancelled if you leave the chat). Voice notes show a play/pause
  bubble with progress and length, only one plays at a time, and chat previews say "🎤 Voice note".
  Files: `components/VoiceRecorder.jsx`, `components/VoiceNotePlayer.jsx`, `pages/Messages.jsx`.
- Server: `/messages/send-media` now also accepts audio (webm/ogg/m4a/mp3/wav, max 25 MB, header-checked),
  stores its length in a new `messages.media_seconds` column (added automatically). Posts, stories and reels still refuse audio.
- Like photos and videos, a first voice note to someone who hasn't accepted you yet is blocked until they accept.

# Changes in v41

## Added
- **Phone permissions.** A first-run sheet (after the splash) asks for notifications, microphone, camera, location,
  clipboard and persistent storage, with an "Allow all" button. The same list lives in **Settings -> Phone permissions**
  with live status (Allowed / Blocked / Not asked) and help for re-enabling blocked ones. Replaces the old
  notifications-only prompt. Files: `src/permissions.js`, `components/PermissionsPanel.jsx`, `components/PermissionsPrompt.jsx`.
- Gallery needs no permission on the web: the upload buttons open the phone gallery/camera directly.
- Server `Permissions-Policy` now allows geolocation and clipboard for the app itself (was blocking location).
- Note: a web app cannot open the phone dialer permission or contact list; CHEX calls run in-app on mic + camera.

# Changes in v40

## Added
- **Notifications auto-delete beyond 100.** Each person keeps their newest 100 notifications; older ones are removed
  automatically whenever a new one arrives (database trigger), and existing accounts over 100 are trimmed on startup.
  The Notifications page now shows up to 100 (was 50). New backend test (90 total).

# Changes in v39

## Changed
- The notification chime is now **one-time** (no more repeating every 4 seconds).

## Added
- **Live spoken summary.** When the app opens it chimes once and says who is waiting, e.g.
  "Message from user-1, user-2 and user-3". New arrivals while the app is open get one chime + one spoken line.
  Mute (🔕) still silences the chime and the voice. (Browsers only allow sound after the first tap, so a summary
  that arrives before that is held and played on the first tap.)
- **Phone home-screen notifications (Web Push).** A small "Allow notifications" prompt asks for permission; once
  allowed, new messages / notifications show on the phone's home screen / notification shade even when CHEX is closed.
  Tapping one opens Messages or Notifications. Skipped while the app is open (the app chimes + speaks itself).
  Backend: `web-push`, `push_subscriptions` table, `/api/push/*`. VAPID keys are derived from NEXA_ACCESS_SECRET
  (or set VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY). iPhone: add CHEX to the Home Screen first (iOS 16.4+).

# Changes in v24

## Fixed
- **Game catalog was empty on every fresh deploy** (only `npm run seed` inserted it, production never runs it) —
  every "Play" button said "That game is not available". It is now seeded automatically on boot.
- Joining a room after another player left crashed with a 500 (UNIQUE room/slot clash); leaving a waiting
  room now frees the seat, hands over host, and deletes empty rooms. Re-joining a room you left now works.
- Checkers: a player with no legal moves now loses (previously the game could hang).
- Server-side guard when a move arrives for a room whose engine is missing; abandoned lobbies purged after 12h.
- Security: `npm audit fix` resolved the critical `proxy-addr` advisory (affects `trust proxy` / rate limiting).
- Frontend: React error boundary (one crash no longer white-screens the app), Game Store loads each list
  independently, unhandled promise rejections fixed, PWA shortcuts (`/?open=messages`) now work.

## Added
- 24 browser games (Card, Racing, Arcade, Puzzle, Party, Two Player — 4 each), 1P/vs-CPU and 2-player modes.
- Online Reversi (server engine with automatic pass handling).
- Tests: 7 new backend tests (61 total) and 50 frontend tests (logic + smoke test of every game/mode).

## Royal Gold look (all pages + games)
- New `frontend/src/royal.css` (loaded last): navy backgrounds, royal-blue banners, glossy gold frames/buttons, gold game-icon tiles.
- Violet accents recoloured to royal blue across styles.css, mobile.css and every game file; navy default dark colours + "Royal gold" preset in colors.js.
- Devices with a saved custom colour scheme keep it: Settings → Appearance → "Royal gold" (or reset) to adopt the new navy.

## App catalog — "open <app>" opens the phone app (v63)
- `backend/src/appCatalog.js`: 130+ apps (social, streaming, Google, shopping, UPI, travel, AI, games) seeded on every boot with Android package + iOS scheme + website. Previously the catalog table was never filled, so "open <app>" had nothing to resolve.
- `frontend/src/appLauncher.js`: Android opens the installed app by package (Chrome intent) and lands on a Google search if it isn't installed; iPhone tries the URL scheme then falls back to Google; computers open the website (or Google).
- Apps not in the list also go to Google. "open youtube and search X" opens the app on that search where the app supports it.

## Live everything (no refresh)
- Deleted posts/reels/stories vanish instantly for everyone; deactivating/deleting/reactivating an account removes/restores its content live (`live:update` now carries `action`, ids, and `account` events).
- Story likes (new: POST/DELETE /api/stories/:id/like, table story_likes) and story views reach the author live; the viewer list shows who liked.
- CHEX learn: coins/languages sync live; the voice picks a real voice on first tap.
- While you are in Messages, new-message alerts play a soft chime only (no spoken voice).
- A game invite in chat has a "Join game" button that joins the room directly.

## Private space (replaces the My life page)
- **My life is gone.** The ＋ menu entry (and Settings card) is now **🔒 Private space**. Sticky notes and CHEX learn keep their own pages.
- **Password gate.** First time: choose a private username, display name and password. After that the password is asked every time (5 wrong tries lock it for 10 minutes). It locks again when you leave the page, press Lock, or leave the app in the background for 5 minutes.
- **A real second profile.** Each person gets a hidden second identity with its OWN followers/following, posts, stories, notes, chats, calls and video calls, search and profile. It never merges with the normal profile: normal people cannot see, follow, message, call or search it, and it cannot see normal people. Private chats never appear in the normal Messages page.
- **Private gallery.** Add photos/videos from the device, or use **🔒 Save to private gallery** on any post (⋯ menu), reel or chat photo/video; the file is copied into the private space. Open, download or delete items there.
- Backend: `space.js` (isolation helpers), `routes/private.js`, tables `private_spaces` + `private_gallery`, column `users.private_owner_id`; guards in users, search, feed, reels, messages/groups, mentions. Deleting the real account also deletes the private one.
- Tests: backend/test/privateSpace.test.mjs, frontend/test/privateSpace.test.jsx.

## Second space v2 (merged posts/users/reels, separate Messages + Profile, move chats)
- **Removed from the second space:** Games, CHEX learn and Sticky notes (and alarms). The second space has Home, Search, Reels, Chats, Gallery and Profile only. The server answers `SPACE_RESTRICTED` (403) for `/api/games`, `/api/tournaments`, `/api/coins` (learn), `/api/stickies`, `/api/life`, and the AI assistant refuses reminder / game actions there.
- **Merged with the normal app:** posts, reels, stories, search and users. The second-space profile can be found, followed and opened by normal users, and it sees the normal feed/reels. (The old "never mix" filters in feed, reels, search, users, mentions were removed.)
- **Separate:** the Profile (own username, display name, followers, following, posts) and the Messages page.
- **Messaging both ways:** a second-space profile can message normal users and normal users can message it (normal message-request rules apply).
- **Move a chat to the second space:** Messages → ⋯ on a chat (or long-press in the list) → **🔒 Move to second space**. You type a second-space display name (it must differ from their real display name). The chat leaves the normal Messages list and normal notifications, and appears only inside the second space; the contact keeps the **same username** there but shows the new display name. Inside the second space: **✏️ Change second-space name** and **↩️ Move back to normal chats**. Messages written there go into the same conversation with that person.
- Backend: `space.js` (`blockShadow`, `movedChat`, `mapForShadow`), table `space_chats`, endpoints `POST /api/private/chat/move`, `PATCH|DELETE /api/private/chat/:conversationId`, a bridge at the top of `routes/messages.js`. Frontend: Reels tab, Messages menu actions. Calls inside a moved chat are not offered in the second space.
- Tests: backend/test/privateSpace.test.mjs and frontend/test/privateSpace.test.jsx rewritten for the new rules.

## CHEX Simulation → 3D Scanning Studio
- **Where:** menu ▸ **CHEX Simulation** now opens two workspaces: **⚡ Quick 3D from a photo** (the previous page, unchanged) and **🧊 3D Scanning Studio** (new). Nothing existing was removed or replaced.
- **Studio tabs:** Capture · Reconstruct · 3D Studio · Parts · Edit · What-If Lab · Simulate · Measure · Export · Publish, with a projects screen, top bar (name, save state, undo/redo, save, export, publish), left tools, right properties + scan assistant, and a bottom timeline (photos, job progress, history).
- **Capture:** live camera (permission asked only on "Start camera", front/rear, flash where supported, orbit ring guide, live sharpness/exposure hint, photo + video recording), multi-photo drag & drop with reorder/replace/remove/exclude, blur/exposure/duplicate flags, video → frame extraction with best-frame picking, one-photo mode, GLB/glTF/OBJ/STL/PLY import.
- **Reconstruct (server):** `POST /api/scan3d/jobs` runs COLMAP (needs the binary on the server; dense meshing needs a CUDA build, otherwise you get a sparse point cloud) or a single-photo AI provider (Tripo, needs `TRIPO_API_KEY`; Meshy has been switched off). Nine named stages with real progress, cancel, retry, one active job per user, 20/day, inputs deleted after success, jobs purged after 7 days. With no provider installed the API says so (HTTP 503) instead of faking a result.
- **Viewport:** orbit/pan/zoom, perspective/orthographic, six standard views, textured/solid/wireframe/X-ray/points, grid/axes/bounding box, lighting + background, screenshot, full screen, move/rotate/scale gizmo with snapping, click-to-select.
- **Parts / Edit / What-If:** parts from the file's own structure plus "separate disconnected pieces"; rename, hide, lock, duplicate, delete (undoable), group. Colour/material presets/metal/roughness/transparency/texture replace+scale+rotate. Smooth, flat subdivide, simplify, repair (merge vertices). Variants (original is locked; editing it starts a variant), before/after table, version history, restore original geometry.
- **Simulate:** simplified box-based gravity + collisions, hinge demo, keyframe timeline — labelled as a visual preview, not engineering analysis.
- **Measure:** point distance, angle, bounding box, area, volume (closed meshes only), units mm/cm/m/in, scale calibration, mesh stats.
- **Export:** GLB, glTF, OBJ, STL, PLY with a triangle budget. **Publish:** posts a 3D model to the feed (thumbnail + interactive GLB viewer, normal comments/reactions/audience), only after an explicit confirmation tick.
- **Backend:** `routes/scan3d.js`, `scan3d/store.js`, `scan3d/providers.js`; tables `scan_projects`, `scan_jobs`; column `posts.model_asset`; `POST /api/posts/upload` accepts `modelProjectId` + `confirmPublish`. Private files live in `NEXA_SCAN_DIR` (default `<uploads>/../scan-private`, never served statically) — **point it at a persistent disk on hosts with ephemeral storage.**
- **Tests:** frontend/test/studioMath.test.js, studioAssistant.test.js; backend/test/scan3d.test.mjs.
- **Not included yet:** ML part segmentation, damage detection, extrude/inset/boolean, smooth subdivision, automatic hole filling, UV texture projection from photos, structural simulation, remix permissions, private share links, HEIC photos, non-English assistant commands.
- **Faster one-photo jobs:** speed choice (Fast = plain colours, default; Fastest = shape only; Best quality = PBR), photo shrunk to ≤1536 px before upload, provider polled every 1.5 s, one smooth progress bar for the AI provider, and the result opens automatically when the job finishes. New column `scan_jobs.speed`.
- **Large photos:** up to 60 MB per photo are accepted; they are resized in the browser (≤3200 px for photogrammetry, ≤1536 px for one-photo AI) before upload; server per-photo cap raised to 25 MB.

## Smart gestures (hold Share → quick-send circle, hold Search → voice search, shake → Codex)
- **Hold the Share button** (post card, reel card, full-screen reel): a frosted-glass ring of your **top 5 people** opens around your finger. Keep the finger down and **drag the video onto a profile, then let go to send** (the video snaps onto the profile you are over, with a haptic tick). Let go on empty space and the ring stays open: tap a profile to send, tap the middle for the full share sheet, tap outside to close. A normal tap still opens the share sheet. Sends through the existing `POST /api/messages/share` (message-request rules unchanged).
- **Top 5 people:** Settings → Smart gestures → *Automatic* (recent 1:1 chats, then people you follow) or *My five* (search and pick up to five; empty slots are filled automatically).
- **Hold the Search icon** (bottom bar): voice search sheet (listens at once, live words, language picker, "Type instead"); what it hears opens Search with the text filled in.
- **Shake the phone:** opens a configurable Codex shortcut (default: the Codex bar, even when the Floating AI bar is off; it can be hidden again with ✕). iPhone asks for motion access once (button in Settings). Sensitivity: Firm / Normal / Light.
- **Settings → Smart gestures:** the 10 customizable gestures — Hold Share, Hold Search, Shake, Double-tap Home, Hold Home / Reels / Chats / Alerts / Profile / More — each bound to any action: quick-send circle, full share sheet, voice search, Codex bar / full panel / talk to Codex, Circle to Ask, scroll to top, mute AI alerts, or open any page. "Try it" button on each non-share gesture; reset button.
- New code: `frontend/src/gestures/` (`gestureStore.js`, `GestureHub.jsx`, `QuickShare.jsx`, `VoiceSearch.jsx`, `SmartGestures.jsx`, `useShareGesture.js`, `gestures.css`). Small edits in `App.jsx` (bottom-bar hold/double-tap, hub), `Codex.jsx` (`chex:codex-open` event), `Settings.jsx`, `main.tsx`, `PostCard.jsx`, `ReelFeedCard.jsx`, `pages/Reels.jsx`. Preferences are kept on this device (`chex.gestures`).
- Tests: `frontend/test/smartGestures.test.jsx` (16).

## CHEX AI moved into the Orbit menu (no more floating bar)
- The floating Codex bar is gone, along with Settings → Floating AI bar. CHEX AI is now a tile in the Orbit / ＋ / ⋯ menu and opens as the docked panel (hold-gestures and Orbit's Codex card open it the same way).
- Menu icons are plain thin line icons like the bottom bar (no glass ball). They are "blown up" like bubbles when the menu opens, then softly breathe with a glow; hover puffs them; reduced-motion turns it off.
- Files: Codex.jsx, App.jsx, Settings.jsx, moremenu.css, test/codexSend.test.jsx.

## CHEX AI chat: talks like an AI, draws images, makes videos
- New `frontend/src/components/ChexAI.jsx` (+ `chexai.css`): the **CHEX AI** tile in the Orbit / ＋ / ⋯ menu (and Orbit's CHEX AI card, radial orb and the Codex hold-gestures) opens a docked chat panel. No floating bar.
- Talks through the existing server platform (`/api/ai/chat`, streamed): **Groq** answers chat, code and "what's in this picture"; **Cloudflare Workers AI** draws images and powers the mic (speech-to-text); replies can be read aloud with the device voice.
- Auto / Chat / Image / Video buttons nudge the server's router. Buttons for engines that are off or not configured are disabled with the reason. Server limits and friendly "free limit reached" messages are shown in the chat.
- App commands ("open reels") are handed to the old command bar, now titled **CHEX Commands** (also opened from the panel's lasso button).
- Video: Groq and Cloudflare have no video model, so video uses the server's experimental free Video AI (Pollinations). It is OFF by default: switch it on in Admin → AI. 
- Setup: `GROQ_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` in `backend/.env` (see `.env.example`).
- Tests: new `test/chexAi.test.jsx`; orbit/codex tests updated.

## Smart gestures v2 — icon-hold gestures removed, screen-wide gestures added
- **Removed:** Hold Home / Reels / Chats / Alerts / Profile / More icon gestures (Settings → Smart gestures, `holdProps` on those bottom-bar buttons).
- **Added (work anywhere, no button needed):** Two-finger tap, Three-finger tap, Two-finger swipe up / down, Swipe in from the right edge, Swipe in from the left edge (mouse-drag works on desktop for edge swipes), and **Flip phone face-down**. All default to "Do nothing", except Flip face-down, which defaults to **Exit the app** (closes CHEX, or shows a dark "CHEX is closed" screen if the browser won't close the window).
- Settings now groups gestures under *On a button*, *Anywhere on the screen* and *Move the phone*. Listeners only run while a gesture of that kind is switched on; pinch-zoom and text fields are ignored.
- Code: `gestures/gestureStore.js` (`startScreenGestures`, `startFlipDetector`), `GestureHub.jsx`, `SmartGestures.jsx`, `gestures.css`, small edit in `App.jsx`. Tests updated in `test/smartGestures.test.jsx`, `test/orbit.test.jsx`.
- **Flip face-down is now permanent:** laying the phone screen-down always exits CHEX (no dropdown, shown as "🚪 Exit the app · always on"). It pauses video/audio, tries `window.close()`, and otherwise shows a black "CHEX is closed — tap anywhere to come back" screen (a web page can't force-quit itself).
- **Launcher menu (＋ / ⋯) is now a transparent glass card** (`solidnav.css`): translucent background with a light blur, dark labels/icons on the light theme.
- **Chat "Seen" + swipe-to-reveal times** (`pages/Messages.jsx`, `solidnav.css`): the line under your newest message now says only "✓✓ Seen" (or "Seen by N / everyone" in groups) and appears only after someone has opened the chat — nothing is shown while unseen (no more "Sent · time"). Drag the message area right-to-left (finger or mouse) to slide the chat and reveal every message's time and date, plus the seen time on your seen messages; release and it springs back.
