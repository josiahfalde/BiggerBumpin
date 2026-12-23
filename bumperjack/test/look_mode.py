# Pictures of a mode in play between bots, with any page error: PORT=8843 python test/look_mode.py mode:arena:secs[:teams] ...   Shots go to test/shots/lk_<mode>.png
import os,sys,time,subprocess
from playwright.sync_api import sync_playwright
PT=os.environ.get('PORT','8843'); srv=subprocess.Popen(['node','server.js'],env={**os.environ,'PORT':PT},stdout=subprocess.DEVNULL); time.sleep(1.2); bad=[]
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--mute-audio'])
    for a in sys.argv[1:]:
      m,ar,s,*t=a.split(':'); g=b.new_page(viewport={'width':1600,'height':900}); er=[]; g.on('pageerror',lambda e:er.append((str(e)+' '+(e.stack or ''))[:400])); g.on('console',lambda c:c.type in('error','warning') and er.append(c.text[:300]))
      g.goto('http://localhost:'+PT); g.wait_for_function('window.TT&&TT.ui'); g.evaluate("([m,a,t])=>localStorage.setItem('tt.pick',JSON.stringify({mode:m,arena:a,teams:t}))",[m,ar,bool(t)]); g.reload(); g.wait_for_function('window.TT&&TT.ui'); time.sleep(.3)
      for k in ('Enter','Enter','Space','Space'): g.keyboard.press(k); time.sleep(.25)
      g.evaluate("s=>{const w=TT.game.w;w.tubs.forEach(t=>t.bot=t.bot==null?1:t.bot);while(w.clock<s&&w.phase!='over')TT.step(w,1/120)}",float(s)); time.sleep(.8); g.screenshot(path=f'test/shots/lk_{m}.png'); print(m,ar,g.evaluate("TT.ui.state().screen+' '+TT.game.w.phase"),er[:2]); bad+=er; g.close()
finally: srv.kill()
sys.exit(bool(bad))
