# -*- coding: utf-8 -*-
"""O Recap do ano: as curiosidades de quem joga, contadas a partir do que o
Ludus guardou.

Tudo aqui são funções puras: recebem os dados e devolvem números. Não lêem
disco nem rede, e é o que o `tests/test_recap.py` corre.

## De onde vêm os dados, e porquê quatro sítios

O registo dia a dia (`actividade.py`, `{"AAAA-MM-DD": {jogo: segundos}}`) é a
fonte boa, mas é recente: numa instalação que já existia, tem os últimos dias
e nada antes. Um Recap feito só com ele mostrava «hoje e ontem» a quem jogou o
ano inteiro. Por isso junta-se o que o Ludus já guardava antes dele:

- a biblioteca: o tempo total, as sessões e a última vez de cada jogo. Não
  diz em que dias, só quanto; o tempo que o registo diário não cobre é
  contado no ano da última vez que se jogou;
- as conquistas: cada uma tem o instante em que se desbloqueou. Um dia com
  uma conquista é um dia em que se jogou -- é o que dá o calendário de antes
  do registo diário;
- as instalações: o dia em que cada jogo chegou ao PC.

Os números que dependem de dias (o maior dia, o dia da semana, o mês) usam o
tempo quando há dias registados que cheguem, e os dias com actividade quando
não há. O ecrã sabe qual é pelo `modo`, e muda as frases: não diz «jogaste
13 h num sábado» quando só sabe que nesse sábado houve uma conquista.

O registo guarda dias e não horas do dia, por isso não há «joga de noite»:
não se inventa uma curiosidade que os dados não sustentam.
"""

import datetime as _dt

# Abaixo disto um dia não conta como «dia de jogo». Um jogo aberto por engano
# durante vinte segundos não deve partir uma sequência nem fazer um dia.
SEGUNDOS_MINIMOS_DO_DIA = 60

# Com menos dias registados do que isto (e havendo outras fontes), os números
# por dia contam dias com actividade em vez de tempo.
DIAS_PARA_MODO_TEMPO = 14

TOP_JOGOS = 5
DESCOBERTAS_A_MOSTRAR = 12
JOGOS_POR_DIA = 3


def _data(dia):
    try:
        return _dt.date.fromisoformat(str(dia))
    except (TypeError, ValueError):
        return None


def _segundos(valor):
    """Segundos como inteiro, ou 0 se o valor estiver estragado."""
    try:
        return max(0, int(float(valor or 0)))
    except (TypeError, ValueError, OverflowError):
        return 0


def _dia_de_instante(instante):
    try:
        t = float(instante)
        if t <= 0:
            return None
        return _dt.date.fromtimestamp(t)
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def anos_com_jogo(registo, outras_datas=()):
    """Os anos com alguma coisa, do mais recente para o mais antigo."""
    anos = set()
    for dia, jogos in (registo or {}).items():
        d = _data(dia)
        if d and any(_segundos(s) > 0 for s in (jogos or {}).values()):
            anos.add(d.year)
    for d in outras_datas or ():
        if d:
            anos.add(d.year)
    return sorted(anos, reverse=True)


def _do_ano(registo, ano):
    """`{date: {jogo: segundos}}` só deste ano, sem entradas a zero."""
    saida = {}
    for dia, jogos in (registo or {}).items():
        d = _data(dia)
        if not d or d.year != ano:
            continue
        limpos = {}
        for jogo, s in (jogos or {}).items():
            s = _segundos(s)
            if s > 0 and jogo:
                limpos[str(jogo)] = s
        if limpos:
            saida[d] = limpos
    return saida


def maior_sequencia(dias_de_jogo):
    """A maior série de dias seguidos. `dias_de_jogo` é um conjunto de datas.

    Devolve {"dias", "inicio", "fim"} (datas em texto) ou None.
    """
    melhor = None
    for d in sorted(dias_de_jogo):
        if d - _dt.timedelta(days=1) in dias_de_jogo:
            continue  # não é o começo de uma série
        fim = d
        while fim + _dt.timedelta(days=1) in dias_de_jogo:
            fim += _dt.timedelta(days=1)
        tamanho = (fim - d).days + 1
        if not melhor or tamanho > melhor["dias"]:
            melhor = {"dias": tamanho, "inicio": d.isoformat(), "fim": fim.isoformat()}
    return melhor


def perfil(total, dias, jogos_distintos, quota_do_primeiro, dias_decorridos):
    """O tipo de jogador, por esta ordem de precedência.

    - fiel:        um jogo levou metade ou mais do tempo;
    - maratonista: em média, três horas ou mais por dia de jogo;
    - constante:   jogou em metade ou mais dos dias do ano que já passaram;
    - explorador:  dez ou mais jogos diferentes;
    - casual:      o resto.
    """
    if not dias:
        return None
    if total and quota_do_primeiro >= 0.5:
        return "fiel"
    if total and total / dias >= 3 * 3600:
        return "maratonista"
    if dias_decorridos and dias / dias_decorridos >= 0.5:
        return "constante"
    if jogos_distintos >= 10:
        return "explorador"
    return "casual"


def _desbloqueios(lista):
    """[(date, jogo ou None)] a partir de instantes soltos, pares ou dicts."""
    saida = []
    for item in lista or []:
        jogo = None
        if isinstance(item, dict):
            instante, jogo = item.get("t") or item.get("unlocked_at"), item.get("jogo")
        elif isinstance(item, (list, tuple)) and item:
            instante = item[0]
            jogo = item[1] if len(item) > 1 else None
        else:
            instante = item
        d = _dia_de_instante(instante)
        if d:
            saida.append((d, str(jogo) if jogo not in (None, "") else None))
    return saida


def _segundos_da_biblioteca(g):
    s = _segundos(g.get("play_seconds"))
    if not s:
        try:
            s = int(float(g.get("hours") or 0) * 3600)
        except (TypeError, ValueError):
            s = 0
    return max(0, s)


def resumo(registo, ano, catalogo=None, desbloqueios=None, hoje=None, instalacoes=None):
    """Tudo o que o ecrã do Recap mostra, para um ano.

    `catalogo`    : {id do jogo: entrada da biblioteca} -- nome, capa, steamId,
                    e o que a biblioteca guarda do tempo (play_seconds ou
                    hours, sessions, last_played).
    `desbloqueios`: conquistas desbloqueadas -- instantes (epoch), ou pares
                    (instante, id do jogo) para se saber de que jogo foram.
    `instalacoes` : {id do jogo: {"installedAt": epoch, "name": ...}}.
    `hoje`        : date, para os testes; por omissão o dia de hoje.
    """
    catalogo = catalogo or {}
    instalacoes = instalacoes or {}
    hoje = hoje or _dt.date.today()
    ano = int(ano)
    do_ano = _do_ano(registo, ano)

    inicio = _dt.date(ano, 1, 1)
    fim = min(_dt.date(ano, 12, 31), hoje) if ano == hoje.year else _dt.date(ano, 12, 31)
    dias_decorridos = max(0, (fim - inicio).days + 1)

    def nome_de(jogo):
        g = catalogo.get(str(jogo)) or {}
        i = instalacoes.get(str(jogo)) or {}
        return g.get("name") or g.get("title") or i.get("name") or ("Game " + str(jogo))

    # ── os segundos registados dia a dia ─────────────────────────────────
    por_dia = {d: sum(j.values()) for d, j in do_ano.items()}
    dias_registados = {d for d, s in por_dia.items() if s >= SEGUNDOS_MINIMOS_DO_DIA}

    # ── os acontecimentos: conquistas, instalações, a última vez ─────────
    # {date: {jogo: {"conquistas": n, "instalado": bool, "jogado": bool}}}
    eventos = {}
    todas_as_datas = []      # de todos os anos: os anos com dados, e as descobertas
    primeira_vez = {}        # jogo -> a primeira data em que aparece, em qualquer fonte

    def visto(jogo, d):
        if jogo and (jogo not in primeira_vez or d < primeira_vez[jogo]):
            primeira_vez[jogo] = d

    def evento(d, jogo, chave):
        todas_as_datas.append(d)
        visto(jogo, d)
        if d.year != ano or d > hoje or not jogo:
            return
        e = eventos.setdefault(d, {}).setdefault(jogo, {"conquistas": 0, "instalado": False, "jogado": False})
        if chave == "conquistas":
            e["conquistas"] += 1
        else:
            e[chave] = True

    conquistas = 0
    conquistas_por_jogo = {}
    for d, jogo in _desbloqueios(desbloqueios):
        if d.year == ano and d <= hoje:
            conquistas += 1
            if jogo:
                conquistas_por_jogo[jogo] = conquistas_por_jogo.get(jogo, 0) + 1
        if jogo:
            evento(d, jogo, "conquistas")
        else:
            todas_as_datas.append(d)
    instalados_no_ano = 0
    for jogo, info in instalacoes.items():
        d = _dia_de_instante((info or {}).get("installedAt"))
        if d:
            evento(d, str(jogo), "instalado")
            if d.year == ano and d <= hoje:
                instalados_no_ano += 1
    for jogo, g in catalogo.items():
        d = _dia_de_instante((g or {}).get("last_played"))
        if d:
            evento(d, str(jogo), "jogado")
    for dia, jogos in (registo or {}).items():
        dd = _data(dia)
        if not dd:
            continue
        for jogo, s in (jogos or {}).items():
            if _segundos(s) > 0:
                visto(str(jogo), dd)

    # ── o tempo de cada jogo neste ano ───────────────────────────────────
    por_jogo = {}
    dias_por_jogo = {}
    for d, jogos in do_ano.items():
        for jogo, s in jogos.items():
            por_jogo[jogo] = por_jogo.get(jogo, 0) + s
            if s >= SEGUNDOS_MINIMOS_DO_DIA:
                dias_por_jogo.setdefault(jogo, set()).add(d)
    # O que a biblioteca contou e o registo diário não: vai para o ano da
    # última vez que se jogou. É o melhor palpite que os dados permitem, e o
    # ecrã diz que é um total (estimado = True).
    registado_sempre = {}
    for dia, jogos in (registo or {}).items():
        for jogo, s in (jogos or {}).items():
            registado_sempre[str(jogo)] = registado_sempre.get(str(jogo), 0) + _segundos(s)
    estimado = 0
    sessoes = 0
    for jogo, g in catalogo.items():
        g = g or {}
        ultima = _dia_de_instante(g.get("last_played"))
        if not ultima or ultima.year != ano:
            continue
        a_mais = _segundos_da_biblioteca(g) - registado_sempre.get(str(jogo), 0)
        if a_mais > 0:
            por_jogo[str(jogo)] = por_jogo.get(str(jogo), 0) + a_mais
            estimado += a_mais
        sessoes += _segundos(g.get("sessions"))
    for d, jogos in eventos.items():
        for jogo in jogos:
            dias_por_jogo.setdefault(jogo, set()).add(d)
    total = sum(por_jogo.values())

    # ── os dias com actividade ───────────────────────────────────────────
    dias_activos = set(dias_registados) | set(eventos)
    modo = "tempo"
    if eventos and len(dias_registados) < DIAS_PARA_MODO_TEMPO:
        modo = "dias"

    # O ano inteiro, dia a dia, incluindo os vazios: é a grelha do ecrã.
    calendario, intensidade, jogos_do_dia = [], [], []
    maximo = max([s for s in por_dia.values()] + [1])
    d = inicio
    while d.year == ano:
        s = por_dia.get(d, 0)
        calendario.append(s)
        ev = eventos.get(d) or {}
        if s >= SEGUNDOS_MINIMOS_DO_DIA:
            r = (s / maximo) ** 0.5
            nivel = 4 if r > .75 else 3 if r > .5 else 2 if r > .25 else 1
        elif ev:
            n = sum(e["conquistas"] for e in ev.values())
            nivel = 3 if n >= 6 else 2 if n >= 2 else 1
        else:
            nivel = 0
        intensidade.append(nivel)
        # O que se fez nesse dia: é a etiqueta ao passar por cima do quadrado.
        linhas = {}
        for jogo, segs in (do_ano.get(d) or {}).items():
            linhas[jogo] = {"nome": nome_de(jogo), "segundos": segs}
        for jogo, e in ev.items():
            linha = linhas.setdefault(jogo, {"nome": nome_de(jogo)})
            if e["conquistas"]:
                linha["conquistas"] = e["conquistas"]
            if e["instalado"]:
                linha["instalado"] = True
            if e["jogado"] and "segundos" not in linha:
                linha["jogado"] = True
        ordenadas = sorted(linhas.values(), key=lambda l: (-l.get("segundos", 0), -l.get("conquistas", 0), l["nome"]))
        jogos_do_dia.append(ordenadas[:JOGOS_POR_DIA])
        d += _dt.timedelta(days=1)

    semana = [0] * 7          # segunda primeiro
    meses = [0] * 12
    if modo == "tempo":
        for dia, s in por_dia.items():
            semana[dia.weekday()] += s
            meses[dia.month - 1] += s
    else:
        for dia in dias_activos:
            semana[dia.weekday()] += 1
            meses[dia.month - 1] += 1

    def ficha(jogo):
        g = catalogo.get(str(jogo)) or {}
        return {
            "id": str(jogo),
            "nome": nome_de(jogo),
            "steamId": str(g.get("steamId") or jogo),
            "capa": g.get("cover") or g.get("image") or "",
            "segundos": por_jogo.get(jogo, 0),
            "dias": len(dias_por_jogo.get(jogo, ())),
            "conquistas": conquistas_por_jogo.get(jogo, 0),
            "sessoes": _segundos(g.get("sessions")) if por_jogo.get(jogo) else 0,
        }

    jogos_do_ano = set(por_jogo) | set(dias_por_jogo) | set(conquistas_por_jogo)
    ordem = sorted(jogos_do_ano, key=lambda j: (-por_jogo.get(j, 0), -conquistas_por_jogo.get(j, 0),
                                                 -len(dias_por_jogo.get(j, ())), str(j)))
    top = [ficha(j) for j in ordem[:TOP_JOGOS]]

    # Descobertas: jogos cuja primeira aparição, em qualquer das fontes, caiu
    # neste ano. Só quando há dados de antes para comparar: no ano mais antigo
    # que se conhece, tudo pareceria novo.
    novos = sorted((j for j in jogos_do_ano if primeira_vez.get(j) and primeira_vez[j].year == ano),
                   key=lambda j: (primeira_vez[j], str(j)))
    if not any(dd.year < ano for dd in primeira_vez.values()):
        novos = []

    melhor_dia = None
    if modo == "tempo" and por_dia:
        dia, s = max(por_dia.items(), key=lambda par: (par[1], -par[0].toordinal()))
        melhor_dia = {"dia": dia.isoformat(), "segundos": s, "tipo": "tempo",
                      "jogo": nome_de(max(do_ano[dia], key=do_ano[dia].get))}
    elif eventos:
        def conq(dd):
            return sum(e["conquistas"] for e in eventos[dd].values())
        dia = max(eventos, key=lambda dd: (conq(dd), por_dia.get(dd, 0), -dd.toordinal()))
        if conq(dia):
            jogo = max(eventos[dia], key=lambda j: eventos[dia][j]["conquistas"])
            melhor_dia = {"dia": dia.isoformat(), "conquistas": conq(dia), "tipo": "conquistas",
                          "jogo": nome_de(jogo), "segundos": por_dia.get(dia, 0)}

    tem = any(semana)
    melhor_semana = max(range(7), key=lambda i: semana[i]) if tem else None
    melhor_mes = max(range(12), key=lambda i: meses[i]) if tem else None

    caca = None
    if conquistas_por_jogo:
        j = max(conquistas_por_jogo, key=lambda k: (conquistas_por_jogo[k], str(k)))
        caca = dict(ficha(j), conquistas=conquistas_por_jogo[j])

    primeiro = None
    for i, linhas in enumerate(jogos_do_dia):
        if linhas:
            primeiro = {"indice": i, "dia": (inicio + _dt.timedelta(days=i)).isoformat(), "jogo": linhas[0]["nome"]}
            break

    quota = (por_jogo.get(ordem[0], 0) / total) if (total and ordem) else 0
    return {
        "ano": ano,
        "anos": anos_com_jogo(registo, todas_as_datas + [dd for dd in primeira_vez.values()]),
        "modo": modo,
        "estimado": estimado > 0,
        "total": total,
        "sessoes": sessoes,
        "dias": len(dias_activos),
        "diasRegistados": len(dias_registados),
        "diasDecorridos": dias_decorridos,
        "calendario": calendario,
        "intensidade": intensidade,
        "jogosDoDia": jogos_do_dia,
        "inicioDaSemana": inicio.weekday(),
        "primeiroDia": primeiro,
        "sequencia": maior_sequencia(dias_activos),
        "melhorDia": melhor_dia,
        "semana": semana,
        "melhorDiaDaSemana": melhor_semana,
        "meses": meses,
        "melhorMes": melhor_mes,
        "jogosDistintos": len(jogos_do_ano),
        "top": top,
        "quotaDoPrimeiro": round(quota, 4),
        "descobertas": len(novos),
        "descobertasLista": [ficha(j) for j in novos[:DESCOBERTAS_A_MOSTRAR]],
        "conquistas": conquistas,
        "cacador": caca,
        "instalados": instalados_no_ano,
        "perfil": perfil(total, len(dias_activos), len(jogos_do_ano), quota, dias_decorridos),
    }
