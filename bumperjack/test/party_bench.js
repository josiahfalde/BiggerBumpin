// How the four newest games play out between bots: node test/party_bench.js [mode,...] [matches]. Length, spread, how often the lead changes, and whether better drivers do better.
const fs = require('fs'), P = __dirname + '/../public/js/'; for (const f of ['config', 'catalog', 'sim', 'items', 'bots', 'saws', ...['arenas', 'modes'].flatMap(d => fs.readdirSync(P + d).map(f => d + '/' + f.slice(0, -3)))]) require(P + f + '.js');
const want = (process.argv[2] || 'buoy,pins,bays,puffer').split(','), N = +(process.argv[3] || 14), dt = 1 / 60, maps = Object.values(TT.arenas).filter(a => !a.only), av = a => (a.reduce((x, y) => x + y, 0) / a.length);
for (const id of want) for (const n of [2, 8]) {
  const len = [], lead = [], top = [], low = [], pl = [[], [], []], ev = {}; let mash = 0, idle = 0;
  for (let s = 0; s < N; s++) {
    const w = TT.createWorld({ mode: id, arena: maps[s % maps.length].id, seed: s + 1, seats: Array.from({ length: n }, (_, i) => ({ bot: n === 2 ? (s + i) % 2 * 2 : (i + s) % 3 })) }); let was = -1, ch = 0;
    while (w.phase !== 'over' && w.t < 600) { TT.step(w, dt); for (const e of w.events) ev[e.t] = (ev[e.t] || 0) + 1; w.events.length = 0; const q = w.tubs.reduce((a, t) => (t.score > a.score ? t : a)); if (q.score && q.id !== was) { was = q.id; ch++; } }
    len.push(w.t); lead.push(ch); const sc = w.tubs.map(t => t.score); top.push(Math.max(...sc)); low.push(Math.min(...sc)); w.result.forEach((r, i) => pl[w.tubs[r.id].bot].push(i / (n - 1)));
  }
  console.log(id, n + ' cars', 'secs', av(len).toFixed(0), 'lead changes', av(lead).toFixed(1), 'best', av(top).toFixed(1), 'worst', av(low).toFixed(1), 'place by skill (0 first)', pl.map(a => (a.length ? av(a).toFixed(2) : '-')).join(' '), JSON.stringify(Object.fromEntries(['sling', 'pin', 'strike', 'towed', 'puff', 'bowl', 'leak', 'hit', 'splash'].filter(k => ev[k]).map(k => [k, +(ev[k] / N).toFixed(1)]))));
}
