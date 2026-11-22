"""Transferência HTTP sequencial: uma ligação, sem pedidos Range."""
import os
import time
import urllib.request

from .turbo import _headers

ID, NAME, KIND = "fluxo", "Fluxo", "http"


def fetch(url, dest, connections=1, headers=None, on_progress=None,
          should_stop=None, is_paused=None, info=None, limite_bps=0):
    """Guarda apenas transferências completas; retries recomeçam em segurança."""
    should_stop = should_stop or (lambda: False)
    is_paused = is_paused or (lambda: False)
    part = dest + ".fluxo.part"
    os.makedirs(os.path.dirname(os.path.abspath(dest)), exist_ok=True)
    error = "Não foi possível descarregar o ficheiro"
    try:
        for attempt in range(3):
            if should_stop():
                return {"ok": False, "cancelled": True}
            try:
                request = urllib.request.Request(url, headers=_headers(headers))
                with urllib.request.urlopen(request, timeout=30) as response:
                    if response.status != 200:
                        raise ValueError("Resposta HTTP inesperada: %s" % response.status)
                    ctype = response.headers.get("Content-Type", "").lower()
                    if "text/html" in ctype or "application/xhtml" in ctype:
                        return {"ok": False, "error": "O link devolveu uma página, não um ficheiro"}
                    total = int(response.headers.get("Content-Length") or 0)
                    done = 0
                    started = time.monotonic()
                    with open(part, "wb") as output:
                        while True:
                            while is_paused():
                                if should_stop():
                                    return {"ok": False, "cancelled": True}
                                time.sleep(.1)
                            if should_stop():
                                return {"ok": False, "cancelled": True}
                            chunk = response.read(64 * 1024)
                            if not chunk:
                                break
                            output.write(chunk)
                            done += len(chunk)
                            while limite_bps and done / limite_bps > time.monotonic() - started:
                                if should_stop():
                                    return {"ok": False, "cancelled": True}
                                time.sleep(.05)
                            if on_progress:
                                on_progress(done, total, done / max(.001, time.monotonic() - started), 1)
                    if total and done != total:
                        raise IOError("Transferência incompleta")
                    if not done:
                        raise IOError("O servidor devolveu um ficheiro vazio")
                os.replace(part, dest)
                return {"ok": True, "path": dest, "size": done, "total": total or done}
            except Exception as exc:
                error = str(exc)
        return {"ok": False, "error": error}
    finally:
        if os.path.exists(part):
            os.remove(part)
