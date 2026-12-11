-- Creator Corrupt, onderdeel 6: opmerkingen van creators aan de organisatie.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 3, 4 en 5.

create table if not exists public.opmerkingen (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tekst text not null check (char_length(btrim(tekst)) between 1 and 2000),
  aangemaakt_op timestamptz not null default now(),
  gelezen boolean not null default false
);
create index if not exists opmerkingen_user_idx on public.opmerkingen (user_id, aangemaakt_op desc);

alter table public.opmerkingen enable row level security;
revoke all on public.opmerkingen from anon, authenticated;

-- Creators: alleen eigen opmerkingen lezen, en alleen sturen als ze zich hebben aangemeld
drop policy if exists "eigen opmerkingen lezen" on public.opmerkingen;
create policy "eigen opmerkingen lezen" on public.opmerkingen
  for select to authenticated using (user_id = auth.uid() or public.is_beheerder());

drop policy if exists "opmerking sturen na aanmelden" on public.opmerkingen;
create policy "opmerking sturen na aanmelden" on public.opmerkingen
  for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.aanmeldingen a where a.user_id = auth.uid()));

-- Beheer: als gelezen markeren en verwijderen
drop policy if exists "opmerkingen bijwerken door beheer" on public.opmerkingen;
create policy "opmerkingen bijwerken door beheer" on public.opmerkingen
  for update to authenticated using (public.is_beheerder()) with check (public.is_beheerder());
drop policy if exists "opmerkingen verwijderen door beheer" on public.opmerkingen;
create policy "opmerkingen verwijderen door beheer" on public.opmerkingen
  for delete to authenticated using (public.is_beheerder());

grant select, delete on public.opmerkingen to authenticated;
grant insert (tekst) on public.opmerkingen to authenticated;
grant update (gelezen) on public.opmerkingen to authenticated;

-- Tegen spam: maximaal 5 opmerkingen per uur per persoon
create or replace function public.opmerking_limiet() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.opmerkingen
      where user_id = new.user_id and aangemaakt_op > now() - interval '1 hour') >= 5 then
    raise exception 'te_veel';
  end if;
  new.tekst := btrim(new.tekst);
  return new;
end $$;
drop trigger if exists opmerking_limiet on public.opmerkingen;
create trigger opmerking_limiet before insert on public.opmerkingen
  for each row execute function public.opmerking_limiet();
