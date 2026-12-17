(() => {
  'use strict';

  const CFG = window.ADVENT;
  const YEAR = CFG.year;
  const ORDER = [7, 15, 1, 20, 11, 3, 18, 9, 24, 5, 13, 22, 2, 17, 10, 6, 21, 14, 4, 19, 12, 23, 8, 16];
  const MONTH_GEN = 'decembra';
  const KEY = { pass: 'advent-pass', opened: `advent-opened-${YEAR}`, used: `advent-used-${YEAR}`, sound: 'advent-sound', test: 'advent-test-date', preview: 'advent-preview', reclosed: `advent-reclosed-${YEAR}` };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s) => document.querySelector(s);

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* súkromné okno */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
  };

  let DATA = null;
  let PREVIEW = false; // Peťíkov náhľad: všetko odomknuté, nič sa neukladá
  const opened = new Set(store.get(KEY.opened, []));
  const used = store.get(KEY.used, {});
  let soundOn = store.get(KEY.sound, true);

  // iOS Safari zapne :active až keď existuje touchstart listener
  document.addEventListener('touchstart', () => {}, { passive: true });

  /* ================= ikonky ================= */
  const ICONS = window.ADVENT_ICONS || {};
  const FALLBACK = '<path d="M24 8c1.2 8.5 7.5 14.8 16 16-8.5 1.2-14.8 7.5-16 16-1.2-8.5-7.5-14.8-16-16 8.5-1.2 14.8-7.5 16-16z"/>';
  const icon = (name) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || FALLBACK}</svg>`;
  const HEART = '<svg class="heart" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 20.4s-7.4-4.5-9.4-9.1A5 5 0 0 1 12 6.3a5 5 0 0 1 9.4 5c-2 4.6-9.4 9.1-9.4 9.1z"/></svg>';

  /* ================= dátum ================= */
  const DEV = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.|10\.)/.test(location.hostname);
  function today() {
    if (DEV) { // testovací dátum funguje len lokálne
      let t = null;
      try { t = localStorage.getItem(KEY.test); } catch { /* */ }
      if (t) {
        t = t.replace(/"/g, '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(t)) { const [y, m, d] = t.split('-').map(Number); return new Date(y, m - 1, d, 12); }
      }
    }
    return new Date();
  }
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const daysUntil = (target) => Math.round((dayStart(target) - dayStart(today())) / 864e5);
  const dateOf = (day) => new Date(YEAR, 11, day);
  const canOpen = (day) => PREVIEW || daysUntil(dateOf(day)) <= 0;
  const persist = (k, v) => { if (!PREVIEW) store.set(k, v); };
  const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);

  /* ================= šifrovanie ================= */
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  // obsah je zamknutý náhodným kľúčom; každé heslo má vlastný „zámok“ s týmto kľúčom
  async function decrypt(password) {
    if (!window.crypto || !crypto.subtle) return 'insecure';
    try {
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
      for (const lk of CFG.locks || []) {
        const kek = await crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: fromB64(lk.salt), iterations: CFG.iter, hash: 'SHA-256' },
          base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
        let body;
        try { body = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(lk.iv) }, kek, fromB64(lk.k))); }
        catch (e) { if (e && e.name === 'OperationError') continue; throw e; }
        const key = await crypto.subtle.importKey('raw', body.slice(1), { name: 'AES-GCM' }, false, ['decrypt']);
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(CFG.iv) }, key, fromB64(CFG.ct));
        const data = JSON.parse(new TextDecoder().decode(plain));
        data.preview = body[0] === 1;
        return data;
      }
      return null;
    } catch (e) { return 'error'; }
  }

  /* ================= zvuk (jemné zvončeky) ================= */
  let actx = null;
  function primeAudio() {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch { /* */ }
  }
  document.addEventListener('pointerdown', primeAudio, { once: true, capture: true });
  function chime(kind = 'open') {
    if (!soundOn) return;
    try {
      primeAudio();
      const sets = { locked: [523.3, 466.2], open: [784, 987.8, 1318.5], finale: [659.3, 784, 987.8, 1318.5, 1568], soft: [1318.5, 1760] };
      const notes = sets[kind] || sets.open;
      const now = actx.currentTime;
      const master = actx.createGain();
      master.gain.value = kind === 'locked' ? 0.08 : kind === 'soft' ? 0.05 : 0.13;
      master.connect(actx.destination);
      notes.forEach((f, i) => {
        const t = now + i * (kind === 'locked' ? 0.13 : 0.12);
        [1, 2.76, 5.4].forEach((h, j) => {
          const o = actx.createOscillator();
          const g = actx.createGain();
          o.type = 'sine';
          o.frequency.value = f * h;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime([1, 0.3, 0.1][j], t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'locked' ? 0.4 : 1.8) / (j + 1));
          o.connect(g); g.connect(master);
          o.start(t); o.stop(t + 2);
        });
      });
    } catch { /* bez zvuku */ }
  }
  const soundBtn = $('#sound');
  function paintSound() {
    soundBtn.innerHTML = icon(soundOn ? 'bell' : 'bellOff');
    soundBtn.classList.toggle('off', !soundOn);
    soundBtn.setAttribute('aria-label', soundOn ? 'Vypnúť zvuk' : 'Zapnúť zvuk');
  }
  soundBtn.addEventListener('click', () => { soundOn = !soundOn; persist(KEY.sound, soundOn); paintSound(); chime('soft'); });
  paintSound();

  /* ================= okienka ================= */
  const grid = $('#grid');
  const cells = new Map();
  const snowCv = new Map(); // day -> { cv, ctx } malé plátno so snehom priamo v darčeku

  function themesFor(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const avoid = new Set([out[i - 1], out[i - 3], out[i - 4], out[i - 6]]);
      let pick = [0, 1, 2, 3].map((k) => (i + k) % 4).find((c) => !avoid.has(c));
      if (pick === undefined) pick = [0, 1, 2, 3].find((c) => c !== out[i - 1]);
      out.push(pick);
    }
    return out;
  }

  function build() {
    grid.querySelectorAll('.cell').forEach((c) => c.remove());
    const themes = themesFor(ORDER.length);
    ORDER.forEach((day, i) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `cell t${themes[i]}`;
      el.style.setProperty('--i', i);
      el.dataset.day = day;
      el.innerHTML = `
        <div class="inside"></div>
        <div class="door">
          <div class="face front"><span class="tag"><span class="num">${day}</span></span><span class="lock-ico">${icon('lock')}</span></div>
          <div class="face back"></div>
        </div>
        <canvas class="snow" aria-hidden="true"></canvas>`;
      el.addEventListener('click', () => onCell(day, el));
      grid.appendChild(el);
      cells.set(day, el);
      const cv = el.querySelector('.snow');
      cv.style.cssText = 'position:absolute;left:-6px;bottom:calc(100% - 7px);pointer-events:none;z-index:6';
      snowCv.set(day, { cv, ctx: cv.getContext('2d'), w: 0, h: 0 });
    });
  }

  function fillInside(day) {
    const c = DATA && DATA.days[day];
    const el = cells.get(day);
    if (!c || !el) return;
    el.querySelector('.inside').innerHTML = `<span class="in-icon">${icon(c.icon)}</span><span class="in-title">${escapeHtml(c.title)}</span>`;
  }

  let lastDay = dayStart(today()).getTime();
  function refresh() {
    lastDay = dayStart(today()).getTime();
    const t = today();
    cells.forEach((el, day) => {
      const can = canOpen(day);
      const isToday = t.getFullYear() === YEAR && t.getMonth() === 11 && t.getDate() === day;
      const isOpen = opened.has(day) && can;
      el.classList.toggle('is-locked', !can);
      el.classList.toggle('is-today', isToday);
      el.classList.toggle('is-ready', can && !isToday && !isOpen);
      el.classList.toggle('is-open', isOpen);
      el.classList.toggle('is-used', !!used[day]);
      let tag = el.querySelector('.today-tag');
      if (isToday && !tag) { tag = document.createElement('span'); tag.className = 'today-tag'; tag.textContent = 'Dnes'; el.appendChild(tag); }
      if (!isToday && tag) tag.remove();
      if (isOpen) fillInside(day);
      const title = DATA && DATA.days[day] ? DATA.days[day].title : '';
      el.setAttribute('aria-label', `Okienko ${day}. ${MONTH_GEN}${!can ? ', zatiaľ zamknuté' : isOpen ? `, otvorené: ${title}` : ', môžeš otvoriť'}`);
    });
    paintCountdown();
    paintProgress();
  }

  function paintCountdown() {
    const box = $('#countdown');
    if (PREVIEW) { box.innerHTML = `<span><b>Tvoj náhľad</b></span><small>Všetko je odomknuté a nič sa neuloží. Po obnovení stránky náhľad zmizne.</small>`; return; }
    const toFirst = daysUntil(dateOf(1));
    const toEve = daysUntil(dateOf(24));
    if (toFirst > 0) {
      box.innerHTML = toFirst === 1
        ? `<span>Prvé okienko sa otvorí už <b>zajtra</b></span><small>1. ${MONTH_GEN} ${YEAR}</small>`
        : `<span>Prvé okienko sa otvorí o <b>${toFirst}</b> ${plural(toFirst, 'deň', 'dni', 'dní')}</span><small>1. ${MONTH_GEN} ${YEAR}</small>`;
    } else if (toEve > 0) {
      const d = today().getDate();
      box.innerHTML = `<span>Do Štedrého dňa ${plural(toEve, 'zostáva', 'zostávajú', 'zostáva')} <b>${toEve}</b> ${plural(toEve, 'deň', 'dni', 'dní')}</span><small>${opened.has(d) ? 'Dnešné okienko už máš otvorené' : `Dnes ťa čaká okienko č. ${d}`}</small>`;
    } else if (toEve === 0) {
      box.innerHTML = `<span><b>Veselé Vianoce</b></span><small>Dnes je Štedrý deň, otvor posledné okienko</small>`;
    } else {
      box.innerHTML = `<span><b>Veselé Vianoce</b></span><small>Všetky okienka sú tvoje a kupóny platia navždy</small>`;
    }
  }

  function paintProgress() {
    const n = [...opened].filter(canOpen).length;
    $('#progress').innerHTML = `Otvorené ${n} z 24<span class="bar"><i style="width:${(n / 24) * 100}%"></i></span>`;
  }

  let openTimer = 0;
  function onCell(day, el) {
    if (!DATA || openTimer) return;
    if (dayStart(today()).getTime() !== lastDay) refresh(); // polnoc práve prešla
    if (!canOpen(day)) {
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      setTimeout(() => el.classList.remove('shake'), 520);
      shakeSnow(day, 0.45);
      chime('locked');
      const n = daysUntil(dateOf(day));
      const when = n === 1 ? 'už zajtra' : `o ${n} ${plural(n, 'deň', 'dni', 'dní')}`;
      const lines = ['Ešte nie, trpezlivosť', 'Žiadne kukanie dopredu', 'Psst, toto ešte nie je tvoje', 'Ešte chvíľku vydrž'];
      toast(`${lines[day % lines.length]}<small>Okienko ${day} sa otvorí ${day}. ${MONTH_GEN}, ${when}.</small>`, 'lock');
      return;
    }
    if (el.classList.contains('is-open')) { showCoupon(day); return; }
    opened.add(day);
    persist(KEY.opened, [...opened]);
    fillInside(day);
    el.classList.remove('is-ready', 'is-locked');
    el.classList.add('is-open');
    shakeSnow(day, 0.3);
    chime(day === 24 ? 'finale' : 'open');
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, day === 24 ? 120 : 60, day === 24);
    paintCountdown(); paintProgress();
    openTimer = setTimeout(() => { openTimer = 0; showCoupon(day); }, reduceMotion ? 150 : 850);
  }

  /* ================= kupón ================= */
  const modal = $('#modal');
  const ticket = $('#ticket');
  let current = null;
  let lastFocus = null;
  let closeTimer = 0;
  let redeemAt = 0;

  function showCoupon(day) {
    const c = DATA.days[day];
    if (!c) return;
    clearTimeout(closeTimer);
    if (modal.hidden || modal.classList.contains('closing')) lastFocus = document.activeElement;
    current = day;
    $('#tNo').textContent = `Kupón č. ${day}`;
    $('#tDate').textContent = `${day}. ${MONTH_GEN} ${YEAR}`;
    $('#tIcon').innerHTML = icon(c.icon);
    $('#tTitle').textContent = c.title;
    $('#tText').textContent = c.text;
    const ph = $('#tPhoto'), img = ph.querySelector('img'), vid = ph.querySelector('video'), vload = ph.querySelector('.vload');
    vid.pause();
    ph.classList.toggle('is-video', !!c.video);
    if (c.video) {
      ph.hidden = false; img.hidden = true; img.removeAttribute('src');
      ph.querySelector('figcaption').textContent = c.memory || '';
      showVideo(day, c.video, vid, vload);
    } else if (c.photo) {
      ph.hidden = false; img.hidden = false; vid.hidden = true; vload.hidden = true; vid.removeAttribute('src');
      img.src = c.photo; ph.querySelector('figcaption').textContent = c.memory || '';
    } else { ph.hidden = true; img.removeAttribute('src'); vid.hidden = true; vload.hidden = true; vid.removeAttribute('src'); }
    $('#tFrom').textContent = `s láskou, ${DATA.od}`;
    ticket.classList.toggle('finale', day === 24);
    paintRedeem(false);
    modal.classList.remove('closing');
    modal.hidden = false;
    modal.scrollTop = 0;
    document.body.classList.add('modal-open');
    placeNotches();
    if (c.photo) ph.querySelector('img').onload = placeNotches;
    setTimeout(() => modal.querySelector('.close').focus({ preventScroll: true }), 60);
  }
  // video je zašifrované zvlášť a stiahne sa až teraz; rozšifrované zostane v pamäti len v tejto karte
  const videoUrls = new Map();
  async function videoUrl(v) {
    if (videoUrls.has(v.src)) return videoUrls.get(v.src);
    const p = (async () => {
      const res = await fetch(v.src);
      if (!res.ok) throw new Error('video ' + res.status);
      const key = await crypto.subtle.importKey('raw', fromB64(DATA.mediaKey), { name: 'AES-GCM' }, false, ['decrypt']);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(v.iv) }, key, await res.arrayBuffer());
      return URL.createObjectURL(new Blob([plain], { type: v.type || 'video/mp4' }));
    })();
    videoUrls.set(v.src, p);
    p.catch(() => videoUrls.delete(v.src));
    return p;
  }
  function showVideo(day, v, vid, vload) {
    if (v.poster) { vid.poster = v.poster; vid.hidden = false; vload.hidden = true; } // náhľad hneď, kým sa video sťahuje
    else { vid.hidden = true; vload.hidden = false; vload.textContent = 'Načítavam video…'; }
    placeNotches();
    videoUrl(v).then((url) => {
      if (current !== day) return;
      vid.onloadedmetadata = placeNotches;
      const s = url + '#t=0.001'; // iOS inak nenakreslí prvý záber
      if (vid.getAttribute('src') !== s) vid.src = s;
      vload.hidden = true; vid.hidden = false;
      placeNotches();
    }).catch(() => { if (current === day) { vid.hidden = true; vload.hidden = false; vload.textContent = 'Video sa nepodarilo načítať, skús to znova'; } });
  }

  // výrezy po stranách kupónu presne na úrovni perforácie
  function placeNotches() { const perf = ticket.querySelector('.perf'); ticket.style.setProperty('--cut', `${perf.offsetTop + 1}px`); }
  window.addEventListener('resize', () => { if (!modal.hidden) placeNotches(); });

  function paintRedeem(animate) {
    const u = used[current];
    ticket.classList.toggle('used', !!u);
    $('#stamp').classList.toggle('anim', !!animate);
    $('#stampDate').textContent = u ? new Date(u).toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric', year: 'numeric' }) : '';
    const b = $('#redeem');
    b.textContent = u ? 'Vrátiť späť' : 'Uplatniť kupón';
    b.classList.toggle('ghost', !!u);
  }
  $('#redeem').addEventListener('click', () => {
    if (Date.now() - redeemAt < 900) return; // dvojklik omylom nevráti uplatnenie
    redeemAt = Date.now();
    if (used[current]) { delete used[current]; } else { used[current] = Date.now(); chime('soft'); }
    persist(KEY.used, used);
    paintRedeem(true);
    if (used[current]) {
      const r = $('#stamp').getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, 36, current === 24);
    }
    cells.get(current).classList.toggle('is-used', !!used[current]);
  });
  function closeCoupon() {
    if (modal.hidden || modal.classList.contains('closing')) return;
    modal.classList.add('closing');
    $('#tPhoto video').pause();
    closeTimer = setTimeout(() => {
      modal.hidden = true; modal.classList.remove('closing');
      document.body.classList.remove('modal-open');
      if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    }, 280);
  }
  modal.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeCoupon(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeCoupon();
    if (e.key === 'Tab' && !modal.hidden) { // fokus ostáva v kupóne
      const f = [...modal.querySelectorAll('button')];
      const first = f[0], lastEl = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
    }
  });

  /* ================= toast ================= */
  let toastTimer;
  function toast(html, ico) {
    const t = $('#toast');
    t.innerHTML = `${ico ? `<span class="toast-ico">${icon(ico)}</span>` : ''}<span>${html}</span>`;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3400);
  }

  /* ================= girlanda ================= */
  function garland() {
    const g = $('#garland');
    const w = document.documentElement.clientWidth;
    const swags = Math.max(3, Math.round(w / 270));
    const sw = w / swags;
    const depth = Math.min(62, 26 + sw * 0.12);
    let wires = '', bulbs = '', holly = '', ci = 0;
    for (let i = 0; i < swags; i++) {
      const x0 = i * sw, x1 = (i + 1) * sw, cx = (x0 + x1) / 2, cy = 6 + depth * 2;
      wires += `<path class="wire" d="M${x0} 6 Q${cx} ${cy} ${x1} 6"/>`;
      const n = 5;
      for (let k = 1; k <= n; k++) {
        const t = k / (n + 1);
        const x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1;
        const y = (1 - t) ** 2 * 6 + 2 * (1 - t) * t * cy + t * t * 6;
        const dx = 2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx);
        const dy = 2 * (1 - t) * (cy - 6) + 2 * t * (6 - cy);
        const ang = (Math.atan2(dy, dx) * 180) / Math.PI * 0.3;
        const c = ci++ % 4;
        const delay = `animation-delay:${(-Math.random() * 6.5).toFixed(2)}s`;
        bulbs += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})"><circle class="halo" fill="url(#hg${c})" style="${delay}" cx="0" cy="10.5" r="15"/><rect class="bcap" x="-2.4" y="0" width="4.8" height="4.2" rx="1"/><ellipse class="bulb c${c}" style="${delay}" cx="0" cy="10.5" rx="3.9" ry="6.2"/><ellipse cx="-1.3" cy="8.4" rx="1" ry="2" fill="rgba(255,255,255,.6)"/></g>`;
      }
      holly += hollyAt(x0);
    }
    holly += hollyAt(w);
    const defs = '<defs>' + ['#ffd98a', '#ffc066', '#fff0c9', '#ffb38a'].map((c, i) => `<radialGradient id="hg${i}"><stop offset="0" stop-color="${c}" stop-opacity=".85"/><stop offset=".35" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('') + '</defs>';
    g.setAttribute('viewBox', `0 0 ${w} 120`);
    g.innerHTML = defs + wires + bulbs + holly;
  }
  function hollyAt(x) {
    return `<g transform="translate(${x.toFixed(1)} 8)"><path d="M0 0 C -9 -2, -18 3, -21 10 C -15 9, -12 13, -7 10 C -5 7, -3 5, 0 0Z" fill="#1d5e3a"/><path d="M0 0 C 9 -2, 18 3, 21 10 C 15 9, 12 13, 7 10 C 5 7, 3 5, 0 0Z" fill="#164d31"/><circle cx="-2.6" cy="3.6" r="3.4" fill="#b81d30"/><circle cx="3.4" cy="4.4" r="3.4" fill="#a3192a"/><circle cx="0" cy="-.6" r="3.1" fill="#c92a3c"/><circle cx="-.9" cy="-1.6" r=".9" fill="rgba(255,255,255,.55)"/></g>`;
  }

  /* ================= plátna ================= */
  // #sky = hviezdy + vzdialené vločky (za obsahom), #fx = bližšie vločky (pred obsahom),
  // .snow = sneh priamo na každom darčeku, #shovel = lopata, #pfx = trblietky nad všetkým
  // ak by prehliadač mal v pamäti staršie HTML, chýbajúce plátna si vytvoríme sami
  const ensureCanvas = (id, parent) => {
    let c = document.getElementById(id);
    if (!c) { c = document.createElement('canvas'); c.id = id; c.setAttribute('aria-hidden', 'true'); parent.appendChild(c); }
    return c;
  };
  const sky = ensureCanvas('sky', document.body), fx = ensureCanvas('fx', document.body), pfx = ensureCanvas('pfx', document.body), shovelCv = ensureCanvas('shovel', grid);
  shovelCv.style.position = 'absolute'; shovelCv.style.pointerEvents = 'none'; shovelCv.style.zIndex = '8';
  const sctx = sky.getContext('2d'), fctx = fx.getContext('2d'), pctx = pfx.getContext('2d'), hctx = shovelCv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  let flakes = [], crystals = [], stars = [], shooting = null, nextShoot = 6000;
  const parts = [];   // odletujúci sneh na #fx
  const sparks = [];  // trblietky na #pfx

  function sprite(r, soft) {
    const c = document.createElement('canvas');
    const s = Math.ceil(r * 2 + 2);
    c.width = c.height = s;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(soft ? 0.2 : 0.45, soft ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(s / 2, s / 2, r, 0, Math.PI * 2); x.fill();
    return c;
  }
  const flakeSprite = sprite(16, false);
  const bokehSprite = sprite(24, true);
  function crystalSprite(size) {
    const c = document.createElement('canvas');
    const s = Math.ceil(size * 2.6);
    c.width = c.height = s;
    const x = c.getContext('2d');
    x.translate(s / 2, s / 2);
    x.strokeStyle = 'rgba(255,255,255,.95)';
    x.lineCap = 'round';
    x.lineWidth = Math.max(0.8, size / 12);
    x.shadowColor = 'rgba(210,230,255,.9)';
    x.shadowBlur = size / 5;
    for (let i = 0; i < 6; i++) {
      x.rotate(Math.PI / 3);
      x.beginPath();
      x.moveTo(0, 0); x.lineTo(0, -size);
      [[0.42, 0.28], [0.7, 0.2]].forEach(([p, l]) => {
        x.moveTo(0, -size * p); x.lineTo(size * l * 0.8, -size * p - size * l * 0.6);
        x.moveTo(0, -size * p); x.lineTo(-size * l * 0.8, -size * p - size * l * 0.6);
      });
      x.stroke();
    }
    return c;
  }
  const crystalSprites = [crystalSprite(8), crystalSprite(11)];

  let oldW = 0, oldH = 0;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = document.documentElement.clientWidth; H = window.innerHeight;
    [sky, fx, pfx].forEach((c) => { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); });
    [sctx, fctx, pctx].forEach((c) => c.setTransform(DPR, 0, 0, DPR, 0, 0));
    const widthChanged = Math.abs(W - oldW) > 1;
    const area = W * H;
    const n = Math.round(Math.min(200, area / (reduceMotion ? 30000 : 7000)));
    if (widthChanged || !flakes.length) {
      flakes = Array.from({ length: n }, () => newFlake(true));
      crystals = Array.from({ length: reduceMotion ? 1 : Math.round(Math.min(7, 2 + area / 250000)) }, () => newCrystal(true));
      stars = Array.from({ length: Math.round(Math.min(200, area / 7500)) }, () => ({
        ux: Math.random(), uy: Math.random() * 0.6, r: Math.random() * 1.1 + 0.25,
        p: Math.random() * Math.PI * 2, s: 0.4 + Math.random() * 1.2, b: 0.3 + Math.random() * 0.6,
      }));
      garland();
    } else if (oldH) {
      // iOS: mení sa len výška (lišta Safari) — nič nepreskakuje, len sa prepočíta
      const k = H / oldH;
      flakes.forEach((f) => { f.y *= k; f.py = f.y; });
      crystals.forEach((c) => { c.y *= k; });
      while (flakes.length < n) flakes.push(newFlake(true));
      flakes.length = n;
    }
    oldW = W; oldH = H;
    layoutPiles();
  }
  function newFlake(anywhere) {
    const z = Math.random() ** 1.4; // viac drobných, menej veľkých
    const y = anywhere ? Math.random() * H : -6 - Math.random() * 40;
    const bokeh = z > 0.93 && Math.random() < 0.5; // pár veľkých rozmazaných vločiek celkom vpredu
    return {
      x: Math.random() * W, y, py: y, z, bokeh,
      r: bokeh ? 3.5 + Math.random() * 2.5 : 0.6 + z * 2.1,
      vy: (bokeh ? 0.75 : 0.16 + z * 0.5) + Math.random() * 0.06, sway: Math.random() * Math.PI * 2,
      sw: 0.006 + Math.random() * 0.01, amp: 0.15 + z * 0.45, a: bokeh ? 0.22 : 0.3 + z * 0.6, front: z > 0.42,
      spin: Math.random() * 6,
    };
  }
  function newCrystal(anywhere) {
    return {
      x: Math.random() * W, y: anywhere ? Math.random() * H : -30,
      img: crystalSprites[(Math.random() * 2) | 0], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.008,
      vy: 0.28 + Math.random() * 0.25, sway: Math.random() * 6, a: 0.35 + Math.random() * 0.3,
    };
  }

  /* ---------- kopčeky snehu na darčekoch ---------- */
  // každý darček má vlastné malé plátno nad hornou hranou, takže sneh je s darčekom
  // pevne spojený — pri scrollovaní, trasení aj pri animácii
  const COL = 2;     // šírka stĺpca v px
  const OVER = 4;    // presah snehu cez hranu darčeka
  const SIDE = 6;    // okraj plátna vľavo/vpravo
  const BOT = 7;     // plátno siaha 7 px pod hornú hranu (preväz snehu + tieň)
  const CANV_H = 46; // výška plátna so snehom
  const piles = new Map(); // day -> pile
  const boxes = new Map(); // day -> { x, y, w, idx, col } v súradniciach mriežky
  const visible = new Set();
  let gridCols = 6;

  function layoutPiles() {
    if (!grid.clientWidth) return;
    gridCols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    let i = 0;
    cells.forEach((el, day) => {
      const w = el.offsetWidth;
      boxes.set(day, { x: el.offsetLeft, y: el.offsetTop, w, idx: i, col: i % gridCols });
      const s = snowCv.get(day);
      const cw = w + SIDE * 2;
      if (s.w !== cw || s.dpr !== DPR) {
        s.cv.width = Math.round(cw * DPR); s.cv.height = Math.round(CANV_H * DPR);
        s.cv.style.width = `${cw}px`; s.cv.style.height = `${CANV_H}px`;
        s.ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        s.w = cw; s.dpr = DPR;
      }
      pileFor(day, w);
      i++;
    });
  }
  if (window.ResizeObserver) new ResizeObserver(() => layoutPiles()).observe(grid);
  const io = window.IntersectionObserver ? new IntersectionObserver((entries) => {
    for (const e of entries) { const d = +e.target.dataset.day; if (e.isIntersecting) visible.add(d); else visible.delete(d); }
  }, { rootMargin: '80px 0px' }) : null;

  function pileFor(day, w) {
    let p = piles.get(day);
    const n = Math.max(8, Math.round((w + OVER * 2) / COL));
    const max = Math.max(9, Math.min(20, w * 0.13));
    if (!p || p.n !== n) {
      const h = new Float32Array(n), t = new Float32Array(n);
      const seed = day * 1.7;
      const start = 0.3 + ((day * 37) % 10) / 26; // niektoré darčeky majú snehu viac už na začiatku
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        t[i] = max * (0.8 + 0.12 * Math.sin(u * 5 + seed) + 0.06 * Math.sin(u * 13 + seed * 2));
        h[i] = max * (start + 0.12 * Math.sin(u * 5 + seed) + 0.05 * Math.sin(u * 13 + seed * 2) + 0.03 * Math.sin(u * 37 + seed * 3));
      }
      if (p) for (let i = 0; i < n; i++) h[i] = Math.max(h[i] * 0.5, p.h[Math.min(p.n - 1, Math.round((i / (n - 1)) * (p.n - 1)))]);
      p = {
        n, h, t, max, shovel: p ? p.shovel : false, grad: null, settle: [],
        glints: Array.from({ length: 3 }, () => ({ u: 0.15 + Math.random() * 0.7, ph: Math.random() * 6, sp: 0.03 + Math.random() * 0.03 })),
      };
      piles.set(day, p);
    }
    p.max = max;
    return p;
  }
  // tvar okrajov: sneh sa ku krajom mäkko zaobľuje
  const edgeAt = (i, n) => { const u = i / (n - 1); const e = Math.min(u, 1 - u) / 0.2; return e >= 1 ? 1 : Math.sin((e * Math.PI) / 2) ** 1.2; };
  function surfaceAt(p, bx, x) {
    const i = Math.round((x - bx + OVER) / COL);
    if (i < 0 || i >= p.n) return 0;
    return p.h[i] * edgeAt(i, p.n);
  }
  function deposit(p, bx, x, amount, r) {
    const i0 = Math.round((x - bx + OVER) / COL);
    for (let k = -3; k <= 3; k++) {
      const i = i0 + k;
      if (i < 0 || i >= p.n) continue;
      const room = Math.max(0.15, 1 - p.h[i] / (p.t[i] * 1.3));
      p.h[i] += amount * room * Math.exp(-(k * k) / 3.2);
    }
    // vločka sa na chvíľu zablysne a vsiakne do kopčeka
    if (i0 >= 0 && i0 < p.n && p.settle.length < 8) p.settle.push({ i: i0, r: Math.max(1.1, r * 1.1), life: 0 });
  }
  function growAndRelax(p, dt) {
    const h = p.h, t = p.t, lim = 0.9;
    if (!p.shovel && !reduceMotion) {
      const g = p.max * 0.00012 * dt; // jemný prašan — kopček pomaly rastie k svojmu tvaru
      for (let i = 0; i < p.n; i++) h[i] += g * (0.5 + Math.random()) * Math.max(0, 1 - h[i] / t[i]);
    }
    const rate = Math.min(0.45, 0.25 * dt);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < p.n - 1; i++) {
        const d = h[i] - h[i + 1];
        if (d > lim) { const m = (d - lim) * rate; h[i] -= m; h[i + 1] += m; }
        else if (d < -lim) { const m = (-d - lim) * rate; h[i + 1] -= m; h[i] += m; }
      }
    }
    if (!p.shovel) for (let i = 0; i < p.n; i++) if (h[i] > t[i] * 1.15) h[i] -= (h[i] - t[i] * 1.15) * Math.min(1, 0.08 * dt);
    const lid = CANV_H - BOT - 3;
    for (let i = 0; i < p.n; i++) if (h[i] > lid) h[i] = lid;
  }
  function drawPile(ctx, p, cw, timeNow, dt) {
    const left = SIDE - OVER, top = CANV_H - BOT + 0.5;
    const span = (p.n - 1) * COL;
    const lip = Math.min(4, p.max * 0.28);
    const path = new Path2D();
    path.moveTo(left + 1, top + lip * 0.6);
    let px = left, py = top - p.h[0] * edgeAt(0, p.n);
    path.lineTo(px, py);
    for (let i = 1; i < p.n; i++) {
      const x = left + i * COL, y = top - p.h[i] * edgeAt(i, p.n);
      path.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
      px = x; py = y;
    }
    path.lineTo(px, py);
    path.lineTo(px - 1, top + lip * 0.6);
    path.quadraticCurveTo(left + span * 0.75, top + lip * 1.25, left + span * 0.5, top + lip);
    path.quadraticCurveTo(left + span * 0.25, top + lip * 0.8, left + 1, top + lip * 0.6);
    path.closePath();

    ctx.clearRect(0, 0, cw, CANV_H);
    // mäkký tieň pod snehom (bez shadowBlur, rýchle aj na iPhone)
    ctx.save();
    ctx.translate(0, 2.6); ctx.fillStyle = 'rgba(8, 20, 50, .16)'; ctx.fill(path);
    ctx.translate(0, -1.3); ctx.fillStyle = 'rgba(8, 20, 50, .14)'; ctx.fill(path);
    ctx.restore();
    if (!p.grad) {
      const g = ctx.createLinearGradient(0, top - p.max * 1.1, 0, top + lip);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#f3f7fe'); g.addColorStop(0.85, '#dde7f6'); g.addColorStop(1, '#c4d2ea');
      p.grad = g;
    }
    ctx.fillStyle = p.grad;
    ctx.fill(path);
    // mesačný lesk na hrebeni
    ctx.save();
    ctx.clip(path);
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 1; i < p.n - 1; i++) {
      const x = left + i * COL, y = top - p.h[i] * edgeAt(i, p.n) + 0.9;
      if (i === 1) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
    // čerstvo napadnuté vločky
    for (let k = p.settle.length - 1; k >= 0; k--) {
      const s = p.settle[k];
      s.life += dt;
      const a = 1 - s.life / 45;
      if (a <= 0) { p.settle.splice(k, 1); continue; }
      const x = left + s.i * COL, y = top - p.h[s.i] * edgeAt(s.i, p.n) + 0.6;
      ctx.globalAlpha = a;
      ctx.drawImage(flakeSprite, x - s.r * 1.5, y - s.r * 1.5, s.r * 3, s.r * 3);
    }
    // iskričky v snehu
    if (!reduceMotion) {
      ctx.fillStyle = '#fff';
      for (const gl of p.glints) {
        const a = Math.max(0, Math.sin(gl.ph + timeNow * gl.sp)) ** 6;
        if (a < 0.05) continue;
        const i = Math.round(gl.u * (p.n - 1));
        const x = left + i * COL, y = top - p.h[i] * edgeAt(i, p.n) + 2.6;
        ctx.globalAlpha = a;
        ctx.beginPath(); ctx.arc(x, y, 0.9, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(x - 3.5 * a, y - 0.25, 7 * a, 0.5);
        ctx.fillRect(x - 0.25, y - 3.5 * a, 0.5, 7 * a);
      }
    }
    ctx.globalAlpha = 1;
  }
  let gridRect = { left: 0, top: 0 };
  const toView = (x, y) => [x + gridRect.left, y + gridRect.top];

  function shakeSnow(day, frac) {
    const b = boxes.get(day), p = piles.get(day);
    if (!b || !p) return;
    gridRect = grid.getBoundingClientRect();
    for (let i = 0; i < p.n; i++) {
      const take = p.h[i] * frac;
      p.h[i] -= take;
      if (i % 2 === 0 && Math.random() < 0.55 && take > 0.6) {
        const [vx, vy] = toView(b.x - OVER + i * COL, b.y - p.h[i]);
        snowBits(vx, vy, 1, (Math.random() - 0.5) * 1.4, -0.6 - Math.random() * 1.2);
      }
    }
  }
  function snowBits(x, y, n, vx, vy) {
    for (let k = 0; k < n; k++) {
      parts.push({ x, y, vx: vx + (Math.random() - 0.5) * 0.8, vy: vy + (Math.random() - 0.5) * 0.6, g: 0.09, life: 0, max: 80 + Math.random() * 40, s: 0.9 + Math.random() * 1.6 });
    }
  }

  /* ---------- čarovná lopata (sem-tam odhrnie sneh) ---------- */
  const SH_L = 80, SH_T = 84; // plátno lopaty presahuje darček vľavo/vpravo a hore
  let shovel = null, lastShovelDay = 0;
  let nextShovel = 12000 + Math.random() * 8000;
  function pickShovelTarget() {
    const cand = [];
    let total = 0;
    piles.forEach((p, day) => {
      const b = boxes.get(day); if (!b || p.shovel || day === lastShovelDay || !visible.has(day)) return;
      const [, vy] = toView(b.x, b.y);
      if (vy < 90 || vy + b.w * 1.25 > H - 30) return; // musí byť celý na obrazovke
      let s = 0; for (let i = 0; i < p.n; i++) s += p.h[i];
      const fill = s / p.n / p.max;
      if (fill > 0.58) { cand.push([day, fill]); total += fill; }
    });
    if (!cand.length) return null;
    let r = Math.random() * total;
    for (const [day, f] of cand) { r -= f; if (r <= 0) return day; }
    return cand[cand.length - 1][0];
  }
  function startShovel(day) {
    const p = piles.get(day), b = boxes.get(day);
    if (!p || !b || shovel) return;
    p.shovel = true;
    lastShovelDay = day;
    const cw = b.w + SH_L * 2, ch = SH_T + 12;
    shovelCv.width = Math.round(cw * DPR); shovelCv.height = Math.round(ch * DPR);
    shovelCv.style.width = `${cw}px`; shovelCv.style.height = `${ch}px`;
    shovelCv.style.left = `${b.x - SH_L}px`; shovelCv.style.top = `${b.y - SH_T}px`;
    shovelCv.style.display = 'block';
    hctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // rúčka trčí dozadu, takže pri krajných stĺpcoch ide lopata smerom von
    const dir = b.col === 0 ? -1 : b.col === gridCols - 1 ? 1 : (Math.random() < 0.5 ? 1 : -1);
    shovel = { day, t: 0, dur: 210, dir, sparkT: 0, flung: false, cw, ch };
  }
  function updateShovel(dt, timeNow) {
    if (!shovel) return;
    const p = piles.get(shovel.day), b = boxes.get(shovel.day);
    if (!p || !b) { shovel = null; shovelCv.style.display = 'none'; return; }
    shovel.t += dt;
    const k = Math.min(1, shovel.t / shovel.dur);
    const dir = shovel.dir;
    const span = p.n * COL;
    const sc = Math.min(1.3, Math.max(1, W / 900));
    const startX = b.x - OVER + (dir > 0 ? -8 : span + 8);
    const push = Math.min(1, Math.max(0, (k - 0.18) / 0.62));
    const ease = push < 0.5 ? 2 * push * push : 1 - (-2 * push + 2) ** 2 / 2;
    const x = startX + dir * (span + 10) * ease;
    const base = p.max * 0.22;
    if (k > 0.18 && k < 0.82) {
      const bi = Math.round((x - (b.x - OVER)) / COL);
      let moved = 0;
      for (let i = 0; i < p.n; i++) {
        const behind = dir > 0 ? i < bi : i > bi;
        if (behind && p.h[i] > base) { moved += p.h[i] - base; p.h[i] = base; }
      }
      // pred lopatou sa valí mäkký kopček
      const wts = [0.16, 0.15, 0.14, 0.12, 0.1, 0.09, 0.07, 0.06, 0.05, 0.03, 0.02, 0.01];
      wts.forEach((wt, m) => { const j = bi + dir * (1 + m); if (j >= 0 && j < p.n) p.h[j] += moved * wt; });
      const cap = base + Math.min(p.max * 0.9, 11 * sc + 2);
      for (let m = 0; m < 14; m++) {
        const j = bi + dir * (1 + m);
        if (j < 0 || j >= p.n || p.h[j] <= cap) continue;
        const spill = p.h[j] - cap; p.h[j] = cap;
        if (Math.random() < spill * 0.8) { const [vx, vy] = toView(b.x - OVER + j * COL, b.y - cap); snowBits(vx, vy, 1, dir * 0.9, -1.2); }
      }
    }
    if (k >= 0.8 && !shovel.flung) {
      shovel.flung = true;
      let load = 0;
      for (let i = 0; i < p.n; i++) { if (p.h[i] > base) { load += p.h[i] - base; p.h[i] = base; } }
      const [ex, ey] = toView(dir > 0 ? b.x + b.w + OVER : b.x - OVER, b.y - base);
      const bits = Math.min(60, Math.round(load * 0.9));
      for (let n = 0; n < bits; n++) snowBits(ex, ey - Math.random() * 6, 1, dir * (1.2 + Math.random() * 2.2), -2.2 - Math.random() * 1.8);
      chime('soft');
    }
    shovel.sparkT += dt;
    if (shovel.sparkT > 3 && k < 0.95) {
      shovel.sparkT = 0;
      const [sx, sy] = toView(x - dir * 14 * sc, b.y - base - 16 * sc - Math.random() * 16);
      sparks.push({ kind: 'spark', x: sx, y: sy, vx: -dir * 0.3, vy: -0.25, g: -0.002, life: 0, max: 50, s: 1.2 + Math.random() * 1.4, c: Math.random() < 0.5 ? '#ffe7a3' : '#ffffff' });
    }
    hctx.clearRect(0, 0, shovel.cw, shovel.ch);
    const alpha = Math.min(1, k / 0.12, (1 - k) / 0.12);
    const tilt = (k > 0.8 ? -((k - 0.8) / 0.2) * 0.9 : 0) + Math.sin(timeNow * 0.25) * 0.04;
    // súradnice mriežky -> súradnice plátna lopaty
    drawShovel(hctx, x - (b.x - SH_L), b.y - base * 0.8 - (b.y - SH_T), dir, tilt, alpha, sc);
    if (k >= 1) { p.shovel = false; shovel = null; shovelCv.style.display = 'none'; }
  }
  function drawShovel(ctx, x, y, dir, tilt, alpha, sc) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(x, y);
    ctx.scale(dir * sc, sc);
    ctx.rotate(tilt);
    const glow = ctx.createRadialGradient(-14, -12, 0, -14, -12, 30);
    glow.addColorStop(0, 'rgba(255, 220, 140, .25)'); glow.addColorStop(1, 'rgba(255, 220, 140, 0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(-14, -12, 30, 0, Math.PI * 2); ctx.fill();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#b07a4a'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-15, -6); ctx.lineTo(-36, -34); ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 220, 170, .5)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-16, -8); ctx.lineTo(-35, -33); ctx.stroke();
    ctx.strokeStyle = '#e9d9bd'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-34, -36); ctx.quadraticCurveTo(-44, -44, -38, -48); ctx.quadraticCurveTo(-31, -46, -34, -36); ctx.stroke();
    ctx.fillStyle = '#b3202f';
    ctx.beginPath();
    ctx.moveTo(4, 0); ctx.lineTo(-15, 0);
    ctx.quadraticCurveTo(-19, 0, -19, -4); ctx.lineTo(-19, -11);
    ctx.lineTo(-15.5, -11); ctx.lineTo(-15.5, -4.2); ctx.quadraticCurveTo(-15.5, -3, -14, -3);
    ctx.lineTo(3, -2.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d9dee8'; ctx.fillRect(1.5, -2.6, 3, 2.6);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(-14, -2.8, 14, 0.8);
    ctx.restore();
  }

  /* ---------- trblietky ---------- */
  function burst(x, y, n, gold) {
    const cols = gold ? ['#ffe6a0', '#e9bf5c', '#fff8e6', '#f2c4c4'] : ['#ffe6a0', '#e9bf5c', '#fff8e6', '#d9b25f'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * (gold ? 6 : 4.5);
      sparks.push({
        kind: Math.random() < 0.55 ? 'spark' : 'dot', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2.2, g: 0.07 + Math.random() * 0.04,
        life: 0, max: 70 + Math.random() * 60, s: 1.4 + Math.random() * 2.6, c: cols[(Math.random() * cols.length) | 0],
      });
    }
  }
  function drawSpark(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y - s * 2); ctx.quadraticCurveTo(x, y, x + s * 2, y); ctx.quadraticCurveTo(x, y, x, y + s * 2);
    ctx.quadraticCurveTo(x, y, x - s * 2, y); ctx.quadraticCurveTo(x, y, x, y - s * 2); ctx.fill();
  }

  /* ---------- hlavná slučka ---------- */
  let last = performance.now(), wind = 0, time = 0, pfxDirty = false;
  let lastScrollY = window.scrollY;
  function frame(now) {
    const dt = Math.max(0, Math.min(50, now - last)) / 16.67; last = now; time += dt;
    // jemné poryvy vetra
    wind = Math.sin(time * 0.003) * 0.3 + Math.sin(time * 0.0011) * 0.22 + Math.max(0, Math.sin(time * 0.0007)) ** 8 * 0.6;
    const dampX = Math.pow(0.985, dt), dampY = Math.pow(0.99, dt);
    gridRect = grid.getBoundingClientRect();
    const speed = reduceMotion ? 0.5 : 1;
    // pri scrollovaní sa vločky jemne „zvezú“ s pohľadom (parallax), aby nepôsobili prilepené na obrazovke
    const sy = window.scrollY, scrollD = sy - lastScrollY; lastScrollY = sy;
    const scrollShift = Math.abs(scrollD) > 200 ? 0 : scrollD;

    /* pozadie */
    sctx.clearRect(0, 0, W, H);
    sctx.fillStyle = '#fff';
    for (const s of stars) {
      const tw = reduceMotion ? 1 : 0.6 + 0.4 * Math.sin(s.p + time * 0.015 * s.s);
      sctx.globalAlpha = s.b * tw;
      sctx.beginPath(); sctx.arc(s.ux * W, s.uy * H, s.r, 0, Math.PI * 2); sctx.fill();
    }
    if (!reduceMotion) {
      nextShoot -= dt * 16.67;
      if (!shooting && nextShoot <= 0) {
        shooting = { x: W * (0.2 + Math.random() * 0.6), y: H * (0.05 + Math.random() * 0.18), vx: (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 4), vy: 2.4 + Math.random() * 1.6, life: 0 };
        nextShoot = 14000 + Math.random() * 16000;
      }
      if (shooting) {
        const sh = shooting; sh.life += dt; sh.x += sh.vx * dt; sh.y += sh.vy * dt;
        const a = Math.max(0, 1 - sh.life / 50) * 0.8;
        const grad = sctx.createLinearGradient(sh.x, sh.y, sh.x - sh.vx * 11, sh.y - sh.vy * 11);
        grad.addColorStop(0, `rgba(255,255,240,${a})`); grad.addColorStop(1, 'rgba(255,255,240,0)');
        sctx.globalAlpha = 1; sctx.strokeStyle = grad; sctx.lineWidth = 1.4; sctx.lineCap = 'round';
        sctx.beginPath(); sctx.moveTo(sh.x, sh.y); sctx.lineTo(sh.x - sh.vx * 11, sh.y - sh.vy * 11); sctx.stroke();
        if (sh.life > 50) shooting = null;
      }
    }
    fctx.clearRect(0, 0, W, H);

    /* vločky */
    for (const f of flakes) {
      // bližšie vločky sa pri scrollovaní posunú viac (hĺbka), vzdialené takmer vôbec
      const shift = scrollShift * (f.front ? 0.35 + f.z * 0.4 : f.z * 0.15);
      f.y -= shift;
      f.py = f.y;
      f.sway += f.sw * dt;
      f.y += f.vy * dt * speed;
      f.x += (Math.sin(f.sway) * f.amp + wind * (0.25 + f.z * 0.8)) * dt * 0.5;
      if (f.front && !f.bokeh && DATA && scrollShift === 0) {
        for (const day of visible) {
          const b = boxes.get(day), p = piles.get(day);
          if (!b || !p || p.shovel) continue;
          const bx = b.x + gridRect.left;
          if (f.x < bx - OVER || f.x > bx + b.w + OVER) continue;
          const surf = b.y + gridRect.top - surfaceAt(p, bx, f.x);
          if (f.py <= surf && f.y >= surf) {
            deposit(p, bx, f.x, 0.8 + f.r * 0.6, f.r);
            Object.assign(f, newFlake(false));
            break;
          }
        }
      }
      if (f.y > H + 12) Object.assign(f, newFlake(false));
      else if (f.y < -50) { Object.assign(f, newFlake(true)); f.y = f.py = H + 4 + Math.random() * 30; }
      if (f.x > W + 12) f.x = -12; else if (f.x < -12) f.x = W + 12;
      const ctx = f.front ? fctx : sctx;
      ctx.globalAlpha = f.a;
      if (f.bokeh) { const d = f.r * 4; ctx.drawImage(bokehSprite, f.x - d / 2, f.y - d / 2, d, d); }
      else { const d = f.r * 2.6; ctx.drawImage(flakeSprite, f.x - d / 2, f.y - d / 2, d, d); }
    }
    sctx.globalAlpha = 1;
    fctx.globalAlpha = 1;

    /* jemné kryštáliky */
    for (const c of crystals) {
      c.y -= scrollShift * 0.6;
      c.sway += 0.008 * dt; c.rot += c.vr * dt;
      c.y += c.vy * dt * speed;
      c.x += (Math.sin(c.sway) * 0.35 + wind * 0.6) * dt;
      if (c.y > H + 30) Object.assign(c, newCrystal(false));
      else if (c.y < -60) { Object.assign(c, newCrystal(true)); c.y = H + 25; }
      if (c.x > W + 30) c.x = -30; else if (c.x < -30) c.x = W + 30;
      fctx.save(); fctx.globalAlpha = c.a; fctx.translate(c.x, c.y); fctx.rotate(c.rot);
      fctx.drawImage(c.img, -c.img.width / 2, -c.img.height / 2); fctx.restore();
    }

    /* kopčeky snehu — kreslia sa len darčeky, ktoré vidno */
    const vis = io ? visible : new Set(boxes.keys());
    for (const day of vis) {
      const p = piles.get(day), s = snowCv.get(day);
      if (!p || !s || !s.w) continue;
      growAndRelax(p, dt);
      drawPile(s.ctx, p, s.w, time, dt);
    }

    /* lopata */
    if (!reduceMotion && DATA) {
      nextShovel -= dt * 16.67;
      if (!shovel && nextShovel <= 0 && !document.body.classList.contains('modal-open')) {
        const d = pickShovelTarget();
        if (d) startShovel(d);
        nextShovel = d ? 22000 + Math.random() * 20000 : 4000;
      }
    }
    updateShovel(dt, time);

    /* odletujúci sneh */
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.y -= scrollShift;
      p.life += dt; p.vy += p.g * dt; p.vx *= dampX; p.vy *= dampY;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life > p.max || p.y > H + 20) { parts.splice(i, 1); continue; }
      fctx.globalAlpha = Math.min(1, (p.max - p.life) / 25);
      fctx.drawImage(flakeSprite, p.x - p.s * 1.4, p.y - p.s * 1.4, p.s * 2.8, p.s * 2.8);
    }
    fctx.globalAlpha = 1;

    /* trblietky (nad kupónom aj zámkom) */
    if (sparks.length || pfxDirty) {
      pctx.clearRect(0, 0, W, H);
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life += dt; p.vy += p.g * dt; p.vx *= dampX; p.vy *= dampY;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.life > p.max || p.y > H + 20) { sparks.splice(i, 1); continue; }
        pctx.globalAlpha = Math.min(1, (p.max - p.life) / 25);
        pctx.fillStyle = p.c;
        if (p.kind === 'spark') drawSpark(pctx, p.x, p.y, p.s);
        else { pctx.beginPath(); pctx.arc(p.x, p.y, p.s * 0.7, 0, Math.PI * 2); pctx.fill(); }
      }
      pctx.globalAlpha = 1;
      pfxDirty = sparks.length > 0;
    }
    requestAnimationFrame(frame);
  }

  /* ================= zámok ================= */
  const lock = $('#lock'), form = $('#lockForm'), pass = $('#pass'), err = $('#error');
  const eye = $('#eye');
  eye.innerHTML = icon('eye');
  if (CFG.hint) { const h = $('#hint'); h.hidden = false; h.textContent = `Nápoveda: ${CFG.hint}`; }
  // #nahlad = vstup pre Peťíka: zámok sa ukáže aj keď je uložené jej heslo,
  // pole nie je „heslo“ pre prehliadač (Safari neponúkne prepísať jej uložené heslo) a nič sa nepamätá
  const PREVIEW_ENTRY = location.hash === '#nahlad';
  if (PREVIEW_ENTRY) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* */ }
    pass.type = 'text';
    pass.setAttribute('autocomplete', 'off');
    pass.style.webkitTextSecurity = 'disc';
    const rem = $('#remember'); rem.checked = false; rem.closest('.remember').hidden = true;
  }
  const masked = () => (PREVIEW_ENTRY ? pass.style.webkitTextSecurity !== 'none' : pass.type === 'password');
  eye.addEventListener('click', () => {
    const show = masked();
    if (PREVIEW_ENTRY) pass.style.webkitTextSecurity = show ? 'none' : 'disc';
    else pass.type = show ? 'text' : 'password';
    eye.innerHTML = icon(show ? 'eyeOff' : 'eye');
    eye.setAttribute('aria-label', show ? 'Skryť heslo' : 'Zobraziť heslo');
    pass.focus();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (DATA) return;
    primeAudio();
    const btn = $('#unlockBtn');
    btn.disabled = true; err.textContent = '';
    const value = pass.value.trim();
    const data = value ? await decrypt(value) : null;
    if (data === 'insecure' || data === 'error') {
      btn.disabled = false;
      err.textContent = data === 'insecure' ? 'Otvor stránku cez https:// adresu' : 'Niečo sa pokazilo, skús to znova';
      return;
    }
    if (!data) {
      btn.disabled = false;
      err.textContent = ['Toto nie je to správne heslo', 'Skús to ešte raz', 'Hmm, nie celkom'][Math.floor(Math.random() * 3)];
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
      pass.select();
      return;
    }
    pass.blur();
    // náhľad sa nikam neukladá: po obnovení stránky je tu zas jej kalendár
    if (!data.preview) { if ($('#remember').checked) store.set(KEY.pass, value); else store.del(KEY.pass); }
    unlock(data, true);
  });

  function unlock(data, celebrate) {
    if (DATA) return;
    DATA = data;
    if (data.preview) enterPreview(); else applyReclose();
    $('#subtitle').innerHTML = `pre ${escapeHtml(DATA.pre)} ${HEART}`;
    $('#signature').textContent = `S láskou, ${DATA.od}`;
    refresh();
    if (celebrate) {
      lock.classList.add('opening');
      chime('finale');
      const r = $('.gift').getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 3, 90, true);
      setTimeout(() => lock.classList.add('gone'), 650);
    } else {
      lock.classList.add('gone');
    }
    document.body.classList.remove('locked');
    setTimeout(() => { lock.hidden = true; }, celebrate ? 1700 : 950);
  }

  // okienko, ktorého obsah sa zmenil, sa jej raz znova zatvorí (aby si ho otvorila nanovo)
  function applyReclose() {
    const done = store.get(KEY.reclosed, {});
    let changed = false;
    for (const [d, rev] of Object.entries(DATA.reclose || {})) {
      if (done[d] === rev) continue;
      opened.delete(Number(d));
      delete used[d];
      done[d] = rev;
      changed = true;
    }
    if (changed) { store.set(KEY.opened, [...opened]); store.set(KEY.used, used); store.set(KEY.reclosed, done); }
  }

  function enterPreview() {
    PREVIEW = true;
    opened.clear();
    Object.keys(used).forEach((k) => delete used[k]);
    document.body.classList.add('preview');
    const bar = $('#previewBar');
    bar.hidden = false;
    $('#previewExit').addEventListener('click', endPreview);
  }
  function endPreview() { location.replace(location.pathname + location.search); }

  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

  /* ================= štart ================= */
  $('#eyebrow').textContent = `December ${YEAR}`;
  build();
  if (io) cells.forEach((el) => io.observe(el));
  resize();
  requestAnimationFrame(frame);
  window.addEventListener('resize', resize);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layoutPiles);

  // polnoc: ak nechá stránku otvorenú, nové okienko sa odomkne samo
  setInterval(() => { if (DATA && dayStart(today()).getTime() !== lastDay) refresh(); }, 30000);
  // náhľad sa sám ukončí, keď bola stránka chvíľu na pozadí (zamknutý telefón a pod.)
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (PREVIEW && hiddenAt && Date.now() - hiddenAt > 60e3) { endPreview(); return; }
    if (DATA) refresh();
  });
  // iná karta práve znova zatvorila okienko: načítaj sa nanovo, aby táto karta neprepísala jej stav starým
  window.addEventListener('storage', (e) => { if (e.key === KEY.reclosed && !PREVIEW) location.reload(); });
  // #nahlad dopísané do už otvorenej karty: načítaj znova, aby sa ukázal zámok
  window.addEventListener('hashchange', () => { if (location.hash === '#nahlad' && DATA && !PREVIEW) location.reload(); });

  try { sessionStorage.removeItem(KEY.preview); } catch { /* staršia verzia si ho ukladala */ }
  const saved = PREVIEW_ENTRY ? null : store.get(KEY.pass, null);
  if (saved) {
    lock.classList.add('checking');
    decrypt(saved).then((data) => {
      if (data && typeof data === 'object') { unlock(data, false); return; }
      lock.classList.remove('checking');
      if (data === null) store.del(KEY.pass);
      pass.focus();
    });
  } else {
    setTimeout(() => pass.focus(), 400);
  }

  if (DEV) window.__advent = { piles, boxes, visible, shovel: (d) => startShovel(d || pickShovelTarget() || ORDER[0]) };
})();
