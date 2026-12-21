// Paikallinen testipalvelin, joka toteuttaa saman rajapinnan kuin apps-script/Code.gs (muistissa).
// Käyttö: node dev/mock-api.js  ->  http://localhost:8790  (aseta osoite pelin Kaverit-valikossa)
const http = require('http');
const players = new Map(); // id -> row
const friends = []; // {owner, friend}
const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ALIAS_ADJ = ['Nopea', 'Utelias', 'Rohkea', 'Iloinen', 'Hiljainen', 'Tuulinen', 'Kultainen', 'Reipas', 'Utuinen', 'Aurinkoinen', 'Hurja', 'Sininen', 'Punainen', 'Vihreä', 'Pieni', 'Viisas', 'Pirteä', 'Lempeä', 'Kiltti', 'Sulava', 'Rento', 'Hassu', 'Tähtinen', 'Lumoava', 'Salaperäinen', 'Kimmeltävä'];
const ALIAS_ANI = ['Kettu', 'Pöllö', 'Saukko', 'Hylje', 'Joutsen', 'Siili', 'Kärppä', 'Lokki', 'Ilves', 'Majava', 'Hirvi', 'Orava', 'Kotka', 'Sorsa', 'Jänis', 'Kurki', 'Näätä', 'Peura', 'Susi', 'Karhu', 'Metso', 'Varis', 'Pöllönen', 'Taimen', 'Delfiini', 'Lunni'];
const alias = (s) => { const p = String(s ?? '').split(' '); return p.length === 2 && ALIAS_ADJ.includes(p[0]) && ALIAS_ANI.includes(p[1]) ? p.join(' ') : 'Ratsastaja'; };
const newCode = () => { for (;;) { let c = ''; for (let i = 0; i < 8; i++) c += chars[Math.floor(Math.random() * chars.length)]; if (![...players.values()].some((p) => p.code === c)) return c; } };
const clean = (s, n) => String(s == null ? '' : s).replace(/[<>"&]/g, '').slice(0, n);
const num = (v, l) => { v = Number(v); return Number.isFinite(v) ? Math.max(-l, Math.min(l, v)) : 0; };

function auth(req) {
  const id = clean(req.id, 40), secret = clean(req.secret, 60);
  if (id.length < 8 || secret.length < 12) throw new Error('bad identity');
  const p = players.get(id);
  if (p && p.secret !== secret) throw new Error('auth');
  return { id, secret, p };
}
function sync(req) {
  const a = auth(req); const now = Date.now();
  const code = a.p ? a.p.code : newCode();
  const share = req.share !== false; const inv = req.inv || {};
  players.set(a.id, { id: a.id, secret: a.secret, code, name: alias(req.name), coat: /^#[0-9a-f]{6}$/i.test(req.coat) ? req.coat : '#8b5a2b', look: Number.isInteger(req.look) && req.look >= 0 && req.look < 16384 ? req.look : 0, x: share ? num(req.x, 20000) : null, n: share ? num(req.n, 20000) : null, h: num(req.h, 10), v: num(req.v, 40), invX: inv.t ? num(inv.x, 20000) : null, invN: inv.t ? num(inv.n, 20000) : null, invT: inv.t ? num(inv.t, 4e12) : 0, msgI: Number.isInteger((req.msg || {}).i) && req.msg.i >= 0 && req.msg.i < 14 ? req.msg.i : null, msgT: num((req.msg || {}).t, 4e12), seen: now, share });
  const byCode = {}; for (const p of players.values()) byCode[p.code] = p;
  const mine = new Set(friends.filter((f) => f.owner === code).map((f) => f.friend));
  const theirs = new Set(friends.filter((f) => f.friend === code).map((f) => f.owner));
  const out = { ok: true, code, now, friends: [], outgoing: [], incoming: [] };
  for (const c of mine) { const r = byCode[c]; if (!r) continue; if (theirs.has(c)) out.friends.push({ code: c, name: r.name, coat: r.coat, look: r.look, age: now - r.seen, x: r.x, n: r.n, h: r.h, v: r.v, inv: r.invX != null && now - r.invT < 600000 ? { x: r.invX, n: r.invN, t: r.invT } : null, msg: r.msgI != null && now - r.msgT < 60000 ? { i: r.msgI, t: r.msgT } : null }); else out.outgoing.push({ code: c, name: r.name }); }
  for (const c of theirs) if (!mine.has(c) && byCode[c]) out.incoming.push({ code: c, name: byCode[c].name });
  return out;
}
function addFriend(req) {
  const a = auth(req); if (!a.p) throw new Error('sync first');
  const target = clean(req.code, 10).toUpperCase();
  if (target === a.p.code) throw new Error('Se on oma koodisi');
  const t = [...players.values()].find((p) => p.code === target);
  if (t && !friends.some((f) => f.owner === a.p.code && f.friend === target)) friends.push({ owner: a.p.code, friend: target });
  return { ok: true };
}
function removeFriend(req) {
  const a = auth(req); if (!a.p) throw new Error('sync first');
  const target = clean(req.code, 10).toUpperCase();
  for (let i = friends.length - 1; i >= 0; i--) { const f = friends[i]; if ((f.owner === a.p.code && f.friend === target) || (f.owner === target && f.friend === a.p.code)) friends.splice(i, 1); }
  return { ok: true };
}
http.createServer((rq, rs) => {
  const h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Content-Type': 'application/json' };
  if (rq.method === 'OPTIONS') { rs.writeHead(204, h); return rs.end(); }
  let b = ''; rq.on('data', (d) => (b += d));
  rq.on('end', () => {
    let res;
    try { const req = JSON.parse(b || '{}'); res = { sync, addFriend, removeFriend }[req.action]?.(req) ?? { error: 'unknown action' }; } catch (e) { res = { error: String(e.message || e) }; }
    rs.writeHead(200, h); rs.end(JSON.stringify(res));
  });
}).listen(8790, () => console.log('mock-api http://localhost:8790'));
