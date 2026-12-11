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
  }

  // Inloggen / uitloggen
  $('adm-twitch').addEventListener('click', async e => {
    const knop = e.currentTarget; knop.disabled = true;
    const { error } = await db.auth.signInWithOAuth({ provider: 'twitch', options: { redirectTo: location.origin + location.pathname } });
    if (error) { knop.disabled = false; say('Inloggen met Twitch lukte niet. Probeer het opnieuw.', true); }
  });
  $('adm-logout').addEventListener('click', async () => { await db.auth.signOut(); location.reload(); });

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
    $('st-laatste').textContent = rows[0] ? fmtDate(rows[0].aangemaakt_op) + ' (' + rows[0].naam + ')' : 'nog geen';
    renderRows();
  }

  function renderRows() {
    const q = $('adm-search').value.trim().toLowerCase();
    const list = q ? rows.filter(r => [r.naam, r.minecraft, r.discord, r.email].some(v => String(v || '').toLowerCase().includes(q))) : rows;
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
        rows = rows.filter(x => x.id !== r.id); renderRows(); $('st-aanm').textContent = rows.length;
      };
      del.appendChild(b);
      tr.append(td(fmtDate(r.aangemaakt_op), 'nowrap'), td(r.naam), td(r.minecraft), td(r.discord), td(r.email), kanaal, td(r.microfoon ? 'Ja' : 'Nee'), td(r.camera ? 'Ja' : 'Nee'), del);
      return tr;
    }));
  }
  $('adm-search').addEventListener('input', renderRows);
  $('adm-refresh').addEventListener('click', () => { loadAanmeldingen(); loadTier(); });

  // CSV downloaden (met bescherming tegen formules in Excel)
  $('adm-csv').addEventListener('click', () => {
    const cols = ['aangemaakt_op', 'naam', 'minecraft', 'discord', 'email', 'kanaal', 'microfoon', 'camera', 'voorwaarden_versie'];
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const csv = [cols.join(';'), ...rows.map(r => cols.map(c => cell(r[c])).join(';'))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'creator-corrupt-aanmeldingen.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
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
