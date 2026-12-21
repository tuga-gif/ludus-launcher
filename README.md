<p align="center">
  <img src="img/logo_ludus.png" width="96" alt="">
</p>

<h1 align="center">Ludus Launcher</h1>

<p align="center">
  A free game launcher for Windows and Linux.<br>
  <a href="https://luduslauncher.store">Website</a> ·
  <a href="https://github.com/tuga-gif/ludus-launcher/releases/latest">Download</a> ·
  <a href="https://discord.gg/XRqMF8xcPA">Discord</a>
</p>

---

This repository has the main parts of Ludus: the store, the library, the
GameBase, GhostPass, the download engines, the emulators, themes and
achievements. It is here so people can see how Ludus works, learn from it and
report problems.

Please read the [license](LICENSE) before reusing anything: copies of Ludus
published elsewhere are not allowed, and if you use one of our systems in your
own project, give credit.

If you just want to use the launcher, get the installer from the
[releases page](https://github.com/tuga-gif/ludus-launcher/releases/latest).

## Ludus 2.1

[Windows x64](https://github.com/tuga-gif/ludus-launcher/releases/download/v2.1.1/LudusLauncher-Setup-2.1.1-x64.exe) · [Linux AppImage](https://github.com/tuga-gif/ludus-launcher/releases/download/v2.1.1/LudusLauncher-2.1.1-x86_64.AppImage) · [Debian / Ubuntu](https://github.com/tuga-gif/ludus-launcher/releases/download/v2.1.1/LudusLauncher-2.1.1-amd64.deb)

Open **What's new in 2.1** in the Library to revisit the seven chapters added
in the 2.1.1 update. The guide is available in all six launcher languages.

Import games from another drive, browse local ROMs and check which emulator
components are missing before you play. Linux users can launch compatible
Windows games with umu-run or Wine. See the [release notes](https://github.com/tuga-gif/ludus-launcher/releases/tag/v2.1.1)
for setup instructions and file checksums.

## What's in here

- `catalogue_page.py`, `details_game.py`, `biblioteca_page.py` — the store,
  game pages and the library.
- `gamebase_*.py`, `emulador.py`, `consola.py` — the GameBase and the
  emulators.
- `nexus_*.py`, `nexus_page.html` — GhostPass.
- `engines/` — the download engines, including Swarm (BitTorrent through
  libtorrent).
- `downloads_page.py`, `instalador.py`, `fontes*.py` — downloads, installs and
  sources.
- `achievement_watcher.py`, `conquistas_*.py` — achievements.
- `temas*.py` — themes.
- `tv_page.py`, `js/tv_*.js` — TV mode, made for a controller and the big
  screen.
- `js/idioma*.js`, `config/idiomas.json` — the translations (English,
  Portuguese, Brazilian Portuguese, Spanish, French and Russian).
- `gog_api.py`, `criticas_wikipedia.py` — GOG prices and game reviews.
- `plugins.py`, `plugins_page.py`, `js/plugins_*.js` — community plugins and
  the limits they run under.
- `plugin-sdk/` — the kit for making a plugin: a guide and a full example.
- `recap.py`, `recap_page.py` — the yearly Recap of your games.
- `js/`, `css/`, `img/`, `sons/` — the interface.

## What is not included

To keep Ludus and its users safe, some parts are private:

- accounts, login, profiles, the community and Ludus Points;
- the database, the server and everything that talks to them with keys;
- the local server core, the Electron shell and the protections of the
  installer;
- cloud saves and anything that handles personal tokens;
- our game list (`games_list.py` and `adult_games.json` are empty).

Because of this, the repository is not meant to be built into a full copy of
Ludus.

## Contributing

Bug reports are welcome in the issues. If you find a security problem, don't
open a public issue: write to luduslauncher@gmail.com.

## Contributors

Thank you to the people who help make Ludus:

- [tuga-gif](https://github.com/tuga-gif)
- [AlfonsoSilvas](https://github.com/AlfonsoSilvas)
- [ABpowerMF](https://github.com/ABpowerMF)

## License

See [LICENSE](LICENSE). In short: you can read and learn from the code, you
can't republish Ludus as your own, and you must credit Ludus if you reuse a
part of it.
