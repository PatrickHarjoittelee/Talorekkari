// Kaverien löytäminen: ohut asiakas Google Apps Script -rajapintaan (Google Sheets tietokantana).
// Ilman rajapinnan osoitetta peli toimii normaalisti yksin.
const KEY = 'laajasalon-ratsut-api';
const DEFAULT_URL = ''; // voi asettaa myös pelin valikosta (Kaverit)

export const getApiUrl = () => { try { return localStorage.getItem(KEY) || DEFAULT_URL; } catch { return DEFAULT_URL; } };
export const setApiUrl = (u) => { try { u ? localStorage.setItem(KEY, u.trim()) : localStorage.removeItem(KEY); } catch { /* ei haittaa */ } };
export const syncEnabled = () => !!getApiUrl();

const rid = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
export const newIdentity = () => ({ id: rid(16), secret: rid(28) });

// text/plain välttää selaimen preflight-pyynnön, jota Apps Script ei tue.
export async function api(action, body = {}) {
  const url = getApiUrl();
  if (!url) throw new Error('Ei rajapintaa');
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...body }),
    signal: AbortSignal.timeout(12000),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j;
}

// Satunnainen alias: ainoa nimi, jonka muut pelaajat näkevät. Ei vapaata tekstiä.
const ADJ = ['Nopea', 'Utelias', 'Rohkea', 'Iloinen', 'Hiljainen', 'Tuulinen', 'Kultainen', 'Reipas', 'Utuinen', 'Aurinkoinen', 'Hurja', 'Sininen', 'Punainen', 'Vihreä', 'Pieni', 'Viisas', 'Pirteä', 'Lempeä', 'Kiltti', 'Sulava', 'Rento', 'Hassu', 'Tähtinen', 'Lumoava', 'Salaperäinen', 'Kimmeltävä'];
const ANI = ['Kettu', 'Pöllö', 'Saukko', 'Hylje', 'Joutsen', 'Siili', 'Kärppä', 'Lokki', 'Ilves', 'Majava', 'Hirvi', 'Orava', 'Kotka', 'Sorsa', 'Jänis', 'Kurki', 'Näätä', 'Peura', 'Susi', 'Karhu', 'Metso', 'Varis', 'Pöllönen', 'Taimen', 'Delfiini', 'Lunni'];
const pick = (a) => a[crypto.getRandomValues(new Uint8Array(1))[0] % a.length];
// Kaksi sanaa ja kaksinumeroinen tunniste (10–99). Numeroita ei kuljeteta viesteissä, vain aliaksessa.
export const randomAlias = () => `${pick(ADJ)} ${pick(ANI)} ${10 + (crypto.getRandomValues(new Uint8Array(1))[0] % 90)}`;
export const isAlias = (s) => { const p = String(s || '').split(' '); return p.length === 3 && ADJ.includes(p[0]) && ANI.includes(p[1]) && /^[1-9]\d$/.test(p[2]); };

// Valmiit pikaviestit. Verkon yli kulkee vain viestin numero.
// Viesteissä ei saa olla numeroita eikä vapaata tekstiä (tarkistetaan alla).
export const PRESETS = [
  'Hei! 👋', 'Missä olet?', 'Tule tänne!', 'Tavataan kioskilla 🍦', 'Mennään ratsastamaan 🐎',
  'Odota hetki', 'Hyvä! 👍', 'Kiitos!', 'Hauskaa peliä! 😊', 'Nähdään myöhemmin',
  'Olen tallilla 🐴', 'Olen rannalla 🏖️', 'Löysin kultaisen hevosenkengän ✨', 'Laukataanko kisa? 🏁',
];

if (PRESETS.some((m) => /\d/.test(m))) throw new Error('Pikaviesteissä ei saa olla numeroita');
