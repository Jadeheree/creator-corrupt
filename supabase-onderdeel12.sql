-- Creator Corrupt, onderdeel 12: in het logboek geef je iedereen een rol: veilig, verdacht of zeker corrupt.
-- Voer dit één keer uit in Supabase > SQL Editor.

alter table public.logboek add column if not exists rol text not null default 'verdacht';
alter table public.logboek drop constraint if exists logboek_rol_geldig;
alter table public.logboek add constraint logboek_rol_geldig check (rol in ('veilig', 'verdacht', 'corrupt'));

-- je mag de rol van je eigen notities aanpassen (de policies laten alleen je eigen rijen toe)
grant update (rol) on public.logboek to authenticated;
