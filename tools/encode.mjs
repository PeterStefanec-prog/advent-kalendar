// Zašifruje tools/kupony.json heslom a zapíše ../data.js
// Použitie:  node tools/encode.mjs "tvoje-heslo"   (alebo ADVENT_PASS=... node tools/encode.mjs)
// Druhé heslo na náhľad (všetky okienka hneď odomknuté) je v kupony.json ako "nahladHeslo"
// alebo ako druhý argument.
// "zatvorit": {"2": "1"} v kupony.json jej raz znova zatvorí okienko 2 (pri ďalšej zmene zvýš číslo na "2"). Obsah je zašifrovaný raz náhodným kľúčom a ten je zamknutý každým heslom zvlášť.
import { readFile, writeFile, mkdir, access, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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

// videá: pripravia sa (iPhone HDR -> SDR H.264, max 1280 px, bez polohy a metadát), zašifrujú sa zvlášť
// stálym kľúčom médií (tools/.media-key, necommituje sa) a načítajú sa až po otvorení okienka
const exists = async (f) => { try { await access(f); return true; } catch { return false; } };
const keyFile = path.join(here, '.media-key');
let mediaKey;
if (await exists(keyFile)) mediaKey = new Uint8Array(await readFile(keyFile));
else { mediaKey = crypto.getRandomValues(new Uint8Array(32)); await writeFile(keyFile, mediaKey); }
const mKey = await subtle.importKey('raw', mediaKey, { name: 'AES-GCM' }, false, ['encrypt']);
const manFile = path.join(here, '.media.json');
const man = (await exists(manFile)) ? JSON.parse(await readFile(manFile, 'utf8')) : {};
const used = new Set();
for (const [day, c] of Object.entries(src.days)) {
  if (!c.video) continue;
  const file = path.join(here, c.video);
  let buf;
  try { buf = await readFile(file); } catch { fail(`video ${c.video} neexistuje`); }
  const sha = createHash('sha256').update(buf).digest('hex');
  let m = man[sha];
  if (!m || !(await exists(path.join(here, '..', m.src)))) {
    const cache = path.join(here, 'fotky', '.cache'); await mkdir(cache, { recursive: true });
    const mid = path.join(cache, `${sha.slice(0, 12)}-sdr.mp4`), fin = path.join(cache, `${sha.slice(0, 12)}.mp4`);
    console.log(`Pripravujem video pre ${day}. deň…`);
    execFileSync('avconvert', ['-s', file, '-p', 'Preset1920x1080', '-o', mid, '--replace'], { stdio: 'ignore' });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', mid, '-map_metadata', '-1', '-vf', "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'",
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', fin]);
    const pjpg = path.join(cache, `${sha.slice(0, 12)}-poster.jpg`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0.4', '-i', fin, '-frames:v', '1', '-vf', 'scale=540:-2', '-q:v', '4', pjpg]);
    const poster = `data:image/jpeg;base64,${(await readFile(pjpg)).toString('base64')}`;
    const vid = await readFile(fin);
    const viv = crypto.getRandomValues(new Uint8Array(12));
    const enc = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: viv }, mKey, vid));
    const name = `media/${crypto.getRandomValues(new Uint8Array(8)).reduce((a, x) => a + x.toString(16).padStart(2, '0'), '')}.bin`;
    await mkdir(path.join(here, '..', 'media'), { recursive: true });
    await writeFile(path.join(here, '..', name), enc);
    m = man[sha] = { src: name, iv: b64(viv), type: 'video/mp4', poster, mb: +(vid.length / 1e6).toFixed(1) };
    await unlink(mid).catch(() => {});
    console.log(`Video pre ${day}. deň: ${m.mb} MB -> ${name}`);
  }
  used.add(m.src);
  if (c.photo) { console.warn(`Pozor: ${day}. deň má fotku aj video, ukáže sa len video (fotku vynechávam).`); delete c.photo; }
  c.video = { src: m.src, iv: m.iv, type: m.type, poster: m.poster };
}
for (const [sha, m] of Object.entries(man)) if (!used.has(m.src)) { await unlink(path.join(here, '..', m.src)).catch(() => {}); delete man[sha]; }
await writeFile(manFile, JSON.stringify(man, null, 2));
for (const f of used) {
  try { execFileSync('git', ['ls-files', '--error-unmatch', f], { cwd: path.join(here, '..'), stdio: 'ignore' }); }
  catch { console.warn(`POZOR: ${f} ešte nie je v gite. Pred pushom: git add media`); }
}

const payload = new TextEncoder().encode(JSON.stringify({ pre: src.pre, od: src.od, days: src.days, reclose: src.zatvorit || {}, mediaKey: b64(mediaKey) }));
const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, payload));
const locks = [await makeLock(password, 0)];
if (previewPass) locks.push(await makeLock(previewPass, 1));

const out = `// Vygenerované nástrojom tools/encode.mjs — obsah je zašifrovaný (AES-GCM).
window.ADVENT = ${JSON.stringify({ year: src.year, hint: src.hint || '', iter: ITER, locks, iv: b64(iv), ct: b64(ct) }, null, 2)};
`;
await writeFile(path.join(here, '..', 'data.js'), out);
console.log(`data.js zapísaný (${Object.keys(src.days).length} okienok, rok ${src.year}${previewPass ? ', aj s heslom na náhľad' : ''}).`);
