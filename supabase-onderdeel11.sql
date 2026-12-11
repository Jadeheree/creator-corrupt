-- Creator Corrupt, onderdeel 11: de testknop stuurt een voorbeeld van elke soort melding.
-- Voer dit uit na onderdeel 9 en 10. Daarna: select public.discord_test();  (of de knop in Beheer > Overzicht)

create or replace function public.discord_test() returns text
language plpgsql security definer set search_path = public as $$
declare
  t bigint := extract(epoch from now() + interval '2 days')::bigint;
  wanneer text := '<t:' || t || ':F> (<t:' || t || ':R>)';
  wie text := 'Testcreator (Twitch: testcreator, Discord: testcreator)';
begin
  if auth.uid() is not null and not public.is_beheerder() then raise exception 'geen_toegang'; end if;
  if not exists (select 1 from public.discord_instellingen where id = 1 and webhook_url is not null) then
    return 'Nog geen webhook ingesteld. Zet eerst je webhook-link in Supabase (zie SETUP.md, 1h).';
  end if;

  perform public.discord_melding('🧪 TEST · 🆕 Nieuwe aanmelding: Testcreator', 9129471,
    'Er is een nieuwe creator aangemeld. Bekijk en accepteer de aanmelding op de beheerpagina.',
    jsonb_build_array(
      public.discord_veld('Naam', 'Testcreator'), public.discord_veld('Twitch', 'testcreator'),
      public.discord_veld('Minecraft', 'Testcreator_MC'), public.discord_veld('Discord', 'testcreator'),
      public.discord_veld('Camera', 'Ja'), public.discord_veld('Kanaal', 'https://www.twitch.tv/testcreator', false)));

  perform public.discord_melding('🧪 TEST · 💬 Nieuwe vraag of opmerking', 15911244,
    '> Dit is een testopmerking. Zo ziet een vraag van een creator eruit.',
    jsonb_build_array(public.discord_veld('Van', wie, false)));

  perform public.discord_melding('🧪 TEST · 📅 Introductiecall ingepland', 5211865,
    'Er is een introductiecall ingepland.',
    jsonb_build_array(public.discord_veld('Wie', wie, false), public.discord_veld('Wanneer', wanneer), public.discord_veld('Duur', '15 minuten')));

  perform public.discord_melding('🧪 TEST · ❌ Introductiecall geannuleerd', 9149081,
    'Deze tijd is weer vrij.',
    jsonb_build_array(public.discord_veld('Wie', wie, false), public.discord_veld('Was op', wanneer)));

  perform public.discord_melding('🧪 TEST · 📍 Spot geclaimd: 1 (Restaurant)', 4174719,
    'Op deze plek komt de skin van deze creator in de lobby.',
    jsonb_build_array(public.discord_veld('Spot', '1 · Restaurant'), public.discord_veld('Wie', wie, false)));

  return '5 testmeldingen verstuurd (aanmelding, opmerking, call ingepland, call geannuleerd, spot). Kijk in jullie Discord-kanaal.';
end $$;
revoke execute on function public.discord_test() from public, anon;
grant execute on function public.discord_test() to authenticated;
