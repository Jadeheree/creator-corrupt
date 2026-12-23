# Inhoud van de twee documenten. Pas hier de tekst aan en draai daarna: python3 tools/regels/maak.py
VERSIE = '23 december 2026'
CONTACT = 'jadetwitch@hotmail.com'

DOCS = [
{
 'id': 'voorwaarden',
 'titel': 'Voorwaarden en privacy',
 'kop': ('Voorwaarden', 'en privacy'),
 'intro': 'Dit document geldt voor iedereen die zich aanmeldt voor of meedoet aan Creator Corrupt. Creator Corrupt wordt georganiseerd door Jade (jadeheree) en Bintje (bintje__), hierna “de organisatie”. Hierin staat wat je met de organisatie afspreekt en wat we met je gegevens doen. De spelregels staan in een apart document.',
 'secties': [
  ('Wie kan meedoen', 'ul', [
    'Je bent <b>minimaal 13 jaar</b> oud.',
    'Ben je jonger dan 16 jaar, dan heb je <b>toestemming van een ouder of verzorger</b> nodig om je aan te melden, mee te doen en in streams en opnames te verschijnen. De organisatie kan vragen om die toestemming te laten zien.',
    'De gegevens die je bij je aanmelding invult, moeten kloppen.',
  ]),
  ('Streams, opnames en content', 'ul', [
    'Creator Corrupt wordt gestreamd en opgenomen. Door mee te doen geef je toestemming dat je <b>gameplay, stem, Minecraft-naam, skin en kanaalnaam</b> te zien en te horen zijn in streams, clips, overlays en posts van de organisatie en van andere deelnemers.',
    'Streams en opnames van het event kunnen ook na het event online blijven staan.',
    'Wil je niet meer in nieuwe posts van de organisatie te zien zijn, laat het dan weten. Wat al gepubliceerd is, vooral door andere deelnemers, kan niet altijd worden weggehaald.',
    'Je houdt je aan de regels van het platform waarop je streamt, zoals de richtlijnen van Twitch, YouTube of TikTok. Wat je op je eigen kanaal zegt of laat zien, is je eigen verantwoordelijkheid.',
  ]),
  ('Organisatie en wijzigingen', 'ul', [
    'Meedoen is gratis. Er zijn geen prijzen of vergoedingen verbonden aan meedoen, tenzij de organisatie dat apart aankondigt.',
    'Je mag zelf altijd stoppen met meedoen. Laat het de organisatie dan even weten.',
    'De organisatie mag deze voorwaarden, de spelregels en de planning aanpassen als dat nodig is. Belangrijke wijzigingen delen we op tijd via Discord en de website.',
  ]),
  ('Aansprakelijkheid', 'ul', [
    'Meedoen is op eigen risico. De organisatie is niet aansprakelijk voor verlies van items, builds of voortgang, bijvoorbeeld door bugs, crashes of storingen van de server. Dit geldt niet als de schade komt door opzet of grove nalatigheid van de organisatie.',
    'De organisatie doet haar best om de server online te houden binnen de openingstijden, maar kan dit niet garanderen.',
    'Creator Corrupt is geen officieel Minecraft-product en is niet goedgekeurd door of verbonden aan Mojang of Microsoft. Op de server gelden ook de Minecraft-gebruiksvoorwaarden (EULA).',
  ]),
  ('Privacy', 'ul', [
    f'<b>Wie is verantwoordelijk?</b> De organisatie (Jade en Bintje). Vragen over je gegevens stuur je naar <b>{CONTACT}</b> of via Discord aan Jade of Bintje.',
    '<b>Welke gegevens?</b> Bij je aanmelding: je naam, je Twitch-account (naam en profielfoto, via inloggen met Twitch), Minecraft-naam, Discord-naam, e-mailadres, de link naar je kanaal en je socials, of je een microfoon en camera hebt en of je ook meedoet aan een andere SMP. Daarnaast wat je zelf op de website of in onze Discord doet, zoals je gekozen spot, je afspraak voor de introductiecall, je opmerkingen en je notities in het logboek.',
    '<b>Waarvoor?</b> Alleen om deelnemers te kiezen, contact met je op te nemen en het event te organiseren en te spelen. We verwerken je gegevens omdat dat nodig is om je te laten meedoen. We verkopen je gegevens niet.',
    '<b>Wie ziet ze?</b> Alleen de organisatie en de staff. Doe je mee, dan zetten we je naam, Minecraft-naam, skin en kanaal op de deelnemerspagina en in de lobby. Je e-mailadres is nooit openbaar.',
    '<b>Welke diensten gebruiken we?</b> Supabase (opslag, op servers in de Europese Unie), Vercel (de website), Twitch (inloggen) en Discord (meldingen voor de staff in een besloten kanaal). Kijk je een video op de website, dan laadt YouTube die video. Sommige van deze bedrijven zitten in de Verenigde Staten en werken met de afspraken die de Europese Unie daarvoor verplicht stelt.',
    '<b>Hoe lang?</b> Uiterlijk <b>30 maart 2027</b> verwijderen we je aanmeldgegevens, ook als je niet gekozen bent. Streams en opnames vallen hier niet onder (zie hoofdstuk 2).',
    '<b>Jouw rechten.</b> Je mag je gegevens inzien, laten aanpassen of laten verwijderen, en bezwaar maken. Stuur daarvoor een mail of een bericht. Ben je het niet eens met hoe we met je gegevens omgaan, dan kun je een klacht indienen bij de Autoriteit Persoonsgegevens.',
  ]),
 ],
 'vinkje': 'Ik heb de voorwaarden en privacy gelezen en ga akkoord',
 'akkoord': '<b>Akkoord.</b> Door het vinkje “Ik heb de voorwaarden en privacy gelezen en ga akkoord” aan te zetten op het aanmeldformulier, verklaar je dat je dit document hebt gelezen en ermee akkoord gaat. Ben je jonger dan 16 jaar, dan verklaar je ook dat je ouder of verzorger toestemming heeft gegeven.',
},
{
 'id': 'spelregels',
 'titel': 'Spelregels',
 'kop': ('Spelregels', ''),
 'intro': 'Dit document geldt voor iedereen die meedoet aan Creator Corrupt. Hierin staat hoe het event werkt en aan welke regels je je in de game houdt. De voorwaarden en de privacy staan in een apart document.',
 'secties': [
  ('Het event', 'ul', [
    'Creator Corrupt is een Minecraft-event op <b>Minecraft Java Edition</b> van <b>zondag 7 tot en met zondag 28 februari 2027</b>.',
    'De server is open binnen de openingstijden die de organisatie bekendmaakt.',
  ]),
  ('Meedoen', 'ul', [
    'Je speelt op Minecraft Java Edition met een eigen, geldig account.',
    'Je hebt een <b>verstaanbare microfoon</b>. Een camera is niet verplicht, maar wel fijn.',
    'Je meldt je aan via het formulier op de website en logt daarvoor in met Twitch.',
    'Een aanmelding geeft geen garantie op een plek. De organisatie kiest wie er meedoet, met maximaal 60 creators.',
    'Ben je gekozen, dan doe je mee aan een korte introductiecall voordat het event begint.',
  ]),
  ('Spelregels', 'ol', [
    'Vertel nooit aan iemand of je corrupted bent. Staff kijkt mee op Twitch en controleert hierop.',
    'Alleen PvP met zwaarden.',
    'Geen spawners of automatische farms. Alleen zombie-farms zijn toegestaan.',
    'Houd je aan de itemlimieten hieronder.',
    'Geen hacked clients, x-ray of andere oneerlijke mods.',
    'Behandel iedereen met respect. Discriminatie, bedreigen, intimideren en pesten zijn verboden, in de server, op Discord en op stream.',
    'Bij een conflict word je die dag uit de server gehaald en volgt de dag erna een gesprek. Wordt het niet opgelost, dan lig je uit de server.',
  ]),
  ('Stemmen', 'ul', [
    'Vanaf dag 18 (woensdag 24 februari 2027) wordt er elke dag gestemd. Bij elke stemming gaat er één creator uit.',
    'Ga je dood, dan verlies je je eerstvolgende stem. Je speelt wel gewoon verder.',
    'Ben je niet online tijdens een stemming, dan telt je laatste stem voor de volgende stemming.',
    'Word je eruit gestemd, dan lig je eruit. Er is geen weg terug.',
  ]),
  ('Itemlimieten', 'table', [('Elytra','Uitgeschakeld'),('Tridents','Uitgeschakeld'),('End crystals','Uitgeschakeld'),('Ender pearls','Maximaal 5'),('Golden apples','Maximaal 20'),('Villagers','Uitgeschakeld')]),
  ('Streamen en content', 'ul', [
    'Je mag zelf streamen en content maken over het event, zolang je daarmee geen rollen, uitslagen of geheime onderdelen van het event verklapt voordat die officieel bekend zijn.',
  ]),
  ('Overtredingen', 'ul', [
    'De organisatie en de staff beslissen over overtredingen. Die beslissingen zijn definitief.',
    'Wie zich niet aan de spelregels houdt, kan op elk moment van het event worden uitgesloten.',
    'De organisatie mag spelregels, itemlimieten, events en planning aanpassen als dat nodig is. Belangrijke wijzigingen delen we op tijd via Discord en de website.',
  ]),
 ],
 'vinkje': 'Ik heb de spelregels gelezen en houd me eraan',
 'akkoord': '<b>Akkoord.</b> Door het vinkje “Ik heb de spelregels gelezen en houd me eraan” aan te zetten op het aanmeldformulier, verklaar je dat je dit document hebt gelezen en dat je je aan de spelregels houdt.',
},
]
