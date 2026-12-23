// 3D view core: scene, sun, sea, deck hatches, shared camera. Plug-ins:
//   TT.views.arenas[id] = { build(v,w), update(v,w,dt), event(v,w,e) }   add meshes to v.arena
//   TT.views.modes[id]  = same shape                                      add meshes to v.fx
//   TT.makeTub(seat) -> THREE.Group with userData.update(t,w,dt)          (tubs.js replaces the placeholder)
//   TT.views.items = { update(v,w,dt), event(v,w,e) }
(function () {
  const TT = window.TT, T = window.THREE, C = TT.CELL;
  TT.views = { arenas: {}, modes: {}, items: null };
  const PAL = TT.PAL = { sky: 0x8fd3e8, haze: 0xd9f0ee, sea: 0x1f8a93, seaLight: 0x4fb9b4, deck: [0xd9a066, 0xcf9459, 0xe0ab74], under: 0x7a4a2b, rail: 0xf4f1e6, sun: 0xfff0d0, coral: 0xe4572e, mustard: 0xf2b632, ink: 0x173a40,
    seats: [0xe4572e, 0x2a7de1, 0xf2b632, 0x2f9e5b, 0xe86fa4, 0x7b4b2a, 0xf4f1e6, 0x173a40] };
  // Always make colours through TT.col / TT.mat: r128 needs hex values converted to linear light.
  TT.col = c => new T.Color(c).convertSRGBToLinear();
  TT.mat = (c, o) => new T.MeshStandardMaterial(Object.assign({ color: TT.col(c), roughness: .75, metalness: 0 }, o));
  TT.makeTub = TT.makeTub || function (s) {
    const g = new T.Group(), b = new T.Mesh(new T.CylinderGeometry(1, .8, .8, 20), TT.mat(PAL.seats[s.id % 8])); b.position.y = .55; b.castShadow = true;
    const n = new T.Mesh(new T.BoxGeometry(.5, .2, .3), TT.mat(PAL.rail)); n.position.set(.8, .8, 0); g.add(b, n); return g;
  };
  TT.createView = function (canvas) {
    const v = { canvas, shake: 0, tubs: [] };
    const r = v.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.outputEncoding = T.sRGBEncoding; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    const s = v.scene = new T.Scene(); s.background = TT.col(PAL.sky); s.fog = new T.Fog(0, 84, 205); s.fog.color = TT.col(PAL.haze);
    v.foot = .11; // share of the screen under the player cards: the camera frames play above it
    v.cam = new T.PerspectiveCamera(38, 1, .5, 400);
    s.add(new T.HemisphereLight(0xe8fbff, 0x8a6a4a, .75));
    const sun = v.sun = new T.DirectionalLight(PAL.sun, 1.05); sun.position.set(-22, 38, 16); sun.castShadow = true; sun.shadow.mapSize.set(2560, 2304);
    Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 36, bottom: -32, // every deck and the scenery beside it, seen from the sun
      near: 5, far: 100 }); sun.shadow.bias = -.0006; s.add(sun);
    const sea = v.sea = new T.Mesh(new T.PlaneGeometry(420, 420, 70, 70), TT.mat(PAL.sea, { roughness: .35, flatShading: true })); sea.rotation.x = -Math.PI / 2; sea.position.y = -8; s.add(sea);
    v.arena = new T.Group(); v.fx = new T.Group(); v.actors = new T.Group(); s.add(v.arena, v.fx, v.actors);

    // Dispose everything a match added, then rebuild.
    const clear = g => { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); }); while (g.children.length) g.remove(g.children[0]); };
    v.load = w => {
      [v.arena, v.fx, v.actors].forEach(clear); v.w = w; v.round = 0;
      v.tubs = w.tubs.map(t => { const m = TT.makeTub(t); v.actors.add(m); return m; });
      deck(w); rails(w);
      const a = TT.views.arenas[w.arena.id], m = TT.views.modes[w.mode.id]; if (a && a.build) a.build(v, w); if (m && m.build) m.build(v, w);
    };
    const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), ONE = new T.Vector3(1, 1, 1), E = new T.Euler(), col = new T.Color();
    function deck(w) { // four boards per hatch, instanced
      const n = w.cells.size * 4, g = new T.BoxGeometry(C - .06, .35, C / 4 - .05), im = v.boards = new T.InstancedMesh(g, TT.mat(0xffffff), n);
      im.receiveShadow = true; im.castShadow = true; im.frustumCulled = false; v.cellList = [...w.cells.values()].map(c => ({ key: c.i + ',' + c.k, drop: 0 }));
      v.cellList.forEach((c, i) => { for (let b = 0; b < 4; b++) im.setColorAt(i * 4 + b, col.setHex(PAL.deck[(i * 7 + b * 5) % 3]).convertSRGBToLinear()); });
      v.arena.add(im);
    }
    function rails(w) {
      v.wallMeshes = []; if (TT.views.arenas[w.arena.id] && TT.views.arenas[w.arena.id].ownWalls) return;
      for (const s of w.walls) { const L = Math.hypot(s.x2 - s.x1, s.z2 - s.z1), m = new T.Mesh(L < .1 ? new T.CylinderGeometry(s.r, s.r, 1.4, 24) : new T.BoxGeometry(L + s.r, .28, s.r * 1.4), TT.mat(L < .1 ? PAL.coral : PAL.rail)); m.castShadow = true; v.arena.add(m); v.wallMeshes.push([s, m, L]); }
    }
    v.update = (w, dt) => {
      for (let i = 0; i < v.cellList.length; i++) {
        const q = v.cellList[i], c = w.cells.get(q.key); if (!c) continue; const h = w.arena.floor && c.state !== 'gone' ? w.arena.floor(w, c.x, c.z, c) : null;
        q.drop = c.state === 'gone' ? q.drop + dt : 0; const j = c.state === 'shake' ? Math.sin(w.t * 60 + i) * .07 : 0, y = (h ? h.h || 0 : 0) - .18 - q.drop * q.drop * 14;
        E.set(q.drop * 1.3, 0, q.drop * .9 + j * .5); Q.setFromEuler(E);
        for (let b = 0; b < 4; b++) { V.set(c.x + j, y - (c.state === 'shake' ? .12 : 0), c.z + (b - 1.5) * C / 4); v.boards.setMatrixAt(i * 4 + b, M.compose(V, Q, ONE)); }
        if (v.paintCell) v.paintCell(c, i, v.boards);
      }
      v.boards.instanceMatrix.needsUpdate = true; if (v.boards.instanceColor) v.boards.instanceColor.needsUpdate = !!v.paintCell;
      for (const [s, m, L] of v.wallMeshes) { m.position.set((s.x1 + s.x2) / 2, .7, (s.z1 + s.z2) / 2); m.rotation.y = -Math.atan2(s.z2 - s.z1, s.x2 - s.x1); }
      w.tubs.forEach((t, i) => { const m = v.tubs[i]; m.visible = t.state === 'drive' || t.state === 'fall'; const f = w.floorAt(t.x, t.z); m.position.set(t.x, t.y + (f ? f.h || 0 : 0), t.z); m.rotation.y = -t.a; m.rotation.z = t.state === 'fall' ? t.y * .12 : 0; if (m.userData.update) m.userData.update(t, w, dt); });
      for (const p of [TT.views.arenas[w.arena.id], TT.views.modes[w.mode.id], TT.views.items]) if (p && p.update) p.update(v, w, dt);
      waves(dt); camera(w, dt);
    };
    v.event = (w, e) => { if (e.t === 'hit') v.shake = Math.min(.8, v.shake + e.power * .018); for (const p of [TT.views.arenas[w.arena.id], TT.views.modes[w.mode.id], TT.views.items]) if (p && p.event) p.event(v, w, e); };
    let st = 0; function waves(dt) { st += dt; const p = sea.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * .16 + st * 1.1) * .5 + Math.cos(p.getY(i) * .21 + st * .8) * .45); p.needsUpdate = true; }
    // One camera, framed on the deck that is left: the map fills the screen, and as hatches fall it moves in.
    // For a fixed tilt the closest camera that keeps every point inside the frame has an exact answer, so nothing is guessed.
    const still = matchMedia('(prefers-reduced-motion: reduce)'), C2 = TT.CELL / 2;
    function outline(w) { // points that must stay in shot: the farthest deck in 16 directions, floor and car height
      const F = w.arena.frame, at = []; if (F) for (const sx of [-1, 1]) for (const sz of [-1, 1]) at.push([sx * F.x, sz * F.z]);
      else {
        const best = Array(16).fill(-1e9); for (const c of w.cells.values()) if (c.state !== 'gone') for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, q = c.x * Math.cos(a) + c.z * Math.sin(a); if (q > best[k]) { best[k] = q; at[k] = [c.x + Math.sign(Math.round(Math.cos(a) * 9)) * C2, c.z + Math.sign(Math.round(Math.sin(a) * 9)) * C2]; } }
        for (const t of w.tubs) if (t.state === 'drive') at.push([t.x, t.z]);
        if (w.m.nets) for (const q of w.m.nets) for (const s of [-1, 1]) at.push(q.ax === 'z' ? [q.x + s * q.w / 2, q.z + q.out * 2] : [q.x + q.out * 2, q.z + s * q.w / 2]);
      }
      return at.filter(Boolean);
    }
    function fit(pts, el) { // el: how steeply the camera looks down
      const s = Math.sin(el), c = Math.cos(el), ty = Math.tan(v.cam.fov * Math.PI / 360), tx = ty * v.cam.aspect * .965, up = ty * .8, dn = ty * .95; // room for the clock above
      let a = -1e9, b = 1e9, e = -1e9, f = 1e9; // camera axes: x right, u up the screen, d away from the camera
      for (const [x, z] of pts) for (const y of [0, 1.9]) { const u = y * c - z * s, d = -y * s - z * c; a = Math.max(a, x - tx * d); b = Math.min(b, x + tx * d); e = Math.max(e, u - up * d); f = Math.min(f, u + dn * d); }
      const dw = (a - b) / (2 * tx), dh = (e - f) / (up + dn), D = Math.max(20, dw, dh); return { dw, dh, D, a, b, e, f, tx, up, dn, x: (a + b) / 2, u: (e - up * D + f + dn * D) / 2, s, c };
    }
    // Knockout games, two cars left: move in on the pair, closer as they close in and back out as they part. Never wider than the whole map.
    const NEAR = 18.5; // closest the camera gets
    function duel(w, all) {
      if (still.matches || !(w.mode.last || w.mode.lives) || w.mode.wide || w.phase === 'count') return null;
      const left = w.tubs.filter(t => t.state !== 'out'); if (!left.length || left.length > 2 || left.some(t => t.state === 'wait')) return null; // someone is coming back: show the map
      const gap = left[1] ? Math.hypot(left[0].x - left[1].x, left[0].z - left[1].z) : 0, ROOM = 3.5 + gap * .32; // floor kept in view round each car
      const at = []; for (const t of left) { for (const [x, z] of [[-ROOM, 0], [ROOM, 0], [0, -ROOM], [0, ROOM]]) at.push([t.x + x, t.z + z]); for (const p of w.props || []) if (p.kind === 'saw' && Math.hypot(p.x - t.x, p.z - t.z) < 9) at.push([p.x, p.z]); }
      const q = fit(at, v.tilt), D = Math.max(q.dw, q.dh, NEAR + gap * .6); if (D >= all.D) return null;
      const g = TT.clamp((D / all.D - .8) / .2, 0, 1), u = (q.e - q.up * D + q.f + q.dn * D) / 2; // the last fifth slides over to the full shot, so nothing jumps
      return { x: q.x + (all.x - q.x) * g, u: u + (all.u - u) * g, D, cars: fit(left.map(t => [t.x, t.z]).flatMap(([x, z]) => [[x - 2, z - 2], [x + 2, z + 2]]), v.tilt) };
    }
    function camera(w, dt) {
      const pts = outline(w); if (!pts.length) return;
      if (v.tiltFor !== w || v.tiltAsp !== v.cam.aspect) { v.tiltFor = w; v.tiltAsp = v.cam.aspect; v.tilt = .8; for (let el = .8; el <= 1.13; el += .03) { const q = fit(pts, el); if (q.dh > q.dw) break; v.tilt = el; } v.now = null; } // wide maps are seen from higher up, so they fill the height too
      const q = fit(pts, v.tilt), z2 = duel(w, q), o = z2 || q, n = v.now || (v.now = { x: q.x, u: q.u, D: q.D }), ease = r => 1 - Math.exp(-dt * r), k = ease(z2 ? 4 : 2.2);
      n.x += (o.x - n.x) * k; n.u += (o.u - n.u) * k; n.D += (o.D - n.D) * ease(z2 && o.D > n.D ? 6 : 2.2); // out quicker than in
      if (z2) { const h = z2.cars; n.D = Math.max(n.D, h.dw, h.dh); n.x = TT.clamp(n.x, h.a - h.tx * n.D, h.b + h.tx * n.D); n.u = TT.clamp(n.u, h.e - h.up * n.D, h.f + h.dn * n.D); } // both cars stay in shot, whatever the easing says
      v.close = z2 ? n.D / q.D : 1;
      v.shake *= Math.exp(-dt * 7); const j = still.matches ? 0 : v.shake * v.close, jx = (Math.random() - .5) * j, jz = (Math.random() - .5) * j;
      // back from camera axes to the world: up = (0, c, -s), away = (0, -s, -c)
      const y = n.u * q.c + n.D * q.s, z = -n.u * q.s + n.D * q.c; v.cam.position.set(n.x + jx, y, z + jz); v.cam.lookAt(n.x + jx, y - q.s, z + jz - q.c);
    }
    v.resize = () => { const W = canvas.clientWidth, H = canvas.clientHeight; r.setSize(W, H, false); const F = H * (1 - v.foot); v.cam.aspect = W / Math.max(1, F); v.cam.setViewOffset(W, F, 0, 0, W, H); }; addEventListener('resize', v.resize); v.resize();
    v.render = () => r.render(s, v.cam);
    v.project = (x, y, z) => { V.set(x, y, z).project(v.cam); return { x: (V.x + 1) / 2 * canvas.clientWidth, y: (1 - V.y) / 2 * canvas.clientHeight }; };
    return v;
  };
})();
