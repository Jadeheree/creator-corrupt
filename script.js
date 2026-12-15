document.documentElement.classList.add('js');

// Kleine seeded random, zodat texturen en avatars elke keer hetzelfde zijn
function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tekent een 16x16 pixeltextuur en geeft een data-URL terug
function texture(seed, colors, size = 16) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const r = rng(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      ctx.fillStyle = colors[Math.floor(Math.pow(r(), 1.6) * colors.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c.toDataURL();
}

// Texturen voor de videoplaceholder, de gouden lijsten en de perkamenten naambordjes
const rootStyle = document.documentElement.style;
rootStyle.setProperty('--obsidian', `url(${texture('obsidian', ['#0b090f', '#0d0a12', '#100c16', '#140f1c', '#1b1327', '#261a38'])})`);
rootStyle.setProperty('--tex-gold', `url(${texture('gold', ['#e9b443', '#dca23a', '#f3c75a', '#c98d2a', '#f8da7a'])})`);
rootStyle.setProperty('--tex-parchment', `url(${texture('parchment', ['#e8d4a2', '#dfc890', '#efdfb4', '#d2b97c', '#e4cd97'])})`);

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Grot-achtergrond in pixelstijl: donkere steen, rode ranken en paarse bliksem.
// Getekend op lage resolutie en opgeschaald, zodat elke "pixel" een blokje is.
const CELL = 7;
// Hoogte van het scherm (niet van het venster), zodat de achtergrond niet verspringt als de adresbalk op mobiel in- en uitklapt
const caveSize = () => [Math.ceil(innerWidth / CELL), Math.ceil(Math.max(innerHeight, screen.height) / CELL)];
let caveW = 0;
function drawCave() {
  const cv = document.getElementById('cave');
  if (!cv) return;
  const [w, h] = caveSize();
  if (w === caveW) return;
  caveW = w;
  cv.width = w; cv.height = h;
  cv.style.height = h * CELL + 'px';
  const ctx = cv.getContext('2d');
  const r = rng('cave' + w);

  // Hoe ver van het midden: ranken en bliksem vooral aan de randen, zodat tekst leesbaar blijft
  const edge = x => Math.min(1, Math.abs(x - w / 2) / (w / 2) * 1.5);

  // Steen
  const stone = ['#09070d', '#0b0810', '#0d0a13', '#100c17', '#130e1c'];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    ctx.fillStyle = stone[Math.floor(Math.pow(r(), 2) * stone.length)];
    ctx.fillRect(x, y, 1, 1);
  }

  // Rode ranken (random walk naar beneden, met zijtakken)
  const red = ['#2a0810', '#370b16', '#47101d', '#5c1526'];
  const vine = (x, y, len, depth) => {
    for (let i = 0; i < len && y < h; i++) {
      const a = 0.08 + 0.72 * Math.pow(edge(x), 1.6);
      ctx.globalAlpha = a;
      ctx.fillStyle = red[Math.floor(r() * red.length)];
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      y += r() < 0.8 ? 1 : 0;
      x += r() < 0.3 ? -1 : r() < 0.43 ? 1 : 0;
      if (depth < 2 && r() < 0.025) vine(x, y, len * 0.45, depth + 1);
    }
  };
  const vines = Math.max(6, Math.round(w / 18));
  for (let i = 0; i < vines; i++) {
    const x = r() < 0.5 ? r() * w * 0.22 : w - r() * w * 0.22;
    vine(x, r() * h * 0.15, h * (0.25 + r() * 0.4), 0);
  }
  ctx.globalAlpha = 1;

  // Paarse bliksem vanuit de onderhoeken
  const bolt = (x, y, dx, steps) => {
    const pts = [];
    for (let i = 0; i < steps; i++) {
      pts.push([x, y]);
      // Schuin omhoog in zigzag: soms opzij, soms omhoog
      if (r() < 0.55) y -= 1;
      x += r() < 0.7 ? dx : -dx;
      if (r() < 0.04 && steps > 16) bolt(x, y, r() < .5 ? dx : -dx, Math.round(steps * 0.35));
    }
    ctx.shadowColor = '#8f4dff'; ctx.shadowBlur = 6;
    ctx.fillStyle = 'rgba(123,63,208,.35)';
    pts.forEach(([px, py]) => ctx.fillRect(px, py - 1, 1, 3));
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#c9a2ff';
    pts.forEach(([px, py]) => ctx.fillRect(px, py, 1, 1));
  };
  bolt(0, Math.round(h * 0.92), 1, Math.round(w * 0.26));
  bolt(w - 1, Math.round(h * 0.86), -1, Math.round(w * 0.3));

  // Amethist-glinsteringen
  for (let i = 0; i < w * h / 600; i++) {
    const x = Math.floor(r() * w), y = Math.floor(r() * h);
    ctx.globalAlpha = 0.3 + 0.7 * edge(x);
    ctx.fillStyle = r() < 0.5 ? '#9a5cf0' : '#c9a2ff';
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.globalAlpha = 1;
}

// Zwevende paarse deeltjes
function startSparks() {
  const cv = document.getElementById('sparks');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  let w, h, parts = [];
  const size = () => {
    const [nw, nh] = caveSize();
    if (nw === w) return;
    w = cv.width = nw; h = cv.height = nh;
    cv.style.height = h * CELL + 'px';
    parts =Array.from({ length: Math.round(w * h / 300) }, () => ({ x: Math.random() * w, y: Math.random() * h, v: 0.02 + Math.random() * 0.05, p: Math.random() * 6.28 }));
  };
  const frame = t => {
    ctx.clearRect(0, 0, w, h);
    for (const s of parts) {
      s.y -= s.v; s.x += Math.sin(t / 1800 + s.p) * 0.01;
      if (s.y < -1) { s.y = h + 1; s.x = Math.random() * w; }
      const a = 0.35 + 0.65 * Math.abs(Math.sin(t / 900 + s.p));
      ctx.fillStyle = `rgba(201,162,255,${a})`;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
    }
    if (!reduceMotion) requestAnimationFrame(frame);
  };
  size();
  addEventListener('resize', size);
  requestAnimationFrame(frame);
}

drawCave();
startSparks();
let caveTimer;
addEventListener('resize', () => { clearTimeout(caveTimer); caveTimer = setTimeout(drawCave, 150); });

// Hoofdje uit een skin-PNG (64x64, of oud formaat 64x32): het gezicht met de hoedlaag erover, 8x8 pixels
const skinHeads = {};
function skinHead(src) {
  if (!src) return Promise.resolve(null);
  if (!skinHeads[src]) skinHeads[src] = new Promise(res => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // nodig om een skin van mc-heads.net te kunnen uitlezen
    img.onload = () => {
      if (img.naturalWidth !== 64 || (img.naturalHeight !== 64 && img.naturalHeight !== 32)) return res(null);
      const c = document.createElement('canvas'); c.width = c.height = 8;
      const x = c.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(img, 8, 8, 8, 8, 0, 0, 8, 8);
      // hoedlaag alleen als die echt iets toevoegt (oude skins hebben daar soms een dicht, effen vlak)
      const t = document.createElement('canvas'); t.width = t.height = 8;
      const tx = t.getContext('2d'); tx.drawImage(img, 40, 8, 8, 8, 0, 0, 8, 8);
      const d = tx.getImageData(0, 0, 8, 8).data;
      let dicht = true, zelfde = true;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 255) dicht = false;
        if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2]) zelfde = false;
      }
      if (!(dicht && zelfde)) x.drawImage(t, 0, 0);
      res(c);
    };
    img.onerror = () => res(null);
    img.src = src;
  });
  return skinHeads[src];
}
// Canvas met het hoofdje erop, scherp vergroot
function headCanvas(face, w) {
  const c = document.createElement('canvas'); c.width = c.height = w;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(face, 0, 0, w, w);
  return c;
}
// Alleen PNG's uit de eigen map img/skins/
const skinVan = d => (d && typeof d.skin === 'string' && /^img\/skins\/[\w .-]+\.png$/i.test(d.skin.trim())) ? d.skin.trim() : '';

// Team-avatars: Minecraft-skin als er een naam is ingevuld, anders een gegenereerd pixelhoofd
function pixelHead(name) {
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const ctx = c.getContext('2d');
  const r = rng(name);
  const hue = Math.floor(r() * 360);
  const skin = ['#c99a78', '#a8785a', '#e2b694', '#7a5238'][Math.floor(r() * 4)];
  const hair = `hsl(${hue} 35% ${15 + r() * 20}%)`;
  const eye = `hsl(${260 + r() * 40} 70% 60%)`;
  ctx.fillStyle = skin; ctx.fillRect(0, 0, 8, 8);
  ctx.fillStyle = hair; ctx.fillRect(0, 0, 8, 2);
  ctx.fillRect(0, 2, 1, 2 + Math.floor(r() * 3)); ctx.fillRect(7, 2, 1, 2 + Math.floor(r() * 3));
  ctx.fillStyle = '#fff'; ctx.fillRect(1, 4, 2, 1); ctx.fillRect(5, 4, 2, 1);
  ctx.fillStyle = eye; ctx.fillRect(2, 4, 1, 1); ctx.fillRect(5, 4, 1, 1);
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(3, 6, 2, 1);
  return c;
}

document.querySelectorAll('.avatar[data-mc]').forEach(el => {
  const mc = el.dataset.mc.trim();
  if (mc) {
    const img = new Image();
    img.alt = mc;
    img.src = `https://mc-heads.net/avatar/${encodeURIComponent(mc)}/64`;
    img.onerror = () => img.replaceWith(pixelHead(mc));
    el.appendChild(img);
  } else {
    el.appendChild(pixelHead(el.dataset.name || 'speler'));
  }
});

// Deelnemerspagina: kaarten uit deelnemers.js, of mysterie-kaarten zolang de lijst leeg is
(function renderCast() {
  const cast = document.getElementById('cast');
  if (!cast) return;
  const list = Array.isArray(window.DEELNEMERS) ? window.DEELNEMERS : [];
  const safeUrl = u => (typeof u === 'string' && /^https:\/\//i.test(u.trim())) ? u.trim() : '';

  const button = (kind, label, url) => {
    const a = document.createElement('a');
    a.className = 'cast-btn ' + kind;
    a.textContent = label;
    if (url) { a.href = url; a.target = '_blank'; a.rel = 'noopener'; }
    else { a.setAttribute('aria-disabled', 'true'); a.setAttribute('tabindex', '-1'); }
    return a;
  };

  const card = d => {
    const el = document.createElement('article');
    el.className = 'cast-card' + (d ? '' : ' mystery');
    const head = document.createElement('div');
    head.className = 'cast-head';
    const h3 = document.createElement('h3');
    const sub = document.createElement('p');
    sub.className = 'cast-sub';
    const links = document.createElement('div');
    links.className = 'cast-links';

    if (d) {
      const mc = (d.minecraft || '').trim();
      const skin = skinVan(d);
      if (skin) {
        // eigen skin-PNG; tot die geladen is een gegenereerd hoofdje
        const plek = pixelHead(d.naam || mc || 'creator');
        head.appendChild(plek);
        skinHead(skin).then(face => { if (face) plek.replaceWith(headCanvas(face, 8)); });
      } else if (/^[A-Za-z0-9_]{3,16}$/.test(mc)) {
        const img = new Image();
        img.alt = '';
        img.src = `https://mc-heads.net/avatar/${mc}/72`;
        img.onerror = () => img.replaceWith(pixelHead(mc));
        head.appendChild(img);
      } else {
        head.appendChild(pixelHead(d.naam || 'creator'));
      }
      h3.textContent = d.naam || 'Creator';
      sub.textContent = mc ? mc : 'Creator';
      const tw = safeUrl(d.twitch), yt = safeUrl(d.youtube);
      if (tw) links.appendChild(button('twitch', 'Twitch', tw));
      if (yt) links.appendChild(button('youtube', 'YouTube', yt));
    } else {
      head.textContent = '?';
      h3.textContent = 'Wordt bekendgemaakt';
      sub.hidden = true;
      links.append(button('twitch', 'Twitch', ''), button('youtube', 'YouTube', ''));
    }
    el.append(head, h3, sub, links);
    return el;
  };

  // 60 plekken: eerst de bekende deelnemers, de rest blijft een mysterie-kaart
  const TOTAL = Math.max(60, list.length), PER = 20;
  const cards = Array.from({ length: TOTAL }, (_, i) => card(list[i] || null));
  const pages = Math.ceil(TOTAL / PER);
  const count = document.getElementById('cast-count');
  const pagers = [document.getElementById('pager-top'), document.getElementById('pager-bottom')];
  if (list.length < TOTAL) document.getElementById('cast-note').hidden = false;

  const fromHash = () => { const m = location.hash.match(/pagina-(\d+)/); const n = m ? +m[1] : 1; return Math.min(Math.max(n, 1), pages); };
  let current = 0;

  function show(n, scroll) {
    if (n === current) return;
    current = n;
    const start = (n - 1) * PER, end = Math.min(start + PER, TOTAL);
    cast.classList.remove('switch');
    void cast.offsetWidth; // animatie opnieuw starten
    cast.replaceChildren(...cards.slice(start, end).map((c, i) => { c.style.setProperty('--i', i); return c; }));
    cast.classList.add('switch');
    count.textContent = `Creators ${start + 1}–${end} van ${TOTAL}`;
    pagers.forEach(p => p.querySelectorAll('button').forEach(b => {
      const t = b.dataset.page;
      if (t === 'prev') b.disabled = n === 1;
      else if (t === 'next') b.disabled = n === pages;
      else b.setAttribute('aria-current', +t === n ? 'page' : 'false');
    }));
    history.replaceState(null, '', n === 1 ? location.pathname : `#pagina-${n}`);
    if (scroll) document.querySelector('.cast-bar').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  pagers.forEach((p, pi) => {
    const mk = (label, page, aria) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.dataset.page = page;
      if (aria) b.setAttribute('aria-label', aria);
      b.addEventListener('click', () => show(page === 'prev' ? current - 1 : page === 'next' ? current + 1 : +page, pi === 1));
      return b;
    };
    p.append(mk('←', 'prev', 'Vorige pagina'));
    for (let i = 1; i <= pages; i++) p.append(mk(String(i), String(i), `Pagina ${i}`));
    p.append(mk('→', 'next', 'Volgende pagina'));
  });

  show(fromHash(), false);
  addEventListener('hashchange', () => show(fromHash(), false));
})();

// Elementen met .reveal komen zacht in beeld bij het scrollen (met een klein verschil per kaart)
(function reveal() {
  const items = [...document.querySelectorAll('.reveal')];
  if (!items.length) return;
  if (reduceMotion) { items.forEach(el => el.classList.add('in')); return; }
  let pending = items.slice(), last = 0, timer = null;
  const check = () => {
    const limit = innerHeight * 0.92;
    pending = pending.filter(el => {
      if (el.getBoundingClientRect().top > limit) return true;
      const siblings = [...el.parentElement.children];
      el.style.transitionDelay = (siblings.indexOf(el) % 6) * 70 + 'ms';
      el.classList.add('in');
      setTimeout(() => { el.style.transitionDelay = ''; }, 1200);
      return false;
    });
    if (!pending.length) { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); clearInterval(poll); }
  };
  // Vangnet: ook zonder scroll-events (sommige browsers/webviews) verschijnt alles
  const poll = setInterval(check, 500);
  // Maximaal eens per 100 ms controleren, en altijd nog één keer na het laatste scrollen
  const onScroll = () => {
    const now = Date.now();
    if (now - last > 100) { last = now; check(); }
    clearTimeout(timer); timer = setTimeout(check, 120);
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  check();
})();

// Inlogknopje naast Aanmelden (Twitch), het tabblad Beheer alleen voor de organisatie,
// en een kleine inloglink voor de organisatie in de footer
(function beheerLinks() {
  let wie = null, ingelogd = false, beheer = false;
  try {
    const k = Object.keys(localStorage).find(k => /^sb-.+-auth-token$/.test(k));
    if (k) { const u = (JSON.parse(localStorage.getItem(k)) || {}).user; wie = (u && u.user_metadata) || {}; }
    ingelogd = !!wie;
    beheer = ingelogd && localStorage.getItem('cc-beheer') === '1';   // gezet door beheer.js na een geslaagde controle
  } catch {}
  const nav = document.getElementById('nav');
  if (nav && !nav.querySelector('.nav-login')) {
    const a = document.createElement('a');
    a.href = 'aanmelden.html#stap-login';
    a.className = 'nav-login';
    const naam = wie && (wie.nickname || wie.preferred_username || wie.name);
    const foto = wie && (wie.avatar_url || wie.picture);
    if (foto) { const img = document.createElement('img'); img.src = foto; img.alt = ''; a.appendChild(img); }
    else a.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0 1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>');
    a.append(naam || 'Inloggen');
    a.title = naam ? 'Ingelogd met Twitch: naar je aanmelding' : 'Inloggen met Twitch';
    nav.appendChild(a);
  }
  if (/beheer(\.html)?$/.test(location.pathname)) return;
  if (beheer && nav && !nav.querySelector('a[href="beheer.html"]')) {
    const a = document.createElement('a'); a.href = 'beheer.html'; a.textContent = 'Beheer';
    nav.insertBefore(a, nav.querySelector('.nav-cta'));
  }
  const foot = document.querySelector('.foot-inner');
  if (foot) {
    const a = document.createElement('a'); a.href = 'beheer.html'; a.className = 'foot-login'; a.textContent = beheer ? 'Beheer' : 'Inloggen organisatie';
    foot.appendChild(a);
  }
})();

// Live-melding: als Bintje of Jade live is op Twitch, verschijnt bovenaan een balk met link.
// Gebruikt decapi.me (gratis, geen sleutel nodig). Elke 2 minuten opnieuw gecontroleerd.
(function liveBar() {
  const header = document.querySelector('.top');
  if (!header) return;
  const CHANNELS = [
    { naam: 'bintje__', url: 'https://www.twitch.tv/bintje__' },
    { naam: 'jadeheree', url: 'https://www.twitch.tv/jadeheree' }
  ];
  let closed = false;
  try { closed = sessionStorage.getItem('cc-live-closed') === '1'; } catch {}

  const bar = document.createElement('div');
  bar.className = 'live-bar';
  bar.hidden = true;
  bar.setAttribute('role', 'status');
  const inner = document.createElement('div');
  inner.className = 'wrap live-inner';
  const links = document.createElement('div');
  links.className = 'live-links';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'live-close';
  close.setAttribute('aria-label', 'Live-melding sluiten');
  close.textContent = '×';
  close.addEventListener('click', () => {
    bar.hidden = true; closed = true;
    try { sessionStorage.setItem('cc-live-closed', '1'); } catch {}
  });
  inner.append(links, close);
  bar.appendChild(inner);
  header.appendChild(bar);

  // Live als het antwoord een speeltijd is ("1 hour, 5 minutes"), niet "... is offline" of een foutmelding
  const isLive = text => /\b\d+\s+(second|minute|hour|day)s?\b/i.test(text) && !/offline/i.test(text);

  async function check() {
    const results = await Promise.all(CHANNELS.map(async ch => {
      try {
        const res = await fetch(`https://decapi.me/twitch/uptime/${ch.naam}`, { cache: 'no-store' });
        return res.ok && isLive(await res.text()) ? ch : null;
      } catch { return null; }
    }));
    const live = results.filter(Boolean);
    links.replaceChildren(...live.map(ch => {
      const a = document.createElement('a');
      a.href = ch.url; a.target = '_blank'; a.rel = 'noopener';
      a.innerHTML = '<span class="live-dot" aria-hidden="true"></span><b>LIVE</b>';
      const t = document.createElement('span');
      t.textContent = `${ch.naam} is nu live op Twitch`;
      const go = document.createElement('span');
      go.className = 'live-go';
      go.textContent = 'Kijk mee →';
      a.append(t, go);
      return a;
    }));
    bar.hidden = closed || live.length === 0;
  }
  check();
  setInterval(check, 120000);
})();

// Uitlegvideo: toont de YouTube-video als data-youtube is ingevuld, anders blijft de placeholder staan
document.querySelectorAll('.video[data-youtube]').forEach(el => {
  const id = el.dataset.youtube.trim();
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
  const iframe = document.createElement('iframe');
  iframe.src = `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
  iframe.title = 'Uitlegvideo Creator Corrupt';
  iframe.allow = 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
  iframe.allowFullscreen = true;
  iframe.loading = 'lazy';
  el.replaceChildren(iframe);
});

// IP kopiëren
document.querySelectorAll('[data-copy]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const text = document.querySelector(btn.dataset.copy).textContent;
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Gekopieerd'; }
    catch { btn.textContent = 'Lukt niet'; }
    setTimeout(() => (btn.textContent = 'Kopieer'), 1800);
  });
});

// Mobiel menu
const menu = document.querySelector('.menu');
const nav = document.getElementById('nav');
menu.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  menu.setAttribute('aria-expanded', open);
});
nav.addEventListener('click', e => {
  if (e.target.tagName === 'A') { nav.classList.remove('open'); menu.setAttribute('aria-expanded', false); }
});

document.getElementById('year').textContent = new Date().getFullYear();

// Pop-ups met grapjes over het creator-leven en corrupted zijn, met een geanimeerd pixelpoppetje.
// Op elke pagina. Eerst na 20 seconden, daarna af en toe; maximaal 4 per pagina en 8 per bezoek.
const jokes = [
  { type: 'creator', text: "Je zegt al twintig minuten 'nog één ronde'. Chat gelooft je niet meer." },
  { type: 'creator', text: 'Volgersdoel: 100. Huidige stand: 97. Twee daarvan zijn je eigen alts.' },
  { type: 'creator', text: 'Je praat al een uur tegen chat. Je microfoon stond op mute.' },
  { type: 'creator', text: 'Je hebt zelf een clip van jezelf gemaakt. Niemand anders deed het.' },
  { type: 'corrupt', text: "Chat typt 'sus'. Chat weet het ook niet." },
  { type: 'corrupt', text: 'Je teammate kijkt je al drie minuten aan zonder iets te zeggen. Normaal toch?' },
  { type: 'corrupt', text: 'Corrupted? Ik? Ik heb gewoon slechte wifi.' },
  { type: 'corrupt', text: 'Even je camera checken... ogen nog normaal? Mooi zo.' },
  { type: 'corrupt', text: 'Iemand heeft je diamanten gepakt. Corrupted, of gewoon je beste vriend?' },
  { type: 'corrupt', text: 'Niemand weet wat jij bent. Jij ook niet helemaal, toch?' }
];

// Pixelpoppetje (16x16) met drie animaties: knipperen, corruption die zich verspreidt, en glitchen
function sprite(canvas, mode, face) {
  const ctx = canvas.getContext('2d');
  if (face) return faceSprite(ctx, mode, face);
  const r = rng(mode + Math.random());
  const skin = ['#c99a78', '#e2b694', '#a8785a'][Math.floor(r() * 3)];
  const hair = ['#3b2a1a', '#6b4a1c', '#1d1d24', '#8a5a2a'][Math.floor(r() * 4)];
  const purple = ['#5b2aa6', '#8b4dff', '#c9a2ff'];
  const spread = Array.from({ length: 144 }, (_, i) => i).sort(() => r() - 0.5);
  let f = 0;

  const head = (eyes, closed) => {
    ctx.clearRect(0, 0, 16, 16);
    ctx.fillStyle = skin; ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = hair; ctx.fillRect(2, 2, 12, 3); ctx.fillRect(2, 5, 1, 3); ctx.fillRect(13, 5, 1, 3);
    if (closed) { ctx.fillStyle = '#7a5238'; ctx.fillRect(4, 8, 2, 1); ctx.fillRect(10, 8, 2, 1); }
    else {
      ctx.fillStyle = '#fff'; ctx.fillRect(4, 8, 2, 1); ctx.fillRect(10, 8, 2, 1);
      ctx.fillStyle = eyes; ctx.fillRect(5, 8, 1, 1); ctx.fillRect(10, 8, 1, 1);
    }
    ctx.fillStyle = '#6b3a2a'; ctx.fillRect(7, 11, 2, 1);
  };

  const draw = () => {
    if (mode === 'blink') {
      const t = f % 24;
      head('#4a7bd6', t === 10 || t === 11);
      // zweetdruppel
      const d = f % 32;
      if (d > 14) { ctx.fillStyle = '#7fd3ff'; ctx.fillRect(13, 4 + Math.min(d - 15, 8), 1, 2); }
    } else if (mode === 'corrupt') {
      const t = f % 48;
      const n = t < 8 ? 0 : t < 32 ? Math.floor((t - 8) / 24 * 60) : 60;
      head(n > 20 ? '#c9a2ff' : '#4a7bd6', false);
      for (let i = 0; i < n; i++) {
        const p = spread[i];
        ctx.fillStyle = purple[p % 3];
        ctx.fillRect(2 + (p % 12), 2 + Math.floor(p / 12), 1, 1);
      }
      if (n > 20) { ctx.fillStyle = '#fff'; ctx.fillRect(5, 8, 1, 1); ctx.fillRect(10, 8, 1, 1); }
    } else {
      head('#c9a2ff', false);
      if (f % 6 < 2) {
        const img = ctx.getImageData(0, 0, 16, 16);
        ctx.clearRect(0, 0, 16, 16);
        ctx.putImageData(img, 0, 0);
        const y = 3 + Math.floor(r() * 10), dx = r() < .5 ? -2 : 2;
        const slice = ctx.getImageData(0, y, 16, 2);
        ctx.putImageData(slice, dx, y);
        ctx.fillStyle = 'rgba(224,80,110,.7)'; ctx.fillRect(1, y, 1, 2);
        ctx.fillStyle = 'rgba(139,77,255,.7)'; ctx.fillRect(14, y, 1, 2);
      }
    }
    f++;
  };
  draw();
  if (reduceMotion) return () => {};
  const id = setInterval(draw, 125);
  return () => clearInterval(id);
}

// Dezelfde drie animaties, maar met het echte hoofdje van een deelnemer (8x8, getekend op 16x16)
function faceSprite(ctx, mode, face) {
  const r = rng(mode + Math.random());
  const purple = ['#5b2aa6', '#8b4dff', '#c9a2ff'];
  const spread = Array.from({ length: 64 }, (_, i) => i).sort(() => r() - 0.5);
  let f = 0;
  ctx.imageSmoothingEnabled = false;
  const draw = () => {
    ctx.clearRect(0, 0, 16, 16);
    ctx.drawImage(face, 0, 0, 16, 16);
    if (mode === 'blink') {
      const t = f % 24;
      if (t === 10 || t === 11) ctx.drawImage(face, 0, 3, 8, 1, 0, 8, 16, 2); // knipperen: de rij boven de ogen over de ogen
      const d = f % 32;
      if (d > 14) { ctx.fillStyle = '#7fd3ff'; ctx.fillRect(14, 2 + Math.min(d - 15, 8), 1, 2); }
    } else if (mode === 'corrupt') {
      const t = f % 48;
      const n = t < 8 ? 0 : t < 32 ? Math.floor((t - 8) / 24 * 40) : 40;
      for (let i = 0; i < n; i++) {
        const p = spread[i];
        ctx.fillStyle = purple[p % 3];
        ctx.fillRect((p % 8) * 2, Math.floor(p / 8) * 2, 2, 2);
      }
    } else if (f % 6 < 2) {
      const y = 2 + Math.floor(r() * 12), dx = r() < .5 ? -2 : 2;
      const slice = ctx.getImageData(0, y, 16, 2);
      ctx.putImageData(slice, dx, y);
      ctx.fillStyle = 'rgba(224,80,110,.7)'; ctx.fillRect(0, y, 1, 2);
      ctx.fillStyle = 'rgba(139,77,255,.7)'; ctx.fillRect(15, y, 1, 2);
    }
    f++;
  };
  draw();
  if (reduceMotion) return () => {};
  const id = setInterval(draw, 125);
  return () => clearInterval(id);
}

function startPopups() {
  try { if (localStorage.getItem('cc-popups-off') === '1') return; } catch {}

  // Op elke pagina, maar samen maximaal 8 per bezoek, zodat het bij het rondklikken niet te veel wordt
  const SESSION_MAX = 8;
  const sessionCount = () => { try { return +sessionStorage.getItem('cc-popups-count') || 0; } catch { return 0; } };
  const countOne = () => { try { sessionStorage.setItem('cc-popups-count', sessionCount() + 1); } catch {} };
  if (sessionCount() >= SESSION_MAX) return;

  const order = jokes.slice().sort(() => Math.random() - 0.5);
  // Hoofdjes in de popups: voorlopig alleen de organisatie (hun Minecraft-skins).
  // Komen de skins van de deelnemers binnen, zet dan POPUP_DEELNEMERS op true.
  const POPUP_ORGANISATIE = ['bintje__', 'Jadehere'];
  const POPUP_DEELNEMERS = false;
  const faces = [];
  const bronnen = POPUP_ORGANISATIE.map(n => `https://mc-heads.net/skin/${encodeURIComponent(n)}`);
  if (POPUP_DEELNEMERS) bronnen.push(...(Array.isArray(window.DEELNEMERS) ? window.DEELNEMERS : []).map(skinVan).filter(Boolean));
  bronnen.forEach(src => skinHead(src).then(face => { if (face) faces.push(face); }));
  let shown = 0, stop = null, hideTimer = null, nextTimer = null;

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.innerHTML = '<canvas width="16" height="16" aria-hidden="true"></canvas><div><span class="toast-label"></span><p class="toast-text"></p><button class="toast-mute" type="button">Niet meer tonen</button></div><button class="toast-close" type="button" aria-label="Sluiten">&times;</button>';
  document.body.appendChild(toast);
  const canvas = toast.querySelector('canvas');

  const hide = () => {
    toast.classList.remove('show');
    clearTimeout(hideTimer);
    setTimeout(() => { if (stop) { stop(); stop = null; } }, 500);
  };
  const schedule = delay => { clearTimeout(nextTimer); if (shown < 4 && sessionCount() < SESSION_MAX) nextTimer = setTimeout(show, delay); };

  function show() {
    if (sessionCount() >= SESSION_MAX) return;
    const j = order[shown % order.length];
    shown++;
    countOne();
    const corrupt = j.type === 'corrupt';
    toast.classList.toggle('corrupt', corrupt);
    toast.querySelector('.toast-label').textContent = corrupt ? 'Corruption-melding' : 'Creator-leven';
    toast.querySelector('.toast-text').textContent = j.text;
    if (stop) stop();
    const face = faces.length ? faces[Math.floor(Math.random() * faces.length)] : null;
    stop = sprite(canvas, corrupt ? (Math.random() < 0.5 ? 'corrupt' : 'glitch') : 'blink', face);
    toast.classList.add('show');
    hideTimer = setTimeout(hide, 9000);
    schedule(50000 + Math.random() * 30000);
  }

  toast.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  toast.addEventListener('mouseleave', () => { if (toast.classList.contains('show')) hideTimer = setTimeout(hide, 4000); });
  toast.querySelector('.toast-close').addEventListener('click', hide);
  toast.querySelector('.toast-mute').addEventListener('click', () => {
    try { localStorage.setItem('cc-popups-off', '1'); } catch {}
    clearTimeout(nextTimer);
    hide();
  });

  schedule(20000);
}
startPopups();

// Achtergrondmuziek: rustige ambient-muziek die de browser zelf maakt (Web Audio).
// Geen bestaand nummer, dus geen auteursrecht. Staat standaard uit; de bezoeker zet hem aan met de knop.
const music = (() => {
  let ac, master, wet, timers = [], playing = false, chordIndex = 0;
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  // Rustige akkoorden: Cmaj7, Am7, Fmaj7, G6
  const chords = [[48, 55, 64, 71], [45, 52, 60, 67], [41, 48, 57, 64], [43, 50, 59, 64]];
  const melody = [72, 74, 76, 79, 81, 83, 84, 86, 88];

  function setup() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    master.connect(lp).connect(ac.destination);
    // Galm: zelfgemaakte impulsrespons van uitstervende ruis
    const len = ac.sampleRate * 4, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const verb = ac.createConvolver(); verb.buffer = ir;
    wet = ac.createGain(); wet.gain.value = 0.6;
    wet.connect(verb).connect(master);
  }

  function tone(note, when, { type = 'triangle', gain = 0.08, attack = 0.01, release = 2.5 } = {}) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = midi(note);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(gain, when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + attack + release);
    o.connect(g); g.connect(master); g.connect(wet);
    o.start(when); o.stop(when + attack + release + 0.1);
  }

  function chordLoop() {
    if (!playing) return;
    const t = ac.currentTime + 0.05;
    chords[chordIndex % chords.length].forEach((n, i) => tone(n, t + i * 0.08, { type: 'sine', gain: 0.045, attack: 2, release: 7 }));
    chordIndex++;
    timers.push(setTimeout(chordLoop, 8000));
  }

  function melodyLoop() {
    if (!playing) return;
    if (Math.random() < 0.7) {
      const chord = chords[(chordIndex + chords.length - 1) % chords.length].map(n => n % 12);
      const fits = melody.filter(n => chord.includes(n % 12) || Math.random() < 0.25);
      const n = fits[Math.floor(Math.random() * fits.length)];
      tone(n, ac.currentTime + 0.05, { gain: 0.07 });
      tone(n + 12, ac.currentTime + 0.05, { type: 'sine', gain: 0.015, release: 1.5 });
    }
    timers.push(setTimeout(melodyLoop, 1200 + Math.random() * 2600));
  }

  return {
    get playing() { return playing; },
    start() {
      if (playing) return;
      if (!ac) setup();
      ac.resume();
      playing = true;
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.linearRampToValueAtTime(0.35, ac.currentTime + 3);
      chordLoop(); timers.push(setTimeout(melodyLoop, 2500));
    },
    stop() {
      if (!playing) return;
      playing = false;
      timers.forEach(clearTimeout); timers = [];
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.setValueAtTime(master.gain.value, ac.currentTime);
      master.gain.linearRampToValueAtTime(0, ac.currentTime + 1.2);
      setTimeout(() => { if (!playing) ac.suspend(); }, 1400);
    }
  };
})();

(function musicButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'music-btn';
  btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = '<span class="bars" aria-hidden="true"><i></i><i></i><i></i></span><span class="music-label">Muziek aan</span>';
  document.body.appendChild(btn);
  const label = btn.querySelector('.music-label');
  const save = v => { try { localStorage.setItem('cc-music', v); } catch {} };
  const update = () => {
    btn.setAttribute('aria-pressed', String(music.playing));
    label.textContent = music.playing ? 'Muziek uit' : 'Muziek aan';
  };
  // Had de bezoeker de muziek aan staan? Dan start hij weer bij de eerste klik of toets (browsers vereisen dat).
  const stopWaiting = () => { removeEventListener('pointerdown', resume); removeEventListener('keydown', resume); };
  function resume(e) {
    if (e.target.closest && e.target.closest('.music-btn')) return;
    stopWaiting();
    music.start(); update();
  }
  btn.addEventListener('click', () => {
    stopWaiting();
    if (music.playing) { music.stop(); save('off'); } else { music.start(); save('on'); }
    update();
  });
  let wanted = false;
  try { wanted = localStorage.getItem('cc-music') === 'on'; } catch {}
  if (wanted) { addEventListener('pointerdown', resume); addEventListener('keydown', resume); }
})();

// Socials van Creator Corrupt zelf, onderaan elke pagina.
// Zet hier de volledige link (beginnend met https://). Een knop verschijnt pas als er een link staat.
const CC_SOCIALS = {
  instagram: 'https://www.instagram.com/creatorcorrupt',
  tiktok: '',     // bijvoorbeeld 'https://www.tiktok.com/@creatorcorrupt'
  youtube: ''     // bijvoorbeeld 'https://www.youtube.com/@creatorcorrupt'
};
(function socials() {
  const plek = document.getElementById('cc-socials');
  if (!plek) return;
  const namen = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' };
  const links = Object.keys(namen).filter(k => /^https:\/\/\S+$/i.test((CC_SOCIALS[k] || '').trim())).map(k => {
    const a = document.createElement('a');
    a.href = CC_SOCIALS[k].trim(); a.target = '_blank'; a.rel = 'noopener';
    a.textContent = namen[k];
    return a;
  });
  plek.replaceChildren(...links);
  plek.hidden = !links.length;
})();

// Socials-balk rechts die meescrolt (zelfde links als hierboven, op elke pagina behalve beheer)
(function zijSocials() {
  if (document.getElementById('adm-app')) return;
  const iconen = {
    instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.4" cy="6.6" r="1.3" fill="currentColor"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.6 3c.4 2.3 1.9 3.9 4.2 4.1v3.2c-1.5.1-2.9-.3-4.2-1.1v6.2c0 3.6-2.6 6.1-6 6.1a5.9 5.9 0 0 1-6-5.9c0-3.5 2.9-6.2 6.6-5.8v3.3c-1.8-.4-3.4.8-3.4 2.5 0 1.5 1.2 2.6 2.7 2.6 1.6 0 2.8-1.1 2.8-3.1V3h3.3z"/></svg>',
    youtube: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M22 8.2c-.2-1.6-1-2.7-2.6-2.9C17.3 5 12 5 12 5s-5.3 0-7.4.3C3 5.5 2.2 6.6 2 8.2 1.8 9.4 1.8 12 1.8 12s0 2.6.2 3.8c.2 1.6 1 2.7 2.6 2.9 2.1.3 7.4.3 7.4.3s5.3 0 7.4-.3c1.6-.2 2.4-1.3 2.6-2.9.2-1.2.2-3.8.2-3.8s0-2.6-.2-3.8zM10 15.2V8.8l5.4 3.2-5.4 3.2z"/></svg>'
  };
  const namen = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' };
  const links = Object.keys(namen).filter(k => /^https:\/\/\S+$/i.test((CC_SOCIALS[k] || '').trim()));
  if (!links.length) return;
  const balk = document.createElement('aside');
  balk.className = 'zij-socials';
  balk.setAttribute('aria-label', 'Creator Corrupt op social media');
  links.forEach(k => {
    const a = document.createElement('a');
    a.href = CC_SOCIALS[k].trim(); a.target = '_blank'; a.rel = 'noopener';
    a.setAttribute('aria-label', 'Creator Corrupt op ' + namen[k]); a.title = namen[k];
    a.innerHTML = iconen[k];
    balk.appendChild(a);
  });
  document.body.appendChild(balk);
})();
