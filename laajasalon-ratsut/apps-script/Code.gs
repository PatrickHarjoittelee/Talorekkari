/**
 * Laajasalon Ratsut — kaveripalvelu (Google Apps Script + Google Sheets)
 *
 * Käyttöönotto:
 *  1. Luo uusi Google Sheets -taulukko. Valitse Laajennukset > Apps Script.
 *  2. Liitä tämä koodi (korvaa oletuskoodi) ja tallenna.
 *  3. Deploy > New deployment > tyyppi "Web app".
 *       Execute as: Me   ·   Who has access: Anyone
 *  4. Kopioi web app -osoite (päättyy /exec) peliin: Valikko (T) > Kaverit > Yhteysosoite.
 *
 * Välilehdet "players" ja "friends" luodaan automaattisesti.
 * Sijainti näkyy toiselle pelaajalle vain, jos molemmat ovat lisänneet toisensa kaveriksi
 * ja sijainnin jako on päällä.
 */

var PLAYER_HEAD = ['id', 'secret', 'code', 'name', 'coat', 'x', 'n', 'h', 'v', 'invX', 'invN', 'invT', 'msgI', 'msgT', 'seen', 'share', 'look'];
var PRESET_COUNT = 14; // pikaviestejä on tasan 14; tekstit ovat vain pelissä, verkossa kulkee vain numero 0..13
var ALIAS_ADJ = ['Nopea', 'Utelias', 'Rohkea', 'Iloinen', 'Hiljainen', 'Tuulinen', 'Kultainen', 'Reipas', 'Utuinen', 'Aurinkoinen', 'Hurja', 'Sininen', 'Punainen', 'Vihreä', 'Pieni', 'Viisas', 'Pirteä', 'Lempeä', 'Kiltti', 'Sulava', 'Rento', 'Hassu', 'Tähtinen', 'Lumoava', 'Salaperäinen', 'Kimmeltävä'];
var ALIAS_ANI = ['Kettu', 'Pöllö', 'Saukko', 'Hylje', 'Joutsen', 'Siili', 'Kärppä', 'Lokki', 'Ilves', 'Majava', 'Hirvi', 'Orava', 'Kotka', 'Sorsa', 'Jänis', 'Kurki', 'Näätä', 'Peura', 'Susi', 'Karhu', 'Metso', 'Varis', 'Pöllönen', 'Taimen', 'Delfiini', 'Lunni'];
var FRIEND_HEAD = ['owner', 'friend', 'created'];
var ONLINE_MS = 45000;

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var req = JSON.parse(e.postData.contents);
    var res;
    switch (req.action) {
      case 'sync': res = sync_(req); break;
      case 'addFriend': res = addFriend_(req); break;
      case 'removeFriend': res = removeFriend_(req); break;
      default: res = { error: 'unknown action' };
    }
    return json_(res);
  } catch (err) {
    return json_({ error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() { return json_({ ok: true, service: 'laajasalon-ratsut' }); }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name, head) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(head); sh.setFrozenRows(1); }
  return sh;
}
function rows_(sh) {
  var v = sh.getDataRange().getValues();
  return v.slice(1);
}
function clean_(s, n) { return String(s == null ? '' : s).replace(/[<>"&]/g, '').slice(0, n); }
function num_(v, lim) { v = Number(v); return isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0; }

function alias_(s) {
  // Vain sanalistoista muodostettu alias kelpaa; vapaata tekstiä ei hyväksytä.
  var p = String(s == null ? '' : s).split(' ');
  return p.length === 2 && ALIAS_ADJ.indexOf(p[0]) >= 0 && ALIAS_ANI.indexOf(p[1]) >= 0 ? p.join(' ') : 'Ratsastaja';
}

function newCode_(players) {
  var chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  for (;;) {
    var c = '';
    for (var i = 0; i < 8; i++) c += chars.charAt(Math.floor(Math.random() * chars.length));
    if (!players.some(function (r) { return r[2] === c; })) return c;
  }
}

// Palauttaa {sh, rowIndex(1-pohjainen taulukossa), row} tai null
function findPlayer_(sh, id) {
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (v[i][0] === id) return { rowIndex: i + 1, row: v[i] };
  return null;
}

function auth_(req) {
  var sh = sheet_('players', PLAYER_HEAD);
  var id = clean_(req.id, 40), secret = clean_(req.secret, 60);
  if (id.length < 8 || secret.length < 12) throw new Error('bad identity');
  var p = findPlayer_(sh, id);
  if (p && p.row[1] !== secret) throw new Error('auth');
  return { sh: sh, id: id, secret: secret, p: p };
}

function sync_(req) {
  var a = auth_(req), sh = a.sh, now = Date.now();
  var all = rows_(sh);
  var code = a.p ? a.p.row[2] : newCode_(all);
  var share = req.share !== false;
  var inv = req.inv || {};
  var msg = req.msg || {};
  var msgOk = Number.isInteger(msg.i) && msg.i >= 0 && msg.i < PRESET_COUNT;
  var row = [
    a.id, a.secret, code, alias_(req.name),
    /^#[0-9a-fA-F]{6}$/.test(req.coat) ? req.coat : '#8b5a2b',
    share ? num_(req.x, 20000) : '', share ? num_(req.n, 20000) : '', num_(req.h, 10), num_(req.v, 40),
    inv.t ? num_(inv.x, 20000) : '', inv.t ? num_(inv.n, 20000) : '', inv.t ? num_(inv.t, 4e12) : '', // kutsu = vain koordinaatit, ei tekstiä
    msgOk ? msg.i : '', msgOk ? num_(msg.t, 4e12) : '',
    now, share ? 1 : 0,
    (Number.isInteger(req.look) && req.look >= 0 && req.look < 16384) ? req.look : 0, // rotu ja merkit pienenä lukuna
  ];
  if (a.p) sh.getRange(a.p.rowIndex, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);

  var players = rows_(sh);
  var byCode = {};
  players.forEach(function (r) { byCode[r[2]] = r; });
  var fr = rows_(sheet_('friends', FRIEND_HEAD));
  var mine = {}, theirs = {};
  fr.forEach(function (r) {
    if (r[0] === code) mine[r[1]] = true;
    if (r[1] === code) theirs[r[0]] = true;
  });

  var friends = [], outgoing = [], incoming = [];
  Object.keys(mine).forEach(function (c) {
    var r = byCode[c];
    if (!r) return;
    if (theirs[c]) {
      var visible = r[15] === 1 || r[15] === '1';
      friends.push({
        code: c, name: r[3], coat: r[4], look: Number(r[16]) || 0, age: now - r[14],
        x: visible ? r[5] : null, n: visible ? r[6] : null, h: r[7], v: r[8],
        inv: r[9] !== '' && now - r[11] < 600000 ? { x: r[9], n: r[10], t: r[11] } : null,
        msg: r[12] !== '' && now - r[13] < 60000 ? { i: r[12], t: r[13] } : null,
      });
    } else outgoing.push({ code: c, name: r[3] });
  });
  Object.keys(theirs).forEach(function (c) {
    if (!mine[c] && byCode[c]) incoming.push({ code: c, name: byCode[c][3] });
  });
  return { ok: true, code: code, now: now, friends: friends, outgoing: outgoing, incoming: incoming };
}

function addFriend_(req) {
  var a = auth_(req);
  if (!a.p) throw new Error('sync first');
  var my = a.p.row[2];
  var target = clean_(req.code, 10).toUpperCase();
  if (target === my) throw new Error('Se on oma koodisi');
  var players = rows_(a.sh);
  var t = players.filter(function (r) { return r[2] === target; })[0];
  var fsh = sheet_('friends', FRIEND_HEAD);
  var exists = rows_(fsh).some(function (r) { return r[0] === my && r[1] === target; });
  // Ei paljasteta, onko koodi olemassa: vastaus on aina sama.
  if (t && !exists) fsh.appendRow([my, target, Date.now()]);
  return { ok: true };
}

function removeFriend_(req) {
  var a = auth_(req);
  if (!a.p) throw new Error('sync first');
  var my = a.p.row[2], target = clean_(req.code, 10).toUpperCase();
  var fsh = sheet_('friends', FRIEND_HEAD);
  var v = fsh.getDataRange().getValues();
  for (var i = v.length - 1; i >= 1; i--) {
    if ((v[i][0] === my && v[i][1] === target) || (v[i][0] === target && v[i][1] === my)) fsh.deleteRow(i + 1);
  }
  return { ok: true };
}
