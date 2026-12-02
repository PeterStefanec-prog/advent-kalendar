// Zašifruje tools/kupony.json heslom a zapíše ../data.js
// Použitie:  node tools/encode.mjs "tvoje-heslo"   (alebo ADVENT_PASS=... node tools/encode.mjs)
// Druhé heslo na náhľad (všetky okienka hneď odomknuté) je v kupony.json ako "nahladHeslo"
// alebo ako druhý argument.
// "zatvorit": {"2": "1"} v kupony.json jej raz znova zatvorí okienko 2 (pri ďalšej zmene zvýš číslo na "2"). Obsah je zašifrovaný raz náhodným kľúčom a ten je zamknutý každým heslom zvlášť.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const password = (process.argv[2] ?? process.env.ADVENT_PASS ?? '').trim();
if (!password) {
  console.error('Chýba heslo.  node tools/encode.mjs "heslo"');
  process.exit(1);
}

const src = JSON.parse(await readFile(path.join(here, 'kupony.json'), 'utf8'));
const fail = (m) => { console.error(`Chyba: ${m}`); process.exit(1); };
const previewPass = String(process.argv[3] ?? process.env.ADVENT_PREVIEW_PASS ?? src.nahladHeslo ?? '').trim();
if (previewPass && previewPass.normalize('NFC') === password.normalize('NFC')) fail('heslo na náhľad musí byť iné ako jej heslo');
if (!Number.isInteger(src.year)) fail('chýba "year"');
for (let d = 1; d <= 24; d++) {
  const c = src.days?.[d];
  if (!c || !c.title || !c.text || !c.icon) fail(`okienko ${d}: chýba title, text alebo icon`);
}
const { subtle } = globalThis.crypto;
const b64 = (u) => Buffer.from(u).toString('base64');
const ITER = 250000;
const iv = crypto.getRandomValues(new Uint8Array(12));
const rawKey = crypto.getRandomValues(new Uint8Array(32)); // kľúč obsahu
const key = await subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt']);

// zámok = kľúč obsahu zašifrovaný kľúčom odvodeným z hesla; prvý bajt hovorí, či ide o náhľad
async function makeLock(pw, role) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const liv = crypto.getRandomValues(new Uint8Array(12));
  const base = await subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  const kek = await subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const body = new Uint8Array(33); body[0] = role; body.set(rawKey, 1);
  const k = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: liv }, kek, body));
  return { salt: b64(salt), iv: b64(liv), k: b64(k) };
}

// fotky z tools/fotky/ sa vložia priamo do zašifrovaného obsahu (na GitHube nebudú viditeľné)
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
let total = 0;
for (const [day, c] of Object.entries(src.days)) {
  if (!c.photo || /^(data:|https?:)/.test(c.photo)) continue;
  const file = path.join(here, c.photo);
  const ext = path.extname(file).slice(1).toLowerCase();
  if (!MIME[ext]) fail(`${c.photo}: použi .jpg, .png alebo .webp (HEIC z iPhonu nie)`);
  let buf;
  try { buf = await readFile(file); } catch { fail(`fotka ${c.photo} neexistuje`); }
  total += buf.length;
  if (buf.length > 1.5e6) console.warn(`Pozor: fotka pre ${day}. deň má ${(buf.length / 1e6).toFixed(1)} MB, zmenši ju (napr. na 1200 px).`);
  c.photo = `data:${MIME[ext]};base64,${buf.toString('base64')}`;
}
if (total > 8e6) console.warn(`Fotky majú spolu ${(total / 1e6).toFixed(1)} MB, stránka sa bude na mobile načítavať pomaly.`);

const payload = new TextEncoder().encode(JSON.stringify({ pre: src.pre, od: src.od, days: src.days, reclose: src.zatvorit || {} }));
const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, payload));
const locks = [await makeLock(password, 0)];
if (previewPass) locks.push(await makeLock(previewPass, 1));

const out = `// Vygenerované nástrojom tools/encode.mjs — obsah je zašifrovaný (AES-GCM).
window.ADVENT = ${JSON.stringify({ year: src.year, hint: src.hint || '', iter: ITER, locks, iv: b64(iv), ct: b64(ct) }, null, 2)};
`;
await writeFile(path.join(here, '..', 'data.js'), out);
console.log(`data.js zapísaný (${Object.keys(src.days).length} okienok, rok ${src.year}${previewPass ? ', aj s heslom na náhľad' : ''}).`);
