import os
import time
import shutil
import platform
import subprocess

from . import turbo

ID = "relay"
NAME = "Relay"
KIND = "http"

_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
       "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")


def _pastas_extra():
    pastas = [os.path.join(os.path.expanduser("~"), ".subludus")]
    local = os.environ.get("LOCALAPPDATA")
    if local:
        pastas.append(os.path.join(local, "Programs", "LudusLauncher", "resources"))
    return pastas


def _find_aria2c():
    is_win = platform.system() == "Windows"
    name = "aria2c.exe" if is_win else "aria2c"

    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.dirname(here)
    roots = [here, root, os.path.join(root, 'resources')]
    try:
        import sys
        roots.append(os.path.dirname(os.path.abspath(sys.executable)))
    except Exception:
        pass
    for root in roots:
        cand = os.path.join(root, name)
        if os.path.isfile(cand):
            return cand

    found = shutil.which(name)
    if found:
        return found

    # O que o backend descarrega sozinho quando falta, e a cópia que vem com o
    # Ludus instalado -- é a que a versão de desenvolvimento acaba por usar.
    for pasta in _pastas_extra():
        cand = os.path.join(pasta, name)
        if os.path.isfile(cand):
            return cand

    if is_win:
        for p in (r"C:\Program Files\aria2\aria2c.exe", r"C:\aria2\aria2c.exe"):
            if os.path.isfile(p):
                return p
    else:
        for p in ("/usr/bin/aria2c", "/usr/local/bin/aria2c", "/opt/homebrew/bin/aria2c"):
            if os.path.isfile(p):
                return p
    return None


def _spawn(exe, url, out_dir, out_name, connections, headers, limite_bps=0):
    args = [
        exe, url,
        "--dir=" + out_dir,
        "--out=" + out_name,
        "--continue=true",
        "--max-connection-per-server=" + str(max(1, min(16, connections))),
        "--split=" + str(max(1, min(16, connections))),
        "--min-split-size=4M",
        "--file-allocation=trunc",   # esparso no Windows: ver prealocar.py
        "--summary-interval=0",
        "--console-log-level=warn",
        "--allow-overwrite=true",
        "--auto-file-renaming=false",
        "--user-agent=" + _UA,
    ]
    # O aria2c aceita o limite em bytes por segundo; zero e o que ele ja faz
    # sozinho, por isso nao se escreve a opcao nesse caso.
    if limite_bps:
        args.append("--max-download-limit=" + str(int(limite_bps)))
    if headers:
        for k, v in headers.items():
            args.append("--header=" + k + ": " + v)
    flags = subprocess.CREATE_NO_WINDOW if platform.system() == "Windows" else 0
    return subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=flags)


def fetch(url, dest, connections=16, headers=None,
          on_progress=None, should_stop=None, is_paused=None, info=None,
          limite_bps=0):
    # O `info` e a sonda que o `app.py` ja fez. Aqui nao serve para nada -- o
    # trabalho e do aria2, que sonda por sua conta -- mas esta na assinatura
    # para os dois motores HTTP continuarem a ser trocaveis: o `app.py` chama
    # `engine.fetch(...)` sem saber qual deles calhou.
    del info
    should_stop = should_stop or (lambda: False)
    is_paused = is_paused or (lambda: False)

    exe = _find_aria2c()
    if not exe:
        return {"ok": False, "error": "aria2c not found."}

    total = 0
    try:
        info = turbo.probe(url, headers)
        total = int(info.get("total") or 0)
        if info.get("url"):
            url = info["url"]
    except Exception:
        pass

    out_dir = os.path.dirname(dest) or "."
    out_name = os.path.basename(dest)
    os.makedirs(out_dir, exist_ok=True)

    proc = _spawn(exe, url, out_dir, out_name, connections, headers, limite_bps)
    last, last_t = 0, time.time()
    stalls = 0

    while True:
        if should_stop():
            _terminate(proc)
            return {"ok": False, "error": "cancelado", "cancelled": True}

        if is_paused():
            _terminate(proc)
            while is_paused() and not should_stop():
                time.sleep(0.4)
            if should_stop():
                return {"ok": False, "error": "cancelado", "cancelled": True}
            proc = _spawn(exe, url, out_dir, out_name, connections, headers, limite_bps)

        rc = proc.poll()
        done = _size(dest)
        now = time.time()
        dt = now - last_t
        speed = int((done - last) / dt) if dt > 0 else 0
        last, last_t = done, now
        if on_progress:
            try:
                on_progress(done, total, speed, connections)
            except Exception:
                pass

        if rc is not None:
            if rc == 0 and os.path.isfile(dest) and not os.path.isfile(dest + ".aria2"):
                sz = _size(dest)
                return {"ok": True, "path": dest, "size": sz, "total": total or sz}
            if os.path.isfile(dest) and os.path.isfile(dest + ".aria2") and stalls < 5:
                stalls += 1
                proc = _spawn(exe, url, out_dir, out_name, connections, headers, limite_bps)
                time.sleep(1)
                continue
            return {"ok": False, "error": "aria2c terminou (codigo " + str(rc) + ")"}

        time.sleep(0.5)


def _size(path):
    try:
        return os.path.getsize(path)
    except Exception:
        return 0


def _terminate(proc):
    try:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
    except Exception:
        pass
