// Looks for Wrecking Buoy, Ninepins, No Vacancy and Puffer. Shared pieces are in marks.js.
(function () {
  const TT = window.TT, T = window.THREE, K = TT.vkit, P = TT.PAL, TEAM = TT.TEAM, PI = Math.PI, VM = TT.views.modes;
  const C = { ink: 0x173a40, cream: 0xf4f1e6, sun: 0xf2b632, coral: 0xe4572e, sea: 0x1f8a93, rope: 0xd9bf83, steel: 0xd4dee0 }, at = (w, x, z) => K.floorH(w, x, z), rnd = n => (Math.random() - .5) * n;
  const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(), UP = new T.Vector3(0, 1, 0), AX = new T.Vector3(), col = new T.Color(), lathe = (pts, n) => new T.LatheGeometry(pts.map(([x, y]) => new T.Vector2(x, y)), n);

  // ---------- Wrecking Buoy: a banded harbour buoy in its car's colour, on a rope that sags when slack ----------
  VM.buoy = {
    build(v, w) {
      v.paintCell = null; const hull = lathe([[0, -.62], [.5, -.55], [.8, -.2], [.84, .08], [.62, .32], [.4, .8], [.26, 1.12], [0, 1.16]], 24), band = lathe([[.63, .33], [.65, .33], [.47, .72], [.45, .72]], 24), eye = new T.TorusGeometry(.17, .055, 8, 16);
      v.mv = { rings: w.mode.teams ? K.rings(v, w) : null, bits: K.bits(v, new T.TetrahedronGeometry(.24), TT.mat(0xffffff), 90), links: K.inst(v, new T.CylinderGeometry(.085, .085, .42, 7), TT.mat(C.rope, { roughness: .9 }), w.tubs.length * 11, true),
        buoys: w.tubs.map(t => { const g = new T.Group(), tilt = new T.Group(); g.add(tilt); K.mesh(tilt, hull, TT.mat(K.colour(w, t), { roughness: .4 })); K.mesh(tilt, band, TT.mat(C.cream, { roughness: .5, side: T.DoubleSide })); K.mesh(tilt, eye, TT.mat(C.steel, { metalness: .4, roughness: .3 }), 0, 1.3, 0); v.fx.add(g); return { g, tilt, roll: 0, heat: K.floorRing(v, .95, 1.2, K.basic(C.cream, { transparent: true, opacity: 0, depthWrite: false }), { seg: 28, y: .06 }) }; }) };
    },
    update(v, w, dt) {
      const s = v.mv; let n = 0; if (s.rings) s.rings(w); s.bits.step(dt, 1);
      w.m.buoys.forEach((p, i) => {
        const q = s.buoys[i], t = w.tubs[p.id], on = p.on && t.state === 'drive'; q.g.visible = on; const sp = Math.hypot(p.vx, p.vz); q.heat.mesh.visible = on && sp > 8; if (!on) return; const y = at(w, p.x, p.z) + p.y + .66;
        q.g.position.set(p.x, y, p.z); if (sp > .5) { V.set(p.vz / sp, 0, -p.vx / sp); q.tilt.quaternion.slerp(Q.setFromAxisAngle(V, Math.min(.75, sp * .035)), Math.min(1, dt * 10)); } else q.tilt.quaternion.slerp(Q.identity(), Math.min(1, dt * 6));
        if (q.heat.mesh.visible) { q.heat.place(w, p.x, p.z); q.heat.mesh.material.opacity = Math.min(.9, (sp - 8) / 14); q.heat.mesh.material.color.copy(TT.col(sp > 19 ? C.sun : C.cream)); } // the ring says it is moving fast enough to count, gold for two
        const ax = t.x - Math.cos(t.a) * 1.25, az = t.z - Math.sin(t.a) * 1.25, ay = at(w, ax, az) + t.y + .55, dx = p.x - ax, dz = p.z - az, d = Math.hypot(dx, dz) || .01, sag = Math.max(0, 1 - d / w.mode.rope) * .5, by = y + .1; let px = ax, py = ay, pz = az;
        for (let k = 1; k <= 10; k++) { const u = k / 10, x = ax + dx * u, z = az + dz * u, yy = Math.max(at(w, x, z) + .08, ay + (by - ay) * u - Math.sin(u * PI) * sag); AX.set(x - px, yy - py, z - pz); const L = AX.length() || .01; AX.divideScalar(L); s.links.setMatrixAt(n++, M.compose(V.set((x + px) / 2, (yy + py) / 2, (z + pz) / 2), Q.setFromUnitVectors(UP, AX), S.set(1, L / .4, 1))); px = x; py = yy; pz = z; }
      }); K.hide(s.links, n);
    },
    event(v, w, e) { if (e.t !== 'sling' || !v.mv) return; v.shake = Math.min(.9, v.shake + .18 * e.n); if (K.still.matches) return; const c = K.colour(w, w.tubs[e.id]); for (let i = 0; i < 9 * e.n; i++) { const a = i / (9 * e.n) * PI * 2; v.mv.bits.add(e.x, at(w, e.x, e.z) + .9, e.z, Math.cos(a) * 8, 5 + Math.random() * 3, Math.sin(a) * 8, i % 3 ? c : e.n > 1 ? C.sun : C.cream, .6, 1.1); } }
  };

  // ---------- Ninepins ----------
  VM.pins = {
    build(v, w) {
      v.paintCell = null; const body = lathe([[0, 0], [.27, 0], [.31, .1], [.42, .5], [.4, .78], [.25, 1.12], [.19, 1.32], [.25, 1.52], [.25, 1.68], [.16, 1.84], [0, 1.9]], 18), band = lathe([[.245, 1.12], [.27, 1.1], [.21, 1.3], [.185, 1.32]], 18), belt = lathe([[.425, .5], [.445, .52], [.425, .72], [.4, .74]], 18), n = 54;
      const two = { side: T.DoubleSide, roughness: .5 }; v.mv = { rings: w.mode.teams ? K.rings(v, w) : null, body: K.inst(v, body, TT.mat(C.cream, { roughness: .35 }), n, true), gold: K.inst(v, body, TT.mat(C.sun, { roughness: .28, metalness: .35 }), 6, true), band: K.inst(v, band, TT.mat(C.coral, two), n), belt: K.inst(v, belt, TT.mat(C.coral, two), n), gband: K.inst(v, band, TT.mat(C.cream, two), 6), gbelt: K.inst(v, belt, TT.mat(C.cream, two), 6), mats: w.m.racks.map(() => K.floorRing(v, 0, 2.55, TT.mat(C.sea, { roughness: .8 }), { rows: 3, y: .035 })), chips: K.bits(v, new T.TetrahedronGeometry(.2), TT.mat(0xffffff), 90) };
    },
    update(v, w, dt) {
      const s = v.mv; let a = 0, g = 0; if (s.rings) s.rings(w); s.chips.step(dt, 1);
      w.m.racks.forEach((r, i) => {
        s.mats[i].mesh.visible = r.pins.some(p => p.up); if (s.mats[i].mesh.visible) s.mats[i].place(w, r.x, r.z);
        for (const p of r.pins) {
          const y = at(w, p.x, p.z) + p.y, pop = p.up ? (K.still.matches ? 1 : Math.min(1, (w.t - p.born) * 5)) : Math.min(1, (1.3 - p.t) * 4); if (p.up) Q.identity(); else { const lie = Math.min(PI / 2, p.t * 9) + (p.y > .05 ? p.t * 5 : 0); Q.setFromAxisAngle(AX.set(Math.sin(p.a), 0, -Math.cos(p.a)), p.y > .05 ? lie : PI / 2); } S.setScalar(Math.max(.01, pop) * (p.gold ? 1.12 : 1)); M.compose(V.set(p.x, y + (p.up ? .03 : .3), p.z), Q, S);
          if (p.gold) { if (g < 6) { s.gold.setMatrixAt(g, M); s.gband.setMatrixAt(g, M); s.gbelt.setMatrixAt(g++, M); } } else if (a < 54) { s.body.setMatrixAt(a, M); s.band.setMatrixAt(a, M); s.belt.setMatrixAt(a++, M); }
        }
      }); for (const m of [s.body, s.band, s.belt]) K.hide(m, a); for (const m of [s.gold, s.gband, s.gbelt]) K.hide(m, g);
    },
    event(v, w, e) { const s = v.mv; if (!s) return; if (e.t === 'strike') { v.shake = Math.min(.9, v.shake + .45); if (!K.still.matches) for (let i = 0; i < 40; i++) { const a = Math.random() * PI * 2, q = 3 + Math.random() * 8; s.chips.add(e.x, 1.2, e.z, Math.cos(a) * q, 7 + Math.random() * 6, Math.sin(a) * q, i % 3 ? K.colour(w, w.tubs[e.id]) : C.sun, 1.3, 1.3); } } else if (e.t === 'pin' && e.n > 1 && !K.still.matches) for (let i = 0; i < 8; i++) s.chips.add(e.x, 1.2, e.z, rnd(10), 6, rnd(10), C.sun, .6, 1); }
  };

  // ---------- No Vacancy: painted bays that take the colour of whoever is sitting in them ----------
  function bayTexture() {
    const c = document.createElement('canvas'); c.width = 384; c.height = 288; const x = c.getContext('2d'); x.fillStyle = 'rgba(255,255,255,.62)'; x.fillRect(0, 0, 384, 288); x.strokeStyle = '#fff'; x.lineWidth = 26; x.lineCap = x.lineJoin = 'round'; x.strokeRect(17, 17, 350, 254);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
  }
  function letter() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.font = '112px Striper, sans-serif'; x.textAlign = 'center'; x.fillStyle = '#173a40'; const b = x.measureText('P'); x.fillText('P', 64, 64 + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t; }
  function patch(v, mat, hx, hz, y) { // a flat panel laid over the floor, slope and all
    const nx = 8, nz = 6, g = new T.PlaneGeometry(1, 1, nx, nz), p = g.attributes.position, m = new T.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 1; m.visible = false; v.fx.add(m);
    return { m, place(w, b, k) { let i = 0; const c = Math.cos(b.a), s = Math.sin(b.a); for (let r = 0; r <= nz; r++) for (let q = 0; q <= nx; q++) { const u = (q / nx - .5) * 2 * hx * k, f = (r / nz - .5) * 2 * hz * k, X = b.x + u * c - f * s, Z = b.z + u * s + f * c; p.setXYZ(i++, X, at(w, X, Z) + y, Z); } p.needsUpdate = true; } };
  }
  VM.bays = {
    build(v, w) {
      v.paintCell = null; const { HX, HZ } = w.mode.bay, tex = bayTexture(), P1 = letter(), flat = o => new T.MeshBasicMaterial(Object.assign({ transparent: true, depthWrite: false, side: T.DoubleSide }, o));
      v.mv = { bays: Array.from({ length: Math.max(1, w.tubs.length - 1) }, () => ({ base: patch(v, flat({ map: tex }), HX + .35, HZ + .35, .06), p: patch(v, flat({ map: P1 }), .8, .8, .08), at: -9 })), smoke: K.smoke(v, 70), t: -9, was: null };
    },
    update(v, w, dt) {
      const s = v.mv, m = w.m; s.smoke.step(dt); if (s.was !== m.bays) { s.was = m.bays; s.t = w.t; } const hurry = m.left != null && m.left < 2.5 && !K.still.matches && Math.sin(w.t * 20) > .2, k = K.still.matches ? 1 : Math.min(1, .55 + (w.t - s.t) * 3);
      s.bays.forEach((q, i) => { const b = m.bays[i], on = !!b; q.base.m.visible = on; q.p.m.visible = on && b.id < 0; if (!on) return; q.base.place(w, b, k); q.p.place(w, { x: b.x, z: b.z, a: 0 }, k); q.base.m.material.color.copy(TT.col(b.id >= 0 ? K.seat(w, b.id) : hurry ? C.cream : C.sun)); });
    },
    event(v, w, e) { if (e.t !== 'towed' || !v.mv) return; v.shake = Math.min(.8, v.shake + .25); const y = at(w, e.x, e.z) + .6, c = K.seat(w, e.id); for (let i = 0; i < (K.still.matches ? 4 : 10); i++) { const a = i / 10 * PI * 2; v.mv.smoke.add(e.x + Math.cos(a), y, e.z + Math.sin(a), i % 3 ? 0xf4f1e6 : c, 1.6, .9, Math.cos(a) * 5, Math.sin(a) * 5); } }
  };

  // ---------- Puffer: the big one is drawn big and grows spines ----------
  VM.puffer = {
    build(v, w) {
      v.paintCell = null; const cone = new T.ConeGeometry(.13, .62, 7); cone.translate(0, .31, 0); const n = 26, dirs = Array.from({ length: n }, (_, i) => { const a = i * 2.39996, up = .02 + .5 * ((i * .618) % 1); return new T.Vector3(Math.cos(a) * Math.sqrt(1 - up * up), up, Math.sin(a) * Math.sqrt(1 - up * up)); });
      v.mv = { n, dirs, spikes: K.inst(v, cone, TT.mat(0xffffff, { roughness: .45 }), n * 2, true), bars: K.cards(v, K.health), bits: K.bits(v, new T.TetrahedronGeometry(.24), TT.mat(0xffffff), 90), smoke: K.smoke(v, 40), arrow: K.pointer(v, 6.4), ring: K.floorRing(v, 2.5, 2.8, K.basic(C.sun), { seg: 48, y: .06 }), jolt: 0 }; v.mv.spikes.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 6).fill(1), 3);
    },
    update(v, w, dt) {
      const s = v.mv, m = w.m, b = w.tubs[m.big]; let k = 0; s.bits.step(dt, 1); s.smoke.step(dt); s.jolt *= Math.exp(-9 * dt);
      w.tubs.forEach((t, i) => {
        const g = v.tubs[i], z = 1 + t.puff * .62, wob = t === b && !K.still.matches ? Math.sin(w.t * 38) * s.jolt * .1 : 0; g.scale.set(z * (1 + wob), z * (1 - wob), z * (1 + wob)); if (t.puff < .15 || t.state !== 'drive' || k + s.n > s.spikes.cap) return;
        const c = Math.cos(t.a), q = Math.sin(t.a), y = t.y + at(w, t.x, t.z) + .42 * z, long = Math.min(1.25, t.puff * 1.3); for (const d of s.dirs) { const u = d.x * 1.36, f = d.z * .95; AX.set(d.x * c - d.z * q, d.y + .12, d.x * q + d.z * c).normalize(); s.spikes.setMatrixAt(k, M.compose(V.set(t.x + (u * c - f * q) * z, y + d.y * .7 * z, t.z + (u * q + f * c) * z), Q.setFromUnitVectors(UP, AX), S.set(z, long * z, z))); s.spikes.setColorAt(k++, col.setHex(k % 3 ? C.cream : C.sun).convertSRGBToLinear()); }
      }); K.hide(s.spikes, k);
      s.bars.update({ tubs: b && b.state === 'drive' ? [{ state: 'drive', x: b.x, z: b.z, y: b.y + 1.3 }] : [], floorAt: w.floorAt }, () => Math.ceil(m.air)); s.arrow.show(w, b, b ? K.seat(w, b.id) : C.sun); s.ring.mesh.visible = !!b && b.state === 'drive'; if (b) { s.ring.mesh.material.color.copy(TT.col(K.seat(w, b.id))); s.ring.place(w, b.x, b.z, .72 + b.puff * .4); }
    },
    event(v, w, e) {
      const s = v.mv; if (!s) return; const y = at(w, e.x || 0, e.z || 0) + 1.2; if (e.t === 'leak') { s.jolt = Math.min(1.5, s.jolt + e.n * .5); if (!K.still.matches) for (let i = 0; i < 3; i++) s.smoke.add(e.x + rnd(2), y + .6, e.z + rnd(2), C.cream, .8, .5, rnd(8), rnd(8)); }
      if (e.t === 'puff') { v.shake = Math.min(.9, v.shake + .4); if (!K.still.matches) for (let i = 0; i < 26; i++) { const a = i / 26 * PI * 2; s.bits.add(e.x, y, e.z, Math.cos(a) * 10, 5 + Math.random() * 4, Math.sin(a) * 10, i % 3 ? K.seat(w, e.id) : C.cream, .7, 1.2); } }
    }
  };
})();
