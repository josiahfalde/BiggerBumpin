// Pure simulation. No DOM, no three.js. Ground plane is x/z, y is height above the floor.
// Everything pluggable registers itself: TT.arena(def), TT.mode(def), TT.item(def).
(function (g) {
  const TT = g.TT = g.TT || {};
  TT.arenas = {}; TT.modes = {}; TT.items = {};
  TT.arena = d => (TT.arenas[d.id] = d);
  TT.mode = d => (TT.modes[d.id] = d);
  TT.item = d => (TT.items[d.id] = d);

  // An arena may limit itself with only:[mode ids]; a mode may limit itself with arenas:[ids]. Menus and tests ask here.
  TT.fits = (m, a) => (!m.arenas || m.arenas.includes(a.id)) && (!a.only || a.only.includes(m.id) || !!m.ice); // ice: the mode also plays on the rink

  const CELL = TT.CELL = 2;                 // deck hatch size
  const P = TT.PHYS = {
    accel: 37, boostAccel: 72, drag: 1.7, grip: 9, turn: 11, swing: 11, slap: 1.8, whack: 1.7, gravity: 26, maxSpeed: 30, // swing: fastest turn, radians a second; slap, whack: how much harder than its real speed a swing hits a puck or ball, and another car
    lead: 1.35, whip: 75, settle: 53, tow: .8, flare: 1.1,  // front-wheel steering. lead: how far the wheel turns ahead of the body; whip, settle: how fast a swing builds and dies away; tow and flare: how far behind (slow) or ahead (fast) of the middle the car pivots
    bounce: 0.85, kick: 3.2, boostKick: 0.55, wallBounce: 0.8,
    boostDrain: 0.75, boostFill: 0.22, stunPer: 0.035, stunMax: 0.7, outDepth: -9, respawn: 1.6
  };
  const clamp = TT.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const angDiff = TT.angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // opts: { arena, mode, seats:[{name,driver,tub,bot:null|0|1|2,team}], seed, items:true, length }
  TT.createWorld = function (opts) {
    const arena = TT.arenas[opts.arena]; let mode = TT.modes[opts.mode];
    if (!arena || !mode) throw new Error('unknown arena or mode: ' + opts.arena + '/' + opts.mode);
    if (mode.either) mode = Object.assign({}, mode, { teams: !!opts.teams }); // played solo or in teams, as the match asks
    const w = {
      arena, mode, opts, t: 0, phase: 'count', phaseT: 3, round: 1, clock: 0,
      rnd: rng(opts.seed || 1), events: [], tubs: [], cells: new Map(), walls: [], props: [], pads: [],
      a: {}, m: {}, result: null, nextId: 1
    };
    w.emit = (t, d) => w.events.push(Object.assign({ t }, d));
    w.cellAt = (x, z) => w.cells.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
    w.floorAt = (x, z) => {
      const c = w.cellAt(x, z);
      if (!c || c.state === 'gone') return null;
      return arena.floor ? arena.floor(w, x, z, c) : FLAT;
    };
    w.addProp = p => { p.id = w.nextId++; p.age = 0; w.props.push(p); return p; };
    w.live = () => w.tubs.filter(t => t.state === 'drive' || t.state === 'fall' || t.state === 'wait');
    opts.seats.forEach((s, i) => w.tubs.push({
      id: i, name: s.name, driver: s.driver || 0, paint: s.tub || null, bot: s.bot == null ? null : s.bot,
      team: mode.teams ? (s.team == null ? i % 2 : s.team) : i,
      x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, a: 0, r: 1, mass: 1, boost: 1, boosting: false, stun: 0,
      state: 'drive', wait: 0, safe: 0, item: null, fx: {}, score: 0, wins: 0, hits: 0, outs: 0, lastHit: -1, lastHitT: -99,
      input: { x: 0, z: 0, boost: false, item: false }, itemHeld: false, brain: {}
    }));
    startRound(w);
    return w;
  };
  const FLAT = { h: 0, vx: 0, vz: 0, gx: 0, gz: 0, slip: 0 };
  TT.FLAT = FLAT;

  function startRound(w) {
    w.cells.clear(); w.props.length = 0; w.a = {}; w.m = {}; w.clock = 0;
    const R = w.arena.size;
    for (let i = -R; i < R; i++) for (let k = -R; k < R; k++) {
      const x = (i + .5) * CELL, z = (k + .5) * CELL;
      if (w.arena.has(x, z)) w.cells.set(i + ',' + k, { i, k, x, z, state: 'ok', t: 0, owner: -1 });
    }
    w.walls = (w.arena.walls ? w.arena.walls(!!w.mode.openEdge) : []).map(s => Object.assign({ bounce: P.wallBounce, r: .3 }, s));
    if (w.arena.init) w.arena.init(w);
    // Free-for-alls draw starting spots afresh each round, so no seat keeps the best one. Teams keep their side.
    const spots = w.tubs.map((_, i) => i); if (!w.mode.teams) for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(w.rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    w.tubs.forEach((t, i) => { t.score = 0; place(w, t, spots[i]); t.boost = 1; t.item = null; t.fx = {}; t.safe = 0; });
    if (w.mode.init) w.mode.init(w);
    w.emit('round', { n: w.round });
  }
  function place(w, t, i) {
    const s = w.arena.spawn(i == null ? t.id : i, w.tubs.length, w.mode.teams ? t.team : null); // in solo games every car is its own team, which says nothing about sides
    let { x, z } = s;
    if (!w.floorAt(x, z)) { // hatch is gone: nearest to centre that still exists, with nobody on it
      let best = null, bd = 1e9;
      for (const c of w.cells.values()) if (c.state === 'ok') { let d = c.x * c.x + c.z * c.z; for (const o of w.tubs) if (o !== t && o.state === 'drive' && Math.hypot(o.x - c.x, o.z - c.z) < 3) d += 1e4; if (d < bd) { bd = d; best = c; } }
      if (best) { x = best.x; z = best.z; }
    }
    for (let n = 0; n < 6; n++) for (const q of w.walls) { // never start a car astride a wall
      const dx = q.x2 - q.x1, dz = q.z2 - q.z1, L = dx * dx + dz * dz, u = L ? clamp(((x - q.x1) * dx + (z - q.z1) * dz) / L, 0, 1) : 0, ex = x - q.x1 - dx * u, ez = z - q.z1 - dz * u, d = Math.hypot(ex, ez), need = 1.75 + q.r;
      if (d < need) { const nx = d > .01 ? ex / d : 0, nz = d > .01 ? ez / d : 1; if (w.floorAt(x + nx * (need - d), z + nz * (need - d))) { x += nx * (need - d); z += nz * (need - d); } }
    }
    Object.assign(t, { x, z, y: 0, vx: 0, vz: 0, vy: 0, a: s.a == null ? Math.atan2(-z, -x) : s.a, state: 'drive', stun: 0, spin: 0, om: 0, yaw: 0, px: 0, pz: 0, safe: 1.5, lastHit: -1 });
    t.brain = {};
  }
  TT.place = place;
  // Coming back mid-game: the starting spot on your side with the most room around it, so nobody lands on top of anyone.
  function clearest(w, t) {
    const n = w.tubs.length, T = w.mode.teams; let best = t.id, bd = -1;
    for (let k = 0; k < n; k++) {
      const i = (t.id + k) % n; if (T && w.tubs[i].team !== t.team) continue;
      const s = w.arena.spawn(i, n, T ? t.team : null); let d = w.floorAt(s.x, s.z) ? 99 : .5; if (d > 1) for (const o of w.tubs) if (o !== t && o.state === 'drive') d = Math.min(d, Math.hypot(o.x - s.x, o.z - s.z));
      if (d > bd + .01) { bd = d; best = i; }
    }
    return best;
  }

  TT.step = function (w, dt) {
    w.t += dt;
    if (w.phase === 'over') return;
    if (w.phase === 'count') { w.phaseT -= dt; if (w.phaseT <= 0) { w.phase = 'play'; w.emit('go', {}); } else if (w.arena.step) w.arena.step(w, dt, true); return; }
    if (w.phase === 'roundEnd') { w.phaseT -= dt; if (w.phaseT <= 0) { w.round++; w.phase = 'count'; w.phaseT = 3; startRound(w); return; } }
    w.clock += dt;
    if (w.arena.step) w.arena.step(w, dt, false);
    for (const c of w.cells.values()) if (c.state === 'shake') { c.t -= dt; if (c.t <= 0) { c.state = 'gone'; w.emit('drop', { i: c.i, k: c.k, x: c.x, z: c.z }); } }
    if (w.phase === 'play' && w.mode.step) w.mode.step(w, dt);
    if (TT.itemStep) TT.itemStep(w, dt);
    // Go through the cars forwards one step and backwards the next, so no seat number is favoured.
    const flip = w.flip = !w.flip, order = flip ? w.tubs : w.tubs.slice().reverse();
    for (const t of order) {
      if (t.bot != null && t.state === 'drive' && TT.bot) TT.bot(w, t, dt);
      moveTub(w, t, dt);
    }
    for (let i = 0; i < w.tubs.length; i++) for (let j = i + 1; j < w.tubs.length; j++) bump(w, order[i], order[j]);
    for (const p of w.props) { p.age += dt; if (p.step) p.step(w, p, dt); }
    w.props = w.props.filter(p => !p.dead);
  };

  function moveTub(w, t, dt) {
    if (t.state === 'out') return;
    if (t.state === 'wait') { t.wait -= dt; if (t.wait <= 0) { place(w, t, clearest(w, t)); w.emit('back', { id: t.id }); } return; }
    for (const k in t.fx) { t.fx[k] -= dt; if (t.fx[k] <= 0) delete t.fx[k]; }
    t.safe = Math.max(0, t.safe - dt); t.stun = Math.max(0, t.stun - dt);
    const n = t.input, mag = Math.min(1, Math.hypot(n.x, n.z));
    const f = w.floorAt(t.x, t.z), floating = t.fx.float > 0;
    const grounded = t.y <= 0.02 && (f || floating) && t.state === 'drive';
    // The wheel is at the front: it pulls the nose round first and the body follows, so a parked car drags its tail and a fast one throws it wide.
    let want = 0, ahead = 0, bite = 0; const a0 = t.a; t.px = t.pz = 0;
    if (grounded) {
      const fl = f || FLAT, ctl = 1 - .85 * Math.min(1, t.stun * 2);
      bite = ctl * (t.fx.tangle ? .25 : 1); if (mag > .12) { const off = angDiff(t.a, Math.atan2(n.z, n.x)); want = clamp(off * P.turn, -P.swing, P.swing) * bite; ahead = clamp(off, -P.lead, P.lead) * bite; }
      const y = t.yaw || 0, W = (want * y >= 0 && Math.abs(want) > Math.abs(y) ? P.whip : P.settle) * dt; t.yaw = y + clamp(want - y, -W, W); t.a += t.yaw * dt;
      t.boosting = !!n.boost && t.boost > 0 && mag > .12;
      if (t.boosting) t.boost = Math.max(0, t.boost - P.boostDrain * dt);
      else if (!n.boost) t.boost = Math.min(1, t.boost + P.boostFill * dt);
      const cx = Math.cos(t.a), cz = Math.sin(t.a), fx = Math.cos(t.a + ahead), fz = Math.sin(t.a + ahead);
      const acc = (t.boosting ? P.boostAccel : P.accel) * mag * ctl * (t.fx.tangle ? .6 : 1) * (fl.trac == null ? 1 : fl.trac) / (t.puff ? 1 : .5 + .5 * t.mass); // trac: how well wheels bite (ice is low)
      t.vx += (fx * acc + (fl.gx || 0)) * dt; t.vz += (fz * acc + (fl.gz || 0)) * dt;
      // friction acts against motion relative to the floor, sideways grip against skid
      const slip = Math.max(fl.slip || 0, t.fx.soap ? .9 : 0);
      let rx = t.vx - (fl.vx || 0), rz = t.vz - (fl.vz || 0);
      const d = Math.exp(-P.drag * (1 - slip * .7) * dt); rx *= d; rz *= d;
      const side = -rx * cz + rz * cx, g2 = side * (1 - Math.exp(-P.grip * (1 - slip) * ctl * dt));
      rx += cz * g2; rz -= cx * g2;
      t.vx = rx + (fl.vx || 0); t.vz = rz + (fl.vz || 0);
      const piv = (-P.tow + (P.tow + P.flare) * Math.min(1, Math.hypot(rx, rz) / 14)) * t.r, sx = piv * (Math.cos(a0) - cx), sz = piv * (Math.sin(a0) - cz); t.x += sx; t.z += sz; t.px = sx / dt; t.pz = sz / dt;
      if (t.vy <= 0) { if (t.vy < -5) w.emit('land', { id: t.id, x: t.x, z: t.z }); t.y = 0; t.vy = 0; }
    } else {
      t.yaw = (t.yaw || 0) * Math.exp(-3 * dt); t.a += t.yaw * dt; t.boosting = false; t.vy -= P.gravity * dt;
      if (t.y <= 0 && !f && !floating && t.state === 'drive') { t.state = 'fall'; w.emit('fall', { id: t.id, by: w.t - t.lastHitT < 4 ? t.lastHit : -1, x: t.x, z: t.z }); }
    }
    t.spin = (t.spin || 0) * Math.exp(-7 * dt); t.a += t.spin * dt; t.om = t.yaw + t.spin;
    const v = Math.hypot(t.vx, t.vz), cap = P.maxSpeed * (t.fx.launched ? 1.6 : 1);
    if (v > cap) { t.vx *= cap / v; t.vz *= cap / v; }
    t.x += t.vx * dt; t.z += t.vz * dt; t.y += t.vy * dt;
    if (t.state === 'drive' && t.y < 0 && w.floorAt(t.x, t.z)) t.y = 0;
    if (t.state === 'drive') for (const s of w.walls) hitWall(w, t, s);
    t.ox = t.x; t.oz = t.z; // where the walls last left this car
    if (t.y < P.outDepth) {
      t.outs++; t.item = null; t.fx = {}; w.emit('splash', { id: t.id, x: t.x, z: t.z });
      const by = w.t - t.lastHitT < 5 ? t.lastHit : -1;
      const again = w.mode.onOut ? w.mode.onOut(w, t, by) : true;
      if (again === false) t.state = 'out'; else { t.state = 'wait'; t.wait = P.respawn; }
    }
    if (n.item && !t.itemHeld && t.item && t.state === 'drive' && w.phase === 'play') { const it = TT.items[t.item]; t.item = null; w.emit('use', { id: t.id, item: it.id, x: t.x, z: t.z }); it.use(w, t); }
    t.itemHeld = n.item;
  }

  // Walls are capsules: {x1,z1,x2,z2,r,bounce, vx?,vz? (moving wall velocity), hop? (height it blocks up to)}
  function hitWall(w, t, s) {
    if (t.y > (s.hop || 1.4)) return;
    const dx = s.x2 - s.x1, dz = s.z2 - s.z1, L = dx * dx + dz * dz; if (t.ox != null && L && !s.vx && !s.vz) crossed(t, s, dx, dz);
    const u = L ? clamp(((t.x - s.x1) * dx + (t.z - s.z1) * dz) / L, 0, 1) : 0;
    let nx = t.x - (s.x1 + dx * u), nz = t.z - (s.z1 + dz * u), d = Math.hypot(nx, nz); if (d >= REACH * t.r + s.r) return;
    const need = HR * t.r + s.r, q = closest(core(t), L ? [[s.x1, s.z1], [s.x2, s.z2]] : [[s.x1, s.z1]]);
    const cut = inside(t, s.x1 + dx * u, s.z1 + dz * u) || (q[1] - q[3]) * nx + (q[2] - q[4]) * nz < 0; if (q[0] >= need && !cut) return; // cut: the wall runs through the car, or a corner is through it, so push from its centre
    if (cut || q[0] < 1e-6) { if (d < 1e-6) { nx = 1; nz = 0; d = 1; } nx /= d; nz /= d; d = 0; } else { d = q[0]; nx = (q[1] - q[3]) / d; nz = (q[2] - q[4]) / d; }
    t.x += nx * (need - d); t.z += nz * (need - d);
    const vn = (t.vx - (s.vx || 0)) * nx + (t.vz - (s.vz || 0)) * nz;
    if (vn < 0) {
      t.vx -= (1 + s.bounce) * vn * nx; t.vz -= (1 + s.bounce) * vn * nz;
      if (vn < -3) twist(t, (q[1] - t.x) * nz - (q[2] - t.z) * nx, -vn * t.mass * .12);
      if (vn < -5) { w.emit('wall', { id: t.id, power: -vn, x: t.x - nx * t.r, z: t.z - nz * t.r }); if (s.onHit) s.onHit(w, t, -vn); }
    }
  }
  // A car shoved right over the middle of a fixed wall by another car is put back on the side it came from, still moving into the wall so that it bounces.
  function crossed(t, s, dx, dz) {
    const mx = t.x - t.ox, mz = t.z - t.oz, den = mx * dz - mz * dx; if (Math.abs(den) < 1e-9 || mx * mx + mz * mz > 9) return;
    const k = ((s.x1 - t.ox) * dz - (s.z1 - t.oz) * dx) / den, u = ((s.x1 - t.ox) * mz - (s.z1 - t.oz) * mx) / den; if (k >= 0 && k <= 1 && u >= -.02 && u <= 1.02) { t.x = t.ox; t.z = t.oz; }
  }
  // ---------- car shape: a rounded box, longer than it is wide, so the nose and tail can be swung into things ----------
  const HX = .95, HZ = .5, HR = .45, REACH = HR + Math.hypot(HX, HZ), SPIN = .5; // core half length and width, rim radius, farthest point, resistance to being spun
  function core(t) { const k = t.r, c = Math.cos(t.a), s = Math.sin(t.a); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [t.x + (c * u * HX - s * v * HZ) * k, t.z + (s * u * HX + c * v * HZ) * k]); }
  // Closest points between two outlines (1 point, 2 for a wall, 4 for a car). Near ties are averaged, so a flat-on hit lands in the middle.
  function closest(A, B) {
    const c = []; let m = 1e9;
    const side = (P1, Q1, flip) => {
      const n = Q1.length === 2 ? 1 : Q1.length; if (!P1.length) return;
      for (const p of P1) for (let i = 0; i < n; i++) {
        const u = Q1[i], v = Q1[(i + 1) % Q1.length], dx = v[0] - u[0], dz = v[1] - u[1], L = dx * dx + dz * dz, k = L ? clamp(((p[0] - u[0]) * dx + (p[1] - u[1]) * dz) / L, 0, 1) : 0;
        const x = u[0] + dx * k, z = u[1] + dz * k, d = Math.hypot(p[0] - x, p[1] - z); if (d < m) m = d; if (d < m + .06) c.push(flip ? [d, x, z, p[0], p[1]] : [d, p[0], p[1], x, z]);
      }
    };
    side(A, B, false); if (B.length > 1 || A.length > 1) side(B, A, true);
    const o = [m, 0, 0, 0, 0]; let n = 0; for (const q of c) if (q[0] < m + .06) { n++; for (let i = 1; i < 5; i++) o[i] += q[i]; } for (let i = 1; i < 5; i++) o[i] /= n;
    // The averaged points are not exactly m apart: put them there, so callers dividing by m always get a direction of length 1.
    const ex = o[1] - o[3], ez = o[2] - o[4], e = Math.hypot(ex, ez); if (m < 1e-6 || e < 1e-6) o[0] = 0; else { o[3] = o[1] - ex / e * m; o[4] = o[2] - ez / e * m; } return o;
  }
  const inside = (t, x, z) => { const c = Math.cos(t.a), s = Math.sin(t.a), dx = x - t.x, dz = z - t.z; return Math.abs(dx * c + dz * s) < HX * t.r && Math.abs(-dx * s + dz * c) < HZ * t.r; };
  // Car against a round thing (puck, ball, crate). Returns null or {nx, nz (away from the car), depth, vx, vz (how fast that bit of the car moves), arm}.
  TT.touch = function (t, x, z, r) {
    if (Math.hypot(x - t.x, z - t.z) >= REACH * t.r + r) return null;
    const q = closest(core(t), [[x, z]]), need = HR * t.r + r, inn = inside(t, x, z); if (q[0] >= need && !inn) return null;
    let nx = q[3] - q[1], nz = q[4] - q[2], d = q[0]; if (inn || d < 1e-6) { nx = x - t.x; nz = z - t.z; d = Math.hypot(nx, nz); if (d < 1e-6) { nx = 1; nz = 0; d = 1; } nx /= d; nz /= d; d = 0; } else { nx /= d; nz /= d; }
    const ax = q[1] - t.x, az = q[2] - t.z, om = (t.om || 0) * P.slap; return { nx, nz, depth: need - d, vx: t.vx + (t.px || 0) * P.slap - om * az, vz: t.vz + (t.pz || 0) * P.slap + om * ax, arm: ax * nz - az * nx };
  };
  // Knock a car round by an impulse J along n at a point "arm" off its centre.
  const twist = TT.twist = (t, arm, J) => { t.spin = clamp((t.spin || 0) + arm * J / (SPIN * t.mass), -8, 8); };
  function bump(w, a, b) {
    if (a.state !== 'drive' || b.state !== 'drive' || Math.abs(a.y - b.y) > 1.3) return;
    if (Math.hypot(b.x - a.x, b.z - a.z) >= REACH * (a.r + b.r)) return;
    const A = core(a), B = core(b), q = closest(A, B), need = HR * (a.r + b.r), over = A.some(p => inside(b, p[0], p[1])) || B.some(p => inside(a, p[0], p[1])); let d = q[0];
    if (d >= need && !over) return;
    let nx = q[3] - q[1], nz = q[4] - q[2];
    if (over || d < 1e-6) { nx = b.x - a.x; nz = b.z - a.z; d = Math.hypot(nx, nz); if (d < 1e-6) { nx = 1; nz = 0; d = 1; } nx /= d; nz /= d; d = 0; } else { nx /= d; nz /= d; }
    const im = 1 / a.mass, jm = 1 / b.mass, push = (need - d) / (im + jm);
    a.x -= nx * push * im; a.z -= nz * push * im; b.x += nx * push * jm; b.z += nz * push * jm;
    const hx = (q[1] + q[3]) / 2, hz = (q[2] + q[4]) / 2, rx = hx - a.x, rz = hz - a.z, sx = hx - b.x, sz = hz - b.z, oa = (a.om || 0) * P.whack, ob = (b.om || 0) * P.whack; // the swing of each car counts in the hit
    const va = (a.vx + (a.px || 0) * P.whack - oa * rz) * nx + (a.vz + (a.pz || 0) * P.whack + oa * rx) * nz, vb = (b.vx + (b.px || 0) * P.whack - ob * sz) * nx + (b.vz + (b.pz || 0) * P.whack + ob * sx) * nz, close = va - vb;
    if (close <= 0) return;
    const dazed = Math.min(close, Math.max(3, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz)); // a swing shoves harder than it dazes, or a scrum would hold someone frozen
    const even = Math.abs(va + vb) < .5, aHits = even ? w.rnd() < .5 : va > -vb, att = aHits ? a : b, vic = aHits ? b : a;
    let J = (1 + P.bounce) * close / (im + jm);
    if (close > 3) J += P.kick * .5;
    if (att.boosting) J *= 1 + P.boostKick;
    const ka = vic === a ? 1.12 : .8, kb = vic === b ? 1.12 : .8; // the one who got hit moves more
    a.vx -= nx * J * im * ka; a.vz -= nz * J * im * ka; b.vx += nx * J * jm * kb; b.vz += nz * J * jm * kb;
    for (const t of [a, b]) { const v = Math.hypot(t.vx, t.vz); if (v > 60) { t.vx *= 60 / v; t.vz *= 60 / v; } }
    if (close > 3) { twist(a, rx * nz - rz * nx, -J * .3 * ka); twist(b, sx * nz - sz * nx, J * .3 * kb); }
    if (close > 3) {
      vic.stun = Math.max(vic.stun, Math.min(P.stunMax, dazed * P.stunPer));
      if (w.t - (att.lastHitOut || -9) > .15) att.hits++;
      att.lastHitOut = w.t;
      vic.lastHit = att.id; vic.lastHitT = w.t;
      const ev = { a: att.id, b: vic.id, power: close, x: a.x + nx * a.r, z: a.z + nz * a.r };
      if (TT.itemHit) TT.itemHit(w, att, vic, close, aHits ? nx : -nx, aHits ? nz : -nz);
      if (w.phase === 'play' && w.mode.onHit) w.mode.onHit(w, att, vic, close);
      w.emit('hit', ev);
    }
  }

  // Modes call these to finish.
  TT.endRound = (w, winners) => { if (w.phase !== 'play') return; w.phase = 'roundEnd'; w.phaseT = 3; w.emit('roundEnd', { winners }); };
  TT.endMatch = (w, ranking) => { if (w.phase === 'over') return; w.phase = 'over'; w.result = ranking; w.emit('over', { ranking }); };
  // ids sorted best first, by any numeric key
  TT.rank = (w, key) => w.tubs.slice().sort((a, b) => key(b) - key(a)).map(t => ({ id: t.id, team: t.team, value: key(t) }));
})(typeof globalThis !== 'undefined' ? globalThis : this);
