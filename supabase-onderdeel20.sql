-- Creator Corrupt, onderdeel 20: melding in het Discord-kanaal meeting als er een meeting wordt ingepland, verplaatst of verwijderd.
-- Meetings hebben een eigen webhook (kanaal meeting). De andere meldingen blijven in hun eigen kanaal (onderdeel 9).
-- Zolang er geen meeting-webhook is ingevuld, wordt er niets verstuurd.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 9 en 19. Zet daarna de webhook erin (zie onderaan).

-- 1. De webhook van het kanaal meeting (alleen de database zelf kan hem lezen, net als de andere webhook)
alter table public.discord_instellingen add column if not exists meeting_webhook_url text;
alter table public.discord_instellingen drop constraint if exists meeting_webhook_geldig;
alter table public.discord_instellingen add constraint meeting_webhook_geldig
  check (meeting_webhook_url is null or meeting_webhook_url ~ '^https://(canary\.|ptb\.)?(discord|discordapp)\.com/api/webhooks/');
insert into public.discord_instellingen (id) values (1) on conflict (id) do nothing;

-- 2. Een melding naar het kanaal meeting (zelfde opmaak als de andere meldingen, tagt de organisatie-rol)
create or replace function public.discord_meeting_melding(p_titel text, p_kleur integer, p_tekst text, p_velden jsonb)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  inst record;
  tag text := '';
begin
  select * into inst from public.discord_instellingen where id = 1;
  if inst is null or inst.meeting_webhook_url is null then return; end if;
  if inst.rol_id is not null then tag := '<@&' || inst.rol_id || '> '; end if;
  perform net.http_post(
    url := inst.meeting_webhook_url,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'username', 'Creator Corrupt',
      'content', tag || p_titel,
      'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb, 'roles',
        case when inst.rol_id is null then '[]'::jsonb else jsonb_build_array(inst.rol_id) end),
      'embeds', jsonb_build_array(jsonb_build_object(
        'title', p_titel,
        'description', left(coalesce(p_tekst, ''), 3500),
        'color', p_kleur,
        'fields', coalesce(p_velden, '[]'::jsonb),
        'footer', jsonb_build_object('text', 'Creator Corrupt · meetings'),
        'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      ))
    )
  );
exception when others then
  -- een melding mag nooit het inplannen van een meeting tegenhouden
  raise warning 'Discord-melding meeting mislukt: %', sqlerrm;
end $$;
revoke execute on function public.discord_meeting_melding(text, integer, text, jsonb) from public, anon, authenticated;

-- Dag en tijd in Nederlandse tijd, bijvoorbeeld "woensdag 16 december om 20:00"
create or replace function public.discord_meeting_tijd(p_op timestamptz) returns text
language sql stable set search_path = public as $$
  select (array['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'])[extract(dow from p_op at time zone 'Europe/Amsterdam')::int + 1]
    || ' ' || extract(day from p_op at time zone 'Europe/Amsterdam')::int
    || ' ' || (array['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'])[extract(month from p_op at time zone 'Europe/Amsterdam')::int]
    || ' om ' || to_char(p_op at time zone 'Europe/Amsterdam', 'HH24:MI');
$$;

create or replace function public.discord_na_meeting() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.discord_meeting_melding(
      '🗓️ Meeting ingepland: ' || new.titel,
      9129471,  -- paars #8B4DFF
      coalesce(new.omschrijving, 'Er is een nieuwe meeting ingepland. Wie is uitgenodigd krijgt een dag van tevoren een herinnering per DM.'),
      jsonb_build_array(
        public.discord_veld('Wanneer', public.discord_meeting_tijd(new.begint_op), false),
        public.discord_veld('Duur', new.duur_min || ' minuten'),
        public.discord_veld('Waar', new.plek),
        public.discord_veld('Ingepland door', new.door_naam)
      ));
  elsif tg_op = 'UPDATE' then
    if new.begint_op is distinct from old.begint_op then
      perform public.discord_meeting_melding(
        '🔁 Meeting verplaatst: ' || new.titel,
        15911244,  -- geel #F2C94C
        'Deze meeting heeft een nieuwe tijd.',
        jsonb_build_array(
          public.discord_veld('Nieuwe tijd', public.discord_meeting_tijd(new.begint_op), false),
          public.discord_veld('Was', public.discord_meeting_tijd(old.begint_op), false),
          public.discord_veld('Waar', new.plek)
        ));
    end if;
  elsif tg_op = 'DELETE' then
    if old.begint_op > now() then
      perform public.discord_meeting_melding(
        '❌ Meeting geannuleerd: ' || old.titel,
        9149081,  -- grijs #8B9A99
        'Deze meeting gaat niet door.',
        jsonb_build_array(public.discord_veld('Zou zijn op', public.discord_meeting_tijd(old.begint_op), false)));
    end if;
    return old;
  end if;
  return new;
end $$;
revoke execute on function public.discord_na_meeting() from public, anon, authenticated;

drop trigger if exists discord_na_meeting on public.meetings;
create trigger discord_na_meeting after insert or delete or update of begint_op on public.meetings
  for each row execute function public.discord_na_meeting();

-- 3. Zet hier de webhook van het kanaal meeting in en voer alleen dit stukje uit:
--    Discord: kanaal meeting > Kanaal bewerken > Integraties > Webhooks > Nieuwe webhook > Webhook-URL kopiëren
-- update public.discord_instellingen set meeting_webhook_url = 'https://discord.com/api/webhooks/...' where id = 1;
