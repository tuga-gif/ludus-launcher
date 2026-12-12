














import os
import json
import time
import threading
import re
import configparser

# ── As conquistas do cliente Steam ────────────────────────────────────────
#
# Tudo o que este ficheiro procura sao ficheiros de emulador: CODEX, GOLDBERG,
# RUNE, GSE. Quando o jogo e o da Steam a serio nao existe nenhum deles --
# quem guarda as conquistas e o proprio cliente. Medido nesta maquina: 29
# jogos com conquistas desbloqueadas na Steam e o Ludus a mostrar zero em
# todos.
#
# O import falha em silencio de proposito. Se o modulo nao viajar num build,
# o resto continua a funcionar como antes; o que se perde e esta fonte.
try:
    import conquistas_steam
except Exception as _e:                       # pragma: no cover
    conquistas_steam = None
    print("[ACH-WATCHER] conquistas_steam indisponivel (%s): as conquistas "
          "da Steam a serio ficam de fora" % _e)

















def _make_group_paths(group: str) -> list[tuple[str, str]]:
    """
    Gera os 4 caminhos canónicos para um grupo que usa a raiz
    %PUBLIC%\\Documents\\Steam\\<GRUPO>\\<steamid>\\.
    """
    base = rf"{{public}}\Documents\Steam\{group}\{{steam_id}}"
    return [
        (group, base + r"\achievements.ini"),
        (group, base + r"\achievements.json"),
        (group, base + r"\Achievements.ini"),
        (group, base + r"\Achievements.json"),
    ]



_PUBLIC_STEAM_GROUPS = [
    "RUNE",
    "CODEX",
    "CPY",
    "PLAZA",
    "HOODLUM",
    "TENOKE",
    "FCKDRM",
    "SKIDROW",
    "3DM",
    "FLT",
    "DOGE",
    "ONLINE",
    "PROPHET",
    "RELOADED",
    "STEAMPUNKS",
    "FLTDOX",
    "DARKSiDERS",
    "EMPRESS",
    "RAZOR",
    "DEVIANCE",
    "LMAN",
]

_WATCHER_PATHS: list[tuple[str, str]] = []


for _g in _PUBLIC_STEAM_GROUPS:
    _WATCHER_PATHS.extend(_make_group_paths(_g))


_WATCHER_PATHS += [

    ("GOLDBERG", r"{appdata}\Goldberg SteamEmu Saves\{steam_id}\achievements.json"),
    ("GOLDBERG", r"{appdata}\Goldberg SteamEmu Saves\{steam_id}\Achievements.json"),
    ("GOLDBERG", r"{localapp}\Goldberg SteamEmu Saves\{steam_id}\achievements.json"),

    # gbe_fork (Goldberg moderno) — grava em "GSE Saves"
    ("GSE",      r"{appdata}\GSE Saves\{steam_id}\achievements.json"),
    ("GSE",      r"{appdata}\GSE Saves\{steam_id}\Achievements.json"),
    ("GSE",      r"{appdata}\GSE Saves\{steam_id}\achievements.ini"),
    ("GSE",      r"{localapp}\GSE Saves\{steam_id}\achievements.json"),
    ("GSE",      r"{appdata}\GSE Saves\{steam_id}\remote\achievements.json"),


    ("SSE",      r"{appdata}\SmartSteamEmu\{steam_id}\achievements.json"),
    ("SSE",      r"{programdata}\SmartSteamEmu\{steam_id}\achievements.json"),


    ("ALI213",   r"{appdata}\Ali213\{steam_id}\achievements.json"),
    ("ALI213",   r"{localapp}\Ali213\{steam_id}\achievements.json"),


    ("RLD",      r"{programdata}\Steam\RLD!\{steam_id}\achievements.json"),
    ("RLD",      r"{programdata}\Steam\RLD!\{steam_id}\Achievements.json"),


    ("CPY",      r"{appdata}\CPY_SAVES\{steam_id}\achievements.ini"),

    # Online-Fix: o emulador dos jogos com multijogador desbloqueado. Grava
    # num INI com `achieved=true`, numa pasta própria e não na de "Steam" --
    # por isso as conquistas de um jogo da Online-Fix nunca apareciam (o Ready
    # or Not desta máquina tinha uma desbloqueada e o Ludus mostrava zero).
    ("ONLINEFIX", r"{public}\Documents\OnlineFix\{steam_id}\Stats\Achievements.ini"),
    ("ONLINEFIX", r"{public}\Documents\OnlineFix\{steam_id}\Stats\achievements.ini"),
    ("ONLINEFIX", r"{public}\Documents\OnlineFix\{steam_id}\Achievements.ini"),
    ("ONLINEFIX", r"{appdata}\OnlineFix\{steam_id}\Stats\Achievements.ini"),


    ("FLT",      r"{appdata}\FairLight\{steam_id}\achievements.ini"),


    ("GENERIC",  r"{public}\Documents\Steam\{steam_id}\achievements.json"),
    ("GENERIC",  r"{public}\Documents\Steam\{steam_id}\achievements.ini"),
    ("GENERIC",  r"{appdata}\Steam\{steam_id}\achievements.json"),
    ("GENERIC",  r"{appdata}\Steam\{steam_id}\achievements.ini"),
    ("GENERIC",  r"{programdata}\Steam\{steam_id}\achievements.json"),
    ("GENERIC",  r"{programdata}\Steam\{steam_id}\achievements.ini"),
]



def appids_com_conquistas_de_emulador() -> list[str]:
    """Os jogos que têm conquistas gravadas por um emulador nesta máquina.

    São os jogos que não vieram da Steam (repacks, Online-Fix), e que por isso
    não aparecem no cliente Steam. Lê-se só o nome das pastas, que é o appid:
    a página Conquistas usa isto para os listar mesmo que nunca tenham sido
    abertos pelo Ludus. Um appid só entra se a pasta tiver um ficheiro de
    conquistas que algum dos caminhos acima reconheça.
    """
    raizes = set()
    for _grupo, modelo in _WATCHER_PATHS:
        if "{steam_id}" not in modelo:
            continue
        raiz = _resolve_path(modelo.split("{steam_id}", 1)[0], "")
        raizes.add(os.path.normpath(raiz))
    encontrados = set()
    for raiz in raizes:
        try:
            nomes = os.listdir(raiz)
        except OSError:
            continue
        for nome in nomes:
            if not nome.isdigit() or nome in encontrados:
                continue
            for _grupo, modelo in _WATCHER_PATHS:
                caminho = _resolve_path(modelo, nome)
                if os.path.normpath(caminho).startswith(os.path.join(raiz, nome) + os.sep) \
                        and os.path.isfile(caminho):
                    encontrados.add(nome)
                    break
    return sorted(encontrados)


def _caminhos_do_steam(appid) -> list[tuple[str, str]]:
    """Os ficheiros de estado do cliente Steam para este jogo.

    Calculados a cada chamada e nao uma vez no `start()`: o Steam pode nem
    estar aberto quando o jogo arranca, e o ficheiro so aparece quando ele
    sincroniza. Custa um `listdir` de uma pasta com uma centena de entradas.
    """
    if conquistas_steam is None:
        return []
    try:
        return [("STEAM", caminho)
                for caminho in conquistas_steam.caminhos_de_estado(appid)]
    except Exception as e:
        print(f"[ACH-WATCHER] Steam: {e}")
        return []


def _appid_do_ficheiro_steam(caminho: str) -> str:
    """`UserGameStats_1278113564_1808500.bin` -> `1808500`."""
    achado = re.search(r"UserGameStats_\d+_(\d+)\.bin$",
                       os.path.basename(caminho))
    return achado.group(1) if achado else ""


def _parse_steam_bin(caminho: str) -> dict[str, bool]:
    """As conquistas desbloqueadas num ficheiro do cliente Steam.

    Devolve so as desbloqueadas, e nao o universo todo: quem chama junta isto
    ao esquema, que e onde vive a lista completa.
    """
    if conquistas_steam is None:
        return {}
    appid = _appid_do_ficheiro_steam(caminho)
    if not appid:
        return {}
    try:
        return {nome: True for nome in conquistas_steam.conquistas(appid)}
    except Exception as e:
        print(f"[ACH-WATCHER] Steam ({appid}): {e}")
        return {}


def _resolve_path(template: str, steam_id: str) -> str:
    """Substitui variáveis no template pelo valor real."""
    user      = os.path.expanduser("~")
    appdata   = os.environ.get("APPDATA", os.path.join(user, "AppData", "Roaming"))
    programdata = os.environ.get("PROGRAMDATA", r"C:\ProgramData")
    localapp  = os.environ.get("LOCALAPPDATA", os.path.join(user, "AppData", "Local"))

    public    = os.environ.get("PUBLIC", r"C:\Users\Public")

    return (template
            .replace("{user}", user)
            .replace("{appdata}", appdata)
            .replace("{programdata}", programdata)
            .replace("{localapp}", localapp)
            .replace("{public}", public)
            .replace("{steam_id}", str(steam_id)))




def _parse_json_achievements(path: str) -> dict[str, bool]:
    """
    Parseia um ficheiro JSON de conquistas.
    Formatos suportados:
      { "ACH_NAME": { "earned": true/1, ... }, ... }           (CODEX/GOLDBERG)
      [ { "name": "ACH_NAME", "achieved": true }, ... ]        (genérico)
      { "achievements": { "ACH_NAME": { "achieved": 1 } } }   (alguns crackers)
    Devolve {ach_id: bool_desbloqueado}
    """
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            data = json.load(f)
    except Exception:
        return {}

    result = {}

    if isinstance(data, dict):

        if "achievements" in data and isinstance(data["achievements"], dict):
            data = data["achievements"]

        for key, val in data.items():
            if isinstance(val, dict):

                achieved = bool(
                    val.get("earned", 0)
                    or val.get("achieved", 0)
                    or val.get("unlocked", 0)
                    or val.get("Achieved", 0)
                    or val.get("Earned", 0)
                )
                result[key] = achieved
            elif isinstance(val, (int, bool)):
                result[key] = bool(val)

    elif isinstance(data, list):
        for item in data:
            if isinstance(item, dict):
                name = item.get("name") or item.get("id") or item.get("apiname", "")
                achieved = bool(
                    item.get("achieved", 0)
                    or item.get("earned", 0)
                    or item.get("unlocked", 0)
                )
                if name:
                    result[str(name)] = achieved

    return result


def _parse_ini_achievements(path: str) -> dict[str, bool]:
    """
    Parseia um ficheiro INI de conquistas (FLT, CPY, SKIDROW).
    Formato típico:
      [ACHIEVEMENT_NAME]
      achieved=1
    """
    try:
        cp = configparser.RawConfigParser()
        cp.read(path, encoding="utf-8")
        result = {}
        for section in cp.sections():
            achieved = cp.getboolean(section, "achieved", fallback=False)
            if not achieved:

                for key in ("earned", "unlocked", "Achieved", "Earned"):
                    try:
                        achieved = cp.getboolean(section, key, fallback=False)
                        if achieved:
                            break
                    except Exception:
                        pass
            result[section] = achieved
        return result
    except Exception:
        return {}


def _parse_achievement_file(path: str) -> dict[str, bool]:
    """Detecta o tipo de ficheiro e parseia."""
    if not os.path.isfile(path):
        return {}
    ext = os.path.splitext(path)[1].lower()
    if ext == ".ini":
        return _parse_ini_achievements(path)
    # KeyValues binario da Valve -- o formato do proprio cliente Steam.
    if ext == ".bin":
        return _parse_steam_bin(path)

    return _parse_json_achievements(path)




_SCHEMA_CACHE: dict[str, list] = {}
_SCHEMA_LOCK = threading.Lock()







def _schema_cache_dir() -> str:
    home = os.path.expanduser("~")
    d = os.path.join(home, "Documents", "LudusLauncher", "achievements_schema_cache")
    os.makedirs(d, exist_ok=True)
    return d


def _schema_cache_path(steam_id: str) -> str:
    return os.path.join(_schema_cache_dir(), f"{steam_id}.json")


def _load_schema_disk_cache(steam_id: str) -> list | None:
    """Lê o schema (lista no formato GetSchemaForGame) do disco, se existir."""
    path = _schema_cache_path(steam_id)
    if not os.path.isfile(path):
        return None
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        schema = data.get("schema")
        if schema:
            return schema
    except Exception as e:
        print(f"[ACH-WATCHER] cache disco corrompida para {steam_id}, a ignorar: {e}")
    return None


def _save_schema_disk_cache(steam_id: str, schema: list, source: str) -> None:
    """Persiste o schema no disco para nunca mais precisar de ir à rede."""
    if not schema:
        return
    path = _schema_cache_path(steam_id)
    try:
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({
                "steam_id": steam_id,
                "source":   source,
                "cached_at": time.time(),
                "schema":   schema,
            }, f, ensure_ascii=False, indent=2)
        os.replace(tmp, path)
    except Exception as e:
        print(f"[ACH-WATCHER] falha ao gravar cache disco para {steam_id}: {e}")


def _http_get_with_backoff(req, timeout: float, max_retries: int = 3):
    """
    Wrapper de urlopen com backoff exponencial específico para HTTP 429
    (rate limit) — protege os pedidos keyless à Steam quando vários jogos
    são pedidos em paralelo. Outros erros (timeout, 5xx, DNS) não fazem
    retry aqui; o chamador já trata exceções e devolve cache antiga/vazio.
    """
    import urllib.request as _ur
    import urllib.error as _ue
    delay = 1.5
    for attempt in range(max_retries):
        try:
            return _ur.urlopen(req, timeout=timeout)
        except _ue.HTTPError as e:
            if e.code == 429 and attempt < max_retries - 1:
                wait = delay * (2 ** attempt)
                print(f"[ACH-WATCHER] 429 da Steam, a aguardar {wait:.1f}s antes de repetir…")
                time.sleep(wait)
                continue
            raise
    raise RuntimeError("backoff esgotado")


def _fetch_steam_schema(steam_id: str, steam_api_key: str = "", lang: str = "portuguese") -> list:
    """
    Obtém o schema de conquistas da Steam Web API.
    Não requer autenticação do utilizador — só a API key pública.
    Se não houver key, devolve lista vazia (sem metadados).

    Ordem de resolução: memória → disco (permanente) → rede.
    """
    with _SCHEMA_LOCK:
        if steam_id in _SCHEMA_CACHE:
            return _SCHEMA_CACHE[steam_id]

    disk = _load_schema_disk_cache(steam_id)
    if disk is not None:
        with _SCHEMA_LOCK:
            _SCHEMA_CACHE[steam_id] = disk
        return disk

    if not steam_api_key:
        return []

    try:
        import urllib.request as _ur
        url = (
            f"https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/"
            f"?key={steam_api_key}&appid={steam_id}&l={lang}"
        )
        req = _ur.Request(url, headers={"User-Agent": "LudusLauncher/1.0"})
        with _http_get_with_backoff(req, timeout=10) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
        data = json.loads(raw)
        schema = (
            data.get("game", {})
                .get("availableGameStats", {})
                .get("achievements", [])
        )
        with _SCHEMA_LOCK:
            _SCHEMA_CACHE[steam_id] = schema
        _save_schema_disk_cache(steam_id, schema, source="steam_api")
        return schema
    except Exception as e:
        print(f"[ACH-WATCHER] Steam schema erro {steam_id}: {e}")
        return []


def _build_achievement_map(schema: list) -> dict[str, dict]:
    """Cria mapa {ach_id: {name, description, icon, icon_gray}} a partir do schema."""
    m = {}
    for a in schema:
        aid = a.get("name", "")
        if aid:
            m[aid] = {
                "name":        a.get("displayName", aid),
                "description": a.get("description", ""),
                "icon":        a.get("icon", ""),
                "icon_gray":   a.get("icongray", ""),
            }
    return m










_KEYLESS_CACHE: dict[str, list] = {}
_KEYLESS_LOCK = threading.Lock()


def _humanize_apiname(apiname: str) -> str:
    """Converte 'ACH_WIN_THE_GAME' → 'Win The Game' (fallback sem schema bonito)."""
    s = re.sub(r"^(ACH|ACHIEVEMENT|ACHIEVE|STAT)[_\-]*", "", apiname, flags=re.I)
    s = s.replace("_", " ").replace("-", " ").strip()
    s = re.sub(r"\s+", " ", s)
    return s.title() if s else apiname


def _fetch_global_percentages(steam_id: str) -> list:
    """Lista [{name(apiname), percent}] — keyless. Universo completo de conquistas.
    Documentação: https://partner.steamgames.com/doc/webapi/ISteamUserStats
    (GetGlobalAchievementPercentagesForApp não exige key)."""
    try:
        import urllib.request as _ur
        url = (
            "https://api.steampowered.com/ISteamUserStats/"
            f"GetGlobalAchievementPercentagesForApp/v0002/?gameid={steam_id}&format=json"
        )
        req = _ur.Request(url, headers={"User-Agent": "LudusLauncher/1.0"})
        with _http_get_with_backoff(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
        return data.get("achievementpercentages", {}).get("achievements", []) or []
    except Exception as e:
        print(f"[ACH-WATCHER] global%% keyless erro {steam_id}: {e}")
        return []


def _fetch_community_schema_indexed(steam_id: str, lang: str = "portuguese") -> dict:
    """
    Raspa a página pública de stats da Steam → {_by_id: {apiname: {...}}, _rows: [...]}.

    IMPORTANTE: a página embute o apiname real de cada conquista no markup
    (atributo data-achievement-id, id="achieve_X_Y" ou no handler
    ToggleAchievement(...), consoante o template). Extraímos esse id
    directamente em vez de confiar só na ORDEM das linhas — emparelhar por
    posição com outro endpoint é frágil: basta um empate de percentagem
    ordenado de forma diferente para trocar nomes/ícones entre conquistas
    distintas. _rows fica como fallback posicional para quando o id não
    está presente no markup.
    """
    try:
        import urllib.request as _ur
        url = f"https://steamcommunity.com/stats/{steam_id}/achievements/?l={lang}"
        req = _ur.Request(url, headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) LudusLauncher/1.0",
            "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
        })
        with _http_get_with_backoff(req, timeout=12) as resp:
            html = resp.read().decode("utf-8", errors="replace")
    except Exception as e:
        print(f"[ACH-WATCHER] community schema erro {steam_id}: {e}")
        return {"_by_id": {}, "_rows": []}

    def _clean(s):
        return re.sub(r"<[^>]+>", "", s or "").strip()

    by_id = {}
    rows = []
    for block in re.split(r'class="achieveRow', html)[1:]:
        icon_m = re.search(r'<img[^>]+src="([^"]+)"', block)
        name_m = re.search(r'<h3[^>]*>(.*?)</h3>', block, re.S)
        desc_m = re.search(r'<h5[^>]*>(.*?)</h5>', block, re.S)
        if not name_m:
            continue

        id_m = (
            re.search(r'data-achievement-id="([^"]+)"', block)
            or re.search(r'id="achieve_(\d+)_(\d+)"', block)
            or re.search(r"ToggleAchievement\(\s*['\"]([^'\"]+)['\"]", block)
        )
        apiname = id_m.group(1) if id_m else ""

        entry = {
            "name":        _clean(name_m.group(1)),
            "description": _clean(desc_m.group(1)) if desc_m else "",
            "icon":        icon_m.group(1) if icon_m else "",
        }
        rows.append(entry)
        if apiname:
            by_id[apiname] = entry

    return {"_by_id": by_id, "_rows": rows}


def _fetch_schema_keyless(steam_id: str, lang: str = "portuguese") -> list:
    """
    Schema COMPLETO sem API key. Devolve lista no formato da Steam Web API
    ({name, displayName, description, icon, icongray}) para reaproveitar
    _build_achievement_map.

    Ordem de resolução: memória → disco (permanente, para sempre) → rede.
    Só se vai à rede se o jogo nunca foi visto antes (ou se a cache em disco
    foi apagada manualmente).

    Estratégia de rede (sem depender de nenhuma key):
      1. GetGlobalAchievementPercentagesForApp -> universo de apinames (oficial, JSON).
      2. Página pública /stats/<id>/achievements -> nomes/ícones/descrições.
         Emparelhamento PRIORITÁRIO por apiname extraído do HTML; só recorre
         à posição (ambas as listas ordenadas por %) quando o apiname não
         está disponível no markup, e mesmo assim só se os tamanhos baterem
         — caso contrário fica com nome humanizado em vez de arriscar
         atribuir metadados da conquista errada.
      3. Falhas de rede não ficam presas em cache: só se guarda em cache
         (memória + disco) resultado não-vazio, para que uma falha pontual
         de scraping seja tentada de novo no próximo pedido em vez de
         bloquear a sessão toda.
    """
    with _KEYLESS_LOCK:
        cached = _KEYLESS_CACHE.get(steam_id)
        if cached:
            return cached

    disk = _load_schema_disk_cache(steam_id)
    if disk is not None:
        with _KEYLESS_LOCK:
            _KEYLESS_CACHE[steam_id] = disk
        return disk

    perc = _fetch_global_percentages(steam_id)
    comm = _fetch_community_schema_indexed(steam_id, lang)
    by_id = comm.get("_by_id", {})
    rows  = comm.get("_rows", [])
    out = []

    if perc:
        positional = rows if len(rows) == len(perc) else []
        for i, p in enumerate(perc):
            aid = p.get("name", "")
            meta = by_id.get(aid)
            if meta is None and i < len(positional):
                meta = positional[i]
            meta = meta or {}
            out.append({
                "name":        aid,
                "displayName": meta.get("name") or _humanize_apiname(aid),
                "description": meta.get("description", ""),
                "icon":        meta.get("icon", ""),
                "icongray":    meta.get("icon", ""),
            })
    elif by_id:
        for aid, meta in by_id.items():
            out.append({
                "name":        aid,
                "displayName": meta.get("name") or _humanize_apiname(aid),
                "description": meta.get("description", ""),
                "icon":        meta.get("icon", ""),
                "icongray":    meta.get("icon", ""),
            })
    else:
        for c in rows:
            nm = c.get("name", "")
            if not nm:
                continue
            out.append({
                "name":        nm,
                "displayName": nm,
                "description": c.get("description", ""),
                "icon":        c.get("icon", ""),
                "icongray":    c.get("icon", ""),
            })

    if out:
        with _KEYLESS_LOCK:
            _KEYLESS_CACHE[steam_id] = out
        _save_schema_disk_cache(steam_id, out, source="keyless")
    print(f"[ACH-WATCHER] Schema keyless {steam_id}: {len(out)} conquistas"
          + (" (cache nao guardado: lista vazia)" if not out else ""))
    return out


def _installed_registry_dir(steam_id: str) -> str:
    """Descobre a pasta de instalação de um jogo lendo o registo do Ludus
    (~/.subludus/installed.json), sem depender do app.py."""
    try:
        reg_file = os.path.join(os.path.expanduser("~"), ".subludus", "installed.json")
        if not os.path.isfile(reg_file):
            return ""
        reg = json.load(open(reg_file, encoding="utf-8"))
        entry = reg.get(str(steam_id)) or {}
        for k in ("installDir", "downloadDir"):
            d = entry.get(k)
            if d and os.path.isdir(d):
                return d
    except Exception:
        pass
    return ""


def _crack_cdn_icon(steam_id: str, icon) -> str:
    """Converte o nome do ícone que vem no crack para o URL do CDN público da
    Steam (as imagens de conquistas dos cracks Goldberg são hashes do CDN).
    Sem key e sem depender de servir ficheiros locais."""
    if not icon or not isinstance(icon, str):
        return ""
    if icon.startswith("http://") or icon.startswith("https://"):
        return icon
    base = icon.replace("\\", "/").split("/")[-1].strip()
    if not base:
        return ""
    return ("https://cdn.cloudflare.steamstatic.com/steamcommunity/public/"
            f"images/apps/{steam_id}/{base}")


def _lang_pick(v, fallback=""):
    """displayName/description nos cracks Goldberg podem ser dict por idioma."""
    if isinstance(v, dict):
        return v.get("portuguese") or v.get("english") or next(iter(v.values()), fallback)
    return v or fallback


def _fetch_schema_from_crack(steam_id: str) -> list:
    """
    Schema COMPLETO e OFFLINE, a partir do próprio crack. Muitos jogos do GameLibrary
    (Goldberg / gbe_fork) trazem 'steam_settings/achievements.json' na pasta
    do jogo, com nomes, descrições e ícones. Não precisa de rede nem de key.
    """
    root = _installed_registry_dir(steam_id)
    if not root:
        return []
    found = None
    walked = 0
    for dp, dn, fn in os.walk(root):
        low = dp.replace("\\", "/").lower()
        if low.endswith("/steam_settings") or low.endswith("steam_settings"):
            for cand in ("achievements.json", "Achievements.json"):
                p = os.path.join(dp, cand)
                if os.path.isfile(p):
                    found = p
                    break
        if found:
            break
        walked += 1
        if walked > 600:      # salvaguarda contra pastas gigantes
            break
    if not found:
        return []

    try:
        data = json.load(open(found, encoding="utf-8", errors="replace"))
    except Exception as e:
        print(f"[ACH-WATCHER] crack schema erro {steam_id}: {e}")
        return []
    if isinstance(data, dict):
        data = data.get("achievements") or list(data.values())

    out = []
    for a in (data or []):
        if not isinstance(a, dict):
            continue
        aid = a.get("name") or a.get("apiname") or ""
        if not aid:
            continue
        out.append({
            "name":        aid,
            "displayName": _lang_pick(a.get("displayName") or a.get("display_name"), _humanize_apiname(aid)),
            "description": _lang_pick(a.get("description"), ""),
            "icon":        _crack_cdn_icon(steam_id, a.get("icon", "")),
            "icongray":    _crack_cdn_icon(steam_id, a.get("icon_gray") or a.get("icongray") or a.get("icon", "")),
        })
    if out:
        _save_schema_disk_cache(steam_id, out, source="crack")
    print(f"[ACH-WATCHER] Schema do crack {steam_id}: {len(out)} conquistas (offline)")
    return out


def _resolve_schema(steam_id: str, steam_api_key: str = "", lang: str = "portuguese"):
    """
    Devolve (mapa {apiname: {name, description, icon, icon_gray}}, is_complete).

    Ordem de resolução:
      1. Steam Web API (se houver key) — schema completo (inclui hidden).
      2. Cache em disco — qualquer schema já resolvido antes (permanente).
      3. Crack (steam_settings/achievements.json) — OFFLINE, sem key.
      4. Rede sem key (percentagens globais + página pública de stats).

    is_complete=True só quando veio da Web API autenticada; nos outros casos
    é False (podem faltar conquistas 'hidden'), por isso um id não encontrado
    no schema não é tratado como prova de que a conquista não existe.
    """
    if steam_api_key:
        schema = _fetch_steam_schema(steam_id, steam_api_key, lang)
        if schema:
            return _build_achievement_map(schema), True

    # O esquema que o próprio cliente Steam guardou: completo (as escondidas
    # também), com o nome verdadeiro, a descrição e o ícone, e sem rede. Vem
    # antes da cache em disco porque essa, quando veio do caminho «sem
    # chave», só tem o nome de API embelezado («Expl01») e nenhum ícone.
    if conquistas_steam is not None:
        try:
            linguas = ("portuguese", "brazilian", "english") if lang == "portuguese" else (lang, "english")
            local = conquistas_steam.esquema(steam_id, linguas=linguas)
        except Exception as e:
            print(f"[ACH-WATCHER] esquema da Steam ({steam_id}): {e}")
            local = []
        if local:
            return _build_achievement_map(local), True

    disk = _load_schema_disk_cache(steam_id)
    if disk is not None:
        return _build_achievement_map(disk), False

    schema = _fetch_schema_from_crack(steam_id)
    if not schema:
        schema = _fetch_schema_keyless(steam_id, lang)
    return _build_achievement_map(schema), False




class AchievementWatcher:
    """
    Monitoriza pastas de emuladores Steam e deteta conquistas desbloqueadas
    em tempo real enquanto o jogo está a correr.

    Fluxo:
      1. start(game_name, steam_id) — começa o polling das pastas conhecidas
      2. O watcher verifica a cada `interval` segundos se algum ficheiro mudou
      3. Quando deteta uma nova conquista, chama `on_unlock(ach_dict)`
      4. stop() — para o watcher
    """

    def __init__(
        self,
        interval: float = 1.0,
        on_unlock=None,
        steam_api_key: str = "",
    ):
        self.interval      = interval
        self.on_unlock     = on_unlock
        self.steam_api_key = steam_api_key

        self._thread: threading.Thread | None = None
        self._stop_event   = threading.Event()
        self._lock         = threading.Lock()


        self._steam_id:   str = ""
        self._game_name:  str = ""
        self._watch_paths: list[str] = []
        self._file_states: dict[str, dict] = {}
        self._unlocked:   list[dict] = []
        self._schema_map: dict[str, dict] = {}
        self._schema_complete: bool = False
        self._active_emulators: list[str] = []
        self._primed: bool = False
        self._seen_unlocks = set()
        self._pending_delivery = []



    def start(self, game_name: str, steam_id: str):
        """Inicia o watcher para um jogo específico."""
        self.stop()

        with self._lock:
            self._steam_id   = str(steam_id)
            self._game_name  = game_name
            self._unlocked   = []
            self._file_states = {}
            self._active_emulators = []
            self._primed     = False
            self._seen_unlocks = set()
            self._pending_delivery = []


            self._watch_paths = [
                (emu, _resolve_path(tmpl, steam_id))
                for emu, tmpl in _WATCHER_PATHS
            ]



            self._schema_map = {}
            self._schema_complete = False
            threading.Thread(target=self._load_schema, args=(str(steam_id),), daemon=True).start()

        self._stop_event.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()
        print(f"[ACH-WATCHER] Iniciado para '{game_name}' (steamId={steam_id})")

    def stop(self):
        """Para o watcher."""
        if self._thread and self._thread.is_alive():
            self._stop_event.set()
            self._thread.join(timeout=10)
        self._thread = None
        print("[ACH-WATCHER] Parado.")

    def get_unlocked(self) -> list:
        """Devolve lista de conquistas desbloqueadas nesta sessão."""
        with self._lock:
            return list(self._unlocked)

    @staticmethod
    def _match_schema_key(ach_id: str, schema_map: dict, schema_lower: dict):
        """
        Tenta encontrar a chave real do schema para um id lido de um ficheiro
        de emulador. Os ficheiros (.ini/.json dos cracks) por vezes usam uma
        capitalização diferente da Steam (ex: 'FindCrow' vs 'FINDCROW') —
        por isso primeiro tenta exato, depois case-insensitive.
        Devolve None se não houver nenhuma correspondência (id "fantasma",
        que não existe na lista real de conquistas do jogo).
        """
        if ach_id in schema_map:
            return ach_id
        return schema_lower.get(ach_id.lower())

    def get_all(self) -> list:
        """
        Lê TODOS os ficheiros encontrados agora e devolve o estado completo.
        Útil para popular a UI ao abrir a página de conquistas.
        """
        with self._lock:
            steam_id = self._steam_id
            schema_map = dict(self._schema_map)
            schema_complete = self._schema_complete


        if not schema_map and steam_id:
            schema_map, schema_complete = _resolve_schema(steam_id, self.steam_api_key)
            with self._lock:
                self._schema_map = schema_map
                self._schema_complete = schema_complete

        schema_lower = {k.lower(): k for k in schema_map.keys()}

        results: dict[str, dict] = {}



        for ach_id, meta in schema_map.items():
            results[ach_id] = {
                "id":          ach_id,
                "name":        meta.get("name", ach_id),
                "description": meta.get("description", ""),
                "icon":        meta.get("icon", ""),
                "icon_gray":   meta.get("icon_gray", ""),
                "achieved":    False,
                "source":      "schema",
            }


        for emu, path in _WATCHER_PATHS:
            resolved = _resolve_path(path, steam_id)
            if not os.path.isfile(resolved):
                continue
            parsed = _parse_achievement_file(resolved)
            for raw_id, achieved in parsed.items():


                matched_id = self._match_schema_key(raw_id, schema_map, schema_lower)

                if matched_id is not None:
                    cur = results.get(matched_id)
                    if achieved and cur is not None and not cur.get("achieved"):
                        cur["achieved"] = True
                        cur["source"]   = f"emu:{emu}"
                    continue

                if schema_complete:





                    continue




                cur = results.get(raw_id)
                if cur is None:
                    results[raw_id] = {
                        "id":          raw_id,
                        "name":        _humanize_apiname(raw_id),
                        "description": "",
                        "icon":        "",
                        "icon_gray":   "",
                        "achieved":    achieved,
                        "source":      f"emu:{emu}",
                    }
                elif achieved and not cur.get("achieved"):
                    cur["achieved"] = True
                    cur["source"]   = f"emu:{emu}"

        # ── E as que o cliente Steam ja tem ──────────────────────────────
        #
        # Vai depois dos emuladores e nunca desmarca nada: se as duas fontes
        # discordarem, quem diz "desbloqueada" ganha. Um jogo pode ter sido
        # jogado com crack antes de ser comprado, e apagar o progresso antigo
        # por a Steam nao o conhecer era perder o que a pessoa fez.
        #
        # O instante vem do ficheiro, nao do `time.time()`: a Steam guarda a
        # hora a que a conquista saiu, e isso e o que a pagina mostra.
        for nome_api, instante in self._conquistas_da_steam(steam_id).items():
            id_real = self._match_schema_key(nome_api, schema_map, schema_lower)
            if id_real is None:
                # Sem correspondencia no esquema, a mesma regra dos
                # emuladores: com o esquema completo, e um id fantasma.
                if schema_complete:
                    continue
                results[nome_api] = {
                    "id":          nome_api,
                    "name":        _humanize_apiname(nome_api),
                    "description": "",
                    "icon":        "",
                    "icon_gray":   "",
                    "achieved":    True,
                    "unlocked_at": instante,
                    "source":      "steam",
                }
                continue
            actual = results.get(id_real)
            if actual is None:
                continue
            if not actual.get("achieved"):
                actual["achieved"] = True
                actual["source"]   = "steam"
            # A hora entra mesmo quando a conquista ja estava marcada por
            # outra fonte: nenhuma das outras sabe a que horas foi.
            if not actual.get("unlocked_at"):
                actual["unlocked_at"] = instante

        return list(results.values())

    @staticmethod
    def _conquistas_da_steam(appid) -> dict:
        """`{nome_de_api: instante}`, ou vazio se nao houver Steam."""
        if conquistas_steam is None or not appid:
            return {}
        try:
            return conquistas_steam.conquistas(appid)
        except Exception as e:
            print(f"[ACH-WATCHER] Steam ({appid}): {e}")
            return {}

    def get_active_emulators(self) -> list[str]:
        """Devolve os emuladores cujos ficheiros foram encontrados."""
        with self._lock:
            return list(self._active_emulators)

    def set_steam_api_key(self, key: str):
        """Actualiza a chave Steam Web API em runtime."""
        self.steam_api_key = key
        if key and self._steam_id:
            threading.Thread(target=self._load_schema, args=(str(steam_id),), daemon=True).start()



    def _load_schema(self, appid=None):

        appid = appid or self._steam_id
        schema_map, schema_complete = _resolve_schema(appid, self.steam_api_key)
        with self._lock:
            if appid != self._steam_id:
                return
            self._schema_map = schema_map
            self._schema_complete = schema_complete
        print(f"[ACH-WATCHER] Schema carregado: {len(self._schema_map)} conquistas (completo={schema_complete})")

    def _loop(self):
        """Loop de polling que corre numa thread daemon."""
        while not self._stop_event.is_set():
            try:
                self._poll()
            except Exception as e:
                print(f"[ACH-WATCHER] Erro no poll: {e}")
            self._stop_event.wait(self.interval)

    def _poll(self):
        """Verifica todos os ficheiros conhecidos e deteta novidades."""
        with self._lock:
            watch_paths = list(self._watch_paths)
            schema_map  = dict(self._schema_map)
            schema_complete = self._schema_complete
            primed = self._primed
            appid = self._steam_id

        # Os do cliente Steam juntam-se aqui e nao no `start()`: quando o jogo
        # arranca o Steam pode nem estar aberto, e o ficheiro so aparece
        # quando ele sincroniza as estatisticas. Procurado a cada volta, a
        # barra aparece assim que existir.
        watch_paths = watch_paths + _caminhos_do_steam(appid)

        found_emus = set()

        for emu, path in watch_paths:
            if not os.path.isfile(path):
                continue

            found_emus.add(emu)

            try:
                stat = os.stat(path)
                mtime = (stat.st_mtime_ns, stat.st_size)
            except Exception:
                continue

            prev = self._file_states.get(path, {})
            if prev.get("mtime") == mtime:
                continue


            parsed = _parse_achievement_file(path)
            if not parsed:
                continue

            prev_achieved = prev.get("known_achieved", set())
            all_achieved = {aid for aid, ok in parsed.items() if ok}




            if primed:
                newly_achieved = {aid for aid in all_achieved if aid not in prev_achieved}
            else:
                newly_achieved = set()
            with self._lock:
                self._file_states[path] = {
                    "mtime":          mtime,
                    "known_achieved": all_achieved,
                    "emulator":       emu,
                }


            schema_lower = {k.lower(): k for k in schema_map.keys()}
            if not primed:
                self._seen_unlocks.update((self._match_schema_key(a, schema_map, schema_lower) or a).casefold() for a in all_achieved)
            for raw_id in sorted(newly_achieved):
                matched_id = self._match_schema_key(raw_id, schema_map, schema_lower)

                if matched_id is None and schema_complete:



                    continue

                ach_id = matched_id or raw_id
                if ach_id.casefold() in self._seen_unlocks:
                    continue
                self._seen_unlocks.add(ach_id.casefold())
                meta = schema_map.get(ach_id, {})
                # A Steam nao e um emulador, e a interface monta a etiqueta
                # "(CODEX, GOLDBERG)" a partir do prefixo `emu:`. Chamar-lhe
                # `emu:STEAM` punha a Steam nessa lista.
                fonte = "steam" if emu == "STEAM" else f"emu:{emu}"
                ach_dict = {
                    "id":          ach_id,
                    "gameId":      appid,
                    "gameName":    self._game_name,
                    "name":        meta.get("name") or _humanize_apiname(ach_id),
                    "description": meta.get("description", ""),
                    "icon":        meta.get("icon", ""),
                    "icon_gray":   meta.get("icon_gray", ""),
                    "achieved":    True,
                    "unlocked_at": time.time(),
                    "source":      fonte,
                }
                with self._lock:
                    self._unlocked.append(ach_dict)
                self._pending_delivery.append(ach_dict)
                print(f"[ACH-WATCHER] 🏆 Desbloqueada: {ach_dict['name']} ({emu})")

        # Uma falha de disco não perde o desbloqueio: repetir antes de avisar.
        if self.on_unlock:
            for conquista in list(self._pending_delivery):
                try:
                    self.on_unlock(conquista)
                except Exception as erro:
                    print(f"[ACH-WATCHER] A repetir gravação: {erro}")
                    break
                self._pending_delivery.remove(conquista)

        with self._lock:
            # A Steam fica de fora: esta lista e o que a interface mostra
            # como "emuladores encontrados".
            self._active_emulators = sorted(found_emus - {"STEAM"})


            self._primed = True




# ── A sentinela: todas as conquistas desta máquina ───────────────────────
#
# O `AchievementWatcher` segue UM jogo, e só depois de alguém lhe dizer qual
# -- o vigia da biblioteca, quando vê um jogo da biblioteca a correr. Um jogo
# que não está na biblioteca (aberto pela Steam, por um atalho, por um .exe
# de um repack) nunca tinha vigia, e a conquista saía sem aviso nenhum.
#
# A sentinela não precisa de saber o que está a correr: olha para os
# ficheiros onde as conquistas ficam escritas -- os do cliente Steam
# (`appcache/stats/UserGameStats_<conta>_<appid>.bin`) e os de todos os
# emuladores que o `_WATCHER_PATHS` conhece -- e quando um muda compara o que
# lá está com o que estava. Custa um `stat` por ficheiro a cada volta; a
# lista de ficheiros refaz-se de tempos a tempos, para apanhar jogos novos.
#
# A primeira volta só toma nota. Depois disso, um ficheiro que muda avisa das
# conquistas novas; um ficheiro que aparece de novo só avisa se for recente e
# trouxer poucas, porque um ficheiro inteiro que surge de repente costuma ser
# a Steam a sincronizar o histórico, e não alguém a jogar.

SENTINELA_INTERVALO = 3.0
SENTINELA_REFRESCAR_LISTA = 30.0
# Mais do que isto de uma vez é uma sincronização ou um restauro de saves,
# não um momento de jogo: guarda-se, mas não se enche o ecrã de avisos.
SENTINELA_MAXIMO_DE_UMA_VEZ = 8
# Um ficheiro que aparece com conquistas só conta se for mais novo que isto.
SENTINELA_FICHEIRO_NOVO_SEGUNDOS = 180.0


def ficheiros_de_conquistas() -> list[tuple[str, str, str]]:
    """(appid, fonte, caminho) de todos os ficheiros de conquistas da máquina."""
    saida = []
    vistos = set()
    for appid in appids_com_conquistas_de_emulador():
        for grupo, modelo in _WATCHER_PATHS:
            if "{steam_id}" not in modelo:
                continue
            caminho = os.path.normpath(_resolve_path(modelo, appid))
            if caminho.lower() in vistos or not os.path.isfile(caminho):
                continue
            vistos.add(caminho.lower())
            saida.append((appid, grupo, caminho))
    if conquistas_steam is not None:
        try:
            pasta = conquistas_steam.pasta_do_steam()
            stats = os.path.join(pasta, "appcache", "stats") if pasta else ""
            for nome in (os.listdir(stats) if stats and os.path.isdir(stats) else []):
                appid = _appid_do_ficheiro_steam(nome) if nome.startswith("UserGameStats_") else ""
                if appid:
                    saida.append((appid, "STEAM", os.path.join(stats, nome)))
        except Exception as e:
            print(f"[ACH-SENTINELA] Steam: {e}")
    return saida


class Sentinela:
    """Vigia as conquistas de todos os jogos ao mesmo tempo.

    `on_novas(appid, [ids], fonte)` é chamado com as conquistas que acabaram
    de aparecer. `listar` e `ler` existem para os testes poderem dar ficheiros
    de mentira; por omissão são os verdadeiros.
    """

    def __init__(self, on_novas, intervalo=SENTINELA_INTERVALO,
                 listar=None, ler=None, relogio=time.time):
        self.on_novas = on_novas
        self.intervalo = intervalo
        self._listar = listar or ficheiros_de_conquistas
        self._ler = ler or self._ler_ficheiro
        self._relogio = relogio
        self._estado: dict[str, tuple] = {}
        self._lista: list = []
        self._lista_em = 0.0
        self._primed = False
        self._parar = threading.Event()
        self._thread = None

    @staticmethod
    def _ler_ficheiro(fonte, caminho) -> set:
        if fonte == "STEAM":
            achieved = _parse_steam_bin(caminho)
        else:
            achieved = _parse_achievement_file(caminho)
        return {a for a, ok in (achieved or {}).items() if ok}

    def iniciar(self):
        if self._thread and self._thread.is_alive():
            return
        self._parar.clear()
        self._thread = threading.Thread(target=self._loop, name="ach-sentinela", daemon=True)
        self._thread.start()

    def parar(self):
        self._parar.set()

    def _loop(self):
        while not self._parar.is_set():
            try:
                self.volta()
            except Exception as e:
                print(f"[ACH-SENTINELA] Erro: {e}")
            self._parar.wait(self.intervalo)

    def volta(self):
        """Uma passagem por todos os ficheiros. Devolve [(appid, ids, fonte)]."""
        agora = self._relogio()
        if not self._lista or agora - self._lista_em >= SENTINELA_REFRESCAR_LISTA:
            self._lista = self._listar()
            self._lista_em = agora
        avisos = []
        for appid, fonte, caminho in self._lista:
            try:
                st = os.stat(caminho)
            except OSError:
                continue
            marca = (st.st_mtime_ns, st.st_size)
            antes = self._estado.get(caminho)
            if antes is not None and antes[0] == marca:
                continue
            try:
                agora_tem = self._ler(fonte, caminho)
            except Exception:
                continue
            self._estado[caminho] = (marca, agora_tem)
            if not self._primed:
                continue
            if antes is None:
                # Um ficheiro que não estava lá. Só é um momento de jogo se for
                # fresco e trouxer poucas -- senão é histórico a chegar.
                if agora - st.st_mtime > SENTINELA_FICHEIRO_NOVO_SEGUNDOS:
                    continue
                novas = set(agora_tem)
            else:
                novas = agora_tem - antes[1]
            if not novas or len(novas) > SENTINELA_MAXIMO_DE_UMA_VEZ:
                if novas:
                    print(f"[ACH-SENTINELA] {appid}: {len(novas)} de uma vez, sem aviso (sincronização)")
                continue
            avisos.append((appid, sorted(novas), fonte))
        self._primed = True
        for appid, ids, fonte in avisos:
            try:
                self.on_novas(appid, ids, fonte)
            except Exception as e:
                print(f"[ACH-SENTINELA] Aviso falhou ({appid}): {e}")
        return avisos


def descrever_conquistas(appid, ids, fonte, nome_do_jogo="", steam_api_key="") -> list[dict]:
    """Os dicionários que o resto da app espera, a partir de ids crus.

    O esquema vem da cache em disco quando existe (é o caso de qualquer jogo
    que já se abriu na página de conquistas), e só vai à rede se não houver.
    """
    try:
        schema_map, _completo = _resolve_schema(str(appid), steam_api_key)
    except Exception:
        schema_map = {}
    schema_lower = {k.lower(): k for k in schema_map}
    agora = time.time()
    saida = []
    for raw in ids:
        chave = AchievementWatcher._match_schema_key(raw, schema_map, schema_lower) or raw
        meta = schema_map.get(chave, {})
        saida.append({
            "id":          chave,
            "gameId":      str(appid),
            "gameName":    nome_do_jogo or str(appid),
            "name":        meta.get("name") or _humanize_apiname(chave),
            "description": meta.get("description", ""),
            "icon":        meta.get("icon", ""),
            "icon_gray":   meta.get("icon_gray", ""),
            "achieved":    True,
            "unlocked_at": agora,
            "source":      "steam" if fonte == "STEAM" else f"emu:{fonte}",
        })
    return saida


_GLOBAL_WATCHER: AchievementWatcher | None = None
_GLOBAL_WATCHER_LOCK = threading.Lock()


def get_global_watcher() -> AchievementWatcher:
    global _GLOBAL_WATCHER
    with _GLOBAL_WATCHER_LOCK:
        if _GLOBAL_WATCHER is None:
            _GLOBAL_WATCHER = AchievementWatcher()
        return _GLOBAL_WATCHER


def start_watching(game_name: str, steam_id: str, steam_api_key: str = "", on_unlock=None):
    """Atalho: inicia o watcher global."""
    w = get_global_watcher()
    if on_unlock:
        w.on_unlock = on_unlock
    if steam_api_key:
        w.steam_api_key = steam_api_key
    w.start(game_name, steam_id)
    return w


def stop_watching():
    """Para o watcher global."""
    w = get_global_watcher()
    w.stop()


def scan_achievements(steam_id: str, steam_api_key: str = "") -> list:
    """
    Leitura única (sem watcher contínuo) — útil para popular a UI.
    Devolve SEMPRE a lista completa de conquistas do jogo (universo total),
    com estado achieved=True/False cruzado com os ficheiros dos emuladores.
    Funciona mesmo que não existam ficheiros de emulador (mostra tudo locked).
    """
    w = AchievementWatcher(steam_api_key=steam_api_key)
    w._steam_id   = str(steam_id)
    w._game_name  = ""
    w._watch_paths = [
        (emu, _resolve_path(tmpl, steam_id))
        for emu, tmpl in _WATCHER_PATHS
    ]


    w._schema_map, w._schema_complete = _resolve_schema(str(steam_id), steam_api_key)
    return w.get_all()


