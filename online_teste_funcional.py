# -*- coding: utf-8 -*-
"""
Gestor de Servidores / Correções Online Teste Funcional.

Encaminha para o GestorOnlineFix de modo a manter compatibilidade
com rotas antigas ou testes, aplicando as correções diretamente
na pasta dos jogos instalados.
"""

from servidores import GestorOnlineFix
import logging

logger = logging.getLogger(__name__)


class GestorServidoresOnlineTesteFuncional(GestorOnlineFix):
    """Gestor compatível com o endpoint /api/online-teste-v2."""

    def criar_servidor(self, jogo_id, porta=6969):
        """Aplica a correção do Online-Fix na pasta do jogo instalado."""
        res = self.instalar_servidor(jogo_id)
        if res.get("ok"):
            s = self.obter_servidor(jogo_id)
            return {"ok": True, "servidor": s or {"id": jogo_id, "status": "instalado"}}
        return res

    def obter_status(self, jogo_id):
        """Devolve o estado da correção para o jogo indicado."""
        s = self.obter_servidor(jogo_id)
        if not s:
            return {"ok": False, "status": "stopped", "error": "Jogo não encontrado"}
        return {
            "ok": True,
            "status": "running" if s["tem_fix"] else "stopped",
            "fase": s["fase"],
            "porta": 6969,
            "installDir": s["installDir"],
            "num_jogadores": 1 if s["tem_fix"] else 0
        }

    def obter_jogadores(self, jogo_id):
        """Lista de jogadores (compatibilidade)."""
        return {"ok": True, "jogadores": []}
