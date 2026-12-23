-- Creator Corrupt, onderdeel 22: het logboek, compleet en met 22 dagen (zondag 7 t/m zondag 28 februari 2027).
-- Iedereen die inlogt met Twitch houdt per dag bij wie hij verdenkt en waarom. Je ziet alleen je eigen notities.
-- Dit vervangt onderdeel 7, 8 (stuk 4) en 12 voor het logboek. Je kunt het veilig vaker uitvoeren.

create table if not exists public.logboek (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dag smallint not null,
  deelnemer text not null check (char_length(deelnemer) between 1 and 60),
  notitie text not null default '' check (char_length(notitie) <= 500),
  rol text not null default 'verdacht',
  aangemaakt_op timestamptz not null default now(),
  bijgewerkt_op timestamptz not null default now(),
  unique (user_id, dag, deelnemer)
);
alter table public.logboek add column if not exists rol text not null default 'verdacht';

-- dag 1 t/m 22 (haalt een oude controle "1 t/m 21" weg, hoe die ook heet)
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.logboek'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ~ '\mdag\M'
  loop
    execute format('alter table public.logboek drop constraint %I', c);
  end loop;
end $$;
alter table public.logboek add constraint logboek_dag_check check (dag between 1 and 22);

-- rol: veilig, verdacht of zeker corrupt
alter table public.logboek drop constraint if exists logboek_rol_geldig;
alter table public.logboek add constraint logboek_rol_geldig check (rol in ('veilig', 'verdacht', 'corrupt'));

-- beveiliging: alleen je eigen logboek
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
grant insert (dag, deelnemer, notitie, rol) on public.logboek to authenticated;
grant update (notitie, rol) on public.logboek to authenticated;

-- maximaal 60 verdachten per pagina, en de tijd van de laatste wijziging bijhouden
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
drop trigger if exists logboek_bewaken on public.logboek;
create trigger logboek_bewaken before insert or update on public.logboek
  for each row execute function public.logboek_bewaken();
