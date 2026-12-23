// No Vacancy: drive about until the bays light up, one or two too few. Whoever is sitting in one at the buzzer stays; the rest are towed. Shove them out while the clock runs. wide: no last-two zoom, as the bay must stay in shot.
// Last car left takes the round; first to 2, three rounds at most, then the longest stays. Events: 'bays' {n}, 'tick' {x, z}, 'buzz' {}, 'towed' {id, x, z}.
(function (g) {
  const TT = g.TT, K = TT.kit, WINS = 2, ROUNDS = 3, HX = 1.9, HZ = 1.45;
  const up = w => w.tubs.filter(t => t.state !== 'out');
  const into = (b, x, z) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.a), s = Math.sin(b.a); return [Math.abs(dx * c + dz * s), Math.abs(dz * c - dx * s)]; };
  function holder(w, b) { let best = -1, bd = 1e9; for (const t of w.tubs) { if (t.state !== 'drive' || t.y > 1.2) continue; const [u, v] = into(b, t.x, t.z), d = Math.hypot(t.x - b.x, t.z - b.z); if (u < HX && v < HZ && d < bd) { bd = d; best = t.id; } } return best; }
  const sawn = (w, c) => (w.arena.lanes || []).some(l => { const dx = l.x2 - l.x1, dz = l.z2 - l.z1, k = TT.clamp(((c.x - l.x1) * dx + (c.z - l.z1) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(c.x - l.x1 - dx * k, c.z - l.z1 - dz * k) < 2; }); // a bay across a saw groove, only when nothing else is free
  function open(w) {
    const m = w.m, n = up(w).length, want = n >= 6 ? n - 2 : n - 1; m.bays = [];
    for (let i = 0; i < want; i++) { let best = null, bs = -1; for (let q = 0; q < 12; q++) { const c = K.spot(w, null, 2.3); if (!c) continue; const s = Math.min(9, ...m.bays.map(b => Math.hypot(b.x - c.x, b.z - c.z))) + Math.min(4, ...up(w).map(t => Math.hypot(t.x - c.x, t.z - c.z))) - (sawn(w, c) ? 20 : 0); if (s > bs) { bs = s; best = c; } } if (best) m.bays.push({ x: best.x, z: best.z, a: w.rnd() < .5 ? 0 : Math.PI / 2, id: -1 }); }
    m.stage++; m.left = m.of = Math.max(5, 7.5 - m.stage * .5); w.emit('bays', { n: m.bays.length });
  }
  function buzz(w) {
    const m = w.m, all = up(w); w.emit('buzz', {}); let stay = m.bays.map(b => holder(w, b)).filter(i => i >= 0);
    if (!stay.length) stay = [all.reduce((a, t) => { const d = q => Math.min(...m.bays.map(b => Math.hypot(b.x - q.x, b.z - q.z))) + (q.state === 'drive' ? 0 : 99); return d(t) < d(a) ? t : a; }).id]; // nobody made it: the closest one stays
    const near = q => Math.min(...m.bays.map(b => Math.hypot(b.x - q.x, b.z - q.z))); all.filter(t => !stay.includes(t.id)).sort((a, b) => near(b) - near(a)).forEach(t => { t.state = 'out'; t.outs++; t.item = null; t.fx = {}; m.out.push(t.id); w.emit('towed', { id: t.id, x: t.x, z: t.z }); });
    m.bays = []; m.left = null; m.wait = 2.2 + w.rnd() * 2;
  }
  TT.mode({
    id: 'bays', name: 'No Vacancy', openEdge: false, teams: false, last: true, wide: true, goal: 'Park before the buzzer', max: WINS, rounds: ROUNDS, bay: { HX, HZ },
    init(w) { w.m = { bays: [], out: [], stage: 0, wait: 2.6 + w.rnd() * 1.5, left: null }; },
    step(w, dt) {
      const m = w.m; if (m.left == null) {
        const left = up(w); if (left.length <= 1) {
          const win = left[0] || w.tubs[m.out[m.out.length - 1]]; win.wins++; m.out.filter(i => i !== win.id).concat(win.id).forEach((id, i) => { w.tubs[id].stand = (w.tubs[id].stand || 0) + i; });
          if (win.wins >= WINS || w.round >= ROUNDS) TT.endMatch(w, TT.rank(w, t => t.wins * 1000 + (t.stand || 0))); else TT.endRound(w, [win.id]); return;
        }
        if ((m.wait -= dt) <= 0) open(w); return;
      }
      const was = Math.ceil(m.left); m.left = Math.max(0, m.left - dt); for (const b of m.bays) b.id = holder(w, b); if (m.left < 3 && Math.ceil(m.left) !== was && m.left > 0) w.emit('tick', { x: 0, z: 0 }); if (m.left <= 0) buzz(w);
    },
    onOut: (w, t) => t.state !== 'out',
    botGoal(w, t, S) {
      const m = w.m; if (!m.bays.length) { const a = w.t * .55 + t.id * 1.7; return { x: Math.cos(a) * 8, z: Math.sin(a) * 6 }; }
      const mine = m.bays.find(b => b.id === t.id); if (mine) return { x: mine.x, z: mine.z, slow: true, busy: true };
      let best = null, bd = 1e9; for (const b of m.bays) { const go = TT.nav.driveDist(w, t, b.x, b.z), first = w.tubs.filter(o => o !== t && o.state === 'drive' && Math.hypot(o.x - b.x, o.z - b.z) < go - 1).length, d = go + (b.id >= 0 ? 5 + 5 * S.wits : 0) + first * 3 * S.wits; if (d < bd) { bd = d; best = b; } }
      if (best.id >= 0) { const o = w.tubs[best.id], d = Math.hypot(o.x - t.x, o.z - t.z); if (S.wits > .5 && m.left > .9 + d / 16 && d < 9) return { x: best.x + (t.x - best.x) / d * 6, z: best.z + (t.z - best.z) / d * 6, slow: true, busy: true }; // hang back, then hit them as the clock runs out
        return { x: o.x, z: o.z, ram: true, busy: true, foe: o }; } return { x: best.x, z: best.z, busy: true, dash: true, slow: Math.hypot(t.x - best.x, t.z - best.z) < 5 };
    },
    hud: (w, t) => t.wins
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
