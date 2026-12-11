// Creator Corrupt alerts - StreamElements Custom Widget
// Elke alert wordt blok voor blok opgebouwd uit pixelblokken (steen met ertsaders),
// krijgt een eigen effect per soort, en breekt aan het eind uit elkaar zoals bij het hakken.
// Soorten: follow, sub, resub, gift sub(s), raid, bits (cheer), donatie (tip). Alles in een wachtrij.

const CC_ICON = 'https://jadeheree.github.io/creator-corrupt/img/icon.png';
const cc = { pakket: 'deelnemer', duur: 8, volume: 50, geluid: '', toonBericht: 'ja', minBits: 1, minDonatie: 0 };
const ccQueue = [];
let ccBusy = false;

// ---------- Kleuren per pakket ----------
const CC_PAL = {
  deelnemer: { stone: ['#1a1226', '#20162f', '#251a37', '#2c1f42'], ore: ['#6b3fd1', '#8b4dff', '#cfa9ff'], accent: '#8b4dff', hi: '#cfa9ff', glow: '139,77,255' },
  organisatie: { stone: ['#1d160c', '#241b0f', '#2b2112', '#332717'], ore: ['#a8741f', '#d9a03a', '#ffe28c'], accent: '#d9a03a', hi: '#ffe28c', glow: '255,190,60' }
};
const ccPal = () => CC_PAL[String(cc.pakket).startsWith('org') ? 'organisatie' : 'deelnemer'];

// ---------- Hulpjes ----------
const ccRand = (a, b) => a + Math.random() * (b - a);
const ccPick = arr => arr[Math.floor(Math.random() * arr.length)];
function ccRoot() { return document.getElementById('cc-alerts'); }
// Volgende beeldje: normaal via requestAnimationFrame; met een timer als het venster verborgen is
function ccTick(cb) { if (document.hidden || window.ccUseTimer) setTimeout(() => cb(performance.now()), 16); else requestAnimationFrame(cb); }

function ccApply(f) {
  if (f) Object.keys(cc).forEach(k => { if (f[k] !== undefined && f[k] !== null && f[k] !== '') cc[k] = f[k]; });
  const org = String(cc.pakket).startsWith('org');
  ccRoot().classList.toggle('cc-organisatie', org);
  ccRoot().classList.toggle('cc-deelnemer', !org);
  ccTextures = null; // opnieuw maken in de juiste kleuren
}

// ---------- Bloktexturen (16 x 16, texels van 2 px) ----------
let ccTextures = null;
function ccMakeTextures() {
  const pal = ccPal(), list = [];
  const make = (oreAmount, edgeGlow) => {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const x = c.getContext('2d');
    for (let ty = 0; ty < 8; ty++) for (let tx = 0; tx < 8; tx++) {
      x.fillStyle = ccPick(pal.stone); x.fillRect(tx * 2, ty * 2, 2, 2);
    }
    // ertsadertjes
    for (let i = 0; i < oreAmount; i++) {
      const ox = Math.floor(ccRand(1, 6)), oy = Math.floor(ccRand(1, 6));
      x.fillStyle = ccPick(pal.ore);
      x.fillRect(ox * 2, oy * 2, 2, 2);
      if (Math.random() < .7) x.fillRect((ox + 1) * 2, oy * 2, 2, 2);
      if (Math.random() < .5) x.fillRect(ox * 2, (oy + 1) * 2, 2, 2);
    }
    // randjes: licht linksboven, donker rechtsonder
    x.fillStyle = edgeGlow ? pal.hi : 'rgba(255,255,255,.14)';
    if (edgeGlow) x.globalAlpha = .55;
    x.fillRect(0, 0, 16, 2); x.fillRect(0, 0, 2, 16);
    x.globalAlpha = 1;
    x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0, 14, 16, 2); x.fillRect(14, 0, 2, 16);
    return c;
  };
  for (let i = 0; i < 6; i++) list.push(make(0, false));          // gewone steen
  for (let i = 0; i < 4; i++) list.push(make(2, false));          // steen met erts
  const edge = []; for (let i = 0; i < 4; i++) edge.push(make(3, true)); // randblokken
  ccTextures = { inner: list, edge };
}

// Barst-patroon over een blok (stadium 1..3)
function ccCrack(x, px, py, stage) {
  x.strokeStyle = 'rgba(0,0,0,.75)'; x.lineWidth = 2; x.beginPath();
  x.moveTo(px + 8, py + 8); x.lineTo(px + 3, py + 4);
  if (stage > 1) { x.moveTo(px + 8, py + 8); x.lineTo(px + 14, py + 6); x.moveTo(px + 8, py + 8); x.lineTo(px + 6, py + 14); }
  if (stage > 2) { x.moveTo(px + 3, py + 4); x.lineTo(px + 1, py + 11); x.moveTo(px + 14, py + 6); x.lineTo(px + 12, py + 1); }
  x.stroke();
}

// ---------- Kleine pixeltekeningen voor effecten ----------
function ccDrawShape(x, p) {
  const s = p.size, pal = ccPal();
  x.save(); x.globalAlpha = Math.max(0, Math.min(1, p.life)); x.translate(Math.round(p.x), Math.round(p.y));
  switch (p.shape) {
    case 'block': x.drawImage(p.img, -8, -8); break;
    case 'sq': x.fillStyle = p.color; x.fillRect(-s / 2, -s / 2, s, s); break;
    case 'orb': // XP-bolletje
      x.shadowColor = pal.accent; x.shadowBlur = 12;
      x.fillStyle = pal.accent; x.fillRect(-6, -4, 12, 8); x.fillRect(-4, -6, 8, 12);
      x.fillStyle = pal.hi; x.fillRect(-2, -4, 4, 4);
      break;
    case 'gift': // cadeaublokje
      x.fillStyle = '#000'; x.fillRect(-12, -12, 24, 24);
      x.fillStyle = pal.accent; x.fillRect(-10, -10, 20, 20);
      x.fillStyle = pal.hi; x.fillRect(-2, -10, 4, 20); x.fillRect(-10, -2, 20, 4);
      x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(-10, -10, 20, 3);
      break;
    case 'shard': // amethist-scherf
      x.shadowColor = '#b06bff'; x.shadowBlur = 10;
      x.fillStyle = '#7d3fe0'; x.fillRect(-3, -12, 6, 24); x.fillRect(-6, -6, 12, 12);
      x.fillStyle = '#d6b4ff'; x.fillRect(-1, -10, 3, 10);
      break;
    case 'ingot': // goudstaafje
      x.fillStyle = '#000'; x.fillRect(-14, -7, 28, 14);
      x.fillStyle = '#c98d2a'; x.fillRect(-12, -5, 24, 10);
      x.fillStyle = '#ffe28c'; x.fillRect(-9, -5, 18, 4);
      x.fillStyle = '#8a5a14'; x.fillRect(-12, 3, 24, 2);
      break;
    case 'head': x.drawImage(p.img, -16, -16, 32, 32); break;
  }
  x.restore();
}

function ccHead() { // willekeurig pixelhoofdje (8 x 8)
  const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d');
  x.fillStyle = ccPick(['#c99a78', '#a8785a', '#e2b694', '#7a5238']); x.fillRect(0, 0, 8, 8);
  x.fillStyle = ccPick(['#3b2a1a', '#1d1d24', '#8a5a2a', '#5b2aa6', '#a33']); x.fillRect(0, 0, 8, 2); x.fillRect(0, 2, 1, 2); x.fillRect(7, 2, 1, 2);
  x.fillStyle = '#fff'; x.fillRect(1, 4, 2, 1); x.fillRect(5, 4, 2, 1);
  x.fillStyle = Math.random() < .3 ? '#c9a2ff' : '#3d5fb0'; x.fillRect(2, 4, 1, 1); x.fillRect(5, 4, 1, 1);
  x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(3, 6, 2, 1);
  return c;
}

// ---------- Teksten per soort ----------
// tag = groot label bovenop het paneel, kleur + icoon maken direct duidelijk wat voor alert het is
function ccTexts(a) {
  const n = a.amount;
  switch (a.type) {
    case 'follow': return { tag: 'Nieuwe volger', kleur: '#4f86d9', icoon: 'hart', line: ['is door het portaal gestapt.', ' Creator of corrupted?'] };
    case 'sub': return { tag: 'Nieuwe sub', kleur: '#8b4dff', icoon: 'ster', line: ['sluit zich aan bij de creators.'], xp: 1 };
    case 'resub': return { tag: `Sub verlengd · ${n} mnd`, kleur: '#c2478f', icoon: 'kroon', line: ['is al ', `${n} maanden`, ' trouw. Of toch niet?'], xp: Number(n) || 2 };
    case 'gift': return { tag: 'Cadeau-sub', kleur: '#e0506e', icoon: 'cadeau', line: ['geeft een sub aan ', a.recipient || 'iemand', '.'] };
    case 'giftbomb': return { tag: `${n} cadeau-subs`, kleur: '#ff7a2f', icoon: 'cadeau', line: ['gooit ', `${n} subs`, ' de chat in!'] };
    case 'raid': return { tag: `Raid · ${n} kijkers`, kleur: '#2fa866', icoon: 'zwaard', line: ['valt binnen met ', `${n} kijkers`, '. Wie zit erbij?'] };
    case 'cheer': return { tag: `${n} bits`, kleur: '#19a7b3', icoon: 'edelsteen', line: ['voedt de corruption met ', `${n} bits`, '.'] };
    case 'tip': return { tag: `Donatie · ${a.amountText || '€' + n}`, kleur: '#c98d2a', icoon: 'munt', line: ['doneert ', a.amountText || `€${n}`, '. Dankjewel!'] };
    default: return { tag: 'Alert', kleur: '#8b4dff', icoon: 'ster', line: [''] };
  }
}

// Pixelicoontjes (8 x 8): 1 = wit, 2 = donker accent
const CC_ICONS = {
  hart: ['........', '.11..11.', '11111111', '11111111', '11111111', '.111111.', '..1111..', '...11...'],
  ster: ['...11...', '...11...', '11111111', '.111111.', '..1111..', '.111111.', '.11..11.', '11....11'],
  kroon: ['........', '1..11..1', '11.11.11', '11111111', '11111111', '12112112', '11111111', '........'],
  cadeau: ['.1.22.1.', '..1221..', '11122111', '11122111', '22222222', '11122111', '11122111', '11122111'],
  zwaard: ['......11', '.....111', '....111.', '2..111..', '.2111...', '..22....', '.2.22...', '2.......'],
  edelsteen: ['..1111..', '.122221.', '11222211', '.111111.', '..1111..', '...11...', '........', '........'],
  munt: ['..1111..', '.112211.', '11211211', '11211211', '11211211', '11211211', '.112211.', '..1111..']
};
function ccIconCanvas(naam) {
  const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d');
  (CC_ICONS[naam] || CC_ICONS.ster).forEach((row, y) => [...row].forEach((ch, xx) => {
    if (ch === '1') { x.fillStyle = '#fff'; x.fillRect(xx, y, 1, 1); }
    if (ch === '2') { x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(xx, y, 1, 1); }
  }));
  return c;
}

// ---------- Wachtrij ----------
function ccEnqueue(a) { ccQueue.push(a); ccNext(); }
function ccNext() { if (ccBusy || !ccQueue.length) return; ccBusy = true; ccPlay(ccQueue.shift()); }

// ---------- Eén alert afspelen ----------
function ccPlay(a) {
  if (!ccTextures) ccMakeTextures();
  const pal = ccPal();
  const canvas = document.getElementById('cc-canvas'), x = canvas.getContext('2d');
  x.imageSmoothingEnabled = false;
  const layer = document.getElementById('cc-layer');
  const t = ccTexts(a);
  const hasMsg = !!(a.message && cc.toonBericht === 'ja');
  const D = Math.max(5, Number(cc.duur) || 8) * 1000;

  // Paneel van blokken
  const CELL = 16, COLS = 56, ROWS = hasMsg ? 15 : 12, ICON_COLS = 11;
  const PX = (1920 - COLS * CELL) / 2, PY = 96;
  const blocks = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const edge = r === 0 || c === 0 || r === ROWS - 1 || c === COLS - 1 || c === ICON_COLS;
    const tx = PX + c * CELL, ty = PY + r * CELL;
    blocks.push({
      tx, ty, y: ty - 900, h0: ccRand(320, 620), landed: false,
      delay: (ROWS - 1 - r) * 45 + ccRand(0, 220) + Math.abs(c - COLS / 2) * 3,
      img: edge ? ccPick(ccTextures.edge) : (c < ICON_COLS ? ccTextures.inner[Math.floor(ccRand(0, 3))] : ccPick(ccTextures.inner)),
      broken: false
    });
  }

  // Tekst en icoon
  const icon = new Image(); icon.src = CC_ICON; icon.className = 'cc-icon';
  icon.style.left = (PX + 22) + 'px'; icon.style.top = (PY + (ROWS * CELL - 132) / 2) + 'px'; icon.style.width = icon.style.height = '132px';
  const box = document.createElement('div'); box.className = 'cc-text';
  box.style.left = (PX + (ICON_COLS + 2) * CELL) + 'px'; box.style.top = PY + 'px'; box.style.height = (ROWS * CELL) + 'px';
  box.style.width = ((COLS - ICON_COLS - 4) * CELL) + 'px';
  // Groot soort-label bovenop het paneel
  const tag = document.createElement('div'); tag.className = 'cc-type';
  tag.style.setProperty('--type', t.kleur);
  tag.style.left = (PX + (ICON_COLS + 1) * CELL) + 'px'; tag.style.top = (PY - 54) + 'px';
  const tagIcon = ccIconCanvas(t.icoon); tagIcon.className = 'cc-type-icon';
  const tagText = document.createElement('span'); tagText.textContent = t.tag;
  tag.append(tagIcon, tagText);
  const name = document.createElement('h2'); name.className = 'cc-name'; name.textContent = a.name || 'Iemand'; name.dataset.text = name.textContent;
  const len = name.textContent.length; if (len > 12) name.style.fontSize = len > 22 ? '34px' : len > 17 ? '42px' : '50px';
  const line = document.createElement('p'); line.className = 'cc-line';
  t.line.forEach((part, i) => { if (i === 1) { const b = document.createElement('b'); b.textContent = part; line.appendChild(b); } else line.appendChild(document.createTextNode(part)); });
  box.append(name, line);
  let xpFill = null, xpLvl = null, xpTarget = 0, xpNow = 0;
  if (t.xp) {
    const xp = document.createElement('div'); xp.className = 'cc-xp';
    const bar = document.createElement('div'); bar.className = 'cc-xp-bar';
    xpFill = document.createElement('div'); xpFill.className = 'cc-xp-fill'; bar.appendChild(xpFill);
    xpLvl = document.createElement('span'); xpLvl.className = 'cc-xp-lvl'; xpLvl.textContent = 'LVL 0';
    xp.append(bar, xpLvl); box.appendChild(xp);
    xpTarget = t.xp;
  }
  if (hasMsg) { const m = document.createElement('p'); m.className = 'cc-msg'; m.textContent = a.message; box.appendChild(m); }
  layer.append(icon, box, tag);

  if (cc.geluid) { try { const au = new Audio(cc.geluid); au.volume = Math.min(1, Math.max(0, Number(cc.volume) / 100)); au.play().catch(() => {}); } catch (e) {} }

  // Effect-deeltjes
  const parts = [];
  const add = p => parts.push(Object.assign({ vx: 0, vy: 0, g: 0, life: 1, fade: 0, size: 8, shape: 'sq', color: pal.hi }, p));
  const top = PY, bottom = PY + ROWS * CELL, left = PX, right = PX + COLS * CELL;
  const iconCx = PX + 22 + 66, iconCy = PY + ROWS * CELL / 2;
  const n = Number(a.amount) || 1;
  let spawned = 0, raidSpawned = 0;
  const xpTarget2 = { x: PX + (ICON_COLS + 2) * CELL + 180, y: PY + ROWS * CELL - 46 };

  const start = performance.now();
  const BUILD = 1300, CRACK_AT = D - 1300, BREAK_AT = D - 750;
  let textShown = false, cracked = 0, brokeDone = false, finished = false, last = start;

  function frame(now) {
    const el = now - start;
    // dt: hoeveel "beeldjes van 60 fps" er voorbij zijn, zodat alles even snel loopt bij elke framerate
    const dt = Math.min(4, Math.max(0.25, (now - last) / 16.667)); last = now;
    const chance = p => Math.random() < 1 - Math.pow(1 - p, dt);
    x.clearRect(0, 0, 1920, 1080);

    // --- Effecten die tijdens de alert lopen ---
    if (el > 900 && el < BREAK_AT) {
      if (a.type === 'follow' && chance(.9)) { // portaal-ring rond het icoon
        const ang = ccRand(0, Math.PI * 2);
        add({ x: iconCx + Math.cos(ang) * 95, y: iconCy + Math.sin(ang) * 80, ang, rad: 95, spin: .06, shape: 'sq', size: ccPick([6, 8, 10]), color: ccPick([pal.accent, pal.hi, '#5b2aa6']), life: 1, fade: .012, portal: true });
      }
      if ((a.type === 'sub' || a.type === 'resub') && spawned < 14 + Math.min(xpTarget, 24) * 2 && chance(.35)) { // XP-bolletjes
        spawned++;
        add({ x: ccRand(left, right), y: bottom + ccRand(60, 160), shape: 'orb', homing: true, life: 1 });
      }
      if ((a.type === 'gift' || a.type === 'giftbomb') && spawned < (a.type === 'gift' ? 8 : Math.min(40, n * 2)) && chance(.3)) { // cadeautjes
        spawned++;
        add({ x: ccRand(left + 200, right - 100), y: top, vx: ccRand(-5, 5), vy: ccRand(-13, -8), g: .45, shape: 'gift', life: 1, fade: .004 });
      }
      if (a.type === 'raid' && raidSpawned < Math.min(36, Math.max(6, Math.round(n / 2))) && chance(.25)) { // marcherende hoofdjes
        raidSpawned++;
        add({ x: left - 40, y: bottom + 34, vx: ccRand(3.2, 4.6), shape: 'head', img: ccHead(), walk: ccRand(0, 6), life: 1 });
      }
      if (a.type === 'cheer' && spawned < Math.min(80, Math.max(20, Math.round(n / 10))) && chance(.6)) { // amethist-regen
        spawned++;
        add({ x: ccRand(left, right), y: -30, vy: ccRand(5, 9), g: .15, shape: 'shard', life: 1, burstAt: top - 6 });
      }
      if (a.type === 'tip' && spawned < Math.min(40, Math.max(10, Math.round(n * 3))) && chance(.4)) { // goudstaafjes
        spawned++;
        add({ x: ccRand(left + 30, right - 30), y: -30, vy: ccRand(2, 5), g: .5, shape: 'ingot', life: 1, landY: top - 8 - ccRand(0, 10) });
      }
    }

    // --- Blokken ---
    let allLanded = true;
    if (!brokeDone) {
      if (el >= BREAK_AT) { // uit elkaar spatten
        brokeDone = true;
        blocks.forEach(b => add({ x: b.tx + 8, y: b.ty + 8, vx: ccRand(-4, 4), vy: ccRand(-9, -2), g: .5, shape: 'block', img: b.img, life: 1, fade: .018 }));
        parts.forEach(p => { if (p.landY || p.shape === 'gift') { p.vy = ccRand(-8, -3); p.vx = ccRand(-4, 4); p.g = .5; p.landY = null; p.fade = .02; } });
        box.classList.remove('cc-show'); box.classList.add('cc-hide');
        icon.classList.remove('cc-show'); icon.classList.add('cc-hide'); tag.classList.remove('cc-show'); tag.classList.add('cc-hide');
      } else {
        for (const b of blocks) {
          if (el < b.delay) { allLanded = false; continue; }
          if (!b.landed) {
            const tt = el - b.delay; b.y = b.ty - b.h0 + 0.0042 * tt * tt;
            if (b.y >= b.ty) { b.y = b.ty; b.landed = true; if (Math.random() < .08) for (let i = 0; i < 2; i++) add({ x: b.tx + 8, y: b.ty, vx: ccRand(-2, 2), vy: ccRand(-3, -1), g: .3, size: 4, color: ccPick(pal.stone), fade: .04 }); }
            else allLanded = false;
          }
          x.drawImage(b.img, Math.round(b.tx), Math.round(b.y));
        }
        // barsten in drie stadia vlak voor het breken
        if (el >= CRACK_AT) {
          cracked = Math.min(3, 1 + Math.floor((el - CRACK_AT) / ((BREAK_AT - CRACK_AT) / 3)));
          for (const b of blocks) ccCrack(x, b.tx, b.ty, cracked);
        }
        // donkere laag achter de tekst, zodat die goed leesbaar is (komt zacht op na de opbouw)
        const shade = Math.min(1, Math.max(0, (el - 900) / 500));
        if (shade > 0) {
          x.fillStyle = `rgba(8,5,12,${0.62 * shade})`;
          x.fillRect(PX + (ICON_COLS + 1) * CELL, PY + CELL, (COLS - ICON_COLS - 2) * CELL, (ROWS - 2) * CELL);
          x.fillStyle = `rgba(8,5,12,${0.35 * shade})`;
          x.fillRect(PX + CELL, PY + CELL, (ICON_COLS - 1) * CELL, (ROWS - 2) * CELL);
        }
        // gloed rond het paneel
        if (allLanded) {
          x.save(); x.shadowColor = `rgba(${pal.glow},.6)`; x.shadowBlur = 40; x.strokeStyle = `rgba(${pal.glow},.5)`; x.lineWidth = 3;
          x.strokeRect(left - 2, top - 2, right - left + 4, bottom - top + 4); x.restore();
        }
      }
    }
    if (!textShown && el > BUILD) { textShown = true; box.classList.add('cc-show'); icon.classList.add('cc-show'); tag.classList.add('cc-show'); }

    // --- Deeltjes bijwerken en tekenen ---
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p.portal) { p.ang += p.spin * dt; p.rad *= Math.pow(.985, dt); p.x = iconCx + Math.cos(p.ang) * p.rad; p.y = iconCy + Math.sin(p.ang) * p.rad * .85; }
      else if (p.homing) {
        const dx = xpTarget2.x - p.x, dy = xpTarget2.y - p.y, d = Math.hypot(dx, dy);
        p.vx = (p.vx + dx / d * 1.4 * dt) * Math.pow(.9, dt); p.vy = (p.vy + dy / d * 1.4 * dt) * Math.pow(.9, dt); p.x += p.vx * 1.6 * dt; p.y += p.vy * 1.6 * dt;
        if (d < 20) { p.life = 0; xpNow = Math.min(xpTarget, xpNow + Math.max(1, xpTarget / 12)); }
      }
      else if (p.shape === 'head') { p.x += p.vx * dt; p.walk += .35 * dt; p.y = bottom + 34 - Math.abs(Math.sin(p.walk)) * 8; if (p.x > right + 60) p.life = 0; }
      else {
        p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.landY && p.y >= p.landY) { p.y = p.landY; p.vy = 0; p.vx = 0; p.g = 0; }
        if (p.burstAt && p.y >= p.burstAt && !brokeDone) { // scherf spat uiteen op het paneel
          for (let k = 0; k < 5; k++) add({ x: p.x, y: p.burstAt, vx: ccRand(-3, 3), vy: ccRand(-5, -1), g: .3, size: 5, color: ccPick(['#b06bff', '#d6b4ff', '#7d3fe0']), fade: .04 });
          p.life = 0;
        }
      }
      if (p.fade) p.life -= p.fade * dt;
      if (p.life <= 0 || p.y > 1200) { parts.splice(i, 1); continue; }
      ccDrawShape(x, p);
    }

    // XP-balk bijwerken
    if (xpFill) {
      const frac = xpTarget ? xpNow / xpTarget : 0;
      xpFill.style.width = `calc(${Math.round(frac * 100)}% - 4px)`;
      xpLvl.textContent = 'LVL ' + Math.round(xpNow);
    }

    if (brokeDone && parts.length === 0) {
      if (!finished) { finished = true; x.clearRect(0, 0, 1920, 1080); icon.remove(); box.remove(); tag.remove(); ccBusy = false; setTimeout(ccNext, 350); }
      return;
    }
    ccTick(frame);
  }
  ccTick(frame);
}

// ---------- StreamElements ----------
window.addEventListener('onWidgetLoad', obj => { ccApply(obj.detail && obj.detail.fieldData); });

window.addEventListener('onEventReceived', obj => {
  const d = obj.detail || {};
  const l = d.listener, e = d.event || {};
  if (!l || !e) return;
  if (l === 'follower-latest') ccEnqueue({ type: 'follow', name: e.name });
  else if (l === 'subscriber-latest') {
    if (e.isCommunityGift) return; // losse subs uit een gift-bom niet apart tonen
    if (e.bulkGifted) ccEnqueue({ type: 'giftbomb', name: e.sender || e.name, amount: e.amount });
    else if (e.gifted) ccEnqueue({ type: 'gift', name: e.sender || 'Iemand', recipient: e.name });
    else if (Number(e.amount) > 1) ccEnqueue({ type: 'resub', name: e.name, amount: e.amount, message: e.message });
    else ccEnqueue({ type: 'sub', name: e.name, message: e.message });
  }
  else if (l === 'raid-latest') ccEnqueue({ type: 'raid', name: e.name, amount: e.amount });
  else if (l === 'cheer-latest') { if (Number(e.amount) >= Number(cc.minBits)) ccEnqueue({ type: 'cheer', name: e.name, amount: e.amount, message: e.message }); }
  else if (l === 'tip-latest') {
    if (Number(e.amount) < Number(cc.minDonatie)) return;
    const amountText = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: e.currency || 'EUR' }).format(Number(e.amount) || 0);
    ccEnqueue({ type: 'tip', name: e.name, amount: e.amount, amountText, message: e.message });
  }
});
