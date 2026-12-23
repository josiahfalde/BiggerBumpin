// Solo season: five cups of three or four matches. One player against seven bots that get sharper cup by cup.
// Points per place, podium finishes open the next cup and unlock paints, patterns and flags for the laptop picker.
// No DOM here beyond localStorage (inside try/catch), so Node can test it.
(function (g) {
  const TT = g.TT = g.TT || {};
  const KEY = 'tt.season.v1', POINTS = [10, 7, 5, 4, 3, 2, 1, 0];
  // m: [mode, arena] wishes; they fall back to what exists. skill: bot skill per bot slot, rising.
  const CUPS = [
    { id: 'driftwood', name: 'Driftwood Cup', m: [['overboard', 'carousel'], ['pearls', 'market'], ['rust', 'plaza']], skill: [0, 0, 0, 0, 0, 1, 1], prize: { c: [5], p: [2] }, gold: { f: [2] } },
    { id: 'bunting', name: 'Bunting Cup', m: [['fuse', 'boatyard'], ['paint', 'plaza'], ['hill', 'carousel'], ['ball', 'plaza']], skill: [0, 0, 1, 1, 1, 1, 1], prize: { c: [6], f: [3] }, gold: { p: [3] } },
    { id: 'barnacle', name: 'Barnacle Cup', m: [['hockey', 'barge'], ['scrap', 'sawmill'], ['gull', 'lighthouse']], skill: [1, 1, 1, 1, 1, 2, 2], prize: { c: [7], p: [4] }, gold: { f: [4] } },
    { id: 'tidebell', name: 'Tide Bell Cup', m: [['wire', 'market'], ['wreck', 'boatyard'], ['flag', 'plaza'], ['puffer', 'carousel']], skill: [1, 1, 2, 2, 2, 2, 2], prize: { c: [8], f: [5] }, gold: { p: [5] } },
    { id: 'goldbuoy', name: 'Gold Buoy Cup', m: [['pins', 'plaza'], ['own', 'carousel'], ['bays', 'market'], ['buoy', 'boatyard']], skill: [2, 2, 2, 2, 2, 2, 2], prize: { c: [9] }, gold: {} }
  ];
  const START = { c: [0, 1, 2, 3, 4], p: [0, 1], f: [0, 1] };
  const fresh = () => ({ v: 1, open: 1, best: CUPS.map(() => null), unlock: JSON.parse(JSON.stringify(START)), run: null });

  let store = null;
  try { store = g.localStorage || null; } catch (e) { store = null; }
  function load() {
    let s = null;
    try { s = store && JSON.parse(store.getItem(KEY)); } catch (e) { s = null; }
    if (!s || s.v !== 1) s = fresh();
    const f = fresh(); for (const k in f) if (s[k] == null && k !== 'run') s[k] = f[k];
    for (const k of ['c', 'p', 'f']) if (!Array.isArray(s.unlock[k])) s.unlock[k] = START[k].slice();
    return s;
  }
  let S = load();
  const save = () => { try { if (store) store.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode or full: play on */ } };

  // What a cup match actually plays, given the modes and arenas that exist right now.
  function resolve(wish, n) {
    const modes = Object.keys(TT.modes || {}), arenas = Object.keys(TT.arenas || {});
    if (!modes.length || !arenas.length) return null;
    const mode = TT.modes[wish[0]] ? wish[0] : modes[n % modes.length], md = TT.modes[mode];
    const ok = a => TT.arenas[a] && (TT.fits ? TT.fits(md, TT.arenas[a]) : (!md.arenas || md.arenas.includes(a)));
    let arena = ok(wish[1]) ? wish[1] : null;
    if (!arena) { const list = arenas.filter(ok); arena = list.length ? list[n % list.length] : arenas[0]; }
    return { mode, arena };
  }
  // Places from a ranking (best first). Equal values share a place; team modes share by team.
  function places(ranking) {
    const out = {}; let place = 0;
    ranking.forEach((r, i) => { if (i === 0 || r.value !== ranking[i - 1].value) place = i; out[r.id] = place; });
    return out;
  }
  const has = (kind, i) => S.unlock[kind].includes(i);
  function grant(set, into) { const got = []; for (const k in set) for (const i of set[k]) if (!into[k].includes(i)) { into[k].push(i); got.push({ kind: k, i }); } return got; }

  TT.season = {
    cups: CUPS, points: POINTS,
    state: () => S,
    reset() { S = fresh(); save(); },
    isOpen: c => c < S.open,
    // laptop picker asks this; phones pick freely
    unlocked: (kind, i) => has(kind, i),
    list: kind => S.unlock[kind].slice().sort((a, b) => a - b),
    // Start or resume a cup. player = {name, driver, tub, src}.
    start(c, player) {
      if (S.run && S.run.cup === c && player && S.run.player.src === player.src) return S.run;
      const cup = CUPS[c], drv = (TT.DRIVERS || []).length || 8, me = player.driver || 0;
      const rivals = []; for (let d = 0; rivals.length < 7; d++) { const k = (me + 1 + d) % drv; rivals.push(k === me ? (k + 1) % drv : k); }
      S.run = { cup: c, i: 0, player, pts: Array(8).fill(0), log: [],
        bots: rivals.map((d, j) => ({ name: TT.DRIVERS ? TT.DRIVERS[d].name : 'Bot ' + (j + 2), driver: d, tub: { a: (c * 3 + j + 1) % 10, b: (j + 6) % 10, p: j % 6, f: (j + c) % 6 }, bot: cup.skill[j] })) };
      save(); return S.run;
    },
    run: () => S.run,
    quit() { S.run = null; save(); },
    // Options for TT.game.start for the current match of the run.
    match() {
      const r = S.run; if (!r) return null; const cup = CUPS[r.cup], mm = resolve(cup.m[r.i], r.i + r.cup);
      if (!mm) return null;
      const seats = [Object.assign({ slot: 0 }, r.player)].concat(r.bots.map((b, j) => Object.assign({ slot: j + 1 }, b)));
      return Object.assign(mm, { seats, season: true, n: r.i, of: cup.m.length });
    },
    // After a match: ranking from the 'over' event. Returns {place, gained, table, done, result?}.
    record(ranking) {
      const r = S.run; if (!r) return null; const pl = places(ranking), gained = Array(8).fill(0);
      for (const id in pl) { gained[id] = POINTS[pl[id]] || 0; r.pts[id] += gained[id]; }
      r.log.push(gained); r.i++;
      const done = r.i >= CUPS[r.cup].m.length, out = { place: pl[0], gained, table: this.table(), done };
      if (done) out.result = this.finish();
      save(); return out;
    },
    // Standings: [{id, pts, place}] best first
    table() {
      const r = S.run; if (!r) return [];
      const t = r.pts.map((p, id) => ({ id, pts: p })).sort((a, b) => b.pts - a.pts || a.id - b.id);
      t.forEach((e, i) => { e.place = i && e.pts === t[i - 1].pts ? t[i - 1].place : i; }); return t;
    },
    finish() {
      const r = S.run, c = r.cup, cup = CUPS[c], me = this.table().find(e => e.id === 0).place;
      let got = [];
      if (me <= 2) { got = got.concat(grant(cup.prize, S.unlock)); if (c + 2 > S.open) S.open = Math.min(CUPS.length, c + 2); }
      if (me === 0) got = got.concat(grant(cup.gold, S.unlock));
      if (S.best[c] == null || me < S.best[c]) S.best[c] = me;
      S.run = null; save();
      return { cup: c, place: me, unlocked: got, champion: c === CUPS.length - 1 && me === 0 };
    },
    _places: places, _resolve: resolve
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
