// Beheerpagina: inloggen met Twitch via Supabase Auth. Alleen accounts in de tabel "beheerders" zien de gegevens;
// dat wordt in de database zelf afgedwongen (zie supabase.sql), niet alleen hier in de browser.
(function beheer() {
  const cfg = window.CC_CONFIG || {};
  const $ = id => document.getElementById(id);
  const msg = $('adm-msg');
  const say = (text, error) => { msg.textContent = text; msg.classList.toggle('error', !!error); msg.hidden = !text; };
  const loginForm = $('adm-login'), app = $('adm-app');

  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
    say('Supabase is nog niet gekoppeld. Vul de gegevens in config.js in (zie SETUP.md), dan werkt inloggen.');
    return;
  }
  if (!window.supabase || !window.supabase.createClient) {
    say('De inlogmodule kon niet geladen worden. Controleer je internetverbinding en probeer het opnieuw.', true);
    return;
  }
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const twitchNaam = u => { const m = (u && u.user_metadata) || {}; return m.nickname || m.preferred_username || m.name || m.full_name || m.slug || 'onbekend'; };

  // Foutmelding van Twitch of Supabase na het terugkomen (bijvoorbeeld als je op Annuleren klikte)
  const terug = new URLSearchParams(location.hash.slice(1) + '&' + location.search.slice(1));
  if (terug.get('error')) say('Inloggen met Twitch lukte niet: ' + (terug.get('error_description') || terug.get('error')).replace(/\+/g, ' '), true);

  let rows = [];
  const TIERS = ['', 'Zeker corrupt', 'Verdacht', 'Twijfel', 'Vertrouw ik wel', 'Zeker creator'];
  const fmtDate = s => new Date(s).toLocaleString('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  // Rol: beheerders zien en doen alles; staff ziet alleen de onderdelen die een beheerder aanzet, en kan niets aanpassen
  let rol = 'beheer', rechten = new Set();
  const mag = r => rol === 'beheer' || rechten.has(r);
  const RECHTEN = [['overzicht', 'Overzicht'], ['meetings', 'Meetings'], ['taken', 'Taken'], ['aanmeldingen', 'Aanmeldingen'], ['opmerkingen', 'Opmerkingen'], ['afspraken', 'Afspraken'], ['spots', 'Spots'], ['detective', 'Detective'], ['bestanden', 'Bestanden'], ['overlays', 'Overlays']];

  async function show() {
    const { data: { session } } = await db.auth.getSession();
    if (!session) { app.hidden = true; loginForm.hidden = false; return; }
    const { data: me, error } = await db.from('beheerders').select('naam').eq('user_id', session.user.id).maybeSingle();
    let staff = null;
    if (error || !me) {
      const r = await db.from('staff').select('naam, rechten').eq('user_id', session.user.id).maybeSingle();
      if (!r.error) staff = r.data;
    }
    try { localStorage.setItem('cc-beheer', (me && !error) || staff ? '1' : '0'); } catch {}
    if ((error || !me) && !staff) {
      app.hidden = true; loginForm.hidden = true;
      say('Je bent ingelogd als ' + twitchNaam(session.user) + ', maar dit Twitch-account heeft geen toegang tot beheer.', true);
      const out = document.createElement('button'); out.className = 'btn btn-ghost'; out.textContent = 'Uitloggen';
      out.onclick = async () => { await db.auth.signOut(); location.reload(); };
      msg.after(out);
      return;
    }
    rol = staff && !(me && !error) ? 'staff' : 'beheer';
    rechten = new Set(staff ? staff.rechten || [] : []);
    document.body.classList.toggle('adm-alleen-lezen', rol === 'staff');

    // Alleen de tabbladen die je mag zien
    const tabs = [...document.querySelectorAll('.adm-tabs button')];
    tabs.forEach(b => { b.hidden = b.dataset.tab === 'staff' ? rol !== 'beheer' : !mag(b.dataset.tab); });
    const eerste = tabs.find(b => !b.hidden);
    if (eerste) eerste.click(); else document.querySelectorAll('.adm-panel').forEach(p => { p.hidden = true; });

    loginForm.hidden = true; app.hidden = false; say('');
    const naam = rol === 'beheer' ? me.naam : staff.naam;
    $('adm-name').textContent = naam + (rol === 'staff' ? ' (staff)' : '') + ' · Twitch: ' + twitchNaam(session.user);
    $('adm-intro').textContent = rol === 'beheer'
      ? 'Hier zien jullie alles: meetings, taken, aanmeldingen, opmerkingen, afspraken, spots, bestanden, staff en de stream-overlays.'
      : 'Je bent staff. Je ziet alleen wat de beheerders voor je hebben aangezet, en je kunt niets aanpassen.';
    if (!eerste) { say('Er staat nog niets voor je aan. Vraag een beheerder om onderdelen voor je aan te zetten.'); return; }

    if (mag('aanmeldingen')) await loadAanmeldingen();
    else {
      // staff zonder aanmeldingen ziet wel van wie een opmerking, afspraak of spot is
      const { data } = await db.rpc('staff_namen');
      rows = data || [];
    }
    if (mag('spots')) await loadSpots();
    if (mag('afspraken')) await loadTijden();
    if (mag('opmerkingen')) await loadOpmerkingen();
    if (mag('detective')) await loadDetective();
    if (mag('meetings')) await loadMeetings();
    if (mag('taken')) await loadTaken();
    if (mag('bestanden')) await loadBestanden();
    if (rol === 'beheer') await loadStaff();
  }

  // Inloggen / uitloggen
  $('adm-twitch').addEventListener('click', async e => {
    const knop = e.currentTarget; knop.disabled = true;
    const { error } = await db.auth.signInWithOAuth({ provider: 'twitch', options: { redirectTo: location.origin + location.pathname } });
    if (error) { knop.disabled = false; say('Inloggen met Twitch lukte niet. Probeer het opnieuw.', true); }
  });
  $('adm-logout').addEventListener('click', async () => { try { localStorage.removeItem('cc-beheer'); } catch {} await db.auth.signOut(); location.reload(); });

  // Tabbladen
  document.querySelectorAll('.adm-tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.adm-tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    document.querySelectorAll('.adm-panel').forEach(p => { p.hidden = p.dataset.panel !== b.dataset.tab; });
  }));

  // Aanmeldingen
  async function loadAanmeldingen() {
    const { data, error } = await db.from('aanmeldingen').select('*').order('aangemaakt_op', { ascending: false });
    if (error) { say('Aanmeldingen laden lukte niet.', true); return; }
    rows = data || [];
    $('st-aanm').textContent = rows.length;
    $('st-cam').textContent = rows.filter(r => r.camera).length;
    $('st-acc').textContent = rows.filter(r => r.status === 'geaccepteerd').length;
    $('st-laatste').textContent = rows[0] ? fmtDate(rows[0].aangemaakt_op) + ' (' + rows[0].naam + ')' : 'nog geen';
    renderRows();
  }

  // Elke aanmelding als een kaartje met alles bij elkaar
  const afspraakVan = r => { const t = tijden.find(x => r.user_id && x.user_id === r.user_id); return t ? fmtDate(t.begint_op) + ' (' + t.duur_min + ' min)' : ''; };
  const opmVan = r => opmerkingen.filter(o => r.user_id && o.user_id === r.user_id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function renderRows() {
    const q = $('adm-search').value.trim().toLowerCase();
    const f = $('adm-filter').value;
    let list = q ? rows.filter(r => [r.naam, r.twitch, r.minecraft, r.discord, r.email].some(v => String(v || '').toLowerCase().includes(q))) : rows;
    if (f) list = list.filter(r => f === 'opm' ? opmVan(r).some(o => !o.gelezen) : (r.status || 'nieuw') === f);
    $('adm-count').textContent = `${list.length} van ${rows.length} aanmeldingen`;
    $('adm-rows').replaceChildren(...list.map(r => {
      const kaart = el('article', 'adm-kaart s-' + (r.status || 'nieuw'));

      // kop: naam, Twitch, datum, status en verwijderen
      const kop = el('header', 'adm-kaart-kop');
      const wie = el('div', 'adm-kaart-wie');
      wie.append(el('h4', null, r.naam));
      const sub = el('p', 'adm-kaart-sub');
      if (r.twitch) { const a = el('a', null, r.twitch); a.href = 'https://www.twitch.tv/' + encodeURIComponent(r.twitch); a.target = '_blank'; a.rel = 'noopener'; sub.append(a, ' · '); }
      sub.append('Aangemeld ' + fmtDate(r.aangemaakt_op));
      wie.append(sub);
      const acties = el('div', 'adm-kaart-acties');
      const sel = el('select', 'adm-status'); sel.setAttribute('aria-label', 'Status van ' + r.naam);
      [['nieuw', 'Nieuw'], ['geaccepteerd', 'Geaccepteerd'], ['afgewezen', 'Afgewezen']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; sel.appendChild(o); });
      sel.value = r.status || 'nieuw';
      sel.disabled = rol === 'staff';
      sel.onchange = async () => {
        const oud = r.status || 'nieuw', nieuw = sel.value;
        if (oud === 'geaccepteerd' && nieuw !== 'geaccepteerd' && !confirm(`${r.naam} is niet meer geaccepteerd? Een geplande introductiecall vervalt dan.`)) { sel.value = oud; return; }
        sel.disabled = true;
        const { error } = await db.from('aanmeldingen').update({ status: nieuw }).eq('id', r.id);
        sel.disabled = false;
        if (error) { say('Status opslaan lukte niet.', true); sel.value = oud; return; }
        r.status = nieuw;
        $('st-acc').textContent = rows.filter(x => x.status === 'geaccepteerd').length;
        loadTijden();
      };
      const del = el('button', 'adm-del', 'Verwijder'); del.type = 'button';
      del.onclick = async () => {
        if (!confirm(`Aanmelding van ${r.naam} definitief verwijderen? Dit kan niet ongedaan worden gemaakt.`)) return;
        const { error } = await db.from('aanmeldingen').delete().eq('id', r.id);
        if (error) { say('Verwijderen lukte niet.', true); return; }
        rows = rows.filter(x => x.id !== r.id); renderRows(); $('st-aanm').textContent = rows.length; loadSpots();
      };
      acties.append(sel, del);
      kop.append(wie, acties);

      // gegevens
      const dl = el('dl', 'adm-kaart-info');
      const rij = (k, v) => { const d = el('div'); d.append(el('dt', null, k)); const dd = el('dd'); if (v instanceof Node) dd.append(v); else dd.textContent = v || '–'; d.append(dd); dl.append(d); };
      rij('Minecraft', r.minecraft);
      rij('Discord', r.discord);
      rij('E-mail', r.email);
      let kanaal = r.kanaal;
      if (/^https?:\/\//i.test(r.kanaal)) { kanaal = el('a', null, r.kanaal.replace(/^https?:\/\/(www\.)?/i, '')); kanaal.href = r.kanaal; kanaal.target = '_blank'; kanaal.rel = 'noopener'; }
      rij('Kanaal', kanaal);
      const socs = Array.isArray(r.socials) ? r.socials.filter(s => /^https:\/\//i.test(s.url || '')) : [];
      if (socs.length) {
        const box = el('span', 'adm-socials');
        socs.forEach(s => { const a = el('a', null, ({ youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', kick: 'Kick', x: 'X', twitch: 'Twitch' })[s.platform] || 'Link'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; box.append(a); });
        rij('Socials', box);
      }
      rij('Microfoon / camera', (r.microfoon ? 'Ja' : 'Nee') + ' / ' + (r.camera ? 'Ja' : 'Nee'));
      rij('Andere SMP', r.andere_smp ? 'Ja: ' + (r.andere_smp_naam || '') : 'Nee');
      rij('Voorwaarden en privacy', r.voorwaarden_akkoord ? 'Akkoord (versie ' + (r.voorwaarden_versie || '?') + ')' : 'Niet akkoord');
      rij('Spelregels', r.spelregels_akkoord ? 'Akkoord' : 'Nog niet apart akkoord (oude aanmelding)');
      if (mag('spots')) rij('Spot', spotVan(r) || 'Nog niet gekozen');
      if (mag('afspraken')) rij('Introductiecall', afspraakVan(r) || (r.status === 'geaccepteerd' ? 'Nog niet ingepland' : '–'));
      kaart.append(kop, dl);

      // opmerkingen van deze creator
      const eigen = opmVan(r);
      if (eigen.length && mag('opmerkingen')) {
        const nieuw = eigen.filter(o => !o.gelezen).length;
        const b = el('button', 'adm-kaart-opm' + (nieuw ? ' nieuw' : ''), `${eigen.length} opmerking${eigen.length === 1 ? '' : 'en'}` + (nieuw ? `, ${nieuw} nieuw` : '') + ' · bekijk');
        b.type = 'button';
        b.onclick = () => { $('opm-zoek').value = r.twitch || r.naam; renderOpmerkingen(); document.querySelector('[data-tab=opmerkingen]').click(); };
        kaart.append(b);
      }
      return kaart;
    }));
  }
  $('adm-filter').addEventListener('change', renderRows);
  $('adm-search').addEventListener('input', renderRows);
  $('adm-refresh').addEventListener('click', async () => {
    if (mag('aanmeldingen')) await loadAanmeldingen();
    if (mag('spots')) loadSpots();
    if (mag('afspraken')) loadTijden();
    if (mag('opmerkingen')) loadOpmerkingen();
    if (mag('detective')) loadDetective();
    if (rol === 'beheer') loadStaff();
  });

  // Detective: gokken uit het Discord-kanaal ophalen, aanvinken wie echt corrupted is, en de uitslag
  async function loadDetective() {
    const [stand, rang, op] = await Promise.all([db.rpc('detective_stand'), db.rpc('detective_ranglijst'), db.rpc('detective_opgehaald')]);
    if (stand.error || rang.error || op.error) {
      $('det-stand').replaceChildren(); $('det-rang').replaceChildren();
      $('det-stand-count').textContent = 'Detective laden lukte niet. Is supabase-onderdeel13.sql uitgevoerd?';
      return;
    }
    $('det-opgehaald').textContent = op.data ? 'Laatst opgehaald: ' + fmtDate(op.data) : 'Nog niet opgehaald.';
    const s = stand.data || [], r = rang.data || [];
    const echt = s.filter(x => x.corrupted).length;
    $('det-stand-count').textContent = s.length ? `${s.length} geaccepteerde deelnemers · ${echt} aangevinkt als corrupted` : 'Nog geen geaccepteerde deelnemers. Alleen namen van geaccepteerde aanmeldingen worden herkend.';
    $('det-stand').replaceChildren(...s.map(x => {
      const tr = document.createElement('tr');
      const wie = el('td'); wie.append(el('strong', null, x.naam)); if (x.minecraft && x.minecraft !== x.naam) wie.append(el('span', 'adm-sub', ' ' + x.minecraft));
      const cel = el('td');
      const lab = el('label', 'check adm-recht');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!x.corrupted; cb.disabled = rol === 'staff';
      cb.setAttribute('aria-label', `${x.naam} is echt corrupted`);
      cb.onchange = async () => {
        cb.disabled = true;
        const q = cb.checked ? db.from('detective_corrupted').insert({ aanmelding_id: x.id }) : db.from('detective_corrupted').delete().eq('aanmelding_id', x.id);
        const { error } = await q;
        cb.disabled = false;
        if (error) { cb.checked = !cb.checked; say('Opslaan lukte niet.', true); return; }
        say(`${x.naam} staat ${cb.checked ? 'aangevinkt als corrupted' : 'niet meer als corrupted'}.`);
        loadDetective();
      };
      lab.append(cb, el('span', null, 'Corrupted'));
      cel.append(lab);
      tr.append(wie, el('td', null, String(x.stemmen)), cel);
      if (x.corrupted) tr.className = 'adm-det-echt';
      return tr;
    }));
    $('det-rang-count').textContent = r.length ? `${r.length} mensen hebben gegokt${echt ? '' : ' · vink eerst aan wie corrupted is, dan komen de punten'}` : 'Nog geen gokken. Klik op Gokken ophalen uit Discord.';
    let plek = 0, vorige = null;
    $('det-rang').replaceChildren(...r.map((x, i) => {
      if (x.punten !== vorige) { plek = i + 1; vorige = x.punten; }
      const tr = document.createElement('tr');
      const namen = el('td');
      const lijst = el('div', 'adm-det-namen');
      (x.gokken || []).forEach(g => lijst.append(el('span', 'adm-det-naam' + (g.goed ? ' goed' : ''), (g.goed ? '✔ ' : '') + g.naam)));
      const bericht = document.createElement('details'); bericht.className = 'adm-det-bericht';
      bericht.append(el('summary', null, 'Bericht van ' + fmtDate(x.bericht_op)), el('p', null, x.tekst));
      namen.append(lijst, bericht);
      tr.append(el('td', null, plek <= 3 && echt && x.punten > 0 ? ['🥇', '🥈', '🥉'][plek - 1] : String(plek)), el('td', null, x.discord_naam), el('td', null, `${x.punten} / ${x.namen}`), namen);
      return tr;
    }));
  }
  $('det-ophalen').addEventListener('click', async e => {
    const knop = e.currentTarget; knop.disabled = true; knop.textContent = 'Ophalen…';
    say('Gokken worden opgehaald uit Discord. Dit kan even duren.');
    try {
      const { data: { session } } = await db.auth.getSession();
      const r = await fetch('/api/detective-ophalen', { method: 'POST', headers: { Authorization: 'Bearer ' + (session && session.access_token) } });
      const uit = await r.json().catch(() => ({}));
      if (!r.ok || !uit.ok) say(uit.fout || 'Ophalen lukte niet.', true);
      else say(`${uit.berichten} berichten gelezen. ${uit.mensen} mensen hebben namen gegokt.`);
    } catch { say('Ophalen lukte niet. Controleer je internetverbinding.', true); }
    knop.disabled = false; knop.textContent = 'Gokken ophalen uit Discord';
    loadDetective();
  });

  // Meetings: inplannen, overzicht, en wie een DM krijgt een dag van tevoren (verstuurd door /api/meeting-herinnering)
  let meetings = [], leden = [], wijzigMeeting = null;
  const TZ = 'Europe/Amsterdam';
  const dagNL = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const tijdNL = d => new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
  const naarInvoer = iso => { const d = new Date(iso); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  async function loadMeetings() {
    const [m, l] = await Promise.all([
      db.from('meetings').select('*, meeting_genodigden(lid_id)').order('begint_op'),
      db.from('meeting_leden').select('*').order('naam')
    ]);
    if (m.error || l.error) { $('adm-meetings').replaceChildren(); $('adm-meetings-count').textContent = 'Meetings laden lukte niet. Is supabase-onderdeel19.sql uitgevoerd?'; return; }
    meetings = m.data || []; leden = l.data || [];
    renderLeden(); renderMeetingWie(); renderMeetings();
  }
  function renderMeetingWie(gekozen) {
    const aan = new Set(gekozen || leden.map(x => x.id));
    $('meeting-wie').replaceChildren(...(leden.length ? leden.map(x => {
      const lab = el('label', 'check adm-recht');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.name = 'wie'; cb.value = x.id; cb.checked = aan.has(x.id);
      lab.append(cb, el('span', null, x.naam));
      return lab;
    }) : [el('span', 'adm-note', 'Nog niemand in de DM-lijst. Voeg mensen toe onderaan deze pagina (DM-lijst), dan kun je ze uitnodigen.')]));
  }
  function renderMeetings() {
    const nu = Date.now(), vandaag = dagNL(new Date());
    const toekomst = meetings.filter(m => new Date(m.begint_op).getTime() + m.duur_min * 6e4 > nu);
    const volgende = toekomst[0];
    $('st-meeting').textContent = volgende ? new Date(volgende.begint_op).toLocaleDateString('nl-NL', { timeZone: TZ, day: 'numeric', month: 'short' }) + ' ' + tijdNL(new Date(volgende.begint_op)) : 'geen';
    const oud = $('meeting-oud').checked;
    const list = oud ? [...meetings].reverse() : toekomst;
    $('adm-meetings-count').textContent = meetings.length ? `${toekomst.length} komende meeting${toekomst.length === 1 ? '' : 's'}${oud ? ` · ${meetings.length - toekomst.length} afgelopen` : ''}` : 'Nog geen meetings ingepland.';
    const naamVan = id => (leden.find(x => x.id === id) || {}).naam;
    $('adm-meetings').replaceChildren(...list.map(m => {
      const start = new Date(m.begint_op), voorbij = start.getTime() + m.duur_min * 6e4 <= nu, isVandaag = dagNL(start) === vandaag;
      const k = el('article', 'adm-taak' + (voorbij ? ' voorbij' : isVandaag ? ' vandaag' : ''));
      const datum = el('div', 'adm-meeting-datum');
      datum.append(el('span', null, start.toLocaleDateString('nl-NL', { timeZone: TZ, weekday: 'short' })), el('b', null, start.toLocaleDateString('nl-NL', { timeZone: TZ, day: 'numeric' })), el('span', null, start.toLocaleDateString('nl-NL', { timeZone: TZ, month: 'short' })));
      const tekst = el('div', 'adm-taak-tekst');
      tekst.append(el('strong', null, m.titel));
      if (m.omschrijving) tekst.append(el('p', null, m.omschrijving));
      const meta = el('div', 'adm-taak-meta');
      const eind = new Date(start.getTime() + m.duur_min * 6e4);
      meta.append(el('span', isVandaag && !voorbij ? 'bijna' : null, (isVandaag && !voorbij ? 'Vandaag · ' : '') + tijdNL(start) + ' – ' + tijdNL(eind)));
      if (m.plek) {
        if (/^https?:\/\/\S+$/i.test(m.plek)) { const a = el('a', null, m.plek.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)); a.href = m.plek; a.target = '_blank'; a.rel = 'noopener noreferrer'; const sp = el('span', null, 'Waar: '); sp.append(a); meta.append(sp); }
        else meta.append(el('span', null, 'Waar: ' + m.plek));
      }
      const wie = (m.meeting_genodigden || []).map(g => naamVan(g.lid_id)).filter(Boolean);
      meta.append(el('span', null, wie.length ? 'Wie: ' + wie.join(', ') : 'Niemand uitgenodigd'));
      tekst.append(meta);
      const herinnering = el('div', 'adm-taak-meta');
      if (m.herinnerd_op) herinnering.append(el('span', null, '🔔 Herinnering verstuurd ' + fmtDate(m.herinnerd_op) + (m.herinnering_info ? ' · ' + m.herinnering_info : '')));
      else if (!voorbij && wie.length) {
        const dagVoor = new Date(start.getTime() - 864e5);
        herinnering.append(el('span', null, '🔔 Herinnering per DM ' + (dagNL(dagVoor) <= vandaag ? 'bij de eerstvolgende dagelijkse ronde (rond 9 uur)' : dagVoor.toLocaleDateString('nl-NL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'short' }) + ' rond 9 uur')));
      }
      if (herinnering.childNodes.length) tekst.append(herinnering);
      const acties = el('div', 'adm-taak-acties');
      const wijzig = el('button', 'btn btn-ghost adm-klein', 'Wijzig'); wijzig.type = 'button';
      wijzig.onclick = () => {
        const f = $('adm-meeting-form');
        wijzigMeeting = m;
        f.elements.titel.value = m.titel; f.elements.begint_op.value = naarInvoer(m.begint_op); f.elements.duur_min.value = m.duur_min;
        f.elements.plek.value = m.plek || ''; f.elements.omschrijving.value = m.omschrijving || '';
        renderMeetingWie((m.meeting_genodigden || []).map(g => g.lid_id));
        f.querySelector('button[type=submit]').textContent = 'Wijziging opslaan'; $('meeting-annuleer').hidden = false;
        f.scrollIntoView({ behavior: 'smooth', block: 'center' }); f.elements.titel.focus();
      };
      const del = el('button', 'adm-del', 'Verwijder'); del.type = 'button';
      del.onclick = async () => {
        if (!confirm(`De meeting "${m.titel}" verwijderen? Er wordt dan ook geen herinnering meer gestuurd.`)) return;
        const { error } = await db.from('meetings').delete().eq('id', m.id);
        if (error) { say('Verwijderen lukte niet.', true); return; }
        say(`"${m.titel}" is verwijderd.`); loadMeetings();
      };
      acties.append(wijzig, del);
      k.append(datum, tekst, acties);
      return k;
    }));
    if (meetings.length && !list.length) $('adm-meetings').replaceChildren(el('p', 'adm-note', 'Geen komende meetings. Vink "Ook afgelopen meetings" aan om oude te zien.'));
  }
  function stopWijzigen() {
    const f = $('adm-meeting-form');
    wijzigMeeting = null; f.reset();
    f.querySelector('button[type=submit]').textContent = 'Meeting inplannen'; $('meeting-annuleer').hidden = true;
    renderMeetingWie();
  }
  $('meeting-annuleer').addEventListener('click', stopWijzigen);
  $('meeting-oud').addEventListener('change', renderMeetings);
  $('adm-meeting-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, knop = f.querySelector('button[type=submit]');
    const start = new Date(f.elements.begint_op.value);
    if (isNaN(start)) { say('Kies een dag en tijd.', true); return; }
    const gegevens = {
      titel: f.elements.titel.value.trim(), begint_op: start.toISOString(), duur_min: Number(f.elements.duur_min.value) || 60,
      plek: f.elements.plek.value.trim() || null, omschrijving: f.elements.omschrijving.value.trim() || null
    };
    const wie = [...f.querySelectorAll('input[name=wie]:checked')].map(c => Number(c.value));
    knop.disabled = true;
    let id, error;
    if (wijzigMeeting) {
      id = wijzigMeeting.id;
      // nieuwe tijd: dan opnieuw een herinnering sturen
      if (new Date(wijzigMeeting.begint_op).getTime() !== start.getTime()) Object.assign(gegevens, { herinnerd_op: null, herinnering_info: null });
      ({ error } = await db.from('meetings').update(gegevens).eq('id', id));
      if (!error) ({ error } = await db.from('meeting_genodigden').delete().eq('meeting_id', id));
    } else {
      gegevens.door_naam = ($('adm-name').textContent || '').split(' · ')[0] || null;
      const r = await db.from('meetings').insert(gegevens).select('id').single();
      error = r.error; id = r.data && r.data.id;
    }
    if (!error && wie.length) ({ error } = await db.from('meeting_genodigden').insert(wie.map(lid_id => ({ meeting_id: id, lid_id }))));
    knop.disabled = false;
    if (error) { say(/meeting|does not exist|relation/i.test(error.message || '') ? 'Opslaan lukte niet. Is supabase-onderdeel19.sql uitgevoerd?' : 'Opslaan lukte niet.', true); return; }
    say(wijzigMeeting ? `"${gegevens.titel}" is aangepast.` : `"${gegevens.titel}" is ingepland${wie.length ? `. ${wie.length} ${wie.length === 1 ? 'persoon krijgt' : 'mensen krijgen'} een dag van tevoren een DM.` : ', maar niemand is uitgenodigd, dus er gaat geen DM.'}`);
    stopWijzigen(); loadMeetings();
  });

  // DM-lijst
  function renderLeden() {
    $('adm-leden').replaceChildren(...leden.map(x => {
      const tr = document.createElement('tr');
      const acties = el('td'); const knoppen = el('div', 'adm-bestand-acties');
      const test = el('button', 'btn btn-ghost adm-klein', 'Test-DM'); test.type = 'button';
      test.onclick = async () => {
        test.disabled = true; say(`Test-DM naar ${x.naam} wordt verstuurd…`);
        try {
          const { data: { session } } = await db.auth.getSession();
          const r = await fetch('/api/meeting-herinnering', { method: 'POST', headers: { Authorization: 'Bearer ' + (session && session.access_token), 'Content-Type': 'application/json' }, body: JSON.stringify({ test_lid: x.id }) });
          const uit = await r.json().catch(() => ({}));
          if (!r.ok || !uit.ok) say(uit.fout || 'Test-DM versturen lukte niet.', true); else say(`Test-DM verstuurd naar ${x.naam}. Kijk in Discord of hij is aangekomen.`);
        } catch { say('Test-DM versturen lukte niet. Controleer je internetverbinding.', true); }
        test.disabled = false;
      };
      const del = el('button', 'adm-del', 'Verwijder'); del.type = 'button';
      del.onclick = async () => {
        if (!confirm(`${x.naam} uit de DM-lijst halen? Diegene krijgt dan geen herinneringen meer.`)) return;
        const { error } = await db.from('meeting_leden').delete().eq('id', x.id);
        if (error) { say('Verwijderen lukte niet.', true); return; }
        loadMeetings();
      };
      knoppen.append(test, del); acties.append(knoppen);
      tr.append(el('td', null, x.naam), el('td', null, x.discord_id), acties);
      return tr;
    }));
    if (!leden.length) { const tr = document.createElement('tr'); const td = el('td', 'adm-note', 'Nog niemand toegevoegd.'); td.colSpan = 3; tr.append(td); $('adm-leden').replaceChildren(tr); }
  }
  $('adm-lid-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget;
    const id = f.elements.discord_id.value.replace(/\D/g, '');
    if (!/^[0-9]{15,22}$/.test(id)) { say('Een Discord-ID bestaat uit 15 tot 22 cijfers. Klik in Discord rechts op iemand > Gebruikers-ID kopiëren.', true); return; }
    const { error } = await db.from('meeting_leden').insert({ naam: f.elements.naam.value.trim(), discord_id: id });
    if (error) { say(/duplicate|unique/i.test(error.message || '') ? 'Dit Discord-ID staat al in de lijst.' : 'Toevoegen lukte niet. Is supabase-onderdeel19.sql uitgevoerd?', true); return; }
    say(`${f.elements.naam.value.trim()} staat in de DM-lijst. Klik op Test-DM om te kijken of het aankomt.`);
    f.reset(); loadMeetings();
  });

  // Takenlijst: wat moet er gebeuren, voor wie, wanneer af, en is het te doen, bezig of klaar
  let taken = [];
  const STATUS_TAAK = [['te_doen', 'Te doen'], ['bezig', 'Bezig'], ['klaar', 'Klaar']];
  const vandaag = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const fmtDag = d => new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
  async function loadTaken() {
    const { data, error } = await db.from('taken').select('*').order('aangemaakt_op', { ascending: true });
    if (error) { taken = []; $('adm-taken').replaceChildren(); $('adm-taken-count').textContent = 'Taken laden lukte niet. Is supabase-onderdeel17.sql uitgevoerd?'; return; }
    taken = data || [];
    const namen = [...new Set(taken.map(t => t.voor_wie).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nl'));
    const sel = $('taak-wie-filter'), was = sel.value;
    sel.replaceChildren(new Option('Iedereen', ''), ...namen.map(x => new Option(x, x)));
    sel.value = namen.includes(was) ? was : '';
    $('taak-wie').replaceChildren(...namen.map(x => new Option(x)));
    renderTaken();
  }
  function renderTaken() {
    const open = taken.filter(t => t.status !== 'klaar').length;
    $('st-taken').textContent = open;
    $('tab-taken-open').textContent = open || ''; $('tab-taken-open').hidden = !open;
    const q = $('taak-zoek').value.trim().toLowerCase(), f = $('taak-filter').value, wie = $('taak-wie-filter').value;
    const rang = { bezig: 0, te_doen: 1, klaar: 2 };
    const list = taken.filter(t => (f === 'open' ? t.status !== 'klaar' : !f || t.status === f) && (!wie || t.voor_wie === wie)
        && (!q || [t.titel, t.omschrijving, t.voor_wie].some(v => String(v || '').toLowerCase().includes(q))))
      .sort((a, b) => rang[a.status] - rang[b.status] || (a.deadline || '9999').localeCompare(b.deadline || '9999') || a.id - b.id);
    $('adm-taken-count').textContent = taken.length ? `${list.length} van ${taken.length} taken · ${open} nog niet klaar` : 'Nog geen taken. Voeg hierboven de eerste toe.';
    const nu = vandaag(), over3 = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    const opslaan = async (t, wijziging) => {
      const { error } = await db.from('taken').update(wijziging).eq('id', t.id);
      if (error) { say('Opslaan lukte niet.', true); renderTaken(); return false; }
      Object.assign(t, wijziging); renderTaken(); return true;
    };
    $('adm-taken').replaceChildren(...list.map(t => {
      const k = el('article', 'adm-taak ' + t.status.replace('_', '-'));
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = t.status === 'klaar'; cb.disabled = rol === 'staff';
      cb.setAttribute('aria-label', `${t.titel} is klaar`);
      cb.onchange = () => opslaan(t, cb.checked ? { status: 'klaar', klaar_op: new Date().toISOString() } : { status: 'te_doen', klaar_op: null });
      const tekst = el('div', 'adm-taak-tekst');
      tekst.append(el('strong', null, t.titel));
      if (t.omschrijving) tekst.append(el('p', null, t.omschrijving));
      const meta = el('div', 'adm-taak-meta');
      if (t.voor_wie) meta.append(el('span', null, 'Voor: ' + t.voor_wie));
      if (t.deadline) {
        const laat = t.status !== 'klaar' && t.deadline < nu, bijna = t.status !== 'klaar' && !laat && t.deadline <= over3;
        meta.append(el('span', laat ? 'laat' : bijna ? 'bijna' : null, (laat ? 'Te laat · ' : t.deadline === nu && t.status !== 'klaar' ? 'Vandaag · ' : '') + 'Deadline ' + fmtDag(t.deadline)));
      }
      if (t.status === 'klaar' && t.klaar_op) meta.append(el('span', null, 'Klaar op ' + fmtDate(t.klaar_op)));
      else meta.append(el('span', null, 'Toegevoegd ' + fmtDate(t.aangemaakt_op) + (t.door_naam ? ' door ' + t.door_naam : '')));
      tekst.append(meta);
      const acties = el('div', 'adm-taak-acties');
      const st = document.createElement('select'); st.setAttribute('aria-label', 'Status'); st.disabled = rol === 'staff';
      STATUS_TAAK.forEach(([v, n]) => st.append(new Option(n, v, false, v === t.status)));
      st.onchange = () => opslaan(t, { status: st.value, klaar_op: st.value === 'klaar' ? new Date().toISOString() : null });
      const wijzig = el('button', 'btn btn-ghost adm-klein', 'Wijzig'); wijzig.type = 'button';
      wijzig.onclick = async () => {
        const titel = prompt('Taak', t.titel); if (titel === null) return;
        if (!titel.trim()) { say('Een taak moet een naam hebben.', true); return; }
        const voor = prompt('Voor wie (leeg laten mag)', t.voor_wie || ''); if (voor === null) return;
        const dl = prompt('Deadline (jjjj-mm-dd, leeg laten mag)', t.deadline || ''); if (dl === null) return;
        if (dl.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(dl.trim())) { say('Schrijf de deadline als jjjj-mm-dd, bijvoorbeeld 2027-01-04.', true); return; }
        const oms = prompt('Uitleg (leeg laten mag)', t.omschrijving || ''); if (oms === null) return;
        if (await opslaan(t, { titel: titel.trim().slice(0, 200), voor_wie: voor.trim().slice(0, 80) || null, deadline: dl.trim() || null, omschrijving: oms.trim().slice(0, 2000) || null })) { say('Taak aangepast.'); loadTaken(); }
      };
      const del = el('button', 'adm-del', 'Verwijder'); del.type = 'button';
      del.onclick = async () => {
        if (!confirm(`De taak "${t.titel}" verwijderen?`)) return;
        const { error } = await db.from('taken').delete().eq('id', t.id);
        if (error) { say('Verwijderen lukte niet.', true); return; }
        taken = taken.filter(x => x.id !== t.id); renderTaken();
      };
      acties.append(st, wijzig, del);
      k.append(cb, tekst, acties);
      return k;
    }));
    if (taken.length && !list.length) $('adm-taken').replaceChildren(el('p', 'adm-note', 'Geen taken die hierbij passen.'));
  }
  ['taak-zoek', 'taak-filter', 'taak-wie-filter'].forEach(id => $(id).addEventListener(id === 'taak-zoek' ? 'input' : 'change', renderTaken));
  $('adm-taak-form').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget, knop = form.querySelector('button[type=submit]');
    knop.disabled = true;
    const { error } = await db.from('taken').insert({
      titel: form.elements.titel.value.trim(), voor_wie: form.elements.voor_wie.value.trim() || null,
      deadline: form.elements.deadline.value || null, omschrijving: form.elements.omschrijving.value.trim() || null,
      door_naam: ($('adm-name').textContent || '').split(' · ')[0] || null
    });
    knop.disabled = false;
    if (error) { say(/taken|does not exist|relation/i.test(error.message || '') ? 'Taak opslaan lukte niet. Is supabase-onderdeel17.sql uitgevoerd?' : 'Taak opslaan lukte niet.', true); return; }
    say(`Taak "${form.elements.titel.value.trim()}" toegevoegd.`);
    form.reset(); form.elements.titel.focus();
    loadTaken();
  });

  // Bestanden: Word, Excel, PDF ... uploaden naar een afgeschermde opslagmap, of een link naar een online document (Google Docs, OneDrive ...)
  let bestanden = [];
  const fmtGrootte = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  async function loadBestanden() {
    const { data, error } = await db.from('bestanden').select('*').order('geupload_op', { ascending: false });
    if (error) { bestanden = []; $('adm-bestanden').replaceChildren(); $('adm-bestanden-count').textContent = 'Bestanden laden lukte niet. Is supabase-onderdeel15.sql uitgevoerd?'; return; }
    bestanden = data || [];
    const sel = $('bestand-soort'), was = sel.value;
    const soorten = [...new Set(bestanden.map(b => b.soort))].sort((a, b) => a.localeCompare(b, 'nl'));
    sel.replaceChildren(new Option('Alle soorten', ''), ...soorten.map(x => new Option(x, x)));
    sel.value = soorten.includes(was) ? was : '';
    renderBestanden();
  }
  function renderBestanden() {
    const q = $('bestand-zoek').value.trim().toLowerCase(), soort = $('bestand-soort').value;
    const list = bestanden.filter(b => (!soort || b.soort === soort) && (!q || [b.titel, b.soort, b.bestandsnaam, b.link, b.omschrijving].some(v => String(v || '').toLowerCase().includes(q))));
    $('adm-bestanden-count').textContent = bestanden.length ? `${list.length} van ${bestanden.length} bestanden en links` : 'Nog geen bestanden of links toegevoegd.';
    $('adm-bestanden').replaceChildren(...list.map(b => {
      const tr = document.createElement('tr');
      const titel = el('td'); titel.append(el('strong', null, b.titel)); if (b.omschrijving) titel.append(el('div', 'adm-sub', b.omschrijving));
      const best = el('td');
      if (b.link) {
        let host = ''; try { host = new URL(b.link).hostname.replace(/^www\./, ''); } catch {}
        best.append(el('span', null, 'Link' + (host ? ' · ' + host : '')), el('div', 'adm-sub adm-link-tekst', b.link));
      } else best.append(el('span', null, b.bestandsnaam), el('div', 'adm-sub', fmtGrootte(b.grootte)));
      const wanneer = el('td'); wanneer.append(el('span', null, fmtDate(b.geupload_op))); if (b.door_naam) wanneer.append(el('div', 'adm-sub', b.door_naam));
      const acties = el('td'); const knoppen = el('div', 'adm-bestand-acties');
      let open;
      if (b.link && /^https?:\/\//i.test(b.link)) {
        open = el('a', 'btn btn-ghost', 'Openen'); open.href = b.link; open.target = '_blank'; open.rel = 'noopener noreferrer';
      } else if (b.link) open = el('span');
      else {
      open = el('button', 'btn btn-ghost', 'Downloaden'); open.type = 'button';
      open.onclick = async () => {
        open.disabled = true;
        const { data, error } = await db.storage.from('bestanden').createSignedUrl(b.pad, 60, { download: b.bestandsnaam });
        open.disabled = false;
        if (error || !data) { say('Downloaden lukte niet.', true); return; }
        const a = document.createElement('a'); a.href = data.signedUrl; a.rel = 'noopener';
        document.body.appendChild(a); a.click(); a.remove();
      };
      }
      const del = el('button', 'adm-del', 'Verwijder'); del.type = 'button';
      del.onclick = async () => {
        if (!confirm(b.link ? `De link "${b.titel}" uit de lijst halen? Het document zelf blijft bestaan.` : `"${b.titel}" (${b.bestandsnaam}) definitief verwijderen? Dit kan niet ongedaan worden gemaakt.`)) return;
        del.disabled = true;
        if (b.pad) {
          const { error } = await db.storage.from('bestanden').remove([b.pad]);
          if (error) { del.disabled = false; say('Verwijderen lukte niet.', true); return; }
        }
        const r = await db.from('bestanden').delete().eq('id', b.id);
        if (r.error) { del.disabled = false; say('Het bestand is weg, maar de regel in de lijst kon niet verwijderd worden.', true); return; }
        say(`"${b.titel}" is verwijderd.`); loadBestanden();
      };
      knoppen.append(open, del); acties.append(knoppen);
      tr.append(titel, el('td', null, b.soort), best, wanneer, acties);
      return tr;
    }));
  }
  $('bestand-zoek').addEventListener('input', renderBestanden);
  $('bestand-soort').addEventListener('change', renderBestanden);
  $('adm-bestand-form').querySelector('input[type=file]').addEventListener('change', e => {
    const f = e.target.files[0], titel = e.target.form.elements.titel;
    if (f && !titel.value.trim()) titel.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 120);
  });
  // Kiezen tussen een bestand uploaden en een link toevoegen
  const bestandForm = $('adm-bestand-form');
  const zetWat = () => {
    const wat = bestandForm.elements.wat.value;
    bestandForm.querySelectorAll('[data-wat]').forEach(l => { const aan = l.dataset.wat === wat; l.hidden = !aan; l.querySelector('input').required = aan; });
    bestandForm.querySelector('button[type=submit]').textContent = wat === 'link' ? 'Link toevoegen' : 'Uploaden';
  };
  bestandForm.querySelectorAll('input[name=wat]').forEach(r => r.addEventListener('change', zetWat));
  zetWat();
  bestandForm.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const naam = ($('adm-name').textContent || '').split(' · ')[0];
    if (form.elements.wat.value === 'link') {
      const link = form.elements.link.value.trim();
      if (!/^https?:\/\/\S+$/i.test(link)) { say('Vul een volledige link in die begint met https://', true); return; }
      const knop = form.querySelector('button[type=submit]'); knop.disabled = true;
      const { error } = await db.from('bestanden').insert({
        titel: form.elements.titel.value.trim(), soort: form.elements.soort.value.trim() || 'Overig',
        omschrijving: form.elements.omschrijving.value.trim() || null, link, grootte: 0, door_naam: naam || null
      });
      knop.disabled = false;
      if (error) { say(/link|column|bestand_of_link|null value/i.test(error.message || '') ? 'Link opslaan lukte niet. Is supabase-onderdeel16.sql uitgevoerd?' : 'Link opslaan lukte niet.', true); return; }
      say(`De link "${form.elements.titel.value.trim()}" is toegevoegd.`);
      const soort = form.elements.soort.value; form.reset(); form.elements.soort.value = soort;
      form.elements.wat.value = 'link'; zetWat();
      loadBestanden();
      return;
    }
    const f = form.elements.bestand.files[0];
    if (!f) return;
    if (f.size > 50 * 1048576) { say('Dit bestand is groter dan 50 MB.', true); return; }
    const knop = form.querySelector('button[type=submit]'); knop.disabled = true; knop.textContent = 'Uploaden…';
    const veilig = f.name.normalize('NFKD').replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_').slice(-120) || 'bestand';
    const pad = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + '/' + veilig;
    const up = await db.storage.from('bestanden').upload(pad, f, { contentType: f.type || 'application/octet-stream', upsert: false });
    if (up.error) {
      knop.disabled = false; knop.textContent = 'Uploaden';
      say(/bucket|not found/i.test(up.error.message || '') ? 'Uploaden lukte niet. Is supabase-onderdeel15.sql uitgevoerd?' : /mime|type/i.test(up.error.message || '') ? 'Dit soort bestand mag niet. Gebruik Word, Excel, PowerPoint, PDF, CSV, PNG of JPG. Is supabase-onderdeel18.sql uitgevoerd?' : 'Uploaden lukte niet: ' + up.error.message, true);
      return;
    }
    const { error } = await db.from('bestanden').insert({
      titel: form.elements.titel.value.trim(), soort: form.elements.soort.value.trim() || 'Overig',
      omschrijving: form.elements.omschrijving.value.trim() || null, pad, bestandsnaam: f.name.slice(-200), grootte: f.size, door_naam: naam || null
    });
    knop.disabled = false; knop.textContent = 'Uploaden';
    if (error) { await db.storage.from('bestanden').remove([pad]); say('Opslaan in de lijst lukte niet.', true); return; }
    say(`"${form.elements.titel.value.trim()}" is geüpload.`);
    const soort = form.elements.soort.value; form.reset(); form.elements.soort.value = soort; zetWat();
    loadBestanden();
  });

  // Testmelding naar Discord (alleen beheerders)
  $('adm-test-discord').addEventListener('click', async e => {
    const knop = e.currentTarget; knop.disabled = true;
    const { data, error } = await db.rpc('discord_test');
    knop.disabled = false;
    if (error) { say(/discord_test|does not exist|404/i.test(error.message || '') ? 'De testmeldingen werken pas als supabase-onderdeel10.sql en 11 zijn uitgevoerd.' : 'Testmelding versturen lukte niet.', true); return; }
    say(data || 'Testmeldingen verstuurd.');
  });

  // Staff: toevoegen op Twitch-naam, per persoon aanzetten wat hij mag zien, en weer verwijderen
  let staffLijst = [];
  async function loadStaff() {
    const { data, error } = await db.from('staff').select('user_id, naam, rechten, toegevoegd_op').order('naam');
    if (error) { $('adm-staff').replaceChildren(); $('adm-staff-count').textContent = 'Staff laden lukte niet. Is supabase-onderdeel10.sql uitgevoerd?'; return; }
    staffLijst = data || [];
    $('adm-staff-count').textContent = staffLijst.length ? `${staffLijst.length} staff` : 'Nog geen staff toegevoegd.';
    $('adm-staff').replaceChildren(...staffLijst.map(s => {
      const tr = document.createElement('tr');
      const naam = el('td', null, s.naam);
      const zien = el('td');
      const vakjes = el('div', 'adm-rechten');
      RECHTEN.forEach(([k, t]) => {
        const lab = el('label', 'check adm-recht');
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = (s.rechten || []).includes(k);
        cb.setAttribute('aria-label', `${s.naam} mag ${t} zien`);
        cb.onchange = async () => {
          const nieuw = RECHTEN.map(([x]) => x).filter(x => x === k ? cb.checked : (s.rechten || []).includes(x));
          cb.disabled = true;
          const { error } = await db.from('staff').update({ rechten: nieuw }).eq('user_id', s.user_id);
          cb.disabled = false;
          if (error) { cb.checked = !cb.checked; say('Opslaan lukte niet.', true); return; }
          s.rechten = nieuw; say(`${s.naam}: ${t} staat ${cb.checked ? 'aan' : 'uit'}.`);
        };
        lab.append(cb, el('span', null, t));
        vakjes.append(lab);
      });
      zien.append(vakjes);
      const acties = el('td');
      const del = el('button', 'adm-del', 'Verwijder'); del.type = 'button';
      del.onclick = async () => {
        if (!confirm(`${s.naam} als staff verwijderen? Diegene kan dan niet meer op de beheerpagina.`)) return;
        const { error } = await db.from('staff').delete().eq('user_id', s.user_id);
        if (error) { say('Verwijderen lukte niet.', true); return; }
        loadStaff();
      };
      acties.append(del);
      tr.append(naam, zien, acties);
      return tr;
    }));
  }
  $('adm-staff-form').addEventListener('submit', async e => {
    e.preventDefault();
    const veld = e.target.twitch, naam = veld.value.trim().replace(/^@/, '');
    if (!naam) return;
    const knop = e.target.querySelector('button'); knop.disabled = true;
    const { error } = await db.rpc('staff_toevoegen', { p_twitch: naam });
    knop.disabled = false;
    if (error) {
      const m = error.message || '';
      say(m.includes('niet_gevonden') ? `${naam} is niet gevonden. Laat diegene eerst één keer met Twitch inloggen op de site, en probeer het dan opnieuw.`
        : m.includes('is_beheerder') ? `${naam} is al beheerder.` : 'Toevoegen lukte niet.', true);
      return;
    }
    veld.value = '';
    say(`${naam} is toegevoegd als staff. Zet hieronder aan wat diegene mag zien.`);
    loadStaff();
  });

  // CSV downloaden (met bescherming tegen formules in Excel)
  $('adm-csv').addEventListener('click', () => {
    const cols = ['aangemaakt_op', 'status', 'naam', 'twitch', 'spot', 'minecraft', 'discord', 'email', 'kanaal', 'socials', 'microfoon', 'camera', 'andere_smp', 'andere_smp_naam', 'voorwaarden_akkoord', 'spelregels_akkoord', 'voorwaarden_versie'];
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const csv = [cols.join(';'), ...rows.map(r => cols.map(c => cell(c === 'spot' ? spotVan(r) : c === 'socials' ? (r.socials || []).map(s => s.platform + ': ' + s.url).join(' | ') : r[c])).join(';'))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'creator-corrupt-aanmeldingen.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  });

  // Spots in de lobby: wie heeft welke spot, en vrijgeven
  let spots = [];
  const spotVan = r => { const s = spots.find(x => r.user_id && x.user_id === r.user_id); return s ? s.nummer + ' (' + s.naam + ')' : ''; };
  async function loadSpots() {
    const { data, error } = await db.from('spots').select('nummer, naam, user_id, gekozen_op').order('nummer');
    if (error) { $('adm-spots').replaceChildren(); $('adm-spots-count').textContent = 'Spots laden lukte niet. Is supabase-onderdeel3.sql uitgevoerd?'; return; }
    spots = data || [];
    const bezet = spots.filter(s => s.user_id).length;
    $('adm-spots-count').textContent = `${bezet} van de ${spots.length} spots bezet, ${spots.length - bezet} vrij`;
    $('st-spots').textContent = bezet + '/' + spots.length;
    $('adm-spots').replaceChildren(...spots.map(s => {
      const tr = document.createElement('tr');
      const td = t => { const c = document.createElement('td'); c.textContent = t; return c; };
      const r = rows.find(x => s.user_id && x.user_id === s.user_id);
      const wie = s.user_id ? (r ? `${r.twitch || r.naam} (${r.minecraft})` : 'onbekend account') : '';
      const actie = document.createElement('td');
      if (s.user_id) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'adm-del'; b.textContent = 'Vrijgeven';
        b.onclick = async () => {
          if (!confirm(`${s.naam} vrijgeven? ${wie} heeft dan geen spot meer en kan opnieuw kiezen.`)) return;
          const { error } = await db.rpc('spot_vrijgeven', { p_nummer: s.nummer });
          if (error) { say('Vrijgeven lukte niet.', true); return; }
          loadSpots(); renderRows();
        };
        actie.appendChild(b);
      }
      tr.append(td(s.nummer), td(s.naam), td(s.user_id ? 'Bezet' : 'Vrij'), td(wie), td(s.gekozen_op ? fmtDate(s.gekozen_op) : ''), actie);
      return tr;
    }));
    renderRows();
  }

  // Introductiecall: tijden klaarzetten en zien wie wanneer komt
  let tijden = [];
  const fmtTijd = t => new Date(t).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  async function loadTijden() {
    const { data, error } = await db.from('afspraak_tijden').select('id, begint_op, duur_min, user_id, gekozen_op').order('begint_op');
    if (error) { $('adm-tijden').replaceChildren(); $('adm-tijden-count').textContent = 'Tijden laden lukte niet. Is supabase-onderdeel4.sql uitgevoerd?'; return; }
    tijden = data || [];
    const bezet = tijden.filter(t => t.user_id).length;
    $('adm-tijden-count').textContent = `${tijden.length} tijden, ${bezet} ingepland, ${tijden.length - bezet} vrij`;
    $('st-calls').textContent = bezet;
    $('adm-tijden').replaceChildren(...tijden.map(t => {
      const tr = document.createElement('tr');
      const td = v => { const c = document.createElement('td'); c.textContent = v; return c; };
      const r = rows.find(x => t.user_id && x.user_id === t.user_id);
      const wie = t.user_id ? (r ? `${r.twitch || r.naam} (Discord: ${r.discord})` : 'onbekend account') : '';
      const voorbij = new Date(t.begint_op) <= new Date();
      const acties = document.createElement('td');
      const knop = (tekst, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'adm-del'; b.textContent = tekst; b.onclick = fn; acties.appendChild(b); };
      if (t.user_id) knop('Vrijgeven', async () => {
        if (!confirm(`Afspraak van ${wie} op ${fmtTijd(t.begint_op)} vrijgeven?`)) return;
        const { error } = await db.rpc('afspraak_vrijgeven', { p_id: t.id });
        if (error) { say('Vrijgeven lukte niet.', true); return; }
        loadTijden();
      });
      knop('Verwijder', async () => {
        if (!confirm(t.user_id ? `Deze tijd is ingepland door ${wie}. Toch verwijderen?` : `Tijd ${fmtTijd(t.begint_op)} verwijderen?`)) return;
        const { error } = await db.from('afspraak_tijden').delete().eq('id', t.id);
        if (error) { say('Verwijderen lukte niet.', true); return; }
        loadTijden();
      });
      tr.append(td(fmtTijd(t.begint_op)), td(t.duur_min + ' min'), td(t.user_id ? 'Ingepland' : voorbij ? 'Voorbij' : 'Vrij'), td(wie), acties);
      if (voorbij) tr.className = 'adm-oud';
      return tr;
    }));
    renderRows();
  }
  $('adm-tijd-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, dag = f.dag.value, van = f.van.value, tot = f.tot.value, duur = +f.duur.value;
    if (!dag || !van || !tot || !(duur >= 5)) { say('Vul een dag, begin- en eindtijd en de duur in.', true); return; }
    const begin = new Date(`${dag}T${van}`), eind = new Date(`${dag}T${tot}`);
    const nieuw = [];
    for (let t = new Date(begin); t.getTime() + duur * 60000 <= eind.getTime(); t = new Date(t.getTime() + duur * 60000)) nieuw.push({ begint_op: t.toISOString(), duur_min: duur });
    if (!nieuw.length) { say('Tussen de begin- en eindtijd past geen enkele afspraak.', true); return; }
    if (nieuw.length > 60) { say('Dat zijn meer dan 60 tijden in één keer. Kies een kleiner blok.', true); return; }
    const bestaand = new Set(tijden.map(t => new Date(t.begint_op).getTime()));
    const toevoegen = nieuw.filter(t => !bestaand.has(new Date(t.begint_op).getTime()));
    if (!toevoegen.length) { say('Deze tijden staan er al.', true); return; }
    const { error } = await db.from('afspraak_tijden').insert(toevoegen);
    if (error) { say('Tijden toevoegen lukte niet.', true); return; }
    say(`${toevoegen.length} tijden toegevoegd.`);
    loadTijden();
  });

  // Tierlist
  async function loadTier() {
    if (!$('adm-tier')) return;   // de tierlist is vervangen door het logboek
    const [{ data: res }, { data: stemmen }] = await Promise.all([
      db.from('tier_resultaten').select('*').order('gemiddelde', { ascending: true }),
      db.from('tier_stemmen').select('stemmer')
    ]);
    $('st-stemmen').textContent = (stemmen || []).length;
    $('st-stemmers').textContent = new Set((stemmen || []).map(s => s.stemmer)).size;
    const namen = Object.fromEntries((window.DEELNEMERS || []).map(d => [String(d.id || d.minecraft || d.naam).trim().toLowerCase(), d.naam]));
    $('adm-tier').replaceChildren(...(res || []).map(r => {
      const tr = document.createElement('tr');
      const t = Math.min(5, Math.max(1, Math.round(+r.gemiddelde)));
      [namen[r.deelnemer] || r.deelnemer, (+r.gemiddelde).toFixed(2), TIERS[t], r.stemmen].forEach(v => { const c = document.createElement('td'); c.textContent = v; tr.appendChild(c); });
      return tr;
    }));
    if (!(res || []).length) {
      const tr = document.createElement('tr'); const c = document.createElement('td'); c.colSpan = 4; c.textContent = 'Nog geen stemmen.'; tr.appendChild(c);
      $('adm-tier').replaceChildren(tr);
    }
  }

  // Opmerkingen van creators, met van wie ze komen
  let opmerkingen = [];
  async function loadOpmerkingen() {
    const { data, error } = await db.from('opmerkingen').select('id, user_id, tekst, aangemaakt_op, gelezen').order('aangemaakt_op', { ascending: false });
    if (error) { opmerkingen = []; $('adm-opm').replaceChildren(); $('adm-opm-count').textContent = 'Opmerkingen laden lukte niet. Is supabase-onderdeel6.sql uitgevoerd?'; return; }
    opmerkingen = data || [];
    renderOpmerkingen(); renderRows();
  }
  function renderOpmerkingen() {
    const nieuw = opmerkingen.filter(o => !o.gelezen).length;
    $('st-opm').textContent = nieuw;
    $('tab-opm-nieuw').textContent = nieuw ? nieuw : '';
    $('tab-opm-nieuw').hidden = !nieuw;
    const q = $('opm-zoek').value.trim().toLowerCase();
    const alleenNieuw = $('opm-alleen-nieuw').checked;
    const van = o => rows.find(r => o.user_id && r.user_id === o.user_id);
    const list = opmerkingen.filter(o => {
      if (alleenNieuw && o.gelezen) return false;
      if (!q) return true;
      const r = van(o);
      return [o.tekst, r && r.naam, r && r.twitch, r && r.discord].some(v => String(v || '').toLowerCase().includes(q));
    });
    $('adm-opm-count').textContent = `${list.length} van ${opmerkingen.length} opmerkingen, ${nieuw} nieuw`;
    $('adm-opm').replaceChildren(...list.map(o => {
      const r = van(o);
      const k = el('article', 'adm-opm' + (o.gelezen ? '' : ' nieuw'));
      const kop = el('header', 'adm-opm-kop');
      const wie = el('div');
      wie.append(el('strong', null, r ? r.naam : 'Onbekend account'));
      wie.append(el('span', 'adm-kaart-sub', r ? ` · Twitch: ${r.twitch || '–'} · Discord: ${r.discord || '–'}` : ''));
      const wanneer = el('span', 'adm-kaart-sub', fmtDate(o.aangemaakt_op));
      kop.append(wie, wanneer);
      const tekst = el('p', 'adm-opm-tekst', o.tekst);
      const acties = el('div', 'adm-kaart-acties');
      const lees = el('button', 'btn btn-ghost adm-klein', o.gelezen ? 'Markeer als nieuw' : 'Markeer als gelezen'); lees.type = 'button';
      lees.onclick = async () => {
        lees.disabled = true;
        const wordt = !o.gelezen;
        const { error } = await db.from('opmerkingen').update({ gelezen: wordt }).eq('id', o.id);
        lees.disabled = false;
        if (error) { say('Opslaan lukte niet.', true); return; }
        o.gelezen = wordt; renderOpmerkingen(); renderRows();
      };
      const del = el('button', 'adm-del', 'Verwijder'); del.type = 'button';
      del.onclick = async () => {
        if (!confirm('Deze opmerking definitief verwijderen? Dit kan niet ongedaan worden gemaakt.')) return;
        const { error } = await db.from('opmerkingen').delete().eq('id', o.id);
        if (error) { say('Verwijderen lukte niet.', true); return; }
        opmerkingen = opmerkingen.filter(x => x.id !== o.id); renderOpmerkingen(); renderRows();
      };
      acties.append(lees, del);
      k.append(kop, tekst, acties);
      return k;
    }));
    if (!list.length) $('adm-opm').replaceChildren(el('p', 'adm-note', opmerkingen.length ? 'Geen opmerkingen die hierbij passen.' : 'Nog geen opmerkingen.'));
  }
  $('opm-zoek').addEventListener('input', renderOpmerkingen);
  $('opm-alleen-nieuw').addEventListener('change', renderOpmerkingen);

  db.auth.onAuthStateChange(evt => { if (evt === 'SIGNED_OUT') { app.hidden = true; loginForm.hidden = false; } });
  show();
})();
