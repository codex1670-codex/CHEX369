#!/usr/bin/env python3
"""Mount the REAL <OwlCompanion/> (dev dock lab) and report what the app actually loads and where it sits.
   python3 scripts/pets/verify-dock.py [petId] [outDir]   -> screenshots (desktop + phone) and a JSON-ish report"""
import sys, os, subprocess, time, urllib.request, json, hashlib
from playwright.sync_api import sync_playwright
pet = sys.argv[1] if len(sys.argv) > 1 else 'foxy'; out = sys.argv[2] if len(sys.argv) > 2 else '/tmp'; port = 5198
root = os.path.join(os.path.dirname(__file__), '../..')
srv = subprocess.Popen(['npx', 'vite', '--port', str(port), '--strictPort', '--clearScreen', 'false'], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(60):
        try: urllib.request.urlopen(f'http://localhost:{port}/owl-dock-lab.html', timeout=1); break
        except Exception: time.sleep(0.5)
    disk = hashlib.sha256(open(os.path.join(root, f'public/pets/{pet}.glb'), 'rb').read()).hexdigest()[:12]
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for name, vp, dpr in [('desktop', {'width': 1280, 'height': 800}, 1), ('phone', {'width': 390, 'height': 844}, 2)]:
            ctx = b.new_context(viewport=vp, device_scale_factor=dpr); pg = ctx.new_page(); got = {}
            pg.add_init_script("localStorage.setItem('chex.owl', JSON.stringify({owl:'%s', render:'3d', side:'left', quality:'normal'}))" % pet)
            def on_resp(r):
                if f'/pets/{pet}.glb' in r.url:
                    try: body = r.body(); got['url'] = r.url.replace(f'http://localhost:{port}', ''); got['bytes'] = len(body); got['sha'] = hashlib.sha256(body).hexdigest()[:12]
                    except Exception as e: got['err'] = str(e)
            pg.on('response', on_resp); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(f'http://localhost:{port}/owl-dock-lab.html'); pg.wait_for_selector('.owl-dock', timeout=60000); pg.wait_for_timeout(6000)
            rect = pg.evaluate("(() => { const d = document.querySelector('.owl-dock'), c = document.querySelector('.owl-canvas'); const r = d.getBoundingClientRect(); const k = c && c.getBoundingClientRect(); return { dock: [r.left, r.top, r.width, r.height].map(Math.round), canvasCss: k && [Math.round(k.width), Math.round(k.height)], canvasPx: c && [c.width, c.height], side: d.dataset.side, vw: innerWidth, vh: innerHeight }; })()")
            pg.screenshot(path=f'{out}/dock_{name}.png'); print(name, json.dumps({**rect, 'glb': got, 'matches_disk_sha': got.get('sha') == disk, 'pageErrors': errs[:3]}))
            ctx.close()
        b.close()
finally: srv.terminate()
