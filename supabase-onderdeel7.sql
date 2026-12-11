-- Creator Corrupt, onderdeel 7: het logboek (in plaats van de tierlist).
-- Iedereen die inlogt met Twitch houdt per dag bij wie hij verdenkt en waarom.
-- Een logboek is privé: je ziet en wijzigt alleen je eigen notities.
-- Voer dit één keer uit in Supabase > SQL Editor.

create table if not exists public.logboek (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dag smallint not null check (dag between 1 and 21),
  deelnemer text not null check (char_length(deelnemer) between 1 and 60),
  notitie text not null default '' check (char_length(notitie) <= 500),
  aangemaakt_op timestamptz not null default now(),
  bijgewerkt_op timestamptz not null default now(),
  unique (user_id, dag, deelnemer)
);

alter table public.logboek enable row level security;
revoke all on public.logboek from anon, authenticated;

drop policy if exists "eigen logboek lezen" on public.logboek;
create policy "eigen logboek lezen" on public.logboek
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "eigen logboek schrijven" on public.logboek;
create policy "eigen logboek schrijven" on public.logboek
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "eigen logboek aanpassen" on public.logboek;
create policy "eigen logboek aanpassen" on public.logboek
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "eigen logboek wissen" on public.logboek;
create policy "eigen logboek wissen" on public.logboek
  for delete to authenticated using (user_id = auth.uid());

grant select, delete on public.logboek to authenticated;
grant insert (dag, deelnemer, notitie) on public.logboek to authenticated;
grant update (notitie) on public.logboek to authenticated;

-- Maximaal 12 verdachten per pagina, en de tijd van de laatste wijziging bijhouden
create or replace function public.logboek_bewaken() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.logboek where user_id = new.user_id and dag = new.dag) >= 12 then
      raise exception 'pagina_vol';
    end if;
  end if;
  new.bijgewerkt_op := now();
  return new;
end $$;
drop trigger if exists logboek_bewaken on public.logboek;
create trigger logboek_bewaken before insert or update on public.logboek
  for each row execute function public.logboek_bewaken();
