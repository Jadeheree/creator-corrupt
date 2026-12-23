// Logboek "Wie is corrupt": een boek met één pagina per dag van het event.
// Op elke pagina zet je de hoofdjes van je verdachten, met een notitie waarom.
// Met deelnemers: inloggen met Twitch en bewaren in Supabase (supabase-onderdeel7.sql), alleen voor jezelf.
// Zolang de deelnemers niet bekend zijn: een voorbeeld met genummerde hoofdjes, bewaard in de browser.
(function logboek() {
  const boek = document.getElementById('lb-boek');
  if (!boek) return;

  const DAGEN = 22, PER_PAGINA = 60, MAX_TEKST = 500;
  const cfg = window.CC_CONFIG || {};
  const $ = id => document.getElementById(id);
  const msg = $('lb-msg');
  const zeg = (tekst, fout) => { msg.textContent = tekst; msg.classList.toggle('error', !!fout); msg.hidden = !tekst; };

  // Deelnemers (zelfde sleutel als de oude tierlist)
  const echt = Array.isArray(window.DEELNEMERS) ? window.DEELNEMERS.filter(d => d && d.naam) : [];
  const demo = echt.length === 0;
  const sleutelVan = d => String(d.id || d.minecraft || d.naam).trim().toLowerCase().slice(0, 60);
  const mensen = demo
    ? Array.from({ length: 60 }, (_, i) => ({ key: 'demo-' + (i + 1), naam: 'Deelnemer ' + (i + 1), demo: true }))
    : echt.map(d => ({ key: sleutelVan(d), naam: d.naam, minecraft: (d.minecraft || '').trim(), skin: skinVan(d) }));
  const perSleutel = Object.fromEntries(mensen.map(p => [p.key, p]));
  if (demo) $('lb-demo').hidden = false;

  // Hoofdje: eigen skin-PNG, anders Minecraft-naam, anders een gegenereerd hoofdje
  function hoofdje(p) {
    const plek = document.createElement('span');
    plek.className = 'lb-hoofd';
    plek.setAttribute('aria-hidden', 'true');
    if (!p) { plek.textContent = '?'; return plek; }
    if (p.demo) { plek.appendChild(pixelHead(p.key)); plek.dataset.nr = p.key.slice(5); return plek; }
    if (p.skin) {
      const tijdelijk = pixelHead(p.naam); plek.appendChild(tijdelijk);
      skinHead(p.skin).then(face => { if (face) tijdelijk.replaceWith(headCanvas(face, 8)); });
    } else if (/^[A-Za-z0-9_]{3,16}$/.test(p.minecraft)) {
      const img = new Image(); img.alt = ''; img.src = `https://mc-heads.net/avatar/${p.minecraft}/48`;
      img.onerror = () => img.replaceWith(pixelHead(p.naam));
      plek.appendChild(img);
    } else plek.appendChild(pixelHead(p.naam));
    return plek;
  }

  // Startdatum uit config.js: alleen om het boek op de dag van vandaag te openen
  const start = /^\d{4}-\d{2}-\d{2}$/.test(cfg.eventStart || '') ? new Date(cfg.eventStart + 'T12:00:00') : null;
  const vandaag = () => {
    if (!start) return 1;
    const n = Math.floor((Date.now() - start.getTime() + 12 * 3600e3) / 86400e3) + 1;
    return Math.min(Math.max(n, 1), DAGEN);
  };

  // ---------- opslag: Supabase of (voorbeeld) de browser ----------
  let db = null, sessie = null;
  let notities = {};   // { dag: [{ deelnemer, notitie }] }
  const DEMO_KEY = 'cc-logboek-demo';

  const opslag = demo ? {
    async laden() { try { notities = JSON.parse(localStorage.getItem(DEMO_KEY)) || {}; } catch { notities = {}; } },
    bewaar() { try { localStorage.setItem(DEMO_KEY, JSON.stringify(notities)); } catch {} return { error: null }; },
    async toevoegen() { return this.bewaar(); },
    async wijzigen() { return this.bewaar(); },
    async wissen() { return this.bewaar(); }
  } : {
    async laden() {
      notities = {};
      const { data, error } = await db.from('logboek').select('dag, deelnemer, notitie, rol, aangemaakt_op').order('aangemaakt_op');
      if (error) { zeg('Je logboek laden lukte niet. Probeer het later opnieuw.', true); return; }
      (data || []).forEach(r => (notities[r.dag] = notities[r.dag] || []).push({ deelnemer: r.deelnemer, notitie: r.notitie, rol: r.rol || 'verdacht' }));
    },
    toevoegen: (dag, deelnemer) => db.from('logboek').insert({ dag, deelnemer, notitie: '' }),
    wijzigen: (dag, deelnemer, velden) => db.from('logboek').update(velden).eq('dag', dag).eq('deelnemer', deelnemer),
    wissen: (dag, deelnemer) => db.from('logboek').delete().eq('dag', dag).eq('deelnemer', deelnemer)
  };

  // ---------- het boek ----------
  const breed = matchMedia('(min-width: 900px)');
  let pagina = vandaag();            // dag op de linker (of enige) pagina
  const eerste = dag => breed.matches ? dag - ((dag - 1) % 2) : dag;

  const rustig = matchMedia('(prefers-reduced-motion: reduce)');
  function teken(richting) {
    pagina = eerste(pagina);
    const dagen = breed.matches ? [pagina, pagina + 1].filter(d => d <= DAGEN) : [pagina];
    const spread = $('lb-spread');
    const oud = [...spread.querySelectorAll(':scope > .lb-pagina')].map(p => p.cloneNode(true));
    spread.replaceChildren(...dagen.map(paginaVan));
    if (richting && !rustig.matches && oud.length) omslaan(spread, oud, richting);
    $('lb-vorige').disabled = pagina <= 1;
    $('lb-volgende').disabled = pagina + dagen.length > DAGEN;
    $('lb-dagkeuze').value = String(pagina);
  }

  // Omslaan zoals een echt boek: het blad draait om de rug in het midden.
  // Vooruit gaat de rechterpagina naar links, met op de achterkant de nieuwe linkerpagina; terug precies andersom.
  function omslaan(spread, oud, richting) {
    const nieuw = [...spread.children];
    const sv = spread.getBoundingClientRect();
    const plaats = (e, op) => { const r = op.getBoundingClientRect(); Object.assign(e.style, { left: r.left - sv.left + 'px', top: r.top - sv.top + 'px', width: r.width + 'px', height: r.height + 'px' }); };
    const vak = (cls, pag) => { const d = document.createElement('div'); d.className = cls; d.inert = true; d.setAttribute('aria-hidden', 'true'); if (pag) d.append(pag); return d; };
    const vooruit = richting > 0;
    const twee = nieuw.length > 1 && oud.length > 1;
    const blad = vak('lb-blad');
    let dek = null;
    if (twee) {
      // het blad ligt eerst op de oude pagina en valt aan de andere kant neer
      blad.classList.add(vooruit ? 'lb-blad-v' : 'lb-blad-t');
      blad.append(vak('lb-blad-voor', oud[vooruit ? 1 : 0]), vak('lb-blad-achter', nieuw[vooruit ? 0 : 1].cloneNode(true)));
      dek = vak('lb-dek', oud[vooruit ? 0 : 1]);
      plaats(dek, nieuw[vooruit ? 0 : 1]);
      plaats(blad, nieuw[vooruit ? 1 : 0]);
    } else if (vooruit) {
      // één pagina (telefoon): de oude pagina draait weg naar links
      blad.classList.add('lb-blad-v');
      blad.append(vak('lb-blad-voor', oud[0]));
      plaats(blad, nieuw[0]);
    } else {
      // terug: de vorige pagina komt van links terug over de oude heen
      blad.classList.add('lb-blad-in');
      blad.append(vak('lb-blad-voor', nieuw[0].cloneNode(true)));
      dek = vak('lb-dek', oud[0]);
      plaats(dek, nieuw[0]);
      plaats(blad, nieuw[0]);
    }
    if (dek) spread.append(dek);
    spread.append(blad);
    const klaar = () => { blad.remove(); if (dek) dek.remove(); };
    blad.addEventListener('animationend', e => { if (e.target === blad) klaar(); });
    setTimeout(klaar, 1200);
  }

  function paginaVan(dag) {
    const blad = document.createElement('section');
    blad.className = 'lb-pagina';
    blad.setAttribute('aria-label', 'Dag ' + dag);

    const kop = document.createElement('header');
    kop.className = 'lb-kop';
    const titel = document.createElement('h3'); titel.textContent = 'Dag ' + dag;
    kop.appendChild(titel);
    const nr = document.createElement('span'); nr.className = 'lb-paginanr'; nr.textContent = `Pagina ${dag} van ${DAGEN}`;
    kop.appendChild(nr);

    // Een pagina is te lezen, of (na Bewerken) aan te passen tot je op Opslaan klikt
    const bewerk = bewerkDagen.has(dag);
    blad.classList.toggle('lb-bewerk', bewerk);
    bewaarders.set(dag, new Set());

    const lijst = document.createElement('ol');
    lijst.className = 'lb-items';
    const items = notities[dag] || [];
    // in de leesstand staan verdacht bovenaan, dan veilig
    const opRol = bewerk ? items : [...items].sort((a, b) => ROL_VOLGORDE.indexOf(rolVan(a)) - ROL_VOLGORDE.indexOf(rolVan(b)));
    opRol.forEach(it => lijst.appendChild(bewerk ? itemVan(dag, it) : leesItem(it)));

    const leeg = document.createElement('p');
    leeg.className = 'lb-leeg';
    leeg.textContent = bewerk ? 'Nog niemand op deze pagina. Voeg hieronder iemand toe.' : 'Nog niemand op deze pagina.';
    leeg.hidden = items.length > 0;

    const plus = document.createElement('button');
    plus.type = 'button'; plus.className = 'lb-plus';
    plus.textContent = '+ Persoon toevoegen';
    plus.disabled = items.length >= PER_PAGINA;
    if (plus.disabled) plus.textContent = 'Pagina vol (' + PER_PAGINA + ' personen)';
    plus.onclick = () => kiezer(dag);

    const knoppen = document.createElement('div');
    knoppen.className = 'lb-knoppen';
    if (bewerk) {
      const op = document.createElement('button');
      op.type = 'button'; op.className = 'lb-plus lb-opslaan';
      op.textContent = 'Opslaan';
      op.onclick = async () => {
        op.disabled = true; op.textContent = 'Opslaan…';
        const goed = await Promise.all([...bewaarders.get(dag)].map(f => f()));
        if (goed.includes(false)) { op.disabled = false; op.textContent = 'Opslaan'; zeg(`Dag ${dag} opslaan lukte niet helemaal. Probeer het opnieuw.`, true); return; }
        bewerkDagen.delete(dag);
        zeg(`Dag ${dag} is opgeslagen.`);
        teken();
      };
      knoppen.append(plus, op);
    } else {
      const bw = document.createElement('button');
      bw.type = 'button'; bw.className = 'lb-plus lb-bewerken';
      bw.textContent = '✎ Bewerken';
      bw.setAttribute('aria-label', 'Dag ' + dag + ' bewerken');
      bw.onclick = () => {
        bewerkDagen.add(dag); zeg(''); teken();
        const eerst = $('lb-spread').querySelector(`[aria-label="Dag ${dag}"] .lb-notitie`);
        if (eerst) eerst.focus();
      };
      knoppen.append(bw);
    }

    blad.append(kop, leeg, lijst, knoppen);

    return blad;
  }


  const bewerkDagen = new Set(), bewaarders = new Map();

  // Rollen: wat denk jij van deze persoon?
  // Wie echt corrupted is, duid je aan in Discord (detective-kanaal); in het logboek alleen verdacht of veilig
  const ROLLEN = { verdacht: ['?', 'Verdacht'], veilig: ['✔', 'Veilig'] };
  const ROL_VOLGORDE = ['verdacht', 'veilig'];
  const rolVan = it => ROLLEN[it.rol] ? it.rol : 'verdacht';
  function rolLabel(rol) {
    const s = document.createElement('span');
    s.className = 'lb-rol lb-rol-' + rol;
    s.textContent = ROLLEN[rol][0] + ' ' + ROLLEN[rol][1];
    return s;
  }

  // Leesstand: hoofdje, naam en je notitie als tekst
  function leesItem(it) {
    const p = perSleutel[it.deelnemer];
    const li = document.createElement('li');
    li.className = 'lb-item lb-lees lb-is-' + rolVan(it);
    const rechts = document.createElement('div');
    rechts.className = 'lb-rechts';
    const naam = document.createElement('strong');
    naam.className = 'lb-naam';
    naam.textContent = p ? p.naam : 'Onbekende deelnemer';
    const tekst = document.createElement('p');
    tekst.className = 'lb-tekst' + (it.notitie ? '' : ' leeg');
    tekst.textContent = it.notitie || 'Nog geen notitie.';
    const regel = document.createElement('div');
    regel.className = 'lb-regel';
    regel.append(naam, rolLabel(rolVan(it)));
    rechts.append(regel, tekst);
    li.append(hoofdje(p), rechts);
    return li;
  }

  function itemVan(dag, it) {
    const p = perSleutel[it.deelnemer];
    const li = document.createElement('li');
    li.className = 'lb-item lb-is-' + rolVan(it);
    const naam = document.createElement('strong');
    naam.className = 'lb-naam';
    naam.textContent = p ? p.naam : 'Onbekende deelnemer';
    const weg = document.createElement('button');
    weg.type = 'button'; weg.className = 'lb-weg';
    weg.setAttribute('aria-label', (p ? p.naam : 'Deze persoon') + ' weghalen van dag ' + dag);
    weg.textContent = '×';
    weg.onclick = async () => {
      if (it.notitie && !confirm(`${naam.textContent} en je notitie weghalen van dag ${dag}?`)) return;
      notities[dag] = (notities[dag] || []).filter(x => x !== it);
      const { error } = await opslag.wissen(dag, it.deelnemer);
      if (error) { zeg('Weghalen lukte niet. Probeer het opnieuw.', true); await opslag.laden(); }
      teken();
    };

    const tekst = document.createElement('textarea');
    tekst.className = 'lb-notitie';
    tekst.rows = 2; tekst.maxLength = MAX_TEKST;
    tekst.placeholder = 'Waarom denk je dit? Wat zag je?';
    tekst.value = it.notitie || '';
    tekst.setAttribute('aria-label', 'Notitie over ' + naam.textContent + ' op dag ' + dag);
    const status = document.createElement('span');
    status.className = 'lb-status';
    let timer = null, laatst = tekst.value;
    const bewaar = async () => {
      clearTimeout(timer);
      if (tekst.value === laatst) return true;
      const waarde = tekst.value; laatst = waarde; it.notitie = waarde;
      status.textContent = 'Opslaan…';
      const { error } = await opslag.wijzigen(dag, it.deelnemer, { notitie: waarde });
      status.textContent = error ? 'Niet opgeslagen' : 'Opgeslagen';
      status.classList.toggle('fout', !!error);
      if (error) laatst = null;
      return !error;
    };
    bewaarders.get(dag).add(bewaar);
    tekst.addEventListener('input', () => { status.textContent = ''; clearTimeout(timer); timer = setTimeout(bewaar, 900); });
    tekst.addEventListener('blur', bewaar);

    const rechts = document.createElement('div');
    rechts.className = 'lb-rechts';
    const regel = document.createElement('div');
    regel.className = 'lb-regel';
    regel.append(naam, status, weg);
    // Rol kiezen: verdacht of veilig (wordt meteen bewaard)
    const rollen = document.createElement('div');
    rollen.className = 'lb-rollen';
    rollen.setAttribute('role', 'radiogroup');
    rollen.setAttribute('aria-label', 'Rol van ' + naam.textContent);
    ROL_VOLGORDE.slice().reverse().forEach(rol => {
      const k = document.createElement('button');
      k.type = 'button'; k.className = 'lb-rolknop lb-rol-' + rol;
      k.setAttribute('role', 'radio');
      k.setAttribute('aria-checked', String(rolVan(it) === rol));
      k.textContent = ROLLEN[rol][0] + ' ' + ROLLEN[rol][1];
      k.onclick = async () => {
        if (rolVan(it) === rol) return;
        const was = rolVan(it);
        it.rol = rol;
        rollen.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b === k)));
        li.className = 'lb-item lb-is-' + rol;
        status.textContent = 'Opslaan…'; status.classList.remove('fout');
        const { error } = await opslag.wijzigen(dag, it.deelnemer, { rol });
        if (error) {
          it.rol = was; li.className = 'lb-item lb-is-' + was;
          rollen.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.classList.contains('lb-rol-' + was))));
          status.textContent = 'Niet opgeslagen'; status.classList.add('fout'); return;
        }
        status.textContent = 'Opgeslagen';
      };
      rollen.appendChild(k);
    });

    rechts.append(regel, rollen, tekst);
    li.append(hoofdje(p), rechts);
    return li;
  }

  // Persoon kiezen
  const dialoog = $('lb-kies');
  let kiesDag = 1;
  function kiezer(dag) {
    kiesDag = dag;
    $('lb-kies-dag').textContent = 'dag ' + dag;
    $('lb-zoek').value = '';
    vulKiezer();
    dialoog.showModal();
    $('lb-zoek').focus();
  }
  function vulKiezer() {
    const q = $('lb-zoek').value.trim().toLowerCase();
    const al = new Set((notities[kiesDag] || []).map(x => x.deelnemer));
    const lijst = mensen.filter(p => !q || p.naam.toLowerCase().includes(q) || (p.minecraft || '').toLowerCase().includes(q));
    $('lb-kies-grid').replaceChildren(...lijst.map(p => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'lb-kies-knop';
      b.disabled = al.has(p.key);
      const n = document.createElement('span'); n.textContent = p.naam;
      b.append(hoofdje(p), n);
      if (b.disabled) b.title = 'Staat al op deze pagina';
      b.onclick = () => voegToe(kiesDag, p);
      li.appendChild(b);
      return li;
    }));
  }
  $('lb-zoek').addEventListener('input', vulKiezer);

  async function voegToe(dag, p) {
    const items = notities[dag] = notities[dag] || [];
    if (items.some(x => x.deelnemer === p.key)) { zeg(`${p.naam} staat al op dag ${dag}.`); return; }
    if (items.length >= PER_PAGINA) { zeg(`Dag ${dag} is vol.`, true); return; }
    const it = { deelnemer: p.key, notitie: '', rol: 'verdacht' };
    items.push(it);
    dialoog.close();
    const { error } = await opslag.toevoegen(dag, p.key);
    if (error) {
      zeg((error.message || '').includes('pagina_vol') ? 'Deze pagina is vol.' : 'Toevoegen lukte niet. Probeer het opnieuw.', true);
      await opslag.laden();
    } else zeg('');
    teken();
    // meteen typen in de nieuwe notitie
    const velden = [...$('lb-spread').querySelectorAll(`[aria-label="Dag ${dag}"] .lb-notitie`)];
    if (velden.length) velden[velden.length - 1].focus();
  }

  // Bladeren
  const dagkeuze = $('lb-dagkeuze');
  for (let d = 1; d <= DAGEN; d++) { const o = document.createElement('option'); o.value = String(d); o.textContent = 'Dag ' + d; dagkeuze.appendChild(o); }
  dagkeuze.addEventListener('change', () => { const oud = eerste(pagina); pagina = +dagkeuze.value; teken(Math.sign(eerste(pagina) - oud)); });
  const blader = stap => {
    const oud = eerste(pagina);
    pagina = Math.min(Math.max(oud + stap * (breed.matches ? 2 : 1), 1), DAGEN);
    if (eerste(pagina) !== oud) teken(stap);
  };
  $('lb-vorige').addEventListener('click', () => blader(-1));
  $('lb-volgende').addEventListener('click', () => blader(1));
  document.addEventListener('keydown', e => {
    if (boek.hidden || dialoog.open || /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement.tagName)) return;
    if (e.key === 'ArrowLeft') blader(-1);
    if (e.key === 'ArrowRight') blader(1);
  });
  breed.addEventListener('change', () => teken());

  // ---------- starten ----------
  async function openBoek() {
    await opslag.laden();
    $('lb-login').hidden = true;
    boek.hidden = false;
    teken();
  }

  if (demo) { openBoek(); return; }

  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase || !window.supabase.createClient) {
    zeg('Het logboek kon niet geladen worden. Controleer je internetverbinding en probeer het opnieuw.', true);
    return;
  }
  db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  $('lb-twitch').addEventListener('click', async e => {
    const knop = e.currentTarget; knop.disabled = true;
    const { error } = await db.auth.signInWithOAuth({ provider: 'twitch', options: { redirectTo: location.origin + location.pathname } });
    if (error) { knop.disabled = false; zeg('Inloggen met Twitch lukte niet. Probeer het opnieuw.', true); }
  });
  db.auth.getSession().then(({ data }) => {
    sessie = data.session;
    if (sessie && location.hash.includes('access_token')) history.replaceState(null, '', location.pathname);
    if (sessie) openBoek(); else $('lb-login').hidden = false;
  });
  db.auth.onAuthStateChange((evt, s) => {
    if (evt === 'SIGNED_IN' && !sessie) { sessie = s; openBoek(); }
    if (evt === 'SIGNED_OUT') { sessie = null; notities = {}; boek.hidden = true; $('lb-login').hidden = false; }
  });
})();
