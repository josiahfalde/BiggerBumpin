# The announcers in live matches in Chrome: how much they talk, that voices really sound, no clipping, pause and the off switch. PORT=8846 python test/talk_play.py [mode:arena ...]
import os,sys,time,subprocess
from playwright.sync_api import sync_playwright
PT=os.environ.get('PORT','8846'); srv=subprocess.Popen(['node','server.js'],env={**os.environ,'PORT':PT},stdout=subprocess.DEVNULL); time.sleep(1.2); bad=[]
def ck(c,m): print(('ok   ' if c else 'FAIL ')+m,flush=True); c or bad.append(m)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome',args=['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--mute-audio','--autoplay-policy=no-user-gesture-required']); g=b.new_page(viewport={'width':1366,'height':768}); er=[]; g.on('pageerror',lambda e:er.append(str(e))); g.on('response',lambda r:r.status>=400 and er.append(r.url))
    for a in sys.argv[1:] or ['hockey:barge']:
      m,ar=a.split(':'); g.goto('http://localhost:'+PT); g.wait_for_function('window.TT&&TT.ui'); g.evaluate("([m,a])=>localStorage.setItem('tt.pick',JSON.stringify({mode:m,arena:a}))",[m,ar]); g.reload(); g.wait_for_function('window.TT&&TT.ui'); time.sleep(.3)
      for k in ('Enter','Enter','Space','Space'): g.keyboard.press(k); time.sleep(.25)
      g.evaluate("()=>{TT.game.w.tubs.forEach(t=>t.bot=t.bot==null?1:t.bot);window.S={n:0,on:0,pk:0,clip:0};window.I=setInterval(()=>{S.n++;S.on+=TT.talk.busy()?1:0;const q=TT.audio._peak();S.pk=Math.max(S.pk,q);S.clip+=q>=.999?1:0},40)}"); time.sleep(19); r=g.evaluate("()=>{clearInterval(I);return {talk:Math.round(100*S.on/S.n),peak:+S.pk.toFixed(2),clip:S.clip,log:TT.talk.log.map(q=>q[0])}}"); print(m,r); ck(15<r['talk']<92 and len(r['log'])>2,f"{m}: they talk {r['talk']}% of the time"); ck(r['clip']==0,f'{m}: nothing clips')
    g.keyboard.press('Escape'); time.sleep(.3); n=g.evaluate("TT.talk.log.length"); time.sleep(3); ck(not g.evaluate("TT.talk.busy()") and g.evaluate("TT.talk.log.length")==n,'silent while paused')
    g.evaluate("TT.ui.go('settings')"); time.sleep(.3); g.click('[data-act=talk]'); ck(g.locator('[data-act=talk]').inner_text()=='Announcers off' and g.evaluate('TT.talk.off'),'the switch in Settings works'); g.screenshot(path='test/shots/talk_settings.png'); g.click('[data-act=talk]'); ck(not g.evaluate('TT.talk.off'),'and back on'); ck(not er,'no page errors '+str(er[:2]))
finally: srv.kill()
sys.exit(bool(bad))
