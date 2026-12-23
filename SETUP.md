# Creator Corrupt online zetten (Vercel + Supabase)

Beide diensten zijn gratis voor een site als deze.

## 1. Database voor aanmeldingen (Supabase)
1. Maak een gratis account op supabase.com en klik op **New project**. Kies een regio in Europa (bijvoorbeeld Frankfurt) en bewaar het database-wachtwoord.
2. Open **SQL Editor**, plak de hele inhoud van `supabase.sql` en klik op **Run**.
3. Ga naar **Project Settings > API**. Kopieer de **Project URL** en de **anon public** key naar `config.js`.
4. Zet de wijziging op GitHub (vraag Claude om te pushen).

Aanmeldingen bekijken: Supabase > **Table Editor > aanmeldingen**. Daar kun je ze ook exporteren als CSV.

`supabase.sql` maakt ook de tierlist aan: de tabel `tier_stemmen` (alle ingestuurde stemmen) en het overzicht
`tier_resultaten` (gemiddelde per deelnemer, dit toont de site). Bezoekers kunnen alleen stemmen toevoegen.
Let op: er is geen login, dus iemand die zijn browsergegevens wist kan opnieuw stemmen. Voor een fan-tierlist is dat meestal prima.

## 1b. Inloggen met Twitch (beheerpagina)
De pagina `beheer.html` toont aanmeldingen, tierlist-stemmen en de overlays. Iedereen logt in met Twitch,
maar alleen accounts in de tabel `beheerders` zien iets. Dat regelt de database zelf.
1. Supabase > **Authentication > Sign In / Providers > Twitch**: kopieer de **Callback URL**
   (zoiets als `https://JOUW-PROJECT.supabase.co/auth/v1/callback`).
2. Maak een Twitch-app op https://dev.twitch.tv/console/apps/create:
   - **OAuth Redirect URLs**: de Callback URL uit stap 1
   - **Category**: Website Integration, **Client Type**: Confidential
   - Kopieer de **Client ID** en maak een **New Secret**.
3. Terug in Supabase bij Twitch: zet hem aan, plak de Client ID en het Client Secret en klik op **Save**.
   Het Client Secret komt nooit in de site of op GitHub.
4. Supabase > **Authentication > URL Configuration**:
   - **Site URL**: `https://creator-corrupt.vercel.app`
   - **Redirect URLs**: voeg `https://creator-corrupt.vercel.app/**` toe
5. Bintje en Jade loggen één keer in via **Inloggen organisatie** onderaan de site. Ze zien dan nog
   "geen toegang". Voer daarna in de **SQL Editor** uit:
   ```sql
   insert into public.beheerders (user_id, naam)
   select user_id, 'bintje__' from auth.identities
   where provider = 'twitch' and lower('bintje__') in (lower(identity_data->>'nickname'), lower(identity_data->>'name'), lower(identity_data->>'preferred_username'), lower(identity_data->>'slug'));
   insert into public.beheerders (user_id, naam)
   select user_id, 'Jadeheree' from auth.identities
   where provider = 'twitch' and lower('Jadeheree') in (lower(identity_data->>'nickname'), lower(identity_data->>'name'), lower(identity_data->>'preferred_username'), lower(identity_data->>'slug'));
   ```
6. Opnieuw inloggen (of de pagina vernieuwen): daarna staat **Beheer** in het menu.

Had je `supabase.sql` al eerder uitgevoerd? Voer dan alleen het stuk vanaf "Beheer: alleen Bintje en Jade" uit.

## 1c. Aanmelden met Twitch en een spot kiezen (onderdeel 3)
De aanmeldpagina werkt in drie stappen: inloggen met Twitch, gegevens invullen en een spot in de lobby kiezen.
1. Supabase > **SQL Editor**: plak de hele inhoud van `supabase-onderdeel3.sql` en klik op **Run** (na `supabase.sql`).
2. Er staan dan 60 spots klaar (Spot 1 t/m Spot 60). Namen aanpassen: **Table Editor > spots**, kolom `naam`.
3. Regels die de database zelf afdwingt:
   - alleen ingelogde mensen kunnen zich aanmelden, één keer per Twitch-account;
   - een spot kiezen kan alleen na het aanmelden, één spot per persoon, en de keuze is definitief;
   - een gekozen spot blijft zichtbaar in de lijst, maar als bezet; niemand ziet wie hem heeft (behalve beheer);
   - beheer kan een spot vrijgeven (tabblad **Spots** op de beheerpagina). Verwijder je een aanmelding, dan komt de spot vanzelf vrij.

## 1d. Accepteren en introductiecall (onderdeel 4)
1. Supabase > **SQL Editor**: plak de hele inhoud van `supabase-onderdeel4.sql` en klik op **Run** (na onderdeel 3).
2. Beheerpagina > **Aanmeldingen**: zet de status per creator op **Geaccepteerd** of **Afgewezen**.
3. Beheerpagina > **Afspraken**: kies een dag, begin- en eindtijd en hoeveel minuten per call, en klik op **Tijden toevoegen**.
4. Geaccepteerde creators zien in stap 2 de knop **Plan een afspraak met ons** en kiezen een vrije tijd.
   Een gekozen tijd is daarna bezet. Ze kunnen hun afspraak zelf annuleren tot de call begint.
   Zet je iemand terug van Geaccepteerd, dan vervalt zijn afspraak.

## 1e. Spotnamen en opmerkingen (onderdeel 5 en 6)
1. Supabase > **SQL Editor**: voer `supabase-onderdeel5.sql` uit (spotlijst alleen na inloggen, testnamen voor de spots) en daarna `supabase-onderdeel6.sql` (opmerkingen).
2. Creators sturen onder de spots een opmerking. Op de beheerpagina staan ze onder **Opmerkingen**, met van wie ze komen.
3. Beheerders die inloggen op de aanmeldpagina gaan meteen naar beheer. Via **Naar aanmelding** zien ze de pagina zoals creators.

## 1f. Logboek (onderdeel 7, in plaats van de tierlist)
1. Supabase > **SQL Editor**: voer `supabase-onderdeel7.sql` uit.
2. Op `logboek.html` loggen kijkers in met Twitch en houden ze per dag (21 pagina's) bij wie ze verdenken en waarom. Een logboek is privé.
3. Zet in `config.js` bij `eventStart` de eerste dag van het event (bijvoorbeeld `"2027-01-04"`). Dan krijgt elke pagina een datum en opent het boek op vandaag.
4. Zolang `deelnemers.js` leeg is, is het logboek een voorbeeld met genummerde hoofdjes, alleen bewaard in de browser.

## 1g. Socials, gegevens aanpassen en 60 per pagina (onderdeel 8)
1. Supabase > **SQL Editor**: voer `supabase-onderdeel8.sql` uit. Dit moet vóór het pushen: de aanmeldpagina stuurt nu socials mee.
2. Creators kunnen tot 6 socials toevoegen (YouTube, TikTok, Instagram, Kick, X, Twitch of Anders) en hun gegevens later aanpassen met **Gegevens aanpassen**. Status en akkoord op de regels kunnen ze niet zelf veranderen.
3. In het logboek past nu iedereen (60) op een pagina. Onder het boek staan alle deelnemers om naar een pagina te slepen.

## 1h. Meldingen in Discord (onderdeel 9)
1. Supabase > **SQL Editor**: voer `supabase-onderdeel9.sql` uit.
2. Discord: kanaal > **Kanaal bewerken > Integraties > Webhooks > Nieuwe webhook** > **Webhook-URL kopiëren**.
3. Discord: zet **Gebruikersinstellingen > Geavanceerd > Ontwikkelaarsmodus** aan. Ga naar **Serverinstellingen > Rollen**, klik rechts op de organisatie-rol > **Rol-ID kopiëren**.
4. Voer het stukje onderaan `supabase-onderdeel9.sql` uit met je eigen webhook-link en rol-ID, en daarna `select public.discord_test();`.
5. Meldingen: paars = nieuwe aanmelding, geel = vraag of opmerking, blauw = introductiecall ingepland, grijs = call geannuleerd, groen = spot geclaimd.
   De webhook-link staat alleen in de database. Zet hem nooit in de website of in GitHub.

## 1i. Staff en testmelding (onderdeel 10)
1. Supabase > **SQL Editor**: voer `supabase-onderdeel10.sql` uit.
2. Laat iemand één keer met Twitch op de site inloggen. Voeg diegene dan in **Beheer > Staff** toe met de Twitch-naam en vink aan wat diegene mag zien.
3. Staff kan alleen kijken en niets aanpassen. Dat wordt in de database afgedwongen.
4. Voer ook `supabase-onderdeel11.sql` uit. De knop **Testmeldingen naar Discord** in **Beheer > Overzicht** stuurt dan een voorbeeld van elke soort melding.

## 1j. Gokken uit het Discord-kanaal detective (onderdeel 13)
Mensen typen in het kanaal detective de namen van wie volgens hen corrupted is (maximaal 20). Per persoon telt zijn laatste bericht waar namen in staan. Alleen Minecraft-namen en namen van geaccepteerde aanmeldingen worden herkend.
1. Supabase > **SQL Editor**: voer `supabase-onderdeel13.sql` uit.
2. https://discord.com/developers/applications > **New Application** (bijvoorbeeld "Creator Corrupt Detective").
3. **Bot**: zet **Message Content Intent** aan en klik op **Save Changes**. Klik op **Reset Token** en kopieer de token.
4. **OAuth2 > URL Generator**: vink `bot` aan, en daaronder **View Channels** en **Read Message History**. Open de link onderaan en voeg de bot toe aan jullie server.
   Zorg dat de bot het kanaal detective kan zien (kanaal bewerken > Machtigingen, als het kanaal afgeschermd is).
5. Vercel > project creator-corrupt > **Settings > Environment Variables**. Zet daar:
   - `DISCORD_BOT_TOKEN` = de token uit stap 3
   - `DETECTIVE_KANAAL` = het ID van het kanaal detective (rechtsklik op het kanaal > Kanaal-ID kopiëren)
   Ga daarna naar **Deployments**, klik bij de laatste op de drie puntjes > **Redeploy**.
6. **Beheer > Detective** > **Gokken ophalen uit Discord**. Vink aan wie echt corrupted is; de uitslag (1 punt per goede naam) staat ernaast.
   Zet de bot-token nooit in de website of in GitHub.

## 1k. Bestanden in Beheer (onderdeel 15)
In **Beheer > Bestanden** zetten jullie documenten neer, zoals titels, het plan van aanpak en de planning (Word, Excel, PowerPoint, PDF of CSV, max 50 MB).
1. Supabase > **SQL Editor**: voer `supabase-onderdeel15.sql` uit. Dit maakt de afgeschermde opslagmap `bestanden` en de lijst met titels aan.
2. Klaar. Kies in **Beheer > Bestanden** een bestand, geef het een titel en soort, en klik op **Uploaden**. Met **Downloaden** open je het weer.
3. Alleen beheerders kunnen uploaden en verwijderen. Staff ziet en downloadt de bestanden alleen als **Bestanden** voor diegene aanstaat in **Beheer > Staff**.
4. Ook links toevoegen (Google Docs, Google Sheets, OneDrive, SharePoint) om samen in te werken: voer `supabase-onderdeel16.sql` uit. Kies dan bij **Toevoegen als** voor **Link**. Zet in het document zelf de deelinstellingen goed, anders kunnen anderen er niet in.
5. Ook afbeeldingen (PNG en JPG) uploaden: voer `supabase-onderdeel18.sql` uit.

## 1l. Takenlijst in Beheer (onderdeel 17)
1. Supabase > **SQL Editor**: voer `supabase-onderdeel17.sql` uit.
2. In **Beheer > Taken** voeg je taken toe met voor wie en een deadline, zet je ze op Te doen, Bezig of Klaar, en vink je ze af.
3. Staff ziet de takenlijst alleen als **Taken** voor diegene aanstaat in **Beheer > Staff**, en kan niets aanpassen.

## 1m. Meetings met een herinnering per DM (onderdeel 19)
In **Beheer > Meetings** plannen jullie meetings. Iedereen die is uitgenodigd krijgt een dag van tevoren rond 9 uur een DM van de bot.
1. Supabase > **SQL Editor**: voer `supabase-onderdeel19.sql` uit.
2. De DM's gaan via dezelfde Discord-bot als Detective (zie 1j, stap 2 t/m 4). Die bot moet in jullie server zitten.
3. Vercel > project creator-corrupt > **Settings > Environment Variables**. Zet daar (bij Production):
   - `DISCORD_BOT_TOKEN` = de token van de bot (staat er al als Detective werkt)
   - `SUPABASE_SERVICE_ROLE_KEY` = Supabase > **Project Settings > API Keys** > de **secret** / **service_role** key. Geheim: nooit in de website of in GitHub zetten.
   - `CRON_SECRET` = een lang willekeurig wachtwoord dat je zelf verzint (bijvoorbeeld 40 letters en cijfers). Vercel stuurt het mee, zodat alleen Vercel de herinneringen kan starten.
   Ga daarna naar **Deployments** > drie puntjes bij de laatste > **Redeploy**.
4. **Beheer > Meetings > DM-lijst**: voeg iedereen toe met zijn Discord-ID (Ontwikkelaarsmodus aan, rechtsklik op iemand > **Gebruikers-ID kopiëren**) en klik op **Test-DM**.
   Komt de DM niet aan? Diegene moet in dezelfde server zitten als de bot, en bij die server **Privacyinstellingen > Directe berichten** aan hebben staan.
5. Vercel > **Settings > Cron Jobs** laat de dagelijkse taak zien (`/api/meeting-herinnering`, elke dag om 8:00 UTC, dus 9:00 in de winter en 10:00 in de zomer). Daar kun je hem ook met **Run** meteen laten lopen.

6. Melding in het Discord-kanaal **meeting** bij een nieuwe, verplaatste of geannuleerde meeting: voer `supabase-onderdeel20.sql` uit (na onderdeel 9).
   Maak in Discord bij het kanaal meeting een webhook (**Kanaal bewerken > Integraties > Webhooks > Nieuwe webhook > Webhook-URL kopiëren**) en voer uit:
   `update public.discord_instellingen set meeting_webhook_url = 'JOUW-WEBHOOK-LINK' where id = 1;`
7. Herinnering een dag van tevoren ook in het kanaal meeting: voer `supabase-onderdeel21.sql` uit (na onderdeel 20). De dagelijkse ronde stuurt dan naast de DM's ook een bericht in het kanaal.

## 2. Website online (Vercel)
1. Maak een account op vercel.com en log in met GitHub.
2. Klik op **Add New > Project**, kies de repository `creator-corrupt` en klik op **Import**.
3. Laat alles staan zoals het is: **Framework Preset: Other**, geen build command. Klik op **Deploy**.
4. Je krijgt een adres zoals `creator-corrupt.vercel.app`. Bij elke push naar GitHub zet Vercel de nieuwe versie vanzelf online.

## 3. Eigen domein (optioneel)
Vercel > je project > **Settings > Domains** > voeg je domein toe en volg de stappen voor de DNS-instellingen.

## 4. GitHub Pages uitzetten
Draait de site op Vercel, dan kun je GitHub Pages uitzetten zodat er niet twee versies online staan:
GitHub > repository > **Settings > Pages** > **Unpublish site** (of vraag Claude).

## Logboek: 22 dagen
Het event duurt 22 dagen (zondag 7 t/m zondag 28 februari 2027). Plak `supabase-onderdeel22.sql` in Supabase > SQL Editor en klik op **Run**. Dit maakt het logboek compleet aan (ook als onderdeel 7, 8 en 12 nooit zijn gedraaid), met dag 1 t/m 22.

## Gevonden worden in Google
De site heeft een `sitemap.xml`, `robots.txt`, vaste adressen (canonical), een deelafbeelding (`img/delen.png`) en gegevens over Creator Corrupt voor Google. Alles gaat uit van **https://www.creatorcorrupt.com**.
1. Zorg dat het domein werkt (zie hoofdstuk 3) en zet in Vercel > **Settings > Domains** `creatorcorrupt.com` op **Redirect to www.creatorcorrupt.com**. Laat ook het `.vercel.app`-adres doorsturen naar www.creatorcorrupt.com als Vercel dat aanbiedt.
2. Ga naar https://search.google.com/search-console, klik op **Property toevoegen** > **Domein**, vul `creatorcorrupt.com` in en zet het TXT-record dat Google geeft bij je domeinpartij.
3. Ga in Search Console naar **Sitemaps**, vul `sitemap.xml` in en klik op **Indienen**.
4. Ga naar **URL-inspectie**, vul `https://www.creatorcorrupt.com/` in en klik op **Indexering aanvragen**. Doe dit ook voor `/hoe-werkt-het`.
5. Google heeft meestal een paar dagen tot twee weken nodig. Links naar de site vanaf Instagram, TikTok, Twitch en YouTube helpen om sneller en hoger gevonden te worden.

## Voorwaarden en spelregels aanpassen
Er zijn twee documenten: `voorwaarden.pdf` (voorwaarden en privacy) en `spelregels.pdf`. De tekst staat op één plek: `tools/regels/inhoud.py`.
1. Pas de tekst aan in `tools/regels/inhoud.py` en zet `VERSIE` op de datum van vandaag.
2. Draai `python3 tools/regels/maak.py`. Dat maakt beide PDF's opnieuw en zet dezelfde tekst op de aanmeldpagina en de pagina Regels.
3. Verhoog `voorwaardenVersie` in `config.js`, zodat je bij elke aanmelding ziet met welke versie iemand akkoord ging.
4. Draai één keer `supabase-onderdeel23.sql` in Supabase: daarmee wordt ook het aparte akkoord op de spelregels opgeslagen.

## Let op
- De anon key in `config.js` is bedoeld om openbaar te zijn. De beveiliging zit in de regels in `supabase.sql`:
  bezoekers kunnen alleen een aanmelding toevoegen, niet lezen of wijzigen.
- Zet **nooit** de `service_role` key in de site.
- Aanmeldingen bevatten persoonsgegevens (e-mail, namen). Verwijder ze na het event, zoals in de voorwaarden staat.
