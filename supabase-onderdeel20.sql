-- Creator Corrupt, onderdeel 20: melding in Discord als er een meeting wordt ingepland, verplaatst of verwijderd.
-- Gaat via dezelfde webhook en organisatie-rol als de andere meldingen (onderdeel 9).
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 9 en 19.

-- Dag en tijd in Nederlandse tijd, bijvoorbeeld "woensdag 16 december om 20:00"
create or replace function public.discord_meeting_tijd(p_op timestamptz) returns text
language sql stable set search_path = public as $$
  select (array['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'])[extract(dow from p_op at time zone 'Europe/Amsterdam')::int + 1]
    || ' ' || extract(day from p_op at time zone 'Europe/Amsterdam')::int
    || ' ' || (array['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'])[extract(month from p_op at time zone 'Europe/Amsterdam')::int]
    || ' om ' || to_char(p_op at time zone 'Europe/Amsterdam', 'HH24:MI');
$$;

create or replace function public.discord_na_meeting() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.discord_melding(
      '🗓️ Meeting ingepland: ' || new.titel,
      9129471,  -- paars #8B4DFF
      coalesce(new.omschrijving, 'Er is een nieuwe meeting ingepland. Wie is uitgenodigd krijgt een dag van tevoren een herinnering per DM.'),
      jsonb_build_array(
        public.discord_veld('Wanneer', public.discord_meeting_tijd(new.begint_op), false),
        public.discord_veld('Duur', new.duur_min || ' minuten'),
        public.discord_veld('Waar', new.plek),
        public.discord_veld('Ingepland door', new.door_naam)
      ));
  elsif tg_op = 'UPDATE' then
    if new.begint_op is distinct from old.begint_op then
      perform public.discord_melding(
        '🔁 Meeting verplaatst: ' || new.titel,
        15911244,  -- geel #F2C94C
        'Deze meeting heeft een nieuwe tijd.',
        jsonb_build_array(
          public.discord_veld('Nieuwe tijd', public.discord_meeting_tijd(new.begint_op), false),
          public.discord_veld('Was', public.discord_meeting_tijd(old.begint_op), false),
          public.discord_veld('Waar', new.plek)
        ));
    end if;
  elsif tg_op = 'DELETE' then
    if old.begint_op > now() then
      perform public.discord_melding(
        '❌ Meeting geannuleerd: ' || old.titel,
        9149081,  -- grijs #8B9A99
        'Deze meeting gaat niet door.',
        jsonb_build_array(public.discord_veld('Zou zijn op', public.discord_meeting_tijd(old.begint_op), false)));
    end if;
    return old;
  end if;
  return new;
end $$;
revoke execute on function public.discord_na_meeting() from public, anon, authenticated;

drop trigger if exists discord_na_meeting on public.meetings;
create trigger discord_na_meeting after insert or delete or update of begint_op on public.meetings
  for each row execute function public.discord_na_meeting();
