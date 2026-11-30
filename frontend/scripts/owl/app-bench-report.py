"""Merge app-bench.py JSON files into the before/after table:  python3 scripts/owl/app-bench-report.py out1.json out2.json ..."""
import json, sys
rows = {}; prof = ''
for f in sys.argv[1:]:
    d = json.load(open(f)); prof = d['profile']; rows.update(d['results'])
order = ['original', 'new, owl off', 'new, owl on (idle)', 'new, owl on (active)']
cols = [('usable_ms', 'usable ms'), ('fcp', 'FCP'), ('lcp', 'LCP'), ('js_kb_total', 'JS KB'), ('steady_cpu_pct', 'idle cpu%'), ('steady_longtasks', 'idle LT'), ('scroll_fps', 'scr fps'), ('scroll_p95_ms', 'p95 ms'), ('scroll_dropped_pct', 'drop%'), ('scroll_longtasks', 'scr LT'), ('scroll_cpu_pct', 'scr cpu%'), ('type_p50_ms', 'type p50'), ('type_p95_ms', 'p95'), ('heap_mb', 'heapMB'), ('webgl_contexts', 'GL ctx')]
print(f"=== {prof} (medians) ===\n{'variant':23}" + ''.join(f'{n:>10}' for _, n in cols))
for v in order:
    if v in rows: print(f'{v:23}' + ''.join(f"{str(rows[v].get(k)):>10}" for k, _ in cols))
for v in order[1:]:
    if v in rows: r = rows[v]; print(f"{v}: three.js requested at {r.get('three_at_ms')} ms | OwlEngine {r.get('owl_engine_at_ms')} ms | GLB {r.get('glb_at_ms')} ms | owl state {r.get('owl_state')} | errors {r.get('errors')}")
