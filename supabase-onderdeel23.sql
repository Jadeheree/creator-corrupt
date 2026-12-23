-- Creator Corrupt, onderdeel 23: bij aanmelden apart akkoord op de spelregels
-- (naast "voorwaarden en privacy"). Je kunt dit veilig vaker uitvoeren.

-- leeg bij oude aanmeldingen, die gingen akkoord met het oude document met alles in één
alter table public.aanmeldingen add column if not exists spelregels_akkoord boolean;

grant insert (spelregels_akkoord) on public.aanmeldingen to authenticated;

-- een nieuwe aanmelding kan alleen als je ook akkoord bent met de spelregels
create or replace function public.aanmelding_spelregels() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.spelregels_akkoord is not true then
    raise exception 'Geef akkoord op de spelregels (spelregels_akkoord).';
  end if;
  return new;
end $$;
drop trigger if exists aanmelding_spelregels on public.aanmeldingen;
create trigger aanmelding_spelregels before insert on public.aanmeldingen
  for each row execute function public.aanmelding_spelregels();
