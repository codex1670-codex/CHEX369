"""Before / after benchmark of the REAL CHEX app (needs the backend running + two built frontends).

  python3 scripts/owl/app-bench.py --orig http://127.0.0.1:5300 --new http://127.0.0.1:5301 [--profile desktop|phone] [--reps 2] [--json out.json]

Variants:  original (no owl) · new, owl OFF · new, owl ON (idle, perched) · new, owl ON and ACTIVE (worst case: animating + talking while you scroll / type)
Per run:   load (FCP, LCP, time until the feed is usable), long tasks, main-thread CPU % in steady state, scroll frame rate / p95 frame time /
           dropped frames, typing input→paint latency, JS heap, WebGL contexts, when three.js / the owl chunks were requested.
Headless Chromium uses a SOFTWARE rasteriser; the phone profile adds a 4x CPU throttle. Treat results as relative (before vs after), not as absolute GPU numbers."""
import argparse, asyncio, json, statistics, urllib.request
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--orig', default='http://127.0.0.1:5300'); ap.add_argument('--new', default='http://127.0.0.1:5301')
ap.add_argument('--api', default='http://127.0.0.1:4000'); ap.add_argument('--profile', default='desktop'); ap.add_argument('--reps', type=int, default=2)
ap.add_argument('--json'); ap.add_argument('--only', help='run just one variant (name as listed)'); ap.add_argument('--seed', action='store_true', help='create 40 benchmark posts first'); A = ap.parse_args()
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info']
PROFILES = {'desktop': (dict(viewport={'width': 1280, 'height': 800}, device_scale_factor=1), 1),
            'phone': (dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True), 4)}

INIT = """
window.__lt=0; window.__ltms=0; window.__lcp=0; window.__ctx=0; window.__frames=[]; window.__lat=[];
try{ new PerformanceObserver(l=>{for(const e of l.getEntries()){window.__lt++; window.__ltms+=e.duration}}).observe({type:'longtask',buffered:true}) }catch(e){}
try{ new PerformanceObserver(l=>{const e=l.getEntries().pop(); window.__lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true}) }catch(e){}
const g=HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext=function(t,...a){ if(/webgl/.test(t)) window.__ctx++; return g.call(this,t,...a) };
window.__recStart=()=>{ window.__frames=[]; window.__rec=true; let last=performance.now(); const f=t=>{ if(!window.__rec) return; window.__frames.push(t-last); last=t; requestAnimationFrame(f) }; requestAnimationFrame(f) };
window.__recStop=()=>{ window.__rec=false; return window.__frames };
document.addEventListener('input',()=>{ const t=performance.now(); requestAnimationFrame(()=>requestAnimationFrame(()=>window.__lat.push(performance.now()-t))) },true);
"""
ACTIVE = """(()=>{ const f=(n,d)=>window.dispatchEvent(new CustomEvent(n,{detail:d}));
  f('chex:ai-state',{phase:'answering'}); f('chex:speech',{phase:'start',text:'x'}); window.__act=setInterval(()=>f('chex:speech',{phase:'boundary'}),170) })()"""
CALM = "(()=>{ clearInterval(window.__act); const f=(n,d)=>window.dispatchEvent(new CustomEvent(n,{detail:d})); f('chex:speech',{phase:'end'}); f('chex:ai-state',{phase:'idle'}) })()"

def api(path, body=None, token=None):
    h = {'content-type': 'application/json'}; h.update({'authorization': f'Bearer {token}'} if token else {})
    return json.loads(urllib.request.urlopen(urllib.request.Request(A.api + path, data=json.dumps(body).encode() if body is not None else None, headers=h)).read())
def login(): return api('/api/auth/login', {'identifier': 'rahul', 'password': 'password123'})
def seed():
    t = login()['accessToken']
    for i in range(40): api('/api/posts', {'caption': f'Benchmark post #{i}: the quick brown fox jumps over the lazy dog. ' * 3}, t)

def pct(a, q): a = sorted(a); return a[min(len(a) - 1, int(len(a) * q))] if a else 0
async def metrics(cdp): return {x['name']: x['value'] for x in (await cdp.send('Performance.getMetrics'))['metrics']}

async def run(b, variant, ctxkw, throttle):
    base = A.orig if variant == 'original' else A.new
    ctx = await b.new_context(**ctxkw); await ctx.add_init_script(INIT)
    tok = login().get('refreshToken', '')
    await ctx.add_init_script(f"localStorage.setItem('nexa_refresh', {json.dumps(tok)}); localStorage.setItem('chex.permsAsked','1'); localStorage.setItem('chex.owl.debug','1');" + ("localStorage.setItem('chex.owl', JSON.stringify({enabled:false}));" if variant == 'new, owl off' else ''))
    pg = await ctx.new_page(); cdp = await ctx.new_cdp_session(pg); await cdp.send('Performance.enable')
    if throttle > 1: await cdp.send('Emulation.setCPUThrottlingRate', {'rate': throttle})
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    r = {}
    await pg.goto(base); await pg.wait_for_selector('text=Following', timeout=60000)
    r['usable_ms'] = round(await pg.evaluate('performance.now()'))
    owl = variant.startswith('new, owl on')
    if owl:
        await pg.wait_for_selector('.owl-dock[data-away="0"]', timeout=30000, state='attached'); await pg.wait_for_timeout(4500)   # landed + welcome wave finished
    else: await pg.wait_for_timeout(6000)
    nav = await pg.evaluate("""()=>{const n=performance.getEntriesByType('navigation')[0]; const fcp=(performance.getEntriesByType('paint').find(p=>p.name==='first-contentful-paint')||{}).startTime;
      const res=performance.getEntriesByType('resource').filter(x=>x.initiatorType==='script'||x.name.endsWith('.js')); const three=res.find(x=>/three-/.test(x.name)), eng=res.find(x=>/OwlEngine/.test(x.name)), glb=performance.getEntriesByType('resource').find(x=>/\\.glb/.test(x.name));
      return {fcp:fcp, lcp:window.__lcp, dcl:n.domContentLoadedEventEnd, load:n.loadEventEnd, js_kb_total:Math.round(res.reduce((a,x)=>a+x.encodedBodySize,0)/1024), three_at_ms:three?Math.round(three.startTime):null, owl_engine_at_ms:eng?Math.round(eng.startTime):null, glb_at_ms:glb?Math.round(glb.startTime):null}}""")
    r.update({k: (round(v) if isinstance(v, (int, float)) and v is not None else v) for k, v in nav.items()})
    # steady state: 6 s hands-off
    a = await metrics(cdp); lt0 = await pg.evaluate('[window.__lt, window.__ltms]'); await pg.wait_for_timeout(6000); c = await metrics(cdp); lt1 = await pg.evaluate('[window.__lt, window.__ltms]')
    wall = c['Timestamp'] - a['Timestamp']; r['steady_cpu_pct'] = round(100 * (c['TaskDuration'] - a['TaskDuration']) / wall, 1)
    r['steady_longtasks'] = lt1[0] - lt0[0]; r['heap_mb'] = round(c['JSHeapUsedSize'] / 1048576, 1); r['webgl_contexts'] = await pg.evaluate('window.__ctx')
    r['owl_state'] = await pg.evaluate("document.querySelector('.owl-dock')?.dataset.state || '-'")
    # worst case for the owl: keep it animating + talking during scroll and typing
    if variant == 'new, owl on (active)': await pg.evaluate(ACTIVE); await pg.wait_for_timeout(700)
    # scroll the feed
    await pg.mouse.move(A_X(ctxkw), 400); f0 = await pg.evaluate('window.__owl?.eng ? window.__owl.eng.stat.rendered : 0'); await pg.evaluate('window.__recStart()'); lt0 = await pg.evaluate('[window.__lt, window.__ltms]'); a = await metrics(cdp)
    for i in range(70): await pg.mouse.wheel(0, 90 if i < 35 else -90); await pg.wait_for_timeout(45)
    fr = await pg.evaluate('window.__recStop()'); r['owl_frames_during_scroll'] = ((await pg.evaluate('window.__owl?.eng ? window.__owl.eng.stat.rendered : null')) or 0) - f0 if owl else None; c = await metrics(cdp); lt1 = await pg.evaluate('[window.__lt, window.__ltms]')
    fr = fr[2:] or [16.7]
    r['scroll_fps'] = round(1000 / statistics.mean(fr), 1); r['scroll_p95_ms'] = round(pct(fr, .95), 1); r['scroll_max_ms'] = round(max(fr), 1)
    r['scroll_dropped_pct'] = round(100 * sum(1 for x in fr if x > 25) / len(fr), 1); r['scroll_longtasks'] = lt1[0] - lt0[0]
    r['scroll_cpu_pct'] = round(100 * (c['TaskDuration'] - a['TaskDuration']) / (c['Timestamp'] - a['Timestamp']), 1)
    # typing latency in the post composer
    await pg.evaluate('window.scrollTo(0,0)'); await pg.locator('button:has-text("Post")').first.click()
    ta = pg.locator('textarea').first; await ta.wait_for(timeout=8000); await ta.click(); await pg.evaluate('window.__lat=[]')
    await pg.keyboard.type('The quick brown fox jumps over the lazy dog. ' * 2, delay=35); await pg.wait_for_timeout(400)
    lat = await pg.evaluate('window.__lat'); r['type_p50_ms'] = round(statistics.median(lat), 1); r['type_p95_ms'] = round(pct(lat, .95), 1); r['type_max_ms'] = round(max(lat), 1)
    if variant == 'new, owl on (active)': await pg.evaluate(CALM)
    r['errors'] = errs[:3]
    await ctx.close(); return r

def A_X(kw): return kw['viewport']['width'] // 2

VARIANTS = ['original', 'new, owl off', 'new, owl on (idle)', 'new, owl on (active)']
async def main():
    if A.seed: seed()
    ctxkw, throttle = PROFILES[A.profile]; out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        for v in ([A.only] if A.only else VARIANTS):
            runs = []
            for i in range(A.reps): runs.append(await run(b, v, ctxkw, throttle))
            out[v] = {k: (round(statistics.median([r[k] for r in runs if r.get(k) is not None]), 1) if isinstance(runs[0].get(k), (int, float)) else runs[0].get(k)) for k in runs[0]}
            out[v]['_runs'] = runs
        await b.close()
    if A.json: json.dump({'profile': A.profile, 'reps': A.reps, 'results': out}, open(A.json, 'w'), indent=1)
    print(json.dumps({k: {m: v for m, v in r.items() if m != '_runs'} for k, r in out.items()}, indent=1))

asyncio.run(main())
