# Plugins do Ludus

Um plugin é uma página (HTML, JS e CSS) que corre dentro do Ludus.

O plugin só altera o Ludus de quem o instala. Não muda o Ludus de mais ninguém e não toca na conta nem no servidor. O utilizador decide sempre:

- **Instalar:** em *Plugins → Installed*, cola o link do repositório no GitHub.
- **Ligar e desligar:** antes de ligar um plugin, o Ludus mostra as permissões que ele pede.
- **Apagar:** *Remove* apaga o plugin e os dados que ele guardou. Pode ser instalado outra vez quando o utilizador quiser.

## Começar em 2 minutos

1. Copia a pasta `exemplo/` para outro sítio e muda o `id` e o `name` no `manifest.json`.
2. No Ludus, abre *Plugins → Developer*, cola o caminho da pasta e carrega em **Load folder**.
3. Liga o plugin (**Turn on**) e abre-o (**Open**).
4. Edita os ficheiros e carrega em **Reload**. A lista *Messages* mostra cada pedido do plugin e os pedidos recusados.

Para publicar, põe a pasta num repositório público no GitHub, com o `manifest.json` na raiz. Quem quiser instala-o com o link do repositório, ou de um `.zip` das *releases*.

## manifest.json

```json
{
  "id": "mais-jogados",
  "name": "Most played",
  "version": "1.0.0",
  "author": "O teu nome",
  "description": "O que o plugin faz, até 300 caracteres.",
  "entry": "index.html",
  "permissions": ["library:read", "storage", "notifications"],
  "ludus": 1
}
```

| Campo | Regra |
|---|---|
| `id` | 2–40 caracteres: minúsculas, dígitos e `-`. É o nome da pasta instalada. |
| `name` | Até 60 caracteres. |
| `version` | `x.y.z`, por exemplo `1.2.0`. |
| `entry` | Página `.html` que abre na aba Plugins, com caminho relativo. Pode faltar se o plugin só tiver `panels` ou `style`. |
| `permissions` | Lista do que o plugin precisa (ver em baixo). |
| `panels` | Opcional: até 4 painéis noutras páginas do Ludus (ver em baixo). |
| `style` | Opcional: um `.css` aplicado às páginas do Ludus. Exige a permissão `style`. |
| `network` | Opcional: até 5 sites a que o plugin se liga. Exige a permissão `network` (ver em baixo). |
| `ludus` | Versão da API de plugins. Hoje é `1`. |

## Permissões

| Permissão | O que dá |
|---|---|
| `library:read` | A lista de jogos do utilizador: `id`, `name` e `seconds` (tempo jogado). Nada mais. |
| `playing:read` | O nome do jogo que está a correr agora, ou `null`. |
| `storage` | Guardar até 256 KB de dados JSON do próprio plugin, neste PC. |
| `notifications` | Mostrar avisos curtos (200 caracteres, no máximo 1 a cada 3 segundos). |
| `open-pages` | Abrir páginas do Ludus: Biblioteca, Loja, Modo TV ou a página de um jogo. Só destas, e no máximo 1 a cada 2 segundos. |
| `style` | Aplicar o teu `style` às páginas do Ludus. |
| `network` | Ligar-se aos sites listados em `network`, e a mais nenhum. |

Se uma atualização pedir permissões, painéis ou sites novos, o plugin fica desligado até o utilizador os aprovar.

## Internet

Por omissão um plugin não tem rede. Para buscar dados lá fora, declara os sites:

```json
"permissions": ["network"],
"network": ["api.exemplo.org", "cdn.exemplo.org"]
```

Depois usa o `fetch` normal, ou um `WebSocket`:

```js
const r = await fetch('https://api.exemplo.org/precos?jogo=celeste')
const precos = await r.json()
```

- **Só os sites declarados**, por `https://` (ou `wss://`). As imagens desses sites também podem ser mostradas.
- **Nomes de sites, escritos à letra:** `api.exemplo.org`. Não são aceites `https://`, portas, `*`, endereços IP nem nomes de rede local (`localhost`, `.local`, `.lan`...). Um plugin nunca chega ao teu PC nem à tua rede de casa.
- **O utilizador vê os sites antes de ligar o plugin.** Se o plugin também pedir `library:read` ou `playing:read`, a confirmação avisa que ele pode enviar esses dados para os sites. Pede só o que precisas: um plugin com menos permissões é mais fácil de aceitar.
- **O site tem de aceitar pedidos de outras origens (CORS).** A página do plugin tem origem `null`, por isso o servidor tem de responder com `Access-Control-Allow-Origin: *`. Muitas APIs públicas já o fazem.
## Painéis noutras páginas

Um plugin pode pôr um painel na **Loja**, no **Modo TV**, na **Biblioteca** ou na **página de um jogo**:

```json
"panels": [
  { "page": "tv", "entry": "painel.html", "height": 150 },
  { "page": "game", "entry": "jogo.html" }
]
```

| Campo | Regra |
|---|---|
| `page` | `library`, `store`, `tv` ou `game`. Um painel por página. |
| `entry` | A página `.html` do painel. |
| `height` | Altura em píxeis, de 60 a 600. Por omissão, 200. |

O painel aparece num canto da página, e o utilizador pode recolhê-lo. Corre isolado como a página principal do plugin: não vê nem mexe na página à volta. O que sabe dela vem em `info.context`:

```js
const info = await Ludus.ready()
info.context  // { page: 'tv' }  ou  { page: 'game', gameId: '1245620' }
```

O utilizador vê na confirmação, antes de ligar o plugin, em que páginas ele vai pôr painéis.

## SDK

Copia o `ludus-plugin.js` para a pasta do plugin e carrega-o:

```html
<script src="ludus-plugin.js"></script>
```

```js
const info = await Ludus.ready()          // { api, plugin, permissions, context, theme }
const jogos = await Ludus.library.read()  // [{ id, name, seconds }]
const agora = await Ludus.playing()       // 'Celeste', ou null
const dados = await Ludus.storage.get()   // o que guardaste, ou null
await Ludus.storage.set({ meta: 10 })
await Ludus.notify('Olá!')
await Ludus.open('game', '1245620')       // ou 'library', 'store', 'tv'
```

`Ludus.ready()` também aplica as cores do tema do utilizador às variáveis `--sl-*` (`--sl-accent`, `--sl-fg`, `--sl-bg`…). Usa-as no CSS para o plugin ficar com o aspeto da app.

## O que um plugin não pode fazer

Estas regras são impostas pelo Ludus, não dependem da boa vontade do plugin:

- **Sem rede, a não ser aos sites declarados.** `fetch`, `XMLHttpRequest`, WebSocket e imagens para qualquer outro sítio estão bloqueados pela CSP. Scripts, CSS e fontes vêm sempre de dentro do plugin, nunca de um site.
- **Sem acesso à app.** A página e os painéis correm num `iframe` com `sandbox`, com uma origem própria. Não veem as páginas do Ludus (nem aquela onde está o painel), a sessão, a conta, o token da API local nem o Electron.
- **Sem catálogo.** O plugin não lê a lista de jogos da Loja. Só vê a biblioteca do próprio utilizador e o `gameId` da página onde está.
- **Sem lançar nem instalar.** Um plugin não arranca jogos, não instala nada e não mexe em ficheiros do PC.
- **Sem sair da sua pasta.** O `iframe` não consegue navegar para outro endereço, e o servidor só entrega ficheiros da pasta do plugin.
- **CSS filtrado.** O `style` é recusado se tiver `@import`, `url()` que não seja `data:image/` ou `data:font/`, `<`, `\` ou `expression(`. Não se aplica às páginas *Plugins*, de login nem ao HUD. Assim há sempre maneira de desligar um plugin que estrague o aspeto.
- **Limites.** O `.zip` pode ter até 5 MB, ou 20 MB descomprimido, e até 200 ficheiros. Só são aceites os tipos `.html .js .css .json .png .jpg .gif .webp .svg .woff .woff2 .txt .md`.

## Onde ficam as coisas

- Plugins instalados: `~/.subludus/plugins/<id>/`
- Dados dos plugins: `~/.subludus/plugins/_dados/<id>.json`
- Estado (ligado ou desligado, pastas de desenvolvimento): `~/.subludus/plugins/estado.json`

Apagar um plugin de desenvolvimento só faz o Ludus esquecer a pasta. Os teus ficheiros nunca são apagados.
