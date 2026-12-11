-- Creator Corrupt, onderdeel 4: aanmeldingen accepteren en een introductiecall inplannen.
-- Voer dit één keer uit in Supabase > SQL Editor, NA supabase.sql en supabase-onderdeel3.sql.

-- ===========================================================
-- 1. Status van een aanmelding: nieuw, geaccepteerd of afgewezen
--    Alleen beheer kan de status veranderen. De creator ziet zijn eigen status.
-- ===========================================================

alter table public.aanmeldingen
  add column if not exists status text not null default 'nieuw'
    check (status in ('nieuw', 'geaccepteerd', 'afgewezen'));

-- Beheer mag alleen de kolom status aanpassen
grant update (status) on public.aanmeldingen to authenticated;
drop policy if exists "status aanpassen door beheer" on public.aanmeldingen;
create policy "status aanpassen door beheer" on public.aanmeldingen
  for update to authenticated using (public.is_beheerder()) with check (public.is_beheerder());


-- ===========================================================
-- 2. Tijden voor de introductiecall
--    Beheer zet tijden klaar. Een geaccepteerde creator kiest er één; die tijd is daarna bezet.
--    Iedereen heeft maximaal één afspraak en kan die zelf annuleren tot de call begint.
-- ===========================================================

create table if not exists public.afspraak_tijden (
  id bigint generated always as identity primary key,
  begint_op timestamptz not null unique,
  duur_min integer not null default 15 check (duur_min between 5 and 120),
  user_id uuid unique references auth.users(id) on delete set null,
  gekozen_op timestamptz
);

alter table public.afspraak_tijden enable row level security;
revoke all on public.afspraak_tijden from anon, authenticated;

-- Beheer: alles zien, tijden toevoegen en verwijderen
drop policy if exists "tijden lezen door beheer" on public.afspraak_tijden;
create policy "tijden lezen door beheer" on public.afspraak_tijden
  for select to authenticated using (public.is_beheerder());
drop policy if exists "tijden toevoegen door beheer" on public.afspraak_tijden;
create policy "tijden toevoegen door beheer" on public.afspraak_tijden
  for insert to authenticated with check (public.is_beheerder());
drop policy if exists "tijden verwijderen door beheer" on public.afspraak_tijden;
create policy "tijden verwijderen door beheer" on public.afspraak_tijden
  for delete to authenticated using (public.is_beheerder());
grant select, delete on public.afspraak_tijden to authenticated;
grant insert (begint_op, duur_min) on public.afspraak_tijden to authenticated;

-- Is de ingelogde persoon geaccepteerd?
create or replace function public.is_geaccepteerd() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.aanmeldingen where user_id = auth.uid() and status = 'geaccepteerd');
$$;
revoke execute on function public.is_geaccepteerd() from public, anon;
grant execute on function public.is_geaccepteerd() to authenticated;

-- De tijden die een geaccepteerde creator kan zien: alle komende tijden (vrij of bezet) en de eigen afspraak
create or replace function public.afspraak_tijden_lijst()
returns table (id bigint, begint_op timestamptz, duur_min integer, bezet boolean, van_mij boolean)
language sql stable security definer set search_path = public as $$
  select t.id, t.begint_op, t.duur_min, t.user_id is not null, coalesce(t.user_id = auth.uid(), false)
  from public.afspraak_tijden t
  where public.is_geaccepteerd()
    and (t.begint_op > now() or t.user_id = auth.uid())
  order by t.begint_op;
$$;
revoke execute on function public.afspraak_tijden_lijst() from public, anon;
grant execute on function public.afspraak_tijden_lijst() to authenticated;

-- Een tijd kiezen
create or replace function public.kies_afspraak(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'niet_ingelogd'; end if;
  if not public.is_geaccepteerd() then raise exception 'niet_geaccepteerd'; end if;
  if exists (select 1 from public.afspraak_tijden where user_id = uid) then raise exception 'al_gepland'; end if;

  update public.afspraak_tijden set user_id = uid, gekozen_op = now()
  where id = p_id and user_id is null and begint_op > now();

  if not found then raise exception 'bezet'; end if;
exception
  when unique_violation then raise exception 'al_gepland';
end $$;
revoke execute on function public.kies_afspraak(bigint) from public, anon;
grant execute on function public.kies_afspraak(bigint) to authenticated;

-- De eigen afspraak annuleren (kan tot de call begint)
create or replace function public.afspraak_annuleren() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'niet_ingelogd'; end if;
  update public.afspraak_tijden set user_id = null, gekozen_op = null
  where user_id = auth.uid() and begint_op > now();
  if not found then raise exception 'geen_afspraak'; end if;
end $$;
revoke execute on function public.afspraak_annuleren() from public, anon;
grant execute on function public.afspraak_annuleren() to authenticated;

-- Beheer kan een afspraak weer vrijgeven
create or replace function public.afspraak_vrijgeven(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_beheerder() then raise exception 'geen_toegang'; end if;
  update public.afspraak_tijden set user_id = null, gekozen_op = null where id = p_id;
end $$;
revoke execute on function public.afspraak_vrijgeven(bigint) from public, anon;
grant execute on function public.afspraak_vrijgeven(bigint) to authenticated;

-- Wordt iemand niet meer geaccepteerd, dan vervalt zijn afspraak
create or replace function public.afspraak_na_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'geaccepteerd' and old.status = 'geaccepteerd' and new.user_id is not null then
    update public.afspraak_tijden set user_id = null, gekozen_op = null where user_id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists afspraak_na_status on public.aanmeldingen;
create trigger afspraak_na_status after update of status on public.aanmeldingen
  for each row execute function public.afspraak_na_status();

-- Wordt een aanmelding verwijderd, dan komen spot en afspraak vrij
create or replace function public.spot_vrij_na_verwijderen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.user_id is not null then
    update public.spots set user_id = null, gekozen_op = null where user_id = old.user_id;
    update public.afspraak_tijden set user_id = null, gekozen_op = null where user_id = old.user_id;
  end if;
  return old;
end $$;
