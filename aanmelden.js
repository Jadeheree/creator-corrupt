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

  // Socials: losse vakjes met platform en link, maximaal 6 (zelfde regels als in de database)
  const PLATFORMS = [['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['kick', 'Kick'], ['x', 'X'], ['twitch', 'Twitch'], ['anders', 'Anders']];
  const PLATFORM_NAAM = Object.fromEntries(PLATFORMS);
  const MAX_SOCIALS = 6;
  function socialsVak(veld) {
    const lijst = veld.querySelector('.soc-lijst'), plus = veld.querySelector('.soc-plus');
    const bij = () => { plus.hidden = lijst.children.length >= MAX_SOCIALS; };
    function rij(platform, url) {
      const li = document.createElement('li');
      li.className = 'soc-rij';
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', 'Platform');
      PLATFORMS.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); });
      sel.value = PLATFORM_NAAM[platform] ? platform : 'youtube';
      const inp = document.createElement('input');
      inp.type = 'url'; inp.required = true; inp.maxLength = 200; inp.pattern = 'https://\\S+';
      inp.placeholder = 'https://...'; inp.value = url || '';
      inp.setAttribute('aria-label', 'Link');
      inp.title = 'Een volledige link die begint met https://';
      inp.addEventListener('input', () => inp.classList.remove('invalid'));
      const weg = document.createElement('button');
      weg.type = 'button'; weg.className = 'soc-weg'; weg.textContent = '×';
      weg.setAttribute('aria-label', 'Deze social weghalen');
      weg.onclick = () => { li.remove(); bij(); };
      li.append(sel, inp, weg);
      lijst.appendChild(li);
      bij();
      return inp;
    }
    plus.addEventListener('click', () => { if (lijst.children.length < MAX_SOCIALS) rij('youtube', '').focus(); });
    return {
      zet(waarden) { lijst.replaceChildren(); (Array.isArray(waarden) ? waarden : []).slice(0, MAX_SOCIALS).forEach(s => rij(s.platform, s.url)); bij(); },
      waarden: () => [...lijst.children].map(li => ({ platform: li.querySelector('select').value, url: li.querySelector('input').value.trim() })).filter(s => s.url)
    };
  }
  const socialsNieuw = socialsVak(form.querySelector('[data-socials]'));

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
      .select('naam, minecraft, discord, email, kanaal, camera, andere_smp, andere_smp_naam, socials, status, voorwaarden_akkoord, voorwaarden_versie, aangemaakt_op')
      .eq('user_id', sessie.user.id).maybeSingle();
    if (error) { zeg('Je aanmelding ophalen lukte niet. Vernieuw de pagina.', true); return; }
    aanmelding = data;
  }

  const STATUS = {
    nieuw: 'Binnen, we bekijken je aanmelding',
    geaccepteerd: 'Geaccepteerd! Plan hieronder je introductiecall',
    afgewezen: 'Helaas, je bent deze keer niet gekozen'
  };

  const fmtDatum = t => new Date(t).toLocaleDateString('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'long', year: 'numeric' });
  function regelsTekst(a) {
    if (!a.voorwaarden_akkoord) return 'Niet geaccepteerd';
    const oud = cfg.voorwaardenVersie && a.voorwaarden_versie !== cfg.voorwaardenVersie;
    return `Geaccepteerd op ${fmtDatum(a.aangemaakt_op)} (versie ${a.voorwaarden_versie})` + (oud ? '. Let op: de regels zijn sindsdien aangepast.' : '');
  }

  function toonGegevens() {
    $('gegevens-slot').hidden = !!sessie;
    form.hidden = !sessie || !!aanmelding;
    const bewerken = !!aanmelding && !wijzigForm.hidden;
    $('gegevens-klaar').hidden = !aanmelding || bewerken;
    $('gegevens-acties').hidden = !aanmelding || bewerken;
    if (!aanmelding) wijzigForm.hidden = true;
    if (sessie && !aanmelding && !form.kanaal.value) form.kanaal.value = 'https://www.twitch.tv/' + twitchNaam();
    toonAfspraak();
    if (!aanmelding) return;
    const rij = (k, v) => { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; return [dt, dd]; };
    $('gegevens-klaar').dataset.status = aanmelding.status || 'nieuw';
    $('gegevens-klaar').replaceChildren(
      ...rij('Status', STATUS[aanmelding.status] || STATUS.nieuw),
      ...rij('Naam', aanmelding.naam),
      ...rij('Minecraft', aanmelding.minecraft),
      ...rij('Discord', aanmelding.discord),
      ...rij('E-mail', aanmelding.email || '–'),
      ...rij('Kanaal', aanmelding.kanaal),
      ...rij('Socials', (aanmelding.socials || []).map(s => (PLATFORM_NAAM[s.platform] || s.platform) + ': ' + s.url).join('\n') || 'Geen'),
      ...rij('Camera', aanmelding.camera ? 'Ja' : 'Nee'),
      ...rij('Andere SMP', aanmelding.andere_smp ? 'Ja: ' + (aanmelding.andere_smp_naam || '') : 'Nee'),
      ...rij('Regels', regelsTekst(aanmelding))
    );
  }

  // ---------- andere SMP: het vak "Welke SMP?" verschijnt pas als je het vinkje aanzet ----------
  function smpVak(f) {
    const vak = f.querySelector('.aan-smp'), veld = f.andere_smp_naam;
    const toon = () => { vak.hidden = !f.andere_smp.checked; veld.required = f.andere_smp.checked; if (!f.andere_smp.checked) veld.classList.remove('invalid'); };
    f.andere_smp.addEventListener('change', () => { toon(); if (f.andere_smp.checked) veld.focus(); });
    return { toon, zet(aan, naam) { f.andere_smp.checked = !!aan; veld.value = naam || ''; toon(); } };
  }
  const smpNieuw = smpVak(form);

  // ---------- gegevens aanpassen ----------
  const wijzigForm = $('wijzig-form');
  const wijzigMsg = wijzigForm.querySelector('.form-msg');
  const wijzigZeg = (tekst, fout) => { wijzigMsg.textContent = tekst; wijzigMsg.classList.toggle('error', !!fout); wijzigMsg.hidden = !tekst; };
  const socialsWijzig = socialsVak(wijzigForm.querySelector('[data-socials]'));
  const smpWijzig = smpVak(wijzigForm);
  $('gegevens-wijzig').addEventListener('click', () => {
    if (!aanmelding) return;
    ['naam', 'minecraft', 'discord', 'email', 'kanaal'].forEach(k => { wijzigForm[k].value = aanmelding[k] || ''; wijzigForm[k].classList.remove('invalid'); });
    wijzigForm.camera.checked = !!aanmelding.camera;
    smpWijzig.zet(aanmelding.andere_smp, aanmelding.andere_smp_naam);
    socialsWijzig.zet(aanmelding.socials);
    wijzigZeg('');
    wijzigForm.hidden = false;
    toonGegevens();
    wijzigForm.naam.focus();
  });
  $('wijzig-annuleer').addEventListener('click', () => { wijzigForm.hidden = true; toonGegevens(); $('gegevens-wijzig').focus(); });
  wijzigForm.addEventListener('input', e => e.target.classList.remove('invalid'));
  wijzigForm.addEventListener('submit', async e => {
    e.preventDefault();
    const velden = [...wijzigForm.querySelectorAll('input[type=text], input[type=email], input[type=url]')];
    velden.forEach(f => f.classList.toggle('invalid', !f.checkValidity()));
    const fout = velden.find(f => !f.checkValidity());
    if (fout) { wijzigZeg('Vul alle verplichte velden goed in.', true); fout.focus(); return; }
    const knop = wijzigForm.querySelector('button[type=submit]'); knop.disabled = true;
    wijzigZeg('Opslaan…');
    const { error } = await db.rpc('wijzig_aanmelding', {
      p_naam: wijzigForm.naam.value.trim(),
      p_minecraft: wijzigForm.minecraft.value.trim(),
      p_discord: wijzigForm.discord.value.trim(),
      p_email: wijzigForm.email.value.trim(),
      p_kanaal: wijzigForm.kanaal.value.trim(),
      p_camera: wijzigForm.camera.checked,
      p_socials: socialsWijzig.waarden()
    });
    if (!error) {
      const smp = await db.rpc('wijzig_andere_smp', { p_andere_smp: wijzigForm.andere_smp.checked, p_naam: wijzigForm.andere_smp_naam.value.trim() });
      if (smp.error) { knop.disabled = false; wijzigZeg('Je andere SMP opslaan lukte niet. Probeer het later opnieuw.', true); return; }
    }
    knop.disabled = false;
    if (error) {
      const m = (error.message || '') + ' ' + (error.details || '');
      if (error.code === '23505' && /minecraft/i.test(m)) wijzigZeg('Met deze Minecraft-naam is al iemand aangemeld.', true);
      else if (error.code === '23505' && /email/i.test(m)) wijzigZeg('Met dit e-mailadres is al iemand aangemeld.', true);
      else if (/socials/i.test(m)) wijzigZeg('Controleer je socials: elke link moet beginnen met https://.', true);
      else wijzigZeg('Opslaan lukte niet. Probeer het later opnieuw.', true);
      return;
    }
    await laadAanmelding();
    wijzigForm.hidden = true;
    toonGegevens();
    zeg('Je gegevens zijn aangepast.');
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!sessie) { formZeg('Log eerst in met Twitch.', true); return; }
    const velden = [...form.querySelectorAll('input:not([name=website])')];
    velden.forEach(f => f.classList.toggle('invalid', !f.checkValidity()));
    const fout = velden.find(f => !f.checkValidity());
    if (fout) { formZeg('Vul alle verplichte velden goed in.', true); fout.focus(); return; }
    const nietAkkoord = DOCS.find(d => !form[d.id].checked);
    if (nietAkkoord) {
      const v = form[nietAkkoord.id], titel = nietAkkoord.titel;
      formZeg(v.disabled ? `Lees eerst ${titel} tot het einde en geef daarna akkoord.` : `Geef akkoord op ${titel}.`, true);
      (v.disabled ? nietAkkoord.box : v).focus();
      return;
    }
    if (form.website.value) { formZeg('Bedankt! Je aanmelding is binnen.'); return; }   // spambot

    const knop = form.querySelector('button[type=submit]'); knop.disabled = true;
    const rij = {
      naam: form.naam.value.trim(),
      minecraft: form.minecraft.value.trim(),
      discord: form.discord.value.trim(),
      email: form.email.value.trim(),
      kanaal: form.kanaal.value.trim(),
      microfoon: form.microfoon.checked,
      camera: form.camera.checked,
      andere_smp: form.andere_smp.checked,
      andere_smp_naam: form.andere_smp.checked ? form.andere_smp_naam.value.trim() : null,
      socials: socialsNieuw.waarden(),
      voorwaarden_akkoord: form.voorwaarden.checked,
      spelregels_akkoord: form.spelregels.checked,
      voorwaarden_versie: cfg.voorwaardenVersie || ''
    };
    let { error } = await db.from('aanmeldingen').insert(rij);
    // Is onderdeel 23 nog niet gedraaid, dan bestaat de kolom spelregels_akkoord nog niet: zonder die kolom opnieuw proberen
    if (error && /spelregels_akkoord/.test((error.message || '') + (error.details || ''))) {
      const { spelregels_akkoord, ...zonder } = rij;
      ({ error } = await db.from('aanmeldingen').insert(zonder));
    }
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
    await laadTijden();
    await laadOpmerkingen();
    alles();
    zeg('Bedankt! Je aanmelding is binnen. Kies nu je spot in de lobby.');
    $('stap-spot').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  form.addEventListener('input', e => e.target.classList.remove('invalid'));

  // Voorwaarden en spelregels: per document kan akkoord geven pas als je tot het einde hebt gescrold
  const DOCS = [...form.querySelectorAll('.aan-regels-wrap[data-doc]')].map(wrap => ({
    id: wrap.dataset.doc, wrap,
    titel: wrap.querySelector('h4').lastChild.textContent.trim().toLowerCase(),
    box: wrap.querySelector('.aan-regels'), hint: wrap.querySelector('.regels-hint'), status: wrap.querySelector('.regel-status')
  }));
  function regelsGelezen() {
    DOCS.forEach(d => {
      const v = form[d.id];
      if (v.disabled && d.box.offsetParent && d.box.scrollHeight && d.box.scrollTop + d.box.clientHeight >= d.box.scrollHeight - 24) {
        v.disabled = false;
        d.hint.textContent = 'Gelezen. Zet het vinkje hieronder om akkoord te geven.';
        d.hint.classList.add('ok');
      }
      regelStatus(d);
    });
  }
  function regelStatus(d) {
    const v = form[d.id];
    const s = v.disabled ? 'lezen' : v.checked ? 'akkoord' : 'gelezen';
    const volg = ['lezen', 'gelezen', 'akkoord'], i = volg.indexOf(s);
    d.status.querySelectorAll('li').forEach((li, k) => {
      li.classList.toggle('klaar', k < i || (s === 'akkoord' && k === i));
      li.classList.toggle('nu', k === i && s !== 'akkoord');
    });
    d.status.dataset.s = s;
  }
  DOCS.forEach(d => {
    d.box.addEventListener('scroll', regelsGelezen, { passive: true });
    form[d.id].addEventListener('change', () => regelStatus(d));
    regelStatus(d);
  });
  new MutationObserver(regelsGelezen).observe(form, { attributes: true, attributeFilter: ['hidden'] });

  // ---------- introductiecall (na acceptatie) ----------
  let tijden = [], lijstOpen = false;
  const fmtTijd = t => new Date(t).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const fmtDag = t => new Date(t).toLocaleDateString('nl-NL', { timeZone: 'Europe/Amsterdam', weekday: 'long', day: 'numeric', month: 'long' });
  const fmtUur = t => new Date(t).toLocaleTimeString('nl-NL', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit' });

  async function laadTijden() {
    tijden = [];
    if (!aanmelding || aanmelding.status !== 'geaccepteerd') return;
    const { data, error } = await db.rpc('afspraak_tijden_lijst');
    if (error) { $('afspraak-tekst').textContent = 'De tijden laden lukte niet. Vernieuw de pagina.'; return; }
    tijden = data || [];
  }

  function toonAfspraak() {
    const blok = $('afspraak');
    blok.hidden = !aanmelding;
    if (!aanmelding) return;
    const ok = aanmelding.status === 'geaccepteerd';
    const mijn = tijden.find(t => t.van_mij);
    const vrij = tijden.filter(t => !t.bezet);
    const plan = $('afspraak-plan');

    $('afspraak-tekst').textContent = !ok
      ? (aanmelding.status === 'afgewezen' ? 'Je aanmelding is niet geaccepteerd, dus er is geen introductiecall.' : 'Zodra we je aanmelding hebben geaccepteerd, kun je hier een afspraak met ons inplannen voor de introductiecall.')
      : mijn ? 'Je afspraak staat. Tot dan!' : vrij.length ? 'Kies een moment voor de introductiecall met ons.' : 'Er zijn nu geen vrije tijden. Kijk later nog eens, we zetten er nieuwe klaar.';
    $('afspraak-mijn').hidden = !mijn;
    if (mijn) $('afspraak-mijn').textContent = `Je afspraak: ${fmtTijd(mijn.begint_op)} (${mijn.duur_min} minuten).`;
    plan.hidden = !!mijn || aanmelding.status === 'afgewezen';
    plan.disabled = !ok || !vrij.length;
    plan.textContent = lijstOpen ? 'Tijden verbergen' : 'Plan een afspraak met ons';
    plan.setAttribute('aria-expanded', String(lijstOpen));
    $('afspraak-annuleer').hidden = !mijn || new Date(mijn.begint_op) <= new Date();
    $('afspraak-lijst').hidden = !ok || !!mijn || !lijstOpen;

    if (!ok || mijn || !lijstOpen) return;
    const perDag = new Map();
    tijden.forEach(t => { const d = fmtDag(t.begint_op); if (!perDag.has(d)) perDag.set(d, []); perDag.get(d).push(t); });
    $('afspraak-lijst').replaceChildren(...[...perDag].map(([dag, lijst]) => {
      const groep = document.createElement('div'); groep.className = 'afspraak-dag';
      const h = document.createElement('h5'); h.textContent = dag;
      const ul = document.createElement('ul');
      lijst.forEach(t => {
        const li = document.createElement('li');
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'afspraak-tijd' + (t.bezet ? ' bezet' : '');
        b.disabled = t.bezet;
        b.textContent = fmtUur(t.begint_op);
        b.title = t.bezet ? 'Bezet' : `${t.duur_min} minuten`;
        b.setAttribute('aria-label', `${dag} ${fmtUur(t.begint_op)}: ${t.bezet ? 'bezet' : 'vrij'}`);
        if (!t.bezet) b.addEventListener('click', () => vraagTijd(t));
        li.appendChild(b); ul.appendChild(li);
      });
      groep.append(h, ul);
      return groep;
    }));
  }

  $('afspraak-plan').addEventListener('click', async () => { lijstOpen = !lijstOpen; if (lijstOpen) await laadTijden(); toonAfspraak(); });

  const tijdDialog = $('afspraak-dialog');
  let gekozenTijd = null;
  function vraagTijd(t) {
    gekozenTijd = t;
    $('afspraak-dialog-tijd').textContent = fmtTijd(t.begint_op);
    if (tijdDialog.showModal) tijdDialog.showModal();
    else if (confirm(`Afspraak op ${fmtTijd(t.begint_op)} inplannen?`)) kiesTijd();
  }
  tijdDialog.addEventListener('close', () => { if (tijdDialog.returnValue === 'ja') kiesTijd(); });

  const AFSPRAAK_FOUTEN = {
    bezet: 'Iemand was je net voor: deze tijd is al bezet. Kies een andere.',
    al_gepland: 'Je hebt al een afspraak.',
    niet_geaccepteerd: 'Je kunt pas een afspraak plannen als je aanmelding is geaccepteerd.',
    geen_afspraak: 'Deze afspraak kan niet meer geannuleerd worden.'
  };
  const afspraakFout = error => { const k = Object.keys(AFSPRAAK_FOUTEN).find(k => (error.message || '').includes(k)); zeg(k ? AFSPRAAK_FOUTEN[k] : 'Dat lukte niet. Probeer het opnieuw.', true); };

  async function kiesTijd() {
    if (!gekozenTijd) return;
    const t = gekozenTijd; gekozenTijd = null;
    const { error } = await db.rpc('kies_afspraak', { p_id: t.id });
    if (error) afspraakFout(error);
    else { lijstOpen = false; zeg(`Gelukt! Je afspraak staat op ${fmtTijd(t.begint_op)}.`); }
    await laadTijden(); toonAfspraak();
  }

  $('afspraak-annuleer').addEventListener('click', async () => {
    const mijn = tijden.find(t => t.van_mij);
    if (!mijn || !confirm(`Je afspraak op ${fmtTijd(mijn.begint_op)} annuleren? Daarna kun je een nieuwe tijd kiezen.`)) return;
    const { error } = await db.rpc('afspraak_annuleren');
    if (error) afspraakFout(error); else zeg('Je afspraak is geannuleerd. Je kunt een nieuwe tijd kiezen.');
    await laadTijden(); toonAfspraak();
  });

  // ---------- stap 3: spots ----------
  async function laadSpots() {
    if (!sessie) { spots = []; return; }   // de lobby is alleen zichtbaar als je bent ingelogd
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

  // ---------- opmerkingen aan de organisatie ----------
  const opmForm = $('opm-form'), opmTekst = $('opm-tekst');
  const opmZeg = (tekst, fout) => { const m = $('opm-msg'); m.textContent = tekst; m.classList.toggle('error', !!fout); m.hidden = !tekst; };
  let opmerkingen = [];
  async function laadOpmerkingen() {
    opmerkingen = [];
    if (!sessie || !aanmelding) return;
    const { data, error } = await db.from('opmerkingen').select('id, tekst, aangemaakt_op, gelezen').eq('user_id', sessie.user.id).order('aangemaakt_op', { ascending: false });
    if (!error) opmerkingen = data || [];
  }
  const fmtMoment = t => new Date(t).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function toonOpmerkingen() {
    const mag = !!(sessie && aanmelding);
    $('opm-slot').hidden = mag;
    opmForm.hidden = !mag;
    $('opm-eigen').hidden = !mag || !opmerkingen.length;
    $('opm-lijst').replaceChildren(...opmerkingen.map(o => {
      const li = document.createElement('li');
      const kop = document.createElement('div'); kop.className = 'aan-opm-meta';
      const wanneer = document.createElement('span'); wanneer.textContent = fmtMoment(o.aangemaakt_op);
      const st = document.createElement('span'); st.className = 'aan-opm-st' + (o.gelezen ? ' gelezen' : '');
      st.textContent = o.gelezen ? 'Gelezen door ons' : 'Verstuurd';
      kop.append(wanneer, st);
      const p = document.createElement('p'); p.textContent = o.tekst;
      li.append(kop, p);
      return li;
    }));
  }
  opmTekst.addEventListener('input', () => { $('opm-teller').textContent = opmTekst.value.length + ' / 2000'; });
  opmForm.addEventListener('submit', async e => {
    e.preventDefault();
    const tekst = opmTekst.value.trim();
    if (!tekst) { opmZeg('Schrijf eerst je opmerking.', true); opmTekst.focus(); return; }
    const knop = opmForm.querySelector('button[type=submit]'); knop.disabled = true; opmZeg('Versturen…');
    const { error } = await db.from('opmerkingen').insert({ tekst });
    knop.disabled = false;
    if (error) {
      opmZeg((error.message || '').includes('te_veel') ? 'Je hebt net al een paar opmerkingen gestuurd. Probeer het over een uur opnieuw.' : 'Versturen lukte niet. Probeer het opnieuw.', true);
      return;
    }
    opmTekst.value = ''; $('opm-teller').textContent = '0 / 2000';
    opmZeg('Verstuurd! We lezen je opmerking zo snel mogelijk.');
    await laadOpmerkingen(); toonOpmerkingen();
  });

  // ---------- alles bijwerken ----------
  function alles() {
    // Uitgelogd zie je alleen het inlogblok
    document.querySelector('.aan-steps').hidden = !sessie;
    $('stap-gegevens').hidden = !sessie;
    $('stap-spot').hidden = !sessie;
    $('stap-opmerking').hidden = !sessie;
    toonLogin(); toonGegevens(); toonSpots(); toonOpmerkingen(); stappen();
  }

  // Beheerders gaan na het inloggen meteen naar beheer, tenzij ze bewust de aanmeldpagina kozen
  const alsCreator = new URLSearchParams(location.search).get('als') === 'creator';
  async function beheerCheck() {
    if (!sessie) return false;
    const { data, error } = await db.from('beheerders').select('naam').eq('user_id', sessie.user.id).maybeSingle();
    let isBeheer = !!(data && !error);
    if (!isBeheer) {   // staff gaat ook meteen naar beheer
      const s = await db.from('staff').select('naam').eq('user_id', sessie.user.id).maybeSingle();
      isBeheer = !!(s.data && !s.error);
    }
    try { localStorage.setItem('cc-beheer', isBeheer ? '1' : '0'); } catch {}
    if (isBeheer && !alsCreator) { location.replace('beheer.html'); return true; }
    $('aan-beheer').hidden = !isBeheer;
    return false;
  }

  async function start() {
    const { data } = await db.auth.getSession();
    sessie = data.session;
    if (sessie && location.hash.includes('access_token')) history.replaceState(null, '', location.pathname + location.search);
    if (await beheerCheck()) return;
    await laadAanmelding();
    await laadTijden();
    await laadOpmerkingen();
    alles();
    await laadSpots();
  }
  db.auth.onAuthStateChange((evt, s) => {
    if (evt === 'SIGNED_IN' && !sessie) {
      sessie = s;
      beheerCheck().then(weg => { if (!weg) laadAanmelding().then(laadTijden).then(laadOpmerkingen).then(() => { alles(); laadSpots(); }); });
    }
    if (evt === 'SIGNED_OUT') { sessie = null; aanmelding = null; spots = []; tijden = []; opmerkingen = []; alles(); }
  });

  // Spots blijven actueel: elke 20 seconden, en meteen als je terugkomt op het tabblad
  setInterval(() => { if (!document.hidden && !bezig) laadSpots(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) laadSpots(); });

  start();
})();
