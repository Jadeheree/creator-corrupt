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
    $('adm-intro').textContent = 'Hier zien jullie alles: aanmeldingen, tierlist-stemmen en de stream-overlays.';
    await Promise.all([loadAanmeldingen(), loadTier()]);
    await loadSpots();
    await loadTijden();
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

  function renderRows() {
    const q = $('adm-search').value.trim().toLowerCase();
    const list = q ? rows.filter(r => [r.naam, r.twitch, r.minecraft, r.discord, r.email].some(v => String(v || '').toLowerCase().includes(q))) : rows;
    $('adm-count').textContent = `${list.length} van ${rows.length} aanmeldingen`;
    $('adm-rows').replaceChildren(...list.map(r => {
      const tr = document.createElement('tr');
      const td = (text, cls) => { const c = document.createElement('td'); c.textContent = text; if (cls) c.className = cls; return c; };
      const kanaal = document.createElement('td');
      if (/^https?:\/\//i.test(r.kanaal)) { const a = document.createElement('a'); a.href = r.kanaal; a.target = '_blank'; a.rel = 'noopener'; a.textContent = r.kanaal.replace(/^https?:\/\/(www\.)?/i, ''); kanaal.appendChild(a); }
      const del = document.createElement('td');
      const b = document.createElement('button'); b.type = 'button'; b.className = 'adm-del'; b.textContent = 'Verwijder';
      b.onclick = async () => {
        if (!confirm(`Aanmelding van ${r.naam} definitief verwijderen? Dit kan niet ongedaan worden gemaakt.`)) return;
        const { error } = await db.from('aanmeldingen').delete().eq('id', r.id);
        if (error) { say('Verwijderen lukte niet.', true); return; }
        rows = rows.filter(x => x.id !== r.id); renderRows(); $('st-aanm').textContent = rows.length; loadSpots();
      };
      del.appendChild(b);
      const st = document.createElement('td');
      const sel = document.createElement('select'); sel.className = 'adm-status'; sel.setAttribute('aria-label', 'Status van ' + r.naam);
      [['nieuw', 'Nieuw'], ['geaccepteerd', 'Geaccepteerd'], ['afgewezen', 'Afgewezen']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); });
      sel.value = r.status || 'nieuw'; sel.dataset.v = sel.value;
      sel.onchange = async () => {
        const oud = r.status || 'nieuw', nieuw = sel.value;
        if (oud === 'geaccepteerd' && nieuw !== 'geaccepteerd' && !confirm(`${r.naam} is niet meer geaccepteerd? Een geplande introductiecall vervalt dan.`)) { sel.value = oud; return; }
        sel.disabled = true;
        const { error } = await db.from('aanmeldingen').update({ status: nieuw }).eq('id', r.id);
        sel.disabled = false;
        if (error) { say('Status opslaan lukte niet.', true); sel.value = oud; return; }
        r.status = nieuw; sel.dataset.v = nieuw;
        $('st-acc').textContent = rows.filter(x => x.status === 'geaccepteerd').length;
        loadTijden();
      };
      st.appendChild(sel);
      tr.append(td(fmtDate(r.aangemaakt_op), 'nowrap'), st, td(r.naam), td(r.twitch || '–'), td(spotVan(r) || '–'), td(r.minecraft), td(r.discord), td(r.email), kanaal, td(r.microfoon ? 'Ja' : 'Nee'), td(r.camera ? 'Ja' : 'Nee'), td(r.voorwaarden_akkoord ? 'Ja (' + (r.voorwaarden_versie || '?') + ')' : 'Nee', 'nowrap'), del);
      return tr;
    }));
  }
  $('adm-search').addEventListener('input', renderRows);
  $('adm-refresh').addEventListener('click', async () => { await loadAanmeldingen(); loadTier(); loadSpots(); loadTijden(); });

  // CSV downloaden (met bescherming tegen formules in Excel)
  $('adm-csv').addEventListener('click', () => {
    const cols = ['aangemaakt_op', 'status', 'naam', 'twitch', 'spot', 'minecraft', 'discord', 'email', 'kanaal', 'microfoon', 'camera', 'voorwaarden_versie'];
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const csv = [cols.join(';'), ...rows.map(r => cols.map(c => cell(c === 'spot' ? spotVan(r) : r[c])).join(';'))].join('\r\n');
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

  db.auth.onAuthStateChange(evt => { if (evt === 'SIGNED_OUT') { app.hidden = true; loginForm.hidden = false; } });
  show();
})();
