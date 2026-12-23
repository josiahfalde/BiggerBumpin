// Wrecking Buoy, solo or in teams: every car tows a heavy buoy on a rope. Swing round and the buoy swings wider and faster; land it on a rival for a point, two if it lands hard.
// Only the buoy's own speed counts, so driving into a parked one is nobody's hit. Events: 'sling' {id, to, n, power, x, z}.
(function (g) {
  const TT = g.TT, K = TT.kit, TIME = 90, ROPE = 3.5, R = .8, M = .45, HIT = 8, HARD = 19, GRACE = .9, TUG = .05, TOP = 40, TAIL = 1.25;
  const ROLL = { rail: 99, fric: .55, bounce: .25, slope: .8, wall: .5 };
  const tail = t => ({ x: t.x - Math.cos(t.a) * TAIL * t.r, z: t.z - Math.sin(t.a) * TAIL * t.r });
  function hang(p, t) { const q = tail(t), c = Math.cos(t.a), s = Math.sin(t.a); Object.assign(p, { x: q.x - c * .9, z: q.z - s * .9, y: 0, vx: t.vx, vz: t.vz, vy: 0, was: null, lost: false }); }
  function haul(t, p) { // the rope: slack until it is not, then the buoy goes with the car
    const q = tail(t), dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d <= ROPE) return true; if (d > ROPE + 5) return false;
    const nx = dx / d, nz = dz / d, om = t.om || 0, ax = q.x - t.x, az = q.z - t.z, out = (p.vx - (t.vx + (t.px || 0) - om * az)) * nx + (p.vz - (t.vz + (t.pz || 0) + om * ax)) * nz;
    p.x = q.x + nx * ROPE; p.z = q.z + nz * ROPE; if (out > 0) { p.vx -= nx * out; p.vz -= nz * out; const k = Math.min(out, 6) * TUG; t.vx += nx * k; t.vz += nz * k; } return true;
  }
  function land(w, p, o) {
    const h = TT.touch(o, p.x, p.z, R); if (!h) return; p.x += h.nx * h.depth; p.z += h.nz * h.depth;
    const own = -(p.vx * h.nx + p.vz * h.nz), close = own + h.vx * h.nx + h.vz * h.nz; if (close <= 0) return;
    const J = 1.5 * close / (1 / M + 1 / o.mass), fly = own > HIT ? 1.7 : 1; p.vx += h.nx * J / M; p.vz += h.nz * J / M; o.vx -= h.nx * J / o.mass * fly; o.vz -= h.nz * J / o.mass * fly;
    const m = w.m, t = w.tubs[p.id]; if (own < HIT || o.team === t.team || o.safe > 0 || w.t - m.hit[o.id] < GRACE) return;
    const n = own > HARD ? 2 : 1; m.hit[o.id] = w.t; t.score += n; t.hits++; if (m.goals) m.goals[t.team] += n; o.stun = Math.max(o.stun, .22 + .1 * n); o.lastHit = t.id; o.lastHitT = w.t; TT.twist(o, h.arm, -J * .4);
    w.emit('sling', { id: t.id, to: o.id, n, power: own, x: p.x, z: p.z });
  }
  TT.mode({
    id: 'buoy', name: 'Wrecking Buoy', either: true, openEdge: false, goal: 'Sling your buoy at them', time: TIME, rope: ROPE,
    init(w) { w.m = { buoys: w.tubs.map(t => { const p = { id: t.id, r: R, on: true }; hang(p, t); return p; }), hit: w.tubs.map(() => -9) }; if (w.mode.teams) w.m.goals = [0, 0]; K.clock(w, TIME); },
    step(w, dt) {
      const m = w.m; for (const p of w.flip ? m.buoys : m.buoys.slice().reverse()) {
        const t = w.tubs[p.id]; if (t.state !== 'drive') { p.on = false; continue; } if (!p.on) { p.on = true; hang(p, t); }
        K.roll(w, p, dt, ROLL); if (p.lost || !haul(t, p)) hang(p, t); const v = Math.hypot(p.vx, p.vz); if (v > TOP) { p.vx *= TOP / v; p.vz *= TOP / v; }
        for (const o of w.tubs) if (o !== t && o.state === 'drive' && Math.abs(o.y - p.y) < 1.2) land(w, p, o);
      }
      K.tick(w, dt, t => (m.goals ? m.goals[t.team] : t.score));
    },
    botGoal(w, t, S) { // come up beside a rival, then turn hard away from it so the buoy sweeps through
      const b = t.brain; if (b.sweep > w.t) return b.to; const c = TT.botChase(w, t); if (!c) return null; const o = c.foe, dx = o.x - t.x, dz = o.z - t.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
      if (S.wits < .3) return c; const v = Math.hypot(t.vx, t.vz); if (d < 5.2 && v > 7) { const s = (t.vx * uz - t.vz * ux) > 0 ? 1 : -1; b.sweep = w.t + .55; return b.to = { x: t.x + (uz * s - ux * .8) * 8, z: t.z + (-ux * s - uz * .8) * 8, dash: true, busy: true }; }
      const s = t.id % 2 ? 1 : -1, off = Math.min(3, d * .4); return { x: c.x + uz * s * off, z: c.z - ux * s * off, dash: true };
    },
    hud: (w, t) => t.score
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
