// Zašifruje tools/kupony.json heslom a zapíše ../data.js
// Použitie:  node tools/encode.mjs "tvoje-heslo"
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const password = process.argv[2];
if (!password) {
  console.error('Chýba heslo.  node tools/encode.mjs "heslo"');
  process.exit(1);
}

const src = JSON.parse(await readFile(path.join(here, 'kupony.json'), 'utf8'));
const { subtle } = globalThis.crypto;
const ITER = 250000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));

const base = await subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
const key = await subtle.deriveKey(
  { name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' },
  base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);

// fotky z tools/fotky/ sa vložia priamo do zašifrovaného obsahu (na GitHube nebudú viditeľné)
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
for (const [day, c] of Object.entries(src.days)) {
  if (!c.photo || /^(data:|https?:)/.test(c.photo)) continue;
  const file = path.join(here, c.photo);
  const ext = path.extname(file).slice(1).toLowerCase();
  const buf = await readFile(file);
  if (buf.length > 1.5e6) console.warn(`Pozor: fotka pre ${day}. deň má ${(buf.length / 1e6).toFixed(1)} MB, zmenši ju (napr. na 1200 px).`);
  c.photo = `data:${MIME[ext] || 'image/jpeg'};base64,${buf.toString('base64')}`;
}

const payload = new TextEncoder().encode(JSON.stringify({ pre: src.pre, od: src.od, days: src.days }));
const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, payload));
const b64 = (u) => Buffer.from(u).toString('base64');

const out = `// Vygenerované nástrojom tools/encode.mjs — obsah je zašifrovaný (AES-GCM).
window.ADVENT = ${JSON.stringify({ year: src.year, hint: src.hint || '', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) }, null, 2)};
`;
await writeFile(path.join(here, '..', 'data.js'), out);
console.log(`data.js zapísaný (${Object.keys(src.days).length} okienok, rok ${src.year}).`);
