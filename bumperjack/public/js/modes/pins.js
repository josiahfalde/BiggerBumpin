// Ninepins, solo or in teams: racks of nine stand about the floor. Nose, side or tail, a pin you hit is a point and the gold one in the middle three; pins you send flying knock others down for you.
// All nine down to one car inside FAST seconds is a strike, five more. A cleared rack comes back somewhere else. Events: 'pin' {id, n, x, z}, 'strike' {id, x, z}, 'rack' {x, z}.
(function (g) {
  const TT = g.TT, K = TT.kit, TIME = 90, GAP = 1.25, PR = .38, FAST = 1.2, AGAIN = 2.4, LIE = 1.3, BONUS = 5;
  const live = t => t.state === 'drive';
  function rack(w, r) {
    const m = w.m, far = (c, d, e) => m.racks.every(o => o === r || !o.pins.length || Math.hypot(o.x - c.x, o.z - c.z) > d) && w.tubs.every(t => !live(t) || Math.hypot(t.x - c.x, t.z - c.z) > e);
    const c = K.spot(w, c => far(c, 8, 5.5), 2.7); if (!c || !far(c, 6, 3.6)) { r.t = .4; return; }
    r.x = c.x; r.z = c.z; r.first = -9; r.by = {}; r.pins = []; for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) { const x = c.x + (i - k) * GAP * .71, z = c.z + (i + k) * GAP * .71; if (w.floorAt(x, z)) r.pins.push({ x, z, y: 0, vx: 0, vz: 0, vy: 0, up: true, gold: !i && !k, by: -1, t: 0, a: 0, born: w.t }); }
    r.full = r.pins.length; w.emit('rack', { x: r.x, z: r.z });
  }
  function fell(w, r, p, by, vx, vz) {
    p.up = false; p.by = by; p.vx = vx; p.vz = vz; p.vy = 3.5 + Math.min(5, Math.hypot(vx, vz) * .22); p.a = Math.atan2(vz, vx); p.t = 0;
    const m = w.m, t = w.tubs[by], n = p.gold ? 3 : 1; t.score += n; if (m.goals) m.goals[t.team] += n; w.emit('pin', { id: by, n, x: p.x, z: p.z });
    if (r.first < 0) r.first = w.t; r.by[by] = (r.by[by] || 0) + 1; if (r.by[by] === 9 && w.t - r.first < FAST) { t.score += BONUS; if (m.goals) m.goals[t.team] += BONUS; w.emit('strike', { id: by, x: r.x, z: r.z }); }
  }
  TT.mode({
    id: 'pins', name: 'Ninepins', either: true, openEdge: false, goal: 'Knock down the most pins', time: TIME,
    init(w) { const n = TT.clamp(Math.ceil(w.tubs.length / 2), 2, 4); w.m = { racks: Array.from({ length: n }, () => ({ x: 99, z: 99, pins: [], t: 0 })) }; if (w.mode.teams) w.m.goals = [0, 0]; for (const r of w.m.racks) rack(w, r); K.clock(w, TIME); },
    step(w, dt) {
      const m = w.m; for (const r of m.racks) {
        if (!r.pins.length) { if ((r.t -= dt) <= 0) rack(w, r); continue; }
        for (const p of r.pins) {
          if (p.up) { for (const t of w.flip ? w.tubs : w.tubs.slice().reverse()) { if (!live(t) || t.y > 1.2) continue; const h = TT.touch(t, p.x, p.z, PR); if (!h) continue; const s = Math.max(0, h.vx * h.nx + h.vz * h.nz); fell(w, r, p, t.id, h.vx * .55 + h.nx * (3 + s * .6), h.vz * .55 + h.nz * (3 + s * .6)); break; } continue; }
          p.t += dt; p.vy -= 26 * dt; p.y += p.vy * dt; if (p.y < 0 && w.floorAt(p.x, p.z)) { p.y = 0; p.vy = p.vy < -4 ? -p.vy * .35 : 0; const k = Math.exp(-3 * dt); p.vx *= k; p.vz *= k; } p.x += p.vx * dt; p.z += p.vz * dt;
          if (K.wallDist(w, p.x, p.z) < PR && p.y < 1.4) { p.vx *= -.5; p.vz *= -.5; p.x += p.vx * dt * 2; p.z += p.vz * dt * 2; }
          if (p.t < .5 && p.y < 1.3 && Math.hypot(p.vx, p.vz) > 5) for (const q of r.pins) if (q.up && Math.hypot(q.x - p.x, q.z - p.z) < PR * 1.7) { fell(w, r, q, p.by, p.vx * .75, p.vz * .75); p.vx *= .7; p.vz *= .7; }
        }
        r.pins = r.pins.filter(p => p.up || (p.t < LIE && p.y > -6)); if (!r.pins.length) r.t = AGAIN;
      }
      K.tick(w, dt, t => (m.goals ? m.goals[t.team] : t.score));
    },
    botGoal(w, t, S) { // the fuller and nearer the rack the better; drive on through it
      let best = null, bd = 1e9; for (const r of w.m.racks) { const up = r.pins.filter(p => p.up); if (!up.length) continue; let x = 0, z = 0; for (const p of up) { x += p.x; z += p.z; } x /= up.length; z /= up.length; const p = up.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b)), beat = w.tubs.filter(o => o !== t && live(o) && Math.hypot(o.x - x, o.z - z) < Math.hypot(t.x - x, t.z - z) - 1).length, d = TT.nav.driveDist(w, t, p.x, p.z) - S.wits * (up.length * .9 - beat * 3); if (d < bd) { bd = d; best = p; } }
      if (!best) return null; const dx = best.x - t.x, dz = best.z - t.z, d = Math.hypot(dx, dz) || 1, on = S.wits > .4 && d < 8 && TT.kit.wallDist(w, best.x + dx / d * 2, best.z + dz / d * 2) > 1.2 ? 2 : 0; return { x: best.x + dx / d * on, z: best.z + dz / d * on, dash: true, ram: d < 9 };
    },
    hud: (w, t) => t.score
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
