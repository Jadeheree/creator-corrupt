-- Creator Corrupt, onderdeel 17: takenlijst in Beheer > Taken.
-- Beheerders zetten taken klaar (wat, voor wie, wanneer af) en houden bij of ze te doen, bezig of klaar zijn.
-- Staff ziet de takenlijst alleen als het onderdeel Taken voor diegene aanstaat, en kan niets aanpassen.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 15.

create table if not exists public.taken (
  id bigint generated always as identity primary key,
  titel text not null check (char_length(btrim(titel)) between 1 and 200),
  omschrijving text check (omschrijving is null or char_length(omschrijving) <= 2000),
  voor_wie text check (voor_wie is null or char_length(voor_wie) <= 80),
  deadline date,
  status text not null default 'te_doen' check (status in ('te_doen', 'bezig', 'klaar')),
  door_naam text,
  aangemaakt_door uuid references auth.users(id) on delete set null default auth.uid(),
  aangemaakt_op timestamptz not null default now(),
  klaar_op timestamptz
);
alter table public.taken enable row level security;
revoke all on public.taken from anon, authenticated;

drop policy if exists "taken lezen" on public.taken;
create policy "taken lezen" on public.taken
  for select to authenticated using (public.is_beheerder() or public.staff_mag('taken'));
drop policy if exists "taken toevoegen" on public.taken;
create policy "taken toevoegen" on public.taken
  for insert to authenticated with check (public.is_beheerder());
drop policy if exists "taken aanpassen" on public.taken;
create policy "taken aanpassen" on public.taken
  for update to authenticated using (public.is_beheerder()) with check (public.is_beheerder());
drop policy if exists "taken verwijderen" on public.taken;
create policy "taken verwijderen" on public.taken
  for delete to authenticated using (public.is_beheerder());
grant select, delete on public.taken to authenticated;
grant insert (titel, omschrijving, voor_wie, deadline, status, door_naam) on public.taken to authenticated;
grant update (titel, omschrijving, voor_wie, deadline, status, klaar_op) on public.taken to authenticated;

-- Staff kan het onderdeel Taken aangezet krijgen (alleen kijken)
alter table public.staff drop constraint if exists staff_rechten_check;
alter table public.staff add constraint staff_rechten_check
  check (rechten <@ array['overzicht', 'aanmeldingen', 'opmerkingen', 'afspraken', 'spots', 'overlays', 'detective', 'bestanden', 'taken']::text[]);
