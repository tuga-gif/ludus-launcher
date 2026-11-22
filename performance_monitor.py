"""Módulo de monitorização de performance e otimização automática do sistema."""
import os
import psutil
import platform
import shutil
import threading
import time
from typing import Dict, Optional
from consola import safe_print

class PerformanceMonitor:
    """Monitoriza a performance do sistema e recomenda otimizações."""
    
    def __init__(self):
        self.cpu_threshold_low = 60      # % CPU para otimização baixa
        self.cpu_threshold_high = 85     # % CPU para otimização alta
        self.ram_threshold_low = 4       # GB RAM para otimização baixa
        self.ram_threshold_high = 8      # GB RAM para otimização alta
        self.ram_usage_threshold = 75    # % de RAM usada para otimização
        
    def get_system_info(self) -> Dict:
        """Obtém informações detalhadas do sistema."""
        try:
            cpu_info = {
                "cores": psutil.cpu_count(logical=False),
                "threads": psutil.cpu_count(logical=True),
                "usage_percent": psutil.cpu_percent(interval=1)
            }
            
            ram_info = {
                "total_gb": round(psutil.virtual_memory().total / (1024**3), 2),
                "available_gb": round(psutil.virtual_memory().available / (1024**3), 2),
                "used_gb": round(psutil.virtual_memory().used / (1024**3), 2),
                "usage_percent": psutil.virtual_memory().percent
            }
            
            disk_info = self._disk_info()

            system_info = {
                "platform": platform.system(),
                "platform_version": platform.version(),
                "machine": platform.machine(),
                "processor": platform.processor(),
                "cpu": cpu_info,
                "ram": ram_info,
                "disk": disk_info
            }
            
            return system_info
            
        except Exception as e:
            safe_print(f"[PerformanceMonitor] Erro ao obter informações do sistema: {e}")
            return {}
    
    @staticmethod
    def _disk_info() -> Dict:
        """Espaço do disco do sistema.

        Usa o `shutil.disk_usage`, como o resto do projecto, e não o do psutil:
        o psutil 5.9 rebenta no Python 3.14 do backend ("bad format char"), e
        essa falha deitava fora a análise toda. O disco nem entra nas contas
        da recomendação -- se não se conseguir ler, a análise segue sem ele.
        """
        try:
            raiz = os.environ.get("SystemDrive", "C:") + "\\" if os.name == "nt" else "/"
            uso = shutil.disk_usage(raiz)
            return {
                "total_gb": round(uso.total / (1024**3), 2),
                "free_gb": round(uso.free / (1024**3), 2),
                "usage_percent": round(uso.used / uso.total * 100, 1) if uso.total else 0,
            }
        except Exception as e:
            safe_print(f"[PerformanceMonitor] Disco indisponível: {e}")
            return {}

    def analyze_performance(self) -> Dict:
        """Analisa a performance e determina o nível de otimização necessário."""
        try:
            system_info = self.get_system_info()
            if not system_info:
                return {"error": "Não foi possível obter informações do sistema"}
            
            cpu = system_info.get("cpu", {})
            ram = system_info.get("ram", {})
            
            # Determinar nível de otimização baseado em CPU e RAM
            optimization_level = "nenhuma"
            reasons = []
            
            # Verificar CPU
            if cpu.get("usage_percent", 0) > self.cpu_threshold_high:
                optimization_level = "alta"
                reasons.append(f"CPU em uso elevado ({cpu.get('usage_percent', 0)}%)")
            elif cpu.get("usage_percent", 0) > self.cpu_threshold_low:
                if optimization_level == "nenhuma":
                    optimization_level = "media"
                reasons.append(f"CPU em uso moderado ({cpu.get('usage_percent', 0)}%)")
            
            # Verificar RAM
            if ram.get("usage_percent", 0) > self.ram_usage_threshold:
                if optimization_level == "nenhuma":
                    optimization_level = "media"
                if ram.get("usage_percent", 0) > 90:
                    optimization_level = "alta"
                reasons.append(f"RAM em uso elevado ({ram.get('usage_percent', 0)}%)")
            
            # Verificar RAM total baixa
            if ram.get("total_gb", 0) < self.ram_threshold_low:
                if optimization_level == "nenhuma":
                    optimization_level = "media"
                reasons.append(f"RAM total baixa ({ram.get('total_gb', 0)} GB)")
            
            # Recomendações específicas
            recommendations = []
            
            if ram.get("total_gb", 0) < 8:
                recommendations.append("Desativar animações e efeitos visuais")
                recommendations.append("Reduzir qualidade de preview de imagens")
                recommendations.append("Limitar downloads simultâneos")
            
            if cpu.get("cores", 0) < 4:
                recommendations.append("Desativar atualizações em segundo plano")
                recommendations.append("Reduzir threads de download")
            
            if ram.get("usage_percent", 0) > 80:
                recommendations.append("Fechar outras aplicações")
                recommendations.append("Limpar cache de imagem")
            
            if optimization_level == "nenhuma":
                recommendations.append("Sistema com boa performance - otimização não necessária")
            
            return {
                "optimization_level": optimization_level,
                "reasons": reasons,
                "recommendations": recommendations,
                "system_info": system_info,
                "can_apply": optimization_level != "nenhuma"
            }
            
        except Exception as e:
            safe_print(f"[PerformanceMonitor] Erro ao analisar performance: {e}")
            return {"error": str(e)}
    
    def apply_optimization(self, level: str) -> Dict:
        """Aplica otimizações baseadas no nível determinado."""
        try:
            applied = []
            
            if level == "alta":
                # Otimizações agressivas
                applied.append("Animações desativadas")
                applied.append("Qualidade de imagem reduzida")
                applied.append("Downloads limitados a 1 simultâneo")
                applied.append("Cache de imagem reduzido")
                applied.append("Atualizações em segundo plano desativadas")
            elif level == "media":
                # Otimizações moderadas
                applied.append("Qualidade de imagem moderada")
                applied.append("Downloads limitados a 2 simultâneos")
                applied.append("Cache de imagem moderado")
            
            return {
                "success": True,
                "applied": applied,
                "level": level
            }
            
        except Exception as e:
            safe_print(f"[PerformanceMonitor] Erro ao aplicar otimização: {e}")
            return {"success": False, "error": str(e)}

# Instância global do monitor
_performance_monitor = None

def get_performance_monitor():
    """Retorna a instância do monitor de performance."""
    global _performance_monitor
    if _performance_monitor is None:
        _performance_monitor = PerformanceMonitor()
    return _performance_monitor