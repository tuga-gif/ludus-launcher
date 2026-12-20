# -*- coding: utf-8 -*-
"""Motor de torrents do Ludus (o Swarm), num processo à parte.

## Porque é um processo à parte

O backend é compilado com Python 3.14, e para 3.14 não há libtorrent: as
rodas do PyPI vão só do 3.9 ao 3.13. Sem ele, todos os magnets corriam no
aria2, que é um cliente de BitTorrent fraco — não fala uTP (que é o que a
maior parte dos pares usa hoje), só procura pares novos quando a velocidade cai
abaixo de um limiar, e escreve os pedaços sem ficheiro esparso. Era daí que
vinham os downloads lentos dos magnets.

Este ficheiro é compilado sozinho, com Python 3.13 e o libtorrent, para
`motor_torrent.exe`. O backend lança-o e fala com ele por stdin/stdout, uma
linha JSON por mensagem. Não abre porta nenhuma: só quem o lançou é que lhe
pode mandar ordens, e não há token para guardar.

Quando o stdin fecha — o backend saiu ou rebentou — o motor fecha também, para
não ficar um processo órfão a descarregar sem ninguém a ver.

## As mensagens

Do backend para aqui:
    {"cmd": "adicionar", "id": "...", "magnet": "...", "pasta": "...", "trackers": [...]}
    {"cmd": "pausar", "id": "..."}    {"cmd": "retomar", "id": "..."}
    {"cmd": "remover", "id": "..."}   {"cmd": "limite", "bps": 0}
    {"cmd": "sair"}

Daqui para o backend:
    {"ev": "pronto", "versao": "2.0.13.0"}
    {"ev": "adicionado", "id": "...", "ok": true, "erro": ""}
    {"ev": "estados", "torrents": {"<id>": {...o que `estado_de` devolve...}}}

As funções `definicoes_da_sessao` e `estado_de` servem também o libtorrent
dentro do próprio backend (quando corre num Python que o tenha), para os dois
caminhos terem as mesmas definições e devolverem o mesmo formato.
"""

import json
import sys
import threading
import time

ROUTERS_DHT = (
    ("router.bittorrent.com", 6881),
    ("router.utorrent.com", 6881),
    ("dht.transmissionbt.com", 6881),
    ("dht.libtorrent.org", 25401),
    ("router.bitcomet.com", 6881),
)

# De quanto em quanto tempo se manda o estado de todos os torrents.
INTERVALO_DE_ESTADO = 1.0


def definicoes_da_sessao(lt, limite_bps=0, porta=47800):
    """As definições da sessão, já filtradas para esta versão do libtorrent.

    Os valores por omissão do libtorrent são bons; mudam-se só os que pesam na
    velocidade de arranque e no número de pares:

    * `connection_speed` — tentativas de ligação por segundo. Por omissão são
      30, o que num enxame grande leva minutos a chegar a todos os pares.
    * `max_out_request_queue` — pedidos em voo por par. Com pares rápidos e
      longe (latência alta), 500 deixa a linha por encher.
    * `smooth_connects` desligado — deixa as ligações sair em rajada logo no
      início, em vez de as espaçar.
    * `hashing_threads` — a verificação dos pedaços (e a retoma de um download
      a meio) usa mais do que um núcleo.

    Uma chave que esta versão não conheça é deitada fora em vez de rebentar a
    sessão: o libtorrent muda de nomes entre versões.
    """
    definicoes = {
        "listen_interfaces":        "0.0.0.0:%d,[::]:%d" % (porta, porta),
        "listen_system_port_fallback": True,
        # Ligações: 400 no total e 80 tentativas por segundo. Já foram 800 e
        # 200, e medido num magnet real (linha de ~16 MB/s) não ganhavam nada
        # -- as duas definições enchiam a linha. O que custavam era noutro
        # lado: rajadas de centenas de ligações por segundo enchem a tabela de
        # NAT de um router doméstico fraco, e aí é a internet toda (incluindo o
        # próprio download) que fica lenta.
        "connections_limit":        400,
        "connection_speed":         80,
        "smooth_connects":          False,
        "max_out_request_queue":    1500,
        "hashing_threads":          4,
        "download_rate_limit":      max(0, int(limite_bps or 0)),
        "upload_rate_limit":        0,
        "enable_dht":               True,
        "enable_lsd":               True,
        "enable_upnp":              True,
        "enable_natpmp":            True,
        "dht_bootstrap_nodes":      ",".join("%s:%d" % par for par in ROUTERS_DHT),
        "announce_to_all_trackers": True,
        "announce_to_all_tiers":    True,
        "peer_connect_timeout":     10,
        "alert_mask":               0,
        # Pares a que se liga logo ao adicionar o torrent, sem esperar pelo
        # ritmo do `connection_speed`. Por omissão são 30.
        "torrent_connect_boost":    60,
        # A DHT é por onde os magnets encontram pares. Por omissão só pode
        # mandar 8 KB/s, o que atrasa a descoberta num magnet sem trackers.
        "dht_upload_rate_limit":    64000,
        # Quanto pode esperar para ser escrito no disco antes de o libtorrent
        # parar de pedir à rede. 1 MB por omissão: acima de ~50 MB/s o disco
        # passa a ser o travão, mesmo num SSD.
        "max_queued_disk_bytes":    64 * 1024 * 1024,
        # Agrupa blocos próximos para reduzir saltos da cabeça de leitura
        # em discos mecânicos. Mantém a seleção por raridade do libtorrent.
        "piece_extent_affinity":    True,
        # No fim, pede os últimos pedaços a mais do que um par em vez de ficar
        # à espera do mais lento -- é o «fim que nunca mais acaba» dos 99%.
        "strict_end_game_mode":     False,
    }
    try:
        conhecidas = lt.default_settings()
        definicoes = {k: v for k, v in definicoes.items() if k in conhecidas}
    except Exception:
        pass
    return definicoes


def nova_sessao(lt, limite_bps=0):
    sessao = lt.session(definicoes_da_sessao(lt, limite_bps))
    for anfitriao, porta in ROUTERS_DHT:
        try:
            sessao.add_dht_router(anfitriao, porta)
        except Exception:
            pass
    return sessao


def adicionar(lt, sessao, magnet, pasta, trackers=()):
    """Põe um magnet na sessão e devolve o handle. Levanta excepção se falhar."""
    params = lt.parse_magnet_uri(magnet)
    params.save_path = pasta
    # A propriedade devolve uma cópia nas bindings: atribui-se a lista toda.
    params.trackers = list(dict.fromkeys(list(getattr(params, "trackers", []))
                                         + list(trackers or [])))
    # A fila é do Ludus, não do libtorrent: sem o auto_managed, o torrent não
    # fica à espera de vez numa fila que ninguém vê.
    params.flags &= ~(lt.torrent_flags.paused | lt.torrent_flags.auto_managed)
    handle = sessao.add_torrent(params)
    handle.resume()
    procurar_pares(handle)
    return handle


def procurar_pares(handle):
    for anunciar in ("force_dht_announce", "force_reannounce"):
        try:
            getattr(handle, anunciar)()
        except (AttributeError, RuntimeError):
            pass


def estado_de(lt, handle, nome=""):
    """O estado de um torrent, no formato que o backend espera."""
    s = handle.status()
    nomes = {
        lt.torrent_status.downloading_metadata: "metadata",
        lt.torrent_status.downloading:          "downloading",
        lt.torrent_status.finished:             "finished",
        lt.torrent_status.seeding:              "seeding",
        lt.torrent_status.checking_files:       "checking",
    }
    total = s.total_wanted if s.total_wanted > 0 else 0
    feito = s.total_wanted_done if s.total_wanted_done > 0 else 0
    # A velocidade útil, sem os bytes do protocolo: é a que bate com o ficheiro
    # a crescer no disco.
    velocidade = getattr(s, "download_payload_rate", s.download_rate)
    try:
        info = handle.torrent_file()
        if info and info.name():
            nome = info.name()
    except Exception:
        pass
    erro = ""
    try:
        erro = s.errc.message() if s.errc and s.errc.value() else ""
    except Exception:
        erro = getattr(s, "error", "") or ""
    return {
        "state":    nomes.get(s.state, "downloading"),
        "progress": round(s.progress * 100, 1),
        "speed":    velocidade,
        "peers":    s.num_peers,
        "seeds":    getattr(s, "num_seeds", 0),
        "total":    total,
        "done":     feito,
        "eta":      int((total - feito) / velocidade) if velocidade > 0 and total > feito else 0,
        "has_meta": s.state != lt.torrent_status.downloading_metadata,
        "name":     nome,
        "error":    erro,
        "paused":   bool(getattr(s, "paused", False)),
    }


# ---- o processo à parte ----

class _Motor:
    def __init__(self, lt, saida):
        self.lt = lt
        self.saida = saida
        self.sessao = nova_sessao(lt)
        self.torrents = {}
        self.trinco = threading.Lock()

    def escrever(self, mensagem):
        linha = json.dumps(mensagem, ensure_ascii=False)
        with self.trinco:
            self.saida.write(linha + "\n")
            self.saida.flush()

    def tratar(self, ordem):
        cmd = ordem.get("cmd")
        ident = str(ordem.get("id") or "")
        handle = self.torrents.get(ident, (None, ""))[0]
        if cmd == "adicionar":
            self._remover(ident)
            try:
                novo = adicionar(self.lt, self.sessao, ordem.get("magnet") or "",
                                 ordem.get("pasta") or ".", ordem.get("trackers") or [])
                self.torrents[ident] = (novo, ordem.get("nome") or "")
                self.escrever({"ev": "adicionado", "id": ident, "ok": True, "erro": ""})
            except Exception as erro:
                self.escrever({"ev": "adicionado", "id": ident, "ok": False,
                               "erro": str(erro)})
        elif cmd == "pausar" and handle is not None:
            handle.pause()
        elif cmd == "retomar" and handle is not None:
            handle.resume()
        elif cmd == "procurar_pares" and handle is not None:
            procurar_pares(handle)
        elif cmd == "remover":
            self._remover(ident)
        elif cmd == "limite":
            try:
                self.sessao.apply_settings(
                    {"download_rate_limit": max(0, int(ordem.get("bps") or 0))})
            except Exception:
                pass

    def _remover(self, ident):
        handle = self.torrents.pop(ident, (None, ""))[0]
        if handle is not None:
            try:
                if handle.is_valid():
                    self.sessao.remove_torrent(handle)
            except Exception:
                pass

    def estados(self):
        todos = {}
        for ident, (handle, nome) in list(self.torrents.items()):
            try:
                if handle.is_valid():
                    todos[ident] = estado_de(self.lt, handle, nome)
            except Exception as erro:
                todos[ident] = {"state": "error", "error": str(erro)}
        return todos


def principal(entrada=None, saida=None):
    entrada = entrada or sys.stdin
    saida = saida or sys.stdout
    import libtorrent as lt

    motor = _Motor(lt, saida)
    ordens = []
    acabou = threading.Event()
    trinco = threading.Lock()

    def ler():
        for linha in entrada:
            linha = linha.strip()
            if not linha:
                continue
            try:
                ordem = json.loads(linha)
            except ValueError:
                continue
            if ordem.get("cmd") == "sair":
                break
            with trinco:
                ordens.append(ordem)
        # stdin fechado: quem nos lançou foi-se embora.
        acabou.set()

    threading.Thread(target=ler, daemon=True).start()
    motor.escrever({"ev": "pronto", "versao": lt.__version__})

    proximo_estado = 0.0
    while not acabou.is_set():
        with trinco:
            pendentes, ordens[:] = list(ordens), []
        for ordem in pendentes:
            motor.tratar(ordem)
        agora = time.monotonic()
        if agora >= proximo_estado:
            motor.escrever({"ev": "estados", "torrents": motor.estados()})
            proximo_estado = agora + INTERVALO_DE_ESTADO
        acabou.wait(0.1)

    for ident in list(motor.torrents):
        motor._remover(ident)


if __name__ == "__main__":
    # O stdout vai em UTF-8 qualquer que seja a página de código da consola:
    # os nomes dos jogos trazem acentos e caracteres japoneses.
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stdin.reconfigure(encoding="utf-8")
    except Exception:
        pass
    principal()
