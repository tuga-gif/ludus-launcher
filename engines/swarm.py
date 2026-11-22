import os
import time
import threading

try:
    import libtorrent as lt
    AVAILABLE = True
except Exception:
    lt = None
    AVAILABLE = False

ID = "swarm"
NAME = "Swarm"
KIND = "magnet"

TRACKERS = [
    "udp://tracker.opentrackr.org:1337/announce",
    "udp://open.stealth.si:80/announce",
    "udp://tracker.openbittorrent.com:6969/announce",
    "udp://tracker.torrent.eu.org:451/announce",
    "udp://open.demonii.com:1337/announce",
    "udp://exodus.desync.com:6969/announce",
    "udp://tracker.moeking.me:6969/announce",
    "udp://tracker.dler.org:6969/announce",
    "udp://tracker.tiny-vps.com:6969/announce",
    "udp://tracker.leech.ie:1337/announce",
    "udp://tracker.cyberia.is:6969/announce",
    "udp://explodie.org:6969/announce",
    "https://tracker.gbitt.info/announce",
    "https://tracker1.520.jp/announce",
]

_session = None
_lock = threading.Lock()


def _get_session():
    global _session
    with _lock:
        if _session is not None:
            return _session
        if not AVAILABLE:
            return None
        settings = {
            "connections_limit":    400,
            "active_downloads":     8,
            "active_seeds":         0,
            "active_limit":         12,
            "download_rate_limit":  0,
            "upload_rate_limit":    0,
            "enable_dht":           True,
            "enable_lsd":           True,
            "dht_bootstrap_nodes": "router.bittorrent.com:6881,router.utorrent.com:6881,dht.transmissionbt.com:6881,dht.libtorrent.org:25401",
            "announce_to_all_trackers": True,
            "announce_to_all_tiers": True,
            "enable_upnp":          True,
            "enable_natpmp":        True,
            "peer_connect_timeout": 15,
            "handshake_timeout":    30,
            "request_timeout":      60,
            "cache_size":           2048,
            "aio_threads":          8,
            "user_agent":           "Ludus/1.0",
            # As mesmas que o motor_torrent.exe usa (ver
            # `motor_torrent.definicoes_da_sessao`, que explica cada uma): os
            # dois caminhos do Swarm têm de andar ao mesmo ritmo.
            "connection_speed":     80,
            "smooth_connects":      False,
            "max_out_request_queue": 1500,
            "hashing_threads":      4,
            "torrent_connect_boost": 60,
            "dht_upload_rate_limit": 64000,
            "max_queued_disk_bytes": 64 * 1024 * 1024,
            "strict_end_game_mode": False,
        }
        try:
            if hasattr(lt, 'default_settings'):
                supported = lt.default_settings()
                settings = {k: v for k, v in settings.items() if k in supported}
            s = lt.session(settings)
            s.listen_on(47800, 47820)
            _session = s
            return s
        except Exception:
            return None


def fetch(magnet, dest_dir, on_progress=None, should_stop=None,
          is_paused=None, game_name=""):
    should_stop = should_stop or (lambda: False)
    is_paused = is_paused or (lambda: False)

    if not AVAILABLE:
        return {"ok": False, "error": "libtorrent indisponivel."}

    session = _get_session()
    if session is None:
        return {"ok": False, "error": "sessao de transferencia indisponivel."}

    os.makedirs(dest_dir, exist_ok=True)
    try:
        params = lt.parse_magnet_uri(magnet)
        params.save_path = dest_dir
        # Binding properties may return a copy; assign the complete list once.
        params.trackers = list(dict.fromkeys(list(getattr(params, "trackers", [])) + TRACKERS))

        # The Ludus queue controls admission; retain extensions/default flags,
        # but do not wait for libtorrent's separate auto-management queue.
        params.flags &= ~(lt.torrent_flags.paused | lt.torrent_flags.auto_managed)
        handle = session.add_torrent(params)
        handle.set_max_connections(400)
        handle.resume()
        for announce in ('force_dht_announce', 'force_reannounce'):
            try:
                getattr(handle, announce)()
            except (AttributeError, RuntimeError):
                pass
    except Exception as e:
        return {"ok": False, "error": "magnet invalido: " + str(e)}

    paused = False
    meta_deadline = time.time() + 300

    try:
        while True:
            if should_stop():
                _drop(session, handle)
                return {"ok": False, "error": "cancelado", "cancelled": True}

            if is_paused():
                if not paused:
                    try:
                        handle.pause()
                    except Exception:
                        pass
                    paused = True
                time.sleep(0.5)
                continue
            elif paused:
                try:
                    handle.resume()
                except Exception:
                    pass
                paused = False

            if not handle.is_valid():
                return {"ok": False, "error": "torrent invalido."}

            s = handle.status()
            has_meta = s.state != lt.torrent_status.downloading_metadata

            if not has_meta and time.time() > meta_deadline:
                _drop(session, handle)
                return {"ok": False, "error": "sem metadados (poucos pares)."}

            total = s.total_wanted if s.total_wanted > 0 else 0
            done = s.total_wanted_done if s.total_wanted_done > 0 else 0
            speed = s.download_rate
            peers = s.num_peers

            if on_progress:
                try:
                    on_progress(done, total, speed, peers)
                except Exception:
                    pass

            if s.state in (lt.torrent_status.finished, lt.torrent_status.seeding) or s.progress >= 1.0:
                name = game_name
                try:
                    ti = handle.torrent_file()
                    if ti and ti.name():
                        name = ti.name()
                except Exception:
                    pass
                _drop(session, handle)
                out = os.path.join(dest_dir, name) if name else dest_dir
                if not os.path.exists(out):
                    out = dest_dir
                return {"ok": True, "dir": out, "size": done, "total": total}

            time.sleep(1)
    except Exception as e:
        _drop(session, handle)
        return {"ok": False, "error": str(e)}


def _drop(session, handle):
    try:
        if handle and handle.is_valid():
            session.remove_torrent(handle)
    except Exception:
        pass
