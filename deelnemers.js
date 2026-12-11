// Lijst met deelnemers voor de pagina deelnemers.html.
// Zolang deze lijst leeg is, toont de pagina mysterie-kaarten met een vraagteken.
//
// Voeg per deelnemer een regel toe, bijvoorbeeld:
//   { naam: 'Naam', minecraft: 'MinecraftNaam', skin: 'img/skins/naam.png', twitch: 'https://www.twitch.tv/...', youtube: 'https://www.youtube.com/@...' },
//
// - minecraft: Minecraft Java-naam; dan verschijnt hun skin-hoofd (mag leeg blijven)
// - skin: hun skin als PNG in de map img/skins/, bijvoorbeeld 'img/skins/naam.png' (64x64 of 64x32).
//   Het hoofdje daaruit komt op hun kaart en in de popups. Heeft iemand een skin, dan wint die van minecraft.
// - twitch / youtube: volledige link; laat leeg ('') als ze dat kanaal niet hebben
window.DEELNEMERS = [
];
