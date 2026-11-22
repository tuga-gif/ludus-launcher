"""Gera o catálogo offline com modelos Argos já descarregados em TEMP.

Ferramenta de desenvolvimento, sem dependências/modelos na aplicação final.
As escolhas editoriais em idiomas_revisao.json prevalecem sobre o rascunho.
"""
import json
import os
from pathlib import Path
import re
import sys

import ctranslate2
import langid
import sentencepiece

ROOT = Path(__file__).resolve().parents[1]
BASE = Path(os.environ['TEMP']) / 'ludus-translation-models'
langid.set_languages(['en', 'pt'])
source = json.loads(Path(sys.argv[1]).read_text(encoding='utf8'))
cache_path = BASE / 'draft.json'
cache = json.loads(cache_path.read_text(encoding='utf8')) if cache_path.exists() else {}


def language(text):
    if re.match(r'(?i)^(a (abrir|aguardar|analisar|apagar|carregar|correr|descarregar|escutar|extrair|fazer|iniciar|instalar|mudar|processar|procurar|reiniciar|transferir|validar|verificar)|selecionar|adicionar|alterar|aplicar|atualizar|ficheiros|anterior|concluir|desativar|desligar|conta|guardar|mudar|voltar|remover|restaurar|terminar|trocar|ligar|ligado|desligado|conhecido|desconhecido|sem |todos|todas|nenhum|nova|novo|nova|nome|procurar|pesquisar|porta|utilizador|ficheiro|pasta|cancelar|apagar|falhou|instalar|instalado|fontes|origem|destino|conquistas|tempo|jogos|jogo|mensagem|segundo|primeiro|enviar|preferido|convidado|editar)\b',text):
        return 'pt'
    if re.search(r'[ãõçáéíóúâêôà]', text.lower()):
        return 'pt'
    return langid.classify(text)[0] if len(text.split()) >= 3 else 'en'


for text in source:
    if text in cache and cache[text].get(language(text)) != text:
        del cache[text]


for pair, src, target in [('en_pt', 'en', 'pt'), ('pt_en', 'pt', 'en')]:
    package = next((BASE / pair).glob('*/model')).parent
    processor = sentencepiece.SentencePieceProcessor(model_file=str(package / 'sentencepiece.model'))
    translator = ctranslate2.Translator(str(package / 'model'), device='cpu', compute_type='int8', inter_threads=1, intra_threads=4)
    todo = [text for text in source if text not in cache and language(text) == src]
    print(pair, len(todo), flush=True)
    for start in range(0, len(todo), 32):
        batch = todo[start:start+32]
        # Fragmentos extensos são divididos em frases, conservando todo o texto.
        chunks = [re.split(r'(?<=[.!?])\s+(?=[A-Z])', text) for text in batch]
        flat = [part for parts in chunks for part in parts]
        results = translator.translate_batch([processor.encode(text, out_type=str) for text in flat], beam_size=4, max_decoding_length=500)
        translated = iter(''.join(result.hypotheses[0]).replace('▁',' ').strip() for result in results)
        for text, parts in zip(batch, chunks):
            cache[text] = {src: text, target: ' '.join(next(translated) for _ in parts)}
        cache_path.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf8')
        print(min(start+32,len(todo)), '/',len(todo),flush=True)

revision = ROOT / 'config' / 'idiomas_revisao.json'
# Normalização dos rascunhos mais antigos e terminologia de jogos em pt-PT.
for pair in cache.values():
    for key in pair:
        pair[key] = pair[key].replace('▁',' ').strip()
    for old, new in [('Discórdia','Discord'),('realizações','conquistas'),('Realizações','Conquistas'),('Realização','Conquista'),('realização','conquista'),('arquivos','ficheiros'),('arquivo','ficheiro'),('senha','palavra-passe'),('Senha','Palavra-passe'),('aplicativo','aplicação'),('salvar','guardar'),('Salve','Guarda'),('gêneros','géneros')]:
        pair['pt']=pair['pt'].replace(old,new)
if revision.exists():
    for en, pt in json.loads(revision.read_text(encoding='utf8')).items():
        cache[en] = {'en': en, 'pt': pt}
        cache[pt] = {'en': en, 'pt': pt}
# A mesma etiqueta pode existir originalmente em qualquer das duas línguas.
catalog = dict(cache)
for pair in list(cache.values()):
    for text in pair.values():
        if text not in catalog:
            catalog[text] = pair
sys.path.insert(0,str(ROOT))
from entrada import ENTRADA_BOOT_HTML
paragraphs=re.findall(r'<div class="terms-text"[^>]*>([\s\S]*?)</div>',ENTRADA_BOOT_HTML)
portuguese=json.loads((ROOT/'config'/'termos_pt.json').read_text(encoding='utf8'))
assert len(paragraphs)==len(portuguese)==18
for number,(en,pt) in enumerate(zip(paragraphs,portuguese),1):
    catalog['terms.'+str(number)]={'en':en.strip(),'pt':pt}
(ROOT / 'js' / 'idioma_catalogo.js').write_text('/* Catálogo local de português e inglês. */\nwindow.LUDUS_TRANSLATIONS='+json.dumps(catalog,ensure_ascii=False,separators=(',',':'))+';\n', encoding='utf8')
(ROOT / 'config' / 'idiomas.json').write_text(json.dumps(catalog,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print('Catalogue:',len(catalog),flush=True)
