// Plays every mode on every arena with odd human players mixed in among bots, and reports anything that should never happen.
// node test/fuzz.js [mode,mode|all] [first seed] [seeds]     Each match runs to its end unless it passes the time cap.
const fs = require('fs'), P = __dirname + '/../public/js/', pick = d => fs.readdirSync(P + d).filter(f => f.endsWith('.js')).map(f => d + '/' + f.slice(0, -3));
for (const f of ['config', 'catalog', 'sim', 'items', 'bots', ...(fs.existsSync(P + 'saws.js') ? ['saws'] : []), ...pick('arenas'), ...pick('modes')]) require(P + f + '.js');
const want = process.argv[2] || 'all', s0 = +(process.argv[3] || 1), ns = +(process.argv[4] || 1), dt = +(process.env.DT || 1 / 60), found = {}, lens = {}, lim = 620;
const HUMANS = {
  idle: () => ({ x: 0, z: 0 }),
  mash: (t, w, r) => ({ x: r() * 2 - 1, z: r() * 2 - 1, boost: r() < .5, item: r() < .5 }),
  spin: (t, w) => ({ x: Math.cos(w.t * 9), z: Math.sin(w.t * 9), boost: false, item: false }),
  hold: (t, w, r) => { const h = t.brain.h = t.brain.h && r() > .012 ? t.brain.h : [r() * 6.3, r() < .4]; return { x: Math.cos(h[0]), z: Math.sin(h[0]), boost: h[1], item: r() < .02 }; }, // leans on walls
  edge: (t, w) => { const a = Math.atan2(t.z, t.x) + .5; return { x: Math.cos(a), z: Math.sin(a), boost: false, item: true }; },
  chase: (t, w) => { const o = w.tubs.filter(o => o !== t && o.state === 'drive').sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z))[0]; if (!o) return { x: 0, z: 0 }; const d = Math.hypot(o.x - t.x, o.z - t.z) || 1; return { x: (o.x - t.x) / d, z: (o.z - t.z) / d, boost: true, item: true }; }
};
const kinds = Object.keys(HUMANS), rng = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
function play(mode, arena, seed, teams) {
  const r = rng(seed * 7919 + 13), n = [2, 3, 5, 8, 4, 6, 7][seed % 7], who = [], seats = [];
  for (let i = 0; i < n; i++) { const human = seed % 5 === 0 ? true : r() < .5; who.push(human ? kinds[Math.floor(r() * kinds.length)] : null); seats.push(human ? {} : { bot: Math.floor(r() * 3) }); }
  const tag = `${mode}/${arena}${teams ? '/teams' : ''} seed ${seed} n${n}`, w = TT.createWorld({ mode, arena, seed, teams, seats }), hit = (k, x) => { const f = found[k] = found[k] || { n: 0, eg: [] }; f.n++; if (f.eg.length < 4 && !f.eg.some(e => e.startsWith(tag))) f.eg.push(tag + ' t=' + w.t.toFixed(1) + ' ' + (x || '')); };
  const rules = watch(w, hit), still = seats.map(() => 0), last = seats.map(() => [0, 0]), wall = seats.map(() => 0); let props = 0, quit = seed % 6 === 3 ? 20 + r() * 20 : 1e9;
  while (w.phase !== 'over' && w.t < lim) {
    if (w.t > quit) { quit = 1e9; const i = who.findIndex(Boolean); if (i >= 0) { who[i] = null; w.tubs[i].bot = 1; } } // someone hands over to a bot
    w.tubs.forEach((t, i) => { if (who[i]) { const q = HUMANS[who[i]](t, w, r); t.input = { x: q.x, z: q.z, boost: !!q.boost, item: !!q.item }; } });
    try { TT.step(w, dt); } catch (e) { hit('crash', e.stack.split('\n').slice(0, 2).join(' ')); return; }
    for (const e of w.events) for (const k of ['x', 'z', 'power']) if (k in e && !Number.isFinite(e[k])) hit('event with a bad number', e.t + '.' + k); w.events.length = 0;
    for (const t of w.tubs) {
      if (![t.x, t.y, t.z, t.vx, t.vy, t.vz, t.a, t.score, t.mass, t.r].every(Number.isFinite)) { hit('car with a bad number', JSON.stringify([t.x, t.z, t.vx, t.score])); return; }
      if (Math.hypot(t.vx, t.vz) > 100 && !t.fx.launched) hit('car flung absurdly fast', Math.hypot(t.vx, t.vz).toFixed(0));
      if (t.state !== 'drive') { still[t.id] = 0; continue; }
      if (!w.mode.openEdge && w.arena.rink && (Math.abs(t.x) > w.arena.rink.L || Math.abs(t.z) > w.arena.rink.W)) hit('car outside the rink');
      if (w.phase === 'play' && t.bot != null && Math.hypot(t.input.x, t.input.z) > .9) { if (Math.hypot(t.x - last[t.id][0], t.z - last[t.id][1]) > 1.3) { last[t.id] = [t.x, t.z]; still[t.id] = 0; } else if ((still[t.id] += dt) > 7) { hit('bot parked for 7 s', `skill ${t.bot} at ${t.x.toFixed(1)},${t.z.toFixed(1)} input ${Math.hypot(t.input.x, t.input.z).toFixed(1)}`); still[t.id] = 0; } }
      if (t.y < 1 && w.walls.length && TT.kit.wallDist(w, t.x, t.z) < -.05 && ++wall[t.id] > 30) { hit('car centre inside a wall', `${t.x.toFixed(1)},${t.z.toFixed(1)}`); wall[t.id] = -600; }
    }
    rules();
    if (w.props.length > 260) hit('props pile up', w.props.length); props = Math.max(props, w.props.length);
    for (const p of w.props) if (!Number.isFinite(p.x + p.z)) { hit('prop with a bad number', p.kind); return; }
  }
  if (w.phase !== 'over') hit('never ended'); else { const R = w.result || []; if (R.length !== n) hit('result misses players', R.length + ' of ' + n); if (new Set(R.map(e => e.id)).size !== R.length) hit('player twice in the result'); if (R.some(e => !Number.isFinite(e.value))) hit('bad result value', JSON.stringify(R.map(e => e.value))); if (R.some((e, i) => i && e.value > R[i - 1].value)) hit('result out of order'); }
  (lens[mode] = lens[mode] || []).push(w.t); return JSON.stringify([w.t.toFixed(2), w.result && w.result.map(e => [e.id, e.value]), w.tubs.map(t => t.x.toFixed(4))]);
}
// What must hold in every mode that has these things, checked every step.
function watch(w, hit) {
  const was = w.tubs.map(() => 0); let round = 0, began = 0; const climbs = ['own', 'hill', 'wreck', 'rust', 'wire', 'flag', 'buoy', 'pins', 'puffer'].includes(w.mode.id);
  return () => {
    if (w.phase === 'over') return; if (round !== w.round) { round = w.round; began = w.t; if (w.mode.id !== 'rust') was.fill(0); }
    if (w.mode.id === 'scrap' && w.clock > 110) hit('a Scrap round over 110 s', w.clock.toFixed(0)); if (w.mode.id === 'fuse' && w.clock > 150) hit('Short Fuse over 150 s'); if (w.mode.id === 'rust' && w.clock > 45) hit('a Rust round over 45 s');
    const m = w.m; if (m.left != null && (m.left < 0 || m.left > (w.mode.time || 1e9))) hit('clock out of range', m.left);
    for (const t of w.tubs) {
      if (climbs) { if (t.score < was[t.id]) hit('points fell', `${was[t.id]} to ${t.score}`); was[t.id] = t.score; }
      if (w.mode.hp && !(t.hp >= 0 && t.hp <= w.mode.hp)) hit('health out of range', t.hp); if (w.mode.id === 'scrap' && t.state === 'drive' && t.hp <= 0) hit('running with no health');
      if (w.mode.charge && !(Number.isInteger(t.charge) && t.charge >= 0 && t.charge <= w.mode.charge)) hit('charge out of range', t.charge);
    }
    for (const p of w.props) if (p.kind === 'puck' && !w.mode.openEdge && p.y < -.5 && !p.told) { p.told = true; hit(p.kind + ' left the floor', `${p.x.toFixed(1)},${p.z.toFixed(1)}`); }
    for (const p of w.props) if (p.kind === 'saw' && p.age > 14) hit('a saw that never leaves');
    if (m.bombs) { if (new Set(m.bombs.map(b => b.id)).size !== m.bombs.length) hit('two bombs on one car'); if (w.phase === 'play') for (const b of m.bombs) if (w.tubs[b.id].state === 'out') hit('bomb on a car that is out'); }
    if (m.flags) for (const f of m.flags) if (f.state === 'carried' ? w.tubs[f.by].team === f.team : f.by !== -1) hit('flag in the wrong hands');
  };
}
const t0 = Date.now(); let games = 0;
for (let s = s0; s < s0 + ns; s++) for (const m of Object.values(TT.modes)) { if (want !== 'all' && !want.split(',').includes(m.id)) continue; for (const a of Object.values(TT.arenas)) if (TT.fits(m, a)) for (const teams of m.either ? [false, true] : [undefined]) { games++; const x = play(m.id, a.id, s, teams); if (s === s0 && s % 4 === 1 && m.time !== 300 && x !== play(m.id, a.id, s, teams)) { (found['same seed, different match'] = found['same seed, different match'] || { n: 0, eg: [] }).n++; } } }
console.log(games, 'matches in', ((Date.now() - t0) / 1000).toFixed(0) + 's', Object.entries(lens).map(([k, v]) => `${k} ${Math.min(...v).toFixed(0)}-${Math.max(...v).toFixed(0)}s`).join(', '));
for (const [k, f] of Object.entries(found)) { console.log('FOUND', k, 'x' + f.n); f.eg.forEach(e => console.log('   ', e)); }
if (process.env.TRACE) module.exports = { HUMANS };
process.exit(Object.keys(found).length ? 1 : 0);
