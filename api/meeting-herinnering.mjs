// Creator Corrupt: stuurt een dag voor elke meeting een herinnering per Discord-DM naar de genodigden,
// en een herinnering in het Discord-kanaal meeting (via de database, supabase-onderdeel21.sql).
// GET  wordt elke dag aangeroepen door Vercel Cron (zie vercel.json): alle meetings van vandaag en morgen
//      waarvoor nog geen herinnering is verstuurd, krijgen er nu een.
// POST met de inlog van een beheerder en {"test_lid": id}: stuurt een test-DM naar één persoon (knop in Beheer > Meetings).
// Environment Variables in Vercel (nooit in deze code):
//   DISCORD_BOT_TOKEN          de token van de bot (dezelfde als voor Detective)
//   SUPABASE_SERVICE_ROLE_KEY  Supabase > Project Settings > API Keys > service_role / secret key (geheim!)
//   CRON_SECRET                (aanbevolen) een lang willekeurig wachtwoord; Vercel stuurt het mee met de dagelijkse aanroep

const SUPABASE_URL = 'https://qrigjgfuazatfjuxfehr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_GY3HZk_a0wlLiwGV6vnXoQ_WBIEzvzb'; // publieke sleutel, staat ook in config.js
const SITE = 'https://creator-corrupt.vercel.app';
const TZ = 'Europe/Amsterdam';

export const config = { maxDuration: 60 };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const schoon = v => String(v || '').trim().replace(/^["']|["']$/g, '');
const botToken = () => schoon(process.env.DISCORD_BOT_TOKEN).replace(/^Bot\s+/i, '');
const serviceKey = () => schoon(process.env.SUPABASE_SERVICE_ROLE_KEY);

// Datum in Nederlandse tijd als jjjj-mm-dd
const dagVan = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const fmtTijd = d => new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
const fmtDag = d => new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(d);

async function db(pad, opties = {}) {
  const key = serviceKey();
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${pad}`, {
    ...opties,
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...(opties.headers || {}) }
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error((data && data.message) || 'supabase ' + r.status), { status: r.status });
  return data;
}

// Een DM sturen: eerst het DM-kanaal met die persoon openen, dan het bericht erin zetten
async function dm(discordId, inhoud) {
  const bot = botToken();
  const kop = { Authorization: 'Bot ' + bot, 'Content-Type': 'application/json' };
  for (let poging = 0; poging < 3; poging++) {
    const k = await fetch('https://discord.com/api/v10/users/@me/channels', { method: 'POST', headers: kop, body: JSON.stringify({ recipient_id: discordId }) });
    if (k.status === 429) { const w = await k.json().catch(() => ({})); await new Promise(z => setTimeout(z, Math.min(5000, (w.retry_after || 1) * 1000))); continue; }
    if (!k.ok) return { ok: false, fout: k.status === 401 ? 'bot-token klopt niet' : 'DM openen lukte niet (' + k.status + ')' };
    const kanaal = await k.json();
    const m = await fetch(`https://discord.com/api/v10/channels/${kanaal.id}/messages`, {
      method: 'POST', headers: kop, body: JSON.stringify({ ...inhoud, allowed_mentions: { parse: [] } })
    });
    if (m.status === 429) { const w = await m.json().catch(() => ({})); await new Promise(z => setTimeout(z, Math.min(5000, (w.retry_after || 1) * 1000))); continue; }
    if (!m.ok) return { ok: false, fout: m.status === 403 ? 'DM geweigerd (zit niet in dezelfde server als de bot, of DM\'s van serverleden staan uit)' : 'versturen lukte niet (' + m.status + ')' };
    return { ok: true };
  }
  return { ok: false, fout: 'Discord is even te druk' };
}

function bericht(meeting, test) {
  const start = new Date(meeting.begint_op);
  const wanneer = dagVan(start) === dagVan(new Date()) ? 'vandaag' : 'morgen';
  const velden = [
    { name: 'Wanneer', value: `${fmtDag(start)} om ${fmtTijd(start)} (${meeting.duur_min} min)`, inline: false }
  ];
  if (meeting.plek) velden.push({ name: 'Waar', value: meeting.plek.slice(0, 1000), inline: false });
  if (meeting.wie && meeting.wie.length) velden.push({ name: 'Wie', value: meeting.wie.join(', ').slice(0, 1000), inline: false });
  return {
    content: test ? '🔔 Dit is een test-herinnering van Creator Corrupt. Zo ziet een herinnering voor een meeting eruit.' : `⏰ Herinnering: ${wanneer} om ${fmtTijd(start)} is er een meeting.`,
    embeds: [{
      title: meeting.titel.slice(0, 250),
      description: (meeting.omschrijving || '').slice(0, 3000) || undefined,
      color: 9129471,
      fields: velden,
      url: SITE + '/beheer',
      footer: { text: 'Creator Corrupt · meetings' }
    }]
  };
}

// Dagelijks: herinneringen voor meetings van vandaag (nog niet begonnen) en morgen
export async function GET(request) {
  const geheim = schoon(process.env.CRON_SECRET);
  if (geheim && (request.headers.get('authorization') || '') !== 'Bearer ' + geheim) return json({ fout: 'Geen toegang.' }, 401);
  const mist = [];
  if (!botToken()) mist.push('DISCORD_BOT_TOKEN');
  if (!serviceKey()) mist.push('SUPABASE_SERVICE_ROLE_KEY');
  if (mist.length) return json({ fout: 'Vercel: ' + mist.join(' en ') + ' ontbreekt.' }, 500);

  const nu = new Date();
  const morgen = dagVan(new Date(nu.getTime() + 864e5));
  let meetings;
  try {
    meetings = await db('meetings?select=id,titel,begint_op,duur_min,plek,omschrijving,meeting_genodigden(meeting_leden(naam,discord_id))'
      + `&herinnerd_op=is.null&begint_op=gt.${encodeURIComponent(nu.toISOString())}&begint_op=lt.${encodeURIComponent(new Date(nu.getTime() + 3 * 864e5).toISOString())}&order=begint_op`);
  } catch (e) {
    return json({ fout: 'Meetings lezen lukte niet: ' + e.message + '. Is supabase-onderdeel19.sql uitgevoerd en klopt SUPABASE_SERVICE_ROLE_KEY?' }, 500);
  }
  meetings = (meetings || []).filter(m => dagVan(new Date(m.begint_op)) <= morgen);

  const uitslag = [];
  for (const m of meetings) {
    const leden = (m.meeting_genodigden || []).map(g => g.meeting_leden).filter(Boolean);
    m.wie = leden.map(l => l.naam);
    const goed = [], fout = [];
    for (const l of leden) {
      const r = await dm(l.discord_id, bericht(m, false));
      if (r.ok) goed.push(l.naam); else fout.push(l.naam + ': ' + r.fout);
    }
    // ook een herinnering in het kanaal meeting (de webhook staat alleen in de database)
    let kanaal = 'kanaal meeting';
    await db('rpc/discord_meeting_herinnering', { method: 'POST', body: JSON.stringify({ p_meeting: m.id }) }).catch(() => { kanaal = 'kanaal meeting niet gelukt (is supabase-onderdeel21.sql uitgevoerd?)'; });
    const info = (leden.length ? `DM naar ${goed.length} van ${leden.length}` + (fout.length ? ' · niet gelukt: ' + fout.join('; ') : '') : 'Niemand uitgenodigd, geen DM') + ' · ' + kanaal;
    await db(`meetings?id=eq.${m.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ herinnerd_op: new Date().toISOString(), herinnering_info: info.slice(0, 1000) }) }).catch(() => {});
    uitslag.push({ meeting: m.titel, info });
  }
  return json({ ok: true, meetings: uitslag.length, uitslag });
}

// Test-DM vanuit Beheer > Meetings
export async function POST(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ fout: 'Niet ingelogd.' }, 401);
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/is_beheerder`, { method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}' });
  if (!r.ok) return json({ fout: 'Je inlog is verlopen. Log opnieuw in.' }, 401);
  if ((await r.json().catch(() => false)) !== true) return json({ fout: 'Alleen beheerders kunnen een test-DM sturen.' }, 403);
  if (!botToken()) return json({ fout: 'Vercel: DISCORD_BOT_TOKEN ontbreekt. Staat hij bij Production aangevinkt, en heb je daarna een Redeploy gedaan?' }, 500);

  const body = await request.json().catch(() => ({}));
  const lid = Number(body.test_lid);
  // het lid lezen met de inlog van de beheerder zelf (de database controleert dat)
  const l = await fetch(`${SUPABASE_URL}/rest/v1/meeting_leden?id=eq.${lid}&select=naam,discord_id`, { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token } });
  const rij = l.ok ? (await l.json().catch(() => []))[0] : null;
  if (!rij) return json({ fout: 'Deze persoon staat niet in de DM-lijst.' }, 404);

  const proef = { titel: 'Voorbeeld-meeting', begint_op: new Date(Date.now() + 864e5).toISOString(), duur_min: 60, plek: 'Discord, spraakkanaal Organisatie', omschrijving: 'Hier komt de uitleg van de meeting te staan.', wie: [rij.naam] };
  const uit = await dm(rij.discord_id, bericht(proef, true));
  return uit.ok ? json({ ok: true }) : json({ fout: `Test-DM naar ${rij.naam} lukte niet: ${uit.fout}.` }, 502);
}
