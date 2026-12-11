-- Creator Corrupt, onderdeel 10: staff en een testmelding-knop.
-- Staff logt in met Twitch op de beheerpagina en ziet alleen de onderdelen die beheerders voor hem aanzetten.
-- Staff kan alleen kijken: niets accepteren, verwijderen, vrijgeven of toevoegen.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 9.

-- 1. Staff met per persoon de onderdelen die hij mag zien
create table if not exists public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  naam text not null check (char_length(naam) between 1 and 60),
  rechten text[] not null default '{}'
    check (rechten <@ array['overzicht', 'aanmeldingen', 'opmerkingen', 'afspraken', 'spots', 'overlays']::text[]),
  toegevoegd_op timestamptz not null default now()
);
alter table public.staff enable row level security;
revoke all on public.staff from anon, authenticated;

drop policy if exists "staff lezen" on public.staff;
create policy "staff lezen" on public.staff
  for select to authenticated using (user_id = auth.uid() or public.is_beheerder());
drop policy if exists "staff rechten door beheer" on public.staff;
create policy "staff rechten door beheer" on public.staff
  for update to authenticated using (public.is_beheerder()) with check (public.is_beheerder());
drop policy if exists "staff verwijderen door beheer" on public.staff;
create policy "staff verwijderen door beheer" on public.staff
  for delete to authenticated using (public.is_beheerder());
grant select, delete on public.staff to authenticated;
grant update (rechten) on public.staff to authenticated;

create or replace function public.staff_mag(p_recht text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and p_recht = any(rechten));
$$;
revoke execute on function public.staff_mag(text) from public, anon;
grant execute on function public.staff_mag(text) to authenticated;

-- Staff toevoegen op Twitch-naam (die persoon moet één keer met Twitch op de site hebben ingelogd)
create or replace function public.staff_toevoegen(p_twitch text) returns text
language plpgsql security definer set search_path = public, auth as $$
declare
  uid uuid;
  naam text := btrim(p_twitch);
begin
  if not public.is_beheerder() then raise exception 'geen_toegang'; end if;
  select i.user_id into uid from auth.identities i
  where i.provider = 'twitch'
    and lower(naam) in (lower(i.identity_data->>'nickname'), lower(i.identity_data->>'name'),
                        lower(i.identity_data->>'preferred_username'), lower(i.identity_data->>'slug'))
  limit 1;
  if uid is null then raise exception 'niet_gevonden'; end if;
  if exists (select 1 from public.beheerders where user_id = uid) then raise exception 'is_beheerder'; end if;
  insert into public.staff (user_id, naam) values (uid, naam) on conflict (user_id) do nothing;
  return naam;
end $$;
revoke execute on function public.staff_toevoegen(text) from public, anon;
grant execute on function public.staff_toevoegen(text) to authenticated;

-- 2. Staff mag lezen wat aan staat (alleen lezen)
drop policy if exists "aanmeldingen lezen door beheer" on public.aanmeldingen;
create policy "aanmeldingen lezen door beheer" on public.aanmeldingen
  for select to authenticated using (public.is_beheerder() or public.staff_mag('aanmeldingen'));

drop policy if exists "eigen opmerkingen lezen" on public.opmerkingen;
create policy "eigen opmerkingen lezen" on public.opmerkingen
  for select to authenticated using (user_id = auth.uid() or public.is_beheerder() or public.staff_mag('opmerkingen'));

drop policy if exists "tijden lezen door beheer" on public.afspraak_tijden;
create policy "tijden lezen door beheer" on public.afspraak_tijden
  for select to authenticated using (public.is_beheerder() or public.staff_mag('afspraken'));

drop policy if exists "spots lezen door beheer" on public.spots;
create policy "spots lezen door beheer" on public.spots
  for select to authenticated using (public.is_beheerder() or public.staff_mag('spots'));

-- Bij opmerkingen en afspraken wil staff ook zien van wie ze zijn: alleen naam, Twitch en Discord
create or replace function public.staff_namen()
returns table (user_id uuid, naam text, twitch text, discord text)
language sql stable security definer set search_path = public as $$
  select a.user_id, a.naam, a.twitch, a.discord from public.aanmeldingen a
  where public.is_beheerder() or public.staff_mag('opmerkingen') or public.staff_mag('afspraken') or public.staff_mag('spots');
$$;
revoke execute on function public.staff_namen() from public, anon;
grant execute on function public.staff_namen() to authenticated;

-- 3. Testmelding naar Discord, vanaf de beheerpagina (alleen beheerders)
create or replace function public.discord_test() returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_beheerder() then raise exception 'geen_toegang'; end if;
  if not exists (select 1 from public.discord_instellingen where id = 1 and webhook_url is not null) then
    return 'Nog geen webhook ingesteld. Zet eerst je webhook-link in Supabase (zie SETUP.md, 1h).';
  end if;
  perform public.discord_melding('✅ Testmelding', 9129471, 'Als je dit ziet, werken de Discord-meldingen van de website.', '[]'::jsonb);
  return 'Testmelding verstuurd. Kijk in jullie Discord-kanaal.';
end $$;
revoke execute on function public.discord_test() from public, anon;
grant execute on function public.discord_test() to authenticated;
