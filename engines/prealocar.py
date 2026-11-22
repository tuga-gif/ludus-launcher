# -*- coding: utf-8 -*-
"""Reserva o tamanho do ficheiro antes de iniciar um download segmentado.

No Windows marca o ficheiro como esparso e usa SetEndOfFile. Nas restantes
plataformas usa ftruncate, que já não escreve zeros.

## Porque esparso

O `SetEndOfFile` sozinho só adia os zeros. O NTFS guarda até onde o ficheiro
já foi escrito, e a primeira escrita lá para o fim obriga-o a encher de zeros
tudo o que fica para trás — de uma vez, com o download parado à espera. O
Turbo abre 24 ligações em 24 sítios do ficheiro, portanto isso acontecia logo
no primeiro segundo. Medido num SSD NVMe: 0,6 s por cada 3 GB. Num jogo de
60 GB num disco mecânico são vários minutos parado, que é o que se via como
"o download está lento". Num ficheiro esparso a mesma escrita leva 2 ms.

É o que o libtorrent faz por omissão.

O ficheiro esparso não reserva o espaço no disco, por isso o espaço livre é
conferido aqui antes, e o disco cheio continua a dar erro logo no início.
"""

import os
import platform
import shutil

_E_WINDOWS = platform.system() == "Windows"

# Os dois códigos com que o Windows diz "não cabe". Têm de continuar a
# rebentar: é assim que o motor avisa antes de começar, em vez de morrer a
# meio com o disco cheio.
_DISCO_CHEIO = (39, 112)

_k32 = None


def _kernel32():
    """Carrega o kernel32 com as assinaturas certas, uma vez.

    As assinaturas não são um preciosismo. Sem `restype`, o `ctypes` devolve um
    `int` de 32 bits, e um HANDLE do Windows tem 64: o valor chega cortado e a
    chamada seguinte falha por razões que não se percebem. Foi o que aconteceu
    na primeira tentativa disto.
    """
    global _k32
    if _k32 is not None:
        return _k32
    import ctypes
    from ctypes import wintypes
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.SetFilePointerEx.restype = wintypes.BOOL
    k.SetFilePointerEx.argtypes = [wintypes.HANDLE, ctypes.c_longlong,
                                   ctypes.POINTER(ctypes.c_longlong),
                                   wintypes.DWORD]
    k.SetEndOfFile.restype = wintypes.BOOL
    k.SetEndOfFile.argtypes = [wintypes.HANDLE]
    k.DeviceIoControl.restype = wintypes.BOOL
    k.DeviceIoControl.argtypes = [wintypes.HANDLE, wintypes.DWORD,
                                  ctypes.c_void_p, wintypes.DWORD,
                                  ctypes.c_void_p, wintypes.DWORD,
                                  ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p]
    _k32 = k
    return k


_FSCTL_SET_SPARSE = 0x000900C4


def _cabe_no_disco(ficheiro, tamanho):
    """Levanta `OSError(28)` se o disco não tem `tamanho` bytes livres."""
    try:
        pasta = os.path.dirname(os.path.abspath(ficheiro.name)) or "."
        livre = shutil.disk_usage(pasta).free
    except (OSError, AttributeError, TypeError):
        return
    if tamanho > livre:
        raise OSError(28, "no space on disk to reserve the file")


def _marcar_esparso(k, handle):
    """Marca o ficheiro como esparso. Um disco que não aceite (FAT32, exFAT)
    devolve falso, e segue-se sem: fica como antes, só mais lento."""
    from ctypes import wintypes
    import ctypes
    devolvidos = wintypes.DWORD(0)
    return bool(k.DeviceIoControl(handle, _FSCTL_SET_SPARSE, None, 0, None, 0,
                                  ctypes.byref(devolvidos), None))


def _esticar_no_windows(ficheiro, tamanho):
    """`True` se esticou. Levanta `OSError` se o disco não tem espaço."""
    import ctypes
    import msvcrt
    k = _kernel32()
    try:
        handle = msvcrt.get_osfhandle(ficheiro.fileno())
    except (OSError, ValueError):
        return False

    _cabe_no_disco(ficheiro, tamanho)
    _marcar_esparso(k, handle)

    posicao = ctypes.c_longlong(0)
    if not k.SetFilePointerEx(handle, ctypes.c_longlong(tamanho),
                              ctypes.byref(posicao), 0):
        return False
    if k.SetEndOfFile(handle):
        return True

    erro = ctypes.get_last_error()
    if erro in _DISCO_CHEIO:
        # Não se cai para o `truncate` aqui. Ele ia falhar pela mesma razão,
        # só que ao fim de meio minuto a escrever zeros para nada.
        raise OSError(28, "no space on disk to reserve the file")
    return False


def esticar(ficheiro, tamanho):
    """Dá `tamanho` bytes ao ficheiro aberto, o mais barato que a máquina saiba.

    Devolve `True` se usou o caminho rápido do Windows, `False` se usou o
    `truncate` normal — que é o certo em Linux e macOS, e é a rede de segurança
    se a chamada nativa falhar por alguma razão que não seja falta de espaço.
    """
    if tamanho <= 0:
        return False
    if _E_WINDOWS:
        try:
            if _esticar_no_windows(ficheiro, tamanho):
                # O caminho nativo mexe na posição do handle por baixo do
                # objecto do Python. Os dois caminhos têm de sair daqui iguais,
                # senão quem chamar isto herda uma posição que depende do
                # sistema operativo — e a diferença só aparece na máquina de
                # outra pessoa.
                ficheiro.seek(0)
                return True
        except OSError:
            raise
        except Exception:
            # Qualquer surpresa (um ctypes que não carrega, um sistema de
            # ficheiros estranho) cai para o caminho antigo. Lento é muito
            # melhor do que partido.
            pass
    ficheiro.truncate(tamanho)
    ficheiro.seek(0)
    return False
