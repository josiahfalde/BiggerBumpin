// Serves the game to this laptop and the controller page to phones, and relays input between them.
// Safe on a shared Wi-Fi: only this laptop (loopback) can be the host or read the room code, files are served
// from public/ only, every message is checked, and floods are cut off instead of crashing the process.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { WebSocketServer } = require('ws'), QR = require('qrcode');
const PORT = +process.env.PORT || 8765, PUB = path.join(__dirname, 'public'), MAX = 8, OPEN = process.argv.includes('--open') && !process.env.TT_NO_OPEN; // TT_NO_OPEN: for tests
// The room code outlives a restart (for half a day), so phones that were playing find their way back by themselves.
const ROOMF = path.join(__dirname, '.room-' + PORT);
const ROOM = (() => {
  try { if (Date.now() - fs.statSync(ROOMF).mtimeMs < 12 * 3600e3) { const r = fs.readFileSync(ROOMF, 'utf8').trim(); if (/^[A-Z]{4}$/.test(r)) return r; } } catch {}
  const r = Array.from(crypto.randomBytes(4), b => 'ABCDEFGHJKMNPQRSTUVWXYZ'[b % 23]).join(''); try { fs.writeFileSync(ROOMF, r); } catch {} return r;
})();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm', '.ico': 'image/x-icon' };
const LIMIT = { sockets: 48, perIp: 6, msgsPerSec: 150, dropAt: 600 }; // a phone sends at most ~62/s

// Which address phones should use. The Windows mobile hotspot (192.168.137.1, adapter "Local Area Connection* N")
// comes first: when it is on, it is the network the players are on. Then Wi-Fi, then wired. VPNs, VM host-only
// adapters, Tailscale/CGNAT (100.64/10) and link-local go last; phones can rarely reach them.
const privIp = ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
function addresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) {
    if ((a.family !== 'IPv4' && a.family !== 4) || a.internal || a.address.startsWith('169.254.')) continue;
    let s = /wi-?fi|wlan|wireless/i.test(name) ? 0 : /ethernet|^eth|^en/i.test(name) ? 2 : 3;
    if (/virtual|vethernet|vmware|vbox|virtualbox|hyper-v|wsl|tailscale|docker|vpn|zerotier|hamachi|radmin|nordlynx|wireguard|bluetooth/i.test(name) || a.address.startsWith('192.168.56.')) s = 9;
    if (!privIp(a.address)) s = Math.max(s, 8);
    if (a.address === '192.168.137.1' || (/^local area connection\*/i.test(name) && privIp(a.address))) s = -1;
    out.push({ name, ip: a.address, s });
  }
  return out.sort((a, b) => a.s - b.s).map(({ name, ip }) => ({ name, ip }));
}
const LOOP = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const isLocal = r => LOOP.includes(r.socket.remoteAddress);
// The Host header must name this machine by IP or as localhost (blocks DNS-rebinding pages from reaching the host socket).
const hostOk = h => { if (!h) return false; const n = h.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase(); return n === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(n) || n === '::1' || n === os.hostname().toLowerCase(); };
const localHost = h => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(h || '');

const server = http.createServer(async (req, res) => {
  const end = (c, t, b, extra) => { if (res.headersSent) return; res.writeHead(c, Object.assign({ 'content-type': t, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' }, extra)); res.end(req.method === 'HEAD' ? undefined : b); };
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, 'text/plain', 'No', { allow: 'GET, HEAD' });
    if (!hostOk(req.headers.host)) return end(421, 'text/plain', 'Use the address shown on the game screen');
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/room.json') {
      if (!isLocal(req) || !localHost(req.headers.host)) return end(403, 'text/plain', 'No');
      const nets = await Promise.all(addresses().map(async n => { const u = `http://${n.ip}:${PORT}/p?${ROOM}`; return { ...n, url: u, qr: await QR.toString(u, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) }; }));
      return end(200, TYPES['.json'], JSON.stringify({ room: ROOM, port: PORT, nets }));
    }
    let p = decodeURIComponent(url.pathname);
    if (p.includes('\0') || p.includes(':')) return end(404, 'text/plain', 'Not found'); // no NUL, no Windows streams/drives
    if (p === '/') p = isLocal(req) ? '/index.html' : '/pad/index.html';
    if (p === '/p' || p === '/pad' || p === '/pad/') p = '/pad/index.html';
    const f = path.normalize(path.join(PUB, p));
    if (!f.startsWith(PUB + path.sep)) return end(404, 'text/plain', 'Not found');
    let st; try { st = fs.statSync(f); } catch { return end(404, 'text/plain', 'Not found'); }
    if (!st.isFile()) return end(404, 'text/plain', 'Not found');
    end(200, TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', fs.readFileSync(f));
  } catch { end(400, 'text/plain', 'Bad request'); }
});
server.headersTimeout = 10000; server.requestTimeout = 20000;

let host = null; const seats = Array(MAX).fill(null); // {token,name,driver,tub,ws,gone}
const kicked = new Set(); // tokens the host removed: they may join again as new players, never retake the seat
const send = (ws, o) => { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); } catch {} };
const pub = i => ({ seat: i, name: seats[i].name, driver: seats[i].driver, tub: seats[i].tub, on: !!seats[i].ws });
const num = (v, m) => typeof v === 'number' || typeof v === 'string' ? (Number.isFinite(+v) ? Math.max(-m, Math.min(m, +v)) : 0) : 0;
const clean = s => String(typeof s === 'string' ? s : '').replace(/[^\p{L}\p{N} '._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Player';
const look = t => t && typeof t === 'object' ? { a: num(t.a, 99) | 0, b: num(t.b, 99) | 0, p: num(t.p, 99) | 0, f: num(t.f, 99) | 0 } : null;
const seatNo = v => Number.isInteger(v) && v >= -1 && v < MAX ? v : null;
const parse = d => { try { const m = JSON.parse(d); return m && typeof m === 'object' && !Array.isArray(m) && typeof m.t === 'string' ? m : null; } catch { return null; } };
const free = () => seats.filter(s => !s || (!s.ws && Date.now() - s.gone > 60000)).length;

const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
const perIp = new Map();
server.on('upgrade', (req, sock, head) => {
  sock.on('error', () => {});
  try {
    const o = req.headers.origin; // only pages this server served may connect (tools with no Origin are allowed)
    if (o && new URL(o).host !== req.headers.host) return sock.destroy();
    if (!hostOk(req.headers.host)) return sock.destroy();
    const ip = req.socket.remoteAddress, path_ = req.url;
    const wantHost = path_ === '/host' && isLocal(req) && localHost(req.headers.host);
    if (!wantHost && path_ !== '/pad') return sock.destroy();
    if (!wantHost && (wss.clients.size >= LIMIT.sockets || (!LOOP.includes(ip) && (perIp.get(ip) || 0) >= LIMIT.perIp))) return sock.destroy();
    wss.handleUpgrade(req, sock, head, ws => {
      ws.on('error', () => {});
      if (wantHost) return onHost(ws);
      perIp.set(ip, (perIp.get(ip) || 0) + 1); ws.on('close', () => { const n = (perIp.get(ip) || 1) - 1; n ? perIp.set(ip, n) : perIp.delete(ip); });
      onPad(ws);
    });
  } catch { sock.destroy(); }
});
function onHost(ws) {
  if (host) { const old = host; host = null; old.close(4001, 'replaced'); }
  host = ws; send(ws, { t: 'seats', seats: seats.map((s, i) => s && pub(i)).filter(Boolean) });
  ws.on('message', d => { const m = parse(d); if (!m) return;
    const i = seatNo(m.seat); if (i === null) return;
    if (m.t === 'pad' && m.m && typeof m.m === 'object') { if (i === -1) seats.forEach(s => s && send(s.ws, m.m)); else if (seats[i]) send(seats[i].ws, m.m); }
    if (m.t === 'kick' && i >= 0 && seats[i]) { const s = seats[i]; seats[i] = null; kicked.add(s.token); if (s.ws) { send(s.ws, { t: 'kicked' }); s.ws.close(4003, 'kicked'); } send(host, { t: 'left', seat: i }); }
  });
  ws.on('close', () => { if (host === ws) { host = null; seats.forEach(s => s && send(s.ws, { t: 'nohost' })); } });
  seats.forEach(s => s && send(s.ws, { t: 'host' }));
}
function onPad(ws) {
  let seat = -1, n = 0; const reset = setInterval(() => (n = 0), 1000); ws.alive = true;
  ws.on('pong', () => (ws.alive = true));
  const early = setTimeout(() => seat < 0 && ws.close(4000, 'idle'), 120000);
  ws.on('message', d => {
    if (++n > LIMIT.msgsPerSec) { if (n > LIMIT.dropAt) ws.terminate(); return; }
    const m = parse(d); if (!m) return;
    if (m.t === 'ping') return send(ws, { t: 'pong', n: num(m.n, 1e15) });
    if (m.t === 'check') { // before joining: is this the right room, and is there space?
      if ((typeof m.room === 'string' ? m.room : '').toUpperCase() !== ROOM) return send(ws, { t: 'no', why: 'room' });
      const mine = typeof m.token === 'string' && seats.some(s => s && s.token === m.token);
      return send(ws, { t: 'ok', host: !!host, back: mine, full: !mine && !free() });
    }
    if (m.t === 'join') {
      if (seat >= 0) return;
      if ((typeof m.room === 'string' ? m.room : '').toUpperCase() !== ROOM) return send(ws, { t: 'no', why: 'room' });
      const tok = typeof m.token === 'string' ? m.token.slice(0, 64) : '';
      if (tok && kicked.has(tok)) return send(ws, { t: 'no', why: 'kicked' });
      let i = tok ? seats.findIndex(s => s && s.token === tok) : -1;
      const back = i >= 0;
      if (!back) {
        const was = seatNo(m.was); i = was !== null && was >= 0 && !seats[was] ? was : seats.findIndex(s => !s); // after a restart everyone gets the seat they had
        if (i < 0) i = seats.findIndex(s => !s.ws && Date.now() - s.gone > 60000);
        if (i < 0) return send(ws, { t: 'no', why: 'full' });
        if (seats[i]) send(host, { t: 'left', seat: i });
        seats[i] = { token: crypto.randomBytes(12).toString('hex') };
      }
      const s = seats[i]; if (s.ws && s.ws !== ws) { const o = s.ws; s.ws = null; send(o, { t: 'moved' }); o.close(4001, 'moved'); }
      s.ws = ws; seat = i; if (!back || m.name) { s.name = clean(m.name); s.driver = num(m.driver, 99) | 0; s.tub = look(m.tub); }
      send(ws, { t: 'seat', seat: i, token: s.token, host: !!host, name: s.name, driver: s.driver, tub: s.tub });
      return send(host, { t: back ? 'back' : 'joined', ...pub(i) });
    }
    if (seat < 0 || !seats[seat] || seats[seat].ws !== ws) return;
    if (m.t === 'in') return send(host, { t: 'in', seat, x: num(m.x, 1), z: num(m.z, 1), b: m.b ? 1 : 0, i: m.i ? 1 : 0 });
    if (m.t === 'look') { const s = seats[seat]; s.name = clean(m.name); s.driver = num(m.driver, 99) | 0; s.tub = look(m.tub); return send(host, { t: 'look', ...pub(seat) }); }
    if (m.t === 'ready' || m.t === 'menu') return send(host, { t: m.t, seat, v: String(typeof m.v === 'string' || typeof m.v === 'number' ? m.v : '').slice(0, 24) });
    if (m.t === 'leave') { seats[seat] = null; send(host, { t: 'left', seat }); seat = -1; ws.close(4002, 'left'); }
  });
  ws.on('close', () => { clearInterval(reset); clearTimeout(early); if (seat >= 0 && seats[seat] && seats[seat].ws === ws) { seats[seat].ws = null; seats[seat].gone = Date.now(); send(host, { t: 'drop', seat }); } });
}
// Phones that vanish without closing (screen off, out of range) are dropped within ~5 s so their tub hands over to a bot.
setInterval(() => wss.clients.forEach(c => { if (c === host || c.alive === undefined) return; if (!c.alive) return c.terminate(); c.alive = false; try { c.ping(); } catch {} }), 2500).unref();

const openBrowser = () => require('child_process').spawn('cmd', ['/c', 'start', '', `http://localhost:${PORT}`], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
process.on('uncaughtException', e => console.error('Kept running after an error:', e && e.message)); // a bad packet must never end a party

server.on('error', e => {
  if (e.code !== 'EADDRINUSE') { console.error(e.message); process.exit(1); }
  // Something already has the port. If it is Bumperjack, just show it again; otherwise say what to do.
  http.get({ host: '127.0.0.1', port: PORT, path: '/room.json', headers: { host: 'localhost:' + PORT }, timeout: 1500 }, r => {
    let b = ''; r.on('data', c => (b += c)); r.on('end', () => {
      let ours = false; try { ours = !!JSON.parse(b).room; } catch {}
      if (ours) { console.log(`Bumperjack is already running: http://localhost:${PORT}\nThis window can be closed.`); if (OPEN) openBrowser(); process.exit(0); }
      console.error(`Port ${PORT} is used by another program. Close it, or start with a different port: set PORT=8766`); process.exit(1);
    });
  }).on('error', () => { console.error(`Port ${PORT} is busy. Close the program using it and try again.`); process.exit(1); });
});
server.listen(PORT, () => {
  const a = addresses();
  console.log(`Bumperjack is running. Keep this window open while you play.\n\nGame:   http://localhost:${PORT}\nPhones: ${a.length ? a.map(n => `http://${n.ip}:${PORT}/p?${ROOM}   (${n.name})`).join('\n        ') : 'no network found. Join a Wi-Fi or turn on Mobile hotspot, then reload the game screen.'}`);
  if (OPEN) openBrowser();
});
