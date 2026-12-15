-- Creator Corrupt, onderdeel 16: in Beheer > Bestanden ook een link toevoegen in plaats van een bestand.
-- Bijvoorbeeld een Google Docs-, Google Sheets-, OneDrive- of SharePoint-link, zodat jullie er samen in kunnen werken.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 15.

alter table public.bestanden add column if not exists link text;
alter table public.bestanden alter column pad drop not null;
alter table public.bestanden alter column bestandsnaam drop not null;

-- Elke regel is óf een geüpload bestand óf een link (alleen http/https)
alter table public.bestanden drop constraint if exists bestand_of_link;
alter table public.bestanden add constraint bestand_of_link check (
  (link is null and pad is not null and bestandsnaam is not null)
  or (link is not null and pad is null and bestandsnaam is null
      and link ~* '^https?://[^\s]+$' and char_length(link) <= 2000)
);

grant insert (link) on public.bestanden to authenticated;
grant update (link) on public.bestanden to authenticated;
