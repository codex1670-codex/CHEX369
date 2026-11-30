# CHEX COMPANIONS (owl · cat · fox) — current behaviour

> This section supersedes the 3D-owl description below. The picker now has 9 light 2D characters — each animal in **kid / teen / adult**:
> 🦉 Baby Ollie · Teen Ollie · Ollie (they **fly**) · 🐱 Kitty · Teen Mimi · Mimi · 🦊 Baby Foxy · Teen Foxy · Foxy (they **run**).
> Code: `frontend/src/owl/CompanionSprite.jsx` (drawings), `sprite.css` (fly / run animations), `owlCatalog.js` (roster), `OwlRich.jsx` (media in bubbles).

| Gesture | What happens |
|---|---|
| **Drag** | Move the pet anywhere: dragging starts as soon as you move it (or after a hold). It snaps to the nearest side and remembers the height. It always stays clear of the bottom bar. |
| **Tap once** | It starts listening. Speak (or the mic icon), and it answers. |
| **Double-tap** | Owls fly away; cats and foxes run away. |
| **Long-press the CHEX logo** at the top of Home (or the Home icon in the phone bar / desktop menu) | The pet comes back: owls fly in, cats and foxes run in. A pet you sent away **stays away after a reload** until you do this. |

**What it can reply with:** it uses the same *auto* engine as CHEX AI (`/ai/chat`, `save:false`), so it can answer in text (English / Tamil), **draw a picture** ("draw a red fox"), **make a video**, **read something aloud**, open app screens ("open reels"), and explain the screen. Pictures, videos and audio play inside its bubble; links are tappable (http/https/same-site only).

---

# CHEX OWL — 3D AI companion

A real 3D, skinned and animated owl (4 characters) that delivers notifications, listens, talks and explains in **English and Tamil**.
Everything is additive: the owl is lazy-loaded, can be switched off, and the old falling-emoji effect remains as the fallback when the owl is off.

## What it does
| Area | Behaviour |
|---|---|
| Characters | **Hoot** (cheerful, brown, scalloped plumage), **Frost** (calm snowy owl, spotted), **Sage** (serious horned owl, streaked, heavy brows), **Nova** (curious, glowing cyan eyes, galaxy freckles). Each has its own palette, feather pattern, eye size/colour, ear tufts, brow weight and *personality* (animation tempo, expressiveness, blink rate, voice pitch/rate). All share one skeleton, so every clip and expression works on every owl. |
| Animations | 19 baked skeletal clips: idle, listen, think, speak, explain, happy, excited, surprised, confused, calm, sleep, fly, land, takeoff, wave, welcome, celebrate, point, pointL. On top, a tiny procedural layer drives blinking, eyelids, pupils, gaze (follows the pointer), brows, ear tufts and the **beak from real speech events**. |
| Welcome & gestures | **Welcome**: on its first landing each session the owl waves both wings. **Explaining**: when Circle-to-Ask answers, the owl turns toward the circled content and **points at it** with its near wing (the app sends only the position of the selection, never its content). **Happy**: a small celebratory jump. |
| Fly in / out | Opening and "Say hi" make the owl **fly in along a curved path, land beside the chat, flare its wings and fold them**; a notification in *visits only* mode makes it **glide in from the left screen edge**. Disabling it (or *Send away*) waves, takes off and flies away. Flights are compositor-only CSS transforms (no extra GPU work). |
| Notifications | Replace the falling emoji: a glass bubble beside the owl with **Explain** (asks the AI what it means) and **Open**. **It never nags:** one bubble per 8 s, at most 4 per 5 minutes, held while you are typing or the assistant is open, and a burst becomes ONE merged bubble ("+2 more"). Notifications that arrive before the owl has landed are queued and replayed. **Privacy:** *Hide details in bubbles* shows only "New notification"; the real text is used only if you tap Explain. |
| Mini assistant | Tap the owl: text + voice chat (EN / தமிழ் / auto), *Explain this screen* (redacted page text only, no screenshot), *Circle & ask* (opens the existing Circle-to-Ask), *Explain a picture* (you pick it, you press Explain), *What can CHEX do?*. |
| Placement | Left corner by default, kept clear of the desktop nav rail and the phone bottom bar (measured live), shifts to stay beside the AI chat panel. **Press and hold to drag**; it snaps to the nearest side and remembers the height. The dock itself is `pointer-events:none`: only the owl's body, bubble and panel catch taps, so app controls are never blocked. |
| Settings | Settings → **CHEX Owl**: on/off, owl picker, notifications, bubbles, side, *always perched* vs *only visits*, Auto/Eco/Normal/Ultra, fly in/out, voice, language, say-hi, send-away, reset, performance read-out. |

## Performance design
* **One WebGL renderer for the whole app** (`OwlEngine` singleton, one canvas created once and reused). Verified: exactly 1 context is created. Settings previews are pre-rendered 7 KB WebP posters, not extra canvases.
* **Per owl:** 1 skinned mesh, **4 draw calls, ~13.4k triangles, 25 bones, 15 clips, no textures** (vertex colours), meshopt-compressed + quantised: **~148 KB**. Fetched lazily, only the selected owl; max 2 kept in memory, evicted owls free geometries, materials and bone textures.
* **No physics, particles, custom shaders or post-processing; no shadows.** Shading: Lambert (Eco) / standard PBR (Normal, Ultra).
* **The render loop only runs when something is moving**, paced to the tier (Eco 10 idle / 20 active fps, Normal 15 / 30, Ultra 30 / 60, all divisors of 60/120 Hz). It **stops completely** when the owl falls asleep (45 s idle), the tab is hidden, the owl is hidden (camera / 3D-editor pages), or the GL context is lost.
* **No React in the animation path:** pose, face and flight live in refs and the engine; React re-renders only for settings, bubbles and the panel.
* **Yields to your hands:** the owl stops rendering while the page scrolls, on every tap/click (so UI transitions get the frame budget) and while you type, resuming ~0.25–0.7 s later. Measured: ~12 owl frames during an entire scroll test instead of continuous rendering.
* **Costs nothing when off:** with the owl disabled its chunk and three.js are never downloaded (313 KB JS vs 310 KB original). Switched off for 30 s, or the app unmounting it, releases every GPU object and the WebGL context itself (`forceContextLoss`); re-enabling boots a fresh engine.
* **Adaptive:** `Auto` follows the app's own device profile (and **never picks Ultra**: Eco or Normal by default, Ultra is a deliberate choice), Data Saver, low memory/core count and reduced motion; a governor steps Auto down a tier if frames run slow. Data Saver / ≤1 GB RAM (Auto) skips three.js and the GLB entirely and shows the light 2D owl.
* **Fallback:** if WebGL is missing / fails / is lost, a ~25-node SVG owl in the same palette is animated by CSS from the same state machine.
* **Glass without blur:** the app deliberately removed live backdrop blur. The bubble's glass look is gradients + borders + highlights (free). Real `backdrop-filter` is Ultra-only and off while scrolling.
* **Cost of enabling it:** entry bundle **+6.4 KB raw / +2.9 KB gzip**. `OwlCompanion` (21 KB) and `OwlEngine` (39 KB) are lazy. **three.js (≈149 KB gzip, cached by the service worker) now loads again ~1.5 s after startup** (it was previously only loaded on 3D pages). It never blocks first paint, and is skipped in Data Saver.

## Spec notes
* *KTX2/Basis*: the owls use **no textures** (vertex colours), so there is nothing to compress; geometry and animation use Meshopt.
* *React Three Fiber*: not used. The app already ships plain three.js; adding R3F would add a second rendering layer and bundle for no gain.
* *OS permissions*: the owl is in-app only. It uses no OS notification API, and the microphone is requested by the browser only when you tap the mic.

## Privacy
* The microphone starts only when you tap the mic in the owl's chat; never in the background, never while the owl speaks.
* Owl chats are **not saved** to AI history (`save:false`).
* *Explain this screen* sends only redacted text and refuses private screens (same rules as Circle-to-Ask). Pictures are sent only after you pick one and press **Explain**; nothing is stored.
* Reduced motion: no flights, no continuous animation, still poses.

## Files
```
frontend/src/owl/   OwlCompanion.jsx (dock/flights/bubbles/events)  OwlEngine.js (singleton renderer, state machine, expressions)
                    OwlPanel.jsx (mini assistant)  OwlSettings.jsx  OwlFallback.jsx  owl.css
                    owlStore.js owlBus.js owlQuality.js owlVoice.js owlAI.js owlFeatures.js owlCatalog.js owlDefs.json
frontend/public/owls/   hoot|frost|sage|nova .glb + .webp posters
frontend/scripts/owl/   rig.mjs clips.mjs build-owls.mjs optimize-owls.mjs  perf-test.py  dock-test.py
frontend/owl-lab.html, owl-dock-lab.html   dev-only harnesses (not in the production build)
frontend/test/owl.test.jsx
```
Hooks into existing code (all additive): `App.jsx` (mount + `owlNotify`, emoji only if the owl is off), `announce.js`, `ChexAI.jsx`, `Codex.jsx` (real speech / mic / AI-state events), `CircleAsk.jsx` (AI-state), `Settings.jsx` (tab). New dev-only deps: `@gltf-transform/*`, `meshoptimizer`.

## Events (window)
`chex:owl-notify {text,kind}` · `chex:owl-say {text,emotion,speak}` · `chex:speech {phase: start|boundary|end}` · `chex:mic {on}` · `chex:ai-state {phase: thinking|answering|idle}` · `chex:ai-open` · `chex:owl-open` · `chex:owl-goodbye`.

## Making / replacing owls
`npm run owl:build` regenerates the GLBs from `owlDefs.json` (palette, plumage style, eyes, tufts, personality) and compresses them. To use **artist-made models**, export GLBs with the same bone names and clip names (see `scripts/owl/rig.mjs` / `clips.mjs`) and add an entry in `owlDefs.json`. Bump `version` there to bust caches.

## Testing
`npm test` (30 owl tests: store, tiers, bus, Tamil/English helpers, GLB structure, fallback, companion behaviour, CSS guarantees).
`npm run dev`, then `npm run owl:e2e` (placement, single context, event sync, no console errors) and `npm run owl:perf` (CPU, frame time, heap, GL counts, loop-stops proof, swap leak, governor). For real GPU numbers add `?owlperf=1` to any URL on a device for a live read-out.

### Real-app before / after (original build vs this build, same backend, same script)
`npm run build`, run the backend, then `python3 scripts/owl/app-bench.py --orig <url of the ORIGINAL build> --new <url of this build> --profile desktop|phone` (see the script header; `app-bench-report.py` merges runs). It logs in as a real user, loads the feed (80 posts), idles, scrolls, and types in the composer.
Measured in headless Chromium with a **software rasteriser (no GPU)**; medians of 2 runs (phone profile: 390 px, dpr 2, 4× CPU throttle; owl-off 3 runs). Run-to-run noise is large (owl-off "usable" time ranged 4.5–5.9 s), so read these as *no measurable regression*, not as improvements.

| Desktop 1280×800 | original | new, owl OFF | new, owl ON idle | new, owl ON worst case* |
|---|---|---|---|---|
| JS requested by 10 s | 310 KB | 313 KB | 1022 KB (three.js + owl, at ~5.5 s, after the page is usable) | 1022 KB |
| Page usable / LCP | 6.6 s / 6.6 s | 5.6 s / 5.4 s | 6.0 s / 5.6 s | 5.4 s / 5.2 s |
| Idle main-thread CPU | 1.2 % | 1.4 % | 1.3 % | 1.6 % |
| Scroll fps / dropped frames | 4.8 / 34 % | 6.2 / 33 % | 7.4 / 22 % | 8.4 / 21 % |
| Typing latency p50 / p95 | 326 / 754 ms | 279 / 682 ms | 244 / 969 ms | 178 / 489 ms** |
| JS heap | 4.9 MB | 4.8 MB | 8.4 MB | 8.8 MB |
| WebGL contexts | 0 | 0 | **1** | **1** |

| Phone profile | original | new, owl OFF | new, owl ON worst case* |
|---|---|---|---|
| Page usable | 4.9 s | 4.5–5.9 s (3 runs) | 5.7 s (within that spread) |
| Scroll fps / p95 frame | 42 / 50 ms | 48 / 33 ms | 45 / 42 ms |
| Typing p50 / p95 | 48 / 363 ms | 32 / 272 ms | 48 / 334 ms |
| JS heap / GL contexts | 5.0 MB / 0 | 5.0 MB / 0 | 8.4 MB / 1 |
\* owl animating and talking while scrolling and typing. \*\* after adding the pause-on-tap change (earlier run: 1062 ms; it was the owl still rendering while the composer opened).

### Owl in isolation (`npm run owl:perf`; headless, software rasteriser)
| | Desktop | Phone profile (4× CPU throttle) |
|---|---|---|
| Ready (owl bound + GLB parsed) | 146 ms (GLB parse 114 ms) | 413 ms (parse 284 ms) |
| JS frame submit, Eco / Normal / Ultra | 0.9–1.8 / 0.5–1.5 / 0.5 ms | 4.9–6.7 / 5–6 / 4.7 ms |
| Frame pacing | Eco 20.0 fps, Normal 30.0, Ultra 30 idle | Eco 20 fps; Normal/Ultra drop (software GL) → governor steps down |
| Asleep / tab hidden / owl hidden | **0 frames, loop stopped** | **0 frames, loop stopped** |
| 12 owl swaps | 2 cached, 8 geometries, 3 textures, +1.2 MB | same |

**Not measured:** real GPU load, battery, and physical phones (this sandbox has no GPU). Use `?owlperf=1` on a device for a live read-out.
