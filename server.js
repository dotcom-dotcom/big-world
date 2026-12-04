'use strict';
/* Máy chủ cho "Đấu Trường Tri Thức": phục vụ trang game, ghép trận và chuyển tin giữa các người chơi (long-polling), lưu bảng xếp hạng.
   Không cần cài thêm gói nào: chỉ cần Node.js 18 trở lên.  Chạy:  node server.js   (mặc định cổng 3000, đổi bằng biến PORT) */
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.env.PORT || 3000;
const DATA = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const HTML = path.join(__dirname, 'index.html');
let DB = { rank: {} };
try { DB = Object.assign({ rank: {} }, JSON.parse(fs.readFileSync(DATA, 'utf8'))); } catch (e) {}
let dirty = false;
function flushDB() {
  if (!dirty) return;
  try { fs.mkdirSync(path.dirname(DATA), { recursive: true }); fs.writeFileSync(DATA, JSON.stringify(DB)); dirty = false; }
  catch (e) { console.error('Không thể lưu bảng xếp hạng:', e.message); }
}
setInterval(flushDB, 5000);
const now = () => Date.now();
const toks = new Map();            // uid -> token (gắn ở lần đầu thấy)
const peers = new Map();           // peerId -> {peer, uid, q, seq, waiters, last, rooms, hits}
const rooms = new Map();           // name -> {p: Map(peerId -> presence)}
const OK_UID = /^[a-z0-9]{6,40}$/i, OK_TOK = /^[a-f0-9]{16,64}$/, OK_ROOM = /^[a-zA-Z0-9_-]{1,32}$/, OK_TOPIC = /^[a-z0-9_-]{1,16}$/;
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"'`]/g, '').slice(0, n);
const send = (res, code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); };
function body(req, cb) { let s = ''; req.on('data', c => { s += c; if (s.length > 6000) req.destroy(); }); req.on('end', () => { try { cb(JSON.parse(s || '{}')); } catch (e) { cb(null); } }); }
function push(p, ev) {
  ev.n = ++p.seq; p.q.push(ev); if (p.q.length > 200) p.q.shift();
  const w = p.waiters.splice(0);
  w.forEach(x => { clearTimeout(x.t); x.res && send(x.res, 200, { events: p.q.filter(e => e.n > x.since), next: p.seq }); });
}
function peerList(room) { const r = rooms.get(room); return r ? [...r.p.entries()].filter(([id]) => peers.has(id)).map(([id, pr]) => ({ peer: id, by: peers.get(id).uid, presence: pr })) : []; }
function broadcastPeers(room) { const r = rooms.get(room); if (!r) return; const list = peerList(room); [...r.p.keys()].forEach(id => { const p = peers.get(id); if (p) push(p, { k: 'peers', room, peers: list }); }); }
function leave(p, room) { const r = rooms.get(room); if (!r) return; r.p.delete(p.peer); p.rooms.delete(room); if (!r.p.size) rooms.delete(room); else broadcastPeers(room); }
function dropPeer(p) { [...p.rooms].forEach(rm => leave(p, rm)); p.waiters.splice(0).forEach(x => { clearTimeout(x.t); try { x.res.end(); } catch (e) {} }); peers.delete(p.peer); }
// Long-poll có thể chờ tối đa 20 giây; timeout peer dài hơn để tránh rớt phòng giữa các lượt poll.
setInterval(() => { const t = now(); [...peers.values()].forEach(p => { if (t - p.last > 45000) dropPeer(p); }); }, 5000);
function auth(b) { const p = peers.get(String(b.peer || '')); if (!p) return { err: 'unknown peer' }; if (toks.get(p.uid) !== b.tok) return { err: 'bad token' }; p.last = now(); const t = now(); p.hits = (p.hits || []).filter(x => t - x < 10000); if (p.hits.length > 150) return { err: 'rate limit' }; p.hits.push(t); return { p }; }
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v || 0)));
function setRank(uid, d) {
  const old = DB.rank[uid], t = now();
  let rp = int(d.rp, 0, 4000);
  if (old) { if (t - (old.t || 0) < 8000) return 'quá nhanh'; rp = Math.max(old.rp - 45, Math.min(old.rp + 45, rp)); } else rp = Math.max(900, Math.min(1400, rp));
  DB.rank[uid] = { nick: clean(d.nick, 16) || 'Người chơi', av: clean(d.av, 4) || '🧙', rp, w: int(d.w, 0, 100000), l: int(d.l, 0, 100000), d: int(d.d, 0, 100000), tw: int(d.tw, 0, 999), lv: int(d.lv, 1, 999), t };
  dirty = true; return null;
}
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), p = u.pathname;
  if (req.method === 'GET' && (p === '/' || p === '/index.html')) { fs.readFile(HTML, (e, b) => { if (e) { res.writeHead(404); res.end('Thiếu file index.html cạnh server.js'); } else { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(b); } }); return; }
  if (req.method === 'GET' && p === '/api/ping') return send(res, 200, { ok: true, game: 'rpg-rank', peers: peers.size });
  if (req.method === 'GET' && p === '/api/poll') {
    const b = { peer: u.searchParams.get('peer'), tok: u.searchParams.get('tok') }, a = auth(b); if (a.err) return send(res, 200, { error: a.err });
    const pr = a.p, since = +u.searchParams.get('since') || 0, ev = pr.q.filter(e => e.n > since);
    if (ev.length) return send(res, 200, { events: ev, next: pr.seq });
    const w = { res, since, t: setTimeout(() => { pr.waiters = pr.waiters.filter(x => x !== w); send(res, 200, { events: [], next: pr.seq }); }, 20000) };
    pr.waiters.push(w); req.on('close', () => { clearTimeout(w.t); pr.waiters = pr.waiters.filter(x => x !== w); }); return;
  }
  if (req.method === 'GET' && p === '/api/db') {
    if (u.searchParams.get('doc')) { const m = /^rank\/([a-z0-9]+)$/i.exec(u.searchParams.get('doc')); return send(res, 200, { data: m ? DB.rank[m[1]] || null : null }); }
    if (u.searchParams.get('c') === 'rank') { const n = int(u.searchParams.get('limit'), 1, 50); const docs = Object.entries(DB.rank).map(([id, data]) => ({ id, data })).sort((a, b) => b.data.rp - a.data.rp).slice(0, n); return send(res, 200, { docs }); }
    return send(res, 400, { error: 'bad query' });
  }
  if (req.method === 'POST') return body(req, b => {
    if (!b) return send(res, 400, { error: 'bad json' });
    if (p === '/api/hello') {
      const uid = String(b.uid || ''), tok = String(b.tok || ''), tab = String(b.tab || '').replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'x';
      if (!OK_UID.test(uid) || !OK_TOK.test(tok)) return send(res, 400, { error: 'bad id' });
      if (toks.has(uid) && toks.get(uid) !== tok) return send(res, 403, { error: 'bad token' });
      toks.set(uid, tok); const peer = uid + '.' + tab; if (peers.has(peer)) dropPeer(peers.get(peer));
      peers.set(peer, { peer, uid, q: [], seq: 0, waiters: [], last: now(), rooms: new Set(), hits: [] }); return send(res, 200, { peer });
    }
    const a = auth(b); if (a.err) return send(res, a.err === 'rate limit' ? 429 : 401, { error: a.err }); const pr = a.p;
    if (p === '/api/room') {
      const room = String(b.room || ''); if (!OK_ROOM.test(room)) return send(res, 400, { error: 'bad room' });
      if (b.op === 'join') { if (pr.rooms.size >= 4 && !pr.rooms.has(room)) return send(res, 400, { error: 'too many rooms' }); let r = rooms.get(room); if (!r) rooms.set(room, r = { p: new Map() }); if (r.p.size >= 8 && !r.p.has(pr.peer)) return send(res, 400, { error: 'room full' }); if (!r.p.has(pr.peer)) r.p.set(pr.peer, {}); pr.rooms.add(room); broadcastPeers(room); return send(res, 200, { ok: true }); }
      if (!pr.rooms.has(room)) return send(res, 400, { error: 'not in room' });
      if (b.op === 'leave') { leave(pr, room); return send(res, 200, { ok: true }); }
      if (b.op === 'presence') { const cur = rooms.get(room).p.get(pr.peer) || {}, patch = b.presence && typeof b.presence === 'object' ? b.presence : {}; Object.keys(patch).slice(0, 12).forEach(k => { if (!/^[a-zA-Z0-9_]{1,12}$/.test(k)) return; const v = patch[k]; if (v === null) delete cur[k]; else if (typeof v === 'number' || typeof v === 'boolean') cur[k] = v; else if (typeof v === 'string') cur[k] = clean(v, 40); }); rooms.get(room).p.set(pr.peer, cur); broadcastPeers(room); return send(res, 200, { ok: true }); }
      if (b.op === 'emit') { const topic = String(b.topic || ''); if (!OK_TOPIC.test(topic)) return send(res, 400, { error: 'bad topic' }); const data = JSON.stringify(b.data === undefined ? null : b.data).length < 1500 ? b.data : null; [...rooms.get(room).p.keys()].forEach(id => { const q = peers.get(id); if (q) push(q, { k: 'msg', room, topic, data, from: { peer: pr.peer, by: pr.uid } }); }); return send(res, 200, { ok: true }); }
      return send(res, 400, { error: 'bad op' });
    }
    if (p === '/api/db') { const m = /^rank\/([a-z0-9]+)$/i.exec(String(b.path || '')); if (!m || m[1] !== pr.uid) return send(res, 403, { error: 'chỉ được ghi hàng của chính bạn' }); const e = setRank(pr.uid, b.data || {}); return send(res, e ? 429 : 200, e ? { error: e } : { ok: true }); }
    return send(res, 404, { error: 'not found' });
  });
  res.writeHead(404); res.end('Not found');
});
server.listen(PORT, () => console.log('Đấu Trường Tri Thức đang chạy tại http://localhost:' + PORT));
process.on('SIGINT', () => { flushDB(); server.close(() => process.exit(0)); });
process.on('SIGTERM', () => { flushDB(); server.close(() => process.exit(0)); });
