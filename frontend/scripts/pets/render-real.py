#!/usr/bin/env python3
"""Render the 3D pets with the REAL OwlEngine (three.js, the app's lights / materials / camera) in headless Chromium.
   python3 scripts/pets/render-real.py out.png [--size 400] [--dpr 1] [--state idle] [--tier normal] [--cols 3] [ids...]
   Needs: npm install (once) and playwright + Pillow. Default ids = all nine pets (rows owl/cat/fox, columns kid/teen/adult)."""
import sys, os, subprocess, time, argparse, io, urllib.request
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('out'); ap.add_argument('ids', nargs='*')
ap.add_argument('--size', type=int, default=400); ap.add_argument('--dpr', type=float, default=1); ap.add_argument('--state', default='idle')
ap.add_argument('--tier', default='normal'); ap.add_argument('--cols', type=int, default=3); ap.add_argument('--port', type=int, default=5199)
ap.add_argument('--bg', default='#e9e6f4'); ap.add_argument('--label', action='store_true')
a = ap.parse_args()
ids = a.ids or ['babyollie', 'teenollie', 'ollie', 'kitty', 'teenmimi', 'mimi', 'babyfoxy', 'teenfoxy', 'foxy']
root = os.path.join(os.path.dirname(__file__), '../..')
srv = subprocess.Popen(['npx', 'vite', '--port', str(a.port), '--strictPort', '--clearScreen', 'false'], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(60):
        try: urllib.request.urlopen(f'http://localhost:{a.port}/pet-lab.html', timeout=1); break
        except Exception: time.sleep(0.5)
    tiles = []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': a.size + 40, 'height': a.size + 40}, device_scale_factor=a.dpr)
        logs = []; pg.on('console', lambda m: logs.append(m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: logs.append(str(e)))
        pg.goto(f'http://localhost:{a.port}/pet-lab.html?tier={a.tier}&size={a.size}&dpr={a.dpr}'); pg.wait_for_function('window.__petReady', timeout=60000)
        if not pg.evaluate('window.__pet.ok'): print('WebGL init failed', logs[:5]); sys.exit(1)
        for i in ids:
            pg.evaluate(f"window.__pet.show('{i}', '{a.state}')"); pg.wait_for_timeout(400)
            png = pg.screenshot(clip={'x': 0, 'y': 0, 'width': a.size, 'height': a.size}, timeout=180000); tiles.append(Image.open(io.BytesIO(png)).convert('RGB'))
        if logs: print('browser messages:', logs[:6])
        b.close()
    w, h = tiles[0].size; cols = min(a.cols, len(tiles)); rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (w * cols, h * rows), a.bg)
    for n, t in enumerate(tiles):
        sheet.paste(t, ((n % cols) * w, (n // cols) * h))
        if a.label: ImageDraw.Draw(sheet).text(((n % cols) * w + 8, (n // cols) * h + 6), ids[n], fill=(60, 50, 90))
    sheet.save(a.out); print('saved', a.out, sheet.size)
finally:
    srv.terminate()
