-- Creator Corrupt, onderdeel 5: spotlijst alleen voor ingelogde mensen, en omschrijvingen per spot.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 3 en 4.

-- 1. Zonder in te loggen kun je de spots niet meer opvragen
revoke execute on function public.spots_lijst() from anon;
grant execute on function public.spots_lijst() to authenticated;

-- 2. Testnamen als omschrijving van de spots (later aan te passen in Table Editor > spots, kolom naam)
update public.spots s set naam = v.naam
from (values
  (1, 'Restaurant'), (2, 'Auto'), (3, 'Picknicktafel'), (4, 'Fontein'), (5, 'Bankje bij de vijver'),
  (6, 'Marktkraam'), (7, 'Bushalte'), (8, 'Lantaarnpaal'), (9, 'Kampvuur'), (10, 'Boomhut'),
  (11, 'Steiger'), (12, 'Roeiboot'), (13, 'Bakkerij'), (14, 'Bibliotheek'), (15, 'Bloemenwinkel'),
  (16, 'Waterput'), (17, 'Windmolen'), (18, 'Brug'), (19, 'Tuinhuisje'), (20, 'Schommel'),
  (21, 'Glijbaan'), (22, 'Zandbak'), (23, 'IJskraam'), (24, 'Terras'), (25, 'Parasol'),
  (26, 'Hangmat'), (27, 'Tent'), (28, 'Caravan'), (29, 'Treinstation'), (30, 'Perron'),
  (31, 'Kiosk'), (32, 'Muziekpodium'), (33, 'Standbeeld'), (34, 'Klokkentoren'), (35, 'Molenrad'),
  (36, 'Visvijver'), (37, 'Zwembad'), (38, 'Duikplank'), (39, 'Strandstoel'), (40, 'Strandhuisje'),
  (41, 'Hooiberg'), (42, 'Schuur'), (43, 'Moestuin'), (44, 'Kippenhok'), (45, 'Paardenstal'),
  (46, 'Tractor'), (47, 'Kas'), (48, 'Bloementuin'), (49, 'Prieel'), (50, 'Vlaggenmast'),
  (51, 'Uitkijktoren'), (52, 'Grot'), (53, 'Waterval'), (54, 'Grote rots'), (55, 'Brievenbus'),
  (56, 'Telefooncel'), (57, 'Fietsenrek'), (58, 'Benzinepomp'), (59, 'Vuurtoren'), (60, 'Oude boom')
) as v(nummer, naam)
where s.nummer = v.nummer;
