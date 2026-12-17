# Adventný kalendár

Malý darček: 24 okienok, za každým jedno prekvapenie. Každé okienko sa dá otvoriť až v daný decembrový deň.

Obsah okienok je zašifrovaný (AES-GCM, kľúč z hesla cez PBKDF2), takže ho nikto neprečíta bez hesla, ani v zdrojovom kóde.

## Úprava obsahu

1. Uprav `tools/kupony.json` (tento súbor sa nenahráva na GitHub).
2. Spusti `node tools/encode.mjs "heslo"` — prepíše `data.js`.
3. Commitni a pushni `data.js`.

Video ku kupónu (krátke, z iPhonu): ulož ho do `tools/fotky/` a do okienka pridaj `"video": "fotky/nazov.mov"`. `encode.mjs` ho upraví, zašifruje do `media/` a pri pushi treba pridať aj `git add media`.

Fotka ku kupónu: ulož ju do `tools/fotky/` a do okienka pridaj `"photo": "fotky/nazov.jpg"`, voliteľne aj `"memory": "krátky popis zážitku"`. Fotka sa vloží do zašifrovaného obsahu, takže na GitHube nie je viditeľná.

## Náhľad pre teba

Otvor stránku s `#nahlad` na konci adresy a zadaj heslo na náhľad (v `tools/kupony.json` ako `"nahladHeslo"`). Všetky okienka sú odomknuté, nič sa neukladá a po obnovení stránky náhľad zmizne. Heslo na náhľad sa zmení tak, že ho prepíšeš v kupony.json a znova spustíš `node tools/encode.mjs "heslo"`.
