-- Creator Corrupt, onderdeel 3: aanmelden met Twitch en een spot in de lobby kiezen.
-- Voer dit één keer uit in Supabase > SQL Editor, NA supabase.sql.
-- Nieuwe installatie? Voer eerst supabase.sql uit en daarna dit bestand.

-- ===========================================================
-- 1. Aanmeldingen horen bij een Twitch-account
--    Alleen ingelogde mensen kunnen zich aanmelden, één keer per account.
--    Het account en de Twitch-naam vult de database zelf in; de browser kan dat niet vervalsen.
-- ===========================================================

alter table public.aanmeldingen
  add column if not exists user_id uuid unique references auth.users(id) on delete set null,
  add column if not exists twitch text;

drop policy if exists "aanmelding plaatsen" on public.aanmeldingen;
revoke insert on public.aanmeldingen from anon;

-- Twitch-naam van een account (alleen voor gebruik binnen de database)
create or replace function public.twitch_naam(uid uuid) returns text
language sql stable security definer set search_path = public, auth as $$
  select coalesce(identity_data->>'nickname', identity_data->>'name', identity_data->>'preferred_username')
  from auth.identities
  where user_id = uid and provider = 'twitch'
  limit 1;
$$;
revoke execute on function public.twitch_naam(uuid) from public, anon, authenticated;

create or replace function public.aanmelding_vullen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.twitch := public.twitch_naam(auth.uid());
  new.aangemaakt_op := now();
  return new;
end $$;

drop trigger if exists aanmelding_vullen on public.aanmeldingen;
create trigger aanmelding_vullen before insert on public.aanmeldingen
  for each row execute function public.aanmelding_vullen();

drop policy if exists "eigen aanmelding plaatsen" on public.aanmeldingen;
create policy "eigen aanmelding plaatsen" on public.aanmeldingen
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "eigen aanmelding lezen" on public.aanmeldingen;
create policy "eigen aanmelding lezen" on public.aanmeldingen
  for select to authenticated using (user_id = auth.uid());

grant insert, select on public.aanmeldingen to authenticated;


-- ===========================================================
-- 2. De lobby: 60 spots
--    Ingelogde mensen zien de lijst (vrij of bezet), maar niet wie welke spot heeft.
--    Kiezen kan alleen via kies_spot(): ingelogd, aangemeld en nog geen spot. Definitief.
-- ===========================================================

create table if not exists public.spots (
  nummer integer primary key check (nummer between 1 and 60),
  naam text not null,
  user_id uuid unique references auth.users(id) on delete set null,
  gekozen_op timestamptz
);

insert into public.spots (nummer, naam)
select n, 'Spot ' || n from generate_series(1, 60) n
on conflict (nummer) do nothing;

alter table public.spots enable row level security;
revoke all on public.spots from anon, authenticated;

-- Alleen beheer ziet de tabel zelf (met wie welke spot heeft)
drop policy if exists "spots lezen door beheer" on public.spots;
create policy "spots lezen door beheer" on public.spots
  for select to authenticated using (public.is_beheerder());
grant select on public.spots to authenticated;

-- Openbare lijst: nummer, naam, bezet en of het jouw spot is
create or replace function public.spots_lijst()
returns table (nummer integer, naam text, bezet boolean, van_mij boolean)
language sql stable security definer set search_path = public as $$
  select s.nummer, s.naam, s.user_id is not null, coalesce(s.user_id = auth.uid(), false)
  from public.spots s
  order by s.nummer;
$$;
revoke execute on function public.spots_lijst() from public;
grant execute on function public.spots_lijst() to authenticated;

-- Een spot kiezen (definitief)
create or replace function public.kies_spot(p_nummer integer) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'niet_ingelogd'; end if;
  if not exists (select 1 from public.aanmeldingen where user_id = uid) then raise exception 'niet_aangemeld'; end if;
  if exists (select 1 from public.spots where user_id = uid) then raise exception 'al_gekozen'; end if;

  update public.spots set user_id = uid, gekozen_op = now()
  where nummer = p_nummer and user_id is null;

  if not found then
    if exists (select 1 from public.spots where nummer = p_nummer) then raise exception 'bezet';
    else raise exception 'bestaat_niet'; end if;
  end if;
exception
  when unique_violation then raise exception 'al_gekozen';
end $$;
revoke execute on function public.kies_spot(integer) from public, anon;
grant execute on function public.kies_spot(integer) to authenticated;

-- Beheer kan een spot weer vrijgeven
create or replace function public.spot_vrijgeven(p_nummer integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_beheerder() then raise exception 'geen_toegang'; end if;
  update public.spots set user_id = null, gekozen_op = null where nummer = p_nummer;
end $$;
revoke execute on function public.spot_vrijgeven(integer) from public, anon;
grant execute on function public.spot_vrijgeven(integer) to authenticated;

-- Wordt een aanmelding verwijderd, dan komt de spot van die persoon weer vrij
create or replace function public.spot_vrij_na_verwijderen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.user_id is not null then
    update public.spots set user_id = null, gekozen_op = null where user_id = old.user_id;
  end if;
  return old;
end $$;

drop trigger if exists spot_vrij_na_verwijderen on public.aanmeldingen;
create trigger spot_vrij_na_verwijderen after delete on public.aanmeldingen
  for each row execute function public.spot_vrij_na_verwijderen();
