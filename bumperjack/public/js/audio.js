// Game audio. Everything is synthesized live with WebAudio: no files, no network.
// Original sounds and original pier band tunes. Before start() every call is a silent no-op.
(function () {
  const TT = window.TT = window.TT || {};
  const AC = window.AudioContext || window.webkitAudioContext;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* private mode */ } }
  };

  const CAP = 24, MUSIC_LEVEL = .35, SFX_LEVEL = .8, LOOK = .12;
  // [max simultaneous voices of this name, minimum seconds between triggers]
  const RULES = {
    hit: [6, .04], wall: [4, .05], drop: [3, .06], shake: [1, .25], boost: [4, .06], fall: [4, .05], splash: [4, .05],
    land: [4, .04], pickup: [3, .05], item: [4, .04], goal: [2, .3], ko: [3, .08], count: [2, .1], go: [1, .2],
    win: [1, .5], round: [2, .2], join: [4, .04], leave: [3, .05], move: [2, .03], ok: [2, .05], back: [2, .05],
    unlock: [2, .1], reverse: [2, .15], gull: [3, .12],
    pearl: [3, .05], spill: [2, .12], paint: [2, .09], swoop: [2, .15], mark: [2, .12],
    boing: [3, .08], horn: [1, .4], launch: [3, .1], tangle: [2, .12], sink: [2, .15], tear: [2, .1], spawn: [2, .12],
    puck: [4, .035], faceoff: [1, .3], sudden: [1, .6],
    take: [2, .1], flagup: [2, .15], flagdrop: [2, .15], flaghome: [2, .2], crown: [1, .5], moving: [1, .5], moved: [1, .5], wreck: [3, .1], saw: [2, .3], sawgo: [2, .3], sawhit: [2, .15],
    fuse: [2, .15], pass: [2, .1], boom: [2, .1], tick: [1, .09], rust: [2, .15], charge: [2, .07], full: [2, .4], bank: [2, .06], power: [2, .2], bat: [2, .08], pin: [4, .03], strike: [1, .5], buzzer: [1, .5], puff: [2, .2]
  };

  let vol = parseFloat(store.get('tt.vol')); if (!(vol >= 0 && vol <= 1)) vol = .8;
  let isMuted = store.get('tt.mute') === '1';
  let ctx = null, master = null, sfxBus = null, musicBus = null, duck = null, talkBus = null, hushGain = null, talking = null, noiseBuf = null, tap = null, tapBuf = null;
  let started = false, timer = 0, want = null, uWant = 0, uCur = 0;
  const voices = [], last = {}, players = [];

  // ---------- core graph ----------
  function init() {
    if (!AC) return false;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; return false; } }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = .002; comp.release.value = .15;
    master = ctx.createGain(); master.gain.value = level();
    const out = ctx.createGain(); out.gain.value = .85;
    master.connect(comp); comp.connect(out); out.connect(ctx.destination);
    tap = out;
    musicBus = ctx.createGain(); musicBus.gain.value = MUSIC_LEVEL;
    duck = ctx.createGain(); duck.gain.value = 1;
    musicBus.connect(duck); duck.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = SFX_LEVEL; sfxBus.connect(master);
    talkBus = ctx.createGain(); talkBus.gain.value = 1.7; talkBus.connect(master); hushGain = ctx.createGain(); duck.disconnect(); duck.connect(hushGain); hushGain.connect(master);
    const n = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    timer = setInterval(tick, 25);
    return true;
  }
  const level = () => isMuted ? 0 : vol;
  function applyLevel() { if (master) { const now = ctx.currentTime; master.gain.cancelScheduledValues(now); master.gain.setTargetAtTime(level(), now, .03); } }
  const ready = () => !!ctx && started && ctx.state !== 'closed';
  const T = () => ctx.currentTime + .005;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  // Click-free envelope: from near silence, up, then exponential back to near silence.
  function env(p, t, a, peak, dur) {
    p.setValueAtTime(.0001, t); p.linearRampToValueAtTime(Math.max(peak, .0002), t + a);
    p.exponentialRampToValueAtTime(.0001, t + Math.max(dur, a + .01));
  }

  // ---------- sfx voices ----------
  function voice(name, pan, dur) {
    const now = ctx.currentTime, r = RULES[name] || [3, .05];
    if (last[name] != null && now - last[name] < r[1] && now >= last[name]) return null;
    last[name] = now;
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end + 1 < now) fin(voices[i]); // safety net
    let same = 0, oldest = null;
    for (const v of voices) if (v.name === name) { same++; if (!oldest) oldest = v; }
    if (same >= r[0]) steal(oldest);
    while (voices.length >= CAP) steal(voices[0]);
    const out = ctx.createGain(); out.gain.value = 1;
    const v = { name, out, nodes: [out], srcs: [], live: 0, done: false, end: now + dur };
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); out.connect(p); p.connect(sfxBus); v.nodes.push(p); }
    else out.connect(sfxBus);
    voices.push(v);
    return v;
  }
  function track(v, s, t, stop, off) {
    v.srcs.push(s); v.live++;
    s.onended = () => { if (--v.live <= 0) fin(v); };
    if (off) s.start(t, off); else s.start(t);
    s.stop(stop); if (stop > v.end) v.end = stop;
  }
  function fin(v) {
    if (v.done) return; v.done = true;
    for (const s of v.srcs) { try { s.disconnect(); } catch (e) { /* gone */ } }
    for (const n of v.nodes) { try { n.disconnect(); } catch (e) { /* gone */ } }
    const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1);
  }
  function steal(v) {
    const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1);
    const now = ctx.currentTime, g = v.out.gain;
    try { g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + .02); } catch (e) { /* ignore */ }
    for (const s of v.srcs) { try { s.stop(now + .03); } catch (e) { /* already stopped */ } }
  }
  // o: {f1: end freq, ft: glide time, a: attack, to: destination, flt: [type, f0, f1, q], det: cents}
  function tone(v, type, f, t, dur, peak, o) {
    o = o || {};
    const s = ctx.createOscillator(), g = ctx.createGain(); s.type = type;
    s.frequency.setValueAtTime(f, t);
    if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + (o.ft || dur));
    if (o.det) s.detune.value = o.det;
    env(g.gain, t, o.a || .004, peak, dur);
    if (o.flt) {
      const fl = ctx.createBiquadFilter(); fl.type = o.flt[0]; fl.frequency.setValueAtTime(o.flt[1], t);
      if (o.flt[2]) fl.frequency.exponentialRampToValueAtTime(o.flt[2], t + dur); fl.Q.value = o.flt[3] || .7;
      s.connect(fl); fl.connect(g); v.nodes.push(fl);
    } else s.connect(g);
    g.connect(o.to || v.out); v.nodes.push(g);
    track(v, s, t, t + Math.max(dur, (o.a || .004) + .01) + .03);
    return s;
  }
  // o: {f1, ft, q, a, gate: true leaves the gain flat at 1 for custom automation}
  function noise(v, t, dur, peak, type, f0, o) {
    o = o || {};
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + (o.ft || dur)); f.Q.value = o.q || .8;
    const g = ctx.createGain();
    if (o.gate) g.gain.setValueAtTime(.0001, t); else env(g.gain, t, o.a || .003, peak, dur);
    s.connect(f); f.connect(g); g.connect(v.out); v.nodes.push(f, g);
    track(v, s, t, t + dur + .03, Math.random() * 1.5);
    return g;
  }
  function lfo(v, type, rate, depth, param, t, stop) {
    const l = ctx.createOscillator(), lg = ctx.createGain(); l.type = type; l.frequency.setValueAtTime(rate, t);
    lg.gain.setValueAtTime(depth, t); l.connect(lg); lg.connect(param); v.nodes.push(lg); track(v, l, t, stop);
    return { l, lg };
  }
  function duckMusic(p) {
    if (!duck) return; const now = ctx.currentTime, g = duck.gain;
    g.cancelScheduledValues(now); g.setTargetAtTime(1 - .4 * p, now, .01); g.setTargetAtTime(1, now + .09, .25);
  }
  function hsh(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ---------- item recipes ----------
  const ITEM = {
    zap(v, t, b, up, h) { const d = .18 + (h & 7) * .02; tone(v, 'square', b * 2, t, d, .1, { f1: up ? b * 6 : b * .5, flt: ['lowpass', 3200] }); tone(v, 'sine', b * 3, t, d * .6, .06, { f1: up ? b * 8 : b }); },
    boing(v, t, b, up, h) {
      const s = tone(v, 'sine', b, t, .5, .26, { f1: up ? b * 1.5 : b * .7, ft: .45 });
      const m = lfo(v, 'sine', 11 + (h & 7), b * .35, s.frequency, t, t + .53); m.lg.gain.setTargetAtTime(1, t, .12);
    },
    pop(v, t, b, up) { noise(v, t, .06, .32, 'bandpass', 1600, { q: 1.2 }); tone(v, 'sine', up ? b : b * 2, t, .16, .26, { f1: up ? b * 3 : b * .5 }); },
    warble(v, t, b, up, h) {
      const s = tone(v, 'triangle', b * 1.5, t, .42, .18, { f1: up ? b * 2.2 : b, a: .02 });
      lfo(v, 'sine', 18 + (h & 15), b * .3, s.frequency, t, t + .45);
    },
    arp(v, t, b, up, h) {
      const sets = [[0, 4, 7], [0, 5, 9], [0, 3, 7, 12], [0, 7, 12], [0, 2, 4, 7]], iv = sets[h % sets.length];
      const seq = up ? iv : iv.slice().reverse();
      seq.forEach((x, i) => tone(v, 'square', b * 2 * Math.pow(2, x / 12), t + i * .06, .09, .08, { flt: ['lowpass', 2600] }));
    },
    swoosh(v, t, b, up) {
      noise(v, t, .36, .26, 'bandpass', up ? 400 : 3200, { f1: up ? 3200 : 400, q: 2, a: .06 });
      tone(v, 'sine', b, t, .3, .1, { f1: up ? b * 2 : b * .5, a: .05 });
    }
  };
  const FAMILIES = ['zap', 'boing', 'pop', 'warble', 'arp', 'swoosh'];
  const SPECIAL = [
    [/horn|honk|fog|toot/, (v, t) => { tone(v, 'sawtooth', 175, t, .6, .14, { a: .04, flt: ['lowpass', 1100] }); tone(v, 'sawtooth', 220, t, .6, .12, { a: .04, flt: ['lowpass', 1100] }); }],
    [/bomb|mine|boom|cannon|blast|firework|rocket|depth/, (v, t) => { tone(v, 'sine', 95, t, .5, .5, { f1: 34 }); noise(v, t, .6, .42, 'lowpass', 1400, { f1: 180 }); }],
    [/spring|bounce|jump|boing|hop/, (v, t, b, up, h) => ITEM.boing(v, t, 190, true, h)],
    [/shield|bubble|guard|soap/, (v, t) => {
      noise(v, t, .5, .05, 'highpass', 5000, { a: .08 });
      for (let i = 0; i < 4; i++) { const f = 420 + i * 160; tone(v, 'sine', f, t + i * .07, .07, .12, { f1: f * 2.4 }); }
    }],
    [/kelp|weed|net/, (v, t) => { noise(v, t, .35, .2, 'bandpass', 900, { f1: 2400, q: 1.5, a: .04 }); tone(v, 'triangle', 200, t, .3, .1, { f1: 120 }); }],
    [/magnet|hook|anchor|chain|clamp/, (v, t) => { tone(v, 'triangle', 380, t, .4, .2); tone(v, 'sine', 1015, t, .3, .08); noise(v, t, .05, .2, 'bandpass', 3000, { q: 3 }); }]
  ];

  // ---------- sfx recipes ----------
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
  const SFX = {
    hit(o) {
      const p = clamp(o.power == null ? .5 : +o.power || 0, 0, 1), v = voice('hit', o.pan, .2 + .5 * p); if (!v) return;
      const t = T(), r = 1 + (Math.random() - .5) * .08;
      // rubber bumper thud: low, round, short pitch drop
      tone(v, 'sine', (125 - 30 * p) * r, t, .12 + .12 * p, .34 + .32 * p, { f1: 58 * r, ft: .09 });
      tone(v, 'triangle', 220 * r, t, .07 + .05 * p, .12 + .14 * p, { f1: 120 * r, ft: .06, flt: ['lowpass', 650] });
      // chassis clank and metal rattle, growing with power
      if (p > .25) { const f = 480 * r; tone(v, 'sine', f, t + .01, .08 + .22 * p, .1 * p, { f1: f * .97 }); tone(v, 'sine', f * 2.93, t + .01, .05 + .12 * p, .06 * p); }
      if (p > .4) {
        const g = noise(v, t + .02, .1 + .4 * p, 0, 'bandpass', 3600, { q: 2.5, gate: true }).gain;
        let k = t + .03; const n = 2 + Math.round(6 * p);
        for (let i = 0; i < n; i++) { const pk = (.08 + .2 * p) * (1 - i / (n + 1)); g.setValueAtTime(.0001, k); g.linearRampToValueAtTime(pk, k + .002); g.linearRampToValueAtTime(.0001, k + .014); k += rnd(.025, .05); }
      }
      if (p > .6) duckMusic(p);
    },
    boost(o) {
      const v = voice('boost', o.pan, .55); if (!v) return; const t = T();
      // electric motor whirr rising in pitch
      tone(v, 'sawtooth', 170, t, .48, .1, { f1: 600, ft: .42, a: .05, flt: ['bandpass', 900, 2200, 2] });
      tone(v, 'sine', 340, t, .45, .045, { f1: 1200, ft: .42, a: .05 });
      // spark crackle: a few filtered noise pops
      const g = noise(v, t, .3, 0, 'highpass', 4200, { q: 1, gate: true }).gain;
      let k = t + .01;
      for (let i = 0; i < 5; i++) { g.setValueAtTime(.0001, k); g.linearRampToValueAtTime(rnd(.12, .25), k + .001); g.linearRampToValueAtTime(.0001, k + .008); k += rnd(.025, .06); }
    },
    wall(o) {
      const p = clamp(o.power == null ? .5 : +o.power || 0, 0, 1), v = voice('wall', o.pan, .2); if (!v) return;
      const t = T(), r = 1 + (Math.random() - .5) * .06;
      // rubber bumper against the rail: duller and shorter than a car to car hit
      tone(v, 'sine', 95 * r, t, .1 + .06 * p, .28 + .3 * p, { f1: 55 * r, ft: .08 });
      tone(v, 'triangle', 180 * r, t, .06 + .03 * p, .1 + .12 * p, { f1: 110 * r, flt: ['lowpass', 420] });
      noise(v, t, .04 + .02 * p, .08 + .14 * p, 'lowpass', 700);
      if (p > .6) tone(v, 'triangle', 790 * r, t + .01, .1, .05 * p);
    },
    fall(o) {
      const v = voice('fall', o.pan, 1); if (!v) return; const t = T();
      const s = tone(v, 'sine', 1250, t, .95, .2, { a: .03 }), fr = s.frequency;
      fr.cancelScheduledValues(t); fr.setValueAtTime(1250, t); fr.exponentialRampToValueAtTime(880, t + .25);
      fr.linearRampToValueAtTime(990, t + .34); fr.exponentialRampToValueAtTime(240, t + .92);
      lfo(v, 'sine', 9, 20, fr, t, t + .98);
    },
    splash(o) {
      const v = voice('splash', o.pan, .8); if (!v) return; const t = T();
      const k = o.power == null ? 1 : clamp(+o.power || 0, .2, 1);
      noise(v, t, .25 + .3 * k, .42 * k, 'lowpass', 4500, { f1: 400, ft: .5, q: .7 });
      noise(v, t, .22, .18 * k, 'highpass', 3000, { q: .5 });
      for (let i = 0; i < 1 + 3 * k; i++) { const bt = t + .08 + Math.random() * .35, f = rnd(280, 630); tone(v, 'sine', f, bt, .06, .1, { f1: f * 2.6 }); }
    },
    land(o) {
      const v = voice('land', o.pan, .3); if (!v) return; const t = T();
      // springy chassis clunk
      tone(v, 'sine', 110, t, .14, .38, { f1: 50 });
      noise(v, t, .04, .12, 'bandpass', 1200, { q: 1.5 });
      const s = tone(v, 'sine', 300, t + .01, .25, .08, { f1: 260 });
      lfo(v, 'sine', 22, 60, s.frequency, t, t + .29).lg.gain.setTargetAtTime(0, t, .08);
    },
    drop(o) {
      const v = voice('drop', o.pan, .3); if (!v) return; const t = T();
      noise(v, t, .05, .32, 'bandpass', 2800, { q: 1.5 }); noise(v, t + .035, .07, .22, 'bandpass', 1700, { q: 1.5 });
      tone(v, 'triangle', rnd(350, 650), t + .06, .06, .14); tone(v, 'triangle', rnd(300, 550), t + .13, .06, .1);
      tone(v, 'sine', 140, t, .12, .18, { f1: 70 });
    },
    shake(o) {
      const v = voice('shake', o.pan, .22); if (!v) return; const t = T();
      const s = tone(v, 'sawtooth', 120, t, .2, .05, { a: .03, flt: ['bandpass', 1000, 0, 6] }), fr = s.frequency;
      fr.linearRampToValueAtTime(150, t + .08); fr.linearRampToValueAtTime(110, t + .2);
    },
    pickup(o) {
      const v = voice('pickup', o.pan, .5); if (!v) return; const t = T();
      tone(v, 'triangle', 784, t, .12, .08); tone(v, 'sine', 1568, t, .4, .17);
      tone(v, 'sine', 2349, t + .07, .45, .15); tone(v, 'sine', 3136, t + .07, .2, .05);
    },
    item(o) {
      const id = String(o.item == null ? '' : o.item).toLowerCase(), h = hsh(id), v = voice('item', o.pan, .7); if (!v) return;
      const t = T(), b = 220 * Math.pow(2, (h % 19) / 12), up = !!((h >>> 9) & 1);
      for (const [re, fn] of SPECIAL) if (re.test(id)) { fn(v, t, b, up, h); return; }
      ITEM[FAMILIES[(h >>> 5) % FAMILIES.length]](v, t, b, up, h >>> 11);
    },
    // Own the Puck: two quick woodblock notes, up
    take(o) { const v = voice('take', o.pan, .2); if (!v) return; const t = T(); tone(v, 'triangle', 660, t, .07, .13, { f1: 620 }); tone(v, 'triangle', 990, t + .06, .11, .13, { f1: 940 }); },
    // Flags: cloth snap and a rising call; dropped, it falls; carried back to its stand, a small bell
    flagup(o) { const v = voice('flagup', o.pan, .5); if (!v) return; const t = T(); noise(v, t, .12, .2, 'bandpass', 1500, { f1: 3200, q: 1.4 }); [0, 5, 9].forEach((n, i) => tone(v, 'square', 440 * Math.pow(2, n / 12), t + .04 + i * .07, .1, .09, { flt: ['lowpass', 2400] })); },
    flagdrop(o) { const v = voice('flagdrop', o.pan, .4); if (!v) return; const t = T(); tone(v, 'triangle', 620, t, .26, .16, { f1: 260 }); noise(v, t + .2, .06, .2, 'bandpass', 900, { q: 1.2 }); },
    flaghome(o) { const v = voice('flaghome', o.pan, .7); if (!v) return; const t = T(); for (const [d, f] of [[0, 1175], [.1, 1568]]) { tone(v, 'sine', f, t + d, .5, .13); tone(v, 'sine', f * 2.7, t + d, .2, .04); } },
    // King of the Hill and the spot in Live Wire
    crown(o) { const v = voice('crown', o.pan, .5); if (!v) return; const t = T(); [[0, 392], [.08, 523], [.16, 659]].forEach(([d, f]) => tone(v, 'sawtooth', f, t + d, d ? .16 : .08, .07, { a: .01, flt: ['lowpass', 2200] })); },
    moving(o) { const v = voice('moving', 0, .7); if (!v) return; const t = T(); for (let i = 0; i < 3; i++) tone(v, 'triangle', 880, t + i * .16, .08, .15); },
    moved(o) { const v = voice('moved', 0, .7); if (!v) return; const t = T(); tone(v, 'sine', 660, t, .6, .2); tone(v, 'sine', 1822, t, .3, .06); noise(v, t, .3, .1, 'bandpass', 700, { f1: 2600, q: 1.6, a: .05 }); },
    wreck(o) {
      const v = voice('wreck', o.pan, 1.3); if (!v) return; const t = T();
      tone(v, 'sine', 120, t, .45, .5, { f1: 38 }); noise(v, t, .55, .4, 'lowpass', 2400, { f1: 220 });
      [523, 698, 440, 587].forEach((f, i) => { tone(v, 'triangle', f * 1.7, t + .16 + i * .1, .09, .1); tone(v, 'sine', f * 4.1, t + .16 + i * .1, .05, .05); }); duckMusic(.7); // hub caps settling
    },
    // Saws: two warning knocks at the wall, a motor winding up, and metal on metal
    saw(o) { const v = voice('saw', o.pan, 1.5); if (!v) return; const t = T(); for (const d of [0, .22]) { tone(v, 'square', 392, t + d, .11, .12, { flt: ['lowpass', 1800] }); tone(v, 'sine', 196, t + d, .14, .14); } tone(v, 'sawtooth', 90, t + .5, 1, .07, { f1: 420, a: .2, flt: ['bandpass', 600, 1800, 2] }); },
    sawgo(o) { const v = voice('sawgo', o.pan, 1.3); if (!v) return; const t = T(); tone(v, 'sawtooth', 420, t, 1.2, .06, { f1: 370, a: .04, flt: ['bandpass', 1700, 1300, 3] }); noise(v, t, 1.1, .07, 'bandpass', 3400, { f1: 2600, q: 4, a: .05 }); },
    sawhit(o) { const v = voice('sawhit', o.pan, .5); if (!v) return; const t = T(); noise(v, t, .3, .34, 'bandpass', 3800, { f1: 2100, q: 3 }); tone(v, 'square', 310, t, .22, .12, { f1: 190, flt: ['bandpass', 1500, 900, 2] }); tone(v, 'sine', 110, t, .14, .3, { f1: 55 }); },
    fuse(o) { const v = voice('fuse', o.pan, .8); if (!v) return; const t = T(); noise(v, t, .75, .13, 'highpass', 3800, { a: .05 }); tone(v, 'triangle', 330, t, .12, .16); tone(v, 'triangle', 247, t + .12, .2, .16); },
    // Ninepins: hollow wood, no two quite alike; a strike adds a rising peal
    pin(o) { const v = voice('pin', o.pan, .2); if (!v) return; const t = T(), f = rnd(520, 760) * (o.n > 1 ? 1.5 : 1); tone(v, 'triangle', f, t, .09, .2, { f1: f * .86 }); tone(v, 'sine', f * 2.6, t, .04, .1); noise(v, t, .03, .16, 'bandpass', 2100, { q: 1.4 }); },
    strike(o) { const v = voice('strike', o.pan, 1); if (!v) return; const t = T(); [523, 659, 784, 1047].forEach((f, i) => { tone(v, 'triangle', f, t + i * .07, .22, .15); tone(v, 'sine', f * 2, t + i * .07, .16, .06); }); },
    buzzer(o) { const v = voice('buzzer', 0, .8); if (!v) return; const t = T(); for (const f of [156, 208]) tone(v, 'sawtooth', f, t, .55, .13, { a: .01, flt: ['lowpass', 1500] }); },
    puff(o) { const v = voice('puff', o.pan, .7); if (!v) return; const t = T(); for (let i = 0; i < 3; i++) { noise(v, t + i * .12, .1, .2, 'bandpass', 500 + i * 380, { f1: 900 + i * 500, q: 1.6, a: .03 }); tone(v, 'sine', 150 + i * 70, t + i * .12, .12, .2, { f1: 210 + i * 90 }); } },
    pass(o) { const v = voice('pass', o.pan, .3); if (!v) return; const t = T(); tone(v, 'sine', 300, t, .16, .24, { f1: 760 }); noise(v, t, .14, .1, 'highpass', 3800); },
    tick(o) { const v = voice('tick', o.pan, .08); if (!v) return; const t = T(); tone(v, 'square', 1240, t, .035, .09, { flt: ['lowpass', 3000] }); },
    boom(o) { const v = voice('boom', o.pan, 1.6); if (!v) return; const t = T(); tone(v, 'sine', 110, t, .8, .62, { f1: 30 }); noise(v, t, 1.1, .5, 'lowpass', 2600, { f1: 140 }); noise(v, t, .08, .3, 'highpass', 2500); duckMusic(1); },
    // Rust: a slow dry creak
    rust(o) { const v = voice('rust', o.pan, .8); if (!v) return; const t = T(), s = tone(v, 'sawtooth', 210, t, .6, .1, { f1: 130, a: .03, flt: ['bandpass', 1200, 700, 5] }); lfo(v, 'square', 23, 38, s.frequency, t, t + .63); noise(v, t, .5, .1, 'bandpass', 2600, { f1: 1500, q: 2, a: .05 }); },
    // Live Wire: each notch a step up, a banked notch a coin-bright pair
    charge(o) { const n = clamp(o.n | 0, 1, 10), v = voice('charge', o.pan, .15); if (!v) return; const t = T(), f = 294 * Math.pow(2, n / 12); tone(v, 'square', f, t, .1, .07, { flt: ['lowpass', 1800] }); tone(v, 'sine', f * 2, t, .08, .07); },
    full(o) { const v = voice('full', o.pan, .5); if (!v) return; const t = T(); [587, 740, 880].forEach((f, i) => tone(v, 'square', f, t + i * .05, .16, .08, { flt: ['lowpass', 2600] })); },
    bank(o) { const n = clamp(o.n | 0, 1, 3), v = voice('bank', o.pan, .3); if (!v) return; const t = T(), f = 784 * Math.pow(2, (n - 1) * 4 / 12); tone(v, 'triangle', f, t, .07, .14); tone(v, 'sine', f * 1.5, t + .05, .2, .14); },
    power(o) { const v = voice('power', o.pan, .6); if (!v) return; const t = T(); if (o.gives === 'magnet') { const s = tone(v, 'triangle', 220, t, .5, .2, { f1: 330, a: .03 }); lfo(v, 'sine', 14, 24, s.frequency, t, t + .53); tone(v, 'sine', 880, t, .3, .06); } else { tone(v, 'triangle', 523, t, .3, .16); tone(v, 'sine', 1410, t, .4, .1); noise(v, t, .05, .2, 'bandpass', 2600, { q: 3 }); } },
    bat(o) { const v = voice('bat', o.pan, .4); if (!v) return; const t = T(); tone(v, 'sine', 190, t, .14, .34, { f1: 90 }); tone(v, 'triangle', 1180, t, .26, .14, { f1: 1120 }); },
    goal(o) {
      const v = voice('goal', o.pan, 1.7); if (!v) return; const t = T();
      if (o.own) { // own goal: deflated horn and a groan
        tone(v, 'sawtooth', 233, t, .9, .12, { f1: 150, ft: .8, a: .04, flt: ['lowpass', 1200, 500] });
        noise(v, t, 1, .12, 'bandpass', 600, { f1: 350, q: .7, a: .15 });
        return;
      }
      noise(v, t, 1.6, .26, 'bandpass', 900, { q: .6, a: .15 }); noise(v, t, 1.3, .12, 'bandpass', 2200, { q: 1.2, a: .1 });
      for (let i = 0; i < 3; i++) { const f = rnd(300, 480); tone(v, 'sawtooth', f, t + i * .05, .9, .025, { f1: f * 1.5, ft: .5, a: .12, flt: ['bandpass', 1200, 0, 1] }); }
      for (const f of [233, 294]) { tone(v, 'sawtooth', f, t, .18, .12, { a: .02, flt: ['lowpass', 1500] }); tone(v, 'sawtooth', f, t + .22, .65, .12, { a: .04, flt: ['lowpass', 1500] }); }
    },
    ko(o) {
      const v = voice('ko', o.pan, 1.5); if (!v) return; const t = T(), f = 147;
      tone(v, 'sine', f, t, 1.4, .38, { f1: f * .94 }); tone(v, 'sine', f * 2.02, t, .9, .14); tone(v, 'sine', f * 3.1, t, .5, .09);
      tone(v, 'sine', 620, t + .05, .3, .07, { f1: 150 });
    },
    count(o) {
      const v = voice('count', 0, .2); if (!v) return; const t = T();
      tone(v, 'square', 660, t, .14, .18, { flt: ['lowpass', 2400] }); tone(v, 'triangle', 1320, t, .08, .06);
    },
    go(o) {
      const v = voice('go', 0, .6); if (!v) return; const t = T();
      tone(v, 'square', 1320, t, .55, .18, { flt: ['lowpass', 3000] }); tone(v, 'triangle', 990, t, .55, .12); tone(v, 'sine', 1980, t, .3, .06);
    },
    win(o) {
      const v = voice('win', 0, 1.8); if (!v) return; const t = T();
      const seq = [[0, 67, .1], [.12, 72, .1], [.24, 76, .1], [.36, 79, .22], [.6, 76, .1], [.72, 79, .9]];
      for (const [d, m, len] of seq) tone(v, 'sawtooth', hz(m), t + d, len, .1, { a: .02, flt: ['lowpass', 2600, 1200] });
      for (const m of [64, 72]) tone(v, 'sawtooth', hz(m), t + .72, .9, .07, { a: .03, flt: ['lowpass', 2000, 900] });
      tone(v, 'sine', hz(96), t + .72, .6, .05); tone(v, 'sine', 65, t + .72, .7, .25, { f1: 60 });
    },
    round(o) {
      const v = voice('round', 0, 1); if (!v) return; const t = T(), f = 1047;
      tone(v, 'sine', f, t, .9, .2); tone(v, 'sine', f * 2.76, t, .5, .07); tone(v, 'sine', f * 5.4, t, .25, .035);
    },
    join(o) {
      const v = voice('join', o.pan, .25); if (!v) return; const t = T(), b = 523.25 * Math.pow(2, PENTA[clamp((o.n | 0), 0, 7)] / 12);
      tone(v, 'triangle', b, t, .09, .18); tone(v, 'triangle', b * 1.5, t + .07, .14, .16);
    },
    leave(o) {
      const v = voice('leave', o.pan, .25); if (!v) return; const t = T();
      tone(v, 'triangle', 440, t, .08, .14); tone(v, 'triangle', 330, t + .07, .16, .14, { f1: 300 });
    },
    move(o) { const v = voice('move', 0, .05); if (!v) return; tone(v, 'triangle', 1500, T(), .035, .08); },
    ok(o) {
      const v = voice('ok', 0, .2); if (!v) return; const t = T();
      tone(v, 'square', 660, t, .07, .09, { flt: ['lowpass', 2200] }); tone(v, 'square', 990, t + .06, .12, .09, { flt: ['lowpass', 2600] });
    },
    back(o) {
      const v = voice('back', 0, .2); if (!v) return; const t = T();
      tone(v, 'triangle', 587, t, .07, .14); tone(v, 'triangle', 392, t + .06, .12, .14);
    },
    unlock(o) {
      const v = voice('unlock', 0, .8); if (!v) return; const t = T();
      [84, 88, 91, 96, 100, 103].forEach((m, i) => tone(v, 'sine', hz(m), t + i * .045, .3, .09));
      noise(v, t, .7, .05, 'highpass', 6000, { a: .05 });
    },
    reverse(o) {
      const v = voice('reverse', o.pan, .8); if (!v) return; const t = T();
      const g = noise(v, t, .7, 0, 'bandpass', 2200, { q: 3, gate: true }).gain;
      let k = t + .01, gap = .07;
      for (let i = 0; i < 12; i++) { g.setValueAtTime(.0001, k); g.linearRampToValueAtTime(.32, k + .002); g.linearRampToValueAtTime(.0001, k + .018); k += gap; gap = Math.max(.03, gap * .92); }
      tone(v, 'sine', 110, t, .6, .1, { f1: 220, a: .05 });
    },
    pearl(o) {
      const big = !!o.big, v = voice('pearl', o.pan, big ? .7 : .4); if (!v) return; const t = T();
      const base = big ? 76 : 84 + ((o.n | 0) % 5) * 2, run = big ? [0, 4, 7, 12] : [0, 7];
      run.forEach((x, i) => { tone(v, 'sine', hz(base + x), t + i * .05, big ? .45 : .28, .13); tone(v, 'sine', hz(base + x) * 2.76, t + i * .05, .08, .03); });
    },
    spill(o) {
      const v = voice('spill', o.pan, .7); if (!v) return; const t = T(), n = clamp((o.n | 0) || 5, 3, 7);
      for (let i = 0; i < n; i++) tone(v, 'sine', hz(86 + ((Math.random() * 9) | 0)), t + i * .05 + Math.random() * .03, .16, .08);
    },
    paint(o) {
      const big = !!o.splat, v = voice('paint', o.pan, .2); if (!v) return; const t = T();
      noise(v, t, big ? .16 : .08, big ? .22 : .07, 'lowpass', big ? 1600 : 1100, { f1: 300, q: 2 });
      if (big) tone(v, 'sine', 240, t, .1, .1, { f1: 90 });
    },
    swoop(o) {
      const miss = o.miss, k = miss ? .45 : 1, v = voice('swoop', o.pan, .8); if (!v) return; const t = T();
      noise(v, t, .4, .22 * k, 'bandpass', 3000, { f1: 500, q: 2, a: .1 });
      const s = tone(v, 'sawtooth', 1000, t + .05, .3, .1 * k, { a: .02, flt: ['bandpass', 1700, 0, 3] }), fr = s.frequency;
      fr.linearRampToValueAtTime(1550, t + .1); fr.linearRampToValueAtTime(1080, t + .33);
    },
    mark(o) {
      const v = voice('mark', o.pan, .35); if (!v) return; const t = T();
      tone(v, 'sine', 1760, t, .1, .1); tone(v, 'sine', 1760, t + .14, .14, .1); tone(v, 'triangle', 880, t, .25, .04);
    },
    boing(o) {
      const v = voice('boing', o.pan, .55); if (!v) return; ITEM.boing(v, T(), 170, true, 3);
    },
    horn(o) {
      const v = voice('horn', o.pan, 1.3); if (!v) return; const t = T();
      for (const [f, d] of [[73, 0], [110, 4], [87, -3]]) tone(v, 'sawtooth', f, t, 1.2, .14, { a: .08, det: d, flt: ['lowpass', 700, 400] });
      duckMusic(.7);
    },
    launch(o) {
      const v = voice('launch', o.pan, .5); if (!v) return; const t = T();
      noise(v, t, .4, .2, 'bandpass', 400, { f1: 3500, q: 2, a: .05 }); tone(v, 'sine', 200, t, .35, .08, { f1: 800 });
    },
    tangle(o) {
      const v = voice('tangle', o.pan, .45); if (!v) return; const t = T();
      noise(v, t, .35, .16, 'bandpass', 1200, { f1: 500, q: 1.2, a: .03 });
      for (let i = 0; i < 3; i++) noise(v, t + .05 + i * .07, .04, .08, 'highpass', 2500);
    },
    sink(o) {
      const v = voice('sink', o.pan, .5); if (!v) return; const t = T();
      for (let i = 0; i < 3; i++) { const f = rnd(250, 420); tone(v, 'sine', f, t + i * .12, .07, .06, { f1: f * 2.2 }); }
    },
    tear(o) {
      const v = voice('tear', o.pan, .3); if (!v) return; const t = T();
      noise(v, t, .22, .2, 'bandpass', 2500, { f1: 900, q: 3, a: .01 }); noise(v, t + .08, .1, .12, 'highpass', 3500);
    },
    spawn(o) {
      const v = voice('spawn', o.pan, .12); if (!v) return; tone(v, 'sine', 500, T(), .08, .07, { f1: 1100 });
    },
    puck(o) {
      const p = clamp(o.power == null ? .5 : +o.power || 0, 0, 1), boards = !!o.boards, v = voice('puck', o.pan, .15); if (!v) return;
      const t = T(), r = 1 + (Math.random() - .5) * .08;
      if (boards) {
        tone(v, 'triangle', 300 * r, t, .05 + .07 * p, .14 + .3 * p, { f1: 210 * r, ft: .06 });
        noise(v, t, .03 + .03 * p, .08 + .16 * p, 'bandpass', 900, { q: 1.5 });
      } else {
        tone(v, 'sine', 1250 * r, t, .03 + .03 * p, .08 + .2 * p, { f1: 900 * r });
        tone(v, 'triangle', 520 * r, t, .03 + .04 * p, .06 + .16 * p);
        noise(v, t, .02 + .02 * p, .14 + .26 * p, 'bandpass', 3400, { q: 2 });
      }
    },
    faceoff(o) {
      const v = voice('faceoff', 0, .35); if (!v) return; const t = T();
      const s = tone(v, 'sine', 2350, t, .3, .14, { a: .01 }), fr = s.frequency;
      fr.linearRampToValueAtTime(2550, t + .06); fr.linearRampToValueAtTime(2300, t + .28);
      lfo(v, 'square', 48, 70, fr, t, t + .33);
      noise(v, t, .25, .03, 'bandpass', 2400, { q: 4, a: .01 });
    },
    sudden(o) {
      const v = voice('sudden', 0, .9); if (!v) return; const t = T();
      for (const [d, m] of [[0, 69], [.22, 76]]) {
        tone(v, 'square', hz(m), t + d, .2, .1, { a: .01, flt: ['lowpass', 2600] });
        tone(v, 'sawtooth', hz(m - 12), t + d, .2, .06, { a: .01, flt: ['lowpass', 1400] });
      }
      tone(v, 'sine', hz(88), t + .22, .5, .05);
    },
    gull(o) {
      const v = voice('gull', o.pan, .7); if (!v) return; const t = T(), r = rnd(.92, 1.1);
      const s = tone(v, 'sawtooth', 950 * r, t, .62, .0002, { flt: ['bandpass', 1700, 0, 3] }), fr = s.frequency;
      const g = v.nodes[v.nodes.length - 1].gain; g.cancelScheduledValues(t); g.setValueAtTime(.0001, t);
      for (let i = 0; i < 3; i++) {
        const k = t + i * .18, top = (i === 2 ? 1300 : 1500) * r, len = i === 2 ? .18 : .14;
        fr.linearRampToValueAtTime(950 * r, k); fr.linearRampToValueAtTime(top, k + .04); fr.linearRampToValueAtTime(1050 * r, k + len);
        g.linearRampToValueAtTime(.0001, k); g.linearRampToValueAtTime(.16, k + .02); g.linearRampToValueAtTime(.12, k + len - .03); g.linearRampToValueAtTime(.0001, k + len);
      }
      lfo(v, 'sine', 31, 45, fr, t, t + .65);
    }
  };

  // ---------- music ----------
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function midi(s) { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); return m ? 12 * (+m[3] + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) : 60; }
  function chordOf(sym) {
    const m = /^([A-G][#b]?)(m?)(7?)$/.exec(sym) || ['', 'C', '', ''];
    const pc = (midi(m[1] + '4') - 60 + 12) % 12, third = m[2] ? 3 : 4;
    let root = 36 + pc; if (root > 43) root -= 12;
    const iv = m[3] ? [0, third, 10] : [0, third, 7];
    return { root, fifth: root + 7 > 45 ? root - 5 : root + 7, notes: iv.map(x => 55 + ((pc + x - 7) % 12 + 12) % 12) };
  }
  // Melody bars: 8 eighth-note tokens each. Note name starts a note, '.' holds it, '-' rests.
  const TRACKS = {
    menu: {
      bpm: 108, swing: .6, lead: 'calliope', perc: 'light', form: 'AB',
      A: ['F F C7 F Bb F C7 F', [
        'A4 . C5 . F5 . E5 D5', 'C5 . A4 . F4 . G4 A4', 'Bb4 . G4 . E4 . G4 Bb4', 'A4 . . . - - C5 D5',
        'D5 . F5 . D5 . Bb4 .', 'C5 . A4 . C5 . F5 .', 'E5 . D5 C5 Bb4 . G4 E4', 'F4 . . . - - - -']],
      B: ['Dm Dm Gm C7 F D7 Gm C7', [
        'D5 . E5 F5 A5 . F5 D5', 'E5 . D5 . A4 . . -', 'Bb4 . C5 D5 G5 . F5 E5', 'E5 . D5 . C5 . . -',
        'A4 C5 F5 . A5 . G5 F5', 'F#5 . D5 . A4 . C5 D5', 'Bb4 . D5 . G5 . F5 .', 'E5 . G5 . C5 . . -']]
    },
    match1: {
      bpm: 138, swing: .5, lead: 'brassglock', perc: 'full', form: 'AB',
      A: ['C C G7 C F C G7 C', [
        'G4 C5 E5 C5 G5 . E5 .', 'F5 E5 D5 C5 D5 . G4 .', 'B4 D5 F5 D5 G5 . F5 .', 'E5 D5 C5 . G4 . - -',
        'A4 C5 F5 C5 A5 . F5 .', 'G5 E5 C5 E5 G5 . C6 .', 'B5 . A5 G5 F5 . D5 .', 'C5 . G4 . C5 . - -']],
      B: ['Am Am F G C A7 Dm G7', [
        'E5 . E5 . A5 . E5 .', 'C5 . A4 B4 C5 D5 E5 .', 'F5 . F5 . A5 . F5 .', 'D5 . B4 C5 D5 . G5 .',
        'E5 G5 C6 . G5 E5 C5 .', 'C#5 E5 A5 . G5 E5 C#5 .', 'D5 F5 A5 . F5 D5 A4 .', 'B4 . D5 . G5 . F5 .']]
    },
    match2: {
      bpm: 150, swing: .5, lead: 'calliope', perc: 'full', form: 'AB',
      A: ['G G D7 G C G D7 G', [
        'D5 D5 G5 . D5 D5 B5 .', 'A5 G5 F#5 G5 A5 . D5 .', 'C5 C5 F#5 . C5 C5 A5 .', 'G5 F#5 E5 F#5 G5 . - -',
        'E5 G5 C6 . B5 A5 G5 E5', 'D5 G5 B5 . A5 G5 D5 B4', 'C5 D5 E5 F#5 A5 . F#5 D5', 'G5 . D5 . G4 . - -']],
      B: ['Em Em C D Bm Em A7 D7', [
        'B4 . E5 . G5 . B5 .', 'A5 G5 F#5 E5 F#5 . B4 .', 'C5 . E5 . G5 . C6 .', 'B5 A5 G5 F#5 A5 . D5 .',
        'D5 F#5 B5 . F#5 D5 B4 D5', 'E5 G5 B5 . G5 E5 B4 E5', 'C#5 E5 G5 . A5 G5 E5 C#5', 'D5 . F#5 . A5 . C6 .']]
    },
    match3: {
      bpm: 128, swing: .62, lead: 'brass', perc: 'full', form: 'AB',
      A: ['Bb Bb Eb Bb Gm Cm F7 Bb', [
        'F4 Bb4 D5 F5 . D5 Bb4 .', 'C5 D5 Eb5 D5 C5 . Bb4 .', 'G4 Bb4 Eb5 G5 . F5 Eb5 .', 'D5 . F5 . Bb4 . - -',
        'G5 . F5 D5 Bb4 . D5 .', 'Eb5 . D5 C5 G4 . C5 .', 'A4 C5 Eb5 F5 A5 . G5 Eb5', 'D5 . Bb4 . F4 . - -']],
      B: ['Eb Eb Bb Bb C7 C7 F F7', [
        'Bb5 . G5 . Eb5 . G5 .', 'Bb5 C6 Bb5 G5 F5 . Eb5 .', 'F5 . D5 . Bb4 . D5 .', 'F5 G5 F5 D5 C5 . Bb4 .',
        'E5 . G5 . Bb5 . G5 .', 'C6 Bb5 G5 E5 C5 . E5 .', 'F5 . A5 . C6 . A5 .', 'Eb5 . C5 . A4 . F4 .']]
    },
    results: {
      bpm: 116, swing: .55, lead: 'glock', perc: 'light', form: 'A',
      A: ['D G A7 D', ['A4 D5 F#5 A5 . F#5 A5 .', 'B5 . G5 . D5 . G5 .', 'C#5 E5 A5 . G5 E5 C#5 .', 'D5 . A4 . D5 . - -']]
    }
  };
  const BUILT = {}, BAD = [];
  for (const name in TRACKS) {
    const d = TRACKS[name], mel = [], chords = [];
    for (const sec of d.form) {
      const [ch, bars] = d[sec], syms = ch.split(' ');
      bars.forEach((bar, bi) => {
        const toks = bar.trim().split(/\s+/); if (toks.length !== 8) BAD.push(name + ' ' + sec + (bi + 1));
        chords.push(chordOf(syms[bi] || syms[0]));
        let held = -1;
        for (let i = 0; i < 8; i++) {
          const k = toks[i] || '-';
          if (k === '.') { if (held >= 0) mel[held].len++; mel.push(null); }
          else if (k === '-') { held = -1; mel.push(null); }
          else { held = mel.length; mel.push({ m: midi(k), len: 1 }); }
        }
      });
    }
    BUILT[name] = { bpm: d.bpm, swing: d.swing, lead: d.lead, perc: d.perc, mel, chords, len: mel.length };
  }

  // Music notes are fire-and-forget: each cleans itself up on ended.
  function mosc(dest, type, f, t, dur, peak, a, flt) {
    const o = ctx.createOscillator(), g = ctx.createGain(); let fl = null;
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (flt) {
      fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(flt[0], t);
      if (flt[1]) fl.frequency.exponentialRampToValueAtTime(flt[1], t + dur); fl.Q.value = flt[2] || .7;
      o.connect(fl); fl.connect(g);
    } else o.connect(g);
    env(g.gain, t, a, peak, dur); g.connect(dest);
    o.onended = () => { o.disconnect(); if (fl) fl.disconnect(); g.disconnect(); };
    o.start(t); o.stop(t + Math.max(dur, a + .01) + .03);
    return o;
  }
  function mnoise(dest, t, dur, peak, type, f, q) {
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q || .8;
    env(g.gain, t, .002, peak, dur); s.connect(fl); fl.connect(g); g.connect(dest);
    s.onended = () => { s.disconnect(); fl.disconnect(); g.disconnect(); };
    s.start(t, Math.random() * 1.5); s.stop(t + dur + .03);
  }
  function stab(dest, t, notes, dur, bright) {
    const fl = ctx.createBiquadFilter(), g = ctx.createGain(); let left = notes.length;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(1300 + 900 * bright, t); fl.frequency.exponentialRampToValueAtTime(600, t + dur);
    env(g.gain, t, .008, .1, dur); fl.connect(g); g.connect(dest);
    for (const m of notes) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(hz(m), t); o.detune.value = rnd(-6, 6); o.connect(fl);
      o.onended = () => { o.disconnect(); if (--left <= 0) { fl.disconnect(); g.disconnect(); } };
      o.start(t); o.stop(t + dur + .03);
    }
  }
  function lead(dest, t, m, dur, kind) {
    const f = hz(m);
    if (kind === 'calliope') { mosc(dest, 'triangle', f, t, dur, .13, .015); mosc(dest, 'square', f * 2, t, dur, .022, .02, [3000]); }
    else if (kind === 'brass') mosc(dest, 'sawtooth', f, t, dur, .1, .03, [2600, 900]);
    else if (kind === 'glock') { mosc(dest, 'sine', f * 2, t, .45, .1, .002); mosc(dest, 'sine', f * 5.52, t, .12, .022, .002); }
    else { mosc(dest, 'sawtooth', f, t, dur, .085, .03, [2400, 900]); mosc(dest, 'sine', f * 2, t, .35, .045, .002); }
  }
  function playStep(p, t, sd) {
    const d = p.d, i = p.step % d.len, bar = (i / 8) | 0, s = i % 8, ch = d.chords[bar], out = p.g, u = uCur;
    if (s & 1) t += (d.swing - .5) * 2 * sd;
    const nb = d.chords.length, full = d.perc === 'full';
    // oom: tuba bass on 1 and 3; pah: brass chord on the offbeats 2 and 4
    if (s === 0) mosc(out, 'sawtooth', hz(ch.root), t, sd * 1.6, .3, .01, [300]);
    if (s === 4) mosc(out, 'sawtooth', hz(ch.fifth), t, sd * 1.6, .27, .01, [300]);
    if (s === 2 || s === 6) stab(out, t, ch.notes, sd * .9, u);
    if (s === 0 || s === 4) mosc(out, 'sine', 130, t, .13, full ? .34 : .22, .003).frequency.exponentialRampToValueAtTime(48, t + .12);
    if (s & 1) mosc(out, 'sine', s === 3 || s === 7 ? 1150 : 880, t, .05, full ? .07 : .09, .001);
    if (full && (s === 2 || s === 6)) { mnoise(out, t, .12, .1 + .1 * u, 'bandpass', 1800, .8); mosc(out, 'triangle', 190, t, .06, .07, .002); }
    if (u > .45 && !(s & 1)) mnoise(out, t, .03, .025 + .05 * (u - .45), 'highpass', 7000);
    if (full && u > .7 && bar === nb - 1 && s >= 4) mnoise(out, t + sd * .5, .08, .08, 'bandpass', 2000, .8);
    const e = d.mel[i]; if (e) lead(out, t, e.m, Math.max(.08, e.len * sd * .92), d.lead);
  }
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime; uCur += (uWant - uCur) * .06;
      for (let i = players.length - 1; i >= 0; i--) {
        const p = players[i];
        if (p.kill && now > p.kill) { try { p.g.disconnect(); } catch (e) { /* gone */ } players.splice(i, 1); continue; }
        if (p.next < now - .25) p.next = now + .03; // fell behind (tab throttled): skip ahead rather than burst
        while (p.next < now + LOOK) {
          const sd = 60 / (p.d.bpm * (1 + .3 * uCur)) / 2;
          playStep(p, p.next, sd); p.next += sd; p.step++;
        }
      }
    } catch (e) { /* never throw from the scheduler */ }
  }
  function switchTo(name) {
    const now = ctx.currentTime;
    for (const p of players) if (!p.kill) {
      const g = p.g.gain; g.cancelScheduledValues(now); g.setValueAtTime(Math.max(g.value, .0001), now); g.linearRampToValueAtTime(.0001, now + .6); p.kill = now + .65;
    }
    if (!name || !BUILT[name]) return;
    const g = ctx.createGain(); g.gain.setValueAtTime(.0001, now); g.gain.linearRampToValueAtTime(1, now + .6); g.connect(musicBus);
    players.push({ name, d: BUILT[name], g, step: 0, next: now + .06, kill: 0 });
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx || !started) return;
    try { const pr = document.hidden ? ctx.suspend() : ctx.resume(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* ignore */ }
  });

  TT.audio = {
    start() {
      try {
        if (!ctx && !init()) return;
        if (ctx.state === 'suspended' && !document.hidden) { const pr = ctx.resume(); if (pr && pr.catch) pr.catch(() => {}); }
        if (!started) { started = true; if (want) switchTo(want); }
      } catch (e) { /* audio is optional */ }
    },
    music(name) {
      name = name === 'match' ? 'match1' : (name || null);
      if (name && !BUILT[name]) return;
      if (name === want) return;
      want = name;
      if (ready()) try { switchTo(name); } catch (e) { /* ignore */ }
    },
    urgency(u) { u = +u; uWant = u > 0 ? (u < 1 ? u : 1) : 0; },
    sfx(name, o) {
      if (!ready() || isMuted || vol <= 0) return;
      const f = SFX[name]; if (!f) return;
      try { f(o || {}); } catch (e) { /* ignore */ }
    },
    vol(v) { v = +v; if (!(v >= 0)) return; vol = clamp(v, 0, 1); store.set('tt.vol', vol); applyLevel(); },
    getVol() { return vol; },
    mute(b) { isMuted = b === undefined ? !isMuted : !!b; store.set('tt.mute', isMuted ? '1' : '0'); applyLevel(); return isMuted; },
    muted() { return isMuted; },
    event(e) {
      if (!e || !ready()) return;
      const pan = typeof e.x === 'number' && isFinite(e.x) ? clamp(e.x / 22, -1, 1) * .6 : 0, s = this.sfx;
      switch (e.t) {
        case 'hit': s('hit', { power: clamp((+e.power || 0) / 22, 0, 1), pan }); break;
        case 'wall': s('wall', { power: clamp((+e.power || 0) / 20, 0, 1), pan }); break;
        case 'fall': case 'splash': case 'land': case 'drop': case 'shake': case 'ko': s(e.t, { pan }); break;
        case 'go': s('go', {}); break;
        case 'roundEnd': s('round', {}); break;
        case 'over': s('win', {}); break;
        case 'use': s('item', { item: e.item, pan }); break;
        case 'pick': case 'pickup': case 'got': case 'get': s('pickup', { pan }); break;
        case 'pearl': s('pearl', { pan, n: e.n, big: !!e.big }); break;
        case 'spill': s('spill', { pan, n: e.n }); break;
        case 'paint': s('paint', { pan, splat: !!e.splat }); break;
        case 'swoop': s('swoop', { pan, miss: e.id === -1 || e.id == null }); break;
        case 'mark': s('mark', { pan }); break;
        case 'ballOut': s('splash', { pan, power: .35 }); break;
        case 'boing': case 'horn': case 'launch': case 'tangle': case 'tear': s(e.t, { pan }); break;
        case 'settle': case 'sink': s('sink', { pan }); break;
        case 'spawn': if (!e.kind || e.kind === 'pickup') s('spawn', { pan }); break;
        case 'goal': case 'score': s('goal', { pan, own: !!e.own }); break;
        case 'puck': s('puck', { power: clamp((+e.power || 0) / 30, 0, 1), boards: e.by === -1, pan }); break;
        case 'faceoff': s('faceoff', {}); break;
        case 'take': case 'crown': case 'wreck': case 'pass': case 'boom': case 'rust': case 'tick': case 'bat': s(e.t, { pan }); break;
        case 'grab': s('flagup', { pan }); break;
        case 'loose': s('flagdrop', { pan }); break;
        case 'home': if (e.id >= 0) s('flaghome', { pan }); break;
        case 'hillNext': case 'spotNext': s('moving', {}); break;
        case 'hill': case 'spot': s('moved', {}); break;
        case 'saw': s('saw', { pan }); break;
        case 'sawGo': s('sawgo', { pan }); break;
        case 'sawHit': s('sawhit', { pan }); break;
        case 'bomb': s('fuse', { pan }); break;
        case 'pin': case 'strike': case 'puff': s(e.t, { pan, n: e.n }); break;
        case 'sling': s('bat', { pan }); s('hit', { power: clamp(e.power / 30, .3, 1), pan }); break;
        case 'bays': s('moved', {}); break;
        case 'buzz': s('buzzer', {}); break;
        case 'towed': s('wreck', { pan }); break;
        case 'bowl': s('pass', { pan }); break;
        case 'charge': s(e.n >= 10 ? 'full' : 'charge', { pan, n: e.n }); break;
        case 'spark': s('charge', { pan, n: 6 }); break;
        case 'bank': s('bank', { pan, n: e.n }); break;
        case 'power': s('power', { pan, gives: e.gives }); break;
        case 'sudden': s('sudden', {}); break;
        case 'arena': if (e.what === 'reverse') s('reverse', { pan }); break;
        default: break;
      }
    },
    // the announcers: one recording at a time, with the music held down under them
    speak(id) {
      if (!ready()) return Promise.resolve(false); this.shut(); const me = talking = { src: null, done: null };
      return fetch('voice/' + id + '.mp3').then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then(b => ctx.decodeAudioData(b)).then(buf => new Promise(done => {
        if (talking !== me) return done(false); const s = me.src = ctx.createBufferSource(); me.done = done; s.buffer = buf; s.connect(talkBus); s.onended = () => { if (talking === me) talking = null; done(true); }; s.start();
      })).catch(() => false);
    },
    shut() { const t = talking; talking = null; if (t && t.src) { t.src.onended = null; try { t.src.stop(); } catch (e) { /* already over */ } t.done(false); } },
    hush(on) { if (!hushGain) return; const now = ctx.currentTime; for (const [g, v] of [[hushGain, on ? .4 : 1], [sfxBus, on ? SFX_LEVEL * .72 : SFX_LEVEL]]) { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(v, now, on ? .06 : .3); } },
    // test hooks
    _voices() { return voices.length; },
    _cap: CAP,
    _names: Object.keys(SFX),
    _tracks() { const r = {}; for (const k in BUILT) r[k] = { bars: BUILT[k].chords.length, steps: BUILT[k].len }; return { tracks: r, bad: BAD.slice() }; },
    _state() { return { ctx: ctx ? ctx.state : 'none', playing: players.filter(p => !p.kill).map(p => p.name), fading: players.filter(p => p.kill).length, want, u: uCur }; },
    _peak() { // max |sample| of the most recent ~46ms at the output
      if (!ctx) return 0;
      if (!tapBuf) { const a = ctx.createAnalyser(); a.fftSize = 2048; tap.connect(a); tap = a; tapBuf = new Float32Array(2048); }
      tap.getFloatTimeDomainData(tapBuf); let m = 0; for (let i = 0; i < tapBuf.length; i++) { const x = Math.abs(tapBuf[i]); if (x > m) m = x; } return m;
    }
  };
})();
