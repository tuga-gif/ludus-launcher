# -*- coding: utf-8 -*-
"""Rotas da API Flask para o sistema de nexus no Ludus."""

import os
import logging
from flask import Blueprint, jsonify, request
from nexus_service import (
    obter_catalogo_formatado,
    obter_detalhes_jogo,
    obter_jogos_instalados_steam,
    aplicar_fix_async,
    obter_progresso,
    obter_links,
    guardar_links,
    SemLinks,
    LinkInvalido,
)

logger = logging.getLogger(__name__)

nexus_bp = Blueprint("nexus_api", __name__, url_prefix="/api/nexus")


@nexus_bp.route("/catalog", methods=["GET"])
def api_obter_catalogo():
    """GET /api/nexus/catalog - Lista todas as categorias e jogos."""
    try:
        forcar = request.args.get("force") in ("1", "true", "yes")
        dados = obter_catalogo_formatado(forcar=forcar)
        return jsonify(dados)
    except SemLinks:
        # Não é um erro: a página mostra onde colar o link.
        return jsonify({"ok": False, "semLinks": True})
    except Exception as e:
        logger.error(f"[Nexus API] Erro ao carregar catálogo: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@nexus_bp.route("/links", methods=["GET"])
def api_obter_links():
    """GET /api/nexus/links - Os links de catálogo guardados."""
    return jsonify({"ok": True, "links": obter_links()})


@nexus_bp.route("/links", methods=["POST"])
def api_guardar_links():
    """POST /api/nexus/links {links: [...]} - Substitui a lista inteira.

    Os links novos são experimentados antes de se guardar; se um falhar, a
    lista antiga fica como estava."""
    dados = request.get_json(silent=True) or {}
    try:
        return jsonify({"ok": True, "links": guardar_links(dados.get("links"))})
    except LinkInvalido as e:
        return jsonify({"ok": False, "error": str(e)}), 400
    except Exception as e:
        logger.error(f"[Nexus API] Erro ao guardar links: {e}")
        return jsonify({"ok": False, "error": "Não foi possível guardar os links."}), 500


@nexus_bp.route("/game/<appid>", methods=["GET"])
def api_obter_jogo(appid):
    """GET /api/nexus/game/<appid> - Detalhes de um jogo específico."""
    try:
        dados = obter_detalhes_jogo(appid)
        status_code = 200 if dados.get("ok") else 404
        return jsonify(dados), status_code
    except Exception as e:
        logger.error(f"[Nexus API] Erro ao carregar jogo {appid}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@nexus_bp.route("/detect-folder/<appid>", methods=["GET"])
def api_detectar_pasta(appid):
    """GET /api/nexus/detect-folder/<appid> - Devolve a pasta instalada no Steam se existir."""
    try:
        instalados = obter_jogos_instalados_steam()
        info = instalados.get(str(appid))
        if info:
            return jsonify({"ok": True, "encontrado": True, "pasta": info["pasta"], "nome": info["nome"]})
        return jsonify({"ok": True, "encontrado": False, "pasta": ""})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


@nexus_bp.route("/apply", methods=["POST"])
def api_aplicar_fix():
    """POST /api/nexus/apply - Inicia o download e extração do fix."""
    try:
        dados = request.get_json(silent=True) or {}
        appid = dados.get("appid")
        destino = dados.get("destinationDir") or dados.get("destino")

        if not appid:
            return jsonify({"ok": False, "error": "AppID é obrigatório."}), 400
        if not destino:
            return jsonify({"ok": False, "error": "Pasta de destino é obrigatória."}), 400

        res = aplicar_fix_async(appid, destino)
        status_code = 200 if res.get("ok") else 400
        return jsonify(res), status_code
    except Exception as e:
        logger.error(f"[Nexus API] Erro ao aplicar fix: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@nexus_bp.route("/progress/<appid>", methods=["GET"])
def api_progresso(appid):
    """GET /api/nexus/progress/<appid> - Consulta o estado de aplicação do fix."""
    try:
        return jsonify(obter_progresso(appid))
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


def registar_rotas(app):
    """Registar o blueprint na aplicação Flask."""
    app.register_blueprint(nexus_bp)
