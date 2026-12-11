// Creator Corrupt: haalt alle berichten uit het Discord-kanaal detective op en slaat de gokken op in Supabase.
// Wordt aangeroepen vanaf Beheer > Detective, met de inlog van een beheerder (Supabase-token).
// Environment Variables in Vercel (nooit in deze code):
//   DISCORD_BOT_TOKEN  de token van de bot (geheim); de bot moet het kanaal kunnen lezen, met Message Content Intent aan
//   DETECTIVE_KANAAL   het ID van het detective-kanaal

const SUPABASE_URL = 'https://qrigjgfuazatfjuxfehr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_GY3HZk_a0wlLiwGV6vnXoQ_WBIEzvzb'; // publieke sleutel, staat ook in config.js
const MAX_PAGINAS = 100; // 100 x 100 berichten

export const config = { maxDuration: 60 };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

async function supa(fn, token, args) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(args || {})
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error((data && data.message) || 'supabase ' + r.status), { status: r.status });
  return data;
}

export async function POST(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ fout: 'Niet ingelogd.' }, 401);
  try {
    if ((await supa('is_beheerder', token)) !== true) return json({ fout: 'Alleen beheerders kunnen gokken ophalen.' }, 403);
  } catch { return json({ fout: 'Je inlog is verlopen. Log opnieuw in.' }, 401); }

  const bot = process.env.DISCORD_BOT_TOKEN, kanaal = process.env.DETECTIVE_KANAAL;
  if (!bot || !/^\d{15,22}$/.test(kanaal || '')) return json({ fout: 'DISCORD_BOT_TOKEN of DETECTIVE_KANAAL staat nog niet in Vercel (zie SETUP.md, 1j).' }, 500);

  const berichten = [];
  let voor = null;
  for (let i = 0; i < MAX_PAGINAS; i++) {
    const url = `https://discord.com/api/v10/channels/${kanaal}/messages?limit=100` + (voor ? `&before=${voor}` : '');
    const r = await fetch(url, { headers: { Authorization: 'Bot ' + bot } });
    if (r.status === 429) { const w = await r.json().catch(() => ({})); await new Promise(z => setTimeout(z, Math.min(5000, (w.retry_after || 1) * 1000))); i--; continue; }
    if (!r.ok) return json({ fout: r.status === 403 || r.status === 401 ? 'De bot mag het detective-kanaal niet lezen. Controleer de token en de rechten van de bot.' : 'Discord gaf een fout (' + r.status + ').' }, 502);
    const pagina = await r.json();
    if (!pagina.length) break;
    for (const m of pagina) {
      if (!m.author || m.author.bot || !m.content) continue;
      berichten.push({ discord_id: m.author.id, discord_naam: m.author.global_name || m.author.username, tekst: m.content, bericht_op: m.timestamp });
    }
    voor = pagina[pagina.length - 1].id;
    if (pagina.length < 100) break;
  }

  try {
    const uit = await supa('detective_opslaan', token, { p_berichten: berichten });
    return json({ ok: true, ...uit });
  } catch (e) {
    return json({ fout: 'Opslaan lukte niet. Is supabase-onderdeel13.sql uitgevoerd?' }, 500);
  }
}
