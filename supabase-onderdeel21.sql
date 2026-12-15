-- Creator Corrupt, onderdeel 21: de herinnering een dag voor een meeting ook in het Discord-kanaal meeting.
-- De dagelijkse ronde (/api/meeting-herinnering in Vercel) roept deze functie aan voor elke meeting van morgen,
-- naast de DM's naar de genodigden. Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 20.

create or replace function public.discord_meeting_herinnering(p_meeting bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  m record;
  wie text;
  wanneer text;
begin
  select * into m from public.meetings where id = p_meeting;
  if m is null then return; end if;
  select string_agg(l.naam, ', ' order by l.naam) into wie
    from public.meeting_genodigden g join public.meeting_leden l on l.id = g.lid_id
    where g.meeting_id = m.id;
  wanneer := case when (m.begint_op at time zone 'Europe/Amsterdam')::date = (now() at time zone 'Europe/Amsterdam')::date then 'Vandaag' else 'Morgen' end;
  perform public.discord_meeting_melding(
    '⏰ ' || wanneer || ' om ' || to_char(m.begint_op at time zone 'Europe/Amsterdam', 'HH24:MI') || ': ' || m.titel,
    4174719,  -- groen #3FB37F
    coalesce(m.omschrijving, 'Herinnering: ' || lower(wanneer) || ' is er een meeting.'),
    jsonb_build_array(
      public.discord_veld('Wanneer', public.discord_meeting_tijd(m.begint_op), false),
      public.discord_veld('Duur', m.duur_min || ' minuten'),
      public.discord_veld('Waar', m.plek),
      public.discord_veld('Wie', wie, false)
    ));
end $$;
revoke execute on function public.discord_meeting_herinnering(bigint) from public, anon, authenticated;
grant execute on function public.discord_meeting_herinnering(bigint) to service_role;
