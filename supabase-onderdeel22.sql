-- Creator Corrupt, onderdeel 22: het logboek heeft 22 dagen (zondag 7 t/m zondag 28 februari 2027).
-- Plak dit in Supabase > SQL Editor en klik op Run. Je kunt het veilig vaker uitvoeren.

do $$
declare c text;
begin
  -- haal de oude controle "dag tussen 1 en 21" weg, hoe die ook heet
  for c in
    select conname from pg_constraint
    where conrelid = 'public.logboek'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%dag%'
  loop
    execute format('alter table public.logboek drop constraint %I', c);
  end loop;
end $$;

alter table public.logboek add constraint logboek_dag_check check (dag between 1 and 22);
