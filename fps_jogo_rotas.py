# -*- coding: utf-8 -*-
"""As rotas do FPS por cima das janelas. A lógica vive no `fps_jogo.py`."""

from flask import jsonify

import fps_jogo


def register_fps_jogo(app):
    @app.route("/api/fps-jogo/estado", methods=["GET"])
    def api_fps_jogo_estado():
        return jsonify(fps_jogo.estado())

    @app.route("/api/fps-jogo/configurar", methods=["POST"])
    def api_fps_jogo_configurar():
        # O erro vai no corpo com 200: é uma mensagem para a janela de
        # configuração mostrar, e não uma falha do pedido.
        try:
            fps_jogo.configurar()
        except RuntimeError as erro:
            return jsonify({"ok": False, "erro": str(erro),
                            "estado": fps_jogo.estado()})
        return jsonify({"ok": True, "estado": fps_jogo.estado()})
