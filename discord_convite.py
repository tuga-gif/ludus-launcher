"""O convite do servidor de Discord do Ludus.

Estava escrito à mão em cinco sítios: `details_game.py`, `login_page.py`,
`manifest_details.py`, `password_suporte.py` e `perfil_page.py`. Quando o
servidor mudou, mudar o link passou a ser uma caça — e basta falhar um para
ficar um botão a mandar gente para um convite morto, coisa que ninguém
descobre porque quem carrega nele não volta para se queixar.

Fica aqui, num módulo que não importa nada. As páginas importam-no; o `app.py`
importa as páginas. Não há volta possível no grafo de importações.

As páginas cujo HTML é uma cadeia em bruto (`r'''…'''`) não conseguem
interpolar isto no meio de um `onclick="window.open('…')"` — as aspas colidem
com as que fecham a cadeia. Usam por isso o marcador abaixo, trocado uma vez
quando o módulo carrega.
"""

CONVITE_DISCORD = "https://discord.gg/NMEhFmRnYy"

# O servidor a que o convite leva. Um convite novo para o mesmo servidor não
# muda isto; mudar de servidor, sim -- e então mudam os dois.
SERVIDOR_DISCORD = "1322334240561430641"

# O que as cadeias em bruto escrevem no lugar do endereço.
MARCADOR_CONVITE = "__CONVITE_DISCORD__"


def com_convite(html):
    """Troca o marcador pelo convite. Para o HTML que não pode interpolar."""
    return html.replace(MARCADOR_CONVITE, CONVITE_DISCORD)
