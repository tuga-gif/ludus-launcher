# -*- coding: utf-8 -*-
"""Rotas Flask (Blueprint) para a página de servidores dedicados e correções Online-Fix."""

from flask import Blueprint, jsonify, request
from servidores import GestorServidoresOnlineTeste, enderecos_desta_maquina, JOGOS, validar
import logging

logger = logging.getLogger(__name__)

servidores_bp = Blueprint('servidores_api', __name__, url_prefix='/api/servidores')

_gestor = None


def get_gestor():
    global _gestor
    if _gestor is None:
        _gestor = GestorServidoresOnlineTeste()
    return _gestor


@servidores_bp.route('', methods=['GET'])
@servidores_bp.route('/', methods=['GET'])
def listar_servidores():
    """GET /api/servidores - Lista todos os servidores + endereços desta máquina."""
    try:
        gestor = get_gestor()
        if request.args.get("vista") == "correcoes":
            return jsonify(ok=True, servidores=gestor.listar_correcoes())
        return jsonify({
            "ok": True,
            "servidores": gestor.obter_servidores(),
            "enderecos": enderecos_desta_maquina()
        })
    except Exception as e:
        logger.error(f"Erro ao listar servidores: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@servidores_bp.route('/<jogo_id>/arrancar', methods=['POST'])
def arrancar(jogo_id):
    """POST /api/servidores/<jogo_id>/arrancar"""
    try:
        gestor = get_gestor()
        s = gestor.obter_servidor(jogo_id)
        if not s:
            return jsonify({"ok": False, "error": "Jogo desconhecido"}), 404
        return jsonify(gestor.arrancar_servidor(jogo_id))
    except Exception as e:
        logger.error(f"Erro ao arrancar {jogo_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@servidores_bp.route('/<jogo_id>/parar', methods=['POST'])
def parar(jogo_id):
    """POST /api/servidores/<jogo_id>/parar"""
    try:
        gestor = get_gestor()
        s = gestor.obter_servidor(jogo_id)
        if not s:
            return jsonify({"ok": False, "error": "Jogo desconhecido"}), 404
        return jsonify(gestor.parar_servidor(jogo_id))
    except Exception as e:
        logger.error(f"Erro ao parar {jogo_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@servidores_bp.route('/<jogo_id>/instalar', methods=['POST'])
def instalar(jogo_id):
    """POST /api/servidores/<jogo_id>/instalar (botão 'Reinstalar')"""
    try:
        gestor = get_gestor()
        s = gestor.obter_servidor(jogo_id)
        if not s:
            return jsonify({"ok": False, "error": "Jogo desconhecido"}), 404
        return jsonify(gestor.instalar_servidor(jogo_id))
    except Exception as e:
        logger.error(f"Erro ao instalar {jogo_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@servidores_bp.route('/<jogo_id>/config', methods=['POST'])
def config(jogo_id):
    """POST /api/servidores/<jogo_id>/config - Guarda o formulário (autosave)."""
    try:
        gestor = get_gestor()
        s = gestor.obter_servidor(jogo_id)
        if not s:
            return jsonify({"ok": False, "error": "Jogo desconhecido"}), 404
        
        dados = request.get_json(silent=True)
        if not isinstance(dados, dict):
            return jsonify({"ok": False, "error": "Pedido inválido"}), 400
        # Jogos instalados não têm esquema de campos: guarda-se só o que é
        # simples e pequeno, para o ficheiro de configuração não crescer sem
        # fim com o que um pedido qualquer lá mandar.
        if jogo_id not in JOGOS:
            limpo = {str(k)[:40]: (v[:500] if isinstance(v, str) else v)
                     for k, v in list(dados.items())[:30]
                     if isinstance(v, (str, int, float, bool)) or v is None}
            return jsonify(gestor.guardar_config(jogo_id, limpo))
        
        c_limpo, erros = validar(jogo_id, dados)
        if erros:
            return jsonify({"ok": False, "errors": erros}), 400
        return jsonify(gestor.guardar_config(jogo_id, c_limpo))
    except Exception as e:
        logger.error(f"Erro ao guardar config de {jogo_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@servidores_bp.route('/<jogo_id>/registo', methods=['GET', 'POST'])
def registo(jogo_id):
    """GET /api/servidores/<jogo_id>/registo - Texto da consola."""
    try:
        gestor = get_gestor()
        s = gestor.obter_servidor(jogo_id)
        if not s:
            return jsonify({"ok": False, "error": "Jogo desconhecido"}), 404
        return jsonify(gestor.obter_registo(jogo_id))
    except Exception as e:
        logger.error(f"Erro ao obter registo de {jogo_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@servidores_bp.route('/<jogo_id>/restaurar', methods=['POST'])
def restaurar(jogo_id):
    """POST /api/servidores/<jogo_id>/restaurar - Restaurar ficheiros originais."""
    try:
        gestor = get_gestor()
        s = gestor.obter_servidor(jogo_id)
        if not s:
            return jsonify({"ok": False, "error": "Jogo desconhecido"}), 404
        return jsonify(gestor.restaurar_originais(jogo_id))
    except Exception as e:
        logger.error(f"Erro ao restaurar originais de {jogo_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@servidores_bp.route('/<jogo_id>/pasta', methods=['POST'])
def pasta(jogo_id):
    """POST /api/servidores/<jogo_id>/pasta - Abrir pasta (botão 'Abrir pasta').

    Não se filtra pelo `JOGOS`, como as outras rotas: a lista da página traz
    também os jogos instalados, com o AppID como id, e esses davam sempre 404
    («Erro ao abrir»). Quem decide se o id existe é o `obter_servidor`, que
    conhece as duas listas. O caminho vem sempre do gestor, nunca do pedido.
    """
    try:
        gestor = get_gestor()
        s = gestor.obter_servidor(jogo_id)
        if not s:
            return jsonify({"ok": False, "error": "Jogo desconhecido"}), 404
        # Um jogo instalado tem a pasta dele; um servidor dedicado vive na
        # pasta dos servidores. O id nunca serve de caminho.
        caminho = s.get("installDir") or gestor.pasta(jogo_id)
        return jsonify(gestor.abrir_pasta(caminho))
    except Exception as e:
        logger.error(f"Erro ao abrir pasta de {jogo_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@servidores_bp.route('/<jogo_id>/excluir', methods=['POST'])
def excluir(jogo_id):
    """POST /api/servidores/<jogo_id>/excluir - Remove jogo da lista de correções."""
    try:
        gestor = get_gestor()
        return jsonify(gestor.excluir_da_lista(jogo_id))
    except Exception as e:
        logger.error(f"Erro ao excluir {jogo_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


@servidores_bp.route('/<jogo_id>/incluir', methods=['POST'])
def incluir(jogo_id):
    """POST /api/servidores/<jogo_id>/incluir - Adiciona jogo de volta à lista de correções."""
    try:
        gestor = get_gestor()
        return jsonify(gestor.incluir_na_lista(jogo_id))
    except Exception as e:
        logger.error(f"Erro ao incluir {jogo_id}: {e}")
        return jsonify({"ok": False, "error": str(e)}), 500


def registar_rotas(app):
    """Registar blueprint no app Flask."""
    app.register_blueprint(servidores_bp)
