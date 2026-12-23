// The shell: title, join, mode and arena pick, HUD, pause, results, solo season, settings.
// Every control works by mouse, keyboard (WASD+Shift, arrows+Enter, Esc, Space, Tab) and Xbox controller (TT.input.nav).
// Screens are plain HTML strings; [data-f] marks a focus stop, [data-act] what OK does, [data-lr] what left/right does.
(function () {
  const TT = window.TT, G = TT.game, PAL = TT.PAL, NAME = TT.CONFIG.name;
  const DR = TT.DRIVERS, COLORS = TT.COLORS, PATTERNS = TT.PATTERNS, FLAGS = TT.FLAGS, SEASON = TT.season;
  const ui = document.getElementById('ui'), layerEl = document.getElementById('layer'), hudEl = document.getElementById('hud'), tagsEl = document.getElementById('tags');
  const A = TT.audio || {}, au = (f, a, b) => { try { if (A[f]) return A[f](a, b); } catch (e) { /* sound must never break play */ } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const hex = n => '#' + (n >>> 0).toString(16).padStart(6, '0');
  const seatCol = i => hex(PAL.seats[i % 8]);
  const inkOn = c => { const n = parseInt(c.slice(1), 16), L = ((n >> 16) * 299 + (n >> 8 & 255) * 587 + (n & 255) * 114) / 1000; return L > 150 ? '#173a40' : '#ffffff'; };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };
  const SKILL = ['Easy', 'Steady', 'Sharp'], ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
  const pads = () => (navigator.getGamepads ? [...navigator.getGamepads()] : []);
  const padOn = n => { const p = pads()[n]; return !!(p && p.connected); };

  // ---------- little drawings ----------
  // Live 3D turntables (TT.tubPreview) for the laptop pickers. One canvas per key, kept across redraws and
  // moved into each new [data-pv] box; anything not shown after a redraw is stopped and its GL context released.
  const PV = {};
  const pv = (key, driver, tub) => TT.tubPreview ? `<div class="prev live" data-pv="${key}" data-d="${driver | 0}" data-t="${esc(JSON.stringify(tub || null))}"></div>` : `<div class="prev"></div>`;
  function killPv(k) {
    const p = PV[k]; delete PV[k]; if (!p) return;
    try { p.api.stop(); } catch (e) { /* already stopped */ }
    try { const gl = p.cv.getContext('webgl2') || p.cv.getContext('webgl'), x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* gone */ }
  }
  function mountPv() {
    const seen = new Set();
    for (const el of ui.querySelectorAll('[data-pv]')) {
      const k = el.dataset.pv, d = +el.dataset.d, t = JSON.parse(el.dataset.t), sig = d + JSON.stringify(t); seen.add(k);
      let p = PV[k];
      if (!p) { const cv = document.createElement('canvas'); el.appendChild(cv); try { PV[k] = p = { cv, api: TT.tubPreview(cv, d, t), sig }; } catch (e) { cv.remove(); continue; } }
      else { el.appendChild(p.cv); if (p.sig !== sig) { p.sig = sig; try { p.api.set(d, t); } catch (e) { /* keep the old look */ } } }
    }
    for (const k in PV) if (!seen.has(k)) killPv(k);
  }
  // device glyphs, drawn for this game: a phone, a controller, a key
  const GLYPH = {
    p: '<svg viewBox="0 0 24 24" class="gl"><rect x="6" y="2.5" width="12" height="19" rx="3" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="17.5" r="1.4" fill="currentColor"/></svg>',
    g: '<svg viewBox="0 0 24 24" class="gl"><path d="M6 7h12a4 4 0 0 1 4 4.5l-.6 4.2a2.6 2.6 0 0 1-4.6 1.3L15 15H9l-1.8 2a2.6 2.6 0 0 1-4.6-1.3L2 11.5A4 4 0 0 1 6 7z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M7 10v3.4M5.3 11.7h3.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="16.5" cy="11.7" r="1.4" fill="currentColor"/></svg>',
    k: '<svg viewBox="0 0 24 24" class="gl"><rect x="2" y="6" width="20" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 15h10" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    b: '<svg viewBox="0 0 24 24" class="gl"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8.5 10.5h.01M15.5 10.5h.01M8.5 15c2 1.6 5 1.6 7 0" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>'
  };
  const chip = (slot, name) => `<span class="chip" style="--s:${seatCol(slot)};--si:${inkOn(seatCol(slot))}"><b>${slot + 1}</b>${name != null ? `<span>${esc(name)}</span>` : ''}</span>`;
  const itemIcon = id => {
    if (!id) return '';
    if (TT.itemIcon) { try { const r = TT.itemIcon(id); if (typeof r === 'string') return r; if (r && r.outerHTML) return r.outerHTML; } catch (e) { /* text instead */ } }
    const it = TT.items[id]; return `<span class="itxt">${esc(it ? it.name : id)}</span>`;
  };

  // ---------- lobby ----------
  const ROWS = ['driver', 'a', 'b', 'p', 'f'];
  const L = { slots: Array(8).fill(null), total: store.get('tt.total', 8), skill: store.get('tt.skill', 1), games: store.get('tt.games', 5), net: 0 };
  const slotOf = src => L.slots.findIndex(s => s && s.src === src);
  const players = () => L.slots.filter(Boolean).length;
  const unlocked = k => SEASON ? SEASON.list(k) : (k === 'c' ? COLORS : k === 'p' ? PATTERNS : FLAGS).map((_, i) => i);
  const fixLook = t => { const ok = (k, v) => { const l = unlocked(k); return l.includes(v) ? v : l[0]; }; return { a: ok('c', t.a), b: ok('c', t.b), p: ok('p', t.p), f: ok('f', t.f) }; };
  function lookFor(src, slot) {
    const saved = store.get('tt.look.' + src, null), l = unlocked('c');
    const d = saved || { driver: slot % DR.length, tub: { a: l[slot % l.length], b: l[(slot + 3) % l.length], p: slot % 2, f: 0 } };
    return { driver: d.driver % DR.length, tub: fixLook(d.tub) };
  }
  function freeSlot(want) { if (want != null && !L.slots[want]) return want; const phones = new Set(Object.keys(TT.net.seats).map(Number)); let i = L.slots.findIndex((s, k) => !s && !phones.has(k)); if (i < 0) i = L.slots.findIndex(s => !s); return i; }
  function join(src) {
    const i = freeSlot(); if (i < 0) { au('sfx', 'back'); return; }
    const k = src[0], lk = lookFor(src, i);
    L.slots[i] = { src, kind: k, driver: lk.driver, tub: lk.tub, name: DR[lk.driver].name, row: 0 };
    L.total = Math.max(L.total, players()); au('sfx', 'join', { n: i }); if (k === 'g') TT.input.rumble(src, .4); render();
  }
  function leave(i) { const s = L.slots[i]; if (!s) return; L.slots[i] = null; au('sfx', 'leave'); render(); }
  function seatPhone(m) {
    const src = 'p' + m.seat; let i = slotOf(src);
    if (i < 0) { i = freeSlot(m.seat); if (i < 0) return; L.slots[i] = { src, kind: 'p' }; au('sfx', 'join', { n: i }); L.total = Math.max(L.total, players()); }
    const s = L.slots[i], d = (m.driver | 0) % DR.length; Object.assign(s, { name: m.name || DR[d].name, driver: d, tub: m.tub || { a: i % COLORS.length, b: 6, p: 0, f: 0 }, off: m.on === false });
    const j = sitIn(i); TT.net.toPad(m.seat, { t: 'state', s: inMatch() && j >= 0 ? 'play' : 'lobby', color: seatCol(j >= 0 ? j : i), score: 0, place: 0 });
    delete sent[m.seat]; tellPhones();
  }
  // Someone who joins while a match is on takes over a bot's car. Returns their slot, or -1 when there is no car for them yet.
  function sitIn(i) {
    if (!inMatch() || M.kind !== 'party') return -1;
    const me = L.slots[i], S = M.opts.seats, had = S.find(x => x.src === me.src); if (had) return had.slot;
    let k = S.findIndex(x => !x.src && x.slot === i); if (k < 0) k = S.findIndex(x => !x.src && !L.slots[x.slot]); if (k < 0) return -1;
    const s = S[k]; s.src = me.src; s.name = me.name; if (s.slot !== i) { L.slots[i] = null; L.slots[s.slot] = me; }
    const nm = M.cards[k].el.querySelector('.nm'); nm.innerHTML = `<span class="nt">${esc(s.name)}</span>`; M.tags[k].querySelector('span').textContent = s.name;
    return s.slot;
  }
  function changeRow(s, row, dir) {
    const cyc = (list, v) => { const i = list.indexOf(v); return list[((i < 0 ? 0 : i) + dir + list.length) % list.length]; };
    const r = ROWS[row];
    if (r === 'driver') { s.driver = (s.driver + dir + DR.length) % DR.length; s.name = DR[s.driver].name; }
    else if (r === 'a' || r === 'b') s.tub[r] = cyc(unlocked('c'), s.tub[r]);
    else s.tub[r] = cyc(unlocked(r), s.tub[r]);
    if (s.src) store.set('tt.look.' + s.src, { driver: s.driver, tub: s.tub });
    au('sfx', 'move'); render();
  }
  function partySeats() {
    const out = [], used = new Set();
    L.slots.forEach((s, i) => { if (s) { out.push({ slot: i, name: s.name, driver: s.driver, tub: s.tub, src: s.src }); used.add(s.driver); } });
    let bots = Math.max(0, Math.min(8, L.total) - out.length), d = 0;
    for (let i = 0; i < 8 && bots > 0; i++) if (!L.slots[i]) {
      while (used.has(d % DR.length) && used.size < DR.length) d++; const old = party() && P.rows[i], same = old && DR[old.driver] && old.name === DR[old.driver].name && !out.some(x => x.driver === old.driver); // a bot stays itself for the whole party
      const dv = same ? old.driver : d % DR.length; used.add(dv); if (!same) d++;
      const l = unlocked('c'); out.push({ slot: i, name: DR[dv].name, driver: dv, bot: L.skill, tub: { a: l[(i + 2) % l.length], b: l[(i + 4) % l.length], p: i % PATTERNS.length, f: i % FLAGS.length } }); bots--;
    }
    return out.sort((a, b) => a.slot - b.slot);
  }

  // ---------- a party: a set number of games, points for every place, then the leaderboard ----------
  const POINTS = SEASON.points; let P = null; // {of, i: games played, done, rows: {slot: {slot, name, driver, tub, pts, wins}}}
  const party = () => (P && !P.done ? P : null);
  const keep = () => { try { sessionStorage.setItem('tt.party', JSON.stringify({ P, slots: L.slots.map(s => (s && s.kind !== 'p' ? s : null)) })); } catch (e) { /* private window: a refresh starts over */ } };
  function scoreParty(rank, pl) {
    const gained = {}; P.i++;
    for (const r of rank) {
      const s = M.opts.seats[r.id], e = P.rows[s.slot] || (P.rows[s.slot] = { slot: s.slot, pts: 0, wins: 0 });
      gained[r.id] = POINTS[pl[r.id]] || 0; Object.assign(e, { name: s.name, driver: s.driver, tub: s.tub }); e.pts += gained[r.id]; if (pl[r.id] === 0) e.wins++;
    }
    keep(); return { gained, table: standings() };
  }
  function standings() {
    const t = Object.values(P ? P.rows : {}).sort((a, b) => b.pts - a.pts || b.wins - a.wins || a.slot - b.slot);
    t.forEach((e, i) => { const q = t[i - 1]; e.place = q && q.pts === e.pts && q.wins === e.wins ? q.place : i; }); return t;
  }

  // ---------- matches ----------
  let M = null; // {kind:'bg'|'party'|'season', opts, prev:[], cards:[], ...}
  const inMatch = () => M && M.kind !== 'bg' && !M.done;
  const modeList = () => Object.values(TT.modes);
  const fits = (m, a) => TT.fits ? TT.fits(m, a) : (!m.arenas || m.arenas.includes(a.id));
  const arenasFor = m => Object.values(TT.arenas).filter(a => !m || fits(m, a));
  const TEAM = () => (TT.TEAM || [0xe4572e, 0x2a7de1]).map(hex), TEAMN = ['Coral', 'Blue'];
  const pick = store.get('tt.pick', {});
  // A mode with a home map is offered there; leaving it goes back to the map picked by hand.
  function pickMode(id) { pick.mix = id === 'mix'; if (pick.mix) return store.set('tt.pick', pick); const m = TT.modes[id], fits = a => a && arenasFor(m).some(x => x.id === a); if (!pick.mine && !TT.modes[pick.mode].home) pick.mine = pick.arena; pick.mode = id; if (fits(m.home)) pick.arena = m.home; else if (fits(pick.mine)) pick.arena = pick.mine; fixPick(); store.set('tt.pick', pick); }
  function pickArena(id) { pick.arena = id; if (!TT.modes[pick.mode].home) pick.mine = id; store.set('tt.pick', pick); }
  function fixPick() {
    if (!TT.modes[pick.mode]) pick.mode = (TT.modes.overboard ? 'overboard' : Object.keys(TT.modes)[0]);
    const ok = arenasFor(TT.modes[pick.mode]); if (!ok.some(a => a.id === pick.arena)) pick.arena = ok[0] && ok[0].id;
  }
  fixPick();
  // Mix: every game of the party is a different one, on a different map from the last.
  function mixNext() {
    let left = modeList().filter(m => !P.seen.includes(m.id)); if (!left.length) { P.seen = P.seen.slice(-1); left = modeList().filter(m => !P.seen.includes(m.id)); }
    const any = l => l[Math.random() * l.length | 0], m = any(left), was = M && M.kind === 'party' ? M.opts.arena : '', ok = arenasFor(m), fresh = ok.filter(a => a.id !== was); P.seen.push(m.id);
    return { mode: m.id, arena: m.home && ok.some(a => a.id === m.home) ? m.home : any(fresh.length ? fresh : ok).id, teams: !!m.either && Math.random() < .5 };
  }
  const bgPick = () => pick.mix ? startBg() : startBg(pick.mode, pick.arena);
  const sides = id => !!(TT.modes[id].either && pick.teams); // Solo or Teams, for the modes that can be played either way
  function startBg(mode, arena) {
    const ms = modeList(); if (!ms.length) return;
    const m = mode ? TT.modes[mode] : ms[Math.random() * ms.length | 0], ar = arena || (a => a[Math.random() * a.length | 0].id)(arenasFor(m));
    const seats = Array.from({ length: 8 }, (_, i) => ({ slot: i, name: DR[i % DR.length].name, driver: i % DR.length, bot: i % 3, tub: { a: i % COLORS.length, b: (i + 5) % COLORS.length, p: i % PATTERNS.length, f: (i + 1) % FLAGS.length } }));
    run('bg', { mode: m.id, arena: ar, seats, teams: sides(m.id) });
  }
  let musicN = 0;
  function run(kind, opts) {
    try { G.start(opts); } catch (e) { console.warn(e); return false; }
    M = { kind, opts, prev: opts.seats.map(() => ({})), feed: [], t0: performance.now(), count: 0 };
    G.paused = false; tagsEl.innerHTML = ''; hudEl.hidden = kind === 'bg'; if (kind === 'bg') TT.talk.stop(); else TT.talk.begin(G.w);
    if (kind !== 'bg') {
      buildHud(); buildTags(); musicN++;
      au('music', ['match1', 'match2', 'match3'][musicN % 3]);
      opts.seats.forEach((s, i) => { if (s.src && s.src[0] === 'p') TT.net.toPad(+s.src.slice(1), { t: 'state', s: 'play', color: seatCol(s.slot), score: 0, place: 0 }); });
    }
    return true;
  }
  const slotColOfTub = i => seatCol(M.opts.seats[i].slot);
  const nameOfTub = i => M.opts.seats[i].name;

  G.on((e, w) => {
    if (!M || w !== G.w) return;
    if (M.kind === 'bg') { if (e.t === 'over') setTimeout(() => { if (M && M.kind === 'bg' && G.w === w) cur === 'pick' ? bgPick() : startBg(); }, 2500); return; }
    au('event', e, w); TT.talk.event(e, w);
    const S = M.opts.seats, src = i => (S[i] && S[i].src) || null, pad = i => { const s = src(i); return s && s[0] === 'p' ? +s.slice(1) : -1; };
    const fx = (i, m) => { const p = pad(i); if (p >= 0) TT.net.toPad(p, Object.assign({ t: 'fx' }, m)); }, rum = (i, v) => { const s = src(i); if (s) TT.input.rumble(s, Math.min(1, v)); };
    if (e.t === 'hit') { for (const i of [e.a, e.b]) { fx(i, { k: 'hit', p: Math.round(e.power * 10) / 10 }); rum(i, e.power / 20); } }
    else if (e.t === 'wall') rum(e.id, e.power / 40);
    else if (e.t === 'fall') { fx(e.id, { k: 'fall' }); rum(e.id, .45); }
    else if (e.t === 'get' || e.t === 'use') { fx(e.id, { k: 'item', item: e.item }); if (e.t === 'get') rum(e.id, .15); }
    else if (e.t === 'ko') { koFeed(e.by, e.id); if (e.by >= 0) rum(e.by, .35); }
    else if (e.t === 'wreck') { koFeed(e.by, e.id, 'wrecked'); fx(e.id, { k: 'fall' }); rum(e.id, .9); if (e.by >= 0) rum(e.by, .4); }
    else if (e.t === 'hurt') { if (e.n > 9) rum(e.id, Math.min(.8, e.n / 40)); }
    else if (e.t === 'sawHit') { fx(e.id, { k: 'fall' }); rum(e.id, .8); }
    else if (e.t === 'bomb' || e.t === 'pass') { const b = w.m.bombs.find(q => q.id === e.id); fx(e.id, { k: 'power', item: 'bomb', s: b ? b.t : 0 }); rum(e.id, .6); if (e.from != null) fx(e.from, { k: 'power', item: null }); }
    else if (e.t === 'boom') { koFeed(-1, e.id, 'out'); fx(e.id, { k: 'fall' }); fx(e.id, { k: 'power', item: null }); rum(e.id, 1); }
    else if (e.t === 'rust') { koFeed(e.by, e.id, 'rusty'); fx(e.id, { k: 'fall' }); rum(e.id, .6); }
    else if (e.t === 'sling') { fx(e.to, { k: 'hit', p: e.power }); rum(e.to, .35 + e.n * .25); rum(e.id, .3); if (e.n > 1) koFeed(e.id, e.to, 'slung', true); }
    else if (e.t === 'pin') rum(e.id, .2);
    else if (e.t === 'strike') { feed(e.id, 'strike'); rum(e.id, .8); }
    else if (e.t === 'towed') { koFeed(-1, e.id, 'towed'); fx(e.id, { k: 'fall' }); rum(e.id, .9); }
    else if (e.t === 'puff') { feed(e.id, 'puffs up'); rum(e.id, .7); }
    else if (e.t === 'bowl') rum(e.to, .5);
    else if (e.t === 'grab') { feed(e.id, 'has the flag'); rum(e.id, .3); }
    else if (e.t === 'crown') rum(e.id, .3);
    else if (e.t === 'spill') { if (e.by != null) rum(e.id, .4); }
    else if (e.t === 'power') { fx(e.id, { k: 'power', item: e.gives, s: TT.ITEM[e.gives].time }); rum(e.id, .25); }
    else if (e.t === 'go') banner('Go', null, .8);
    else if (e.t === 'roundEnd') { const wi = (e.winners || [])[0]; const nm = 'Round ' + w.round; if (w.mode.teams && wi != null) banner(TEAMN[w.tubs[wi].team], TEAM()[w.tubs[wi].team], 2.4, nm); else if ((e.winners || []).length === 1) banner(nameOfTub(wi), slotColOfTub(wi), 2.4, nm); else banner(nm + ' over', null, 2.4); }
    else if (e.t === 'goal') { const by = e.by != null && e.by >= 0 ? e.by : null; banner(e.own ? 'Own goal' : w.mode.id === 'flag' ? 'Captured' : 'Goal', e.team != null && w.mode.teams ? TEAM()[e.team] : by != null ? slotColOfTub(by) : null, 1.6, by != null && !e.own ? nameOfTub(by) : null); }
    else if (e.t === 'sudden') banner(`Next ${{ hockey: 'goal', ball: 'goal', flag: 'flag', wreck: 'wreck' }[w.mode.id] || 'point'} wins`, null, 2.2);
    else if (e.t === 'over') matchOver(w, e.ranking || w.result || []);
  });
  function placesOf(rank) { const out = {}; let p = 0; rank.forEach((r, i) => { if (i === 0 || r.value !== rank[i - 1].value) p = i; out[r.id] = p; }); return out; }
  function matchOver(w, rank) {
    const pl = placesOf(rank), S = M.opts.seats; M.done = true; M.rank = rank; M.places = pl;
    const top = rank.filter(r => pl[r.id] === 0).map(r => r.id);
    const tw = w.mode.teams && top.length ? w.tubs[top[0]].team : -1;
    if (top.some(i => w.tubs[i].team !== w.tubs[top[0]].team)) banner('Draw', null, 2.6); else if (tw >= 0 && w.mode.teams) banner(TEAMN[tw] || 'Team', TEAM()[tw], 2.6, 'Wins'); else banner(nameOfTub(top[0]), slotColOfTub(top[0]), 2.6, 'Wins');
    S.forEach((s, i) => {
      if (!s.src) return; if (pl[i] === 0) TT.input.rumble(s.src, .7);
      if (s.src[0] === 'p') { const p = +s.src.slice(1); if (pl[i] === 0) TT.net.toPad(p, { t: 'fx', k: 'win' }); TT.net.toPad(p, { t: 'state', s: 'over', score: hudVal(w, w.tubs[i]), place: pl[i] + 1, color: seatCol(s.slot) }); }
    });
    if (M.kind === 'season') M.season = SEASON.record(rank); else if (P) M.set = scoreParty(rank, pl);
    setTimeout(() => { if (M && M.done && cur === 'play') go('results'); }, 2800);
  }
  const hudVal = (w, t) => { try { const v = w.mode.hud && !(w.mode.teams && w.m.goals) ? w.mode.hud(w, t) : t.score; return v === '' && w.phase === 'over' ? t.score : v; } catch (e) { return t.score; } };
  const teamGoals = w => (w.mode.teams && w.m && Array.isArray(w.m.goals) ? w.m.goals : null);

  // ---------- HUD ----------
  function buildHud() {
    const w = G.w, S = M.opts.seats, max = w.mode.max | 0, lives = Math.min(9, w.mode.lives | 0), ten = w.mode.hp || w.mode.charge;
    hudEl.innerHTML = `<div class="hclock">${teamGoals(w) ? `<b class="tg" style="--t:${TEAM()[0]}">0</b>` : ''}<b class="clock"></b>${teamGoals(w) ? `<b class="tg" style="--t:${TEAM()[1]}">0</b>` : ''}<span class="rnd"></span></div><div class="feed"></div><div class="ban"></div><div class="aim"><b class="big">${esc(w.mode.name)}</b><span>${esc(w.mode.goal || '')}</span></div>
      <div class="cards">${w.tubs.map((t, i) => `<div class="pc${ten ? ' ten' : ''}" data-i="${i}" style="--s:${seatCol(S[i].slot)};--si:${inkOn(seatCol(S[i].slot))}${w.mode.teams ? `;--t:${TEAM()[t.team] || 'transparent'}` : ''}">
        <b class="num">${S[i].slot + 1}</b><span class="nm"><span class="nt">${esc(S[i].name)}</span>${S[i].src ? '' : GLYPH.b}</span>
        <span class="sc">${max && max <= 7 ? `<span class="pips">${'<i></i>'.repeat(max)}</span>` : '<b>0</b>'}${lives ? `<span class="lv">${'<i></i>'.repeat(lives)}</span>` : ''}</span>
        <span class="it"></span>${ten ? `<span class="nt10 ${w.mode.hp ? 'hp' : 'chg'}">${'<i></i>'.repeat(10)}</span>` : ''}<span class="bst"><i></i></span></div>`).join('')}</div>`;
    M.cards = [...hudEl.querySelectorAll('.pc')].map(el => ({ el, sc: el.querySelector('.sc b'), pips: [...el.querySelectorAll('.pips i')], lv: [...el.querySelectorAll('.lv i')], l: -1, ten: el.querySelector('.nt10'), n: -1, mark: '', it: el.querySelector('.it'), bst: el.querySelector('.bst i'), v: null, item: undefined, b: -1, st: '' }));
    M.aim = hudEl.querySelector('.aim'); M.clock = hudEl.querySelector('.clock'); M.rnd = hudEl.querySelector('.rnd'); M.big = hudEl.querySelector('.ban'); M.feedEl = hudEl.querySelector('.feed'); M.tg = [...hudEl.querySelectorAll('.tg')]; M.tgv = [];
    if (w.mode.teams) hudEl.querySelector('.cards').classList.add('teams');
  }
  function buildTags() {
    tagsEl.innerHTML = M.opts.seats.map(s => `<div class="tag" style="--s:${seatCol(s.slot)};--si:${inkOn(seatCol(s.slot))}"><b>${s.slot + 1}</b><span>${esc(s.name)}</span></div>`).join('');
    M.tags = [...tagsEl.children];
  }
  function banner(text, col, secs, sub) {
    if (!M || !M.big) return;
    M.big.innerHTML = `${sub ? `<span class="sub">${esc(sub)}</span>` : ''}<b style="${col ? `color:${col};--o:${inkOn(col) === '#ffffff' ? '#173a40' : '#173a40'}` : ''}">${esc(text)}</b>`;
    M.big.className = 'ban show' + (still.matches ? '' : ' pop'); clearTimeout(M.bigT); M.bigT = setTimeout(() => { if (M && M.big) M.big.className = 'ban'; }, secs * 1000);
  }
  function feed(id, text) { koFeed(-1, id, text, true); }
  function koFeed(by, id, text, calm) {
    if (!M.feedEl) return; const el = document.createElement('div'); el.className = 'ko';
    el.innerHTML = (by >= 0 ? chip(M.opts.seats[by].slot, M.opts.seats[by].name) + '<svg viewBox="0 0 24 24" class="gl hitgl"><path d="M3 12h12M11 6l6 6-6 6" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 5v14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>' : '') + chip(M.opts.seats[id].slot, M.opts.seats[id].name) + `<span class="splash">${esc(text || 'overboard')}</span>`;
    M.feedEl.prepend(el); while (M.feedEl.children.length > 4) M.feedEl.lastChild.remove();
    setTimeout(() => el.remove(), 3600);
    const c = M.cards && M.cards[id]; if (c && !still.matches && !calm) { c.el.classList.remove('flash'); void c.el.offsetWidth; c.el.classList.add('flash'); }
  }
  const fmt = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function tickHud(dt) {
    const w = G.w; if (!w || !M || M.kind === 'bg' || !M.cards) return;
    const left = w.m && typeof w.m.left === 'number' ? w.m.left : null, max = w.mode.max | 0;
    const ct = left != null ? fmt(left) : '';
    if (M.clock.textContent !== ct) M.clock.textContent = ct;
    M.clock.classList.toggle('late', left != null && left <= 10);
    const gl = teamGoals(w); if (gl) M.tg.forEach((el, k) => { if (M.tgv[k] !== gl[k]) { M.tgv[k] = gl[k]; el.textContent = gl[k]; } });
    if (gl && w.m.sudden && M.clock.textContent !== '0:00') M.clock.textContent = '0:00';
    const rt = max || w.round > 1 ? 'Round ' + w.round + (w.mode.rounds ? '/' + w.mode.rounds : '') : ''; if (M.rnd.textContent !== rt) M.rnd.textContent = rt;
    if (M.aim && (w.phase !== 'count' || w.round > 1)) { M.aim.remove(); M.aim = null; }
    if (w.phase === 'count') { const n = Math.ceil(w.phaseT); if (n !== M.count && n <= 3 && n > 0) { M.count = n; banner(String(n), null, .9); au('sfx', 'count', { n }); } } else M.count = 0;
    au('urgency', left != null ? Math.max(0, Math.min(1, 1 - left / 30)) : (max && w.tubs.some(t => hudVal(w, t) >= max - 1) ? .5 : 0));
    w.tubs.forEach((t, i) => {
      const c = M.cards[i], v = hudVal(w, t);
      if (c.v !== v) { c.v = v; if (c.sc) c.sc.textContent = v; c.pips.forEach((p, k) => p.classList.toggle('on', k < v)); }
      if (c.lv.length && c.l !== t.lives) { c.l = t.lives; c.lv.forEach((p, k) => p.classList.toggle('on', k < t.lives)); }
      if (c.ten) { const n = Math.max(0, Math.ceil(w.mode.hp ? t.hp / w.mode.hp * 10 : t.charge / w.mode.charge * 10)); if (c.n !== n) { c.n = n; [...c.ten.children].forEach((p, k) => p.classList.toggle('on', k < n)); c.ten.dataset.v = n > 6 ? 'ok' : n > 3 ? 'mid' : 'low'; } }
      const mk = w.phase === 'over' ? '' : w.mode.id === 'fuse' && v !== '' ? 'bomb' : t.rust ? 'rusty' : w.mode.id === 'hill' && !w.mode.teams && w.m.king === t.id || w.mode.id === 'own' && w.m.own === t.id || w.m.big === t.id ? 'has' : ''; if (c.mark !== mk) { if (c.mark) c.el.classList.remove(c.mark); if (mk) c.el.classList.add(mk); c.mark = mk; }
      if (c.item !== t.item) { c.item = t.item; c.it.innerHTML = itemIcon(t.item); }
      const b = Math.round(t.boost * 40) / 40; if (c.b !== b) { c.b = b; c.bst.style.transform = `scaleX(${b})`; }
      const st = t.state === 'out' ? 'out' : t.state === 'drive' ? '' : 'away'; if (c.st !== st) { c.st = st; c.el.classList.toggle('away', st === 'away'); c.el.classList.toggle('out', st === 'out'); }
      const pv = M.prev[i]; pv.bt = (pv.bt || 0) + dt; // whirr and spark crackle while the pole sparks: on boost start, then every .7 s
      if (t.boosting && (!pv.boost || pv.bt > .7)) { pv.bt = 0; au('sfx', 'boost', { pan: Math.max(-1, Math.min(1, t.x / 22)) * .6, power: (M.opts.seats[i].src ? 1 : .5) * (pv.boost ? .6 : 1) }); } pv.boost = t.boosting;
      const tag = M.tags[i]; if (tag) {
        const on = t.state === 'drive' && w.phase !== 'over';
        if (on) { const p = G.view.project(t.x, t.y + (w.mode.hp || w.mode.charge ? 4.05 : c.mark === 'bomb' ? 4.1 : c.mark === 'has' && w.mode.id === 'hill' ? 3.8 : c.mark === 'has' && w.mode.id === 'puffer' ? 5.35 : 2.3), t.z); tag.style.transform = `translate(${p.x | 0}px,${p.y | 0}px) translate(-50%,-100%)`; }
        if (tag.hidden === on) tag.hidden = !on;
      }
    });
    // controllers that vanish mid-match pause the game and say which seat
    if (!M.done && !layer) for (const s of M.opts.seats) if (s.src && s.src[0] === 'g' && !padOn(+s.src.slice(1))) { unplugged(s); break; }
  }

  // ---------- focus and navigation ----------
  let cur = null, layer = null, focusEl = null, lastSrc = null;
  const focusMem = {};
  const root = () => (layer ? layerEl : ui);
  function stops() { return [...root().querySelectorAll('[data-f]')].filter(el => !el.disabled && el.offsetParent !== null); }
  function setFocus(el, quiet, still) {
    if (focusEl === el) return; if (focusEl) focusEl.classList.remove('f'); focusEl = el || null;
    if (!el) return; el.classList.add('f'); focusMem[layer ? 'layer:' + layer.id : cur] = el.dataset.f;
    if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!quiet) au('sfx', 'move');
    if (!still && el.dataset.onfocus && ON[el.dataset.onfocus]) ON[el.dataset.onfocus](el);
  }
  function restoreFocus() {
    const k = focusMem[layer ? 'layer:' + layer.id : cur], list = stops(); focusEl = null;
    let el = (k && list.find(e => e.dataset.f === k)) || root().querySelector('[data-first]') || list[0];
    // A redraw never chooses anything: in a row of choices the highlight goes to the chosen one, which a phone may just have changed.
    const row = el && el.dataset.onfocus && el.closest('.row'), sel = row && row.querySelector('.sel'); if (sel) el = sel;
    setFocus(el, true, true);
  }
  function move(dir) {
    mouseMoved = false; // someone is steering with keys, a pad or a phone: a mouse lying under the redrawn buttons must not take over
    const list = stops(); if (!list.length) return;
    if (!focusEl || !list.includes(focusEl)) { setFocus(list[0]); return; }
    const r = focusEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bs = 1e9;
    for (const el of list) {
      if (el === focusEl) continue; const q = el.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
      const along = dir === 'right' ? q.left - r.right + 1 : dir === 'left' ? r.left - q.right + 1 : dir === 'down' ? q.top - r.bottom + 1 : r.top - q.bottom + 1;
      const dAlong = dir === 'right' ? x - cx : dir === 'left' ? cx - x : dir === 'down' ? y - cy : cy - y;
      if (dAlong <= 4 || along < -(dir === 'left' || dir === 'right' ? Math.min(r.width, q.width) : Math.min(r.height, q.height)) / 2) continue;
      const lap = dir === 'left' || dir === 'right' ? Math.max(0, Math.max(r.top, q.top) - Math.min(r.bottom, q.bottom)) : Math.max(0, Math.max(r.left, q.left) - Math.min(r.right, q.right));
      const s = Math.max(0, along) + lap * 3 + (dir === 'left' || dir === 'right' ? Math.abs(y - cy) : Math.abs(x - cx)) * .3;
      if (s < bs) { bs = s; best = el; }
    }
    // Coming into a row of choices lands on the one already chosen, so passing through never changes it.
    const row = best && best.closest('.row'), sel = row && row !== focusEl.closest('.row') && row.querySelector('.sel'); if (sel && list.includes(sel)) best = sel;
    // Left and right change a stepper's value, so on the bottom row Down walks along it instead: every control there is reachable without changing anything.
    const end = !best && dir === 'down' && focusEl.closest('.end'); if (end) { const q = list.filter(e => end.contains(e)); best = q[(q.indexOf(focusEl) + 1) % q.length]; }
    if (best) setFocus(best);
  }
  function activate(el, src) {
    if (!el || el.disabled) return; setFocus(el, true);
    const a = el.dataset.act; if (a && ACT[a]) { au('sfx', a === 'back' ? 'back' : 'ok'); ACT[a](el, src || lastSrc); }
    else if (el.dataset.lr && LR[el.dataset.lr]) LR[el.dataset.lr](el, 1, src);
  }
  function back() {
    if (layer) { if (layer.back) layer.back(); return; }
    const s = SCR[cur]; if (s && s.back) { au('sfx', 'back'); s.back(); }
  }
  function nav(src, act) {
    au('start'); if (src !== 'kb') lastSrc = src;
    // Players are still hammering boost and item when a match ends: the results stay put until they have been seen.
    if ((cur === 'results' || cur === 'board') && src !== 'kb' && (act === 'back' || performance.now() < calm)) return;
    if (cur === 'join' && !layer && SCR.join.nav(src, act)) return;
    if (cur === 'play' && !layer) { if (act === 'start' || (src === 'kb' && act === 'back')) pause(); return; }
    if (cur === 'play' && layer && act === 'start') { if (layer.back) layer.back(); return; }
    const f = focusEl && root().contains(focusEl) ? focusEl : null;
    if (act === 'up' || act === 'down' || act === 'left' || act === 'right') {
      if ((act === 'left' || act === 'right') && f && f.dataset.lr && LR[f.dataset.lr]) { LR[f.dataset.lr](f, act === 'left' ? -1 : 1, src); au('sfx', 'move'); return; }
      return move(act);
    }
    if (act === 'tab' || act === 'untab') { const l = stops(), i = l.indexOf(f); if (l.length) setFocus(l[(i + (act === 'tab' ? 1 : -1) + l.length) % l.length]); return; }
    if (act === 'ok') return f ? activate(f, src) : restoreFocus();
    if (act === 'back') return back();
    if (act === 'start') { const p = root().querySelector('[data-primary]'); if (p && !p.disabled) activate(p, src); }
    if (act === 'x' && SCR[cur] && SCR[cur].x) SCR[cur].x(src);
    if (act === 'y' && SCR[cur] && SCR[cur].y) SCR[cur].y(src);
  }
  TT.input.nav(n => nav(n.src, n.act));
  const KEYS = { KeyW: ['k1', 'up'], KeyS: ['k1', 'down'], KeyA: ['k1', 'left'], KeyD: ['k1', 'right'], ShiftLeft: ['k1', 'ok'], KeyQ: ['k1', 'back'],
    ArrowUp: ['k2', 'up'], ArrowDown: ['k2', 'down'], ArrowLeft: ['k2', 'left'], ArrowRight: ['k2', 'right'], Enter: ['k2', 'ok'], NumpadEnter: ['k2', 'ok'], Backspace: ['k2', 'back'],
    Escape: ['kb', 'back'], Space: ['kb', 'start'], Tab: ['kb', 'tab'] };
  addEventListener('keydown', e => {
    const k = KEYS[e.code]; if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    e.preventDefault(); if (e.repeat && !/up|down|left|right/.test(k[1])) return;
    if (e.repeat && cur === 'join') return;
    nav(k[0], e.code === 'Tab' && e.shiftKey ? 'untab' : k[1]);
  });
  // Mouse: hover moves the focus, click does the thing, arrows inside steppers step.
  let mouseMoved = false;
  addEventListener('pointermove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 0) { const woke = !mouseMoved; mouseMoved = true; if (woke && root().contains(e.target)) onHover(e); } });
  const onHover = e => { if (!mouseMoved) return; const el = e.target.closest('[data-f]'); if (el && root().contains(el) && el !== focusEl) setFocus(el, true); };
  ui.addEventListener('pointerover', onHover); layerEl.addEventListener('pointerover', onHover);
  addEventListener('pointerdown', () => au('start'), true);
  addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); }); // keep DOM focus off buttons so Enter and Space stay ours
  const onClick = e => {
    const d = e.target.closest('[data-dir]');
    if (d) { const host = d.closest('[data-lr]'); if (host && LR[host.dataset.lr]) { LR[host.dataset.lr](host, +d.dataset.dir, 'mouse'); au('sfx', 'move'); } return; }
    const el = e.target.closest('[data-act],[data-lr]'); if (el && root().contains(el)) activate(el, lastSrc);
  };
  ui.addEventListener('click', onClick); layerEl.addEventListener('click', onClick);

  // ---------- screens ----------
  const ACT = {}, LR = {}, ON = {}, SCR = {};
  const btn = (f, act, label, extra) => `<button type="button" tabindex="-1" class="sign ${extra && extra.cls || ''}" data-f="${f}" data-act="${act}" ${extra && extra.attrs || ''}>${label}</button>`;
  const step = (f, lr, label, value, extra) => `<div class="step ${extra || ''}" data-f="${f}" data-lr="${lr}"><span class="lab">${label}</span><button type="button" tabindex="-1" data-dir="-1" aria-label="less">${ARW(-1)}</button><b class="val">${value}</b><button type="button" tabindex="-1" data-dir="1" aria-label="more">${ARW(1)}</button></div>`;
  const ARW = d => `<svg viewBox="0 0 16 16" class="arw"><path d="${d < 0 ? 'M10 3 L5 8 L10 13' : 'M6 3 L11 8 L6 13'}" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  // Bunting along the top of menu screens. Static on purpose: an animated layer over the WebGL canvas cost frames.
  const BUNT = () => { const y = x => 6 + 17 * Math.sin(Math.PI * ((x % 800) / 800)); return `<div class="bunting" aria-hidden="true"><svg viewBox="0 0 1600 60" preserveAspectRatio="none"><path d="M0 6 Q400 40 800 6 Q1200 40 1600 6" stroke="#173a40" stroke-width="2" fill="none" vector-effect="non-scaling-stroke"/></svg>${Array.from({ length: 24 }, (_, i) => { const x = i * 66 + 20; return `<i style="left:${(x / 16).toFixed(2)}%;top:${(y(x + 20) / 60 * 3.6).toFixed(2)}rem;background:${seatCol(i % 8)}"></i>`; }).join('')}</div>`; };
  function go(name, arg) {
    const was = cur; if (was && SCR[was].leave) SCR[was].leave(name);
    cur = name; layer = null; layerEl.innerHTML = ''; layerEl.className = '';
    if (SCR[name].enter) SCR[name].enter(arg, was);
    render();
    tellPhones();
    if (name !== 'play') { hudEl.hidden = true; tagsEl.innerHTML = ''; }
    if (!['play', 'results'].includes(name)) { au('music', 'menu'); for (const k in TT.net.seats) TT.net.toPad(+k, { t: 'state', s: 'lobby', color: seatCol(Math.max(0, slotOf('p' + k))), score: 0, place: 0 }); }
  }
  function render() {
    const s = SCR[cur]; ui.className = 'scr-' + cur; focusEl = null;
    ui.innerHTML = s.html(); mountPv(); restoreFocus(); tellPhones();
  }
  function openLayer(l) { layer = l; layerEl.className = 'on ' + (l.cls || ''); layerEl.innerHTML = `<div class="panel">${l.html()}</div>`; restoreFocus(); tellPhones(); }
  function closeLayer() { layer = null; layerEl.className = ''; layerEl.innerHTML = ''; restoreFocus(); tellPhones(); }

  // Title
  SCR.title = {
    enter(arg, was) { P = null; if (!M || M.kind !== 'bg' || G.w.phase === 'over') startBg(); },
    html: () => `${BUNT()}<h1 class="word" style="--n:${Math.max(6, NAME.length)}">${esc(NAME)}</h1>
      <nav class="menu">${qrCode()}${btn('party', 'party', 'Party', { attrs: 'data-first data-primary' })}${btn('season', 'season', 'Season')}${btn('settings', 'settings', 'Settings', { cls: 'small' })}</nav>`
  };
  const qrCode = () => { const n = TT.net.nets || [], x = n[Math.min(L.net, n.length - 1)]; return x ? `<div class="code">${x.qr}</div>` : ''; };
  ACT.party = () => go('join'); ACT.season = () => go('season'); ACT.settings = () => go('settings');

  // Join
  SCR.join = {
    enter() { L.total = Math.max(L.total, players()); },
    back: () => go('title'),
    html() {
      const nets = TT.net.nets || [], n = nets[Math.min(L.net, nets.length - 1)];
      const p = players(), bots = Math.max(0, Math.min(8, L.total) - p);
      let botLeft = bots, hintShown = false; const plan = {}; partySeats().forEach(x => { plan[x.slot] = x; });
      const cards = L.slots.map((s, i) => {
        const c = seatCol(i), st = `style="--s:${c};--si:${inkOn(c)}"`;
        if (!s) {
          const bot = botLeft-- > 0, hint = !bot && !hintShown; if (hint) hintShown = true;
          return `<div class="seat empty ${bot ? 'bot' : ''}" ${st}><header><b class="num">${i + 1}</b><span class="nm">${bot ? esc(plan[i] ? plan[i].name : 'Bot') : ''}</span>${bot ? GLYPH.b : ''}</header>
            ${bot ? `${plan[i] ? pv('seat' + i, plan[i].driver, plan[i].tub).replace('class="prev', 'class="prev ghost') : ''}<div class="skill">${SKILL[L.skill]}</div>` : hint ? `<div class="keys"><kbd class="pad">A</kbd><kbd>Shift</kbd><kbd>Enter</kbd></div>` : ''}</div>`;
        }
        const rows = s.kind === 'p' ? '' : `<ul class="rows">${ROWS.map((r, k) => {
          const v = r === 'driver' ? esc(DR[s.driver].name) : r === 'a' || r === 'b' ? `<i class="sw" style="background:${COLORS[s.tub[r]]}"></i>` : esc(r === 'p' ? PATTERNS[s.tub.p] : FLAGS[s.tub.f]);
          return `<li class="${k === s.row ? 'on' : ''}" data-lr="seat" data-slot="${i}" data-row="${k}"><button type="button" tabindex="-1" data-dir="-1" aria-label="previous">${ARW(-1)}</button><span>${v}</span><button type="button" tabindex="-1" data-dir="1" aria-label="next">${ARW(1)}</button></li>`;
        }).join('')}</ul>`;
        return `<div class="seat ${s.kind} ${s.off ? 'off' : ''}" ${st}><header><b class="num">${i + 1}</b><span class="nm">${esc(s.name)}</span>${GLYPH[s.kind]}</header>
          ${pv('seat' + i, s.driver, s.tub)}${rows}</div>`;
      }).join('');
      return `${BUNT()}<section class="qr">${n ? `<div class="code">${n.qr}</div><div class="addr">${esc(n.url.replace(/^http:\/\//, ''))}</div>` : '<div class="code wait"></div>'}
          ${nets.length > 1 ? `<div class="nets">${nets.map((x, i) => btn('net' + i, 'net', esc(x.name), { cls: 'small' + (i === L.net ? ' sel' : ''), attrs: `data-i="${i}"` })).join('')}</div>` : ''}</section>
        <section class="seats">${cards}</section>
        <footer class="bar">${btn('back', 'back', ARW(-1), { cls: 'small icon', attrs: 'aria-label="back"' })}
          ${step('total', 'total', 'Cars', Math.min(8, L.total))}${step('skill', 'skill', 'Bots', SKILL[L.skill], bots ? '' : 'dim')}
          ${btn('next', 'next', 'Next', { cls: 'go', attrs: `data-first data-primary ${p ? '' : 'disabled'}` })}</footer>`;
    },
    nav(src, act) {
      if (src === 'kb') return false;
      const i = slotOf(src);
      if (i < 0) { if (act === 'ok' && src[0] !== 'p') { join(src); return true; } return false; }
      const s = L.slots[i];
      if (act === 'up' || act === 'down') { s.row = (s.row + (act === 'up' ? -1 : 1) + ROWS.length) % ROWS.length; au('sfx', 'move'); render(); }
      else if (act === 'left' || act === 'right') changeRow(s, s.row, act === 'left' ? -1 : 1);
      else if (act === 'ok') { s.row = (s.row + 1) % ROWS.length; au('sfx', 'move'); render(); }
      else if (act === 'back') leave(i);
      else if (act === 'start') ACT.next();
      else if (act === 'x') LR.total(null, 1);
      else if (act === 'y') LR.skill(null, 1);
      return true;
    },
    x: () => LR.total(null, 1), y: () => LR.skill(null, 1)
  };
  ACT.back = () => back();
  ACT.net = el => { L.net = +el.dataset.i; render(); };
  ACT.next = () => { if (!players()) { au('sfx', 'back'); return; } go('pick'); };
  LR.total = (el, d) => { const min = Math.max(2, players()); L.total = Math.max(min, Math.min(8, (L.total > 8 ? 8 : L.total) + d)); if (!el && L.total === 8 && d > 0) L.total = 8; store.set('tt.total', L.total); render(); };
  LR.skill = (el, d) => { L.skill = (L.skill + d + 3) % 3; store.set('tt.skill', L.skill); render(); };
  LR.seat = (el, d) => { const s = L.slots[+el.dataset.slot]; if (!s || s.kind === 'p') return; s.row = +el.dataset.row; changeRow(s, s.row, d); };

  // Mode and arena
  let previewT = 0;
  function preview() { clearTimeout(previewT); previewT = setTimeout(() => { if (cur === 'pick' && (!M || M.kind === 'bg') && G.w && !pick.mix && (G.w.mode.id !== pick.mode || G.w.arena.id !== pick.arena || !!M.opts.teams !== sides(pick.mode))) startBg(pick.mode, pick.arena); }, 350); }
  SCR.pick = {
    enter() { fixPick(); preview(); },
    back: () => go('join'),
    html() {
      const mix = pick.mix, m = mix ? { name: 'Mix' } : TT.modes[pick.mode], ar = mix ? [] : arenasFor(m), on = mix ? 'mix' : pick.mode;
      return `<div class="pickhead"><h2 class="big">${esc(m.name)}${party() && P.i ? ` <span>${P.i + 1}/${P.of}</span>` : ''}</h2></div>
        <section class="board">
          <div class="row modes">${[{ id: 'mix', name: 'Mix' }, ...modeList()].map(x => btn('m-' + x.id, 'mode', esc(x.name), { cls: x.id === on ? 'sel' : '', attrs: `data-id="${x.id}" data-onfocus="mode" ${x.id === on ? 'data-first' : ''}` })).join('')}</div>
          <div class="row arenas"${mix ? ' hidden' : ''}>${ar.map(a => btn('a-' + a.id, 'arena', esc(a.name), { cls: a.id === pick.arena ? 'sel' : '', attrs: `data-id="${a.id}" data-onfocus="arena"` })).join('')}</div>
          <div class="row end">${btn('back', 'back', ARW(-1), { cls: 'small icon', attrs: 'aria-label="back"' })}${m.either ? step('sides', 'sides', 'Sides', pick.teams ? 'Teams' : 'Solo') : ''}${party() && P.i ? '' : step('games', 'games', 'Games', L.games)}${btn('play', 'play', 'Play', { cls: 'go', attrs: 'data-primary' })}</div>
        </section>`;
    }
  };
  ON.mode = el => { if ((pick.mix ? 'mix' : pick.mode) === el.dataset.id) return; pickMode(el.dataset.id); const k = el.dataset.f; render(); setFocus(ui.querySelector(`[data-f="${k}"]`), true); preview(); };
  ON.arena = el => { if (pick.arena === el.dataset.id) return; pickArena(el.dataset.id); ui.querySelectorAll('.arenas .sign').forEach(b => b.classList.toggle('sel', b === el)); preview(); };
  ACT.mode = () => setFocus(ui.querySelector('.arenas .sel') || ui.querySelector('[data-f="play"]'));
  LR.sides = () => { pick.teams = !pick.teams; store.set('tt.pick', pick); render(); if (cur === 'pick') preview(); };
  ACT.arena = () => setFocus(ui.querySelector('[data-f="play"]'));
  LR.games = (el, d) => { L.games = Math.max(1, Math.min(10, L.games + d)); store.set('tt.games', L.games); render(); };
  ACT.play = () => { fixPick(); if (!party() || !P.i) P = { of: L.games, i: 0, rows: {}, seen: [] }; P.mix = !!pick.mix; P.seen = P.seen || []; const g = P.mix ? mixNext() : { mode: pick.mode, arena: pick.arena, teams: sides(pick.mode) }; keep(); if (run('party', Object.assign(g, { seats: partySeats() }))) go('play'); };

  // Match
  SCR.play = { html: () => '', back() {} };
  function pause() {
    G.paused = true; TT.talk.stop(); au('sfx', 'back');
    openLayer({ id: 'pause', cls: 'pause', back: resume, html: () => `<h2 class="big">Paused</h2><div class="col">${btn('resume', 'resume', 'Resume', { attrs: 'data-first data-primary' })}${btn('restart', 'restart', 'Restart')}${btn('quit', 'quit', 'Quit')}</div>` });
  }
  function resume() { closeLayer(); G.paused = false; }
  function unplugged(s) {
    G.paused = true; TT.talk.stop(); au('sfx', 'back'); const n = +s.src.slice(1);
    openLayer({ id: 'unplug', cls: 'pause', pad: n, back: resume, html: () => `<h2 class="big">${chip(s.slot, s.name)}</h2><p class="lost">${GLYPH.g}<span>Controller unplugged</span></p><div class="col">${btn('resume', 'resume', 'Bot drives', { attrs: 'data-first data-primary' })}${btn('quit', 'quit', 'Quit')}</div>` });
    s.src = null; M.unplugged = { slot: s.slot, pad: n, seat: s };
  }
  addEventListener('gamepadconnected', e => { if (M && M.unplugged && M.unplugged.pad === e.gamepad.index && !M.unplugged.seat.src) { M.unplugged.seat.src = 'g' + e.gamepad.index; M.unplugged = null; if (layer && layer.id === 'unplug') resume(); } });
  ACT.resume = () => resume();
  ACT.restart = () => { closeLayer(); if (M) { const o = M.opts, k = M.kind; if (k === 'season' && SEASON.run()) run('season', SEASON.match()); else run(k, Object.assign({}, o, { seats: o.seats.map(s => Object.assign({}, s)) })); } };
  ACT.quit = () => { closeLayer(); G.paused = false; const k = M && M.kind; if (k === 'party' && party() && P.i) return ACT.finish(); M = null; P = null; keep(); startBg(); go(k === 'season' ? 'season' : 'title'); };

  // Results
  const outs = (w, t) => { if (!w.tubs.some(q => q.outs)) return ''; const [a, b] = w.mode.hp ? ['', ' repair'] : w.mode.id === 'fuse' ? ['', ' blast'] : w.mode.id === 'bays' ? ['', ' tow'] : ['', ' dip']; return `<i></i>${a}<em>${t.outs}</em>${b}${b && t.outs !== 1 ? 's' : ''}`; };
  SCR.results = {
    enter() { au('music', 'results'); settle(); },
    back() { ACT.change(); },
    html() {
      const w = G.w, rank = M.rank, pl = M.places, S = M.opts.seats, sea = M.kind === 'season' ? M.season : null, set = sea || M.set;
      const rows = rank.map(r => { const s = S[r.id], t = w.tubs[r.id];
        return `<li class="${pl[r.id] === 0 ? 'top' : ''}${w.mode.teams ? ' team' : ''}" style="--s:${seatCol(s.slot)}${w.mode.teams ? ';--t:' + (TEAM()[t.team] || 'transparent') : ''}"><b class="pl">${pl[r.id] + 1}</b>${chip(s.slot, s.name)}<span class="v">${esc(hudVal(w, t))}</span><span class="st"><em>${t.hits}</em> ${t.hits === 1 ? 'hit' : 'hits'}${outs(w, t)}</span>${set ? `<span class="gain">+${set.gained[r.id]}</span>` : ''}</li>`; }).join('');
      const table = set ? `<ol class="table">${set.table.map(e => `<li>${sea ? chip(S[e.id].slot, S[e.id].name) : chip(e.slot, e.name)}<b>${e.pts}</b></li>`).join('')}</ol>` : '';
      const acts = sea ? (sea.done ? btn('cupend', 'cupend', 'Cup result', { cls: 'go', attrs: 'data-first data-primary' }) : btn('nextmatch', 'nextmatch', 'Next match', { cls: 'go', attrs: 'data-first data-primary' }) + btn('quit', 'quit', 'Season'))
        : P.i >= P.of ? btn('finish', 'finish', 'Leaderboard', { cls: 'go', attrs: 'data-first data-primary' }) : btn('nextgame', 'nextgame', 'Next game', { cls: 'go', attrs: 'data-first data-primary' }) + btn('change', 'change', 'Change') + btn('finish', 'finish', 'Finish');
      const gl = teamGoals(w), tline = gl ? `<p class="tline"><b class="tg" style="--t:${TEAM()[0]}">${gl[0]}</b><b class="tg" style="--t:${TEAM()[1]}">${gl[1]}</b></p>` : '';
      const head = sea ? `${esc(SEASON.cups[SEASON.run() ? SEASON.run().cup : sea.result.cup].name)} <span>${(SEASON.run() ? SEASON.run().i : SEASON.cups[sea.result.cup].m.length)}/${SEASON.cups[SEASON.run() ? SEASON.run().cup : sea.result.cup].m.length}</span>` : `${esc(w.mode.name)} <span>${P.i}/${P.of}</span>`;
      return `<section class="results"><h2 class="big">${head}</h2>${tline}<div class="cols"><ol class="rank">${rows}</ol>${table}</div><nav class="menu">${acts}</nav></section>`;
    }
  };
  // The end of a party: the top three on the podium, everyone else beside it.
  let calm = 0; const settle = () => { calm = performance.now() + 2500; setTimeout(tellPhones, 2550); };
  SCR.board = {
    enter() { P.done = true; keep(); au('music', 'results'); settle(); },
    back() { ACT.title(); },
    html() {
      const t = standings(), top = [t[1], t[0], t[2]].filter(Boolean), rest = t.slice(3);
      return `${BUNT()}<section class="podium">${top.map(e => `<div class="stand s${t.indexOf(e)}" style="--s:${seatCol(e.slot)};--si:${inkOn(seatCol(e.slot))}">${pv('top' + e.slot, e.driver, e.tub)}<div class="block"><b class="num">${e.place + 1}</b><span class="nm">${esc(e.name)}</span><span class="pts">${e.pts}</span></div></div>`).join('')}</section>
        ${rest.length ? `<ol class="rest">${rest.map(e => `<li><b class="pl">${e.place + 1}</b>${chip(e.slot, e.name)}<b class="v">${e.pts}</b></li>`).join('')}</ol>` : ''}
        <footer class="bar">${btn('again', 'again', 'Play again', { cls: 'go', attrs: 'data-first data-primary' })}${btn('change', 'change', 'Change')}${btn('title', 'title', 'Title', { cls: 'small' })}</footer>`;
    }
  };
  ACT.finish = () => { M = null; bgPick(); go('board'); };
  ACT.again = () => { P = null; ACT.play(); };
  ACT.nextgame = () => { const o = P.mix ? mixNext() : M.opts; keep(); if (run('party', { mode: o.mode, arena: o.arena, teams: o.teams, seats: partySeats() })) go('play'); };
  ACT.change = () => { bgPick(); go('pick'); };
  ACT.players = () => { startBg(); go('join'); };
  ACT.title = () => { P = null; keep(); startBg(); go('title'); };
  ACT.nextmatch = () => { P = null; const m = SEASON.match(); if (m && run('season', m)) go('play'); };
  ACT.cupend = () => go('cup', M.season.result);

  // Season
  const me = () => { const s = store.get('tt.me', null) || { driver: 0, tub: { a: 0, b: 3, p: 1, f: 1 } }; s.tub = fixLook(s.tub); s.driver %= DR.length; return s; };
  SCR.season = {
    back: () => go('title'),
    html() {
      const p = me(), st = SEASON.state(), r = SEASON.run();
      const rows = ROWS.map((k, i) => step('me' + i, 'me', '', k === 'driver' ? esc(DR[p.driver].name) : k === 'a' || k === 'b' ? `<i class="sw" style="background:${COLORS[p.tub[k]]}"></i>` : esc(k === 'p' ? PATTERNS[p.tub.p] : FLAGS[p.tub.f]), '" data-row="' + i)).join('');
      const cups = SEASON.cups.map((c, i) => {
        const open = SEASON.isOpen(i), best = st.best[i], live = r && r.cup === i;
        return `<button type="button" tabindex="-1" class="cup ${open ? '' : 'locked'} ${best === 0 ? 'gold' : ''}" data-f="cup${i}" data-act="cup" data-i="${i}" ${open ? '' : 'disabled'} ${live || (!r && open && (i === 0 || best == null)) ? 'data-first' : ''}>
          <b class="cn">${esc(c.name)}</b><span class="ms">${c.m.map((x, k) => { const q = SEASON._resolve(x, k + i), mm = q && TT.modes[q.mode], aa = q && TT.arenas[q.arena]; return mm ? `<span>${esc(mm.name)}</span>` : ''; }).join('')}</span>
          <span class="medal">${!open ? '<svg viewBox="0 0 24 24" class="lock"><rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" stroke="currentColor" stroke-width="2.4" fill="none"/></svg>' : ''}${live ? `<em>${r.i + 1}/${c.m.length}</em>` : best != null ? `<em class="p${best}">${ORD[best]}</em>` : ''}</span></button>`;
      }).join('');
      return `${BUNT()}<h2 class="big seasonh">Season</h2><section class="me" style="--s:${seatCol(0)}">${pv('me', p.driver, p.tub)}<div class="col">${rows}</div></section>
        <section class="cups">${cups}</section><footer class="bar">${btn('back', 'back', ARW(-1), { cls: 'small icon', attrs: 'aria-label="back"' })}</footer>`;
    }
  };
  LR.me = (el, d) => {
    const p = me(), k = ROWS[+el.dataset.row], cyc = (list, v) => { const i = list.indexOf(v); return list[((i < 0 ? 0 : i) + d + list.length) % list.length]; };
    if (k === 'driver') p.driver = (p.driver + d + DR.length) % DR.length; else p.tub[k] = cyc(unlocked(k === 'a' || k === 'b' ? 'c' : k), p.tub[k]);
    store.set('tt.me', p); render();
  };
  ACT.cup = (el, src) => {
    const i = +el.dataset.i; if (!SEASON.isOpen(i)) return;
    let s = src && src !== 'mouse' && src !== 'kb' ? src : null;
    if (!s) { const g = pads().find(p => p && p.connected); s = g ? 'g' + g.index : 'k1'; }
    if (s[0] === 'p') s = 'k1';
    const p = me(); if (SEASON.run() && SEASON.run().cup !== i) SEASON.quit();
    SEASON.start(i, { name: DR[p.driver].name, driver: p.driver, tub: p.tub, src: s });
    if (SEASON.run().player.src !== s) SEASON.run().player.src = s;
    ACT.nextmatch();
  };
  SCR.cup = {
    enter(res) { this.res = res; if (res && res.unlocked.length) au('sfx', 'unlock'); },
    back: () => go('season'),
    html() {
      const r = this.res, c = SEASON.cups[r.cup];
      const un = r.unlocked.map(u => `<li>${pv('unl' + u.kind + u.i, me().driver, Object.assign({}, me().tub, { [u.kind === 'c' ? 'a' : u.kind]: u.i }))}${u.kind === 'c' ? `<i class="sw" style="background:${COLORS[u.i]}"></i>` : `<span>${esc(u.kind === 'p' ? PATTERNS[u.i] : FLAGS[u.i])}</span>`}</li>`).join('');
      return `${BUNT()}<section class="cupend"><h2 class="big">${esc(c.name)}</h2><b class="place p${r.place}">${ORD[r.place]}</b>${un ? `<ul class="unl">${un}</ul>` : ''}<nav class="menu">${btn('season', 'season', 'Season', { cls: 'go', attrs: 'data-first data-primary' })}</nav></section>`;
    }
  };

  // Settings
  SCR.settings = {
    back: () => go('title'),
    html() {
      const v = Math.round((au('getVol') == null ? .8 : au('getVol')) * 10), mu = !!au('muted');
      return `${BUNT()}<section class="settings"><h2 class="big">Settings</h2><div class="col">
        ${step('vol', 'vol', 'Volume', `<span class="meter">${Array.from({ length: 10 }, (_, i) => `<i class="${i < v ? 'on' : ''}"></i>`).join('')}</span>`, '" data-first="')}
        ${btn('mute', 'mute', mu ? 'Sound off' : 'Sound on')}${btn('talk', 'talk', TT.talk.off ? 'Announcers off' : 'Announcers on')}${btn('full', 'full', document.fullscreenElement ? 'Window' : 'Full screen')}
        ${btn('reset', 'reset', this.sure ? 'Reset season?' : 'Reset season', { cls: this.sure ? 'warn' : '' })}${btn('back', 'back', 'Back', { cls: 'small' })}</div></section>`;
    },
    leave() { this.sure = false; }
  };
  LR.vol = (el, d) => { const v = Math.max(0, Math.min(10, Math.round((au('getVol') == null ? .8 : au('getVol')) * 10) + d)); au('vol', v / 10); if (v > 0 && au('muted')) au('mute', false); render(); };
  ACT.mute = () => { au('mute', !au('muted')); render(); };
  ACT.talk = () => { TT.talk.toggle(); render(); };
  ACT.full = () => { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); if (p && p.then) p.then(render, () => {}); };
  ACT.reset = () => { if (!SCR.settings.sure) { SCR.settings.sure = true; render(); return; } SEASON.reset(); SCR.settings.sure = false; render(); };
  addEventListener('fullscreenchange', () => { if (cur === 'settings') render(); });

  // ---------- phones ----------
  TT.net.on('room', () => { if (cur === 'join' || cur === 'title') render(); });
  TT.net.on('seats', () => { L.slots.forEach(s => { if (s && s.kind === 'p' && !TT.net.seats[+s.src.slice(1)]) s.off = true; }); for (const k in TT.net.seats) seatPhone(Object.assign({ seat: +k }, TT.net.seats[k])); if (cur === 'join') render(); else if (cur === 'title' && L.slots.some(s => s && s.kind === 'p' && !s.off)) go('join'); });
  for (const t of ['joined', 'look', 'back']) TT.net.on(t, m => { seatPhone(m); if (cur === 'join') render(); else if (cur === 'title') go('join'); });
  TT.net.on('drop', m => { const i = slotOf('p' + m.seat); if (i >= 0) { L.slots[i].off = true; if (cur === 'join') render(); tellPhones(); } });
  TT.net.on('left', m => { const i = slotOf('p' + m.seat); if (i >= 0) { L.slots[i] = null; au('sfx', 'leave'); if (cur === 'join') render(); tellPhones(); } });
  // Phones steer cars with the stick and buttons, and steer the menus only through plain named buttons on their own menu
  // screen. The first connected phone holds those buttons; anyone may pause and resume.
  const sent = {}; let tellT = 0;
  const lead = () => L.slots.findIndex(s => s && s.kind === 'p' && !s.off);
  const inSetup = () => !layer && ['title', 'join', 'pick'].includes(cur);
  function menuFor(i) {
    const s = L.slots[i], boss = i === lead(), by = lead() >= 0 ? L.slots[lead()].name : '', seated = M && M.opts.seats.some(x => x.src === s.src), base = { t: 'menu', boss, by };
    if (cur === 'play') return Object.assign(base, { at: layer ? 'paused' : seated ? 'play' : 'next' });
    if (cur === 'results' && M && M.kind === 'party') return Object.assign(base, performance.now() < calm ? { at: 'hold' } : { at: 'results', last: P.i >= P.of });
    if (cur === 'board') { const e = standings().find(x => x.slot === i); return Object.assign(base, performance.now() < calm ? { at: 'hold' } : { at: 'board', place: e ? e.place + 1 : 0, pts: e ? e.pts : 0 }); }
    if (!inSetup()) return Object.assign(base, { at: 'away' });
    const names = l => l.map(x => [x.id, x.name]);
    return Object.assign(base, { at: 'setup', mode: pick.mix ? 'mix' : pick.mode, arena: pick.arena, modes: [['mix', 'Mix'], ...names(modeList())], arenas: pick.mix ? [] : names(arenasFor(TT.modes[pick.mode])), total: Math.max(Math.min(8, L.total), players()), skill: SKILL[L.skill], games: L.games, sides: !pick.mix && TT.modes[pick.mode].either ? (pick.teams ? 'Teams' : 'Solo') : '', game: party() && P.i ? P.i + 1 : 0, of: party() ? P.of : 0 });
  }
  function tellPhones() {
    clearTimeout(tellT); tellT = setTimeout(() => {
      keep(); L.slots.forEach((s, i) => { if (!s || s.kind !== 'p' || s.off) return; const n = +s.src.slice(1), m = menuFor(i), k = JSON.stringify(m); if (sent[n] !== k && TT.net.toPad(n, m)) sent[n] = k; });
    }, 30);
  }
  TT.net.on('down', () => { for (const k in sent) delete sent[k]; });
  TT.net.on('menu', m => {
    const i = slotOf('p' + m.seat); if (i < 0) return; const [a, v] = String(m.v).split(':'); au('start');
    if (a === 'pause') { if (cur === 'play' && !layer && inMatch() && M.opts.seats.some(x => x.src === 'p' + m.seat)) pause(); return; }
    if (a === 'resume') { if (cur === 'play' && layer && layer.back) layer.back(); return; }
    if (i !== lead()) return;
    if (a === 'quit') { if (cur === 'play' && layer) ACT.quit(); return; }
    if (inSetup()) {
      if (a === 'play') return ACT.play();
      if (a === 'sides') { if (!pick.mix && TT.modes[pick.mode].either) { LR.sides(); au('sfx', 'move'); if (cur !== 'pick') go('pick'); } return; }
      if (a === 'total' || a === 'skill' || a === 'games') return LR[a](null, v === '-1' ? -1 : 1);
      if (a === 'mode' && (v === 'mix' || modeList().some(x => x.id === v))) pickMode(v); else if (a === 'arena' && !pick.mix && arenasFor(TT.modes[pick.mode]).some(x => x.id === v)) pickArena(v); else return;
      au('sfx', 'move'); if (cur === 'pick') { render(); preview(); } else go('pick');
      return;
    }
    if (performance.now() < calm) return;
    if (cur === 'results' && M.kind === 'party') { if (a === 'next') P.i >= P.of ? ACT.finish() : ACT.nextgame(); else if (a === 'change' && P.i < P.of) ACT.change(); else if (a === 'finish') ACT.finish(); }
    else if (cur === 'board') { if (a === 'again') ACT.again(); else if (a === 'change') ACT.change(); }
  });

  // ---------- frame loop for the shell ----------
  let last = performance.now();
  (function frame(now) {
    requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (cur === 'play' && !G.paused) { tickHud(dt); if (M && M.kind !== 'bg') TT.talk.step(dt, G.w); }
    if (cur === 'join') { // a controller that vanished in the lobby gives its seat back
      L.slots.forEach((s, i) => { if (s && s.kind === 'g' && !padOn(+s.src.slice(1))) { L.slots[i] = null; render(); } });
    }
  })(last);

  // ---------- boot ----------
  document.title = NAME; G.boot(document.getElementById('c')); TT.net.open();
  document.fonts && document.fonts.ready.then(() => { if (cur && cur !== 'play') { const f = focusEl && focusEl.dataset.f; render(); } });
  // The TV must not go to sleep while everyone is on phones: to the laptop, that looks like nobody is there.
  const awake = () => { if (!document.hidden && navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); };
  document.addEventListener('visibilitychange', awake); awake();
  // A refresh in the middle of a party comes back to the same players and points, ready to go on.
  let was = null; try { was = JSON.parse(sessionStorage.getItem('tt.party')); } catch (e) { /* nothing kept */ }
  if (was && Array.isArray(was.slots)) was.slots.forEach((s, i) => { if (s && i < 8) L.slots[i] = s; });
  if (was && was.P && !was.P.done && was.P.i < was.P.of) { P = was.P; bgPick(); go(P.i ? 'pick' : 'join'); }
  else { startBg(); go('title'); }
  TT.ui = { go, nav, state: () => ({ screen: cur, layer: layer && layer.id, focus: focusEl && focusEl.dataset.f, slots: L.slots.map(s => s && { src: s.src, name: s.name, driver: s.driver, tub: s.tub, row: s.row }), total: L.total, skill: L.skill, games: L.games, party: P, pick: Object.assign({}, pick), match: M && { kind: M.kind, done: !!M.done } }) };
})();
