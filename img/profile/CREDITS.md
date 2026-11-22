# Profile background photographs

These photographs are bundled with Ludus under the [Unsplash License](https://unsplash.com/license). They are used as integrated profile backgrounds. No Unsplash API is used; no runtime requests go to Unsplash.

- **slate** — Nathan Anderson — [original photograph](https://unsplash.com/photos/mountain-covered-with-fog-4WxMcRGPlyQ)
- **aurora** — McKayla Crump — [original photograph](https://unsplash.com/photos/northern-lights-3OR-XFzKSBo)
- **sunset** — Denys Nevozhai — [original photograph](https://unsplash.com/photos/orange-desert-under-gray-cloudy-sky-at-day-qR9aHNJituA)
- **grid** — Natalya Letunova — [original photograph](https://unsplash.com/photos/illuminated-skyline-and-harbor-in-hong-kong-lZXyGjsRnP0)
- **stars** — Jake Weirick — [original photograph](https://unsplash.com/photos/milky-way-at-night-l2_h97Lpxtk)
## Illustrated profile backgrounds

- **anime-sakura.webp** — Oyasumi, [Japanese style simple backgrounds](https://opengameart.org/content/japanese-style-simple-backgrounds), CC0. Resized and converted to WebP. Also used for Sakura breeze with a CSS petal overlay.
- **anime-rendezvous.webp** — David Revoy, [The rendezvous](https://www.davidrevoy.com/article638/illustration-the-rendezvous), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resized and converted to WebP; cropped only by the profile display. Original: https://www.davidrevoy.com/data/images/artworks/2018-03-28_The-rendezvous_by-David-Revoy.jpg
- **anime-fantasy.webp** — David Revoy, [Fantasy Landscape](https://www.davidrevoy.com/article201/fantasy-landscape), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resized and converted to WebP; cropped only by the profile display. Original: https://www.davidrevoy.com/data/images/blog/2007/2007-Fantasy-landscape_by_David-Revoy.jpg

Aurora flow reuses the credited Unsplash photograph above with a CSS light overlay. All art is bundled locally; no Supabase Storage or external requests are needed to show it.
## Real animated files loaded online

The Online collection loads actual animation files from their public hosts. Only fixed curated URLs are allowed; profiles save item IDs, never user URLs. GIF first-frame WebP posters are bundled for loading/offline fallback. Originals are not stored in Supabase.

- **Dusk forest GIF** — [Animated Forest at dusk](https://opengameart.org/content/animated-forest-at-dusk), ShggothSlave, CC0.
- **Cyberpunk street GIF / Synth city GIF** — [Synth Cities Environment](https://ansimuz.itch.io/cyberpunk-street-environment), ansimuz, CC0; original GIFs hosted by img.itch.zone.
- **Orbit rings / Orbit spinner / Ripple halo** — [SVG-Loaders](https://github.com/SamHerbert/SVG-Loaders), Sam Herbert, MIT. Real SVG/SMIL animations, revision 561eacac2f46e2b02e48df547324dcea94a6a1c5. License included in SVG-Loaders-LICENSE.txt.

GIFs play on selection/hover in the shop and on visible equipped profiles/posts. Reduced-motion and hidden-page states use static posters or plain frames. These media require the public host to be reachable; browser caching avoids repeated downloads.

City GIFs are converted on first use to locally cached WebP forward/reverse loops to avoid the camera reset. Originals: ansimuz, CC0. Page scenery reuses the same credited assets independently of the cover.

Decorative avatar APNGs load from the Steam public media CDN: Citizen Sleeper (Pixel circuit), A Hat in Time (Prismatic aura), Now Loading (Anime companions). Artwork belongs to its respective publisher; these are not original Ludus artwork or an official Steam integration. Exact URLs are recorded in online_credits.json.

## Coleção 1.8.1: fotografias CC0

Fotografias publicadas no Unsplash e copiadas para o Wikimedia Commons sob CC0 1.0 (domínio público). Recortadas a 16:9, redimensionadas e convertidas para WebP. Ficheiros e endereços exactos em photo_credits.json.

- **photo-neon-streets.webp** — JINDONG H — [página no Commons](https://commons.wikimedia.org/wiki/File:Neon_streets_(Unsplash).jpg)
- **photo-hillside-dusk.webp** — Kasper Bertelsen — [página no Commons](https://commons.wikimedia.org/wiki/File:Griffith_Observatory_skyline_at_sunset._(Unsplash).jpg)
- **photo-beach-palms.webp** — Stuart Guest-Smith — [página no Commons](https://commons.wikimedia.org/wiki/File:Venice_Beach_palm_trees_at_sunset_(Unsplash).jpg)
- **photo-red-desert.webp** — Luca Bravo — [página no Commons](https://commons.wikimedia.org/wiki/File:Road_through_the_red_desert_(Unsplash).jpg)
- **photo-night-drive.webp** — Fré Sonneveld — [página no Commons](https://commons.wikimedia.org/wiki/File:Night_Desert_Drives_(Unsplash).jpg)
- **photo-monument-valley.webp** — Tegan Mierle — [página no Commons](https://commons.wikimedia.org/wiki/File:Sunset_at_Monument_Valley_(Unsplash).jpg)
- **photo-storm.webp** — Dominik QN — [página no Commons](https://commons.wikimedia.org/wiki/File:Lighting_Storm_at_Night_(Unsplash).jpg)
- **photo-milky-lake.webp** — Andrew Coelho — [página no Commons](https://commons.wikimedia.org/wiki/File:Milky_Way_Lake_Mountains_(Unsplash).jpg)
- **photo-purple-night.webp** — Vincentiu Solomon — [página no Commons](https://commons.wikimedia.org/wiki/File:Sublime_purple_night_sky_(Unsplash).jpg)
- **photo-tequila-sunset.webp** — Josh Rose — [página no Commons](https://commons.wikimedia.org/wiki/File:Tequila_Sunset_(Unsplash).jpg)
- **photo-neon-red-green.webp** — Matt Alaniz — [página no Commons](https://commons.wikimedia.org/wiki/File:Green_and_Red_(Unsplash).jpg)

Lightning strike, Heatwave, Light sweep, Starlit lake, Sunset bloom e VHS night drive usam estas fotografias com camadas de luz em CSS. Blue waves e Particle drift são só CSS.

## Coleção 1.8.1: loops animados

Warped City, Magic Cliffs, Mountain Dusk, Sunny Land e Gothicvania Cemetery — ansimuz, CC0. Os GIF originais vêm de img.itch.zone e são convertidos no primeiro uso em loops WebP de ida e volta, guardados em cache local (profile_media.py). Os posters do primeiro fotograma estão em background-online-*-poster.webp.

## Coleção 1.8.1: molduras animadas

Mais 27 molduras APNG do CDN público da Steam (itens da Loja de Pontos), escolhidas só de jogos sem conteúdo adulto. A arte pertence a cada editora; não é arte original do Ludus nem uma integração oficial da Steam. Endereços exactos e jogo de origem em online_credits.json.
