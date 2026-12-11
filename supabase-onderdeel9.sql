-- Creator Corrupt, onderdeel 9: meldingen in Discord voor de organisatie.
-- De database stuurt zelf een bericht naar een Discord-webhook bij:
--   nieuwe aanmelding, nieuwe opmerking, ingeplande (of geannuleerde) introductiecall, en een geclaimde spot.
-- De webhook-link staat alleen in de database (niet op de website), zodat niemand anders hem kan zien.
-- Voer dit één keer uit in Supabase > SQL Editor. Zet daarna je webhook en rol erin (zie onderaan).

create extension if not exists pg_net;

-- 1. Instellingen: alleen de database zelf kan ze lezen
create table if not exists public.discord_instellingen (
  id integer primary key default 1 check (id = 1),
  webhook_url text check (webhook_url ~ '^https://(canary\.|ptb\.)?(discord|discordapp)\.com/api/webhooks/'),
  rol_id text check (rol_id ~ '^[0-9]{15,22}$')
);
alter table public.discord_instellingen enable row level security;
revoke all on public.discord_instellingen from anon, authenticated;

-- 2. Eén functie die een melding met een gekleurd blok (embed) verstuurt en de organisatie tagt
create or replace function public.discord_melding(p_titel text, p_kleur integer, p_tekst text, p_velden jsonb)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  inst record;
  tag text := '';
begin
  select * into inst from public.discord_instellingen where id = 1;
  if inst is null or inst.webhook_url is null then return; end if;
  if inst.rol_id is not null then tag := '<@&' || inst.rol_id || '> '; end if;

  perform net.http_post(
    url := inst.webhook_url,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'username', 'Creator Corrupt',
      'content', tag || p_titel,
      -- alleen de organisatie-rol mag getagd worden, nooit @everyone of iemand uit een opmerking
      'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb, 'roles',
        case when inst.rol_id is null then '[]'::jsonb else jsonb_build_array(inst.rol_id) end),
      'embeds', jsonb_build_array(jsonb_build_object(
        'title', p_titel,
        'description', left(coalesce(p_tekst, ''), 3500),
        'color', p_kleur,
        'fields', coalesce(p_velden, '[]'::jsonb),
        'url', 'https://creator-corrupt.vercel.app/beheer',
        'footer', jsonb_build_object('text', 'Creator Corrupt · beheer'),
        'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      ))
    )
  );
exception when others then
  -- een melding mag nooit een aanmelding, opmerking of keuze tegenhouden
  raise warning 'Discord-melding mislukt: %', sqlerrm;
end $$;
revoke execute on function public.discord_melding(text, integer, text, jsonb) from public, anon, authenticated;

-- Kleine hulp: een veld voor in het blok (lege waarden worden een streepje)
create or replace function public.discord_veld(p_naam text, p_waarde text, p_naast boolean default true)
returns jsonb language sql immutable as $$
  select jsonb_build_object('name', p_naam, 'value', left(coalesce(nullif(btrim(p_waarde), ''), '–'), 1000), 'inline', p_naast);
$$;

-- Wie is dit? (naam en Twitch uit de aanmelding)
create or replace function public.discord_wie(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select a.naam || ' (Twitch: ' || coalesce(a.twitch, '–') || ', Discord: ' || a.discord || ')'
                   from public.aanmeldingen a where a.user_id = p_user), 'onbekend account');
$$;
revoke execute on function public.discord_wie(uuid) from public, anon, authenticated;

-- 3. Nieuwe aanmelding (paars)
create or replace function public.discord_na_aanmelding() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.discord_melding(
    '🆕 Nieuwe aanmelding: ' || new.naam,
    9129471,  -- paars #8B4DFF
    'Er is een nieuwe creator aangemeld. Bekijk en accepteer de aanmelding op de beheerpagina.',
    jsonb_build_array(
      public.discord_veld('Naam', new.naam),
      public.discord_veld('Twitch', new.twitch),
      public.discord_veld('Minecraft', new.minecraft),
      public.discord_veld('Discord', new.discord),
      public.discord_veld('Camera', case when new.camera then 'Ja' else 'Nee' end),
      public.discord_veld('Kanaal', new.kanaal, false)
    ));
  return new;
end $$;
drop trigger if exists discord_na_aanmelding on public.aanmeldingen;
create trigger discord_na_aanmelding after insert on public.aanmeldingen
  for each row execute function public.discord_na_aanmelding();

-- 4. Nieuwe vraag of opmerking (geel)
create or replace function public.discord_na_opmerking() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.discord_melding(
    '💬 Nieuwe vraag of opmerking',
    15911244,  -- geel #F2C94C
    '> ' || replace(left(new.tekst, 1500), E'\n', E'\n> '),
    jsonb_build_array(public.discord_veld('Van', public.discord_wie(new.user_id), false)));
  return new;
end $$;
drop trigger if exists discord_na_opmerking on public.opmerkingen;
create trigger discord_na_opmerking after insert on public.opmerkingen
  for each row execute function public.discord_na_opmerking();

-- 5. Introductiecall ingepland (blauw) of geannuleerd (grijs)
create or replace function public.discord_na_afspraak() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanneer text := '<t:' || extract(epoch from new.begint_op)::bigint || ':F> (<t:' || extract(epoch from new.begint_op)::bigint || ':R>)';
begin
  if new.user_id is not null and old.user_id is null then
    perform public.discord_melding('📅 Introductiecall ingepland', 5211865,  -- blauw #4F86D9
      'Er is een introductiecall ingepland.',
      jsonb_build_array(
        public.discord_veld('Wie', public.discord_wie(new.user_id), false),
        public.discord_veld('Wanneer', wanneer),
        public.discord_veld('Duur', new.duur_min || ' minuten')));
  elsif new.user_id is null and old.user_id is not null then
    perform public.discord_melding('❌ Introductiecall geannuleerd', 9149081,  -- grijs #8B9A99
      'Deze tijd is weer vrij.',
      jsonb_build_array(
        public.discord_veld('Wie', public.discord_wie(old.user_id), false),
        public.discord_veld('Was op', wanneer)));
  end if;
  return new;
end $$;
drop trigger if exists discord_na_afspraak on public.afspraak_tijden;
create trigger discord_na_afspraak after update of user_id on public.afspraak_tijden
  for each row execute function public.discord_na_afspraak();

-- 6. Spot geclaimd (groen)
create or replace function public.discord_na_spot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and old.user_id is null then
    perform public.discord_melding('📍 Spot geclaimd: ' || new.nummer || ' (' || new.naam || ')', 4174719,  -- groen #3FB37F
      'Op deze plek komt de skin van deze creator in de lobby.',
      jsonb_build_array(
        public.discord_veld('Spot', new.nummer || ' · ' || new.naam),
        public.discord_veld('Wie', public.discord_wie(new.user_id), false)));
  end if;
  return new;
end $$;
drop trigger if exists discord_na_spot on public.spots;
create trigger discord_na_spot after update of user_id on public.spots
  for each row execute function public.discord_na_spot();

-- 7. Testbericht, om te kijken of alles werkt:  select public.discord_test();
create or replace function public.discord_test() returns text
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.discord_instellingen where id = 1 and webhook_url is not null) then
    return 'Nog geen webhook ingesteld.';
  end if;
  perform public.discord_melding('✅ Testmelding', 9129471, 'Als je dit ziet, werken de Discord-meldingen van de website.', '[]'::jsonb);
  return 'Testmelding verstuurd. Kijk in je Discord-kanaal.';
end $$;
revoke execute on function public.discord_test() from public, anon, authenticated;

-- =====================================================================
-- DAARNA: vul je eigen webhook en rol in en voer alleen dit stukje uit
-- (vervang de twee teksten tussen de aanhalingstekens):
--
-- insert into public.discord_instellingen (id, webhook_url, rol_id)
-- values (1, 'PLAK_HIER_JE_WEBHOOK_LINK', 'PLAK_HIER_HET_ROL_ID')
-- on conflict (id) do update set webhook_url = excluded.webhook_url, rol_id = excluded.rol_id;
--
-- select public.discord_test();
-- =====================================================================
