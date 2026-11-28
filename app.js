(() => {
  'use strict';

  const CFG = window.ADVENT;
  const YEAR = CFG.year;
  const ORDER = [7, 15, 1, 20, 11, 3, 18, 9, 24, 5, 13, 22, 2, 17, 10, 6, 21, 14, 4, 19, 12, 23, 8, 16];
  const MONTH_GEN = 'decembra';
  const KEY = { pass: 'advent-pass', opened: `advent-opened-${YEAR}`, used: `advent-used-${YEAR}`, sound: 'advent-sound', test: 'advent-test-date' };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s) => document.querySelector(s);

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* súkromné okno */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
  };

  let DATA = null;
  const opened = new Set(store.get(KEY.opened, []));
  const used = store.get(KEY.used, {});
  let soundOn = store.get(KEY.sound, true);

  /* ================= ikonky ================= */
  const ICONS = window.ADVENT_ICONS || {};
  const FALLBACK = '<path d="M24 8c1.2 8.5 7.5 14.8 16 16-8.5 1.2-14.8 7.5-16 16-1.2-8.5-7.5-14.8-16-16 8.5-1.2 14.8-7.5 16-16z"/>';
  const icon = (name) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || FALLBACK}</svg>`;
  const HEART = '<svg class="heart" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 20.4s-7.4-4.5-9.4-9.1A5 5 0 0 1 12 6.3a5 5 0 0 1 9.4 5c-2 4.6-9.4 9.1-9.4 9.1z"/></svg>';

  /* ================= dátum ================= */
  function today() {
    const t = store.get(KEY.test, null);
    if (t && /^\d{4}-\d{2}-\d{2}$/.test(t)) { const [y, m, d] = t.split('-').map(Number); return new Date(y, m - 1, d, 12); }
    return new Date();
  }
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const daysUntil = (target) => Math.round((dayStart(target) - dayStart(today())) / 864e5);
  const dateOf = (day) => new Date(YEAR, 11, day);
  const canOpen = (day) => daysUntil(dateOf(day)) <= 0;
  const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);

  /* ================= šifrovanie ================= */
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function decrypt(password) {
    try {
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: fromB64(CFG.salt), iterations: CFG.iter, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(CFG.iv) }, key, fromB64(CFG.ct));
      return JSON.parse(new TextDecoder().decode(plain));
    } catch { return null; }
  }

  /* ================= zvuk (jemné zvončeky) ================= */
  let actx = null;
  function chime(kind = 'open') {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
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
  soundBtn.addEventListener('click', () => { soundOn = !soundOn; store.set(KEY.sound, soundOn); paintSound(); chime('soft'); });
  paintSound();

  /* ================= okienka ================= */
  const grid = $('#grid');
  const cells = new Map();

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
    grid.innerHTML = '';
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
        </div>`;
      el.addEventListener('click', () => onCell(day, el));
      el.addEventListener('animationend', (e) => { if (e.animationName === 'rise') el.style.animation = 'none'; });
      grid.appendChild(el);
      cells.set(day, el);
    });
  }

  function fillInside(day) {
    const c = DATA && DATA.days[day];
    const el = cells.get(day);
    if (!c || !el) return;
    el.querySelector('.inside').innerHTML = `<span class="in-icon">${icon(c.icon)}</span><span class="in-title">${escapeHtml(c.title)}</span>`;
  }

  function refresh() {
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
      el.setAttribute('aria-label', `Okienko ${day}. ${MONTH_GEN}${!can ? ', zatiaľ zamknuté' : isOpen ? `, otvorené: ${DATA ? DATA.days[day].title : ''}` : ', môžeš otvoriť'}`);
    });
    paintCountdown();
    paintProgress();
  }

  function paintCountdown() {
    const box = $('#countdown');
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

  function onCell(day, el) {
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
    store.set(KEY.opened, [...opened]);
    fillInside(day);
    el.classList.add('is-open');
    el.classList.remove('is-ready');
    shakeSnow(day, 0.3);
    chime(day === 24 ? 'finale' : 'open');
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, day === 24 ? 120 : 60, day === 24);
    paintCountdown(); paintProgress();
    setTimeout(() => showCoupon(day), reduceMotion ? 150 : 850);
  }

  /* ================= kupón ================= */
  const modal = $('#modal');
  const ticket = $('#ticket');
  let current = null;
  let lastFocus = null;

  function showCoupon(day) {
    const c = DATA.days[day];
    current = day;
    lastFocus = document.activeElement;
    $('#tNo').textContent = `Kupón č. ${day}`;
    $('#tDate').textContent = `${day}. december ${YEAR}`;
    $('#tIcon').innerHTML = icon(c.icon);
    $('#tTitle').textContent = c.title;
    $('#tText').textContent = c.text;
    const ph = $('#tPhoto');
    if (c.photo) { ph.hidden = false; ph.querySelector('img').src = c.photo; ph.querySelector('figcaption').textContent = c.memory || ''; }
    else { ph.hidden = true; ph.querySelector('img').removeAttribute('src'); }
    $('#tFrom').textContent = `s láskou, ${DATA.od}`;
    ticket.classList.toggle('finale', day === 24);
    paintRedeem(false);
    modal.classList.remove('closing');
    modal.hidden = false;
    document.body.classList.add('modal-open');
    setTimeout(() => modal.querySelector('.close').focus({ preventScroll: true }), 60);
  }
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
    if (used[current]) { delete used[current]; } else {
      used[current] = Date.now();
      chime('soft');
      const r = ticket.getBoundingClientRect();
      burst(r.left + r.width * 0.72, r.top + r.height * 0.6, 36, current === 24);
    }
    store.set(KEY.used, used);
    paintRedeem(true);
    cells.get(current).classList.toggle('is-used', !!used[current]);
  });
  function closeCoupon() {
    if (modal.hidden || modal.classList.contains('closing')) return;
    modal.classList.add('closing');
    setTimeout(() => {
      modal.hidden = true; modal.classList.remove('closing');
      document.body.classList.remove('modal-open');
      if (lastFocus) lastFocus.focus({ preventScroll: true });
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
        bulbs += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})"><rect class="bcap" x="-2.6" y="0" width="5.2" height="4.5" rx="1"/><ellipse class="bulb c${ci++ % 4}" style="animation-delay:${(-Math.random() * 5.5).toFixed(2)}s" cx="0" cy="10.5" rx="4.2" ry="6.6"/><ellipse cx="-1.4" cy="8.4" rx="1.1" ry="2.1" fill="rgba(255,255,255,.5)"/></g>`;
      }
      holly += hollyAt(x0);
    }
    holly += hollyAt(w);
    g.setAttribute('viewBox', `0 0 ${w} 120`);
    g.innerHTML = wires + bulbs + holly;
  }
  function hollyAt(x) {
    return `<g transform="translate(${x.toFixed(1)} 8)"><path d="M0 0 C -9 -2, -18 3, -21 10 C -15 9, -12 13, -7 10 C -5 7, -3 5, 0 0Z" fill="#1d5e3a"/><path d="M0 0 C 9 -2, 18 3, 21 10 C 15 9, 12 13, 7 10 C 5 7, 3 5, 0 0Z" fill="#164d31"/><circle cx="-2.6" cy="3.6" r="3.4" fill="#b81d30"/><circle cx="3.4" cy="4.4" r="3.4" fill="#a3192a"/><circle cx="0" cy="-.6" r="3.1" fill="#c92a3c"/><circle cx="-.9" cy="-1.6" r=".9" fill="rgba(255,255,255,.55)"/></g>`;
  }

  /* ================= sneh, hviezdy, kopčeky snehu, lopata ================= */
  const sky = $('#sky'), fx = $('#fx');
  const sctx = sky.getContext('2d'), fctx = fx.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  let flakes = [], crystals = [], stars = [], shooting = null, nextShoot = 6000;
  const parts = [];

  function sprite(r) {
    const c = document.createElement('canvas');
    const s = Math.ceil(r * 2 + 2);
    c.width = c.height = s;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(s / 2, s / 2, r, 0, Math.PI * 2); x.fill();
    return c;
  }
  const flakeSprite = sprite(16);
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

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    [sky, fx].forEach((c) => { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); });
    sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    fctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const area = W * H;
    const n = Math.round(Math.min(190, area / (reduceMotion ? 30000 : 7500)));
    flakes = Array.from({ length: n }, () => newFlake(true));
    crystals = Array.from({ length: reduceMotion ? 1 : Math.round(Math.min(7, 2 + area / 250000)) }, () => newCrystal(true));
    stars = Array.from({ length: Math.round(Math.min(200, area / 7500)) }, () => ({
      x: Math.random() * W, y: Math.random() * H * 0.6, r: Math.random() * 1.1 + 0.25,
      p: Math.random() * Math.PI * 2, s: 0.4 + Math.random() * 1.2, b: 0.3 + Math.random() * 0.6,
    }));
    garland();
  }
  function newFlake(anywhere) {
    const z = Math.random() ** 1.4; // viac drobných, menej veľkých
    return {
      x: Math.random() * W, y: anywhere ? Math.random() * H : -6 - Math.random() * 40, py: 0,
      z, r: 0.6 + z * 2.1, vy: 0.16 + z * 0.5 + Math.random() * 0.06, sway: Math.random() * Math.PI * 2,
      sw: 0.006 + Math.random() * 0.01, amp: 0.15 + z * 0.45, a: 0.3 + z * 0.6, front: z > 0.42,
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
  const COL = 2;      // šírka stĺpca v px
  const OVER = 4;     // presah snehu cez hranu darčeka
  const piles = new Map(); // day -> { w, n, h: Float32Array, max, glints }

  function pileFor(day, w) {
    let p = piles.get(day);
    const n = Math.max(8, Math.round((w + OVER * 2) / COL));
    const max = Math.max(9, Math.min(20, w * 0.13));
    if (!p || p.n !== n) {
      const h = new Float32Array(n);
      const seed = day * 1.7;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        h[i] = max * (0.46 + 0.1 * Math.sin(u * 7 + seed) + 0.06 * Math.sin(u * 17 + seed * 2) + 0.03 * Math.sin(u * 41 + seed * 3));
      }
      if (p) { for (let i = 0; i < n; i++) h[i] = Math.max(h[i], p.h[Math.min(p.n - 1, Math.round((i / (n - 1)) * (p.n - 1)))]); }
      p = { w, n, h, max, shovel: p ? p.shovel : false, glints: Array.from({ length: 3 }, () => ({ u: 0.1 + Math.random() * 0.8, ph: Math.random() * 6, sp: 0.03 + Math.random() * 0.03 })) };
      piles.set(day, p);
    }
    p.w = w; p.max = max;
    return p;
  }
  // tvar okrajov: sneh sa na koncoch zaobľuje
  const edge = (u) => { const e = Math.min(u, 1 - u) / 0.09; return e >= 1 ? 1 : Math.sin((e * Math.PI) / 2) ** 0.8; };
  function surfaceAt(p, rectLeft, x) {
    const i = Math.round((x - rectLeft + OVER) / COL);
    if (i < 0 || i >= p.n) return 0;
    return p.h[i] * edge(i / (p.n - 1));
  }
  function deposit(p, rectLeft, x, amount) {
    const i0 = Math.round((x - rectLeft + OVER) / COL);
    for (let k = -3; k <= 3; k++) {
      const i = i0 + k;
      if (i < 0 || i >= p.n) continue;
      p.h[i] += amount * Math.exp(-(k * k) / 3.2);
    }
  }
  function relax(p, dt) {
    const h = p.h, lim = 0.9;
    const rate = Math.min(0.45, 0.25 * dt);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < p.n - 1; i++) {
        const d = h[i] - h[i + 1];
        if (d > lim) { const m = (d - lim) * rate; h[i] -= m; h[i + 1] += m; }
        else if (d < -lim) { const m = (-d - lim) * rate; h[i + 1] -= m; h[i] += m; }
      }
    }
    if (!p.shovel) for (let i = 0; i < p.n; i++) if (h[i] > p.max * 1.25) h[i] = p.max * 1.25;
  }
  function drawPile(ctx, p, r, timeNow) {
    const left = r.left - OVER, top = r.top + 0.5;
    const span = (p.n - 1) * COL;
    const pts = [];
    for (let i = 0; i < p.n; i++) pts.push([left + i * COL, top - p.h[i] * edge(i / (p.n - 1))]);
    const lip = Math.min(4, p.max * 0.28);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left + 1, top + lip * 0.6);
    ctx.lineTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const lastP = pts[pts.length - 1];
    ctx.lineTo(lastP[0], lastP[1]);
    ctx.lineTo(lastP[0] - 1, top + lip * 0.6);
    // predná hrana — sneh mierne preväzuje cez okraj
    ctx.quadraticCurveTo(left + span * 0.75, top + lip * 1.25, left + span * 0.5, top + lip);
    ctx.quadraticCurveTo(left + span * 0.25, top + lip * 0.8, left + 1, top + lip * 0.6);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, top - p.max, 0, top + lip);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.7, '#f4f8ff');
    g.addColorStop(1, '#d6e2f5');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(10, 25, 60, .38)';
    ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    // jemný lesk na hrebeni
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 2; i < pts.length - 2; i++) { if (i === 2) ctx.moveTo(pts[i][0], pts[i][1] + 0.6); else ctx.lineTo(pts[i][0], pts[i][1] + 0.6); }
    ctx.stroke();
    // iskričky v snehu
    if (!reduceMotion) {
      ctx.fillStyle = '#fff';
      for (const gl of p.glints) {
        const a = Math.max(0, Math.sin(gl.ph + timeNow * gl.sp)) ** 6;
        if (a < 0.05) continue;
        const i = Math.round(gl.u * (p.n - 1));
        const x = pts[i][0], y = pts[i][1] + 2.2;
        ctx.globalAlpha = a;
        ctx.beginPath(); ctx.arc(x, y, 0.9, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(x - 3.5 * a, y - 0.25, 7 * a, 0.5);
        ctx.fillRect(x - 0.25, y - 3.5 * a, 0.5, 7 * a);
      }
    }
    ctx.restore();
  }
  function shakeSnow(day, frac) {
    const el = cells.get(day), p = piles.get(day);
    if (!el || !p) return;
    const r = el.getBoundingClientRect();
    for (let i = 0; i < p.n; i++) {
      const take = p.h[i] * frac;
      p.h[i] -= take;
      if (i % 2 === 0 && Math.random() < 0.55 && take > 0.6) {
        snowBits(r.left - OVER + i * COL, r.top - p.h[i], 1, (Math.random() - 0.5) * 1.4, -0.6 - Math.random() * 1.2);
      }
    }
  }
  function snowBits(x, y, n, vx, vy) {
    for (let k = 0; k < n; k++) {
      parts.push({ kind: 'snow', x, y, vx: vx + (Math.random() - 0.5) * 0.8, vy: vy + (Math.random() - 0.5) * 0.6, g: 0.09, life: 0, max: 80 + Math.random() * 40, s: 0.9 + Math.random() * 1.6 });
    }
  }

  /* ---------- čarovná lopata (sem-tam odhrnie sneh) ---------- */
  let shovel = null;
  let nextShovel = 14000 + Math.random() * 8000;
  function pickShovelTarget() {
    let best = null, bestFill = 0.72;
    cells.forEach((el, day) => {
      const p = piles.get(day); if (!p || p.shovel) return;
      const r = el.getBoundingClientRect();
      if (r.top < 70 || r.bottom > H - 20 || r.left < 50 || r.right > W - 50) return;
      let s = 0; for (let i = 0; i < p.n; i++) s += p.h[i];
      const fill = s / p.n / p.max;
      if (fill > bestFill) { bestFill = fill; best = day; }
    });
    return best;
  }
  function startShovel(day) {
    const p = piles.get(day);
    if (!p || shovel) return;
    p.shovel = true;
    shovel = { day, t: 0, dur: 200, dir: Math.random() < 0.5 ? 1 : -1, sparkT: 0, flung: false };
  }
  function updateShovel(dt, timeNow) {
    if (!shovel) return;
    const el = cells.get(shovel.day), p = piles.get(shovel.day);
    if (!el || !p) { shovel = null; return; }
    const r = el.getBoundingClientRect();
    shovel.t += dt;
    const k = Math.min(1, shovel.t / shovel.dur);
    const dir = shovel.dir;
    const span = p.n * COL;
    const startX = r.left - OVER + (dir > 0 ? -10 : span + 10);
    // vstup 0–.18, tlačenie .18–.8, odhodenie .8–1
    const push = Math.min(1, Math.max(0, (k - 0.18) / 0.62));
    const ease = push < 0.5 ? 2 * push * push : 1 - (-2 * push + 2) ** 2 / 2;
    const x = startX + dir * (span + 14) * ease;
    const base = p.max * 0.22;
    if (k > 0.18 && k < 0.82) {
      const bi = Math.round((x - (r.left - OVER)) / COL);
      let moved = 0;
      for (let i = 0; i < p.n; i++) {
        const behind = dir > 0 ? i < bi : i > bi;
        if (behind && p.h[i] > base) { moved += p.h[i] - base; p.h[i] = base; }
      }
      // pred lopatou sa hrnie mäkký kopček
      const wts = [0.24, 0.22, 0.18, 0.14, 0.1, 0.07, 0.05];
      wts.forEach((wt, m) => {
        const j = bi + dir * (1 + m);
        if (j >= 0 && j < p.n) p.h[j] += moved * wt;
      });
      const cap = p.max * 1.6;
      for (let m = 0; m < 9; m++) {
        const j = bi + dir * (1 + m);
        if (j < 0 || j >= p.n || p.h[j] <= cap) continue;
        const spill = p.h[j] - cap; p.h[j] = cap;
        if (Math.random() < spill * 0.5) snowBits(r.left - OVER + j * COL, r.top - cap, 1, dir * 0.8, -0.8);
      }
    }
    if (k >= 0.8 && !shovel.flung) {
      shovel.flung = true;
      let load = 0;
      for (let i = 0; i < p.n; i++) { if (p.h[i] > base) { load += p.h[i] - base; p.h[i] = base; } }
      const ex = dir > 0 ? r.right + OVER : r.left - OVER;
      const bits = Math.min(60, Math.round(load * 0.9));
      for (let b = 0; b < bits; b++) snowBits(ex, r.top - base - Math.random() * 6, 1, dir * (1.2 + Math.random() * 2.2), -2.2 - Math.random() * 1.8);
      chime('soft');
    }
    // čarovné iskričky za lopatou
    shovel.sparkT += dt;
    if (shovel.sparkT > 3 && k < 0.95) {
      shovel.sparkT = 0;
      parts.push({ kind: 'spark', x: x - dir * 14, y: r.top - base - 16 - Math.random() * 16, vx: -dir * 0.3, vy: -0.25, g: -0.002, life: 0, max: 50, s: 1.2 + Math.random() * 1.4, c: Math.random() < 0.5 ? '#ffe7a3' : '#ffffff' });
    }
    const alpha = Math.min(1, k / 0.12, (1 - k) / 0.12);
    const tilt = (k > 0.8 ? -((k - 0.8) / 0.2) * 0.9 : 0) + Math.sin(timeNow * 0.25) * 0.04;
    drawShovel(fctx, x, r.top - base * 0.8, dir, tilt, alpha);
    if (k >= 1) { p.shovel = false; shovel = null; }
  }
  function drawShovel(ctx, x, y, dir, tilt, alpha) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(x, y);
    const sc = Math.min(1.35, Math.max(1, W / 900));
    ctx.scale(dir * sc, sc);
    ctx.rotate(tilt);
    const glow = ctx.createRadialGradient(-14, -12, 0, -14, -12, 30);
    glow.addColorStop(0, 'rgba(255, 220, 140, .25)'); glow.addColorStop(1, 'rgba(255, 220, 140, 0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(-14, -12, 30, 0, Math.PI * 2); ctx.fill();
    // rúčka
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#b07a4a'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-15, -6); ctx.lineTo(-36, -34); ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 220, 170, .5)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-16, -8); ctx.lineTo(-35, -33); ctx.stroke();
    // držadlo v tvare D
    ctx.strokeStyle = '#e9d9bd'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-34, -36); ctx.quadraticCurveTo(-44, -44, -38, -48); ctx.quadraticCurveTo(-31, -46, -34, -36); ctx.stroke();
    // lopata (bočný pohľad)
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
      parts.push({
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
  let last = performance.now(), wind = 0, time = 0;
  const rects = [];
  function frame(now) {
    const dt = Math.min(50, now - last) / 16.67; last = now; time += dt;
    wind = Math.sin(time * 0.003) * 0.35 + Math.sin(time * 0.0011) * 0.25;

    // pozície darčekov (posúvajú sa so stránkou)
    rects.length = 0;
    cells.forEach((el, day) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -30 || r.top > H + 30 || r.width < 4) return;
      rects.push({ r, p: pileFor(day, r.width) });
    });

    /* pozadie */
    sctx.clearRect(0, 0, W, H);
    sctx.fillStyle = '#fff';
    for (const s of stars) {
      const tw = reduceMotion ? 1 : 0.6 + 0.4 * Math.sin(s.p + time * 0.015 * s.s);
      sctx.globalAlpha = s.b * tw;
      sctx.beginPath(); sctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); sctx.fill();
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
    const speed = reduceMotion ? 0.5 : 1;
    for (const f of flakes) {
      f.py = f.y;
      f.sway += f.sw * dt;
      f.y += f.vy * dt * speed;
      f.x += (Math.sin(f.sway) * f.amp + wind * (0.25 + f.z * 0.8)) * dt * 0.5;
      if (f.front) {
        for (const { r, p } of rects) {
          if (f.x < r.left - OVER || f.x > r.right + OVER) continue;
          const surf = r.top - surfaceAt(p, r.left, f.x);
          if (f.py <= surf && f.y >= surf && !p.shovel) {
            deposit(p, r.left, f.x, 1.6 + f.r * 1.1);
            Object.assign(f, newFlake(false));
            break;
          }
        }
      }
      if (f.y > H + 8) Object.assign(f, newFlake(false));
      if (f.x > W + 8) f.x = -8; else if (f.x < -8) f.x = W + 8;
      const ctx = f.front ? fctx : sctx;
      const d = f.r * 2.6;
      ctx.globalAlpha = f.a;
      ctx.drawImage(flakeSprite, f.x - d / 2, f.y - d / 2, d, d);
    }
    sctx.globalAlpha = 1;
    fctx.globalAlpha = 1;

    /* kopčeky snehu */
    for (const { r, p } of rects) {
      // jemný prašan, ktorý padá stále (aby kopček rástol plynulo)
      if (!p.shovel && !reduceMotion) { const g = p.max * 0.0016 * dt; for (let i = 0; i < p.n; i++) p.h[i] += g * (0.4 + Math.random() * 1.2); }
      relax(p, dt); drawPile(fctx, p, r, time);
    }

    /* jemné kryštáliky */
    for (const c of crystals) {
      c.sway += 0.008 * dt; c.rot += c.vr * dt;
      c.y += c.vy * dt * speed;
      c.x += (Math.sin(c.sway) * 0.35 + wind * 0.6) * dt;
      if (c.y > H + 30) Object.assign(c, newCrystal(false));
      if (c.x > W + 30) c.x = -30; else if (c.x < -30) c.x = W + 30;
      fctx.save(); fctx.globalAlpha = c.a; fctx.translate(c.x, c.y); fctx.rotate(c.rot);
      fctx.drawImage(c.img, -c.img.width / 2, -c.img.height / 2); fctx.restore();
    }

    /* lopata */
    if (!reduceMotion && DATA) {
      nextShovel -= dt * 16.67;
      if (!shovel && nextShovel <= 0 && !document.body.classList.contains('modal-open')) {
        const d = pickShovelTarget();
        if (d) startShovel(d);
        nextShovel = 22000 + Math.random() * 20000;
      }
    }
    updateShovel(dt, time);

    /* častice */
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt; p.vy += p.g * dt; p.vx *= 0.985; p.vy *= 0.99;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life > p.max || p.y > H + 20) { parts.splice(i, 1); continue; }
      const fade = Math.min(1, (p.max - p.life) / 25);
      fctx.globalAlpha = fade;
      if (p.kind === 'snow') {
        fctx.drawImage(flakeSprite, p.x - p.s * 1.4, p.y - p.s * 1.4, p.s * 2.8, p.s * 2.8);
      } else if (p.kind === 'spark') {
        fctx.fillStyle = p.c; drawSpark(fctx, p.x, p.y, p.s);
      } else {
        fctx.fillStyle = p.c; fctx.beginPath(); fctx.arc(p.x, p.y, p.s * 0.7, 0, Math.PI * 2); fctx.fill();
      }
    }
    fctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }

  /* ================= zámok ================= */
  const lock = $('#lock'), form = $('#lockForm'), pass = $('#pass'), err = $('#error');
  const eye = $('#eye');
  eye.innerHTML = icon('eye');
  if (CFG.hint) { const h = $('#hint'); h.hidden = false; h.textContent = `Nápoveda: ${CFG.hint}`; }
  eye.addEventListener('click', () => {
    const show = pass.type === 'password';
    pass.type = show ? 'text' : 'password';
    eye.innerHTML = icon(show ? 'eyeOff' : 'eye');
    eye.setAttribute('aria-label', show ? 'Skryť heslo' : 'Zobraziť heslo');
    pass.focus();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#unlockBtn');
    btn.disabled = true; err.textContent = '';
    const value = pass.value.trim();
    const data = value ? await decrypt(value) : null;
    btn.disabled = false;
    if (!data) {
      err.textContent = ['Toto nie je to správne heslo', 'Skús to ešte raz', 'Hmm, nie celkom'][Math.floor(Math.random() * 3)];
      form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
      pass.select();
      return;
    }
    if ($('#remember').checked) store.set(KEY.pass, value); else store.del(KEY.pass);
    unlock(data, true);
  });

  function unlock(data, celebrate) {
    DATA = data;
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

  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

  /* ================= štart ================= */
  $('#eyebrow').textContent = `December ${YEAR}`;
  build();
  resize();
  requestAnimationFrame(frame);
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 150); });

  // polnoc: ak nechá stránku otvorenú, nové okienko sa odomkne samo
  let lastDay = dayStart(today()).getTime();
  setInterval(() => { const d = dayStart(today()).getTime(); if (d !== lastDay) { lastDay = d; if (DATA) refresh(); } }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && DATA) refresh(); });

  const saved = store.get(KEY.pass, null);
  if (saved) {
    decrypt(saved).then((data) => { if (data) unlock(data, false); else { store.del(KEY.pass); pass.focus(); } });
  } else {
    setTimeout(() => pass.focus(), 400);
  }

  // pomôcka na testovanie (len cez konzolu)
  window.__advent = { piles, shovel: (d) => startShovel(d || pickShovelTarget() || ORDER[0]) };
})();
