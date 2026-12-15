-- Creator Corrupt, onderdeel 19: meetings inplannen in Beheer > Meetings, met een herinnering per Discord-DM een dag van tevoren.
-- De herinnering wordt elke dag verstuurd door /api/meeting-herinnering (Vercel), met de Discord-bot van Detective.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 10.

-- 1. Wie krijgt een DM: mensen van de organisatie met hun Discord-ID
create table if not exists public.meeting_leden (
  id bigint generated always as identity primary key,
  naam text not null check (char_length(btrim(naam)) between 1 and 60),
  discord_id text not null unique check (discord_id ~ '^[0-9]{15,22}$'),
  toegevoegd_op timestamptz not null default now()
);
alter table public.meeting_leden enable row level security;
revoke all on public.meeting_leden from anon, authenticated;

-- 2. De meetings
create table if not exists public.meetings (
  id bigint generated always as identity primary key,
  titel text not null check (char_length(btrim(titel)) between 1 and 150),
  begint_op timestamptz not null,
  duur_min integer not null default 60 check (duur_min between 5 and 720),
  plek text check (plek is null or char_length(plek) <= 500),
  omschrijving text check (omschrijving is null or char_length(omschrijving) <= 2000),
  door_naam text,
  aangemaakt_op timestamptz not null default now(),
  herinnerd_op timestamptz,
  herinnering_info text
);
alter table public.meetings enable row level security;
revoke all on public.meetings from anon, authenticated;

-- 3. Wie is bij welke meeting uitgenodigd (die krijgen de DM)
create table if not exists public.meeting_genodigden (
  meeting_id bigint not null references public.meetings(id) on delete cascade,
  lid_id bigint not null references public.meeting_leden(id) on delete cascade,
  primary key (meeting_id, lid_id)
);
alter table public.meeting_genodigden enable row level security;
revoke all on public.meeting_genodigden from anon, authenticated;

-- Beheerders mogen alles, staff met het onderdeel Meetings mag alleen kijken
do $$
declare t text;
begin
  foreach t in array array['meeting_leden', 'meetings', 'meeting_genodigden'] loop
    execute format('drop policy if exists "%s lezen" on public.%I', t, t);
    execute format('create policy "%s lezen" on public.%I for select to authenticated using (public.is_beheerder() or public.staff_mag(''meetings''))', t, t);
    execute format('drop policy if exists "%s toevoegen" on public.%I', t, t);
    execute format('create policy "%s toevoegen" on public.%I for insert to authenticated with check (public.is_beheerder())', t, t);
    execute format('drop policy if exists "%s aanpassen" on public.%I', t, t);
    execute format('create policy "%s aanpassen" on public.%I for update to authenticated using (public.is_beheerder()) with check (public.is_beheerder())', t, t);
    execute format('drop policy if exists "%s verwijderen" on public.%I', t, t);
    execute format('create policy "%s verwijderen" on public.%I for delete to authenticated using (public.is_beheerder())', t, t);
    execute format('grant select, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant insert (naam, discord_id) on public.meeting_leden to authenticated;
grant update (naam, discord_id) on public.meeting_leden to authenticated;
grant insert (titel, begint_op, duur_min, plek, omschrijving, door_naam) on public.meetings to authenticated;
grant update (titel, begint_op, duur_min, plek, omschrijving, herinnerd_op, herinnering_info) on public.meetings to authenticated;
grant insert (meeting_id, lid_id) on public.meeting_genodigden to authenticated;
-- de dagelijkse herinnering (Vercel) leest de meetings met de service_role-sleutel en zet herinnerd_op
grant select, update on public.meetings, public.meeting_leden, public.meeting_genodigden to service_role;

-- Staff kan het onderdeel Meetings aangezet krijgen (alleen kijken)
alter table public.staff drop constraint if exists staff_rechten_check;
alter table public.staff add constraint staff_rechten_check
  check (rechten <@ array['overzicht', 'aanmeldingen', 'opmerkingen', 'afspraken', 'spots', 'overlays', 'detective', 'bestanden', 'taken', 'meetings']::text[]);
