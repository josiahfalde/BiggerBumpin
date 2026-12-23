// The two announcers. They chat while a match is on, and break off when something happens. The words and voices are made by tools/voices.py; TT.LINES says which recording belongs to which moment.
// One exchange at a time. A big moment (rank 3) cuts in after the line being spoken; rank 2 and 1 only speak into a gap. Every set is played right through before any of it comes round again, across matches and restarts.
(function () {
  const TT = window.TT, L = TT.LINES || {}, A = () => TT.audio, G = TT.game; let left = {}, off = false, cur = null, next = null, quiet = 0, two = false, late = false, w0 = null, chat = 7, wait = 0, react = 0;
  try { left = JSON.parse(localStorage.getItem('tt.talk') || '{}') || {}; off = localStorage.getItem('tt.talk.off') === '1'; } catch (e) { left = {}; }
  const GAP = { 1: 3.5, 2: 1, 3: 0 }, FRESH = { 1: .3, 2: .8, 3: 3 }, log = [];
  function draw(k) { // the next unheard exchange of a set, in a shuffled order
    const n = L[k] ? L[k].length : 0; if (!n) return null; let b = Array.isArray(left[k]) ? left[k].filter(i => i < n) : []; const last = left['=' + k];
    if (!b.length) { b = L[k].map((_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [b[i], b[j]] = [b[j], b[i]]; } if (n > 1 && b[n - 1] === last) b.unshift(b.pop()); }
    const i = b.pop(); left[k] = b; left['=' + k] = i; try { localStorage.setItem('tt.talk', JSON.stringify(left)); } catch (e) { /* private window */ } return L[k][i];
  }
  function line() { // the next line of the exchange under way, or the end of it
    const c = cur; if (!c) return; if (next && next.rank > c.rank || c.i >= c.ids.length) { cur = null; quiet = 0; A().hush(false); return; }
    const id = c.ids[c.i++]; log.push([c.k, id]); if (log.length > 200) log.shift(); A().speak(id).then(ok => { if (cur !== c) return; if (!ok) { cur = null; A().hush(false); return; } setTimeout(() => { if (cur === c) line(); }, 130); });
  }
  function start(k, rank) { const ids = draw(k); if (!ids) return; cur = { k, rank, ids, i: 0 }; A().hush(true); line(); }
  function say(k, rank) { if (off || !L[k] || (next && next.rank > rank)) return; if (!cur && quiet >= GAP[rank]) { next = null; start(k, rank); } else if (rank > 1) next = { k, rank, t: FRESH[rank] }; }
  function stop() { cur = next = null; quiet = 0; A().hush(false); A().shut(); }
  const T = TT.talk = {
    say, stop, log, busy: () => !!cur, get off() { return off; },
    toggle() { off = !off; try { localStorage.setItem('tt.talk.off', off ? '1' : '0'); } catch (e) { /* private window */ } if (off) stop(); },
    begin(w) { stop(); w0 = w; two = late = false; chat = 7; quiet = 9; wait = react = 0; if (!off) start(Math.random() < .35 || !L[w.mode.id] ? 'start' : w.mode.id, 1); },
    event(e, w) {
      if (w !== w0) return; const n = w.tubs.length;
      switch (e.t) {
        case 'goal': say(e.own ? 'own_goal' : w.mode.id === 'flag' ? 'capture' : 'goal', 3); break;
        case 'strike': say('strike', 2); break; case 'wreck': say('wrecked', 2); break; case 'boom': say('boom', 3); break;
        case 'puff': if (e.from >= 0 && Math.random() < .5) say('puff', 2); break; case 'rust': say('rusty', 2); break; case 'sawHit': say('saw', 1); break;
        case 'towed': say('towed', 2); break; case 'sling': if (e.n > 1) say('sling', 1); break; case 'fall': case 'splash': say('fall', 1); break;
        case 'hit': if (e.power > (n > 4 ? 17 : 14) && w.clock > react) { const k = T.log.length; say('hit', 1); if (T.log.length > k) react = w.clock + 11; } break;
        case 'sudden': say('sudden', 3); break; case 'roundEnd': say('round', 3); break;
        case 'over': next = null; if (cur) { cur = null; A().shut(); } quiet = 9; say('end', 3); break;
      }
    },
    step(dt, w) { // called every frame of a live match
      if (off || w !== w0) return; if (next && (next.t -= dt) <= 0) next = null; if (cur) return; quiet += dt; if (next && quiet >= .12) { const q = next; next = null; start(q.k, q.rank); return; }
      if (w.phase !== 'play') return;
      if (!late && w.mode.time && w.m && w.m.left < 11 && w.m.left > 6) { late = true; say('late', 3); return; }
      if (w.mode.last || w.mode.lives) { const up = w.tubs.filter(t => t.state !== 'out').length; if (up > 2) two = false; else if (up === 2 && !two) { two = true; if (w.tubs.length > 2) { say('two', 3); return; } } }
      const idle = w.tubs.find(t => t.bot == null && t.state === 'drive' && Math.hypot(t.vx, t.vz) < .5 && !(t.input && (t.input.x || t.input.z))); wait = idle ? wait + dt : 0; if (wait > 9 && quiet > 3) { wait = -40; say('idle', 1); return; }
      if (quiet > chat) { chat = 6 + Math.random() * 6; start('mid', 0); }
    }
  };
})();
