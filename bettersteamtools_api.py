# -*- coding: utf-8 -*-
"""Rotas Flask (Blueprint) para a gestão do BetterSteamTools e Desbloqueadores Steam."""

from flask import Blueprint, jsonify, request
from bettersteamtools import get_gestor_bst
import logging

logger = logging.getLogger(__name__)

bettersteamtools_bp = Blueprint('bettersteamtools_api', __name__, url_prefix='/api/bettersteamtools')


@bettersteamtools_bp.route('/status', methods=['GET'])
def status():
    """GET /api/bettersteamtools/status - Devolve o estado dos modos de desbloqueio."""
    try:
        return jsonify(get_gestor_bst().obter_estado())
    except Exception as e:
        logger.error(f"Erro ao obter status do BetterSteamTools: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@bettersteamtools_bp.route('/mudar-modo', methods=['POST'])
def mudar_modo():
    """POST /api/bettersteamtools/mudar-modo - Altera o modo (Bst, Ost, Custom)."""
    try:
        dados = request.get_json() or {}
        modo = dados.get("modo")
        if not modo:
            return jsonify({"ok": False, "error": "Modo não especificado"}), 400
        return jsonify(get_gestor_bst().mudar_modo(modo))
    except Exception as e:
        logger.error(f"Erro ao mudar modo: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@bettersteamtools_bp.route('/instalar', methods=['POST'])
def instalar():
    """POST /api/bettersteamtools/instalar - Instala ou reinstala o BetterSteamTools."""
    try:
        return jsonify(get_gestor_bst().instalar_bettersteamtools())
    except Exception as e:
        logger.error(f"Erro ao instalar BetterSteamTools: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@bettersteamtools_bp.route('/atualizar', methods=['POST'])
def atualizar():
    """POST /api/bettersteamtools/atualizar - Procura e aplica atualizações."""
    try:
        return jsonify(get_gestor_bst().procurar_atualizacoes())
    except Exception as e:
        logger.error(f"Erro ao verificar atualizações: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@bettersteamtools_bp.route('/reiniciar-steam', methods=['POST'])
def reiniciar_steam():
    """POST /api/bettersteamtools/reiniciar-steam - Reinicia o Steam."""
    try:
        return jsonify(get_gestor_bst().reiniciar_steam())
    except Exception as e:
        logger.error(f"Erro ao reiniciar Steam: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@bettersteamtools_bp.route('/sincronizar/<app_id>', methods=['POST'])
def sincronizar(app_id):
    """POST /api/bettersteamtools/sincronizar/<app_id> - Sincroniza manifest com BetterSteamTools e Ludus."""
    try:
        return jsonify(get_gestor_bst().sincronizar_manifest(app_id))
    except Exception as e:
        logger.error(f"Erro ao sincronizar {app_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@bettersteamtools_bp.route('/pasta-steam', methods=['GET'])
def pasta_steam_estado():
    """GET /api/bettersteamtools/pasta-steam - Onde estao os manifests (auto ou escolhida)."""
    try:
        import bettersteamtools
        return jsonify(bettersteamtools.estado_da_pasta_steam())
    except Exception as e:
        logger.error(f"Erro ao obter pasta do Steam: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@bettersteamtools_bp.route('/pasta-steam', methods=['POST'])
def pasta_steam_definir():
    """POST /api/bettersteamtools/pasta-steam - Escolhe a pasta do Steam a usar."""
    try:
        import bettersteamtools
        dados = request.get_json() or {}
        if dados.get("automatico"):
            return jsonify(bettersteamtools.usar_deteccao_automatica())
        caminho = dados.get("caminho") or dados.get("path")
        if not caminho:
            return jsonify({"ok": False, "error": "Caminho nao especificado"}), 400
        resultado = bettersteamtools.definir_pasta_steam(caminho)
        return jsonify(resultado), (200 if resultado.get("ok") else 400)
    except Exception as e:
        logger.error(f"Erro ao definir pasta do Steam: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


def registar_rotas(app):
    """Registar blueprint no app Flask."""
    app.register_blueprint(bettersteamtools_bp)
