# Plays all five Season cups in the browser, by keyboard, through every result to the last trophy. PORT=8867 python test/season_play.py [cup,cup]   (the whole Season takes two minutes; give it cups to split it)
import subprocess, os, sys, time
from playwright.sync_api import sync_playwright
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PT=os.environ.get('PORT','8867'); errs=[]; seen=[]; cups=0; want=[int(c)-1 for c in (sys.argv[1] if len(sys.argv)>1 else '1,2,3,4,5').split(',')]
srv=subprocess.Popen(['node','server.js'],cwd=R,env={**os.environ,'PORT':PT},stdout=subprocess.DEVNULL); time.sleep(1.2)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--mute-audio']); g=b.new_page(viewport={'width':1366,'height':768}); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:m.type=='error' and errs.append(m.text))
    g.goto('http://localhost:'+PT); g.wait_for_function('window.TT&&TT.ui'); st=lambda:g.evaluate('TT.ui.state()')
    g.evaluate("()=>{const s=TT.season.state();s.open=5}")
    for c in want:
      g.evaluate("TT.ui.go('season')"); time.sleep(.3); g.locator('.cup').nth(c).click(); g.wait_for_function("TT.ui.state().screen=='play'",timeout=6000)
      while True:
        time.sleep(.3); seen.append(g.evaluate('TT.game.w.mode.id')); me=g.evaluate("TT.game.w.tubs.filter(t=>t.bot==null).length")
        if me!=1: errs.append(f'{seen[-1]}: {me} people driving')
        g.evaluate("async()=>{const w=TT.game.w;w.tubs.forEach(t=>t.bot=t.bot==null?2:t.bot);while(w.phase!=='over'){for(let i=0;i<1200&&w.phase!=='over';i++)TT.step(w,1/120);await new Promise(r=>requestAnimationFrame(r))}}"); g.wait_for_function("TT.ui.state().screen=='results'",timeout=9000); time.sleep(.2)
        print('    ',seen[-1],g.evaluate("(()=>{const w=TT.game.w,m=w.result.map(e=>e.id+':'+e.value);return 'me 0 bot '+w.tubs[0].bot+' | '+m.join(' ')})()")); 
        if g.locator('[data-act=cupend]').count(): g.click('[data-act=cupend]'); break
        g.click('[data-act=nextmatch]'); g.wait_for_function("TT.ui.state().screen=='play'",timeout=6000)
      g.wait_for_function("TT.ui.state().screen=='cup'",timeout=5000); cups+=1; print('ok   cup',c+1,g.locator('.cupend').inner_text().replace('\n',' | '),flush=True)
finally: srv.kill()
print(seen); print('errors',errs); sys.exit(bool(errs or cups!=len(want) or len(set(seen))!=len(seen)))
