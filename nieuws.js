// Nieuws en video's van Creator Corrupt.
// Nieuw bericht? Zet het BOVENAAN in de lijst. De homepage toont automatisch de nieuwste twee.
// datum: jjjj-mm-dd. link: mag leeg zijn. youtube: het stukje na watch?v= (mag leeg zijn).
const CC_NIEUWS = [
  { datum: '2026-12-23', titel: 'De datum is bekend',
    tekst: 'Creator Corrupt loopt van zondag 7 tot en met zondag 28 februari 2027. Op de tijdlijn zie je wanneer de special events, de stemmingen en de finale zijn.',
    link: 'hoe-werkt-het.html#tijdlijn', linktekst: 'Bekijk de tijdlijn' },
  { datum: '2026-12-15', titel: 'Volg ons op Instagram en TikTok',
    tekst: 'Creator Corrupt staat nu ook op Instagram en TikTok. Daar delen we als eerste nieuws, hints en video\'s.',
    link: 'https://www.instagram.com/creatorcorrupt', linktekst: 'Naar Instagram' },
];

// De trailer: zet hier het YouTube-ID (het stukje na watch?v=). Leeg = "Trailer komt binnenkort".
const CC_TRAILER = '';

// Video's op de nieuwspagina, nieuwste bovenaan. De nieuwste staat ook op de homepage.
const CC_VIDEOS = [
  // { titel: 'Uitlegvideo', youtube: 'abc123XYZ' },
];

(function () {
  const MND = ['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
  const datum = d => { const [j, m, dg] = d.split('-').map(Number); return dg + ' ' + MND[m - 1] + ' ' + j; };
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kaart = n => {
    const extern = /^https?:/.test(n.link || '');
    return '<article class="nieuws-item"><time datetime="' + esc(n.datum) + '">' + datum(n.datum) + '</time>' +
      '<h3>' + esc(n.titel) + '</h3><p>' + esc(n.tekst) + '</p>' +
      (n.link ? '<a href="' + esc(n.link) + '"' + (extern ? ' target="_blank" rel="noopener"' : '') + '>' + esc(n.linktekst || 'Lees meer') + ' &rarr;</a>' : '') +
      '</article>';
  };
  const embed = (id, titel) => '<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '" title="' + esc(titel) + '" allowfullscreen loading="lazy"></iframe></div>';
  const leeg = (kop, sub) => '<div class="video"><div class="video-placeholder"><span class="play" aria-hidden="true"></span><strong>' + kop + '</strong><span>' + sub + '</span></div></div>';
  const trailer = () => CC_TRAILER ? embed(CC_TRAILER, 'Trailer Creator Corrupt') : leeg('Trailer komt binnenkort', 'Houd deze pagina in de gaten.');
  // homepage: nieuwste video, anders de trailer
  const vidHome = document.getElementById('nieuws-video-home');
  if (vidHome) {
    const v = CC_VIDEOS[0];
    vidHome.innerHTML = v
      ? '<p class="nieuws-video-label">Laatste video</p>' + embed(v.youtube, v.titel) + '<p class="nieuws-video-titel">' + esc(v.titel) + '</p>'
      : '<p class="nieuws-video-label">Trailer</p>' + trailer();
  }
  const trailerEl = document.getElementById('nieuws-trailer');
  if (trailerEl) trailerEl.innerHTML = trailer();
  const home = document.getElementById('nieuws-laatste');
  if (home) home.innerHTML = CC_NIEUWS.slice(0, 2).map(kaart).join('') || '<p class="nieuws-leeg">Nog geen nieuws.</p>';
  const alles = document.getElementById('nieuws-alles');
  if (alles) alles.innerHTML = CC_NIEUWS.map(kaart).join('') || '<p class="nieuws-leeg">Nog geen nieuws.</p>';
  const vids = document.getElementById('nieuws-videos');
  if (vids) vids.innerHTML = CC_VIDEOS.length
    ? CC_VIDEOS.map(v => '<figure class="nieuws-video"><div class="video"><iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(v.youtube) + '" title="' + esc(v.titel) + '" allowfullscreen loading="lazy"></iframe></div><figcaption>' + esc(v.titel) + '</figcaption></figure>').join('')
    : '<div class="video"><div class="video-placeholder"><span class="play" aria-hidden="true"></span><strong>Video\'s komen binnenkort</strong><span>De uitlegvideo van een event of de finale staat hier de dag van tevoren.</span></div></div>';
})();
