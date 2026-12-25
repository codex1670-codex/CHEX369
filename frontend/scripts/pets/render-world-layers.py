#!/usr/bin/env python3
"""Step 1 of the CHEX Pets background: render the 3D world layers (far / mid / near / podium) to transparent PNGs with headless Chromium + three.js.
   python3 scripts/pets/render-world-layers.py [land|port] [layer ...]   -> $WORLD_RAW (default /tmp/world)/<aspect>-<layer>.png"""
import os, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright
aspect = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] in ('land', 'port') else 'land'
layers = [a for a in sys.argv[1:] if a in ('far', 'mid', 'near', 'podium')] or ['far', 'mid', 'near']
W = int(os.environ.get('WORLD_W', 2560 if aspect == 'land' else 1440)); PORT = 5195
raw = os.environ.get('WORLD_RAW', '/tmp/world'); os.makedirs(raw, exist_ok=True)
root = os.path.join(os.path.dirname(__file__), '../..')
srv = subprocess.Popen(['npx', 'vite', '--port', str(PORT), '--strictPort', '--clearScreen', 'false'], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(80):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/pets-world-lab.html', timeout=1); break
        except Exception: time.sleep(0.5)
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for layer in layers:
            w = 1400 if layer == 'podium' else W
            h = round(w * 9 / 16) if (aspect == 'land' or layer == 'podium') else round(w * 16 / 9)
            pg = b.new_page(viewport={'width': w, 'height': h}); logs = []
            pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: logs.append(str(e)))
            pg.goto(f'http://localhost:{PORT}/pets-world-lab.html?aspect={"land" if layer == "podium" else aspect}&w={w}'); pg.wait_for_function('window.__worldReady', timeout=90000)
            pg.evaluate(f"window.__world.render('{layer}')"); pg.wait_for_timeout(400)
            pg.screenshot(path=f'{raw}/{aspect}-{layer}.png', omit_background=True, timeout=240000); print('rendered', aspect, layer, w, h, logs[:2], flush=True); pg.close()
        b.close()
finally:
    srv.terminate()
