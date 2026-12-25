#!/usr/bin/env python3
"""Pre-render the card / dock thumbnails for the CHEX Pets home page with the REAL OwlEngine (same lights, materials, camera, default outfit).
   python3 scripts/pets/render-cards.py   ->  public/pets/cards/<id>.webp  (transparent, one shared crop so every pet keeps its true scale + baseline)
   Needs: npm install (once) + playwright + Pillow. Re-run after changing a pet model or its default look."""
import os, io, sys, time, subprocess, urllib.request
from PIL import Image
from playwright.sync_api import sync_playwright
ALL = ['foxy', 'mimi', 'ollie', 'teenfoxy', 'teenmimi', 'teenollie', 'babyfoxy', 'kitty', 'babyollie']
IDS = [a for a in sys.argv[1:] if a in ALL] or ALL   # render a few at a time if the machine is slow (software GL): raw frames are cached in RAW
RAW = os.environ.get('CARD_RAW', '/tmp/card-raw'); os.makedirs(RAW, exist_ok=True)
SIZE, DPR, OUT_W, PORT = 360, 2, 480, 5198
root = os.path.join(os.path.dirname(__file__), '../..'); out = os.path.join(root, 'public/pets/cards'); os.makedirs(out, exist_ok=True)
srv = subprocess.Popen(['npx', 'vite', '--port', str(PORT), '--strictPort', '--clearScreen', 'false'], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(80):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/pet-lab.html', timeout=1); break
        except Exception: time.sleep(0.5)
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': SIZE + 20, 'height': SIZE + 20}, device_scale_factor=DPR)
        pg.goto(f'http://localhost:{PORT}/pet-lab.html?tier=ultra&size={SIZE}&dpr={DPR}'); pg.wait_for_function('window.__petReady', timeout=90000)
        pg.add_style_tag(content='html,body{background:transparent!important}')
        assert pg.evaluate('window.__pet.ok'), 'WebGL init failed'
        for i in IDS:
            pg.evaluate("""async (id) => { const m = await import('/src/owl/owlCatalog.js'); await window.__pet.show(id, 'idle', m.defaultLook(id)); }""", i); pg.wait_for_timeout(500)
            open(f'{RAW}/{i}.png', 'wb').write(pg.screenshot(clip={'x': 0, 'y': 0, 'width': SIZE, 'height': SIZE}, omit_background=True, timeout=180000)); print('rendered', i, flush=True)
        b.close()
    missing = [i for i in ALL if not os.path.exists(f'{RAW}/{i}.png')]
    if missing: print('still to render:', missing); sys.exit(0)
    shots = {i: Image.open(f'{RAW}/{i}.png').convert('RGBA') for i in ALL}
    box = None
    for im in shots.values():
        bb = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
        if bb: box = bb if box is None else (min(box[0], bb[0]), min(box[1], bb[1]), max(box[2], bb[2]), max(box[3], bb[3]))
    pad = 12; box = (max(0, box[0] - pad), max(0, box[1] - pad), min(SIZE * DPR, box[2] + pad), min(SIZE * DPR, box[3] + pad))
    for i, im in shots.items():
        c = im.crop(box); r = OUT_W / c.width; c = c.resize((OUT_W, round(c.height * r)), Image.LANCZOS)
        c.save(os.path.join(out, f'{i}.webp'), 'WEBP', quality=86, method=6, exact=True)
    print('crop box', box, 'ratio', (box[2] - box[0]) / (box[3] - box[1]))
finally:
    srv.terminate()
