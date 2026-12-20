import os
import re
import shutil
import time
import threading

from . import prealocar
from . import retoma

try:
    import requests as _http
except Exception:
    _http = None

try:
    from curl_cffi import requests as _curl
except Exception:
    _curl = None

import urllib.request as _urllib

ID = "turbo"
NAME = "Turbo"
KIND = "http"

_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
       "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")

# Os códigos com que um alojamento diz «ligações a mais». Não é o ficheiro que
# falhou: é o servidor a pedir menos pressa, e a resposta certa é largar esta
# ligação e continuar com as outras.
RECUSAS = (403, 429, 503, 509)

# O que `_descarregar_segmento` devolve quando o servidor recusou a ligação.
_RECUSADO = "recusado"
_transporte = threading.local()


def _headers(extra=None):
    h = {"User-Agent": _UA, "Accept": "*/*", "Accept-Encoding": "identity"}
    if extra:
        h.update(extra)
    return h


def _get(url, headers, timeout=30):
    # Para ficheiros diretos, ler no próprio trabalhador em blocos grandes.
    # O adaptador curl usa uma fila e outra thread por ligação em streaming.
    # Manter a sessão de navegador quando o resolvedor forneceu cookies.
    if _curl and ("Cookie" in headers or _http is None):
        return _curl.get(url, headers=headers, stream=True, timeout=timeout,
                         allow_redirects=True, impersonate="chrome")
    if _http is not None:
        cliente = getattr(_transporte, "cliente", None) or _http
        return cliente.get(url, headers=headers, stream=True, timeout=timeout, allow_redirects=True)
    req = _urllib.Request(url, headers=headers)
    return _UrllibResp(_urllib.urlopen(req, timeout=timeout))


class _UrllibResp:
    def __init__(self, resp):
        self._r = resp
        self.status_code = resp.getcode()
        self.headers = {k.lower(): v for k, v in resp.headers.items()}
        self.url = resp.geturl()

    def iter_content(self, chunk_size):
        while True:
            data = self._r.read(chunk_size)
            if not data:
                break
            yield data

    def close(self):
        try:
            self._r.close()
        except Exception:
            pass


def probe(url, headers=None):
    h = _headers(headers)
    h["Range"] = "bytes=0-0"
    r = _get(url, h, timeout=25)
    try:
        code = r.status_code
        hdrs = {k.lower(): v for k, v in dict(r.headers).items()}
        final_url = getattr(r, "url", url) or url
        total = 0
        ranges = False
        if code == 206:
            ranges = True
            cr = hdrs.get("content-range", "")
            if "/" in cr:
                tail = cr.split("/")[-1].strip()
                if tail.isdigit():
                    total = int(tail)
        else:
            cl = hdrs.get("content-length", "")
            if cl.isdigit():
                total = int(cl)
            ranges = hdrs.get("accept-ranges", "").lower() == "bytes"
        fname = ""
        cd = hdrs.get("content-disposition", "")
        if cd:
            m = re.search(r'filename\*?=(?:UTF-8\'\')?"?([^";]+)"?', cd, re.IGNORECASE)
            if m:
                fname = m.group(1).strip()
                try:
                    from urllib.parse import unquote
                    fname = unquote(fname)
                except Exception:
                    pass
        return {"total": total, "ranges": ranges, "url": final_url,
                "code": code, "filename": fname, "ctype": hdrs.get("content-type", ""),
                # Os dois sinais que dizem se o ficheiro no servidor continua a
                # ser o mesmo. Sem eles não há retoma segura (ver engines/retoma.py).
                "etag": hdrs.get("etag", ""), "lastModified": hdrs.get("last-modified", "")}
    finally:
        try:
            r.close()
        except Exception:
            pass


class Travao:
    """Segura os bytes para o download nao passar do limite pedido.

    E um balde: enche-se a `limite` bytes por segundo e cada pedaco escrito
    tira de la o que gastou. Quando o balde seca, quem esta a escrever espera o
    tempo que falta para ele voltar a ter o que precisa.

    O balde e **um so para o download todo**, e nao um por ligacao. O Turbo
    abre varias ligacoes ao mesmo tempo. Cada uma consome parte do mesmo
    limite.

    Com `limite` a zero nao ha balde nenhum e o `gastar` nao chega a tocar no
    relogio -- o caminho sem limite e o normal e nao pode custar nada.
    """

    def __init__(self, limite):
        self.limite = max(0, int(limite or 0))
        # O balde comeca vazio. Comecar cheio deixava passar um segundo inteiro
        # de bytes a velocidade maxima logo no arranque -- e quem poe um limite
        # de 1 MB/s para nao afogar a ligacao de casa via, no primeiro segundo,
        # exactamente o que queria evitar.
        self._disponivel = 0.0
        self._ultimo = time.monotonic()
        self._lock = threading.Lock()

    def gastar(self, bytes_escritos, cancelar=None):
        if not self.limite:
            return True
        while bytes_escritos > 0:
            if cancelar and cancelar():
                return False
            with self._lock:
                agora = time.monotonic()
                self._disponivel = min(
                    float(self.limite),
                    self._disponivel + (agora - self._ultimo) * self.limite)
                self._ultimo = agora
                # Descontar também o crédito parcial. Esperar pelo bloco todo
                # bloqueava para sempre se fosse maior do que um segundo.
                gasto = min(bytes_escritos, int(self._disponivel))
                self._disponivel -= gasto
                bytes_escritos -= gasto
                if not bytes_escritos:
                    return True
                espera = bytes_escritos / self.limite
            time.sleep(min(espera, 0.25))
        return True


class _Job:
    def __init__(self, url, dest, connections, headers, on_progress, should_stop,
                 is_paused, info=None, limite_bps=0):
        # A sonda que quem chama ja fez, se fez. Sem isto sondava-se duas vezes
        # o mesmo endereco antes de o download comecar -- uma no `app.py`, para
        # saber o nome e o tamanho do ficheiro, e outra aqui. Em localhost isso
        # nao se ve; num servidor do outro lado do mundo, com TLS pelo meio,
        # sao umas centenas de milissegundos de nada.
        self.info_previa = info
        self.url = url
        self.dest = dest
        self.connections = max(1, min(32, connections))
        self.chunk = 256 * 1024
        self.min_segment = 4 * 1024 * 1024
        self.headers = headers or {}
        self.on_progress = on_progress
        self.should_stop = should_stop or (lambda: False)
        self.is_paused = is_paused or (lambda: False)
        self.travao = Travao(limite_bps)
        if self.travao.limite:
            self.chunk = min(self.chunk, max(1024, self.travao.limite // 4))
            self.connections = min(self.connections, max(1, self.travao.limite // self.chunk))
        self.total = 0
        self.done = 0
        self.live = 0
        # Obreiros que ainda estão a trabalhar. Quando o servidor recusa
        # ligações, os obreiros vão saindo, mas o último fica sempre.
        self.obreiros = 0
        self.lock = threading.Lock()
        self.err = None
        # Estado de retoma (engines/retoma.py) e índices dos segmentos que
        # ainda não têm obreiro atribuído.
        self.estado = None
        self.fila = []
        # Mensagem para mostrar ao utilizador quando algo fora do normal
        # aconteceu mas o download continuou — por exemplo, o ficheiro ter
        # mudado no servidor e a retoma ter sido deitada fora.
        self.aviso = ""
        # Velocidade de cada segmento em curso (bytes/s, média móvel) e a do
        # download todo, medida no `_pulse`. Servem para escolher a quem se
        # rouba trabalho e para trocar ligações que ficaram muito lentas.
        self.vel = {}
        self.vel_total = 0.0
        # Abaixo disto não se divide um segmento: cada parte nova paga uma
        # ligação nova (TCP + TLS), e por 1 MB não compensa.
        self.min_roubo = 1024 * 1024

    def _stopped(self):
        try:
            return bool(self.should_stop())
        except Exception:
            return False

    def _hold(self):
        while True:
            try:
                if not self.is_paused():
                    return
            except Exception:
                return
            if self._stopped():
                return
            time.sleep(0.4)

    def run(self):
        info = self.info_previa
        if not info:
            try:
                info = probe(self.url, self.headers)
            except Exception as e:
                return {"ok": False, "error": "probe: " + str(e)}
        self.url = info.get("url") or self.url
        self.total = int(info.get("total") or 0)
        segmented = info.get("ranges") and self.total > self.min_segment

        erro = self._preparar(info, segmented)
        if erro:
            return {"ok": False, "error": erro}

        stop = threading.Event()
        monitor = threading.Thread(target=self._pulse, args=(stop,), daemon=True)
        monitor.start()
        try:
            ok = self._segmented() if segmented else self._stream()
        finally:
            stop.set()
            monitor.join()
            self._guardar_estado()

        if self._stopped():
            return {"ok": False, "error": "cancelado", "cancelled": True}
        if not ok:
            return {"ok": False, "error": self.err or "download failed"}
        # A conta é pelos bytes escritos, não pelo tamanho do ficheiro: o
        # ficheiro é pré-alocado com o tamanho total logo no início, por isso o
        # tamanho em disco dá sempre certo, mesmo com metade por descarregar.
        if self.total and self.done != self.total:
            # O sidecar fica em disco de propósito: é com ele que a próxima
            # tentativa continua em vez de recomeçar.
            return {"ok": False, "aviso": self.aviso,
                    "error": "the file arrived incomplete — resume to carry on"}
        retoma.apagar(self.dest)
        return {"ok": True, "path": self.dest, "size": self.done,
                "total": self.total, "aviso": self.aviso}

    def _preparar(self, info, segmentado):
        """Decide entre retomar e começar de novo. Devolve o erro ou None."""
        os.makedirs(os.path.dirname(self.dest) or ".", exist_ok=True)

        guardado = retoma.ler(self.dest)
        if (segmentado and guardado and os.path.isfile(self.dest)
                and retoma.serve_para(guardado, info)):
            self.estado = guardado
            with self.lock:
                self.done = sum(escritos for _i, _f, escritos in guardado["segmentos"])
            return None

        if guardado:
            # Havia trabalho feito e não serve: vale a pena dizer porquê, senão
            # o utilizador vê a percentagem voltar a zero sem explicação.
            self.aviso = "The file changed on the server — the download starts over."
        retoma.apagar(self.dest)
        falta = self._espaco_em_falta()
        if falta > 0:
            return ("no space on disk: short by " +
                    str(round(falta / (1024 ** 3), 1)) + " GB in " +
                    (os.path.dirname(self.dest) or "."))
        try:
            with open(self.dest, "wb") as ficheiro:
                if self.total > 0:
                    # Nao e `ficheiro.truncate`. No Windows, essa escreve os
                    # zeros a mao -- trinta segundos parado nos 0% num jogo de
                    # 20 GB, antes de o primeiro byte da rede chegar. Ver o
                    # `engines/prealocar.py`, que tem os numeros medidos.
                    prealocar.esticar(ficheiro, self.total)
        except Exception as erro:
            return "creating the file: " + str(erro)
        self.estado = retoma.novo(self.url, self.total, info)
        return None

    def _espaco_em_falta(self):
        """Bytes que faltam no disco de destino, ou 0 se houver espaço."""
        if self.total <= 0:
            return 0
        try:
            livre = shutil.disk_usage(os.path.dirname(self.dest) or ".").free
        except OSError:
            return 0
        # Cem megabytes de folga: encher o disco até ao último byte deixa a
        # máquina do utilizador sem espaço para mais nada.
        return max(0, (self.total + 100 * 1024 * 1024) - livre)

    def _guardar_estado(self):
        if not self.estado:
            return
        with self.lock:
            copia = dict(self.estado)
            copia["segmentos"] = [list(s) for s in self.estado["segmentos"]]
        retoma.guardar(self.dest, copia)

    def _pulse(self, stop):
        last, last_t = self.done, time.monotonic()
        tiques = 0
        while not stop.wait(0.5):
            now = time.monotonic()
            with self.lock:
                done, conns = self.done, self.live
            dt = now - last_t
            speed = int((done - last) / dt) if dt > 0 else 0
            last, last_t = done, now
            # Suavizado: o valor de meio segundo salta muito para servir de
            # referência a quem decide se uma ligação está lenta.
            self.vel_total = speed if not self.vel_total else (0.6 * self.vel_total + 0.4 * speed)
            if self.on_progress:
                try:
                    self.on_progress(done, self.total, speed, conns)
                except Exception:
                    pass
            tiques += 1
            if tiques % 4 == 0:          # de dois em dois segundos
                self._guardar_estado()

    def _segmented(self):
        with self.lock:
            if not self.estado["segmentos"]:
                self.estado["segmentos"] = self._fatias_iniciais()
            else:
                # Uma retoma pode ter só um intervalo grande por acabar.
                # Redistribuir o que falta sem voltar a pedir os bytes já gravados.
                segmentos = self.estado["segmentos"]
                pendentes = [s for s in segmentos if s[0] + s[2] <= s[1]]
                while pendentes and len(pendentes) < self.connections:
                    maior = max(pendentes, key=lambda s:s[1]-s[0]-s[2])
                    resto = maior[1] - maior[0] - maior[2] + 1
                    if resto < 2 * self.min_segment:
                        break
                    novo = [maior[1] - resto // 2 + 1, maior[1], 0]
                    maior[1] = novo[0] - 1
                    segmentos.append(novo)
                    pendentes.append(novo)
            self.fila = [
                indice
                for indice, (inicio, fim, escritos) in enumerate(self.estado["segmentos"])
                if inicio + escritos <= fim
            ]
            quantos = min(self.connections, max(1, len(self.fila)))
            self.obreiros = quantos
        obreiros = [threading.Thread(target=self._obreiro, daemon=True)
                    for _ in range(quantos)]
        for obreiro in obreiros:
            obreiro.start()
        for obreiro in obreiros:
            obreiro.join()
        if self.err:
            return False
        return not self._stopped()

    def _fatias_iniciais(self):
        """Parte o ficheiro em fatias iguais, uma por ligação."""
        quantas = min(self.connections, max(1, self.total // self.min_segment))
        tamanho = self.total // quantas
        fatias, inicio = [], 0
        for numero in range(quantas):
            fim = self.total - 1 if numero == quantas - 1 else (inicio + tamanho - 1)
            fatias.append([inicio, fim, 0])
            inicio = fim + 1
        return fatias

    def _proximo_indice(self):
        """Dá o próximo segmento a um obreiro livre.

        Com a fila vazia, rouba parte do segmento em curso que **vai demorar
        mais a acabar** -- e não o que tem mais bytes. Sem isto, os últimos por
        cento de um ficheiro grande acabam a correr numa ligação só enquanto as
        outras estão paradas à espera — é a cauda que faz um download de 60 GB
        demorar mais meia hora no fim.

        Medido com ligações de velocidades diferentes (0,5 a 8 MB/s, o normal
        num alojamento real): escolher pelos bytes deixava a fatia de uma
        ligação lenta para ela sozinha, e o download andava a metade.

        O corte não é a meio: é onde as duas ligações acabam ao mesmo tempo,
        pela velocidade de cada uma. A que rouba ainda não tem velocidade; usa
        a média das ligações abertas.

        Quando não há mais nada, o obreiro sai da contagem aqui dentro, no
        mesmo trinco: assim nunca há um momento em que um segmento recusado
        volta à fila e o único obreiro que o podia pegar já decidiu sair.
        """
        with self.lock:
            if self.fila:
                return self.fila.pop(0)

            vivos = [v for v in self.vel.values() if v > 0]
            media = (sum(vivos) / len(vivos)) if vivos else 0.0

            vitima, pior, falta_vitima = None, 0.0, 0
            for indice, (inicio, fim, escritos) in enumerate(self.estado["segmentos"]):
                falta = fim - (inicio + escritos) + 1
                if falta <= 0:
                    continue
                # Sem velocidade medida (acabou de arrancar), conta como se
                # andasse à média: assim não é escolhido só por ser novo.
                v = self.vel.get(indice) or media or 1.0
                tempo = falta / v
                if tempo > pior:
                    vitima, pior, falta_vitima = indice, tempo, falta

            if vitima is None:
                self.obreiros -= 1
                return None

            v_vitima = self.vel.get(vitima) or media or 1.0
            v_ladrao = media or v_vitima
            # A parte que fica com o ladrão, para os dois acabarem juntos.
            parte = int(falta_vitima * v_ladrao / (v_ladrao + v_vitima))
            # Uma ligação nova custa quase meio segundo a arrancar. Se a vítima
            # acaba antes disso, ou se a parte é pequena demais, não se divide.
            if (parte < self.min_roubo or falta_vitima - parte < self.min_roubo
                    or (media and pior < 1.0)):
                self.obreiros -= 1
                return None

            inicio, fim, escritos = self.estado["segmentos"][vitima]
            corte = fim - parte + 1
            self.estado["segmentos"][vitima][1] = corte - 1
            self.estado["segmentos"].append([corte, fim, 0])
            return len(self.estado["segmentos"]) - 1

    def _obreiro(self):
        if _http is None or "Cookie" in self.headers:
            return self._trabalhar()
        # Reutilizar a ligação TLS para intervalos adicionais deste download.
        with _http.Session() as cliente:
            _transporte.cliente = cliente
            try:
                return self._trabalhar()
            finally:
                del _transporte.cliente

    def _trabalhar(self):
        while True:
            indice = self._proximo_indice()
            if indice is None:
                return
            resultado = self._descarregar_segmento(indice)
            with self.lock:
                self.vel.pop(indice, None)
            if resultado == _RECUSADO:
                return          # o `_largar_ligacao` já o tirou da contagem
            if self.err or self._stopped():
                with self.lock:
                    self.obreiros -= 1
                return

    def _largar_ligacao(self, indice):
        """O servidor recusou esta ligação. Sai-se, se não for a última.

        O segmento volta para a frente da fila, para outro obreiro o pegar
        quando acabar o seu. Devolve True se este obreiro saiu.
        """
        with self.lock:
            if self.obreiros <= 1:
                return False
            self.obreiros -= 1
            self.fila.insert(0, indice)
            return True

    def _descarregar_segmento(self, indice):
        tentativas = 0
        trocas = 0      # ligações largadas por estarem lentas (ver `_esta_lenta`)
        while True:
            if self._stopped():
                return
            self._hold()
            if self._stopped():
                return

            with self.lock:
                inicio, fim, escritos = self.estado["segmentos"][indice]
            posicao = inicio + escritos
            if posicao > fim:
                return

            cabecalhos = _headers(self.headers)
            cabecalhos["Range"] = "bytes=" + str(posicao) + "-" + str(fim)
            try:
                resposta = _get(self.url, cabecalhos, timeout=30)
                with self.lock:
                    self.live += 1
            except Exception as erro:
                tentativas += 1
                if tentativas > 6:
                    self.err = "segmento: " + str(erro)
                    return
                time.sleep(min(5, tentativas))
                continue

            codigo = getattr(resposta, "status_code", 206)
            intervalo = (getattr(resposta, "headers", {}) or {}).get("Content-Range") or (
                getattr(resposta, "headers", {}) or {}).get("content-range")
            if codigo == 206 and intervalo:
                m = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+|\*)", intervalo.strip(), re.I)
                if (not m or int(m[1]) != posicao or not posicao <= int(m[2]) <= fim
                        or m[3] != "*" and int(m[3]) != self.total):
                    self._fechar(resposta)
                    self.err = "O servidor devolveu uma parte diferente da solicitada."
                    return
            if codigo != 206:
                # Só um 206 traz os bytes que se pediram. Um 200 é o ficheiro
                # inteiro desde o início, e um 429 é uma página de erro: escrever
                # qualquer dos dois a partir de `posicao` estragava o ficheiro
                # sem ninguém dar por isso até à extracção.
                self._fechar(resposta)
                if codigo in RECUSAS and self._largar_ligacao(indice):
                    return _RECUSADO
                tentativas += 1
                if tentativas > 6:
                    self.err = "segmento: o servidor respondeu " + str(codigo)
                    return
                time.sleep(min(5, tentativas))
                continue

            # Medida da velocidade desta resposta: alimenta `self.vel` e decide
            # se a ligação ficou lenta demais para valer a pena mantê-la.
            t_resposta = t_janela = time.time()
            bytes_janela = 0
            trocar = False
            try:
                with open(self.dest, "r+b") as ficheiro:
                    ficheiro.seek(posicao)
                    for pedaco in resposta.iter_content(self.chunk):
                        if not pedaco:
                            continue
                        if self._stopped():
                            return
                        if self.is_paused():
                            self._hold()
                            if self._stopped():
                                return
                            t_resposta = t_janela = time.time()
                            bytes_janela = 0
                        with self.lock:
                            fim_actual = self.estado["segmentos"][indice][1]
                        # O fim pode ter encolhido a meio da resposta: outro
                        # obreiro roubou a segunda metade deste segmento.
                        if posicao > fim_actual:
                            return
                        sobra = fim_actual - posicao + 1
                        if len(pedaco) > sobra:
                            pedaco = pedaco[:sobra]
                        ficheiro.write(pedaco)
                        if not self.travao.gastar(len(pedaco), self._stopped):
                            return
                        posicao += len(pedaco)
                        with self.lock:
                            self.estado["segmentos"][indice][2] += len(pedaco)
                            self.done += len(pedaco)
                        if posicao > fim_actual:
                            return
                        bytes_janela += len(pedaco)
                        agora = time.time()
                        if agora - t_janela >= 0.5:
                            v = bytes_janela / (agora - t_janela)
                            with self.lock:
                                antes = self.vel.get(indice)
                                self.vel[indice] = v if not antes else 0.5 * antes + 0.5 * v
                            t_janela, bytes_janela = agora, 0
                            if trocas < 5 and self._esta_lenta(
                                    indice, agora - t_resposta, fim_actual - posicao + 1):
                                trocas += 1
                                trocar = True
                                break
                if trocar:
                    # Larga-se esta ligação e pede-se o resto numa nova: num
                    # alojamento real, outra ligação cai quase sempre noutro
                    # servidor ou noutra rota, com outra velocidade. Não conta
                    # como tentativa falhada -- nada falhou.
                    with self.lock:
                        self.vel.pop(indice, None)
                    continue
                # A resposta acabou antes do fim do segmento, sem erro: o
                # servidor cortou a ligação. Pede-se o resto em vez de dar o
                # segmento por feito — senão o download terminava incompleto e
                # ia para o aria2 a meio. Se veio alguma coisa, as tentativas
                # voltam a zero; um servidor que corta sempre sem mandar nada
                # esgota-as como qualquer outro erro.
                with self.lock:
                    veio_alguma_coisa = self.estado["segmentos"][indice][2] > escritos
                if veio_alguma_coisa:
                    tentativas = 0
                else:
                    tentativas += 1
                    if tentativas > 6:
                        self.err = "segmento: o servidor fechou a ligação sem dados"
                        return
                    time.sleep(min(5, tentativas))
                continue
            except Exception as erro:
                tentativas += 1
                if tentativas > 6:
                    self.err = "escrita: " + str(erro)
                    return
                time.sleep(min(5, tentativas))
            finally:
                self._fechar(resposta)

    def _esta_lenta(self, indice, idade, falta):
        """Se esta ligação anda tão abaixo das outras que vale a pena trocá-la.

        Só com pelo menos 4 segundos de vida (o arranque de uma ligação é
        sempre lento), com pelo menos 2 MB por descarregar (para o resto vale
        mais deixar acabar) e com outras ligações abertas a servir de termo de
        comparação. Lenta é abaixo de um terço da média das ligações.
        """
        if idade < 4.0 or falta < 2 * 1024 * 1024:
            return False
        with self.lock:
            vivas = self.live
            minha = self.vel.get(indice) or 0.0
        if vivas < 3 or self.vel_total <= 0:
            return False
        media = self.vel_total / vivas
        return minha < media / 3.0

    def _fechar(self, resposta):
        """Fecha a resposta e tira-a da contagem de ligações activas."""
        try:
            resposta.close()
        except Exception:
            pass
        with self.lock:
            self.live -= 1

    def _stream(self):
        h = _headers(self.headers)
        try:
            r = _get(self.url, h, timeout=30)
            with self.lock:
                self.live = 1
        except Exception as ex:
            self.err = "ligacao: " + str(ex)
            return False
        codigo = getattr(r, "status_code", 200)
        if not 200 <= codigo < 300:
            # Uma página de erro (404, 429, 503...) não é o ficheiro do jogo.
            try:
                r.close()
            except Exception:
                pass
            self.err = "o servidor respondeu " + str(codigo)
            return False
        try:
            with open(self.dest, "wb") as f:
                for chunk in r.iter_content(self.chunk):
                    if not chunk:
                        continue
                    if self._stopped():
                        return False
                    if self.is_paused():
                        self._hold()
                        if self._stopped():
                            return False
                    f.write(chunk)
                    if not self.travao.gastar(len(chunk), self._stopped):
                        return False
                    with self.lock:
                        self.done += len(chunk)
            return True
        except Exception as ex:
            self.err = "stream: " + str(ex)
            return False
        finally:
            try:
                r.close()
            except Exception:
                pass


def ligacoes_para_tamanho(total):
    if total >= 512 * 1024**2:
        return 32
    return 24 if total >= 96 * 1024**2 else 16


def fetch(url, dest, connections=16, headers=None,
          on_progress=None, should_stop=None, is_paused=None, info=None,
          limite_bps=0):
    return _Job(url, dest, connections, headers, on_progress, should_stop,
                is_paused, info, limite_bps).run()
