"""Registo local atómico: um scan nunca volta a bloquear uma conquista."""
import json
import os
import tempfile
import threading

_lock = threading.RLock()


def guardar(caminho, dados):
    with _lock:
        anterior = {}
        if os.path.isfile(caminho):
            with open(caminho, encoding="utf-8") as ficheiro:
                anterior = json.load(ficheiro)
        conquistas = {
            str(a.get("id") or a.get("name")).casefold(): dict(a)
            for a in anterior.get("achievements", [])
        }
        for nova in dados.get("achievements", []):
            chave = str(nova.get("id") or nova.get("name")).casefold()
            antiga = conquistas.get(chave, {})
            conquista = dict(antiga)
            conquista.update({k: v for k, v in nova.items() if v is not None and v != ""})
            if antiga.get("achieved"):
                conquista["achieved"] = True
                if antiga.get("unlocked_at"):
                    conquista["unlocked_at"] = antiga["unlocked_at"]
            conquistas[chave] = conquista
        resultado = dict(anterior, **dados)
        resultado["achievements"] = list(conquistas.values())
        pasta = os.path.dirname(os.path.abspath(caminho))
        os.makedirs(pasta, exist_ok=True)
        fd, temporario = tempfile.mkstemp(dir=pasta, suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as ficheiro:
                json.dump(resultado, ficheiro, ensure_ascii=False, indent=2)
                ficheiro.flush()
                os.fsync(ficheiro.fileno())
            os.replace(temporario, caminho)
        finally:
            if os.path.exists(temporario):
                os.unlink(temporario)
        return resultado
