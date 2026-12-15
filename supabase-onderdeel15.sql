-- Creator Corrupt, onderdeel 15: Bestanden in Beheer.
-- Beheerders uploaden hier Word-, Excel-, PowerPoint- en PDF-bestanden (titels, plan van aanpak, planning ...).
-- De bestanden staan in een afgeschermde opslagmap: alleen beheerders (en staff met het onderdeel Bestanden) kunnen ze openen.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 10.

-- 1. Opslagmap (privé, max 50 MB per bestand)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bestanden', 'bestanden', false, 52428800, array[
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/pdf',
  'text/csv',
  'text/plain',
  'application/octet-stream'
])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "bestanden lezen" on storage.objects;
create policy "bestanden lezen" on storage.objects
  for select to authenticated using (bucket_id = 'bestanden' and (public.is_beheerder() or public.staff_mag('bestanden')));
drop policy if exists "bestanden uploaden door beheer" on storage.objects;
create policy "bestanden uploaden door beheer" on storage.objects
  for insert to authenticated with check (bucket_id = 'bestanden' and public.is_beheerder());
drop policy if exists "bestanden verwijderen door beheer" on storage.objects;
create policy "bestanden verwijderen door beheer" on storage.objects
  for delete to authenticated using (bucket_id = 'bestanden' and public.is_beheerder());

-- 2. Lijst met titel, soort en omschrijving per bestand
create table if not exists public.bestanden (
  id bigint generated always as identity primary key,
  titel text not null check (char_length(btrim(titel)) between 1 and 120),
  soort text not null default 'Overig' check (char_length(btrim(soort)) between 1 and 60),
  omschrijving text check (omschrijving is null or char_length(omschrijving) <= 1000),
  pad text not null unique check (char_length(pad) between 1 and 300),
  bestandsnaam text not null check (char_length(bestandsnaam) between 1 and 200),
  grootte bigint not null default 0,
  door_naam text,
  geupload_door uuid references auth.users(id) on delete set null default auth.uid(),
  geupload_op timestamptz not null default now()
);
alter table public.bestanden enable row level security;
revoke all on public.bestanden from anon, authenticated;

drop policy if exists "bestanden lijst lezen" on public.bestanden;
create policy "bestanden lijst lezen" on public.bestanden
  for select to authenticated using (public.is_beheerder() or public.staff_mag('bestanden'));
drop policy if exists "bestanden lijst toevoegen" on public.bestanden;
create policy "bestanden lijst toevoegen" on public.bestanden
  for insert to authenticated with check (public.is_beheerder());
drop policy if exists "bestanden lijst aanpassen" on public.bestanden;
create policy "bestanden lijst aanpassen" on public.bestanden
  for update to authenticated using (public.is_beheerder()) with check (public.is_beheerder());
drop policy if exists "bestanden lijst verwijderen" on public.bestanden;
create policy "bestanden lijst verwijderen" on public.bestanden
  for delete to authenticated using (public.is_beheerder());
grant select, delete on public.bestanden to authenticated;
grant insert (titel, soort, omschrijving, pad, bestandsnaam, grootte, door_naam) on public.bestanden to authenticated;
grant update (titel, soort, omschrijving) on public.bestanden to authenticated;

-- 3. Staff kan het onderdeel Bestanden aangezet krijgen (alleen kijken en downloaden)
alter table public.staff drop constraint if exists staff_rechten_check;
alter table public.staff add constraint staff_rechten_check
  check (rechten <@ array['overzicht', 'aanmeldingen', 'opmerkingen', 'afspraken', 'spots', 'overlays', 'detective', 'bestanden']::text[]);
