-- Creator Corrupt, onderdeel 14: bij de aanmelding een vinkje of je ook meedoet aan een andere SMP, en zo ja welke.
-- Voer dit één keer uit in Supabase > SQL Editor.

alter table public.aanmeldingen add column if not exists andere_smp boolean not null default false;
alter table public.aanmeldingen add column if not exists andere_smp_naam text;
alter table public.aanmeldingen drop constraint if exists andere_smp_geldig;
alter table public.aanmeldingen add constraint andere_smp_geldig check (
  (not andere_smp and andere_smp_naam is null)
  or (andere_smp and char_length(btrim(andere_smp_naam)) between 1 and 100)
);

-- invullen bij het aanmelden
grant insert (andere_smp, andere_smp_naam) on public.aanmeldingen to authenticated;

-- later aanpassen via Gegevens aanpassen
create or replace function public.wijzig_andere_smp(p_andere_smp boolean, p_naam text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'niet_ingelogd'; end if;
  update public.aanmeldingen set
    andere_smp = coalesce(p_andere_smp, false),
    andere_smp_naam = case when coalesce(p_andere_smp, false) then btrim(p_naam) else null end
  where user_id = auth.uid();
  if not found then raise exception 'niet_aangemeld'; end if;
end $$;
revoke execute on function public.wijzig_andere_smp(boolean, text) from public, anon;
grant execute on function public.wijzig_andere_smp(boolean, text) to authenticated;
