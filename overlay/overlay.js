// Creator Corrupt stream-overlays: achtergrond, gaten voor camera/game, namen en aftelklok.
// Instellingen gaan via de link, bv. cam1.html?naam=bintje__  of  intro.html?min=5
(function () {
  const W = 1920, H = 1080, CELL = 8;
  const params = new URLSearchParams(location.search);
  const get = (k, d = '') => (params.get(k) || d).trim();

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

  // Perkament-textuur voor de naambordjes
  (function parchment() {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const x = c.getContext('2d'), r = rng('parchment');
    const cols = ['#e8d4a2', '#dfc890', '#efdfb4', '#d2b97c', '#e4cd97'];
    for (let i = 0; i < 256; i++) { x.fillStyle = cols[Math.floor(Math.pow(r(), 1.6) * cols.length)]; x.fillRect(i % 16, i >> 4, 1, 1); }
    document.documentElement.style.setProperty('--tex-parchment', `url(${c.toDataURL()})`);
  })();

  // Pakket: ?pakket=organisatie geeft de gouden organisatie-stijl, anders de paarse deelnemers-stijl
  const ORG = get('pakket').toLowerCase().startsWith('org');
  document.body.classList.add(ORG ? 'pakket-org' : 'pakket-deelnemer');
  document.querySelectorAll('[data-rol]').forEach(el => { el.textContent = ORG ? 'Organisatie' : 'Deelnemer'; });
  document.querySelectorAll('[data-tag]').forEach(el => { if (ORG) el.textContent = 'ORGANISATIE'; });
  if (ORG) {
    // Gouden tab boven elk camerakader en "Organisatie" in het logo
    document.querySelectorAll('.frame').forEach(f => {
      const tab = document.createElement('div');
      tab.className = 'org-tab';
      tab.textContent = 'Organisatie';
      tab.style.left = f.style.left;
      tab.style.top = `calc(${f.style.top} - 52px)`;
      f.after(tab);
    });
    document.querySelectorAll('.badge').forEach(b => {
      const s = document.createElement('span'); s.className = 'badge-org'; s.textContent = 'Organisatie'; b.appendChild(s);
    });
  }

  // Gaten (camera/game) in pixels
  const holes = [...document.querySelectorAll('.hole')].map(el => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const inHole = (px, py, pad = 0) => holes.some(h => px >= h.x - pad && px < h.x + h.w + pad && py >= h.y - pad && py < h.y + h.h + pad);

  // Achtergrond: pixelgrot zoals op de site. data-bg="none" op <body> = geen achtergrond (game-overlay)
  const cave = document.getElementById('cave');
  if (cave && document.body.dataset.bg !== 'none') {
    cave.width = W; cave.height = H;
    const x = cave.getContext('2d'), r = rng('overlay-cave');
    const cw = W / CELL, ch = H / CELL;
    const edge = cx => Math.min(1, Math.abs(cx - cw / 2) / (cw / 2) * 1.5);
    const stone = ['#09070d', '#0b0810', '#0d0a13', '#100c17', '#130e1c'];
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      x.fillStyle = stone[Math.floor(Math.pow(r(), 2) * stone.length)];
      x.fillRect(cx * CELL, cy * CELL, CELL, CELL);
    }
    // rode ranken langs de randen
    const red = ['#2a0810', '#370b16', '#47101d', '#5c1526'];
    const vine = (cx, cy, len, depth) => {
      for (let i = 0; i < len && cy < ch; i++) {
        x.globalAlpha = 0.05 + 0.4 * Math.pow(edge(cx), 1.8);
        x.fillStyle = red[Math.floor(r() * red.length)];
        x.fillRect(Math.round(cx) * CELL, Math.round(cy) * CELL, CELL, CELL);
        cy += r() < 0.8 ? 1 : 0;
        cx += r() < 0.3 ? -1 : r() < 0.43 ? 1 : 0;
        if (depth < 2 && r() < 0.025) vine(cx, cy, len * 0.45, depth + 1);
      }
    };
    for (let i = 0; i < 12; i++) vine(r() < 0.5 ? r() * cw * 0.22 : cw - r() * cw * 0.22, r() * ch * 0.15, ch * (0.3 + r() * 0.4), 0);
    x.globalAlpha = 1;
    // paarse bliksem vanuit de onderhoeken
    const bolt = (cx, cy, dx, steps) => {
      const pts = [];
      for (let i = 0; i < steps; i++) {
        pts.push([cx, cy]);
        if (r() < 0.55) cy -= 1;
        cx += r() < 0.7 ? dx : -dx;
        if (r() < 0.04 && steps > 16) bolt(cx, cy, r() < .5 ? dx : -dx, Math.round(steps * 0.35));
      }
      x.shadowColor = '#8f4dff'; x.shadowBlur = 10;
      x.fillStyle = 'rgba(123,63,208,.18)';
      pts.forEach(([px, py]) => x.fillRect(px * CELL, (py - 1) * CELL, CELL, CELL * 3));
      x.shadowBlur = 0;
      x.fillStyle = '#9f72f0';
      pts.forEach(([px, py]) => x.fillRect(px * CELL, py * CELL, CELL, CELL));
    };
    bolt(0, Math.round(ch * 0.92), 1, Math.round(cw * 0.24));
    bolt(cw - 1, Math.round(ch * 0.86), -1, Math.round(cw * 0.28));
    // glinsteringen
    for (let i = 0; i < 70; i++) {
      x.globalAlpha = 0.3 + 0.7 * r();
      x.fillStyle = r() < 0.5 ? '#9a5cf0' : '#c9a2ff';
      x.fillRect(Math.floor(r() * cw) * CELL, Math.floor(r() * ch) * CELL, CELL, CELL);
    }
    x.globalAlpha = 1;
    // paarse gloed in het midden bovenaan
    const g = x.createRadialGradient(W / 2, 260, 20, W / 2, 260, 900);
    const glow = ORG ? '217,160,58' : '139,77,255';
    g.addColorStop(0, `rgba(${glow},.28)`); g.addColorStop(1, `rgba(${glow},0)`);
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // donkere laag voor een rustiger, professioneler beeld (zwaarder aan de randen)
    const v = x.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 1150);
    v.addColorStop(0, 'rgba(7,5,11,.25)'); v.addColorStop(1, 'rgba(7,5,11,.7)');
    x.fillStyle = v; x.fillRect(0, 0, W, H);
    // gaten uitknippen: hier is helemaal geen achtergrond, alleen je camera of game
    holes.forEach(h => x.clearRect(h.x, h.y, h.w, h.h));
  }

  // Zwevende paarse deeltjes (niet in de gaten)
  const sparks = document.getElementById('sparks');
  if (sparks && document.body.dataset.sparks !== 'none') {
    sparks.width = W; sparks.height = H;
    const x = sparks.getContext('2d');
    const parts = Array.from({ length: 36 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 0.2 + Math.random() * 0.35, p: Math.random() * 6.28 }));
    const frame = t => {
      x.clearRect(0, 0, W, H);
      for (const s of parts) {
        s.y -= s.v; s.x += Math.sin(t / 1800 + s.p) * 0.15;
        if (s.y < -10) { s.y = H + 10; s.x = Math.random() * W; }
        if (inHole(s.x, s.y, 12)) continue;
        x.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t / 900 + s.p));
        x.fillStyle = '#c9a2ff';
        x.fillRect(Math.round(s.x / CELL) * CELL, Math.round(s.y / CELL) * CELL, CELL, CELL);
      }
      x.globalAlpha = 1;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // Voorbeeldstand (?voorbeeld): laat zien waar camera en game komen, zonder OBS
  if (params.has('voorbeeld')) {
    document.documentElement.style.background = '#1d3b2c repeating-linear-gradient(45deg,#24543c 0 28px,#1d4631 28px 56px)';
    document.querySelectorAll('.hole').forEach(h => {
      const label = document.createElement('div');
      label.textContent = h.dataset.label || 'CAMERA';
      label.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;font:900 48px Archivo,sans-serif;letter-spacing:.08em;color:rgba(255,255,255,.55)';
      h.appendChild(label);
    });
    if (document.body.dataset.bg === 'none') {
      const g = document.createElement('div');
      g.textContent = 'GAME';
      g.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:300px;display:grid;place-items:center;font:900 72px Archivo,sans-serif;letter-spacing:.1em;color:rgba(255,255,255,.4);z-index:0';
      document.body.prepend(g);
    }
  }

  // Namen op de naamlabels: ?naam= / ?naam1= / ?naam2=
  // Zonder naam: bij organisatie bintje__ / Jadeheree, bij deelnemers "Jouw naam"
  document.querySelectorAll('[data-name]').forEach(el => {
    const v = get(el.dataset.name);
    if (v) el.textContent = v;
    else if (!ORG) el.textContent = el.dataset.name === 'naam2' ? 'Naam' : 'Jouw naam';
  });
  // Twitch-link van de deelnemer op de outro
  document.querySelectorAll('[data-twitch]').forEach(el => {
    const v = get('naam').replace(/[^A-Za-z0-9_]/g, '');
    el.textContent = v ? `twitch.tv/${v.toLowerCase()}` : 'twitch.tv/jouwnaam';
  });

  // Dag-teller: ?dag=4  (uit 21)
  const dag = get('dag');
  document.querySelectorAll('[data-dag]').forEach(el => {
    if (/^\d{1,2}$/.test(dag)) { el.textContent = `Dag ${dag} / 21`; el.hidden = false; }
  });

  // Aftelklok: ?min=5  (zonder min: puntjes)
  const cd = document.querySelector('[data-countdown]');
  if (cd) {
    const min = parseFloat(get('min'));
    if (min > 0) {
      const end = Date.now() + min * 60000;
      const tick = () => {
        const left = Math.max(0, Math.round((end - Date.now()) / 1000));
        cd.textContent = left > 0 ? `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}` : 'We gaan live!';
        if (left > 0) setTimeout(tick, 250);
      };
      tick();
    } else {
      cd.innerHTML = '<span class="dots"><span>.</span><span>.</span><span>.</span></span>';
    }
  }

  // Wisselende teksten in de onderbalk
  const ticker = document.querySelector('[data-ticker]');
  if (ticker) {
    const lines = [
      '15 van de 60 creators beginnen in het geheim als corrupted.',
      'Niemand weet wat je bent. Je kijkers niet, je team niet.',
      'Elke week is er een special event.',
      'Om de drie dagen wordt er gestemd.',
      "Chat typt 'sus'. Chat weet het ook niet.",
      'Corrupted? Ik? Ik heb gewoon slechte wifi.',
      'Hou je eigen logboek bij op de website!'
    ];
    let i = 0;
    ticker.textContent = lines[0];
    setInterval(() => {
      ticker.classList.add('out');
      setTimeout(() => { i = (i + 1) % lines.length; ticker.textContent = lines[i]; ticker.classList.remove('out'); }, 500);
    }, 7000);
  }
})();
