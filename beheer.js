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

  async function show() {
    const { data: { session } } = await db.auth.getSession();
    if (!session) { app.hidden = true; loginForm.hidden = false; return; }
    const { data: me, error } = await db.from('beheerders').select('naam').eq('user_id', session.user.id).maybeSingle();
    try { localStorage.setItem('cc-beheer', me && !error ? '1' : '0'); } catch {}
    if (error || !me) {
      app.hidden = true; loginForm.hidden = true;
      say('Je bent ingelogd als ' + twitchNaam(session.user) + ', maar dit Twitch-account heeft geen toegang tot beheer.', true);
      const out = document.createElement('button'); out.className = 'btn btn-ghost'; out.textContent = 'Uitloggen';
      out.onclick = async () => { await db.auth.signOut(); location.reload(); };
      msg.after(out);
      return;
    }
    loginForm.hidden = true; app.hidden = false; say('');
    $('adm-name').textContent = me.naam + ' (Twitch: ' + twitchNaam(session.user) + ')';
    $('adm-intro').textContent = 'Hier zien jullie alles: aanmeldingen, opmerkingen, afspraken, spots en de stream-overlays.';
    await Promise.all([loadAanmeldingen(), loadTier()]);
    await loadSpots();
    await loadTijden();
    await loadOpmerkingen();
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
      rij('Regels', r.voorwaarden_akkoord ? 'Akkoord (versie ' + (r.voorwaarden_versie || '?') + ')' : 'Niet akkoord');
      rij('Spot', spotVan(r) || 'Nog niet gekozen');
      rij('Introductiecall', afspraakVan(r) || (r.status === 'geaccepteerd' ? 'Nog niet ingepland' : '–'));
      kaart.append(kop, dl);

      // opmerkingen van deze creator
      const eigen = opmVan(r);
      if (eigen.length) {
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
  $('adm-refresh').addEventListener('click', async () => { await loadAanmeldingen(); loadTier(); loadSpots(); loadTijden(); loadOpmerkingen(); });

  // CSV downloaden (met bescherming tegen formules in Excel)
  $('adm-csv').addEventListener('click', () => {
    const cols = ['aangemaakt_op', 'status', 'naam', 'twitch', 'spot', 'minecraft', 'discord', 'email', 'kanaal', 'socials', 'microfoon', 'camera', 'voorwaarden_versie'];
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
