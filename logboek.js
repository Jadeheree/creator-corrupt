// Logboek "Wie is corrupt": een boek met één pagina per dag van het event.
// Op elke pagina zet je de hoofdjes van je verdachten, met een notitie waarom.
// Met deelnemers: inloggen met Twitch en bewaren in Supabase (supabase-onderdeel7.sql), alleen voor jezelf.
// Zolang de deelnemers niet bekend zijn: een voorbeeld met genummerde hoofdjes, bewaard in de browser.
(function logboek() {
  const boek = document.getElementById('lb-boek');
  if (!boek) return;

  const DAGEN = 21, PER_PAGINA = 60, MAX_TEKST = 500;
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

  // Datum per dag, als de startdatum in config.js staat
  const start = /^\d{4}-\d{2}-\d{2}$/.test(cfg.eventStart || '') ? new Date(cfg.eventStart + 'T12:00:00') : null;
  const datumVan = dag => start ? new Date(start.getTime() + (dag - 1) * 86400e3).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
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
      const { data, error } = await db.from('logboek').select('dag, deelnemer, notitie, aangemaakt_op').order('aangemaakt_op');
      if (error) { zeg('Je logboek laden lukte niet. Probeer het later opnieuw.', true); return; }
      (data || []).forEach(r => (notities[r.dag] = notities[r.dag] || []).push({ deelnemer: r.deelnemer, notitie: r.notitie }));
    },
    toevoegen: (dag, deelnemer) => db.from('logboek').insert({ dag, deelnemer, notitie: '' }),
    wijzigen: (dag, deelnemer, notitie) => db.from('logboek').update({ notitie }).eq('dag', dag).eq('deelnemer', deelnemer),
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
    spread.replaceChildren(...dagen.map(paginaVan));
    // omslaan van de bladzijde, zoals in een boek
    spread.classList.remove('lb-om-v', 'lb-om-t');
    if (richting && !rustig.matches) { void spread.offsetWidth; spread.classList.add(richting > 0 ? 'lb-om-v' : 'lb-om-t'); }
    $('lb-vorige').disabled = pagina <= 1;
    $('lb-volgende').disabled = pagina + dagen.length > DAGEN;
    $('lb-dagkeuze').value = String(pagina);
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
    const datum = datumVan(dag);
    if (datum) { const d = document.createElement('span'); d.className = 'lb-datum'; d.textContent = datum; kop.appendChild(d); }
    if (start && dag === vandaag()) { const v = document.createElement('span'); v.className = 'lb-vandaag'; v.textContent = 'Vandaag'; kop.appendChild(v); }

    const lijst = document.createElement('ol');
    lijst.className = 'lb-items';
    const items = notities[dag] || [];
    items.forEach(it => lijst.appendChild(itemVan(dag, it)));

    const leeg = document.createElement('p');
    leeg.className = 'lb-leeg';
    leeg.textContent = 'Nog niemand verdacht op deze dag.';
    leeg.hidden = items.length > 0;

    const plus = document.createElement('button');
    plus.type = 'button'; plus.className = 'lb-plus';
    plus.textContent = '+ Verdachte toevoegen';
    plus.disabled = items.length >= PER_PAGINA;
    if (plus.disabled) plus.textContent = 'Pagina vol (' + PER_PAGINA + ' verdachten)';
    plus.onclick = () => kiezer(dag);


    blad.append(kop, leeg, lijst, plus);

    // Hoofdjes uit de lijst onder het boek hierheen slepen, of na het kiezen van een hoofdje op de pagina tikken
    blad.dataset.dag = dag;
    blad.addEventListener('dragover', e => { if (sleep) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; blad.classList.add('lb-drop'); } });
    blad.addEventListener('dragleave', e => { if (!blad.contains(e.relatedTarget)) blad.classList.remove('lb-drop'); });
    blad.addEventListener('drop', e => {
      e.preventDefault(); blad.classList.remove('lb-drop');
      const p = perSleutel[e.dataTransfer.getData('text/plain')] || sleep;
      sleep = null;
      if (p) voegToe(dag, p);
    });
    blad.addEventListener('click', e => {
      if (!gekozen || e.target.closest('button, textarea, select, input')) return;
      const p = gekozen; kiesUit(); voegToe(dag, p);
    });
    if (gekozen) blad.classList.add('lb-doel');
    return blad;
  }

  // ---------- deelnemers onder het boek ----------
  let sleep = null, gekozen = null;
  function kiesUit() {
    gekozen = null;
    document.querySelectorAll('.lb-pool-knop[aria-pressed=true]').forEach(b => b.setAttribute('aria-pressed', 'false'));
    document.querySelectorAll('.lb-pagina').forEach(b => b.classList.remove('lb-doel'));
    $('lb-pool-uitleg').textContent = 'Sleep een hoofdje naar een pagina. Op je telefoon tik je op een hoofdje om het op de open pagina te zetten.';
  }
  function vulPool() {
    const q = $('lb-pool-zoek').value.trim().toLowerCase();
    const lijst = mensen.filter(p => !q || p.naam.toLowerCase().includes(q) || (p.minecraft || '').toLowerCase().includes(q));
    $('lb-pool').replaceChildren(...lijst.map(p => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'lb-pool-knop'; b.draggable = true;
      b.setAttribute('aria-pressed', 'false');
      b.title = p.naam;
      const n = document.createElement('span'); n.className = 'lb-pool-naam'; n.textContent = p.naam;
      b.append(hoofdje(p), n);
      b.addEventListener('dragstart', e => { sleep = p; kiesUit(); e.dataTransfer.setData('text/plain', p.key); e.dataTransfer.effectAllowed = 'copy'; b.classList.add('lb-sleept'); });
      b.addEventListener('dragend', () => { sleep = null; b.classList.remove('lb-sleept'); document.querySelectorAll('.lb-drop').forEach(x => x.classList.remove('lb-drop')); });
      b.addEventListener('click', () => {
        // één pagina in beeld (telefoon): meteen erop zetten; twee pagina's: kies daarna de pagina
        if (!breed.matches) { voegToe(pagina, p); return; }
        if (gekozen === p) { kiesUit(); return; }
        kiesUit();
        gekozen = p; b.setAttribute('aria-pressed', 'true');
        document.querySelectorAll('.lb-pagina').forEach(x => x.classList.add('lb-doel'));
        $('lb-pool-uitleg').textContent = `${p.naam} gekozen. Klik nu op de pagina waar je ${p.naam} wilt zetten.`;
      });
      li.appendChild(b);
      return li;
    }));
  }
  $('lb-pool-zoek').addEventListener('input', vulPool);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && gekozen) kiesUit(); });

  function itemVan(dag, it) {
    const p = perSleutel[it.deelnemer];
    const li = document.createElement('li');
    li.className = 'lb-item';
    const naam = document.createElement('strong');
    naam.className = 'lb-naam';
    naam.textContent = p ? p.naam : 'Onbekende deelnemer';
    const weg = document.createElement('button');
    weg.type = 'button'; weg.className = 'lb-weg';
    weg.setAttribute('aria-label', (p ? p.naam : 'Deze verdachte') + ' weghalen van dag ' + dag);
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
    tekst.placeholder = 'Waarom is deze persoon verdacht?';
    tekst.value = it.notitie || '';
    tekst.setAttribute('aria-label', 'Notitie over ' + naam.textContent + ' op dag ' + dag);
    const status = document.createElement('span');
    status.className = 'lb-status';
    let timer = null, laatst = tekst.value;
    const bewaar = async () => {
      clearTimeout(timer);
      if (tekst.value === laatst) return;
      const waarde = tekst.value; laatst = waarde; it.notitie = waarde;
      status.textContent = 'Opslaan…';
      const { error } = await opslag.wijzigen(dag, it.deelnemer, waarde);
      status.textContent = error ? 'Niet opgeslagen' : 'Opgeslagen';
      status.classList.toggle('fout', !!error);
      if (error) laatst = null;
    };
    tekst.addEventListener('input', () => { status.textContent = ''; clearTimeout(timer); timer = setTimeout(bewaar, 900); });
    tekst.addEventListener('blur', bewaar);

    const rechts = document.createElement('div');
    rechts.className = 'lb-rechts';
    const regel = document.createElement('div');
    regel.className = 'lb-regel';
    regel.append(naam, status, weg);
    rechts.append(regel, tekst);
    li.append(hoofdje(p), rechts);
    return li;
  }

  // Verdachte kiezen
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
    const it = { deelnemer: p.key, notitie: '' };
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
    vulPool();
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
