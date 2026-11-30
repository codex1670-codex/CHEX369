#!/usr/bin/env python3
"""Software preview + sanity check of the generated pet GLBs (no GPU / three.js needed).
Parses the GLB, applies skeletal animation (linear blend skinning) and rasterises a contact sheet.
  python3 scripts/pets/preview.py out.png [clip] [time] [pet ids...]"""
import json, struct, sys, math, os
import numpy as np
from PIL import Image

def load(path):
    b = open(path, 'rb').read()
    jl = struct.unpack_from('<I', b, 12)[0]; gj = json.loads(b[20:20 + jl]); off = 20 + jl + 8; bin_ = b[off:]
    return gj, bin_

CT = {5126: ('f4', 4), 5121: ('u1', 1), 5125: ('u4', 4), 5123: ('u2', 2)}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def acc(g, bin_, i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; dt, _ = CT[a['componentType']]; n = NC[a['type']]
    arr = np.frombuffer(bin_, dtype=dt, count=a['count'] * n, offset=v['byteOffset'] + a.get('byteOffset', 0)).reshape(a['count'], n)
    if a.get('normalized'): arr = arr.astype('f4') / (255.0 if dt == 'u1' else 65535.0)
    return arr

def qmat(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])

def pose(g, bin_, clip, t):
    nodes = g['nodes']; sk = g['skins'][0]; joints = sk['joints']; ibm = acc(g, bin_, sk['inverseBindMatrices']).reshape(-1, 4, 4)
    tr = {j: np.array(nodes[j].get('translation', [0, 0, 0]), 'f8') for j in joints}; rot = {j: np.array(nodes[j].get('rotation', [0, 0, 0, 1]), 'f8') for j in joints}
    anim = next((a for a in g['animations'] if a['name'] == clip), None)
    if anim:
        for ch in anim['channels']:
            s = anim['samplers'][ch['sampler']]; ti = acc(g, bin_, s['input'])[:, 0]; vo = acc(g, bin_, s['output']); n = ch['target']['node']
            tt = min(max(t, ti[0]), ti[-1]); k = max(0, min(len(ti) - 2, np.searchsorted(ti, tt) - 1)); f = (tt - ti[k]) / max(1e-9, ti[k + 1] - ti[k])
            if ch['target']['path'] == 'rotation':
                a, b = vo[k].astype('f8'), vo[k + 1].astype('f8');
                if np.dot(a, b) < 0: b = -b
                q = a * (1 - f) + b * f; rot[n] = q / np.linalg.norm(q)
            else: tr[n] = (vo[k] * (1 - f) + vo[k + 1] * f).astype('f8')
    parent = {}
    for i, nd in enumerate(nodes):
        for c in nd.get('children', []): parent[c] = i
    W = {}
    def world(j):
        if j in W: return W[j]
        m = np.eye(4); m[:3, :3] = qmat(rot[j]); m[:3, 3] = tr[j]
        W[j] = (world(parent[j]) @ m) if parent.get(j) in tr else m; return W[j]
    return np.stack([world(j) @ ibm[i].T for i, j in enumerate(joints)])  # ibm stored column-major -> transpose

def render(g, bin_, clip, t, size=320, yaw=0.0, cam=(0.6, 2.75)):
    M = pose(g, bin_, clip, t); verts, cols, nors, tris, unlit = [], [], [], [], []
    base = 0
    for p in g['meshes'][0]['primitives']:
        at = p['attributes']; P = acc(g, bin_, at['POSITION']).astype('f8'); N = acc(g, bin_, at['NORMAL']).astype('f8'); C = acc(g, bin_, at['COLOR_0'])[:, :3]
        J = acc(g, bin_, at['JOINTS_0']).astype(int); Wt = acc(g, bin_, at['WEIGHTS_0']).astype('f8'); I = acc(g, bin_, p['indices']).reshape(-1, 3).astype(int)
        Ph = np.concatenate([P, np.ones((len(P), 1))], 1); out = np.zeros_like(P); on = np.zeros_like(N)
        for k in range(4):
            m = M[J[:, k]]; out += Wt[:, k:k+1] * np.einsum('nij,nj->ni', m, Ph)[:, :3]; on += Wt[:, k:k+1] * np.einsum('nij,nj->ni', m[:, :3, :3], N)
        verts.append(out); nors.append(on); cols.append(C); tris.append(I + base); base += len(P)
        unlit.append(np.full(len(P), 'unlit' in json.dumps(g['materials'][p['material']].get('extensions', {}))))
    V = np.concatenate(verts); Nn = np.concatenate(nors); Nn /= np.maximum(1e-9, np.linalg.norm(Nn, axis=1, keepdims=True)); C = np.concatenate(cols); T = np.concatenate(tris); U = np.concatenate(unlit)
    cy, dist = cam; cs, sn = math.cos(yaw), math.sin(yaw)
    Rm = np.array([[cs, 0, sn], [0, 1, 0], [-sn, 0, cs]]); V = V @ Rm.T; Nn = Nn @ Rm.T
    fov = math.radians(30); f = 1 / math.tan(fov / 2)
    X = V[:, 0] / (dist - V[:, 2]) * f; Y = (V[:, 1] - cy) / (dist - V[:, 2]) * f; Z = dist - V[:, 2]
    sx = (X * 0.5 + 0.5) * size; sy = (0.5 - Y * 0.5) * size
    L1 = np.array([-0.4, 0.7, 0.9]); L1 /= np.linalg.norm(L1); L2 = np.array([0.8, 0.1, 0.5]); L2 /= np.linalg.norm(L2)
    lit = 0.5 + 0.55 * np.clip(Nn @ L1, 0, 1) + 0.2 * np.clip(Nn @ L2, 0, 1) + 0.12 * (Nn[:, 1] * 0.5 + 0.5)
    shade = np.where(U[:, None], C, np.clip(C * lit[:, None], 0, 1)); img = np.zeros((size, size, 4), 'f4'); zb = np.full((size, size), 1e9)
    for a, b, c in T:
        x0, x1, x2 = sx[a], sx[b], sx[c]; y0, y1, y2 = sy[a], sy[b], sy[c]
        d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(d) < 1e-9: continue
        xa, xb = int(max(0, math.floor(min(x0, x1, x2)))), int(min(size - 1, math.ceil(max(x0, x1, x2)))); ya, yb = int(max(0, math.floor(min(y0, y1, y2)))), int(min(size - 1, math.ceil(max(y0, y1, y2))))
        if xb < xa or yb < ya: continue
        gx, gy = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
        w0 = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) / d; w1 = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) / d; w2 = 1 - w0 - w1
        m = (w0 >= -0.001) & (w1 >= -0.001) & (w2 >= -0.001)
        if not m.any(): continue
        z = w0 * Z[a] + w1 * Z[b] + w2 * Z[c]; sub = zb[ya:yb + 1, xa:xb + 1]; upd = m & (z < sub)
        if not upd.any(): continue
        sub[upd] = z[upd]; col = (w0[..., None] * shade[a] + w1[..., None] * shade[b] + w2[..., None] * shade[c])
        img[ya:yb + 1, xa:xb + 1][upd, :3] = col[upd]; img[ya:yb + 1, xa:xb + 1][upd, 3] = 1
    bg = np.array([0.93, 0.92, 0.96]); rgb = img[..., :3] * img[..., 3:] + bg * (1 - img[..., 3:])
    return Image.fromarray((np.clip(rgb, 0, 1) * 255).astype('u1'))

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/pets.png'; clip = sys.argv[2] if len(sys.argv) > 2 else 'idle'; t = float(sys.argv[3]) if len(sys.argv) > 3 else 0.4
    d = os.path.join(os.path.dirname(__file__), '../../public/pets'); ids = sys.argv[4:] or ['babyollie', 'teenollie', 'ollie', 'kitty', 'teenmimi', 'mimi', 'babyfoxy', 'teenfoxy', 'foxy']
    ims = []
    for i in ids:
        g, b = load(os.path.join(d, i + '.glb')); ims.append(render(g, b, clip, t, 300))
    cols = 3 if len(ims) >= 6 else len(ims); rows = math.ceil(len(ims) / cols); sheet = Image.new('RGB', (300 * cols, 300 * rows), 'white')
    for k, im in enumerate(ims): sheet.paste(im, ((k % cols) * 300, (k // cols) * 300))
    sheet.save(out); print('saved', out, sheet.size)
