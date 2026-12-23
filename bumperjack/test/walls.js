// Cars slung and shoved into the rink's boards at top speed never end up past them: node test/walls.js
const fs = require('fs'), P = __dirname + '/../public/js/'; for (const f of ['config', 'catalog', 'sim', 'items', 'bots', 'saws', ...['arenas', 'modes'].flatMap(d => fs.readdirSync(P + d).map(f => d + '/' + f.slice(0, -3)))]) require(P + f + '.js');
let poke = 0, out = 0, n = 0; for (const dt of [1 / 60, 1 / 120]) for (let s = 0; s < 1500; s++) {
  const w = TT.createWorld({ mode: 'hill', arena: 'barge', seed: s + 1, items: false, seats: [{}, {}] }), R = w.arena.rink, [a, b] = w.tubs, q = () => w.rnd(), g = q() * 6.283, v = 30 + q() * 30; w.phase = 'play'; const end = q() < .5, x = end ? (q() < .5 ? 1 : -1) * (R.L - 1.6) : (q() - .5) * 30, z = end ? (q() - .5) * 14 : (q() < .5 ? 1 : -1) * (R.W - 1.6), ux = end ? Math.sign(x) : (q() - .5), uz = end ? (q() - .5) : Math.sign(z);
  Object.assign(a, { x, z, a: g, vx: ux * v, vz: uz * v, safe: 0, state: 'drive', fx: { launched: 1.2 } }); Object.assign(b, { x: x - ux * 1.2, z: z - uz * 1.2, a: g + 1, vx: ux * 28, vz: uz * 28, safe: 0, state: 'drive' }); a.ox = a.x; a.oz = a.z; b.ox = b.x; b.oz = b.z; let bad = 0;
  for (let t = 0; t < .8; t += dt) { TT.step(w, dt); for (const c of [a, b]) if (Math.abs(c.x) > R.L || Math.abs(c.z) > R.W) bad++; } n++; if (bad > 2) out++; else if (bad) poke++;
}
console.log(out ? 'FAIL ' + out + ' of ' + n + ' got past the boards' : 'ok   ' + n + ' slams, none left past the boards, ' + poke + ' poked over for a frame or two'); process.exit(out ? 1 : 0);
