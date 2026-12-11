-- Creator Corrupt, onderdeel 13: de gokken uit het Discord-kanaal detective.
-- Mensen typen in het detective-kanaal de namen van wie volgens hen corrupted is (maximaal 20).
-- Per persoon telt zijn laatste bericht waar namen in staan. In Beheer > Detective halen jullie alle gokken op,
-- vinken jullie aan wie echt corrupted is, en zien jullie wie de meeste goed had.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 9 en 10.

-- Opruimen van de eerdere opzet met slash-opdrachten (als die al was uitgevoerd)
drop function if exists public.detective_namen(text, text);
drop function if exists public.detective_toevoegen(text, text, text, text);
drop function if exists public.detective_weg(text, text, text);
drop function if exists public.detective_lijst(text, text);
drop function if exists public.detective_check(text);
drop function if exists public.detective_zoek(text);
drop function if exists public.detective_open();
drop function if exists public.detective_open_zetten(boolean);
alter table public.discord_instellingen drop column if exists detective_sleutel;
alter table public.discord_instellingen drop column if exists gokken_open;
alter table public.discord_instellingen add column if not exists detective_opgehaald_op timestamptz;
insert into public.discord_instellingen (id) values (1) on conflict (id) do nothing;

-- 1. Het laatste bericht met namen per Discord-account, en de namen die daarin herkend zijn
create table if not exists public.detective_berichten (
  discord_id text primary key check (discord_id ~ '^[0-9]{15,22}$'),
  discord_naam text not null,
  tekst text not null,
  bericht_op timestamptz not null
);
alter table public.detective_berichten enable row level security;
revoke all on public.detective_berichten from anon, authenticated;

drop table if exists public.detective_gokken;
create table public.detective_gokken (
  discord_id text not null references public.detective_berichten(discord_id) on delete cascade,
  aanmelding_id bigint not null references public.aanmeldingen(id) on delete cascade,
  volgorde integer not null,
  primary key (discord_id, aanmelding_id)
);
alter table public.detective_gokken enable row level security;
revoke all on public.detective_gokken from anon, authenticated;

-- 2. Wie is echt corrupted (vullen jullie in Beheer in)
create table if not exists public.detective_corrupted (
  aanmelding_id bigint primary key references public.aanmeldingen(id) on delete cascade
);
alter table public.detective_corrupted enable row level security;
revoke all on public.detective_corrupted from anon, authenticated;
drop policy if exists "corrupted lezen" on public.detective_corrupted;
create policy "corrupted lezen" on public.detective_corrupted
  for select to authenticated using (public.is_beheerder() or public.staff_mag('detective'));
drop policy if exists "corrupted zetten door beheer" on public.detective_corrupted;
create policy "corrupted zetten door beheer" on public.detective_corrupted
  for insert to authenticated with check (public.is_beheerder());
drop policy if exists "corrupted weghalen door beheer" on public.detective_corrupted;
create policy "corrupted weghalen door beheer" on public.detective_corrupted
  for delete to authenticated using (public.is_beheerder());
grant select, insert, delete on public.detective_corrupted to authenticated;

-- Staff kan het onderdeel Detective aangezet krijgen (alleen kijken)
alter table public.staff drop constraint if exists staff_rechten_check;
alter table public.staff add constraint staff_rechten_check
  check (rechten <@ array['overzicht', 'aanmeldingen', 'opmerkingen', 'afspraken', 'spots', 'overlays', 'detective']::text[]);

-- 3. Opslaan wat uit Discord is opgehaald (alleen beheerders). p_berichten: [{discord_id, discord_naam, tekst, bericht_op}]
-- Een naam telt als de Minecraft-naam of de naam van een geaccepteerde deelnemer los in het bericht staat.
create or replace function public.detective_opslaan(p_berichten jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n_berichten integer; n_mensen integer;
begin
  if not public.is_beheerder() then raise exception 'geen_toegang'; end if;
  if jsonb_typeof(p_berichten) <> 'array' or jsonb_array_length(p_berichten) > 20000 then raise exception 'ongeldig'; end if;

  drop table if exists tmp_bericht;
  drop table if exists tmp_treffer;
  create temporary table tmp_bericht on commit drop as
    select b->>'discord_id' as discord_id, left(coalesce(b->>'discord_naam', 'onbekend'), 64) as discord_naam,
           left(coalesce(b->>'tekst', ''), 4000) as tekst, (b->>'bericht_op')::timestamptz as bericht_op
    from jsonb_array_elements(p_berichten) b
    where b->>'discord_id' ~ '^[0-9]{15,22}$';
  n_berichten := (select count(*) from tmp_bericht);

  -- welke deelnemers staan in welk bericht, en waar
  create temporary table tmp_treffer on commit drop as
    select t.discord_id, t.bericht_op, a.id as aanmelding_id,
           least(
             case when lower(t.tekst) ~ ('(^|[^a-z0-9_])' || lower(a.minecraft) || '([^a-z0-9_]|$)')
                  then strpos(lower(t.tekst), lower(a.minecraft)) else 999999 end,
             case when char_length(a.naam) >= 3 and strpos(lower(t.tekst), lower(a.naam)) > 0
                  then strpos(lower(t.tekst), lower(a.naam)) else 999999 end
           ) as plek
    from tmp_bericht t
    join public.aanmeldingen a on a.status = 'geaccepteerd'
      and ( lower(t.tekst) ~ ('(^|[^a-z0-9_])' || lower(a.minecraft) || '([^a-z0-9_]|$)')
         or (char_length(a.naam) >= 3 and strpos(lower(t.tekst), lower(a.naam)) > 0) );

  -- per persoon: het laatste bericht waar minstens één naam in staat
  delete from public.detective_berichten;
  insert into public.detective_berichten (discord_id, discord_naam, tekst, bericht_op)
    select distinct on (t.discord_id) t.discord_id, t.discord_naam, t.tekst, t.bericht_op
    from tmp_bericht t
    where exists (select 1 from tmp_treffer x where x.discord_id = t.discord_id and x.bericht_op = t.bericht_op)
    order by t.discord_id, t.bericht_op desc;

  insert into public.detective_gokken (discord_id, aanmelding_id, volgorde)
    select discord_id, aanmelding_id, rn from (
      select x.discord_id, x.aanmelding_id, row_number() over (partition by x.discord_id order by min(x.plek), x.aanmelding_id) as rn
      from tmp_treffer x join public.detective_berichten b on b.discord_id = x.discord_id and b.bericht_op = x.bericht_op
      group by x.discord_id, x.aanmelding_id
    ) s where rn <= 20;

  n_mensen := (select count(*) from public.detective_berichten);
  update public.discord_instellingen set detective_opgehaald_op = now() where id = 1;
  return jsonb_build_object('berichten', n_berichten, 'mensen', n_mensen);
end $$;
revoke execute on function public.detective_opslaan(jsonb) from public, anon;
grant execute on function public.detective_opslaan(jsonb) to authenticated;

-- 4. Voor de beheerpagina
create or replace function public.detective_stand()
returns table (id bigint, naam text, minecraft text, stemmen bigint, corrupted boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_beheerder() or public.staff_mag('detective')) then raise exception 'geen_toegang'; end if;
  return query
    select a.id, a.naam, a.minecraft,
           (select count(*) from public.detective_gokken g where g.aanmelding_id = a.id),
           exists (select 1 from public.detective_corrupted c where c.aanmelding_id = a.id)
    from public.aanmeldingen a where a.status = 'geaccepteerd'
    order by 4 desc, a.naam;
end $$;

-- Uitslag: 1 punt per goede naam. Per persoon ook welke namen gegokt zijn en het bericht zelf.
drop function if exists public.detective_ranglijst();
create or replace function public.detective_ranglijst()
returns table (discord_naam text, punten bigint, namen bigint, gokken jsonb, tekst text, bericht_op timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_beheerder() or public.staff_mag('detective')) then raise exception 'geen_toegang'; end if;
  return query
    select b.discord_naam,
           count(g.aanmelding_id) filter (where c.aanmelding_id is not null),
           count(g.aanmelding_id),
           coalesce(jsonb_agg(jsonb_build_object('naam', a.naam, 'goed', c.aanmelding_id is not null) order by g.volgorde)
                    filter (where g.aanmelding_id is not null), '[]'::jsonb),
           b.tekst, b.bericht_op
    from public.detective_berichten b
    left join public.detective_gokken g on g.discord_id = b.discord_id
    left join public.aanmeldingen a on a.id = g.aanmelding_id
    left join public.detective_corrupted c on c.aanmelding_id = g.aanmelding_id
    group by b.discord_id, b.discord_naam, b.tekst, b.bericht_op
    order by 2 desc, 3 asc, 1;
end $$;

create or replace function public.detective_opgehaald() returns timestamptz
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_beheerder() or public.staff_mag('detective')) then raise exception 'geen_toegang'; end if;
  return (select detective_opgehaald_op from public.discord_instellingen where id = 1);
end $$;

revoke execute on function public.detective_stand() from public, anon;
revoke execute on function public.detective_ranglijst() from public, anon;
revoke execute on function public.detective_opgehaald() from public, anon;
grant execute on function public.detective_stand() to authenticated;
grant execute on function public.detective_ranglijst() to authenticated;
grant execute on function public.detective_opgehaald() to authenticated;
