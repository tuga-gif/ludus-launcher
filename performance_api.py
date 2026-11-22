"""Rotas Flask (Blueprint) para a gestão de performance e otimização."""
from flask import Blueprint, jsonify, request
from performance_monitor import get_performance_monitor
from consola import safe_print

performance_bp = Blueprint('performance', __name__)

@performance_bp.route('/api/performance/analyze', methods=['GET'])
def analyze_performance():
    """Analisa a performance do sistema e recomenda otimizações."""
    try:
        monitor = get_performance_monitor()
        result = monitor.analyze_performance()
        return jsonify(result)
    except Exception as e:
        safe_print(f"[Performance API] Erro ao analisar performance: {e}")
        return jsonify({"error": str(e)}), 500

@performance_bp.route('/api/performance/apply', methods=['POST'])
def apply_optimization():
    """Aplica otimizações baseadas no nível determinado."""
    try:
        data = request.get_json() or {}
        level = data.get('level', 'nenhuma')
        
        monitor = get_performance_monitor()
        result = monitor.apply_optimization(level)
        
        if result.get('success'):
            safe_print(f"[Performance API] Otimização {level} aplicada com sucesso")
            return jsonify(result)
        else:
            return jsonify(result), 500
            
    except Exception as e:
        safe_print(f"[Performance API] Erro ao aplicar otimização: {e}")
        return jsonify({"error": str(e)}), 500

@performance_bp.route('/api/performance/info', methods=['GET'])
def get_system_info():
    """Obtém informações detalhadas do sistema."""
    try:
        monitor = get_performance_monitor()
        result = monitor.get_system_info()
        return jsonify(result)
    except Exception as e:
        safe_print(f"[Performance API] Erro ao obter informações do sistema: {e}")
        return jsonify({"error": str(e)}), 500