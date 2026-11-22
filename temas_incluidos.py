# -*- coding: utf-8 -*-
"""Temas distribuídos com o Ludus, disponíveis sem ligação à rede.

Cada tema define uma paleta e pode servir de base a um tema personalizado.
"""

INCLUIDOS = [
    {
        "id": "ludus",
        "nome": "Ludus",
        "autor": "Ludus",
        "descricao": "O aspecto de origem. Azul sobre grafite.",
        "cores": {"fundo": "#0d0d0f", "texto": "#f2f3f6", "destaque": "#0a60d6"},
        "fonte": {"corpo": "Inter", "titulos": "Space Grotesk"},
        "formas": {"raio": 12},
        "fundo": {"tipo": "gradiente", "cores": ["#161618", "#08090c"],
                  "angulo": 170},
    },
    {
        "id": "neon-tokyo",
        "nome": "Neon Tokyo",
        "autor": "Ludus",
        "descricao": "Rosa e violeta a mexer por trás de tudo.",
        "cores": {"fundo": "#0a0512", "texto": "#f6ecff", "destaque": "#ff2d95",
                  "ok": "#00e5ff", "ouro": "#ffd166"},
        "fonte": {"corpo": "Inter", "titulos": "Rajdhani"},
        "formas": {"raio": 16},
        "movimento": {"transicao": 320},
        "fundo": {"tipo": "aurora",
                  "cores": ["#ff2d95", "#7b2dff", "#00e5ff"], "velocidade": 22},
    },
    {
        "id": "terminal",
        "nome": "Terminal",
        "autor": "Ludus",
        "descricao": "Fósforo verde, cantos direitos, tudo monoespaçado.",
        "cores": {"fundo": "#050806", "texto": "#c8f7d4", "destaque": "#37d67a",
                  "aviso": "#e3d34a", "perigo": "#ff6b5b"},
        "fonte": {"corpo": "JetBrains Mono", "titulos": "Share Tech Mono",
                  "escala": 0.96},
        "formas": {"raio": 0, "densidade": "compacta"},
        "movimento": {"transicao": 90},
        "fundo": {"tipo": "solido", "cores": ["#050806"]},
    },
    {
        "id": "papel",
        "nome": "Papel",
        "autor": "Ludus",
        "descricao": "Claro, calmo, para quem trabalha de dia.",
        "cores": {"fundo": "#f4f2ee", "texto": "#1b1a18", "destaque": "#c2410c",
                  "ok": "#15803d", "perigo": "#b91c1c"},
        "fonte": {"corpo": "Inter", "titulos": "Space Grotesk"},
        "formas": {"raio": 10, "densidade": "folgada"},
        "fundo": {"tipo": "gradiente", "cores": ["#faf8f5", "#eae6df"],
                  "angulo": 180},
    },
    {
        "id": "abissal",
        "nome": "Abissal",
        "autor": "Ludus",
        "descricao": "Azul de fundo do mar, com luz a passar devagar.",
        "cores": {"fundo": "#04121c", "texto": "#dcf2ff", "destaque": "#22d3ee",
                  "ok": "#34d399", "ouro": "#fcd34d"},
        "fonte": {"corpo": "Inter", "titulos": "Space Grotesk"},
        "formas": {"raio": 18, "densidade": "folgada"},
        "movimento": {"transicao": 420},
        "fundo": {"tipo": "malha",
                  "cores": ["#22d3ee", "#0369a1", "#155e75", "#34d399"],
                  "velocidade": 46},
    },
    {
        "id": "brasa",
        "nome": "Brasa",
        "autor": "Ludus",
        "descricao": "Laranja quente sobre carvão.",
        "cores": {"fundo": "#120a06", "texto": "#ffeede", "destaque": "#ff7a18",
                  "ouro": "#ffc300", "perigo": "#ff3b30"},
        "fonte": {"corpo": "Inter", "titulos": "Rajdhani"},
        "formas": {"raio": 14},
        "fundo": {"tipo": "aurora",
                  "cores": ["#ff7a18", "#c81d11", "#ffc300"], "velocidade": 34},
    },
]


def por_id(ident):
    for t in INCLUIDOS:
        if t["id"] == ident:
            return t
    return None
