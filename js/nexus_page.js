// ==========================================================================
// LUDUS · NEXUS (página GhostPass)
// ==========================================================================

const SOFTWARE_LINKS = {
  'EA App': 'https://www.ea.com/ea-app',
  'Rockstar Games Launcher': 'https://socialclub.rockstargames.com/rockstar-games-launcher',
  'Ubisoft Connect': 'https://www.ubisoft.com/en-us/ubisoft-connect',
  'Ubisoft Play': 'https://www.ubisoft.com/en-us/ubisoft-connect',
  'DirectX': 'https://www.microsoft.com/en-us/download/details.aspx?id=35',
  'DirectX 9': 'https://www.microsoft.com/en-us/download/details.aspx?id=35',
  'DirectX 11': 'https://www.microsoft.com/en-us/download/details.aspx?id=35',
  'DirectX 12': 'https://www.microsoft.com/en-us/download/details.aspx?id=35',
  'Microsoft Visual C++ Redistributable': 'https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist',
  'Microsoft VC redistributable 2022': 'https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist',
  'Visual C++': 'https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist',
  'VC Redist': 'https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist',
  'VC Redist 2022': 'https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist',
  '.NET': 'https://dotnet.microsoft.com/en-us/download',
  '.NET 4.0': 'https://dotnet.microsoft.com/en-us/download/dotnet-framework/net48',
  '.NET 4.6.2': 'https://dotnet.microsoft.com/en-us/download/dotnet-framework/net462',
};

const ICONE_LINK_EXTERNO = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

// Estado
let catalogData = null;
let currentCategory = 'ubisoft';
let currentGame = null;
let progressInterval = null;
let pedidoDeArte = 0;
let cartaoQueAbriuDetalhe = null;

// Página
const bannerCategoria = document.getElementById('bgLayer');
const appsContainer = document.getElementById('nexusApps');
const gamesGrid = document.getElementById('gamesGrid');
const emptyState = document.getElementById('emptyState');
const emptyText = document.getElementById('emptyText');
const btnRetry = document.getElementById('btnRetry');
const countBadge = document.getElementById('countBadge');
const inputPesquisa = document.getElementById('inputPesquisa');
const categoriaTitulo = document.getElementById('categoriaTitulo');
const categoriaResumo = document.getElementById('categoriaResumo');

// Detalhe do jogo
const detailModal = document.getElementById('detailModal');
const detailContent = document.getElementById('detailContent');
const btnModalClose = document.getElementById('btnModalClose');
const detailHeroImg = document.getElementById('detailHeroImg');
const detailLogoImg = document.getElementById('detailLogoImg');
const detailTitle = document.getElementById('detailTitle');
const badgeExe = document.getElementById('badgeExe');
const badgeSteam = document.getElementById('badgeSteam');
const txtDestination = document.getElementById('txtDestination');
const btnBrowseFolder = document.getElementById('btnBrowseFolder');
const folderHint = document.getElementById('folderHint');
const btnApplyFix = document.getElementById('btnApplyFix');
const btnApplyText = document.getElementById('btnApplyText');
const progressBar = document.getElementById('progressBar');
const progressLabel = document.getElementById('progressLabel');
const statusMessage = document.getElementById('statusMessage');
const detailDevNote = document.getElementById('detailDevNote');
const sectionIssues = document.getElementById('sectionIssues');
const detailErrorList = document.getElementById('detailErrorList');
const detailReqList = document.getElementById('detailReqList');
const infoAppid = document.getElementById('infoAppid');
const infoFixName = document.getElementById('infoFixName');

// Aviso do antivírus
const defenderModal = document.getElementById('defenderModal');
const btnDefenderConfirm = document.getElementById('btnDefenderConfirm');
const btnDefenderCancel = document.getElementById('btnDefenderCancel');

// ── AVISOS RÁPIDOS ───────────────────────────────────────────────────────────
function showToast(message, isError = false) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `bp-toast${isError ? ' is-error' : ''}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('is-saindo');
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ── CATÁLOGO ─────────────────────────────────────────────────────────────────
async function carregarCatalogo(forcar = false) {
  countBadge.textContent = '';
  categoriaResumo.textContent = 'A carregar o catálogo…';
  emptyState.hidden = true;
  btnRetry.hidden = true;
  mostrarEsqueleto();

  try {
    const url = `/api/nexus/catalog${forcar ? '?force=1' : ''}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    catalogData = await res.json();

    if (catalogData && catalogData.semLinks) {
      catalogData = null;
      pedirLink();
      return;
    }
    if (!catalogData || !catalogData.ok) {
      throw new Error(catalogData?.error || 'Erro ao obter dados');
    }
    document.body.classList.remove('sem-links');

    preencherContagens();
    selecionarCategoria(currentCategory);
  } catch (err) {
    catalogData = null;
    mostrarErroCatalogo(err);
  } finally {
    gamesGrid.setAttribute('aria-busy', 'false');
  }
}

function mostrarEsqueleto(quantidade = 14) {
  gamesGrid.setAttribute('aria-busy', 'true');
  gamesGrid.innerHTML = '';
  for (let i = 0; i < quantidade; i++) {
    const cartao = document.createElement('div');
    cartao.className = 'nexus-game-card is-skeleton';
    cartao.setAttribute('aria-hidden', 'true');
    cartao.innerHTML = '<span class="nexus-game-cover"></span><span class="nexus-game-title"></span>';
    gamesGrid.appendChild(cartao);
  }
}

function mostrarErroCatalogo(err) {
  gamesGrid.innerHTML = '';
  countBadge.textContent = '';
  categoriaResumo.textContent = '';
  emptyText.textContent = 'Não foi possível carregar o catálogo. Verifica a ligação à internet e tenta de novo.';
  btnRetry.hidden = false;
  emptyState.hidden = false;
  showToast(`Catálogo indisponível: ${err.message}`, true);
}

// ── LINKS DO CATÁLOGO ────────────────────────────────────────────────────────
// O Ludus não traz o link do catálogo: quem usa a página cola-o, e o backend
// experimenta-o antes de o guardar (em ~/.subludus/ghostpass_links.json).
const btnLinks = document.getElementById('btnLinks');
const painelLinks = document.getElementById('painelLinks');
const listaLinks = document.getElementById('listaLinks');
const formLink = document.getElementById('formLink');
const inputLink = document.getElementById('inputLink');
const btnGuardarLink = document.getElementById('btnGuardarLink');
const linksEstado = document.getElementById('linksEstado');
const linksErro = document.getElementById('linksErro');
let linksGuardados = [];

function mostrarPainelLinks(aberto) {
  painelLinks.hidden = !aberto;
  btnLinks.setAttribute('aria-expanded', aberto ? 'true' : 'false');
  if (aberto) {
    lerLinks();
    inputLink.focus();
  }
}

// Sem link nenhum a página não tem nada para mostrar além do sítio onde o pôr.
function pedirLink() {
  document.body.classList.add('sem-links');
  gamesGrid.innerHTML = '';
  gamesGrid.setAttribute('aria-busy', 'false');
  countBadge.textContent = '';
  categoriaTitulo.textContent = 'GhostPass';
  categoriaResumo.textContent = 'Paste a catalogue link to see the games.';
  mostrarArteDaCategoria('');
  mostrarPainelLinks(true);
}

async function lerLinks() {
  try {
    const res = await fetch('/api/nexus/links');
    const dados = await res.json();
    linksGuardados = Array.isArray(dados.links) ? dados.links : [];
  } catch (e) {
    linksGuardados = [];
  }
  desenharLinks();
}

function desenharLinks() {
  listaLinks.innerHTML = '';
  listaLinks.hidden = linksGuardados.length === 0;
  linksGuardados.forEach((url, i) => {
    const li = document.createElement('li');
    li.className = 'nexus-link-item';
    const texto = document.createElement('span');
    texto.className = 'nexus-link-url';
    texto.textContent = url;
    texto.title = url;
    const remover = document.createElement('button');
    remover.type = 'button';
    remover.className = 'nexus-link-remover';
    remover.setAttribute('aria-label', 'Remove this link');
    remover.title = 'Remove this link';
    remover.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    remover.addEventListener('click', () => {
      guardarLinks(linksGuardados.filter((_, j) => j !== i));
    });
    li.append(texto, remover);
    listaLinks.appendChild(li);
  });
}

async function guardarLinks(links) {
  linksErro.hidden = true;
  linksEstado.hidden = false;
  linksEstado.textContent = 'Checking the link…';
  btnGuardarLink.disabled = true;
  try {
    const res = await fetch('/api/nexus/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ links }),
    });
    const dados = await res.json();
    if (!dados.ok) throw new Error(dados.error || 'HTTP ' + res.status);
    linksGuardados = dados.links || [];
    desenharLinks();
    inputLink.value = '';
    linksEstado.hidden = true;
    if (linksGuardados.length) {
      document.body.classList.remove('sem-links');
      mostrarPainelLinks(false);
      showToast('Link saved. Loading the games…');
    }
    carregarCatalogo(true);
  } catch (err) {
    linksEstado.hidden = true;
    linksErro.textContent = err.message;
    linksErro.hidden = false;
  } finally {
    btnGuardarLink.disabled = false;
  }
}

formLink.addEventListener('submit', (e) => {
  e.preventDefault();
  const url = inputLink.value.trim();
  if (!url) { inputLink.focus(); return; }
  guardarLinks([...linksGuardados.filter(l => l !== url), url]);
});

btnLinks.addEventListener('click', () => {
  mostrarPainelLinks(painelLinks.hidden);
});

function preencherContagens() {
  appsContainer.querySelectorAll('.nexus-app').forEach(btn => {
    const categoria = catalogData.categorias.find(c => c.id === btn.dataset.app);
    const total = categoria ? (categoria.jogos || []).length : 0;
    const contador = btn.querySelector('.nexus-app-count');
    if (contador) contador.textContent = String(total);
    // Só aparecem as editoras que têm jogos no catálogo; uma editora nova no
    // nexus.json passa a aparecer sozinha.
    btn.hidden = total === 0;
  });
  // Se a editora escolhida ficou sem jogos, passa-se à primeira que tenha.
  const atual = appsContainer.querySelector(`[data-app="${currentCategory}"]`);
  if (!atual || atual.hidden) {
    const primeira = appsContainer.querySelector('.nexus-app:not([hidden])');
    if (primeira) currentCategory = primeira.dataset.app;
  }
}

// ── CATEGORIAS ───────────────────────────────────────────────────────────────
function selecionarCategoria(catId) {
  const btn = appsContainer.querySelector(`[data-app="${catId}"]`);
  if (!btn) return;
  currentCategory = catId;

  appsContainer.querySelectorAll('.nexus-app').forEach(b => {
    const ativo = b === btn;
    b.classList.toggle('is-active', ativo);
    b.setAttribute('aria-selected', ativo ? 'true' : 'false');
  });

  mostrarArteDaCategoria(btn.dataset.bg || '');
  atualizarCabecalho();
  renderizarJogos();
}

// O nome da editora em grande e, por baixo, o que há nela para ti.
function atualizarCabecalho() {
  const btn = appsContainer.querySelector(`[data-app="${currentCategory}"]`);
  categoriaTitulo.textContent = btn?.querySelector('.nexus-app-name')?.textContent || '';
  if (!catalogData || !catalogData.categorias) return;
  const cat = catalogData.categorias.find(c => c.id === currentCategory);
  const jogos = cat ? (cat.jogos || []) : [];
  const total = jogos.length;
  const instalados = jogos.filter(j => j.instalado_localmente).length;
  if (!total) {
    categoriaResumo.textContent = 'Ainda não há jogos nesta editora.';
    return;
  }
  let frase = total === 1 ? '1 jogo com GhostPass' : `${total} jogos com GhostPass`;
  if (instalados === 1) frase += ', 1 encontrado na tua biblioteca da Steam';
  else if (instalados > 1) frase += `, ${instalados} encontrados na tua biblioteca da Steam`;
  frase += '. Abre um que tenhas instalado para aplicar o fix.';
  categoriaResumo.textContent = frase;
}

// Só troca a imagem depois de carregada, para não piscar um fundo vazio.
// Se o utilizador mudar de categoria entretanto, a imagem antiga é ignorada.
function mostrarArteDaCategoria(url) {
  if (!url || bannerCategoria.dataset.url === url) return;
  const pedido = ++pedidoDeArte;
  const imagem = new Image();
  imagem.onload = () => {
    if (pedido !== pedidoDeArte) return;
    bannerCategoria.dataset.url = url;
    bannerCategoria.style.backgroundImage = `url('${url}')`;
    bannerCategoria.classList.remove('is-entering');
    void bannerCategoria.offsetWidth; // reinicia a animação
    bannerCategoria.classList.add('is-entering');
  };
  imagem.src = url;
}

// ── GRELHA DE JOGOS ──────────────────────────────────────────────────────────
function renderizarJogos() {
  if (!catalogData || !catalogData.categorias) return;

  const termo = (inputPesquisa.value || '').trim();
  const catObj = catalogData.categorias.find(c => c.id === currentCategory);
  if (!catObj) return;

  let jogos = catObj.jogos || [];
  if (termo) {
    const termoMinusculo = termo.toLowerCase();
    jogos = jogos.filter(j => j.name.toLowerCase().includes(termoMinusculo));
  }
  // Os que já estão instalados primeiro: são os que dá para aplicar já.
  jogos = jogos.slice().sort((a, b) => (b.instalado_localmente ? 1 : 0) - (a.instalado_localmente ? 1 : 0));

  // O total da editora já está na frase do cabeçalho; aqui só o da pesquisa.
  countBadge.textContent = termo ? `${jogos.length} ${jogos.length === 1 ? 'jogo' : 'jogos'}` : '';

  gamesGrid.innerHTML = '';
  btnRetry.hidden = true;
  if (jogos.length === 0) {
    const nomeCategoria = appsContainer.querySelector(`[data-app="${currentCategory}"] .nexus-app-name`)?.textContent || '';
    emptyText.textContent = termo
      ? `Nenhum jogo com "${termo}" em ${nomeCategoria}. Experimenta outra categoria.`
      : 'Ainda não há jogos nesta categoria.';
    emptyState.hidden = false;
    return;
  }
  emptyState.hidden = true;

  const fragmento = document.createDocumentFragment();
  jogos.forEach(jogo => fragmento.appendChild(criarCartaoDeJogo(jogo)));
  gamesGrid.appendChild(fragmento);
}

function criarCartaoDeJogo(jogo) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'nexus-game-card';
  card.dataset.appid = jogo.appid;

  const capa = document.createElement('span');
  capa.className = 'nexus-game-cover';

  const img = document.createElement('img');
  img.className = 'nexus-game-img';
  img.alt = ''; // o nome já está escrito por baixo da capa
  img.decoding = 'async';
  capa.appendChild(img);
  carregarCapa(img, capa, jogo);

  if (jogo.instalado_localmente) {
    const badge = document.createElement('span');
    badge.className = 'nexus-installed-badge';
    badge.textContent = 'Instalado';
    capa.appendChild(badge);
  }

  const titulo = document.createElement('span');
  titulo.className = 'nexus-game-title';
  titulo.textContent = jogo.name;

  card.append(capa, titulo);
  card.addEventListener('click', () => {
    cartaoQueAbriuDetalhe = card;
    abrirDetalhesJogo(jogo);
  });
  return card;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text || '';
  return div.innerHTML;
}

// A capa vertical por omissão (library_600x900 no CDN) não existe para todos
// os jogos: nos mais recentes a Steam guarda-a com nome em hash. O LudusImg,
// que o resto do Ludus já usa, tenta a miniatura local, o CDN, o proxy que
// resolve o nome real e a pesquisa por nome, por esta ordem.
function capaPadrao(appid) {
  return `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/library_600x900.jpg`;
}

function carregarCapa(img, capa, jogo) {
  const propria = jogo.cover && jogo.cover !== capaPadrao(jogo.appid) ? jogo.cover : null;
  const semCapa = () => {
    capa.classList.add('sem-capa');
    capa.dataset.nome = jogo.name || '';
  };
  if (!window.LudusImg || !/^\d+$/.test(String(jogo.appid))) {
    img.onerror = () => { img.onerror = null; img.removeAttribute('src'); semCapa(); };
    img.src = propria || capaPadrao(jogo.appid);
    return;
  }
  // Depois de o cartão entrar na página: a grelha monta-se num fragmento, e
  // até lá o isConnected é falso e o pedido seria logo dado como obsoleto.
  Promise.resolve().then(() => {
    window.LudusImg.apply(img, String(jogo.appid), {
      shape: 'portrait',
      name: jogo.name,
      first: propria || undefined,
      isCurrent: () => img.isConnected
    }).catch(() => { if (img.isConnected) semCapa(); });
  });
}

function formatarNomeGhostPass(nome, fallback = '') {
  const base = String(nome || fallback || 'GhostPass');
  // "bypass" vem escrito assim no catálogo externo (Project Lightning): não renomear.
  return base
    .replace(/[-_ ]*bypass/gi, ' - GhostPass')
    .replace(/bypass/gi, 'GhostPass');
}

// ── DETALHE DO JOGO ──────────────────────────────────────────────────────────
function carregarImagemDoDetalhe(img, url, aoCarregar, aoFalhar) {
  img.onload = aoCarregar;
  img.onerror = aoFalhar;
  img.src = url;
  // Uma imagem que já está em cache pode não voltar a disparar o onload.
  if (img.complete && img.naturalWidth > 0) aoCarregar();
}

function abrirDetalhesJogo(jogo) {
  currentGame = jogo;

  const heroPadrao = `https://cdn.akamai.steamstatic.com/steam/apps/${jogo.appid}/library_hero.jpg`;
  if (window.LudusImg && /^\d+$/.test(String(jogo.appid))) {
    // Mesmo caminho das capas: o hero por omissão também falta nos jogos
    // recentes, e o LudusImg sabe ir buscá-lo pelo proxy.
    detailHeroImg.hidden = true;
    detailHeroImg.removeAttribute('src');
    const doJogo = jogo;
    window.LudusImg.apply(detailHeroImg, String(jogo.appid), {
      shape: 'hero',
      name: jogo.name,
      first: jogo.hero && jogo.hero !== heroPadrao ? jogo.hero : undefined,
      isCurrent: () => currentGame === doJogo
    }).then(() => {
      if (currentGame === doJogo) detailHeroImg.hidden = false;
    }).catch(() => {});
  } else {
    detailHeroImg.hidden = false;
    carregarImagemDoDetalhe(
      detailHeroImg,
      jogo.hero || heroPadrao,
      () => { detailHeroImg.hidden = false; },
      () => { detailHeroImg.hidden = true; }
    );
  }

  // O logótipo do jogo substitui o nome escrito; sem logótipo, o nome aparece.
  detailLogoImg.classList.remove('is-loaded');
  detailContent.classList.remove('has-logo');
  carregarImagemDoDetalhe(
    detailLogoImg,
    jogo.logo || `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${jogo.appid}/logo.png`,
    () => {
      detailLogoImg.classList.add('is-loaded');
      detailContent.classList.add('has-logo');
    },
    () => {
      detailLogoImg.classList.remove('is-loaded');
      detailContent.classList.remove('has-logo');
    }
  );

  detailTitle.textContent = jogo.name;
  badgeExe.hidden = !jogo.launch_exe;
  badgeSteam.hidden = !jogo.launch_steam;
  detailDevNote.textContent = jogo.comentarios || 'Enjoy the game ♥';

  infoAppid.textContent = jogo.appid;
  infoFixName.textContent = formatarNomeGhostPass(jogo.nombre_fix, 'GhostPass');

  // Software necessário
  detailReqList.innerHTML = '';
  const progs = jogo.programas_necesarios || [];
  if (progs.length === 0) {
    detailReqList.innerHTML = '<li class="detail-req-item is-vazio">Não precisa de software adicional.</li>';
  } else {
    progs.forEach(prog => {
      const li = document.createElement('li');
      li.className = 'detail-req-item';
      const link = SOFTWARE_LINKS[prog];
      li.innerHTML = `
        <span>${escapeHtml(prog)}</span>
        ${link ? `<a class="detail-req-link" href="${link}" target="_blank" rel="noopener">Descarregar ${ICONE_LINK_EXTERNO}</a>` : ''}
      `;
      detailReqList.appendChild(li);
    });
  }

  // Problemas conhecidos
  detailErrorList.innerHTML = '';
  const erros = jogo.errores || [];
  sectionIssues.hidden = erros.length === 0;
  erros.forEach(errText => {
    const li = document.createElement('li');
    li.className = 'detail-error-item';
    li.textContent = errText;
    detailErrorList.appendChild(li);
  });

  // Pasta de instalação
  txtDestination.value = jogo.pasta_instalacao || '';
  if (jogo.pasta_instalacao) {
    definirDicaDaPasta('Pasta encontrada na tua biblioteca Steam.', true);
  } else {
    definirDicaDaPasta('Se o jogo estiver instalado pelo Steam, a pasta é preenchida sozinha.');
    detectarPastaInstalacao(jogo.appid);
  }

  resetarBotaoAplicar();
  detailModal.hidden = false;
  detailModal.style.setProperty('display', 'flex', 'important');
  detailModal.scrollTop = 0;
  btnModalClose.focus();
}

function fecharModal() {
  detailModal.hidden = true;
  detailModal.style.setProperty('display', 'none', 'important');
  currentGame = null;
  if (progressInterval) {
    clearInterval(progressInterval);
    progressInterval = null;
  }
  if (cartaoQueAbriuDetalhe) {
    cartaoQueAbriuDetalhe.focus();
    cartaoQueAbriuDetalhe = null;
  }
}

function abrirDefenderModal() {
  defenderModal.hidden = false;
  defenderModal.style.setProperty('display', 'flex', 'important');
  btnDefenderConfirm.focus();
}

function fecharDefenderModal() {
  defenderModal.hidden = true;
  defenderModal.style.setProperty('display', 'none', 'important');
}

function definirDicaDaPasta(texto, encontrada = false) {
  folderHint.textContent = texto;
  folderHint.classList.toggle('is-ok', encontrada);
}

async function detectarPastaInstalacao(appid) {
  try {
    const res = await fetch(`/api/nexus/detect-folder/${appid}`);
    const dados = await res.json();
    if (!currentGame || currentGame.appid !== appid) return;
    if (dados.ok && dados.encontrado && dados.pasta) {
      txtDestination.value = dados.pasta;
      definirDicaDaPasta('Pasta encontrada na tua biblioteca Steam.', true);
    } else {
      definirDicaDaPasta('Não encontrámos o jogo na biblioteca Steam. Usa "Escolher pasta" para indicar onde está instalado.');
    }
  } catch (_) {
    // Sem detecção automática o utilizador escolhe a pasta à mão.
  }
}

function resetarBotaoAplicar() {
  btnApplyFix.disabled = false;
  btnApplyFix.classList.remove('is-done');
  btnApplyText.textContent = 'Aplicar fix';
  progressBar.style.width = '0%';
  progressLabel.hidden = true;
  statusMessage.hidden = true;
  statusMessage.textContent = '';
  statusMessage.classList.remove('is-error');
}

// ── ESCOLHER PASTA ───────────────────────────────────────────────────────────
btnBrowseFolder.addEventListener('click', async () => {
  let pasta = '';
  // Dentro do Electron do Ludus usa o diálogo nativo
  if (window.electronAPI && typeof window.electronAPI.escolherPasta === 'function') {
    pasta = await window.electronAPI.escolherPasta(txtDestination.value || '');
  } else {
    pasta = prompt('Caminho completo da pasta do jogo:', txtDestination.value || 'C:\\Steam\\steamapps\\common\\...');
  }

  if (pasta) {
    txtDestination.value = pasta;
    definirDicaDaPasta('Pasta escolhida.', true);
  }
});

// ── APLICAR ──────────────────────────────────────────────────────────────────
btnApplyFix.addEventListener('click', () => {
  if (!currentGame) return;

  const destino = (txtDestination.value || '').trim();
  if (!destino) {
    showToast('Escolhe primeiro a pasta onde o jogo está instalado.', true);
    btnBrowseFolder.focus();
    return;
  }

  if (currentGame.exclusion) {
    abrirDefenderModal();
  } else {
    executarAplicacaoFix(currentGame.appid, destino);
  }
});

btnDefenderConfirm.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  fecharDefenderModal();
  if (currentGame) {
    executarAplicacaoFix(currentGame.appid, txtDestination.value.trim());
  }
});

btnDefenderCancel.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  fecharDefenderModal();
  btnApplyFix.focus();
});

defenderModal.addEventListener('click', (e) => {
  if (e.target === defenderModal) fecharDefenderModal();
});

async function executarAplicacaoFix(appid, destino) {
  btnApplyFix.disabled = true;
  btnApplyText.textContent = 'A iniciar…';
  progressBar.style.width = '5%';
  progressLabel.hidden = false;
  progressLabel.textContent = '5%';
  statusMessage.hidden = false;
  statusMessage.textContent = 'A comunicar com o servidor…';

  try {
    const res = await fetch('/api/nexus/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appid, destinationDir: destino }),
    });

    const dados = await res.json();
    if (!dados.ok) {
      throw new Error(dados.error || 'Erro ao iniciar');
    }

    iniciarAcompanhamento(appid);
  } catch (err) {
    btnApplyFix.disabled = false;
    btnApplyText.textContent = 'Tentar de novo';
    statusMessage.textContent = `Erro: ${err.message}`;
    statusMessage.classList.add('is-error');
    showToast(err.message, true);
  }
}

function iniciarAcompanhamento(appid) {
  if (progressInterval) clearInterval(progressInterval);
  btnApplyText.textContent = 'A aplicar…';

  progressInterval = setInterval(async () => {
    try {
      const res = await fetch(`/api/nexus/progress/${appid}`);
      const dados = await res.json();
      if (!dados.ok) return;

      const p = Math.max(5, Math.min(100, dados.percent || 0));
      progressBar.style.width = `${p}%`;
      progressLabel.textContent = `${p}%`;

      if (dados.mensagem) {
        statusMessage.textContent = dados.mensagem;
      }

      if (dados.status === 'done') {
        clearInterval(progressInterval);
        progressInterval = null;
        btnApplyFix.classList.add('is-done');
        btnApplyText.textContent = 'GhostPass aplicado';
        progressBar.style.width = '100%';
        progressLabel.textContent = '100%';
        showToast('GhostPass descarregado e aplicado.');
      } else if (dados.status === 'error') {
        clearInterval(progressInterval);
        progressInterval = null;
        btnApplyFix.disabled = false;
        btnApplyText.textContent = 'Tentar de novo';
        statusMessage.textContent = `Erro: ${dados.erro || dados.mensagem || 'Falha ao aplicar o GhostPass'}`;
        statusMessage.classList.add('is-error');
        showToast(dados.erro || 'Falha ao aplicar o GhostPass', true);
      }
    } catch (_) {
      // Um pedido falhado não pára o acompanhamento; o seguinte tenta de novo.
    }
  }, 1000);
}

// ── EVENTOS ──────────────────────────────────────────────────────────────────
appsContainer.addEventListener('click', (e) => {
  const btn = e.target.closest('.nexus-app');
  if (btn && btn.dataset.app) {
    selecionarCategoria(btn.dataset.app);
  }
});

// Setas esquerda/direita mudam de separador, como em qualquer lista de separadores.
appsContainer.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const separadores = Array.from(appsContainer.querySelectorAll('.nexus-app:not([hidden])'));
  const atual = separadores.indexOf(document.activeElement);
  if (atual < 0) return;
  e.preventDefault();
  const passo = e.key === 'ArrowRight' ? 1 : -1;
  const proximo = separadores[(atual + passo + separadores.length) % separadores.length];
  proximo.focus();
  selecionarCategoria(proximo.dataset.app);
});

inputPesquisa.addEventListener('input', () => {
  renderizarJogos();
});

btnRetry.addEventListener('click', () => {
  carregarCatalogo(true);
});

btnModalClose.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  fecharModal();
});

detailModal.addEventListener('click', (e) => {
  if (e.target === detailModal) fecharModal();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!defenderModal.hidden) {
      fecharDefenderModal();
    } else if (!detailModal.hidden) {
      fecharModal();
    }
  }
});

document.addEventListener('DOMContentLoaded', () => {
  detailModal.hidden = true;
  detailModal.style.setProperty('display', 'none', 'important');
  fecharDefenderModal();
  selecionarCategoria(currentCategory);
  carregarCatalogo();
});
