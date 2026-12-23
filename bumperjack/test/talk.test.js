// The announcers: every line has a recording, every game has an opening, and who speaks when. node test/talk.test.js
const fs = require('fs'), P = __dirname + '/../public/', store = {}; let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
global.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }; global.window = global; global.TT = { game: {} };
for (const f of ['config', 'catalog', 'sim', 'items', 'bots', 'saws', ...['arenas', 'modes'].flatMap(d => fs.readdirSync(P + 'js/' + d).map(f => d + '/' + f.slice(0, -3)))]) require(P + 'js/' + f + '.js');
eval(fs.readFileSync(P + 'js/lines.js', 'utf8')); let done = null, shut = 0, hushed = false; TT.audio = { speak: id => new Promise(r => { done = r; }), shut() { shut++; if (done) { done(false); done = null; } }, hush(v) { hushed = v; } }; require(P + 'js/talk.js');
const ids = Object.values(TT.LINES).flat(2), files = fs.readdirSync(P + 'voice'); ok(ids.every(i => files.includes(i + '.mp3')) && files.length === new Set(ids).size, ids.length + ' lines, each with its recording and none left over');
ok(Object.keys(TT.modes).every(m => TT.LINES[m] && TT.LINES[m].length > 1), 'all ' + Object.keys(TT.modes).length + ' games have openings'); ok(ids.every(i => fs.statSync(P + 'voice/' + i + '.mp3').size > 2000), 'no empty recording');
const world = (mode, n) => { const w = TT.createWorld({ mode, arena: 'market', seed: 3, seats: Array.from({ length: n }, (_, i) => ({ bot: i ? 1 : null })) }); w.phase = 'play'; return w; }, tick = () => new Promise(r => setTimeout(r, 0)), nap = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const w = world('pins', 4), T = TT.talk, last = () => T.log[T.log.length - 1][0]; T.begin(w); T.step(.2, w); ok(['pins', 'start'].includes(last()) && hushed, 'opens the match, music held down');
  T.event({ t: 'hit', power: 30 }, w); T.event({ t: 'sudden' }, w); const n = T.log.length; done(true); await nap(170); T.step(.2, w); T.step(.2, w); ok(T.log.length === n + 1 && last() === 'sudden', 'a big moment cuts in after the line being spoken');
  T.event({ t: 'over' }, w); ok(last() === 'end' && shut > 0, 'the finish stops everything else'); T.stop(); ok(!T.busy() && !hushed, 'stopping lets the music back up');
  T.begin(w); T.stop(); w.tubs[0].vx = 9; for (let i = 0; i < 200 && last() !== 'mid'; i++) T.step(.1, w); ok(last() === 'mid', 'they chat when nothing is happening'); T.stop();
  const seen = [T.log[T.log.length - 1][1]]; for (let i = 1; i < TT.LINES.mid.length; i++) { const k = T.log.length; T.stop(); for (let q = 0; q < 200 && T.log.length === k; q++) T.step(.1, w); seen.push(T.log[T.log.length - 1][1]); } ok(new Set(seen).size === TT.LINES.mid.length, 'all ' + seen.length + ' chats are heard before one repeats');
  const o = T.log.length; T.toggle(); T.begin(w); T.event({ t: 'goal' }, w); for (let i = 0; i < 200; i++) T.step(.1, w); ok(T.log.length === o && T.off, 'off means silent'); T.toggle();
  console.log(bad ? bad + ' failed' : 'all ok'); process.exit(bad ? 1 : 0);
})();
