"""Prepara páginas locais para testar_idiomas.cjs, sem contas/rede externas."""
import json
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ludus_backend as backend
from entrada import ENTRADA_BOOT_HTML

client = backend.app.test_client()
routes = ['/', '/login', '/perfil', '/setup-perfil', '/biblioteca', '/catalogue',
          '/details?id=10', '/downloads', '/fontes', '/settings', '/comunidade',
          '/jogador/11111111-1111-4111-8111-111111111111', '/store', '/cloud_save',
          '/extensions', '/conquistas', '/actividade', '/controlos', '/dados',
          '/servidores', '/manifest_loja', '/manifest_details?id=10', '/gamebase',
          '/gamebase/details', '/developers', '/otimizacao', '/temas/criar',
          '/assets-publicos', '/meu-perfil', '/hud']
pages = {}
for route in routes:
    response = client.get(route)
    if response.status_code == 200 and '<head>' in response.text:
        pages[route] = response.text
pages['/'] = ENTRADA_BOOT_HTML.replace('<head>', '<head><script src="/js/idioma_catalogo.js"></script><script src="/js/idioma.js"></script>')
directory = Path(os.environ['TEMP']) / 'ludus-language-verification'
directory.mkdir(exist_ok=True)
(directory / 'pages.json').write_text(json.dumps(pages), encoding='utf8')
print('Páginas preparadas:', len(pages))
