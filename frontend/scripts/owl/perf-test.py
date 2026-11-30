"""CHEX Owl performance harness (Playwright + Chromium).  Usage:
    npm run dev            # in one terminal
    python3 scripts/owl/perf-test.py [http://127.0.0.1:5173] [--json out.json]
Measures, per quality tier and per animation state: main-thread CPU %, frame time, JS heap, GL draw calls / triangles / textures / geometries,
GLB load+parse time, memory across owl swaps, and PROVES the render loop is stopped when the owl sleeps / the tab is hidden.
Headless Chromium uses a SOFTWARE rasteriser (no GPU): numbers are a worst-case CPU stand-in. For real GPU numbers use the on-device HUD
(?owlperf=1) and Chrome DevTools > Performance on a phone."""
import asyncio, json, statistics, sys
from playwright.async_api import async_playwright
BASE = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:5199')
OUT = sys.argv[sys.argv.index('--json') + 1] if '--json' in sys.argv else None
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info']
WIN = 5.0

async def metrics(cdp):
    m = {x['name']: x['value'] for x in (await cdp.send('Performance.getMetrics'))['metrics']}
    return m

async def window(pg, cdp, secs=WIN):
    await pg.evaluate("(()=>{const e=window.__lab.eng; e.stat.n=0; e.stat.rendered=0; e.stat.cpu.fill(0); e.stat.dt.fill(0); window.__f0=e.stat.rendered})()")
    a = await metrics(cdp); await pg.wait_for_timeout(int(secs * 1000)); b = await metrics(cdp)
    r = await pg.evaluate("""(()=>{const e=window.__lab.eng, s=e.stat, n=Math.min(s.n,120); const dt=Array.from(s.dt.slice(0,n)), cpu=Array.from(s.cpu.slice(0,n)); const i=e.renderer.info;
        return {frames:s.rendered, dt, cpu, calls:i.render.calls, tris:i.render.triangles, geos:i.memory.geometries, tex:i.memory.textures, progs:i.programs.length, running:e.running, state:e.state}})()""")
    wall = b['Timestamp'] - a['Timestamp']
    cpu_pct = 100 * (b['TaskDuration'] - a['TaskDuration']) / wall
    dts = sorted(r['dt']) or [0]; cp = sorted(r['cpu']) or [0]
    return dict(fps=round(r['frames'] / secs, 1), cpu_pct=round(cpu_pct, 1), script_pct=round(100 * (b['ScriptDuration'] - a['ScriptDuration']) / wall, 1),
                frame_ms_p50=round(statistics.median(dts), 1), frame_ms_p95=round(dts[int(len(dts) * .95) - 1], 1), frame_ms_max=round(dts[-1], 1),
                submit_ms_avg=round(sum(cp) / len(cp), 2), submit_ms_p95=round(cp[int(len(cp) * .95) - 1], 2),
                heap_mb=round(b['JSHeapUsedSize'] / 1048576, 1), calls=r['calls'], tris=r['tris'], geos=r['geos'], tex=r['tex'], progs=r['progs'], running=r['running'], frames=r['frames'])

async def profile(b, name, ctx_kw, throttle):
    ctx = await b.new_context(**ctx_kw); pg = await ctx.new_page(); cdp = await ctx.new_cdp_session(pg)
    await cdp.send('Performance.enable')
    if throttle > 1: await cdp.send('Emulation.setCPUThrottlingRate', {'rate': throttle})
    res = {}
    t0 = __import__('time').time()
    await pg.goto(f'{BASE}/owl-lab.html?tier=eco'); await pg.wait_for_function('window.__lab && window.__lab.ready', timeout=60000)
    res['ready_ms'] = round(await pg.evaluate('window.__lab.loadMs'))
    res['glb_load_parse_ms'] = round(await pg.evaluate("window.__lab.eng.cache.get('hoot').loadMs"))
    res['glb_kb'] = round(await pg.evaluate("performance.getEntriesByType('resource').filter(r=>r.name.includes('.glb')).reduce((a,r)=>a+r.encodedBodySize,0)/1024"))
    for tier in ['eco', 'normal', 'ultra']:
        await pg.evaluate(f"(()=>{{const l=window.__lab; const T={{...l.TIERS[{tier!r}]}}; T.dpr=Math.min(T.dpr, devicePixelRatio); l.eng.setTier(T)}})()")
        for st, talk in [('idle', False), ('listen', False), ('speak', True), ('explain', False), ('fly', False)]:
            await pg.evaluate(f"(()=>{{const e=window.__lab.eng; e.play({st!r},{{fade:0}}); e.setTalking({str(talk).lower()}); if({str(talk).lower()}) window.__t=setInterval(()=>e.pulseMouth(.7),180)}})()")
            await pg.wait_for_timeout(600)
            res[f'{tier}/{st}'] = await window(pg, cdp)
            await pg.evaluate("clearInterval(window.__t); window.__lab.eng.setTalking(false)")
    # ---- adaptive quality: on a struggling device the governor must ask the app to step down
    await pg.evaluate("(()=>{const l=window.__lab; l.slow=0; l.eng.on((t)=>{ if(t==='slow') l.slow++ }); l.eng.setTier({...l.TIERS.ultra, dpr:Math.min(2,devicePixelRatio)}); l.eng.enableGovernor(true); l.eng.play('explain',{fade:0})})()")
    await pg.wait_for_timeout(15000)
    res['governor_slow_events_in_15s'] = await pg.evaluate("(()=>{window.__lab.eng.enableGovernor(false); return window.__lab.slow})()")
    # ---- the loop must STOP: asleep, hidden tab, switched-off owl
    await pg.evaluate("window.__lab.eng.setTier(window.__lab.eng.tier); window.__lab.eng.play('sleep',{fade:0})"); await pg.wait_for_timeout(4500)
    res['asleep'] = await window(pg, cdp, 3)
    await pg.evaluate("window.__lab.eng.play('happy',{fade:0})"); await pg.wait_for_timeout(500)
    await pg.evaluate("Object.defineProperty(document,'hidden',{value:true,configurable:true}); document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(300)
    res['tab_hidden'] = await window(pg, cdp, 3)
    await pg.evaluate("Object.defineProperty(document,'hidden',{value:false,configurable:true}); document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(500)
    res['tab_back'] = await window(pg, cdp, 2)
    await pg.evaluate("window.__lab.eng.setVisible(false)"); await pg.wait_for_timeout(300)
    res['owl_hidden'] = await window(pg, cdp, 3)
    await pg.evaluate("window.__lab.eng.setVisible(true)")
    # ---- memory: swap owls repeatedly; cache must stay at <= 2 owls and GL objects must not grow
    heap0 = (await metrics(cdp))['JSHeapUsedSize']
    for i in range(3):
        for o in ['hoot', 'frost', 'sage', 'nova']:
            await pg.evaluate(f"window.__lab.eng.setOwl({o!r})"); await pg.wait_for_timeout(250)
    await pg.wait_for_timeout(800)
    mem = await pg.evaluate("(()=>{const e=window.__lab.eng,i=e.renderer.info; return {cached:e.cache.size, geos:i.memory.geometries, tex:i.memory.textures}})()")
    mem['heap_delta_mb'] = round(((await metrics(cdp))['JSHeapUsedSize'] - heap0) / 1048576, 1); res['owl_swap_x12'] = mem
    await ctx.close(); return res

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        out = {}
        out['desktop (1280x800, no throttle)'] = await profile(b, 'desktop', dict(viewport={'width': 1280, 'height': 800}, device_scale_factor=1), 1)
        out['phone (390x844, dpr 2, 4x CPU throttle)'] = await profile(b, 'phone', dict(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True), 4)
        await b.close()
    for name, r in out.items():
        print(f"\n===== {name} =====\nready {r['ready_ms']} ms (GLB fetch+parse {r['glb_load_parse_ms']} ms, {r['glb_kb']} KB on the wire)")
        print(f"{'scenario':16}{'fps':>6}{'cpu%':>6}{'js%':>6}{'frm p50':>8}{'p95':>6}{'max':>6}{'submit ms':>10}{'p95':>6}{'heapMB':>7}{'dc':>4}{'tris':>7}{'tex':>4}{'loop':>6}")
        for k, v in r.items():
            if isinstance(v, dict) and 'fps' in v: print(f"{k:16}{v['fps']:>6}{v['cpu_pct']:>6}{v['script_pct']:>6}{v['frame_ms_p50']:>8}{v['frame_ms_p95']:>6}{v['frame_ms_max']:>6}{v['submit_ms_avg']:>10}{v['submit_ms_p95']:>6}{v['heap_mb']:>7}{v['calls']:>4}{v['tris']:>7}{v['tex']:>4}{str(v['running']):>6}")
        print('owl swap x12:', r['owl_swap_x12'], '| governor slow events (ultra, 15 s):', r['governor_slow_events_in_15s'])
    if OUT: json.dump(out, open(OUT, 'w'), indent=1)
asyncio.run(main())
