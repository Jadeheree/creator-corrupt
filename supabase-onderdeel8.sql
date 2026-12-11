-- Creator Corrupt, onderdeel 8: socials bij de aanmelding, je gegevens zelf aanpassen,
-- en 60 verdachten per pagina in het logboek.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 7.

-- 1. Socials: een lijst van maximaal 6 links, elk met een platform
create or replace function public.socials_geldig(s jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(s) = 'array' and jsonb_array_length(s) <= 6
    and not exists (
      select 1 from jsonb_array_elements(s) e
      where jsonb_typeof(e) <> 'object'
         or coalesce(e->>'platform', '') not in ('youtube', 'tiktok', 'instagram', 'kick', 'x', 'twitch', 'anders')
         or coalesce(e->>'url', '') !~* '^https://[^[:space:]]+$'
         or char_length(e->>'url') > 200
    );
$$;

alter table public.aanmeldingen add column if not exists socials jsonb not null default '[]'::jsonb;
alter table public.aanmeldingen drop constraint if exists aanmeldingen_socials_geldig;
alter table public.aanmeldingen add constraint aanmeldingen_socials_geldig check (public.socials_geldig(socials));

-- 2. Aanmelden mag alleen deze velden invullen (dus niet zelf een status, account of datum)
revoke insert on public.aanmeldingen from authenticated;
grant insert (naam, minecraft, discord, email, kanaal, microfoon, camera, voorwaarden_akkoord, voorwaarden_versie, socials)
  on public.aanmeldingen to authenticated;

create or replace function public.aanmelding_vullen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.twitch := public.twitch_naam(auth.uid());
  new.aangemaakt_op := now();
  new.status := 'nieuw';
  return new;
end $$;

-- 3. Je eigen gegevens aanpassen (status, regels en account blijven zoals ze zijn)
create or replace function public.wijzig_aanmelding(
  p_naam text, p_minecraft text, p_discord text, p_email text, p_kanaal text, p_camera boolean, p_socials jsonb
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'niet_ingelogd'; end if;
  update public.aanmeldingen set
    naam = btrim(p_naam),
    minecraft = btrim(p_minecraft),
    discord = btrim(p_discord),
    email = btrim(p_email),
    kanaal = btrim(p_kanaal),
    camera = coalesce(p_camera, false),
    socials = coalesce(p_socials, '[]'::jsonb)
  where user_id = auth.uid();
  if not found then raise exception 'niet_aangemeld'; end if;
end $$;
revoke execute on function public.wijzig_aanmelding(text, text, text, text, text, boolean, jsonb) from public, anon;
grant execute on function public.wijzig_aanmelding(text, text, text, text, text, boolean, jsonb) to authenticated;

-- 4. Logboek: plek voor alle 60 deelnemers per pagina
create or replace function public.logboek_bewaken() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.logboek where user_id = new.user_id and dag = new.dag) >= 60 then
      raise exception 'pagina_vol';
    end if;
  end if;
  new.bijgewerkt_op := now();
  return new;
end $$;
