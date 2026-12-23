// Puffer: one car swells up big and scores a point a second, and two for every car it bowls over. Hits let the air out and it shrinks; whoever lands the last one swells up next.
// t.puff 0..1 is how big a car is drawn and how wide it is. It keeps its speed: size is a weapon, not a weight. Events: 'puff' {id, from, x, z}, 'leak' {id, by, n, x, z}, 'bowl' {id, to, x, z}.
(function (g) {
  const TT = g.TT, K = TT.kit, TIME = 120, FULL = 10, WIDE = .6, HEAVY = 1.5, SOFT = 6, SEEP = .2, GRACE = .8, BOWL = 15;
  const live = t => t.state === 'drive';
  function swell(w, id, from) { const m = w.m, t = w.tubs[id]; m.big = id; m.air = FULL; m.safe = 1; m.last = -1; t.boost = 1; w.emit('puff', { id, from, x: t.x, z: t.z }); for (const o of w.tubs) if (o !== t && live(o)) { const dx = o.x - t.x, dz = o.z - t.z, d = Math.hypot(dx, dz) || 1; if (d < 5) { o.vx += dx / d * 13; o.vz += dz / d * 13; } } }
  function pass(w, to) { const m = w.m, from = m.big; let o = to >= 0 && to !== from && live(w.tubs[to]) ? w.tubs[to] : null; if (!o) { const l = w.tubs.filter(t => live(t) && t.id !== from); if (!l.length) return; o = l.sort((a, b) => a.score - b.score)[0]; } swell(w, o.id, from); }
  function size(t, want, dt) { const q = t.puff + TT.clamp(want - t.puff, -3 * dt, 3 * dt); t.r += (q - t.puff) * WIDE; t.mass *= (1 + q * HEAVY) / (1 + t.puff * HEAVY); t.puff = q; }
  TT.mode({
    id: 'puffer', name: 'Puffer', teams: false, openEdge: false, goal: 'Be the big one', time: TIME, air: FULL,
    init(w) { w.m = { big: -1, air: 0, wait: 1, safe: 0, last: -1, pt: w.tubs.map(() => 0), bowled: w.tubs.map(() => -9), hit: w.tubs.map(() => -9) }; for (const t of w.tubs) t.puff = 0; K.clock(w, TIME); },
    step(w, dt) {
      const m = w.m; if (m.big < 0) { if ((m.wait -= dt) <= 0) swell(w, Math.floor(w.rnd() * w.tubs.length), -1); }
      else { const t = w.tubs[m.big]; m.safe -= dt; m.air -= SEEP * dt; if (live(t)) { m.pt[t.id] += dt; t.score = Math.floor(m.pt[t.id]); } if (!live(t) || m.air <= 0) pass(w, m.last); }
      for (const t of w.tubs) size(t, t.id === m.big && live(t) ? .45 + .55 * m.air / FULL : 0, dt);
      K.tick(w, dt, t => m.pt[t.id]);
    },
    onHit(w, att, vic, power) {
      const m = w.m, b = w.tubs[m.big]; if (!b || (att !== b && vic !== b)) return; const o = att === b ? vic : att;
      if (att === b && power > BOWL && w.t - m.bowled[o.id] > 3) { m.bowled[o.id] = w.t; m.pt[b.id] += 2; b.score = Math.floor(m.pt[b.id]); w.emit('bowl', { id: b.id, to: o.id, x: o.x, z: o.z }); }
      if (m.safe > 0 || power < SOFT || w.t - m.hit[o.id] < GRACE) return; m.hit[o.id] = w.t;
      const few = 1 + (8 - w.tubs.length) * .22, n = Math.min(2, .35 + (power - SOFT) * .07) * few * (att === b ? .3 : 1); m.air -= n; m.last = o.id; w.emit('leak', { id: b.id, by: o.id, n, x: b.x, z: b.z }); if (m.air <= 0) pass(w, o.id);
    },
    botGoal(w, t, S) {
      const m = w.m, b = w.tubs[m.big]; if (!b) return null;
      if (t === b) { const near = w.tubs.filter(o => o !== t && live(o) && Math.hypot(o.x - t.x, o.z - t.z) < 7); if (S.wits && near.length > (m.air < 4 ? 0 : 2)) return K.flee(w, t, near); return TT.botChase(w, t, S.wits > .5 ? o => near.length < 2 || o === near[0] : null); }
      return live(b) ? TT.botChase(w, t, o => o === b) : null;
    },
    hud: (w, t) => t.score
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
