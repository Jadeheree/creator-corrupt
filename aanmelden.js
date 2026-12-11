// Aanmelden in drie stappen: 1. inloggen met Twitch, 2. gegevens, 3. een spot in de lobby kiezen.
// De regels (één aanmelding per account, één spot per persoon, bezette spots blijven bezet)
// worden in de database afgedwongen, zie supabase-onderdeel3.sql. Deze pagina laat alleen zien wat er kan.
(function aanmelden() {
  const cfg = window.CC_CONFIG || {};
  const $ = id => document.getElementById(id);
  const status = $('aan-status');
  const zeg = (tekst, fout) => { status.textContent = tekst; status.classList.toggle('error', !!fout); status.hidden = !tekst; };

  const form = $('aanmelden');
  const formMsg = form.querySelector('.form-msg');
  const formZeg = (tekst, fout) => { formMsg.textContent = tekst; formMsg.classList.toggle('error', !!fout); formMsg.hidden = !tekst; };
  const grid = $('spot-grid');

  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase || !window.supabase.createClient) {
    zeg(cfg.supabaseUrl ? 'De aanmeldmodule kon niet geladen worden. Controleer je internetverbinding en probeer het opnieuw.' : 'Aanmelden is nog niet geopend.', !!cfg.supabaseUrl);
    $('login-twitch').disabled = true;
    $('spot-count').textContent = 'De lobby is nog niet geopend.';
    return;
  }
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);

  let sessie = null, aanmelding = null, spots = [], bezig = false;

  // Foutmelding na terugkomen van Twitch (bijvoorbeeld als je op Annuleren klikte)
  const terug = new URLSearchParams(location.hash.slice(1) + '&' + location.search.slice(1));
  if (terug.get('error')) zeg('Inloggen met Twitch lukte niet: ' + (terug.get('error_description') || terug.get('error')), true);

  const meta = () => (sessie && sessie.user && sessie.user.user_metadata) || {};
  const twitchNaam = () => { const m = meta(); return m.nickname || m.preferred_username || m.name || m.full_name || 'onbekend'; };

  // ---------- stappenbalk ----------
  function stappen() {
    const nu = !sessie ? 1 : !aanmelding ? 2 : 3;
    const klaar = { 1: !!sessie, 2: !!aanmelding, 3: spots.some(s => s.van_mij) };
    document.querySelectorAll('.aan-steps li').forEach(li => {
      const n = +li.dataset.step;
      li.classList.toggle('klaar', klaar[n]);
      li.classList.toggle('nu', n === nu && !klaar[n]);
      if (n === nu && !klaar[n]) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  }

  // ---------- stap 1: inloggen ----------
  $('login-twitch').addEventListener('click', async e => {
    const knop = e.currentTarget; knop.disabled = true;
    const { error } = await db.auth.signInWithOAuth({ provider: 'twitch', options: { redirectTo: location.origin + location.pathname } });
    if (error) { knop.disabled = false; zeg('Inloggen met Twitch lukte niet. Probeer het opnieuw.', true); }
  });
  $('login-uitloggen').addEventListener('click', async () => { await db.auth.signOut(); location.reload(); });

  function toonLogin() {
    $('login-uit').hidden = !!sessie;
    $('login-aan').hidden = !sessie;
    if (!sessie) return;
    $('login-naam').textContent = twitchNaam();
    const foto = meta().avatar_url || meta().picture;
    $('login-foto').hidden = !foto;
    if (foto) $('login-foto').src = foto;
    // het knopje in het menu meteen bijwerken
    const chip = document.querySelector('.nav-login');
    if (chip) {
      chip.replaceChildren();
      if (foto) { const img = document.createElement('img'); img.src = foto; img.alt = ''; chip.appendChild(img); }
      chip.append(twitchNaam());
    }
  }

  // ---------- stap 2: gegevens ----------
  async function laadAanmelding() {
    aanmelding = null;
    if (!sessie) return;
    const { data, error } = await db.from('aanmeldingen')
      .select('naam, minecraft, discord, kanaal, camera, aangemaakt_op')
      .eq('user_id', sessie.user.id).maybeSingle();
    if (error) { zeg('Je aanmelding ophalen lukte niet. Vernieuw de pagina.', true); return; }
    aanmelding = data;
  }

  function toonGegevens() {
    $('gegevens-slot').hidden = !!sessie;
    form.hidden = !sessie || !!aanmelding;
    $('gegevens-klaar').hidden = !aanmelding;
    if (sessie && !aanmelding && !form.kanaal.value) form.kanaal.value = 'https://www.twitch.tv/' + twitchNaam();
    if (!aanmelding) return;
    const rij = (k, v) => { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; return [dt, dd]; };
    $('gegevens-klaar').replaceChildren(
      ...rij('Status', 'Je aanmelding is binnen'),
      ...rij('Naam', aanmelding.naam),
      ...rij('Minecraft', aanmelding.minecraft),
      ...rij('Discord', aanmelding.discord),
      ...rij('Kanaal', aanmelding.kanaal),
      ...rij('Camera', aanmelding.camera ? 'Ja' : 'Nee')
    );
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!sessie) { formZeg('Log eerst in met Twitch.', true); return; }
    const velden = [...form.querySelectorAll('input:not([name=website])')];
    velden.forEach(f => f.classList.toggle('invalid', !f.checkValidity()));
    const fout = velden.find(f => !f.checkValidity());
    if (fout) { formZeg('Vul alle verplichte velden goed in.', true); fout.focus(); return; }
    if (form.website.value) { formZeg('Bedankt! Je aanmelding is binnen.'); return; }   // spambot

    const knop = form.querySelector('button[type=submit]'); knop.disabled = true;
    const { error } = await db.from('aanmeldingen').insert({
      naam: form.naam.value.trim(),
      minecraft: form.minecraft.value.trim(),
      discord: form.discord.value.trim(),
      email: form.email.value.trim(),
      kanaal: form.kanaal.value.trim(),
      microfoon: form.microfoon.checked,
      camera: form.camera.checked,
      voorwaarden_akkoord: form.regels.checked,
      voorwaarden_versie: cfg.voorwaardenVersie || ''
    });
    knop.disabled = false;
    if (error) {
      const m = (error.message || '') + ' ' + (error.details || '');
      if (error.code === '23505' && /minecraft/i.test(m)) formZeg('Met deze Minecraft-naam is al iemand aangemeld.', true);
      else if (error.code === '23505' && /email/i.test(m)) formZeg('Met dit e-mailadres is al iemand aangemeld.', true);
      else if (error.code === '23505') formZeg('Met dit Twitch-account ben je al aangemeld.', true);
      else formZeg('Versturen lukte niet. Probeer het later opnieuw.', true);
      return;
    }
    formZeg('');
    await laadAanmelding();
    alles();
    zeg('Bedankt! Je aanmelding is binnen. Kies nu je spot in de lobby.');
    $('stap-spot').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  form.addEventListener('input', e => e.target.classList.remove('invalid'));

  // ---------- stap 3: spots ----------
  async function laadSpots() {
    const { data, error } = await db.rpc('spots_lijst');
    if (error) { $('spot-count').textContent = 'De spots laden lukte niet.'; return; }
    spots = data || [];
    toonSpots();
    stappen();
  }

  function toonSpots() {
    const mijn = spots.find(s => s.van_mij);
    const vrij = spots.filter(s => !s.bezet).length;
    const magKiezen = !!sessie && !!aanmelding && !mijn;
    const alleenVrij = $('spot-alleen-vrij').checked;

    $('spot-count').innerHTML = '';
    const b = document.createElement('b'); b.textContent = vrij;
    $('spot-count').append(b, ` van de ${spots.length} spots vrij`);

    $('spot-slot').hidden = magKiezen || !!mijn;
    $('spot-mijn').hidden = !mijn;
    if (mijn) $('spot-mijn').textContent = `Jouw spot: ${mijn.naam} (nummer ${mijn.nummer}). Deze keuze is definitief.`;

    grid.replaceChildren(...spots.filter(s => !alleenVrij || !s.bezet || s.van_mij).map(s => {
      const li = document.createElement('li');
      const knop = document.createElement('button');
      knop.type = 'button';
      knop.className = 'spot' + (s.van_mij ? ' mijn' : s.bezet ? ' bezet' : '');
      knop.disabled = s.bezet || !magKiezen;
      const nr = document.createElement('span'); nr.className = 'spot-nr'; nr.textContent = String(s.nummer).padStart(2, '0');
      const naam = document.createElement('span'); naam.className = 'spot-naam'; naam.textContent = s.naam;
      const st = document.createElement('span'); st.className = 'spot-st'; st.textContent = s.van_mij ? 'Jouw spot' : s.bezet ? 'Bezet' : 'Vrij';
      knop.append(nr, naam, st);
      knop.setAttribute('aria-label', `${s.naam}: ${st.textContent}`);
      if (!knop.disabled) knop.addEventListener('click', () => vraagSpot(s));
      li.appendChild(knop);
      return li;
    }));
  }
  $('spot-alleen-vrij').addEventListener('change', toonSpots);

  const dialog = $('spot-dialog');
  let gekozen = null;
  function vraagSpot(s) {
    gekozen = s;
    $('spot-dialog-nr').textContent = s.nummer;
    $('spot-dialog-naam').textContent = s.naam;
    if (dialog.showModal) dialog.showModal();
    else if (confirm(`${s.naam} kiezen? Dit is definitief.`)) kies();
  }
  dialog.addEventListener('close', () => { if (dialog.returnValue === 'ja') kies(); });

  const FOUTEN = {
    bezet: 'Iemand was je net voor: deze spot is al bezet. Kies een andere.',
    al_gekozen: 'Je hebt al een spot gekozen.',
    niet_aangemeld: 'Meld je eerst aan (stap 2).',
    niet_ingelogd: 'Log eerst in met Twitch.',
    bestaat_niet: 'Deze spot bestaat niet.'
  };
  async function kies() {
    if (!gekozen || bezig) return;
    bezig = true;
    const s = gekozen; gekozen = null;
    const { error } = await db.rpc('kies_spot', { p_nummer: s.nummer });
    bezig = false;
    if (error) {
      const sleutel = Object.keys(FOUTEN).find(k => (error.message || '').includes(k));
      zeg(sleutel ? FOUTEN[sleutel] : 'Kiezen lukte niet. Probeer het opnieuw.', true);
    } else {
      zeg(`Gelukt! ${s.naam} is nu jouw spot.`);
    }
    await laadSpots();
  }

  // ---------- alles bijwerken ----------
  function alles() { toonLogin(); toonGegevens(); toonSpots(); stappen(); }

  async function start() {
    const { data } = await db.auth.getSession();
    sessie = data.session;
    if (sessie && location.hash.includes('access_token')) history.replaceState(null, '', location.pathname);
    await laadAanmelding();
    alles();
    await laadSpots();
  }
  db.auth.onAuthStateChange((evt, s) => {
    if (evt === 'SIGNED_IN' && !sessie) { sessie = s; laadAanmelding().then(() => { alles(); laadSpots(); }); }
    if (evt === 'SIGNED_OUT') { sessie = null; aanmelding = null; alles(); laadSpots(); }
  });

  // Spots blijven actueel: elke 20 seconden, en meteen als je terugkomt op het tabblad
  setInterval(() => { if (!document.hidden && !bezig) laadSpots(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) laadSpots(); });

  start();
})();
