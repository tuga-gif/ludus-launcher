"""Gera os catálogos das línguas extra (pt-BR, espanhol, francês, russo).

Ferramenta de desenvolvimento: usa modelos Argos já descarregados em
%TEMP%/ludus-translation-models/en_<par>, sem nada disto ir para a app final.
Traduz a partir do inglês de config/idiomas.json e escreve um ficheiro por
língua, js/idioma_<codigo>.js, que só é carregado por quem escolhe essa língua.

    python ferramentas/traduzir_linguas.py            # todas
    python ferramentas/traduzir_linguas.py es fr      # só algumas
"""
import json
import os
import re
import sys
from pathlib import Path

import ctranslate2
import sentencepiece

ROOT = Path(__file__).resolve().parents[1]
BASE = Path(os.environ['TEMP']) / 'ludus-translation-models'
LINGUAS = {'br': 'en_pb', 'es': 'en_es', 'fr': 'en_fr', 'ru': 'en_ru'}
# Nomes que ficam sempre como estão.
MARCAS = ['Ludus', 'LUDUS', 'Steam', 'Discord', 'Epic Games', 'GitHub', 'Google', 'Windows', 'Supabase',
          'GameLibrary', 'GameBase', 'BetterSteamTools', 'FitGirl', 'DODI', 'AutoSync', 'Rich Presence',
          'libtorrent', 'aria2', 'Electron', 'Proton', 'Linux', 'PlayStation', 'Xbox', 'DualSense', 'DualShock']
ESCRITA = {'br': ('pt-BR', 'Português (Brasil)'), 'es': ('es-ES', 'Español'),
           'fr': ('fr-FR', 'Français'), 'ru': ('ru-RU', 'Русский')}


def separar(texto):
    """(antes, miolo, depois): só o miolo com letras vai ao tradutor."""
    m = re.match(r'^([^A-Za-zÀ-ÿ]*)(.*?)([^A-Za-zÀ-ÿ]*)$', texto, re.S)
    return m.group(1), m.group(2), m.group(3)


def proteger(texto):
    guardados = []
    def troca(m):
        guardados.append(m.group(0))
        # «Zx1», «Zx2»… os modelos copiam estes nomes sem lhes tocar.
        return f'Zx{len(guardados)}'
    padrao = '|'.join(re.escape(x) for x in sorted(MARCAS, key=len, reverse=True))
    texto = re.sub(r'\{[^{}]*\}|%[sd]|\$\{[^}]*\}|' + padrao, troca, texto)
    return texto, guardados


def repor(texto, guardados):
    for i, v in enumerate(guardados):
        texto = re.sub(r'Zx' + str(i + 1) + r'(?!\d)', lambda _m, v=v: v, texto)
    return texto


def traduziveis(catalogo):
    vistos = set()
    for chave, par in catalogo.items():
        en = par.get('en') if isinstance(par, dict) else None
        if not en or chave.startswith('terms.') or en in vistos:
            continue
        vistos.add(en)
        if '<' in en or not re.search(r'[A-Za-z]{2}', en):
            continue
        yield en


def main():
    pedidas = sys.argv[1:] or list(LINGUAS)
    catalogo = json.loads((ROOT / 'config' / 'idiomas.json').read_text(encoding='utf8'))
    textos = list(traduziveis(catalogo))
    print('textos', len(textos), flush=True)
    for codigo in pedidas:
        modelo = next((BASE / LINGUAS[codigo]).glob('*/model'), None)
        if modelo is None:
            # Sem o modelo (a pasta TEMP foi limpa): parte do catálogo que já
            # existe e aplica só a revisão manual. Os textos novos sem revisão
            # ficam em inglês até se voltar a correr com os modelos.
            print(codigo, 'sem modelo: só a revisão manual', flush=True)
            ficheiro = ROOT / 'js' / f'idioma_{codigo}.js'
            texto = ficheiro.read_text(encoding='utf8') if ficheiro.exists() else ''
            cache = json.loads(texto[texto.index('={') + 1:texto.rindex('}') + 1]) if '={' in texto else {}
            escrever(codigo, {t: v for t, v in cache.items() if t in set(textos)})
            continue
        pasta = modelo.parent
        sp = sentencepiece.SentencePieceProcessor(model_file=str(pasta / 'sentencepiece.model'))
        tradutor = ctranslate2.Translator(str(pasta / 'model'), device='cpu', compute_type='int8',
                                          inter_threads=1, intra_threads=os.cpu_count() or 4)
        cache_path = BASE / f'cache_{codigo}.json'
        cache = json.loads(cache_path.read_text(encoding='utf8')) if cache_path.exists() else {}
        falta = [t for t in textos if t not in cache]
        print(codigo, 'por traduzir', len(falta), flush=True)
        for inicio in range(0, len(falta), 48):
            lote = falta[inicio:inicio + 48]
            pedacos, planos = [], []
            for texto in lote:
                antes, miolo, depois = separar(texto)
                miolo, guardados = proteger(miolo)
                frases = [f for f in re.split(r'(?<=[.!?])\s+(?=[A-Z])', miolo) if f] or ['']
                planos.append((antes, depois, guardados, len(frases), miolo))
                pedacos.extend(frases)
            res = tradutor.translate_batch([sp.encode(p, out_type=str) for p in pedacos],
                                           beam_size=3, max_decoding_length=400)
            saida = iter(''.join(r.hypotheses[0]).replace('▁', ' ').strip() for r in res)
            for texto, (antes, depois, guardados, n, miolo) in zip(lote, planos):
                traduzido = ' '.join(next(saida) for _ in range(n)).strip()
                traduzido = repor(traduzido, guardados)
                # Uma marca que se perdeu, ou um Zx que ficou: fica o inglês.
                if not traduzido or re.search(r'Zx\d', traduzido) or any(g not in traduzido for g in guardados):
                    traduzido = repor(miolo, guardados)
                # Mantém maiúscula/minúscula inicial do original (fragmentos).
                original = repor(miolo, guardados)
                if original[:1].islower() and traduzido[:1].isupper() and not traduzido[:2].isupper():
                    traduzido = traduzido[0].lower() + traduzido[1:]
                elif original[:1].isupper() and traduzido[:1].islower():
                    traduzido = traduzido[0].upper() + traduzido[1:]
                # O tradutor acrescenta muitas vezes um ponto final que não havia.
                if depois[:1] in ('.', '!', '?', '…', ':', ';', ','):
                    traduzido = traduzido.rstrip('.!?…:;,').rstrip()
                elif not depois and traduzido.endswith('.') and not original.endswith('.'):
                    traduzido = traduzido[:-1]
                traduzido = re.sub(r'\.{2}(?!\.)', '.', traduzido)
                cache[texto] = antes + traduzido + depois
            cache_path.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf8')
            print(codigo, min(inicio + 48, len(falta)), '/', len(falta), flush=True)
        escrever(codigo, {t: cache[t] for t in textos if t in cache and cache[t] != t})


def escrever(codigo, final):
    # As escolhas revistas à mão (etiquetas curtas da interface) prevalecem.
    revisao = ROOT / 'config' / 'linguas_revisao.json'
    if revisao.exists():
        final.update(json.loads(revisao.read_text(encoding='utf8')).get(codigo, {}))
    lang, nome = ESCRITA[codigo]
    corpo = json.dumps(final, ensure_ascii=False, separators=(',', ':'))
    (ROOT / 'js' / f'idioma_{codigo}.js').write_text(
        f'/* Catálogo de {nome} ({lang}), gerado por ferramentas/traduzir_linguas.py. */\n'
        f'(window.LUDUS_TRANSLATIONS_EXTRA=window.LUDUS_TRANSLATIONS_EXTRA||{{}}).{codigo}={corpo};\n',
        encoding='utf8')
    print(codigo, 'escrito', len(final), flush=True)


if __name__ == '__main__':
    main()
