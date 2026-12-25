#!/usr/bin/env python3
"""Step 2 of the CHEX Pets background: composite the rendered 3D layers (render-world-layers.py) with a painted sky, volumetric clouds, haze,
castle glow, light rays, depth of field, bloom and sparkles, then write the optimized images the page ships:
   public/pets/bg/pets-world.webp (1920x1080)   public/pets/bg/pets-world-m.webp (portrait, if rendered)   public/pets/bg/podium.webp
   python3 scripts/pets/render-world.py [land|port]"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
aspect = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] in ('land', 'port') else 'land'
raw = os.environ.get('WORLD_RAW', '/tmp/world'); out = os.path.join(os.path.dirname(__file__), '../../public/pets/bg'); os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(7)
far = Image.open(f'{raw}/{aspect}-far.png').convert('RGBA'); W, H = far.size
def layer(n): return Image.open(f'{raw}/{aspect}-{n}.png').convert('RGBA')
def arr(im): return np.asarray(im, dtype=np.float32) / 255.0
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def _unused_over(base, im, k=1.0):                       # base: HxWx3 float, im: RGBA PIL
    a = arr(im); al = a[..., 3:4] * k; return base * (1 - al) + a[..., :3] * al
def blur(im, r): return im.filter(ImageFilter.GaussianBlur(r))
def fbm(h, w, oct=6, sx=1.0, sy=1.0, base=7, seed=0):
    r = np.random.default_rng(seed); acc = np.zeros((h, w), np.float32); amp = 1.0; tot = 0
    for o in range(oct):
        gh, gw = max(2, int(base * (2 ** o) * sy)), max(2, int(base * (2 ** o) * sx * w / h))
        n = Image.fromarray((r.random((gh, gw)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC); acc += amp * np.asarray(n, np.float32) / 255; tot += amp; amp *= 0.52
    return acc / tot
from scipy.ndimage import gaussian_filter, map_coordinates
Y, X = np.mgrid[0:H, 0:W].astype(np.float32); Yn, Xn = Y / H, X / W
L = aspect == 'land'
cx, cy = (0.615 if L else 0.5) * W, (0.2 if L else 0.17) * H
def soft(im, r):                                   # premultiplied blur (no dark fringes) -> (premult rgb, alpha)
    a = arr(im); al = a[..., 3]; pm = a[..., :3] * al[..., None]
    return np.stack([gaussian_filter(pm[..., c], r) for c in range(3)], -1), gaussian_filter(al, r)[..., None]
def put(base, im, r=0): pm, al = soft(im, r) if r else (arr(im)[..., :3] * arr(im)[..., 3:4], arr(im)[..., 3:4]); return base * (1 - al) + pm
def lerpc(a, b, t): return a * (1 - t) + b * t

# ---- sky ----
stops = [(0, (58, 128, 230)), (.22, (100, 158, 245)), (.42, (160, 172, 247)), (.62, (210, 178, 246)), (.8, (240, 188, 240)), (1, (250, 205, 238))]
sky = np.zeros((H, W, 3), np.float32)
for c in range(3): sky[..., c] = np.interp(Yn[:, 0], [s_[0] for s_ in stops], [s_[1][c] for s_ in stops])[:, None] / 255.0
d = np.sqrt(((X - cx) / W) ** 2 + ((Y - cy) / H * 0.8) ** 2)
sky += np.exp(-(d / 0.17) ** 2)[..., None] * np.array([1.0, .86, .74], np.float32) * 0.22 + np.exp(-(d / 0.45) ** 2)[..., None] * np.array([1.0, .72, .96], np.float32) * 0.13
img = np.clip(sky, 0, 1)

def warp(n, amt, seed):
    dx = (fbm(H, W, 3, base=3, seed=seed) - .5) * amt; dy = (fbm(H, W, 3, base=3, seed=seed + 1) - .5) * amt
    return map_coordinates(n, [np.clip(Y + dy, 0, H - 1), np.clip(X + dx, 0, W - 1)], order=1)
def clouds(seed, bands, opacity, thr=(0.5, 0.74)):
    n = warp(fbm(H, W, 7, sx=0.9, base=4, seed=seed), H * 0.14, seed + 7); fine = fbm(H, W, 5, base=14, seed=seed + 3)
    band = np.zeros((H, W), np.float32)
    for (yc, wd, amp, x0, x1) in bands: band += amp * np.exp(-((Yn - yc) / wd) ** 2) * smooth(x0 - .08, x0 + .08, Xn) * (1 - smooth(x1 - .08, x1 + .08, Xn))
    D = (0.62 * n + 0.38 * fine) * np.clip(band, 0, 1.4) * 1.5
    m = smooth(thr[0], thr[1], D)
    Dl = gaussian_filter(D, H * 0.006); dy_, dx_ = int(H * 0.022), int(W * 0.008)
    lit = np.clip(0.55 + (Dl - np.roll(np.roll(Dl, dy_, 0), dx_, 1)) * 9, 0, 1)[..., None]
    under = np.array([222, 190, 248], np.float32) / 255; top = np.array([1, 1, 1], np.float32)
    colr = lerpc(under, top, lit) * (1 - 0.0) ; colr = lerpc(colr, np.array([1, .9, .97], np.float32), 0.25)
    a = gaussian_filter(m, H * 0.0025)[..., None] * opacity
    return colr, a
def mix(img, c, a): return img * (1 - a) + c * a

# ---- clouds behind the world ----
c, a = clouds(3, [(0.18, .10, 1.0, 0, 0.5), (0.38, .08, 0.9, 0.5, 1.0), (0.1, .05, .9, 0.7, 1.0), (0.52, .09, 0.8, 0, .32)] if L else [(0.22, .07, 1, 0, 1), (0.5, .08, .9, 0, 1)], 0.9)
img = mix(img, c, a)
# ---- the 3D world, hazed into the sky ----
img = put(img + 0.0, Image.eval(far, lambda v: v), 0)
f = arr(far); fa = f[..., 3:4]; img = img * 1.0   # (put() above already composited the layer)
img = mix(img, np.array([.84, .76, .97], np.float32), fa * 0.10)
# ---- clouds weaving between islands ----
c, a = clouds(11, [(0.3, .05, 1, 0, 0.4), (0.47, .06, .9, 0.64, 1), (0.7, .06, .8, 0, .5), (0.25, .04, .8, 0.8, 1)] if L else [(0.4, .05, 1, 0, 1), (0.62, .06, 1, 0, 1)], 0.82, thr=(0.5, 0.72))
img = mix(img, c, a)
img = put(img, layer('mid'), W * 0.0016)
# ---- misty lilac ground / water at the bottom ----
g = smooth(0.7, 1.0, Yn)[..., None]
ground = lerpc(np.array([.95, .74, .94], np.float32), np.array([.78, .58, .96], np.float32), smooth(0.72, 1.0, Yn)[..., None])
img = mix(img, ground, g * 0.78)
glow = np.exp(-(((Xn - (0.3 if L else 0.5)) / 0.28) ** 2 + ((Yn - 0.93) / 0.07) ** 2))[..., None] * np.array([1, .85, 1], np.float32) * 0.34
img = img + glow
streak = np.zeros((H, W), np.float32); r3 = np.random.default_rng(4)
for _ in range(34):
    x, y, w_ = r3.uniform(0, W), r3.uniform(0.8, 0.99) * H, r3.uniform(0.04, 0.16) * W; streak += np.exp(-(((X - x) / w_) ** 2 + ((Y - y) / (H * 0.0035)) ** 2)) * r3.uniform(.15, .5)
img = img + np.clip(streak, 0, 1)[..., None] * np.array([1, .92, 1], np.float32) * 0.3
c, a = clouds(23, [(0.9, .05, 1.0, 0, 1), (0.8, .035, .8, 0, .6)], 0.55, thr=(0.52, 0.8))
img = mix(img, c, a)

# ---- sparkles + motes ----
def sparkles(n, seed, big):
    r = np.random.default_rng(seed); lay = Image.new('RGBA', (W, H), (0, 0, 0, 0)); dr = ImageDraw.Draw(lay)
    for _ in range(n):
        x, y = r.uniform(0, W), r.uniform(0, 0.95 * H); s = r.uniform(6, 16) * W / 2560 * (big if r.random() < 0.1 else 1); al = int(r.uniform(140, 255)); col = (255, 255, 255, al) if r.random() < .75 else (255, 215, 250, al)
        dr.ellipse([x - s * .12, y - s, x + s * .12, y + s], fill=col); dr.ellipse([x - s, y - s * .12, x + s, y + s * .12], fill=col); dr.ellipse([x - s * .2, y - s * .2, x + s * .2, y + s * .2], fill=col)
    return lay
sp = sparkles(38, 1, 2.4); a_ = arr(sp); img = img + a_[..., :3] * a_[..., 3:4] * 0.75
pm, al = soft(sp, W * 0.0035); img = img + pm * 0.5
mot = Image.new('RGBA', (W, H), (0, 0, 0, 0)); dm = ImageDraw.Draw(mot); r2 = np.random.default_rng(9)
for _ in range(170):
    x, y, s = r2.uniform(0, W), r2.uniform(0, H * 0.92), r2.uniform(1.5, 4.2) * W / 2560; dm.ellipse([x - s, y - s, x + s, y + s], fill=(255, 245, 255, int(r2.uniform(70, 190))))
pm, al = soft(mot, 0.9); img = img + pm * 0.8
# ---- light rays out of the castle ----
ang = np.arctan2(Y - cy, X - cx); rad = np.sqrt((X - cx) ** 2 + (Y - cy) ** 2) / W
rays = (0.5 + 0.5 * np.sin(ang * 11 + 1.3)) ** 3 * (0.6 + 0.4 * np.sin(ang * 23 + 0.4)) * np.exp(-rad * 2.6) * smooth(0.03, 0.14, rad)
img += rays[..., None] * np.array([1, .9, .96], np.float32) * 0.08
# ---- foreground flowers with a gentle depth-of-field softness ----
img = put(img, layer('near'), W * 0.0022)
# ---- bloom (restrained), colour grade ----
img = np.clip(img, 0, 1)
bright = np.clip(img - 0.88, 0, 1) * 6
b1 = np.stack([gaussian_filter(bright[..., c], W * 0.008) for c in range(3)], -1); b2 = np.stack([gaussian_filter(bright[..., c], W * 0.03) for c in range(3)], -1)
img = img + (b1 * 0.16 + b2 * 0.22) * np.array([1, .95, 1], np.float32)
luma = img.mean(axis=2, keepdims=True); img = luma + (img - luma) * 1.12
img = np.clip(img, 0, 1)
vig = np.clip(((Xn - .5) ** 2 + (Yn - .55) ** 2) * 2.0, 0, 1)[..., None]; img = img * (1 - 0.16 * vig) + np.array([.42, .25, .66], np.float32) * 0.16 * vig
final = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).resize((1920, 1080) if L else (1080, 1920), Image.LANCZOS)
final.save(os.path.join(out, 'pets-world.webp' if L else 'pets-world-m.webp'), 'WEBP', quality=82, method=6)
final.save(f'/tmp/world/{aspect}-final.png')
# ---- podium ----
if L and os.path.exists(f'{raw}/land-podium.png'):
    p = layer('podium'); bb = p.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox(); p = p.crop(bb)
    pw = 1000; p = p.resize((pw, round(p.height * pw / p.width)), Image.LANCZOS)
    glow = Image.new('RGBA', (pw + 200, p.height + 160), (0, 0, 0, 0)); glow.alpha_composite(blur(p, 30), (100, 80)); g2 = arr(glow); g2[..., :3] = np.array([1, .86, 1], np.float32); g2[..., 3] *= 0.5
    base = Image.fromarray((g2 * 255).astype(np.uint8)); base.alpha_composite(p, (100, 80)); base.save(os.path.join(out, 'podium.webp'), 'WEBP', quality=90, method=6)
    print('podium', base.size)
print('done', aspect, final.size)
