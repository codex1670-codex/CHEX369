"""End-to-end browser test of the real <OwlCompanion/> (dev harness).  npm run dev, then:  python3 scripts/owl/dock-test.py [http://127.0.0.1:5173]
Checks: lands clear of the nav rail / bar, exactly ONE WebGL context, speech/mic/AI events drive the owl, tap opens the assistant, no console errors.
Screenshots go to /tmp/owl-shots."""
import asyncio, json, sys, os
from playwright.async_api import async_playwright
BASE = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:5199')
os.makedirs('/tmp/owl-shots', exist_ok=True)
ARGS=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-precise-memory-info']
INIT="""
window.__ctx=0; const g=HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext=function(t,...a){ if(/webgl/.test(t)) window.__ctx++; return g.call(this,t,...a) };
"""
async def run(pg, name, vw, vh):
    errs=[]; pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    await pg.goto(BASE + '/owl-dock-lab.html?owlperf=1')
    await pg.wait_for_function('window.__owl && window.__owl.present', timeout=30000)
    await pg.wait_for_timeout(3600)   # flight (1.75s) + land clip
    st = await pg.evaluate("({state:__owl.state, away:__owl.away, flying:__owl.flying, mode:document.querySelector('.owl-dock').dataset.mode})")
    await pg.screenshot(path=f'/tmp/owl-shots/dock_{name}_landed.png')
    r = await pg.evaluate("""()=>{const d=document.querySelector('.owl-dock').getBoundingClientRect(); const rail=document.querySelector('.nav-rail').getBoundingClientRect(); const bar=document.querySelector('.nav-bar-mobile').getBoundingClientRect();
       return {dock:[d.left,d.top,d.right,d.bottom].map(Math.round), rail:[rail.left,rail.top,rail.right,rail.bottom].map(Math.round), bar:[bar.left,bar.top,bar.right,bar.bottom].map(Math.round), ctx:window.__ctx}}""")
    print(name, 'landed:', st, r)
    await pg.click('#n1'); await pg.wait_for_selector('.owl-bubble', timeout=5000); await pg.wait_for_timeout(700)
    await pg.screenshot(path=f'/tmp/owl-shots/dock_{name}_bubble.png')
    # real-speech sync: start → beak/speak state, boundary pulse, end → idle
    await pg.evaluate("window.dispatchEvent(new CustomEvent('chex:speech',{detail:{phase:'start',text:'hi'}}))"); await pg.wait_for_timeout(500)
    sp = await pg.evaluate("({state:__owl.state, talking:__owl.eng?.talking, speaking:__owl.speaking})")
    await pg.evaluate("window.dispatchEvent(new CustomEvent('chex:speech',{detail:{phase:'end',text:'hi'}}))"); await pg.wait_for_timeout(900)
    sp2 = await pg.evaluate("({state:__owl.state, talking:__owl.eng?.talking})")
    await pg.evaluate("window.dispatchEvent(new CustomEvent('chex:mic',{detail:{on:true}}))"); await pg.wait_for_timeout(400)
    mic = await pg.evaluate("__owl.state"); await pg.evaluate("window.dispatchEvent(new CustomEvent('chex:mic',{detail:{on:false}}))")
    await pg.wait_for_timeout(1200)
    await pg.evaluate("window.dispatchEvent(new CustomEvent('chex:ai-state',{detail:{phase:'thinking'}}))"); await pg.wait_for_timeout(300); th = await pg.evaluate("__owl.state")
    await pg.evaluate("window.dispatchEvent(new CustomEvent('chex:ai-state',{detail:{phase:'answering'}}))"); await pg.wait_for_timeout(300); ex = await pg.evaluate("__owl.state")
    await pg.evaluate("window.dispatchEvent(new CustomEvent('chex:ai-state',{detail:{phase:'idle'}}))")
    print(name, 'speech start:', sp, 'end:', sp2, '| mic on ->', mic, '| thinking ->', th, '| answering ->', ex)
    # tap the owl -> mini assistant
    await pg.locator('.owl-hit').click(); await pg.wait_for_selector('.owl-panel', timeout=8000); await pg.wait_for_timeout(600)
    await pg.screenshot(path=f'/tmp/owl-shots/dock_{name}_panel.png')
    pr = await pg.evaluate("""()=>{const p=document.querySelector('.owl-panel').getBoundingClientRect(); return [p.left,p.top,p.right,p.bottom].map(Math.round)}""")
    print(name,'panel rect',pr,'viewport',vw,vh)
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
    print(name,'webgl contexts created:', await pg.evaluate('window.__ctx'), '| errors:', errs[:5])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        for name,vw,vh,dsf,touch in [('desktop',1280,800,1,False),('phone',390,800,2,True)]:
            ctx = await b.new_context(viewport={'width':vw,'height':vh}, device_scale_factor=dsf, has_touch=touch, is_mobile=touch)
            await ctx.add_init_script(INIT); pg = await ctx.new_page()
            await run(pg, name, vw, vh); await ctx.close()
        await b.close()
asyncio.run(main())
