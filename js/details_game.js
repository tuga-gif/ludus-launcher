const BASE='';
const IMG_OVERRIDES={
  '3768760':{logo:'https://cdn2.steamgriddb.com/logo_thumb/7a4a50254de9c6e4608eaa5cb1d67486.png'},
  '3357650':{logo:'https://cdn2.steamgriddb.com/logo_thumb/acab5b3a1722a9a955a020f1a1f4a02a.png'},
  '3764200':{logo:'https://cdn2.steamgriddb.com/logo_thumb/53a11d75450cf0702317348a49b16aad.png'},
  '4121170':{bgPosition:'center 30%'},
};
function _getImgOverride(appId){return IMG_OVERRIDES[String(appId)]||null;}

let _gameId=null,_gameData=null,_infoData=null,_versions=[],_allVersions=[],_galleryImgs=[],_galleryIdx=0,_sobreIdx=0,_sidebarGalleryIdx=0,_sobreTrailer='';
let _sourcesData=[],_dlState={},_dlPollTimer=null,_dlPollInterval=2000,_dlInFlight=false;
let _dlSizeText='',_reviewPct=null;
let _dlDir='',_steamUrl='',_drawerOpen=false;
let _inLibrary=false,_libraryBusy=false;

// A plica também: sem ela, um valor colocado num atributo delimitado por
// plicas - como o onclick="f('AQUI')" - podia fechar o atributo e sair.
function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function humanizeId(id){
  if(!id) return '';
  return String(id).replace(/^(ACH|ACHIEVEMENT|ACHIEVE|STAT)[_\-]*/i,'')
    .replace(/[_\-]+/g,' ').trim().replace(/\s+/g,' ')
    .toLowerCase().replace(/\b\w/g,function(c){return c.toUpperCase();});
}

const _coverFallbacks=[
  // A miniatura local primeiro. `rápido=1` faz o servidor responder com o que
  // já tem ou desistir na hora, portanto isto nunca custa tempo: ou a capa
  // aparece em milissegundos, ou sai da frente e a cadeia segue. Vem a 21 KB
  // em vez dos 92 KB do original, e a loja já a deixou aquecida.
  id=>`/api/capa/${id}?forma=portrait&rapido=1`,
  id=>`/api/cover-search/${id}`,
  id=>`/api/img?appid=${id}&type=library_600x900`,
  id=>`/api/img?appid=${id}&type=header`,
  id=>`/api/img?appid=${id}&type=capsule_616x353`,
  id=>`/api/img?appid=${id}&type=capsule_231x87`,
];
const _coverFallbackIdx={};
function coverFallback(img){
  const id=window._gameId;if(!id)return;
  const idx=(_coverFallbackIdx[id]||0)+1;_coverFallbackIdx[id]=idx;
  if(idx<_coverFallbacks.length){img.onerror=()=>coverFallback(img);img.src=_coverFallbacks[idx](id);}
  else{img.onerror=null;const name=document.getElementById('hero-title')?.textContent||'';const letter=name?name[0].toUpperCase():(id?String(id).slice(-1):'?');const colors=['#6e40c9','#3a86ff','#e63946','#f4a261','#2a9d8f','#e76f51','#457b9d','#8338ec'];const bg=colors[(parseInt(id)||0)%colors.length];const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450"><rect width="300" height="450" fill="#111"/><rect width="300" height="450" fill="${bg}" opacity="0.18"/><text x="150" y="240" font-family="system-ui,sans-serif" font-size="96" font-weight="700" fill="${bg}" opacity="0.9" text-anchor="middle" dominant-baseline="middle">${letter}</text></svg>`;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);}
}

async function api(path,opts={}){
  const r=await fetch(BASE+path,{...opts,headers:{'Content-Type':'application/json',...(opts.headers||{})}});
  if(!r.ok){
    // O backend responde 400/403/409 com {"error": "..."} em português. Sem ler
    // o corpo, "Não há espaço suficiente — faltam cerca de 12,3 GB" chegava ao
    // utilizador como "HTTP 400".
    let mensagem='HTTP '+r.status;
    try{const corpo=await r.json();if(corpo&&corpo.error)mensagem=corpo.error;}catch(e){}
    const erro=new Error(mensagem);erro.status=r.status;throw erro;
  }
  return r.json();
}
function fmtBytes(b){if(!b)return '';if(b>=1e9)return(b/1e9).toFixed(2)+' GB';if(b>=1e6)return(b/1e6).toFixed(1)+' MB';return(b/1024).toFixed(0)+' KB';}
function fmtSpeed(bps){if(bps===null||bps===undefined||bps===''||bps===0)return '';const n=Number(bps);if(isNaN(n)||n<=0)return '';if(n>=1e6)return(n/1e6).toFixed(1)+' MB/s';if(n>=1e3)return(n/1024).toFixed(0)+' KB/s';return n+' B/s';}
function getSpeed(dl){if(dl.speedStr&&dl.speedStr.trim())return dl.speedStr.trim();if(dl.speed&&typeof dl.speed==='string'&&dl.speed.trim())return dl.speed.trim();return fmtSpeed(dl.speedBps??dl.speed);}
function fmtVerDate(val){if(!val)return '';const d=new Date(String(val).trim());if(isNaN(d.getTime())||d.getFullYear()<1995)return '';return d.toLocaleDateString('pt-PT',{day:'2-digit',month:'2-digit',year:'numeric'});}
function fmtSize(val){if(val===null||val===undefined||val==='')return '';if(typeof val==='number'&&isFinite(val)&&val>0)return fmtBytes(val);const str=String(val).trim();if(/^[\d.,]+\s*(B|KB|MB|GB|TB)$/i.test(str))return str;const num=Number(str.replace(',','.'));if(!isNaN(num)&&num>0)return fmtBytes(num);return '';}

async function init(){
  const params=new URLSearchParams(location.search);
  _gameId=params.get('id');window._gameId=_gameId;
  if(!_gameId){
    // Trocava o `document.body.innerHTML` e levava com ele tudo o que o
    // servidor injecta no fim do <body> -- a barra de janela incluida. Neste
    // ecra ficava-se sem forma de fechar nem de arrastar a janela, porque ela
    // nao tem moldura. Escreve-se no contentor da pagina, como o
    // manifest_details.js ja fazia.
    const _onde=document.getElementById('page-wrap')||document.body;
    _onde.innerHTML='<div style="padding:60px;color:var(--red)">No game specified.</div>';
    return;
  }
  if(typeof window.achWidgetInit==='function'){

    window.achWidgetInit({ ignoreSteamId: _gameId });
  }
  let gameRes=null,sourcesRes=null;
  // O /info nao depende do /api/game: arranca ja, em paralelo, em vez de
  // esperar que a ficha principal chegue. No backend os dois partilham a
  // mesma ida a Steam.
  const infoPedido=api('/api/game/'+_gameId+'/info');
  infoPedido.catch(()=>{});
  // As fontes também não dependem da ficha: o servidor tira o nome do jogo do
  // catálogo pelo AppID. A pesquisa esperava pela ficha (perto de um segundo
  // na primeira visita, por ir à Steam) para só depois começar.
  const fontesPedido=api('/api/sources/custom').catch(()=>[]);
  _versoesCedo=fontesPedido.then(fontes=>{
    const ids=(Array.isArray(fontes)?fontes:[]).filter(s=>s.active).map(s=>s.id);
    if(!ids.length)return null;
    return api('/api/search-versions',{method:'POST',body:JSON.stringify({gameName:'',steamId:_gameId,activeSources:ids})});
  }).catch(()=>null);
  try{
    [gameRes,sourcesRes]=await Promise.all([api('/api/game/'+_gameId),fontesPedido]);
  }catch(e){
    try{
      const [detRes,srcRes]=await Promise.all([api('/api/game/'+_gameId+'/details'),fontesPedido]);
      gameRes={id:_gameId,name:detRes.name||('Jogo '+_gameId),cover_url:'/api/capa/'+_gameId+'?forma=portrait&rapido=1',header_image:'/api/img?appid='+_gameId+'&type=header',hero_url:detRes.background_url||detRes.hero_url||'',background_url:detRes.background_url||detRes.hero_url||'',steam_url:'https://store.steampowered.com/app/'+_gameId+'/',description:detRes.description||'',developers:detRes.developers||[],publishers:detRes.publishers||[],genres:detRes.genres||[],release_date:detRes.release_date||'',metacritic:detRes.metacritic_score||null,price:null};
      sourcesRes=srcRes;
    }catch(e2){
      gameRes={id:_gameId,name:'Jogo '+_gameId,cover_url:'/api/capa/'+_gameId+'?forma=portrait&rapido=1',header_image:'/api/img?appid='+_gameId+'&type=header',steam_url:'https://store.steampowered.com/app/'+_gameId+'/',developers:[],publishers:[],genres:[]};
      sourcesRes=[];
    }
  }
  _gameData=gameRes;
  _sourcesData=Array.isArray(sourcesRes)?sourcesRes:[];
  checkLibraryStatus();
  carregarUltimaFonteDoServidor();

  if(typeof window.svInit==='function'){
    try{ window.svInit(String(_gameId), _gameData.name||''); }catch(e){}
  }
  renderGame(_gameData);
  startDlPolling();
  mostrarSeHaManifest();
  // Vindo do "Download" da loja, a gaveta de downloads abre logo: a pessoa
  // queria transferir, não ler a página. O parâmetro sai do endereço para um
  // recarregar não a abrir outra vez.
  if(params.get('transferir')==='1'){
    if(!_drawerOpen) toggleDrawer();
    params.delete('transferir');
    try{history.replaceState(null,'',location.pathname+'?'+params.toString());}catch(e){}
  }
  await Promise.all([loadGameVersions(),loadGameInfo(infoPedido)]);
}

// O contador do botão Download só conta as fontes. Um jogo com 0 fontes mas
// com manifest parecia não se poder obter de maneira nenhuma; esta etiqueta
// diz que o manifest existe. A rota só pergunta aos repositórios (sem
// descarregar nada) e guarda a resposta durante horas.
async function mostrarSeHaManifest(){
  const badge=document.getElementById('dl-manifest-badge');
  if(!badge||!_gameId)return;
  let d=null;
  try{d=await api('/api/manifest/availability/'+encodeURIComponent(String(_gameId)));}catch(e){return;}
  const estado=d&&d.state;
  if(estado==='disponivel'||estado==='so_chaves'){
    badge.style.display='';
    badge.classList.toggle('parcial',estado==='so_chaves');
    badge.title=estado==='so_chaves'?'Partial manifest only.':'Manifest available (Steam Tools).';
  }else{
    badge.style.display='none';
  }
}

// A data de lançamento deixa o servidor recusar um repack de outro ano com o
// mesmo nome ("Call of Duty 4: Modern Warfare (2007)" num jogo de 2026).
function _pedidoDeVersoes(activeIds){
  return JSON.stringify({gameName:_gameData.name,steamId:_gameData.id,releaseDate:_gameData.release_date||'',activeSources:activeIds});
}

let _versoesCedo=null;

// Um espelho parado responde como os outros, só que sem os jogos novos. Sem
// este aviso, um jogo de outubro com zero resultados parecia falha do Ludus
// quando era o ficheiro da fonte que tinha parado em julho.
function avisarFontesParadas(){
  const nota=document.getElementById('dl-stale-note');
  if(!nota)return;
  const paradas=_sourcesData.filter(s=>s.active&&s.stale&&s.lastEntry);
  if(!paradas.length){nota.style.display='none';return;}
  const maisAntiga=paradas.map(s=>s.lastEntry).sort()[0].split('-').reverse().join('/');
  const nomes=paradas.slice(0,4).map(s=>s.name||s.id).join(', ')+(paradas.length>4?'…':'');
  nota.textContent=(paradas.length===1?'A fonte '+nomes+' não recebe':'As fontes '+nomes+' não recebem')
    +' entradas novas desde '+maisAntiga+'. Os lançamentos posteriores só aparecem em fontes atualizadas.';
  nota.style.display='';
}

async function loadGameVersions(){
  avisarFontesParadas();
  const activeIds=_sourcesData.filter(s=>s.active).map(s=>s.id);
  if(activeIds.length){
    try{
      // A pesquisa que começou ao abrir a página, se trouxe resposta; senão
      // (jogo fora do catálogo, sem nome no servidor) pede-se agora com o nome.
      const cedo=_versoesCedo?await _versoesCedo:null;
      const d=(cedo&&!cedo.error)?cedo:await api('/api/search-versions',{method:'POST',body:_pedidoDeVersoes(activeIds)});
      if(d.error)throw new Error(d.error);
      const vers=d.versions||[];_versions=vers;_allVersions=[...vers];
      if(vers.length)renderDownloadSources(vers);
      if(d.loading&&d.loading.length)retryVersions(1,d.loading);
      else if(!vers.length){document.getElementById('dl-loading').style.display='none';document.getElementById('dl-empty').style.display='';}
    }catch(e){const loading=document.getElementById('dl-loading');loading.style.display='';loading.textContent='Não foi possível pesquisar as fontes. Usa Atualizar fontes para tentar novamente.';}
  }else{document.getElementById('dl-loading').style.display='none';document.getElementById('dl-empty').style.display='';}
}

async function loadGameInfo(infoPedido){
  try{
    const infoRes=await (infoPedido||api('/api/game/'+_gameId+'/info'));
    _infoData=infoRes;renderInfo(_infoData);
    if(!(infoRes.short_description&&infoRes.short_description.trim())&&!(infoRes.detailed_description&&infoRes.detailed_description.trim())){
      try{
        const detRes=await api('/api/game/'+_gameId+'/details');
        if(detRes.description&&detRes.description.trim()){
          _infoData={..._infoData,short_description:detRes.description,detailed_description:detRes.description};
          renderInfo(_infoData);
        }
      }catch(e3){}
    }
  }catch(e){
    try{
      const detRes=await api('/api/game/'+_gameId+'/details');
      renderInfo({trailer:detRes.trailer||'',trailer_thumb:detRes.trailer_thumb||'',screenshots:detRes.screenshots||[],steam_tags:[],pc_requirements:detRes.pc_requirements||{},achievements:{},short_description:detRes.description||_gameData.description||'',detailed_description:detRes.description||_gameData.description||'',recommendations:[],total_positive:null,total_negative:null,review_score_desc:null});
    }catch(e2){}
  }
}

function _updateHeroMeta(){
  const g=_gameData||{};
  const genreEl=document.getElementById('hero-genre');
  if(genreEl){const gg=(g.genres||[]).slice(0,3).join(' · ');if(gg){genreEl.textContent=gg;genreEl.style.display='';}else genreEl.style.display='none';}
  const metaEl=document.getElementById('hero-meta');
  if(metaEl){
    const parts=[];
    const dev=(g.developers&&g.developers[0])||g.developer;
    if(dev)parts.push('<span class="hero-pill">'+esc(String(dev))+'</span>');
    if(g.release_date)parts.push('<span class="hero-pill">'+esc(String(g.release_date))+'</span>');
    let html=parts.join('');
    // O número fica à parte do texto, para a frase se traduzir inteira.
    if(_fontesComOJogo){html+='<span class="hero-pill src-live"><b translate="no">'+esc(String(_fontesComOJogo))+'</b> <span>'+(_fontesComOJogo===1?'source has this game':'sources have this game')+'</span></span>';}
    metaEl.innerHTML=html;
    metaEl.style.display=html?'flex':'none';
  }
}

function _setAccent(h,s,l){
  const r=document.documentElement.style;
  const H=Math.round(h), S=Math.round(s), L=Math.round(l);
  r.setProperty('--game-accent',      `hsl(${H}, ${S}%, ${L}%)`);
  r.setProperty('--game-accent-2',    `hsl(${H}, ${S}%, ${Math.min(L+12,80)}%)`);
  r.setProperty('--game-accent-soft', `hsla(${H}, ${S}%, ${L}%, 0.14)`);
  r.setProperty('--game-accent-line', `hsla(${H}, ${S}%, ${L}%, 0.34)`);
  r.setProperty('--game-accent-glow', `hsla(${H}, ${S}%, ${L}%, 0.5)`);
}

function _accentFromId(id){
  let h=2166136261; const s=String(id||'?');
  for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
  _setAccent((h>>>0)%360, 68, 62);
}

function _rgbToHsl(r,g,b){
  r/=255;g/=255;b/=255;
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;
  let h=0;const l=(mx+mn)/2;const s=d===0?0:d/(1-Math.abs(2*l-1));
  if(d!==0){
    if(mx===r)h=((g-b)/d)%6;
    else if(mx===g)h=(b-r)/d+2;
    else h=(r-g)/d+4;
    h*=60;if(h<0)h+=360;
  }
  return [h,s*100,l*100];
}

function _accentFromImage(img){
  try{
    const w=20,hh=20;
    const c=document.createElement('canvas');c.width=w;c.height=hh;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0,w,hh);
    const d=ctx.getImageData(0,0,w,hh).data;
    let best=null,bestScore=-1;
    for(let i=0;i<d.length;i+=4){
      const r=d[i],g=d[i+1],b=d[i+2],a=d[i+3];
      if(a<128)continue;
      const mx=Math.max(r,g,b),mn=Math.min(r,g,b);
      const sat=mx-mn,lum=(mx+mn)/2;
      const score=sat*(1-Math.abs(lum-150)/210);
      if(score>bestScore){bestScore=score;best=[r,g,b];}
    }
    if(best&&bestScore>18){
      let [h,s,l]=_rgbToHsl(best[0],best[1],best[2]);
      s=Math.max(52,Math.min(90,s));
      l=Math.max(56,Math.min(68,l));
      _setAccent(h,s,l);
    }
  }catch(e){}
}

// A barra de cima acompanha o scroll (CSS); aqui so se diz quando ja se
// desceu, para ela encolher e ganhar fundo.
(function(){
  let pedido=0;
  function marcar(){
    pedido=0;
    const nav=document.getElementById('top-nav');
    if(nav)nav.classList.toggle('rolou',window.scrollY>24);
  }
  window.addEventListener('scroll',()=>{if(!pedido)pedido=requestAnimationFrame(marcar);},{passive:true});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',marcar);else marcar();
})();

function renderGame(g){
  document.title=(g.name||'Game')+' — Ludus';
  _accentFromId(window._gameId);
  document.getElementById('hero-title').textContent=g.name||'—';
  _updateHeroMeta();
  renderHeroLogo(window._gameId);
  renderDetailsWidget();
  renderActionStats();
  const bg=document.getElementById('hero-bg');
  const bgBlur=document.getElementById('hero-bg-blur');
  (function loadHeroBg(){
    const _ov=_getImgOverride(_gameId);
    const id=_gameId;
    const pos=(_ov&&_ov.bgPosition)||'center center';

    function setSharp(url,position){

      bg.style.backgroundSize='cover';
      bg.style.backgroundImage=`url('${url}')`;
      bg.style.backgroundPosition=position;
      bgBlur.style.opacity='0';
    }
    function setWithBlurBackdrop(url,position){

      bg.style.backgroundSize='contain';
      bg.style.backgroundImage=`url('${url}')`;
      bg.style.backgroundPosition=position;
      bgBlur.style.backgroundImage=`url('${url}')`;
      bgBlur.style.opacity='0.9';
    }

    if(_ov&&_ov.header){
      const img=new Image();
      img.onload=()=>{setSharp(_ov.header,pos);_accentFromImage(img);};
      img.onerror=()=>loadFromApi();
      img.src=_ov.header;
      return;
    }
    loadFromApi();

    function loadFromApi(){
      const bgHint=encodeURIComponent((g.background_url||g.hero_url||g.header_image||'').split('?')[0]);
      const apiUrl=`/api/hero-img?appid=${id}${bgHint?'&bg='+bgHint:''}`;
      // O /api/hero-img procura a melhor imagem e num jogo novo leva uns
      // segundos. Ate la mostra-se a capa horizontal, desfocada, em vez de um
      // hero vazio; o setSharp tira-o quando a imagem boa chega.
      const provisorio=g.header_image||'';
      if(provisorio&&!bg.style.backgroundImage){
        bgBlur.style.backgroundImage=`url('${provisorio}')`;
        bgBlur.style.opacity='0.9';
      }
      const img=new Image();
      img.onload=()=>{setSharp(apiUrl,pos);_accentFromImage(img);};
      img.onerror=()=>{

        const fb=`/api/img?appid=${id}&type=header`;
        const img2=new Image();
        img2.onload=()=>{setWithBlurBackdrop(fb,pos);_accentFromImage(img2);};
        img2.onerror=()=>{

          const fb2=`/api/img?appid=${id}&type=capsule_616x353`;
          const img3=new Image();
          img3.onload=()=>{setWithBlurBackdrop(fb2,pos);_accentFromImage(img3);};
          img3.src=fb2;
        };
        img2.src=fb;
      };
      img.src=apiUrl;
    }
  })();
  _steamUrl=g.steam_url||`https://store.steampowered.com/app/${_gameId}`;
  if(g.metacritic!=null){
    const ms=document.getElementById('metacritic-score');
    if(ms){const score=Number(g.metacritic);const col=score>=75?'#6cc04a':score>=50?'#fc3':score>0?'#f83':'#888';ms.style.display='';ms.querySelector('.mc-score').textContent=score>0?score:'N/A';ms.querySelector('.mc-score').style.background=col;}
  }
}

// A descrição da Steam vem em HTML, com títulos, listas e imagens. Antes
// ficava-se só com o texto, e os títulos colavam-se ao parágrafo seguinte
// ("…EditionELDEN RING…"). Aqui marcam-se os blocos antes de tirar o HTML e
// reconstrói-se com elementos novos e `textContent`: do HTML original não
// passa nenhuma etiqueta nem atributo. As imagens só se a morada for da Steam.
const _IMG_DA_STEAM=/^https:\/\/[a-z0-9.-]*steamstatic\.com\/[^\s"'<>]+$/i;
function descricaoRica(html,soTexto){
  let s=String(html||'').slice(0,60000);
  s=s.replace(/<img[^>]*?src=["']([^"']+)["'][^>]*>/gi,(m,u)=>'\n\n\u0002'+u+'\n\n');
  s=s.replace(/<h[1-6][^>]*>/gi,'\n\n\u0001').replace(/<\/h[1-6]>/gi,'\n\n');
  s=s.replace(/<li[^>]*>/gi,'\n\n\u0003').replace(/<br\s*\/?>/gi,'\n').replace(/<\/(p|div|ul|ol|li)>/gi,'\n\n');
  const texto=soTexto(s);
  const frag=document.createDocumentFragment();
  let lista=null,imagens=0,caracteres=0;
  texto.split(/\n\s*\n/).forEach(bloco=>{
    const b=bloco.replace(/^[ \t]+|[ \t]+$/g,'').replace(/^\n+|\n+$/g,'');
    if(!b||caracteres>6000)return;
    const marca=b[0];
    if(marca==='\u0002'){
      lista=null;
      const u=b.slice(1).trim();
      if(_IMG_DA_STEAM.test(u)&&imagens<6){
        const img=document.createElement('img');
        img.className='desc-img';img.alt='';img.loading='lazy';img.decoding='async';
        img.referrerPolicy='no-referrer';img.src=u;img.onerror=()=>img.remove();
        frag.appendChild(img);imagens++;
      }
      return;
    }
    if(marca==='\u0001'){
      lista=null;
      const h=document.createElement('h4');h.className='desc-h';h.textContent=b.slice(1).trim();
      if(h.textContent)frag.appendChild(h);
      return;
    }
    if(marca==='\u0003'){
      if(!lista){lista=document.createElement('ul');lista.className='desc-lista';frag.appendChild(lista);}
      const li=document.createElement('li');li.textContent=b.slice(1).trim();
      if(li.textContent){lista.appendChild(li);caracteres+=li.textContent.length;}
      return;
    }
    lista=null;
    const p=document.createElement('p');p.className='desc-p';p.textContent=b.replace(/[\u0001\u0002\u0003]/g,'');
    caracteres+=p.textContent.length;
    frag.appendChild(p);
  });
  return frag;
}

let _extra={};
function _linhaInfo(rotulo,valor,opcoes){
  if(valor==null||valor===''||(Array.isArray(valor)&&!valor.length))return '';
  const o=opcoes||{};
  const titulo=o.title?` title="${esc(o.title)}"`:'';
  const conteudo=o.html?valor:esc(Array.isArray(valor)?valor.join(', '):String(valor));
  return `<div class="info-row"><span class="info-label">${esc(rotulo)}</span><span class="info-value${o.classe?' '+o.classe:''}"${titulo}>${conteudo}</span></div>`;
}
function _horasTxt(h){return h>=10?Math.round(h)+' h':String(h).replace('.',',')+' h';}
function _donosTxt(s){
  // "20,000,000 .. 50,000,000" → "20 – 50 milhões"
  const n=String(s||'').split('..').map(x=>parseInt(x.replace(/[^\d]/g,''),10)).filter(x=>!isNaN(x));
  if(n.length!==2||!n[1])return '';
  const f=v=>v>=1e6?{v:v/1e6,u:'milhões'}:v>=1e3?{v:v/1e3,u:'mil'}:{v:v,u:''};
  const a=f(n[0]),b=f(n[1]);
  const num=x=>String(Math.round(x*10)/10).replace('.',',');
  return (a.u===b.u?num(a.v)+' – '+num(b.v)+' '+b.u:num(a.v)+' '+a.u+' – '+num(b.v)+' '+b.u).trim();
}
function renderDetailsWidget(){
  const g=_gameData;if(!g)return;
  const w=document.getElementById('quick-info-widget');if(!w)return;
  const x={...g.compatibility,..._extra};
  let html='';
  // As fontes que têm ESTE jogo, o mesmo número do botão Download. Antes
  // contava as fontes ligadas, e a página dizia "1" em cima e "5" aqui.
  if(_fontesComOJogo!=null)html+=_linhaInfo('Sources with this game',_fontesComOJogo?String(_fontesComOJogo):'None',{classe:_fontesComOJogo?'green':''});
  html+=_linhaInfo('Lançamento',g.release_date);
  html+=_linhaInfo('Produtora',g.developer||(g.developers||[]).slice(0,2));
  const editora=g.publisher||(g.publishers||[]).slice(0,2).join(', ');
  const produtora=g.developer||(g.developers||[]).slice(0,2).join(', ');
  if(editora&&editora!==produtora)html+=_linhaInfo('Editora',editora);
  html+=_linhaInfo('Géneros',(g.genres||[]).slice(0,3));
  html+=_linhaInfo('Plataformas',x.platforms);
  const comando=x.controller==='full'?'Suporte total':x.controller==='partial'?'Suporte parcial':'Não indicado';
  html+=_linhaInfo('Comando',comando,{classe:x.controller?'green':''});
  if(Array.isArray(x.languages)&&x.languages.length){
    const pt=x.portuguese||{};
    const resumo=pt.audio?'Português com voz':pt.text?'Inclui português':'Ver idiomas';
    const aberto=w.querySelector?.('.game-languages')?.open;
    const linhas=x.languages.map(l=>`<li><span>${esc(l.name)}</span>${l.audio?'<small>Voz</small>':''}</li>`).join('');
    html+=`<details class="game-languages"${aberto?' open':''}><summary>Idiomas (${x.languages.length}) <span>${resumo}</span></summary><ul>${linhas}</ul></details>`;
  }else html+=_linhaInfo('Idiomas','Não indicados');
  if(x.age)html+=_linhaInfo('Idade',`<span class="pegi">${esc(String(x.age))}+</span>`,{html:true});
  html+=_linhaInfo('Espaço em disco',x.storage||_dlSizeText);
  if(x.playtime_avg)html+=_linhaInfo('Tempo médio de jogo',_horasTxt(x.playtime_avg)+(x.playtime_median?' · mediana '+_horasTxt(x.playtime_median):''));
  html+=_linhaInfo('Jogadores',_donosTxt(x.owners));
  const conquistas=_infoData&&_infoData.achievements&&_infoData.achievements.total;
  if(conquistas)html+=_linhaInfo('Conquistas',String(conquistas));
  if(x.dlc_count)html+=_linhaInfo('DLCs',String(x.dlc_count));
  w.innerHTML=html;
  const site=document.getElementById('site-btn-side');
  if(site){
    if(x.website&&/^https?:\/\//.test(x.website)){site.style.display='';site.onclick=()=>window.open(x.website,'_blank');}
    else site.style.display='none';
  }
}

function statItem(label,value,color,small){
  return`<div class="stat-item"><span class="stat-label">${esc(label)}</span><span class="stat-value"${(color||small)?` style="${color?'color:'+color+';':''}${small?'font-size:16px;':''}"`:''}>${value}</span></div>`;
}
function renderActionStats(){
  const bar=document.getElementById('action-stats');if(!bar||!_gameData)return;
  const g=_gameData;const items=[];
  const x=_extra||{};
  if(_dlSizeText||x.storage)items.push(statItem('Tamanho',esc(_dlSizeText||x.storage)));
  if(g.metacritic){const mc=Number(g.metacritic);const col=mc>=75?'#7ec97a':mc>=50?'#e0b341':'#e07a5a';items.push(statItem('Metacritic',esc(String(g.metacritic)),col));}
  if(_reviewPct!=null)items.push(statItem('Avaliações',_reviewPct+'%','var(--accent-blue)'));
  if(x.playtime_avg)items.push(statItem('Tempo médio',esc(_horasTxt(x.playtime_avg))));
  if(items.length<3&&g.release_date)items.push(statItem('Release',esc(g.release_date),'',true));
  if(items.length<3&&(g.developer||(g.developers&&g.developers[0])))items.push(statItem('Programador',esc(((g.developer||g.developers[0])||'').slice(0,20)),'',true));
  bar.innerHTML=items.join('<div class="stat-sep"></div>');
}

// A loja mostra os últimos jogos que se espreitaram («Recently viewed»).
function lembrarVisto(){
  try{
    const antes=JSON.parse(localStorage.getItem('ludus_vistos')||'[]');
    localStorage.setItem('ludus_vistos',JSON.stringify([String(_gameId),...(Array.isArray(antes)?antes:[]).filter(x=>String(x)!==String(_gameId))].slice(0,14)));
  }catch(_){}
}

async function checkLibraryStatus(){
  if(!_gameId)return;
  lembrarVisto();
  try{
    const [d,e]=await Promise.all([api('/api/biblioteca/status/'+_gameId),
      api('/api/games/installed-state',{method:'POST',body:JSON.stringify({ids:[String(_gameId)]})}).catch(()=>null)]);
    _inLibrary=!!d.in_library;
    const aqui=(e&&e.states&&e.states[String(_gameId)])||{};
    _instalado=!!(d.game&&d.game.installed)||!!aqui.installed;
    _pastaDoJogo=aqui.dir||(d.game&&d.game.installDir)||'';
  }catch(e){_inLibrary=false;_instalado=false;}
  _bibliotecaLida=true;
  renderLibraryButton();
}

// Uma frase que diz onde o jogo está: teu ou não, instalado ou não, e quantas
// fontes o têm. Antes isto estava espalhado por três sítios da página.
let _pastaDoJogo='';
let _instalado=false,_fontesComOJogo=null,_bibliotecaLida=false;
function renderEstadoDoJogo(){
  const el=document.getElementById('estado-jogo');if(!el||!_bibliotecaLida)return;
  const titulo=document.getElementById('estado-titulo'),detalhe=document.getElementById('estado-detalhe');
  let tipo,t,d;
  if(_instalado){tipo='pronto';t='Installed';d='Ready to play on this PC.';}
  else if(_inLibrary){tipo='teu';t='In your library';d='Not installed yet. Use Download to get it.';}
  else{tipo='novo';t='Not in your library';d='Download it, or add it to your library to keep track of it.';}
  if(_fontesComOJogo===0&&!_instalado){tipo=_inLibrary?'teu':'sem';d='No source has this game yet. Try Refresh sources later.';}
  el.dataset.estado=tipo;
  titulo.textContent=t;
  detalhe.textContent=d;
  document.getElementById('estado-jogar').hidden=!_instalado;
  document.getElementById('estado-localizar').textContent=_instalado?'Change game file':'I already have this game';
  el.hidden=false;
}
function _nomeDoJogo(){return (_gameData&&_gameData.name)||document.getElementById('hero-title')?.textContent||'';}
window.localizarEste=function(){
  LudusLocalizar.abrir({id:_gameId,nome:_nomeDoJogo(),pasta:_pastaDoJogo,aoGuardar:checkLibraryStatus});
};
window.jogarEste=async function(){
  const b=document.getElementById('estado-jogar');b.disabled=true;
  await LudusLocalizar.jogar(_gameId,_nomeDoJogo(),checkLibraryStatus);
  b.disabled=false;
};

function renderLibraryButton(){
  const btn=document.getElementById('btn-add-library');
  const icon=document.getElementById('btn-add-library-icon');
  const label=document.getElementById('btn-add-library-label');
  if(!btn||!icon||!label)return;
  btn.classList.toggle('in-library',_inLibrary);
  btn.disabled=_libraryBusy;
  if(_inLibrary){
    icon.innerHTML='<polyline points="20 6 9 17 4 12"/>';
    label.textContent='In Library';
  } else {
    icon.innerHTML='<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>';
    label.textContent='Add to Library';
  }
  renderEstadoDoJogo();
}

window.toggleLibrary=async function(){
  if(!_gameId||_libraryBusy)return;
  _libraryBusy=true;renderLibraryButton();
  try{
    if(_inLibrary){
      await api('/api/biblioteca/remove/'+_gameId,{method:'POST'});
      _inLibrary=false;
    } else {
      const g=_gameData||{};
      const cover=`/api/cover-search/${_gameId}`;
      const hero=g.background_url||g.hero_url||g.header_image||`/api/hero-img?appid=${_gameId}`;
      await api('/api/biblioteca/add',{method:'POST',body:JSON.stringify({
        id:String(_gameId),
        name:g.name||document.getElementById('hero-title')?.textContent||('Jogo '+_gameId),
        cover:cover,
        hero:hero,
        steamId:_gameId,
        platform:'PC',
        status:'wishlist',
        genres:g.genres||[],
        year:(g.release_date||'').match(/\d{4}/)?.[0]||'',
        developer:(g.developers&&g.developers[0])||g.developer||'',
        description:g.description||(_infoData&&_infoData.short_description)||''
      })});
      _inLibrary=true;
    }
  }catch(e){
  }
  _libraryBusy=false;renderLibraryButton();
};

function renderHeroLogo(appId){
  const logoEl=document.getElementById('game-logo-hero'),titleEl=document.getElementById('hero-title');
  if(!logoEl||!titleEl)return;
  const _ov=_getImgOverride(appId);
  const candidates=[`/api/img?appid=${appId}&type=logo`];
  if(_ov&&_ov.logo)candidates.push(_ov.logo);
  let idx=0;
  function tryNext(){
    if(idx>=candidates.length){logoEl.style.display='none';titleEl.style.display='';return;}
    const url=candidates[idx++];
    const img=new Image();
    img.onload=function(){logoEl.src=url;logoEl.classList.add('visible');titleEl.style.display='none';};
    img.onerror=tryNext;
    img.src=url;
  }
  tryNext();
}

function renderInfo(info){
  const g=_gameData||{};
  const descEl=document.getElementById('game-desc');
  if(descEl){
    // As descrições vem da API da Steam em HTML. Passam pelo DOMParser, que
    // constroi um documento inerte - não corre scripts nem carrega imagens -
    // e fica-se só com o texto. O short_description ia directo para innerHTML.
    const soTexto=(html)=>{
      try{ return new DOMParser().parseFromString(String(html),'text/html').body.textContent||''; }
      catch(e){ return String(html).replace(/<[^>]*>/g,''); }
    };
    const rica=info&&info.detailed_description&&info.detailed_description.trim()?descricaoRica(info.detailed_description,soTexto):null;
    if(rica&&rica.childNodes.length){descEl.textContent='';descEl.appendChild(rica);descEl.classList.add('rica');}
    else if(info&&info.short_description&&info.short_description.trim()){descEl.textContent=soTexto(info.short_description).slice(0,4000);}
    else if(g.description&&g.description.trim()){descEl.textContent=g.description;}
    else{descEl.textContent='No description available for this game.';}
  }
  const extra=(info&&info.extra)||{};
  // As etiquetas dos jogadores (SteamSpy) dizem mais do jogo do que as
  // categorias da loja; essas passam para «Funcionalidades».
  const etiquetas=(extra.user_tags&&extra.user_tags.length)?extra.user_tags:(info&&info.steam_tags)||[];
  if(etiquetas.length){
    document.getElementById('sec-tags').style.display='';
    const t=document.getElementById('sec-tags-title');if(t)t.textContent=(extra.user_tags&&extra.user_tags.length)?'Etiquetas dos jogadores':'Tags Steam';
    document.getElementById('steam-tags').innerHTML=etiquetas.map(t=>`<span class="steam-tag">${esc(t)}</span>`).join('');
  }
  _extra=extra;renderDetailsWidget();renderActionStats();
  if(extra.features&&extra.features.length){
    document.getElementById('sec-features').style.display='';
    document.getElementById('features-list').innerHTML=extra.features.map(f=>`<span class="feature-item"><span class="feature-dot" aria-hidden="true"></span>${esc(f)}</span>`).join('');
  }
  const mcScore=info&&(info.metacritic_score!=null?info.metacritic_score:(typeof info.metacritic==='object'?info.metacritic&&info.metacritic.score:info.metacritic))||null;
  if(mcScore!=null){const ms=document.getElementById('metacritic-score');if(ms){const score=Number(mcScore);const col=score>=75?'#6cc04a':score>=50?'#fc3':score>0?'#f83':'#888';ms.style.display='';ms.querySelector('.mc-score').textContent=score>0?score:'N/A';ms.querySelector('.mc-score').style.background=col;}}
  if(info&&info.total_positive!=null&&((info.total_positive||0)+(info.total_negative||0))>0){
    const pos=info.total_positive||0,neg=info.total_negative||0,total=pos+neg;
    // O `review_score_desc` do SteamSpy é uma posição numa tabela (um número
    // solto ao lado da percentagem); o veredicto escreve-se como na Steam.
    const pct=total>0?Math.round(pos/total*100):0;
    const desc2=total<10?'Poucas avaliações':pct>=95&&total>=500?'Extremamente positivas':pct>=80?'Muito positivas':pct>=70?'Maioritariamente positivas':pct>=40?'Mistas':pct>=20?'Maioritariamente negativas':'Negativas';
    _reviewPct=pct;renderActionStats();
    const col=pct>=70?'var(--accent-blue)':pct>=40?'var(--amber)':'var(--red)';
    const totalF=total>=1000000?(total/1000000).toFixed(1)+'M':total>=1000?Math.round(total/1000)+'K':total;
    document.getElementById('sec-reviews').style.display='';
    document.getElementById('reviews-block').innerHTML=`<div class="reviews-header"><span class="reviews-pct" style="color:${col}">${pct}%</span><span class="reviews-sentiment">${esc(desc2)}</span><span class="reviews-count">${totalF} avaliações</span></div><div class="reviews-bar"><div class="reviews-bar-pos" style="width:${pct}%;background:${col}"></div></div><div class="reviews-detail"><span>${pos>=1000?Math.round(pos/1000)+'K':pos} positivas</span><span>${neg>=1000?Math.round(neg/1000)+'K':neg} negativas</span></div>${info.recent_review_score_desc?`<div class="reviews-recent">Recentes: <strong style="color:${col}">${esc(info.recent_review_score_desc)}</strong></div>`:''}`;
  }
  if(mcScore!=null&&Number(mcScore)>0) _rvCartaoCritico('rv-metacritic','Metacritic',String(Number(mcScore)),Number(mcScore),info&&info.metacritic_url);
  _rvAutomatico();
  _galleryImgs=[];
  if(info&&info.screenshots&&info.screenshots.length)_galleryImgs=info.screenshots.slice(0,5);
  _galleryIdx=0;
  const mainImg=document.getElementById('gallery-main');if(mainImg){mainImg.style.opacity='1';if(_galleryImgs.length)mainImg.src=_galleryImgs[0];else mainImg.removeAttribute('src');mainImg.alt=g.name||'';}
  const counter=document.getElementById('gallery-counter');if(counter)counter.textContent=_galleryImgs.length?'1 / '+_galleryImgs.length:'';
  document.getElementById('gallery-thumbs').innerHTML=_galleryImgs.map((img,i)=>`<img class="g-thumb${i===0?' active':''}" src="${esc(_capturaPequena(img))}" loading="lazy" onclick="setGallery(${i})" onerror="this.style.display='none'">`).join('');
  document.getElementById('tab-galeria').style.display=_galleryImgs.length?'':'none';
  // Carrossel grande "sobre": trailer (se houver) como 1º slide, depois as screenshots.
  const sobreCarousel=document.getElementById('sobre-gallery-carousel');
  const _tu=(info&&typeof info.trailer==='string'&&/^https:\/\//i.test(info.trailer))?info.trailer:'';
  const _thls=(info&&typeof info.trailer_hls==='string'&&/^https:\/\//i.test(info.trailer_hls))?info.trailer_hls:'';
  const _tp=(info&&typeof info.trailer_thumb==='string'&&/^https:\/\//i.test(info.trailer_thumb))?info.trailer_thumb:'';
  const _ta=(info&&typeof info.trailer_audio==='string'&&/^https:\/\//i.test(info.trailer_audio))?info.trailer_audio:'';
  _sobreTrailer=_tu||_thls;
  const _sv=document.getElementById('sobre-gallery-video');
  if(_sv){
    if(_sv._hls){try{_sv._hls.destroy();}catch(_e){}_sv._hls=null;}
    trailerLargarAudio(_sv);
    _sv._hlsUrl=_thls;
    _sv._audioUrl=_ta;
    if(_tu||_thls){
      if(_tp)_sv.setAttribute('poster',_tp);else _sv.removeAttribute('poster');
      if(_tu){trailerUseMp4(_sv,_tu);}
      else{trailerUseHls(_sv,_thls);}
    }else{
      try{_sv.pause();}catch(_e){}_sv.removeAttribute('src');_sv.removeAttribute('poster');try{_sv.load();}catch(_e){}_sv.style.display='none';
    }
  }
  if(sobreCarousel)sobreCarousel.style.display=(_galleryImgs.length||_sobreTrailer)?'':'none';
  document.getElementById('gallery-thumb-widget').style.display=_galleryImgs.length?'':'none';
  if(sobreCarousel&&(_galleryImgs.length||_sobreTrailer)){
    sobreCarousel.style.display='';
    const sr=document.getElementById('sobre-thumbs-row');
    if(sr){
      let h='';
      // `_sobreTrailer` e nao `_tu`: o video aparece com mp4 *ou* com HLS, e
      // um jogo que so tenha HLS ficava com o trailer a tocar e sem miniatura
      // na fila -- e, pior, com os indices dos cliques todos deslocados um
      // lugar, porque o primeiro slide existia e a contagem nao contava com
      // ele. As duas linhas tem de usar a mesma condicao que o video usou.
      if(_sobreTrailer)h+=`<div class="sobre-thumb sobre-thumb-vid" onclick="sobreSetGallery(0)"><img src="${esc(_tp||_galleryImgs[0]||'')}" alt="" onerror="this.style.display='none'"><span class="sobre-thumb-play">▶</span></div>`;
      h+=_galleryImgs.slice(0,5).map((img,i)=>`<img class="sobre-thumb" src="${esc(_capturaPequena(img))}" alt="" loading="lazy" onclick="sobreSetGallery(${_sobreTrailer?i+1:i})" onerror="this.style.display='none'">`).join('');
      sr.innerHTML=h;
    }
    document.getElementById('gallery-thumb-widget').style.display=_galleryImgs.length?'':'none';
    sobreSetGallery(0);
  }
  renderGalleryWidget();

  if(info&&info.achievements&&info.achievements.total>0){
    document.getElementById('tab-ach').style.display='';
    const achs=(info.achievements.highlighted||[]).slice(0,16),total2=info.achievements.total;
    document.getElementById('ach-grid').innerHTML=achs.map(a=>{const icon=a.path?`<img src="${esc(a.path)}" alt="" loading="lazy" decoding="async" onerror="this.parentElement.innerHTML='★'">`:' ★';return`<div class="ach-item"><div class="ach-icon">${icon}</div><div class="ach-name">${esc((a.name||'').slice(0,12))}</div></div>`;}).join('');
    const more=document.getElementById('ach-more');if(total2>16){more.textContent=`+ ${total2-16} conquistas — ver todas na Steam`;more.onclick=()=>window.open(_steamUrl,'_blank');}
    const achWidget=document.getElementById('ach-widget');
    if(achWidget){
      achWidget.style.display='';

      const iconsEl=document.getElementById('ach-icons-preview');
      if(iconsEl)iconsEl.innerHTML=achs.slice(0,4).map(a=>a.path?`<img class="ach-preview-icon" src="${esc(a.path)}" alt="${esc(a.name||'')}" onerror="this.style.display='none'">` :'').join('');
    }
  }
  const req=info&&info.pc_requirements;
  if(req&&(req.minimum||req.recommended)){
    document.getElementById('tab-req').style.display='';
    function parseReqHtml(raw){if(!raw)return[];if(typeof raw==='object'&&!Array.isArray(raw)){const labels={os:'Sistema',processor:'CPU',memory:'RAM',graphics:'GPU',storage:'Disco',directx:'DirectX'};return Object.entries(labels).filter(([k])=>raw[k]).map(([k,lbl])=>({label:lbl,value:raw[k]}));}const text=new DOMParser().parseFromString(String(raw),'text/html').body.innerHTML.replace(/<br\s*\/?>/gi,'\n').replace(/<strong>/gi,'§§').replace(/<\/strong>/gi,':§§').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');const rows=[],lines=text.split('\n').map(l=>l.trim()).filter(Boolean);for(const line of lines){const m=line.match(/^§§(.+?):§§\s*(.*)$/);if(m)rows.push({label:m[1].trim(),value:m[2].trim()});else if(rows.length&&line&&!line.startsWith('§§'))rows[rows.length-1].value+=' '+line;}return rows;}
    function buildReqGrid(raw){const rows=parseReqHtml(raw);if(!rows.length)return'<div style="color:var(--text-muted);font-size:12px;padding:8px 0">No data.</div>';return`<div class="req-grid">${rows.map(r=>`<div class="req-row"><div class="req-key">${esc(r.label)}</div><div class="req-val">${esc(r.value)}</div></div>`).join('')}</div>`;}
    document.getElementById('req-panel-min').innerHTML=buildReqGrid(req.minimum);
    if(req.recommended){document.getElementById('req-rec-tab').style.display='';document.getElementById('req-panel-rec').innerHTML=buildReqGrid(req.recommended);}
  }
  if(info&&info.recommendations&&info.recommendations.length){
    document.getElementById('tab-sim').style.display='';
    document.getElementById('similar-row').innerHTML=info.recommendations.slice(0,12).map(r=>{const rid=parseInt(r.id||r.appid||r.steam_appid,10)||0,rname=r.name||r.title||'Similar Game';return`<div class="similar-card" onclick="openGame(${rid})"><img class="similar-cover" src="/api/img?appid=${rid}&type=header" alt="${esc(rname)}" onerror="this.style.display='none'"><div class="similar-name">${esc(rname)}</div></div>`;}).join('');
  }
}

// A Steam tem cada captura em 1920x1080 e em 600x338. As miniaturas usam a
// pequena: a grande só se pede para a imagem que está aberta.
function _capturaPequena(url){return String(url||'').replace(/\.1920x1080\.(jpg|png|webp)/i,'.600x338.$1');}
function renderGalleryWidget(){
  const g=document.getElementById('screens-grid-widget');
  if(!g||!_galleryImgs.length)return;
  g.innerHTML=_galleryImgs.slice(0,4).map((src,i)=>`<img class="screen-img" src="${esc(_capturaPequena(src))}" alt="" onclick="openLightboxAt(${i})" onerror="this.style.display='none'">`).join('');
}

const SRC_ICONS={fitgirl:'FG',onlinefix:'OF',xatab:'XT',dodi:'DD',kaos:'KS',steamrip:'SR',goggames:'GG',empress:'EM',tinyrepacks:'TR',steamgg:'SG',rutracker:'RT',kazumi:'KZ',bumyy:'BY',rexagames:'RX',atopgames:'AG'};
const HOST_META={gofile:{label:'Gofile',icon:'GF',free:true},torrent:{label:'Torrent',icon:'TOR',free:true},pixeldrain:{label:'PixelDrain',icon:'PD',free:true},datanodes:{label:'Datanodes',icon:'DN',free:true},mediafire:{label:'Mediafire',icon:'MF',free:true},fuckingfast:{label:'FuckingFast',icon:'FF',free:true},qiwi:{label:'Qiwi',icon:'QW',free:true},buzzheavier:{label:'BuzzHeavier',icon:'BH',free:true},'1fichier':{label:'1Fichier',icon:'1F',free:true},realdebrid:{label:'Real-Debrid',icon:'RD',free:false},torbox:{label:'TorBox',icon:'TB',free:false}};
const HOST_ORDER=['gofile','torrent','pixeldrain','datanodes','mediafire','fuckingfast','qiwi','buzzheavier','1fichier','realdebrid','torbox'];
function detectHost(uri){if(!uri)return 'torrent';const u=String(uri);if(u.startsWith('magnet:'))return 'torrent';const d=u.toLowerCase();if(d.includes('gofile.io'))return 'gofile';if(d.includes('pixeldrain'))return 'pixeldrain';if(d.includes('datanodes'))return 'datanodes';if(d.includes('mediafire'))return 'mediafire';if(d.includes('fuckingfast'))return 'fuckingfast';if(d.includes('qiwi.gg'))return 'qiwi';if(d.includes('buzzheavier')||d.includes('bzzhr.co')||d.includes('flashbang.sh'))return 'buzzheavier';if(d.includes('1fichier'))return '1fichier';if(d.includes('real-debrid')||d.includes('realdebrid'))return 'realdebrid';if(d.includes('torbox'))return 'torbox';return 'torrent';}
function hostOf(v){return(v.host||detectHost(v.magnet||'')).toLowerCase();}
function hostInfo(h){return HOST_META[h]||{label:(h||'Host').toUpperCase(),icon:(h||'??').slice(0,2).toUpperCase(),free:true};}
function getChips(title,sourceId){if(!title)return[];const t=title.toLowerCase(),chips=[];if(/dlc|all dlc|\d+ dlc/i.test(title)){const m=title.match(/(\d+)\s*dlc/i);chips.push({cls:'dlc',label:m?m[1]+' DLCs':'DLCs'});}if(t.includes('denuvoless')||t.includes('no drm'))chips.push({cls:'nodrm',label:'Sem DRM'});if(t.includes('multi')||/multi\d+/i.test(title))chips.push({cls:'multi',label:'Multi'});if(t.includes('gamelibrary'))chips.push({cls:'',label:'GameLibrary'});return chips;}

// A última fonte de onde se descarregou ESTE jogo. Fica guardada por jogo
// neste PC no momento do download; para downloads de antes disto, o backend
// diz qual foi (/api/download/last-source, a partir do registo de downloads).
// Na lista de fontes vai para o topo com uma etiqueta; se já não tiver o jogo,
// diz-se qual foi numa linha por cima da lista.
const ULTIMAS_FONTES='ludus_last_download_source_by_game';
let _ultimaFonteDoServidor=null;
function _fontesPorJogo(){
  try{const v=JSON.parse(localStorage.getItem(ULTIMAS_FONTES)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch(_){return {};}
}
function lerUltimaFonte(){
  const v=_fontesPorJogo()[String(_gameId)];
  if(v&&typeof v.id==='string'&&v.id)return v;
  return _ultimaFonteDoServidor;
}
// O que identifica uma versão: o hash do torrent num magnet (o mesmo torrent
// pode vir com trackers diferentes), ou o próprio link nos outros casos.
function chaveDaVersao(link){
  const l=String(link||'').trim();if(!l)return '';
  const m=l.match(/xt=urn:btih:([a-z0-9]+)/i);
  return m?'btih:'+m[1].toLowerCase():l.slice(0,300);
}
function gravarUltimaFonte(id,name,link){
  try{
    const todas=_fontesPorJogo();
    todas[String(_gameId)]={id:String(id).slice(0,120),name:String(name||id).slice(0,120),versao:chaveDaVersao(link),at:Date.now()};
    // Só os 300 jogos mais recentes, para a chave não crescer sem fim.
    const chaves=Object.keys(todas).sort((a,b)=>(todas[b].at||0)-(todas[a].at||0));
    chaves.slice(300).forEach(k=>delete todas[k]);
    localStorage.setItem(ULTIMAS_FONTES,JSON.stringify(todas));
  }catch(_){}
}
async function carregarUltimaFonteDoServidor(){
  const local=lerUltimaFonte();
  if(local&&local.versao)return;
  try{
    const d=await api('/api/download/last-source/'+encodeURIComponent(_gameId));
    if(!d||!d.source)return;
    // Guardado antes de se saber a versão: completa-se com o link do registo.
    if(local){
      if(String(d.source)!==local.id||!d.link)return;
      const todas=_fontesPorJogo(),e=todas[String(_gameId)];
      if(e){e.versao=chaveDaVersao(d.link);try{localStorage.setItem(ULTIMAS_FONTES,JSON.stringify(todas));}catch(_){}}
      if(_versions&&_versions.length)renderDownloadSources(_versions,true);
      return;
    }
    const nome=(_sourcesData.find(s=>s.id===d.source)||{}).name||d.source;
    _ultimaFonteDoServidor={id:String(d.source),name:String(nome),versao:chaveDaVersao(d.link)};
    if(_versions&&_versions.length)renderDownloadSources(_versions,true);
  }catch(_){}
}
function renderDownloadSources(versions,preserveChoice=false){
  const loading=document.getElementById('dl-loading'),list=document.getElementById('dl-sources-list'),empty=document.getElementById('dl-empty'),countEl=document.getElementById('dl-count'),badgeEl=document.getElementById('dl-count-badge');
  loading.style.display='none';
  if(!versions||!versions.length){list.style.display='none';empty.style.display='';countEl.textContent='0';countEl.className='dl-count-pill zero';document.getElementById('badge-sources').textContent='Sem fontes';_fontesComOJogo=0;renderEstadoDoJogo();renderDetailsWidget();document.getElementById('badge-sources').className='badge-sources-nav';if(badgeEl){badgeEl.textContent='0';badgeEl.className='dl-count-badge zero';}_updateHeroMeta();return;}
  const bySource={},order=[];
  versions.forEach(v=>{const key=v.sourceId||v.source;if(!bySource[key]){bySource[key]={name:v.source,key,versions:[]};order.push(key);}bySource[key].versions.push(v);});
  const ultima=lerUltimaFonte();
  const ultimaKey=ultima?order.find(k=>k===ultima.id||bySource[k].name===ultima.name):null;
  if(ultimaKey){order.splice(order.indexOf(ultimaKey),1);order.unshift(ultimaKey);}
  const count=order.length;_fontesComOJogo=count;renderEstadoDoJogo();renderDetailsWidget();countEl.textContent=String(count);countEl.className='dl-count-pill';document.getElementById('badge-sources').textContent=count+(count===1?' fonte':' fontes');document.getElementById('badge-sources').className='badge-sources-nav has';if(badgeEl){badgeEl.textContent=String(count);badgeEl.className='dl-count-badge';}_updateHeroMeta();
  {let _best=0;versions.forEach(v=>{const n=Number(v.fileSize);if(isFinite(n)&&n>_best)_best=n;});const _sz=fmtSize(_best||'');if(_sz){_dlSizeText=_sz;renderActionStats();}}
  const notaUltima=ultima&&!ultimaKey
    ?`<div class="src-last-note"><span>You last downloaded this game from:</span> <strong translate="no">${esc(ultima.name)}</strong> <span>(it no longer has it)</span></div>`:'';
  list.innerHTML=notaUltima+order.map(key=>{
    const src=bySource[key],icon=SRC_ICONS[key]||key.slice(0,2).toUpperCase();
    const daUltima=key===ultimaKey&&ultima.versao;
    const versHtml=src.versions.map((v,i)=>{
      const estaFoi=daUltima&&chaveDaVersao(v.magnet)===ultima.versao;
      const isPrimary=i===0,unsup=v.linkSupported===false,chips=getChips(v.title||'',key);
      const host=hostOf(v),hi=hostInfo(host),free=(v.hostFree!==undefined?v.hostFree:hi.free);
      const chipsHtml=chips.map(c=>`<span class="ver-chip ${esc(c.cls)}">${esc(c.label)}</span>`).join('');
      const size=fmtSize(v.fileSize),date=fmtVerDate(v.date||v.uploadDate);
      const extraMeta=v.title&&!isPrimary?v.title.slice(0,40):'';
      const chips2=[];if(extraMeta)chips2.push(extraMeta);if(chipsHtml)chips2.push(chipsHtml);
      const btnLabel=unsup?'Abrir no navegador':(free?'Transferir':'Premium');
      return`<div class="ver-entry${unsup?' unsupported':''}${estaFoi?' is-last':''}">
        <div class="ver-left">
          ${estaFoi?'<div class="ver-last" title="The exact version you downloaded last time"><span>You downloaded this one</span></div>':''}
          <div class="ver-size-label">Download</div>
          <div class="ver-size-value">${size||'—'}</div>
          ${date?`<div class="ver-date" title="Data de publicação na fonte">${esc(date)}</div>`:''}
          ${extraMeta?`<div class="ver-meta">${esc(extraMeta)}</div>`:''}
          ${chipsHtml?`<div class="ver-details">${chipsHtml}</div>`:''}
        </div>
        <button class="btn-dl ${isPrimary?'primary':'secondary'}${unsup?' external':''}${!free?' premium':''}" data-magnet="${esc(v.magnet||'')}" data-source="${esc(v.source||'')}" data-source-id="${esc(v.sourceId||v.source||'')}" data-unsup="${unsup}" data-host="${esc(host)}" data-free="${free}" data-size="${esc(size||'')}" onclick="chooseVersion(this)">${btnLabel}</button>
      </div>`;
    }).join('');
    return`<div class="src-block${key===ultimaKey?' is-last':''}" id="src-${esc(key)}"><div class="src-header" onclick="toggleSrc(this.parentElement)"><span class="src-ico">${esc(icon)}</span><div style="flex:1;min-width:0"><div class="src-name-row"><span class="src-name">${esc(src.name)}</span>${key===ultimaKey?'<span class="src-last" title="The source you last downloaded this game from">Last used</span>':''}</div><div class="src-meta">${src.versions.length} vers${src.versions.length===1?'ão':'ões'}</div></div><div class="src-arrow"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg></div></div><div class="src-versions">${versHtml}</div></div>`;
  }).join('');
  list.style.display='';empty.style.display='none';
  if(_drawerOpen)LudusSementes.marcar(list);
  if(!preserveChoice)clearVersionChoice();
  else if(_pendingVersion){
    document.querySelectorAll('.btn-dl').forEach(button=>{
      button.classList.toggle('chosen',button.dataset.magnet===_pendingVersion.magnet && button.dataset.source===_pendingVersion.source);
    });
  }
}

function toggleSrc(block){block.classList.toggle('collapsed');}
let _versionRetryTimer=null;
let _versionSearchGeneration=0;

function retryVersions(attempt,loading,generation=_versionSearchGeneration){
  if(attempt>10 || generation!==_versionSearchGeneration)return;
  const activeIds=_sourcesData.filter(s=>s.active).map(s=>s.id);
  if(!activeIds.length)return;
  const dl=document.getElementById('dl-loading');
  dl.style.display='';
  dl.innerHTML=`<div class="spinner"></div><span style="font-size:11px;color:var(--text-muted)">A carregar ${esc(loading.slice(0,2).join(', '))}${loading.length>2?'…':''} (${attempt}/10)</span>`;
  clearTimeout(_versionRetryTimer);
  _versionRetryTimer=setTimeout(async()=>{
    if(generation!==_versionSearchGeneration)return;
    try{
      const d=await api('/api/search-versions',{method:'POST',body:_pedidoDeVersoes(activeIds)});
      if(generation!==_versionSearchGeneration)return;
      if(d.error)throw new Error(d.error);
      const vers=d.versions||[];
      if(vers.length){
        _versions=vers;_allVersions=[...vers];renderDownloadSources(vers,true);
      }
      if(d.loading&&d.loading.length&&attempt<10){
        retryVersions(attempt+1,d.loading,generation);
      }else{
        dl.style.display='none';
        if(d.loading&&d.loading.length){
          dl.style.display='';dl.textContent='Algumas fontes ainda não responderam. Usa Atualizar fontes para tentar novamente.';
        }
        if(!_versions.length){
          document.getElementById('dl-empty').style.display='';
          document.getElementById('dl-sources-list').style.display='none';
        }
      }
    }catch(e){
      if(generation!==_versionSearchGeneration)return;
      if(attempt<5)retryVersions(attempt+1,loading,generation);
      else{dl.style.display='';dl.textContent='Não foi possível concluir a pesquisa. Usa Atualizar fontes para tentar novamente.';}
    }
  // A primeira volta é cedo: a pesquisa no site de uma fonte costuma acabar
  // em um ou dois segundos, e com 3,3 s de espera fixa a janela ficava a
  // rodar muito depois de a resposta já existir.
  },700+attempt*500);
}

async function refreshDownloadSources(){
  const button=document.getElementById('dl-refresh-sources');
  if(button.disabled)return;
  button.disabled=true;
  const generation=++_versionSearchGeneration;
  clearTimeout(_versionRetryTimer);
  const dl=document.getElementById('dl-loading');
  dl.style.display='';dl.textContent='A atualizar os catálogos das fontes…';
  try{
    const sources=_sourcesData.filter(s=>s.active);
    if(!sources.length){dl.textContent='Ativa uma fonte na página Sources para procurar downloads.';return;}
    await Promise.all(sources.map(async source=>{
      const response=await api('/api/sources/refresh',{method:'POST',body:JSON.stringify({sourceId:source.id})});
      if(response.error)throw new Error(response.error);
    }));
    retryVersions(1,sources.map(s=>s.name||s.id),generation);
  }catch(e){dl.textContent='Não foi possível atualizar as fontes. Tenta novamente.';}
  finally{button.disabled=false;}
}

let _dlStarting=false;
let _pendingVersion=null;

async function chooseVersion(btn){
  const magnet=btn.getAttribute('data-magnet')||'',source=btn.getAttribute('data-source')||'';
  const sourceId=btn.getAttribute('data-source-id')||source,unsup=btn.getAttribute('data-unsup')==='true';
  const host=btn.getAttribute('data-host')||'',free=btn.getAttribute('data-free')!=='false';
  if(unsup){LudusTransferencias.navegador(magnet);return;}
  if(!magnet){alert('Download link not available.');return;}
  if(!free){const hl=(HOST_META[host]&&HOST_META[host].label)||host;if(!confirm(hl+' é um serviço Premium.\n\nQueres tentar mesmo assim?'))return;}

  _pendingVersion={magnet,source,sourceId,size:btn.getAttribute('data-size')||''};
  document.querySelectorAll('.btn-dl.chosen').forEach(b=>b.classList.remove('chosen'));
  btn.classList.add('chosen');

  const srcEl=document.getElementById('dl-engine-src');
  if(srcEl)srcEl.textContent=[source,_pendingVersion.size].filter(Boolean).join(' · ')||'Fonte escolhida';
  const whyEl=document.getElementById('dl-engine-why');
  if(whyEl){whyEl.hidden=true;whyEl.textContent='';}

  const selection=_pendingVersion;
  _dlEngine='';
  const go=document.getElementById('dl-engine-go');
  if(go)go.disabled=true;
  const kind=magnet.startsWith('magnet:')?'magnet':'http';
  let list=[],explanation='Não foi possível analisar o link. Volta a selecionar a fonte.';
  try{const d=await api('/api/download/engines?uri='+encodeURIComponent(magnet));list=(d&&d.engines)||[];explanation=d.recommendationReason||'';}catch(e){}
  if(_pendingVersion!==selection)return;
  // A explicação vai numa linha própria, que quebra: na mesma linha do nome
  // da fonte ficava cortada a meio ("O libtorrent e o aria2 estão a ser i…").
  if(srcEl)srcEl.textContent=[source,selection.size].filter(Boolean).join(' · ');
  if(whyEl){whyEl.textContent=explanation||'';whyEl.hidden=!explanation;whyEl.classList.toggle('aviso',!list.some(e=>e.available!==false&&(!e.kind||e.kind===kind)));}
  // Mostram-se todos os que servem para este tipo de link, incluindo os que
  // nao dao -- esses apagados e com o motivo. Filtra-los para fora era o que
  // deixava os magnets com um botao so: o Swarm precisa do libtorrent, e sem
  // ele desaparecia da lista em vez de dizer que faltava.
  // So o que e accionavel: ou corre, ou da para o por a correr com um clique.
  // Um motor que nao ha maneira de instalar daqui nao e uma escolha -- e um
  // paragrafo sobre versoes de Python no meio de uma caixa de download.
  const doTipo=list.filter(e=>(!e.kind||e.kind===kind)&&e.oferecer!==false);
  const usable=doTipo.filter(e=>e.available!==false);
  const options=doTipo;
  // O escolhido sai sempre de entre os que correm. Sem isto, um motor apagado
  // podia ficar como escolha por omissao e o download arrancava nele.
  // A análise deste link tem prioridade; o utilizador pode escolher outro motor.
  _dlEngineKind=kind;
  const rec=(usable.find(e=>e.recommended)||usable[0]||{}).id||'';
  _dlEngine=rec;
  if(go)go.disabled=!rec;

  const optsEl=document.getElementById('dl-engine-opts');
  if(optsEl){
    optsEl.innerHTML=options.map(e=>{
      const fora=e.available===false;
      // O que nao esta disponivel e uma <div>, e nao um <button disabled>. Um
      // botao desactivado nao deixa passar cliques -- nem os do botao de
      // instalar que vai la dentro.
      if(fora){
        return `
      <div class="dl-engine-opt indisponivel" data-engine="${esc(e.id)}">
        <span class="dl-engine-name">${esc(e.name)}</span>
        <span class="dl-engine-desc">${esc(e.reason||'not available on this machine')}</span>
        ${e.instalavel
          ? `<button type="button" class="dl-engine-obter" onclick="instalarLibtorrent(this)">Install</button>`
          : (e.instalarMotivo?`<span class="dl-engine-porque">${esc(e.instalarMotivo)}</span>`:'')}
      </div>`;
      }
      return `
      <button class="dl-engine-opt${e.id===rec?' active':''}"
              data-engine="${esc(e.id)}" onclick="setDlEngine('${esc(e.id)}')">
        <span class="dl-engine-name">${esc(e.name)}${e.recommended?' <span class="dl-engine-rec">Recomendado</span>':''}</span>
        <span class="dl-engine-desc">${esc(e.tagline||'')}</span>
        ${e.recommendationReason||e.quando?`<span class="dl-engine-quando">${esc(e.recommendationReason||e.quando)}</span>`:''}
      </button>`;
    }).join('');
  }

  const panel=document.getElementById('dl-engine-panel');
  if(panel)panel.classList.add('open');
  // A coluna passa ao segundo passo: a lista de fontes da lugar a dos motores.
  // Nao ha `scrollIntoView` porque já não e preciso -- o painel deixou de
  // estar por baixo de uma lista que podia ter dezenas de linhas.
  const coluna=document.getElementById('dl-gamelibrary-pane');
  if(coluna)coluna.classList.add('a-escolher-motor');
  _dlModo('fontes');
}

function clearVersionChoice(){
  _pendingVersion=null;
  document.querySelectorAll('.btn-dl.chosen').forEach(b=>b.classList.remove('chosen'));
  const panel=document.getElementById('dl-engine-panel');
  if(panel)panel.classList.remove('open');
  const coluna=document.getElementById('dl-gamelibrary-pane');
  if(coluna)coluna.classList.remove('a-escolher-motor');
  // So desfaz o lado das fontes; um manifest em curso fica como esta.
  if(_dlModoAtual==='fontes')_dlModo('');
}

let _dlEngineKind='http';

async function confirmDownload(){
  if(!_pendingVersion||_dlStarting||!_dlEngine)return;
  const {magnet,source,sourceId}=_pendingVersion;
  _dlStarting=true;
  const go=document.getElementById('dl-engine-go');
  if(go){go.disabled=true;go.textContent='A iniciar…';}
  const dir=LudusTransferencias.pasta(document.getElementById('dl-dir-input').value||_dlDir||_downloadConfigSettings.defaultDir);
  const engine=_dlEngine;
  try{
    // O limite de velocidade nao vai no pedido: o backend le-o das definicoes,
    // que sao onde ele foi escrito. Mandado daqui, um pedido feito a mao podia
    // pedir outro -- e havia duas contas da mesma coisa para se desencontrar.
    const payload={magnet,gameName:_gameData.name,steamId:_gameId,downloadDir:dir,source:sourceId||source,method:engine};
    const data=await api('/api/download',{method:'POST',body:JSON.stringify(payload)});
    if(data&&data.ok===false){alert('Erro ao iniciar download:\n\n'+(data.error||'Erro desconhecido'));}
    else{gravarUltimaFonte(sourceId||source,source,magnet);clearVersionChoice();if(_drawerOpen)toggleDrawer();startDlPolling();await pollDownloads();await adicionarDownloadABiblioteca();}
  }catch(e){alert('Erro ao iniciar download:\n'+(e.message||String(e)));}
  finally{_dlStarting=false;if(go){go.disabled=false;go.textContent='Start download';}}
}

function startDlPolling(){if(_dlPollTimer)return;pollDownloads();_dlPollTimer=setInterval(pollDownloads,1000);_dlPollInterval=1000;}

// Registar o jogo na biblioteca sem sair da página do jogo.
async function adicionarDownloadABiblioteca(){
  const g=_gameData||{};
  try{
    await api('/api/biblioteca/add',{method:'POST',body:JSON.stringify({
      id:String(_gameId),
      name:g.name||document.getElementById('hero-title')?.textContent||('Jogo '+_gameId),
      cover:`/api/cover-search/${_gameId}`,
      hero:g.background_url||g.hero_url||g.header_image||`/api/hero-img?appid=${_gameId}`,
      steamId:_gameId,
      platform:'PC',
      // Sem estado: comecar a descarregar não e jogar.
      genres:g.genres||[],
      year:(g.release_date||'').match(/\d{4}/)?.[0]||'',
      developer:(g.developers&&g.developers[0])||g.developer||'',
      description:g.description||(_infoData&&_infoData.short_description)||''
    })});
  }catch(e){
    // A descarga já esta a andar: não se prende ninguem aqui por causa disto.
  }
}
/* Quando voltar a perguntar se ha downloads.
 *
 * Estava em 1 s com algo a descarregar e 2 s sem nada -- e os 2 s eram para
 * sempre. Trinta pedidos por minuto, em todas as paginas que carregam este
 * guiao, a perguntar uma coisa cuja resposta nao muda ha horas.
 *
 * Isso nao e so desperdicio. O browser abre seis ligacoes por servidor ao
 * mesmo tempo, e cada sondagem ocupa uma. Medi a pagina de um jogo: 17
 * sondagens durante o arranque, e as capas atras delas na fila. A pagina
 * tambem nunca ficava quieta -- nao havia um instante em que o browser nao
 * tivesse trabalho pendente.
 *
 * Agora: enquanto ha uma descarga a andar fica em 1 s, que e o que faz a
 * barra parecer viva. Parado, duplica o intervalo de cada vez ate aos 20 s.
 * E com a janela escondida nao pergunta de todo -- nao ha ninguem a olhar
 * para a barra, e o Ludus passa horas na bandeja.
 */
var _dlPollParado = 0;
function _reagendarPoll(temActivos){
  var alvo;
  if (temActivos) { _dlPollParado = 0; alvo = 1000; }
  else { _dlPollParado++; alvo = Math.min(20000, 1000 * Math.pow(2, _dlPollParado)); }
  if (document.hidden) alvo = 60000;
  if (_dlPollTimer && _dlPollInterval === alvo) return;
  if (_dlPollTimer) clearInterval(_dlPollTimer);
  _dlPollTimer = setInterval(pollDownloads, alvo);
  _dlPollInterval = alvo;
}

// Voltar a olhar assim que a janela volta a estar a vista, sem esperar pelo
// temporizador lento -- senao trocar de janela dava vinte segundos de barra
// parada.
document.addEventListener('visibilitychange', function(){
  if (!document.hidden) { _dlPollParado = 0; pollDownloads(); }
});

async function pollDownloads(){
  if(_dlInFlight)return;_dlInFlight=true;
  try{const data=await api('/api/downloads'),allList=data.downloads||[];

    const list=allList.filter(d=>String(d.steamId||'')===String(_gameId||''));
    _dlState={};list.forEach(d=>{_dlState[d.id]=d;});renderActiveDl(list);const hasActive=allList.some(d=>d.status==='downloading'||d.status==='starting'||d.status==='resolving');_reagendarPoll(hasActive);}catch(e){}finally{_dlInFlight=false;}
}

const _phaseSince={};
function _phaseElapsed(dl){
  const key=dl.id+':'+(dl.torrentPhase||dl.status||'');
  for(const k in _phaseSince){ if(k.startsWith(dl.id+':')&&k!==key) delete _phaseSince[k]; }
  if(!_phaseSince[key]) _phaseSince[key]=Date.now();
  return Math.round((Date.now()-_phaseSince[key])/1000);
}

function dlPhase(dl){
  const peers=Number(dl.connections||0), seeds=Number(dl.seeders||0);
  if(dl.status==='paused')   return {title:'Paused',        detail:'—',                 settling:true};
  if(dl.status==='resolving')return {title:'Resolving the link', detail:'—',         settling:true};
  if(dl.torrentPhase==='metadata'){
    const s=_phaseElapsed(dl);
    return {title:'Fetching the torrent',
            detail:peers?`${peers} peers · ${s}s`:`looking for peers… ${s}s`, settling:true};
  }
  if(dl.torrentPhase==='connecting')
    return {title:'Connecting to seeders', detail:seeds?`${seeds} seeders`:`${peers} peers`, settling:true};
  if(dl.status==='starting') return {title:'Starting',      detail:'—',                 settling:true};
  return {title:'Downloading', detail:'', settling:false};
}

function renderActiveDl(list){
  const emptyEl=document.getElementById('dl-active-empty'),listEl=document.getElementById('active-dl-list');
  updateNetmon(list);
  if(!list.length){emptyEl.style.display='';listEl.style.display='none';renderInlineDl(list);return;}
  emptyEl.style.display='none';listEl.style.display='';
  const STATUS={downloading:'Downloading',downloaded:'Done',paused:'Paused',error:'Error',starting:'Starting',resolving:'Resolving',cancelled:'Cancelled'};
  listEl.innerHTML=list.map(dl=>{
    const aInstalar=dl.installState==='running';const pct=aInstalar?Math.round(dl.installPercent??0):(dl.percentExact??dl.percent??dl.progress??0),done=dl.status==='downloaded',actions=[];
    const phase=dlPhase(dl),statusLabel=aInstalar?'Installing':(done?(dl.installState==='done'?'Installed':STATUS.downloaded):(phase.settling?phase.title:(STATUS[dl.status]||dl.status)));
    if(dl.status==='downloading'){actions.push(`<button class="dl-action-btn" onclick="dlAction('${dl.id}','pause')">Pause</button>`);actions.push(`<button class="dl-action-btn danger" onclick="dlAction('${dl.id}','cancel')">Cancel</button>`);}
    else if(dl.status==='paused'){actions.push(`<button class="dl-action-btn" onclick="dlAction('${dl.id}','resume')">Resume</button>`);actions.push(`<button class="dl-action-btn danger" onclick="dlAction('${dl.id}','cancel')">Cancel</button>`);}
    else if(done){const estado=dl.installState||'idle';if(dl.isGameLibrary&&estado==='idle')actions.push(`<button class="dl-action-btn launch" onclick="instalarJogo('${dl.id}')">Install</button>`);else if(estado==='running')actions.push(`<button class="dl-action-btn danger" onclick="cancelarInstalacao('${dl.id}')">Cancel install</button>`);else if(estado==='failed'||estado==='manual'||estado==='cancelled'||estado==='interrupted')actions.push(`<button class="dl-action-btn" onclick="instalarJogo('${dl.id}')">Try again</button>`);const gameLibraryPorInstalar=dl.isGameLibrary&&(estado==='idle'||estado==='interrupted');if(dl.gameExe&&estado!=='running'&&!gameLibraryPorInstalar)actions.push(`<button class="dl-action-btn launch" onclick="dlAction('${dl.id}','launch')">Open game</button>`);if(estado==='done'&&dl.sourceBytes>0)actions.push(`<button class="dl-action-btn" onclick="limparGameLibrary('${dl.id}')">Libertar ${fmtBytes(dl.sourceBytes)}</button>`);actions.push(`<button class="dl-action-btn" onclick="dlAction('${dl.id}','open-folder')">Folder</button>`);actions.push(`<button class="dl-action-btn danger" onclick="dlAction('${dl.id}','remove')">Remove</button>`);}
    else if(dl.status==='error'||dl.status==='cancelled'){actions.push(`<button class="dl-action-btn danger" onclick="dlAction('${dl.id}','remove')">Remove</button>`);}
    const speed=aInstalar?(dl.installPhase||''):(phase.settling?phase.detail:getSpeed(dl)),showEta=dl.eta&&(dl.speedBps==null||dl.speedBps>=51200),eta=showEta?dl.eta:'',doneB=(dl.doneBytes||dl.doneSize)?fmtBytes(dl.doneBytes??dl.doneSize):'',totB=(dl.totalBytes||dl.totalSize)?fmtBytes(dl.totalBytes??dl.totalSize):'',metaStr=[speed,eta,doneB&&totB?doneB+' / '+totB:(doneB||totB)].filter(Boolean).join(' · ');
    return`<div class="dl-item"><div class="dl-item-top"><div class="dl-item-name" title="${esc(dl.gameName||dl.name||'')}">${esc((dl.gameName||dl.name||'').slice(0,30))}</div><span class="dl-status ${dl.status}">${statusLabel}</span></div>${dl.status!=='error'&&dl.status!=='cancelled'?`<div class="dl-progress-wrap"><div class="dl-progress-bar${done?' done':''}" style="width:${pct}%"></div></div><div class="dl-item-meta"><span>${pct}%</span><span>${metaStr}</span></div>`:''} ${(dl.installError||dl.error)?`<div class="dl-error-msg">${esc(String(dl.installError||dl.error).slice(0,240))}</div>`:''} ${actions.length?`<div class="dl-item-actions">${actions.join('')}</div>`:''}</div>`;
  }).join('');
  renderInlineDl(list);
}

function renderInlineDl(list){
  const heroBg=document.getElementById('hero-bg');
  const heroBgBlur=document.getElementById('hero-bg-blur');

  const hasActiveDl=(list||[]).some(dl=>['downloading','starting','resolving','paused','cancelled'].includes(dl.status));
  if(!hasActiveDl){
    if(heroBg)heroBg.classList.remove('has-downloads');
    if(heroBgBlur)heroBgBlur.classList.remove('has-downloads');
    return;
  }
  if(heroBg)heroBg.classList.add('has-downloads');
  if(heroBgBlur)heroBgBlur.classList.add('has-downloads');
}

async function dlAction(id,action){
  try{if(action==='launch'){const dl=_dlState[id]||{};await api(`/api/download/${id}/launch`,{method:'POST',body:JSON.stringify({gameExe:dl.gameExe||''})});}else if(action==='open-folder'){await api(`/api/download/${id}/open-folder`,{method:'POST'});}else{await api(`/api/download/${id}/${action}`,{method:'POST'});}await pollDownloads();}catch(e){}
}

// A janela de pastas do Windows, aberta pelo Electron. Devolve o caminho
// escolhido, ou '' se a pessoa cancelar. O `window.require('electron')` que
// aqui estava não existe numa página isolada, e o plano B (o tkinter dentro
// do servidor) falhava calado: o botão "Pasta" não fazia nada.
async function _escolherPasta(actual){
  try{
    if(window.electronAPI&&window.electronAPI.escolherPasta)return LudusTransferencias.pasta(await window.electronAPI.escolherPasta(actual||''));
  }catch(e){}
  return '';
}

async function _pickInstallDir(dl){
  return _escolherPasta(dl.downloadDir||_downloadConfigSettings.defaultDir||'');
}

async function instalarJogo(id){
  const dl=_dlState[id]||{};
  let destino=dl.installDirFinal||'', baseDir='';
  const msg=destino?`Instalar em: ${destino}?\n\nOK para instalar aí, Cancelar para escolher outra pasta.`:'Vai ser usada a pasta de instalação habitual do Ludus.\n\nOK para continuar, Cancelar para escolher outra pasta.';
  if(!confirm(msg)){
    const escolhida=await _pickInstallDir(dl);
    if(!escolhida)return;
    destino='';
    baseDir=escolhida;
  }
  try{
    const r=await api(`/api/download/${id}/install`,{method:'POST',body:JSON.stringify({dir:destino,baseDir})});
    if(r&&r.ok===false){alert('Could not install:\n\n'+(r.error||'unknown error'));return;}
    if(r&&r.manual)alert('This installer does not support automation. I opened its window — follow the steps, then press Folder so Ludus can find the game.');
    await pollDownloads();
  }catch(e){alert('Could not install:\n'+(e.message||String(e)));}
}

async function cancelarInstalacao(id){
  if(!confirm('Cancel the install? Whatever was installed stays in the folder.'))return;
  try{await api(`/api/download/${id}/install-cancel`,{method:'POST'});await pollDownloads();}catch(e){alert('Não deu para cancelar:\n\n'+(e.message||String(e)));}
}

async function limparGameLibrary(id){
  const dl=_dlState[id]||{};
  if(!confirm(`Apagar os ficheiros do GameLibrary e libertar ${fmtBytes(dl.sourceBytes||0)}?\n\nO jogo instalado não é afectado.`))return;
  try{
    const r=await api(`/api/download/${id}/cleanup-gamelibrary`,{method:'POST',body:JSON.stringify({confirm:true})});
    if(r&&r.ok===false)alert('Não deu para apagar:\n\n'+(r.error||'erro desconhecido'));
    await pollDownloads();
  }catch(e){alert('Não deu para apagar:\n\n'+(e.message||String(e)));}
}

// O botão "Pasta" da gaveta de downloads. A pasta escolhida passa a ser a
// habitual: fica guardada nas definições e é a que aparece da próxima vez.
async function chooseDir(){
  const input=document.getElementById('dl-dir-input');
  const actual=(input&&input.value)||_dlDir||_downloadConfigSettings.defaultDir||'';
  const escolhida=await _escolherPasta(actual);
  if(!escolhida)return;
  try{
    // O servidor recusa pastas de sistema e a de Arranque do Windows (responde
    // 400 com o motivo, e a pasta guardada não muda).
    const guardado=await api('/api/download-config',{method:'POST',body:JSON.stringify({defaultDir:escolhida})});
    const pasta=(guardado&&guardado.defaultDir)||escolhida;
    if(input)input.value=pasta;
    _dlDir=pasta;
    _downloadConfigSettings.defaultDir=pasta;
  }catch(e){
    alert((e&&e.message)||'Não deu para guardar a pasta. Tenta outra vez.');
  }
}

let _dlEngine='turbo';
function setDlEngine(id){
  _dlEngine=id;
  document.querySelectorAll('.dl-engine-opt').forEach(b=>b.classList.toggle('active',b.getAttribute('data-engine')===id));

}

// Instalar o que falta ao motor Swarm.
//
// Sem isto, o painel dizia "precisa do libtorrent" e ficava-se por aí: quem
// quisesse resolver tinha de saber que ha um pip, qual e o Python que o
// backend usa, e escrever o comando a mao.
//
// Nao promete que fica pronto: o modulo so entra num processo que arranque
// depois disto, portanto o que se diz no fim e para fechar e abrir a app. Uma
// mensagem a dizer "instalado" ao lado de um Swarm que continua apagado era
// pior do que nao dizer nada.
async function instalarLibtorrent(botao){
  if(!botao||botao.disabled)return;
  const antes=botao.textContent;
  botao.disabled=true;
  botao.textContent='Installing…';
  const caixa=botao.closest('.dl-engine-opt');
  try{
    // Compila C++ do outro lado: leva o tempo que levar, e nao ha barra de
    // progresso possivel -- o pip so fala no fim.
    const r=await api('/api/download/engines/libtorrent',{method:'POST'});
    const nota=document.createElement('span');
    nota.className='dl-engine-porque'+(r&&r.ok?' bom':'');
    nota.textContent=(r&&r.mensagem)||'Could not install.';
    if(caixa){
      const velha=caixa.querySelector('.dl-engine-porque');
      if(velha)velha.remove();
      caixa.appendChild(nota);
    }
    if(r&&r.ok)botao.remove(); else {botao.disabled=false;botao.textContent=antes;}
  }catch(e){
    botao.disabled=false;
    botao.textContent=antes;
    alert('Could not install:\n'+(e.message||String(e)));
  }
}

// Fontes e manifest estao lado a lado. '' mostra os dois; 'fontes' deixa so a
// escolha de motores; 'manifest' deixa so o manifest (a carregar ou o resultado).
let _dlModoAtual='',_mfOcupado=false;
function _dlModo(m){
  _dlModoAtual=m;
  const inner=document.getElementById('dl-drawer-inner'),drawer=document.getElementById('dl-drawer');
  if(inner){inner.classList.toggle('so-fontes',m==='fontes');inner.classList.toggle('so-manifest',m==='manifest');}
  if(drawer)drawer.classList.toggle('um-so',!!m);
  const sub=document.getElementById('hero-dl-overlay-sub');
  if(sub) sub.textContent = (m==='manifest') ? 'Steam Tools · Manifest' : ((_gameData&&_gameData.name)||'Sources available');
}

function manifestVoltar(){
  if(_mfOcupado)return;
  const mp=document.getElementById('dl-manifest-pane'),st=document.getElementById('dl-mf-status');
  if(mp)mp.classList.remove('a-processar','concluido');
  if(st){st.className='dl-mf-status';st.textContent='';}
  _dlModo('');
}

function _profileId(){try{return localStorage.getItem('selectedProfileId')||'';}catch(e){return'';}}

async function downloadManifest(mode){
  if(!_gameId) return;
  const sid=String(_gameId), name=(_gameData&&_gameData.name)||('Jogo '+_gameId), pid=_profileId();
  if(_mfOcupado) return;
  const bM=document.getElementById('dl-mf-btn-manual'), bD=document.getElementById('dl-mf-btn-direct'), st=document.getElementById('dl-mf-status');
  const mp=document.getElementById('dl-manifest-pane');
  _mfOcupado=true;
  if(bM)bM.disabled=true; if(bD)bD.disabled=true;
  // O lado das fontes sai; o manifest fica com o carregar e depois o resultado.
  clearVersionChoice();
  _dlModo('manifest');
  if(mp){mp.classList.remove('concluido');mp.classList.add('a-processar');}
  if(st){st.className='dl-mf-status';st.textContent=mode==='manual'?'A descarregar os ficheiros de manifest…':'A colocar o jogo na Steam via BetterSteamTools…';}
  try{
    let sb=false;
    try{const c=await api('/api/manifest/supabase-check/'+encodeURIComponent(sid));sb=!!(c&&c.found);}catch(e){}
    let ep, body={steamId:sid,gameName:name,profileId:pid,restartSteam:false};
    if(mode==='manual'){ ep = sb ? '/api/manifest/supabase-save' : '/api/manifest/ryuu-save'; }
    else{ ep = sb ? '/api/manifest/supabase-download' : '/api/manifest/ryuu-direct-install'; body.restartSteam=false; }
    const r=await api(ep,{method:'POST',body:JSON.stringify(body)});
    if(r&&r.ok){
      if(mode==='manual'){
        const n=r.count||(r.files&&r.files.length)||0;
        if(st){st.className='dl-mf-status ok';st.textContent='✓ Já está! Ficheiros descarregados'+(n?(' — '+n+' ficheiro(s)'):'')+(r.savedTo?(' · '+r.savedTo):'');}
      }else{
        const estado=window.estadoManifest(r);
        if(st){
          st.className='dl-mf-status '+(estado.tipo==='error'?'err':estado.tipo);
          st.textContent=estado.titulo+' '+estado.mensagem;
        }
      }
    }else{
      if(st){st.className='dl-mf-status err';st.textContent='Não foi possível colocar na Steam: '+((r&&r.error)||'sem manifest disponível para este jogo.');}
    }
  }catch(e){
    if(st){st.className='dl-mf-status err';st.textContent='Falha de ligação: '+String((e&&e.message)||e);}
  }finally{
    _mfOcupado=false;
    if(bM)bM.disabled=false; if(bD)bD.disabled=false;
    if(mp){mp.classList.remove('a-processar');mp.classList.add('concluido');}
  }
}

function toggleDrawer(){
  const drawer=document.getElementById('dl-drawer'),btn=document.getElementById('btn-download-hero'),overlay=document.getElementById('hero-dl-overlay');
  _drawerOpen=!_drawerOpen;
  drawer.classList.toggle('open',_drawerOpen);
  btn.classList.toggle('active',_drawerOpen);
  overlay.classList.toggle('visible',_drawerOpen);
  if(_drawerOpen&&_gameData){
    // O manifest começa a ser procurado ao abrir a gaveta; o "Colocar na
    // Steam" encontra-o pronto em vez de esperar pela procura toda.
    if(_gameId) api('/api/manifest/preparar/'+encodeURIComponent(String(_gameId)),{method:'POST',body:JSON.stringify({profileId:_profileId()})}).catch(()=>{});
    document.getElementById('hero-dl-overlay-title').textContent='Download';
    document.getElementById('hero-dl-overlay-sub').textContent=_gameData.name||'';

    if(_versions&&_versions.length){renderDownloadSources(_versions);}

    const dirInput=document.getElementById('dl-dir-input');
    if(dirInput&&!dirInput.value&&!_dlDir){
      const def=_downloadConfigSettings.defaultDir;
      if(def){dirInput.value=def;_dlDir=def;}
    }
  }
}

function setGallery(idx){
  renderGalleryWidget();
  if(!_galleryImgs.length)return;
  idx=((idx%_galleryImgs.length)+_galleryImgs.length)%_galleryImgs.length;_galleryIdx=idx;
  const main=document.getElementById('gallery-main');
  if(main){main.style.opacity='0';setTimeout(()=>{main.src=_galleryImgs[idx];main.style.opacity='1';},150);}
  document.querySelectorAll('.g-thumb').forEach((t,i)=>t.classList.toggle('active',i===idx));
  const counter=document.getElementById('gallery-counter');if(counter)counter.textContent=(idx+1)+' / '+_galleryImgs.length;
}
function galleryNav(dir){setGallery(_galleryIdx+dir);}
function openLightbox(){document.getElementById('lightbox-img').src=_galleryImgs[_galleryIdx]||'';document.getElementById('lightbox').classList.add('open');}
function openLightboxAt(idx){_galleryIdx=idx;openLightbox();}
function closeLightbox(){document.getElementById('lightbox').classList.remove('open');}

function sobreSetGallery(idx){
  const hasT=!!_sobreTrailer, total=_galleryImgs.length+(hasT?1:0);
  if(!total)return;
  idx=((idx%total)+total)%total;_sobreIdx=idx;
  const isTrailer=hasT&&idx===0;
  const vid=document.getElementById('sobre-gallery-video');
  const main=document.getElementById('sobre-gallery-main');
  if(vid&&!isTrailer){try{vid.pause();}catch(_e){}}
  if(vid){
    vid.style.display=isTrailer?'':'none';
    // Ensure video is muted when shown in gallery, only unmute on user interaction
    if(isTrailer){
      try{vid.muted=true;vid.pause();}catch(_e){}
    }
  }
  const cov=document.getElementById('sobre-trailer-cover');
  if(cov){
    if(isTrailer){ if(_gameId)cov.style.backgroundImage="url('/api/img?appid="+_gameId+"&type=library_hero')"; cov.style.display=''; }
    else cov.style.display='none';
  }
  if(main){
    if(isTrailer){main.style.display='none';}
    else{const j=hasT?idx-1:idx;_galleryIdx=j;main.style.display='';main.style.opacity='0';setTimeout(()=>{main.src=_galleryImgs[j];main.style.opacity='1';},150);}
  }
  document.querySelectorAll('#sobre-thumbs-row .sobre-thumb').forEach((t,i)=>t.classList.toggle('active',i===idx));
  const counter=document.getElementById('sobre-counter');if(counter)counter.textContent=(idx+1)+' / '+total;
}
function sobreNav(dir){sobreSetGallery(_sobreIdx+dir);}
/* O som dos trailers.
 *
 * A Steam serve o audio dos trailers numa faixa separada do manifesto HLS, e a
 * build "light" do hls.js que o Ludus traz não tem o controlador de faixas
 * alternativas. Confirmei a correr: com o manifesto da Steam carregado, o
 * `hls.audioTracks` fica a zero e o vídeo não descodifica um único byte de
 * audio, com o volume a 1 e sem mudo.
 *
 * Ate haver aqui uma build completa do hls.js -- que e a correcção limpa --,
 * toca-se a playlist de audio num `<audio>` a par do vídeo. Sao dois fluxos
 * do mesmo pacote, portanto arrancam juntos; o que os pode separar e o vídeo
 * engasgar-se a carregar, e para isso ha a correcção de desvio mais abaixo.
 */

// Meio decimo de segundo. Abaixo disto ninguem nota o desvio, e corrigir de
// mais e pior do que o desvio: cada correcção ouve-se como um salto.
var TRAILER_DESVIO_MAX = 0.18;

/* O que o leitor de trailers pode guardar.
 *
 * Com os valores de origem, abrir a página de um jogo descarregava logo 20
 * segundos em 1080p e guardava tudo o que já tinha passado: perto de 120 MB por
 * um vídeo que quase sempre ninguém põe a tocar. Agora só se lê o manifesto; o
 * vídeo em si começa a descer no play, no tamanho da caixa onde se vê.
 */
function trailerOpcoesHls(){
  return {
    autoStartLoad:false,
    capLevelToPlayerSize:true,
    maxBufferLength:10,
    maxMaxBufferLength:15,
    maxBufferSize:12*1000*1000,
    backBufferLength:4
  };
}

function trailerLargarAudio(v){
  if(!v||!v._audio)return;
  try{if(v._audio._hls){v._audio._hls.destroy();}}catch(_e){}
  try{v._audio.pause();v._audio.remove();}catch(_e){}
  if(v._audioSync){clearInterval(v._audioSync);v._audioSync=null;}
  v._audio=null;
}

function trailerLigarAudio(v){
  if(!v||!v._audioUrl||v._audio)return;
  var a=document.createElement('audio');
  a.preload='auto';
  a.crossOrigin='anonymous';
  // Nao entra no DOM visível: e um altifalante, não um controlo. Os controlos
  // que a pessoa ve são os do vídeo, e e o vídeo que manda.
  a.style.display='none';
  document.body.appendChild(a);

  if(window.Hls&&window.Hls.isSupported()){
    var h=new window.Hls(Object.assign(trailerOpcoesHls(),{autoStartLoad:true}));
    // Se o audio falhar, o trailer continua a ver-se. Um trailer mudo e pior
    // do que um com som, mas e muito melhor do que nenhum.
    h.on(window.Hls.Events.ERROR,function(_e,d){if(d&&d.fatal)trailerLargarAudio(v);});
    h.loadSource(v._audioUrl);h.attachMedia(a);
    a._hls=h;
  }else if(a.canPlayType('application/vnd.apple.mpegurl')){
    a.src=v._audioUrl;
  }else{
    a.remove();return;
  }

  v._audio=a;
  a.muted=v.muted;
  a.volume=v.volume;
  if(!v.paused){a.currentTime=v.currentTime;a.play().catch(function(){});}

  // O vídeo manda: tudo o que lhe acontece acontece ao audio a seguir. Os
  // ouvintes ficam presos ao elemento e não ao par: ligar o audio duas vezes
  // -- e liga-se, porque a fonte pode ser trocada -- empilhava copias de cada
  // um, e cada copia mandava no `v._audio` do momento.
  //
  // Nao ha ouvinte de `emptied`. Havia, e era um tiro no próprio pe: trocar
  // de fonte remove o `src`, o que dispara `emptied`, o que desligava o audio
  // que se acabara de ligar.
  if(!v._audioLigado){
    v._audioLigado=true;
    v.addEventListener('play',function(){var s=v._audio;if(!s)return;s.currentTime=v.currentTime;s.play().catch(function(){});});
    v.addEventListener('pause',function(){var s=v._audio;if(s)try{s.pause();}catch(_e){}});
    v.addEventListener('seeking',function(){var s=v._audio;if(s)try{s.currentTime=v.currentTime;}catch(_e){}});
    v.addEventListener('ratechange',function(){var s=v._audio;if(s)try{s.playbackRate=v.playbackRate;}catch(_e){}});
    v.addEventListener('volumechange',function(){var s=v._audio;if(s){s.volume=v.volume;s.muted=v.muted;}});
  }

  // O vídeo pode engasgar-se a carregar e o audio não. Duas vezes por segundo
  // chega para nunca se ouvir desencontrado, e e barato.
  if(v._audioSync)clearInterval(v._audioSync);
  v._audioSync=setInterval(function(){
    if(!v._audio||v.paused)return;
    var desvio=v._audio.currentTime-v.currentTime;
    if(Math.abs(desvio)>TRAILER_DESVIO_MAX){
      try{v._audio.currentTime=v.currentTime;}catch(_e){}
    }
  },500);
}

/* O MP4 progressivo.
 *
 * Nao vem da Steam: e adivinhado a partir do id do filme
 * (`store_trailers/<id>/movie480.mp4`). Para uns jogos existe -- e ai o
 * trailer tem som sem mais nada -- e para outros da 404 e cai-se no HLS, que
 * precisa da faixa de audio a parte. Era essa a diferença que fazia o som
 * parecer aleatorio.
 */
function trailerUseMp4(v,url){
  if(v._hls){try{v._hls.destroy();}catch(_e){}v._hls=null;}
  // O MP4 traz o som dentro do ficheiro. Deixar o par a tocar dava o audio
  // duas vezes, ligeiramente desencontrado -- que soa pior do que não ter som.
  trailerLargarAudio(v);
  v._usingHls=false;
  if(v.getAttribute('src')!==url)v.setAttribute('src',url);
}

function trailerAudioAoInteragir(v){
  if(!v||v._audioEspera)return;
  v._audioEspera=true;
  const ligar=function(){
    if(v.muted&&v.paused)return;
    v.removeEventListener('play',ligar);v.removeEventListener('volumechange',ligar);
    trailerLigarAudio(v);
  };
  v.addEventListener('play',ligar);
  v.addEventListener('volumechange',ligar);
}

function trailerUseHls(v,url){
  if(!url)return false;
  if(window.Hls&&window.Hls.isSupported()){
    v.removeAttribute('src');
    const h=new window.Hls(trailerOpcoesHls());
    h.on(window.Hls.Events.ERROR,function(_ev,d){if(d&&d.fatal)sobreTrailerFailed();});
    h.loadSource(url);h.attachMedia(v);
    v._hls=h;v._usingHls=true;
    const arrancar=function(){
      v.removeEventListener('play',arrancar);
      if(v._hls===h)h.startLoad(-1);
    };
    v.addEventListener('play',arrancar);
    if(!v.paused)arrancar();
    // O áudio não se descarrega antes de alguém querer ver o trailer, mas
    // liga-se seja qual for o play: o da capa ou o dos controlos do próprio
    // vídeo. Só com o da capa, quem usasse os controlos ficava sem som.
    trailerAudioAoInteragir(v);
    return true;
  }
  // Safari e outros com HLS nativo
  if(v.canPlayType('application/vnd.apple.mpegurl')){
    v.setAttribute('src',url);v._usingHls=true;
    return true;
  }
  return false;
}

// Se o MP4 não existir para este jogo, tenta o HLS antes de desistir.
function trailerSourceFailed(){
  const v=document.getElementById('sobre-gallery-video');
  if(v&&!v._usingHls&&v._hlsUrl&&trailerUseHls(v,v._hlsUrl)){
    try{v.play();}catch(_e){}
    return;
  }
  sobreTrailerFailed();
}

function sobrePlayTrailer(){
  const v=document.getElementById('sobre-gallery-video');
  const c=document.getElementById('sobre-trailer-cover');
  if(c)c.style.display='none';
  if(!v)return;
  try{v.muted=false;v.volume=1;}catch(_e){}
  // So ligar audio quando usuario clicar no trailer
  trailerLigarAudio(v);
  const p=v.play();
  if(p&&p.catch)p.catch(function(){
    // Alguns motores recusam arrancar com som; toca sem som e deixa os
    // controlos do próprio vídeo activar o áudio.
    try{v.muted=true;v.play();}catch(_e){}
  });
}
function sobreTrailerFailed(){
  if(!_sobreTrailer)return;
  _sobreTrailer='';
  const vid=document.getElementById('sobre-gallery-video');
  if(vid){trailerLargarAudio(vid);if(vid._hls){try{vid._hls.destroy();}catch(_e){}vid._hls=null;}try{vid.pause();}catch(_e){}vid.style.display='none';vid.removeAttribute('src');}
  const cov=document.getElementById('sobre-trailer-cover');
  if(cov)cov.style.display='none';
  const sr=document.getElementById('sobre-thumbs-row');
  if(sr)sr.innerHTML=_galleryImgs.slice(0,5).map((img,i)=>`<img class="sobre-thumb" src="${esc(_capturaPequena(img))}" alt="" loading="lazy" onclick="sobreSetGallery(${i})" onerror="this.style.display='none'">`).join('');
  sobreSetGallery(0);
}

let _heroCtrlActiveId=null;
function _getFirstActiveId(){
  return Object.keys(_dlState).find(id=>['downloading','paused','starting','resolving'].includes(_dlState[id]?.status))||null;
}
async function heroCtrlPause(){
  const id=_heroCtrlActiveId||_getFirstActiveId();if(!id)return;
  const dl=_dlState[id];
  if(!dl)return;
  if(dl.status==='paused'){
    await dlAction(id,'resume');
  } else {
    await dlAction(id,'pause');
  }
}
async function heroCtrlCancel(){
  const id=_heroCtrlActiveId||_getFirstActiveId();if(!id)return;
  if(!confirm('Cancel the download?'))return;
  await dlAction(id,'cancel');
}
async function heroCtrlRemove(){
  const id=_heroCtrlActiveId;if(!id)return;
  await dlAction(id,'remove');
  _heroCtrlActiveId=null;
  const heroMon=document.getElementById('dl-hero-monitor');
  if(heroMon)heroMon.classList.remove('active');
}
function _updateHeroCtrlBtn(list){
  const pauseBtn=document.getElementById('dl-hero-pause-btn');
  const controlsWrap=document.getElementById('dl-hero-controls');
  const removeWrap=document.getElementById('dl-hero-remove-wrap');
  if(!pauseBtn)return;

  const cancelled=(list||[]).find(d=>d.status==='cancelled');
  if(cancelled){
    _heroCtrlActiveId=cancelled.id;
    if(controlsWrap)controlsWrap.style.display='none';
    if(removeWrap)removeWrap.classList.add('visible');
    return;
  }
  if(removeWrap)removeWrap.classList.remove('visible');
  if(controlsWrap)controlsWrap.style.display='';

  const primary=(list||[]).find(d=>['downloading','paused','starting','resolving'].includes(d.status));
  if(!primary){_heroCtrlActiveId=null;return;}
  _heroCtrlActiveId=primary.id;
  if(primary.status==='paused'){
    pauseBtn.className='dl-hero-ctrl-btn resume';
    pauseBtn.innerHTML=`<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg> Retomar`;
  } else {
    pauseBtn.className='dl-hero-ctrl-btn pause';
    pauseBtn.innerHTML=`<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg> Pausar`;
  }
}

// ── A página é uma só ───────────────────────────────────────────────────────
//
// As secções (Sobre, Revisões, Requisitos...) estão todas à vista, umas por
// baixo das outras; a barra de cima fica presa ao topo e serve de índice: um
// clique leva lá, e o scroll diz em qual se está. Uma secção sem nada (um jogo
// sem conquistas) esconde-se com o separador dela.

function _secaoDe(name){
  // A galeria grande já está no topo da página; o «Ver tudo» leva até ela.
  if(name==='galeria') return document.getElementById('sobre-gallery-carousel-widget')||document.getElementById('panel-galeria');
  return document.getElementById('panel-'+name);
}
function _margemDoTopo(){
  const nav=document.getElementById('content-tabs');
  if(!nav) return 0;
  return (parseFloat(getComputedStyle(nav).top)||0)+nav.offsetHeight+14;
}
function _marcarSeparador(name){
  document.querySelectorAll('.content-tab').forEach(t=>t.classList.toggle('active',t.dataset.sec===name));
}
let _rolarPara='', _rolarAte=0;
function switchTab(name,btn){
  const alvo=_secaoDe(name);
  if(!alvo) return;
  _marcarSeparador(name);
  // Enquanto o scroll suave corre, o separador marcado é o que se escolheu.
  _rolarPara=name; _rolarAte=Date.now()+900;
  const topo=alvo.getBoundingClientRect().top+window.scrollY-_margemDoTopo();
  window.scrollTo({top:Math.max(0,topo),behavior:'smooth'});
  // Os ícones que esperavam por ser vistos passam a poder sê-lo.
  if(window._observarIcones) window._observarIcones(alvo);
  if(name==='reviews') carregarAnalisesUmaVez();
}
function _seccoesSincronizar(){
  document.querySelectorAll('.content-tab[data-sec]').forEach(t=>{
    const painel=document.getElementById('panel-'+t.dataset.sec);
    if(painel&&t.dataset.sec!=='galeria') painel.hidden=t.style.display==='none';
  });
}
function _seccaoActual(){
  if(Date.now()<_rolarAte){ _marcarSeparador(_rolarPara); return; }
  const limite=_margemDoTopo()+40;
  let actual='sobre';
  const visiveis=[...document.querySelectorAll('.content-tab[data-sec]')].filter(t=>t.dataset.sec!=='galeria'&&t.style.display!=='none');
  for(const t of visiveis){
    const el=_secaoDe(t.dataset.sec);
    if(el&&!el.hidden&&el.getBoundingClientRect().top<=limite) actual=t.dataset.sec;
  }
  // No fim da página, a última secção conta mesmo que seja curta.
  if(window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-4&&visiveis.length) actual=visiveis[visiveis.length-1].dataset.sec;
  _marcarSeparador(actual);
}
(function _paginaContinua(){
  const nav=document.getElementById('content-tabs');
  if(!nav) return;
  _seccoesSincronizar();
  // Os separadores aparecem quando os dados chegam (`style.display=''`).
  new MutationObserver(_seccoesSincronizar).observe(nav,{attributes:true,subtree:true,attributeFilter:['style']});
  // No máximo uma vez a cada 80 ms; o último scroll conta sempre.
  let espera=0, ultima=0;
  const rever=()=>{ ultima=Date.now(); _seccaoActual(); nav.classList.toggle('presa',nav.getBoundingClientRect().top<=(parseFloat(getComputedStyle(nav).top)||0)+1); };
  window.addEventListener('scroll',()=>{
    clearTimeout(espera);
    if(Date.now()-ultima>80) rever(); else espera=setTimeout(rever,90);
  },{passive:true});
})();
function switchReq(name,btn){
  document.querySelectorAll('.req-tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.req-panel').forEach(p=>p.classList.remove('active'));
  btn.classList.add('active');document.getElementById('req-panel-'+name).classList.add('active');
}
function toggleDesc(){
  const desc=document.getElementById('game-desc'),btn=document.getElementById('desc-toggle'),expanded=desc.classList.toggle('expanded');
  btn.innerHTML=expanded?`<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"/></svg> Ler menos`:`<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg> Ler mais`;
}

function openSteam(){if(_steamUrl)window.open(_steamUrl,'_blank');}
// Volta à página de onde se veio (js/voltar.js); a loja só quando não há nenhuma.
function goBack(){if(window.LudusVoltar&&window.LudusVoltar.voltar())return;window.location.replace('/catalogue');}
function openGame(id){window.location.replace('/details?id='+id);}

document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    // Tratado aqui: o Esc global (js/voltar.js) não volta a agir.
    e.preventDefault();
    if(document.getElementById('lightbox').classList.contains('open')){closeLightbox();return;}
    if(_drawerOpen){toggleDrawer();return;}
    goBack();
  }
  if(e.key==='ArrowLeft')setGallery(_galleryIdx-1);
  if(e.key==='ArrowRight')setGallery(_galleryIdx+1);
});

(function(){
  const NUM_BARS=90, BAR_GAP=1, SCALE_MAX=600e6, BAR_RADIUS=10;
  let netData=Array.from({length:NUM_BARS},()=>0);
  let diskData=Array.from({length:NUM_BARS},()=>0);
  let peak=0;

  function formatBitrate(bps){
    if(bps<1)return '0 bps';
    const units=['bps','Kbps','Mbps','Gbps'];let i=0,v=bps;
    while(v>=1000&&i<units.length-1){v/=1000;i++;}
    return `${v.toFixed(1)} ${units[i]}`;
  }

  window.updateNetmon=function(list){
    const active=(list||[]).filter(dl=>['downloading','starting','resolving','paused','cancelled'].includes(dl.status));
    const heroMon=document.getElementById('dl-hero-monitor');

    if(!active.length){
      if(heroMon)heroMon.classList.remove('active');
      _updateHeroCtrlBtn([]);
      return;
    }
    if(heroMon)heroMon.classList.add('active');
    _updateHeroCtrlBtn(active);

    const totalBytesPerSec=active.filter(dl=>dl.status!=='paused').reduce((sum,dl)=>sum+(Number(dl.speedBps)||0),0);
    const netBps=totalBytesPerSec*8;
    const diskBps=netBps;

    netData.shift();netData.push(netBps);
    if(netBps>peak)peak=netBps;
    diskData.shift();diskData.push(diskBps);

    const primary=active[0];
    const pct=Number(primary.percentExact??primary.percent??primary.progress??0);
    const gameEl=document.getElementById('dl-hero-game');
    const barEl=document.getElementById('dl-hero-bar');
    const pctEl=document.getElementById('dl-hero-pct');
    const speedEl=document.getElementById('dl-hero-speed');
    const etaEl=document.getElementById('dl-hero-eta');
    const countEl=document.getElementById('dl-hero-count');
    const heroNetEl=document.getElementById('dl-hero-net');
    const heroPeakEl=document.getElementById('dl-hero-peak');
    const heroDiskEl=document.getElementById('dl-hero-disk');
    const phase=dlPhase(primary);
    const titleEl=document.getElementById('dl-hero-title');
    if(titleEl)titleEl.textContent=phase.title;
    if(gameEl)gameEl.textContent=primary.title||primary.game||primary.name||'—';
    if(barEl)barEl.style.width=`${Math.min(pct,100)}%`;
    if(pctEl)pctEl.textContent=pct===0 && primary.doneBytes && primary.totalBytes ? '<0.01%' : pct+'%';
    if(speedEl)speedEl.textContent=phase.settling?phase.detail:formatBitrate(netBps);
    if(etaEl)etaEl.textContent=primary.eta&&String(primary.eta).trim()?primary.eta:'—';
    if(countEl)countEl.textContent=`${active.length}`;
    if(heroNetEl)heroNetEl.textContent=formatBitrate(netBps);
    if(heroPeakEl)heroPeakEl.textContent=formatBitrate(peak);
    if(heroDiskEl)heroDiskEl.textContent=formatBitrate(diskBps);

    const heroCanvas=document.getElementById('dl-hero-canvas');
    if(heroCanvas){
      const dpr=window.devicePixelRatio||1;
      const rect=heroCanvas.getBoundingClientRect();
      if(heroCanvas.width!==Math.round(rect.width*dpr)){
        heroCanvas.width=Math.max(1,rect.width*dpr);
        heroCanvas.height=Math.max(1,rect.height*dpr);
      }
      const hctx=heroCanvas.getContext('2d');
      hctx.setTransform(dpr,0,0,dpr,0,0);
      const w=rect.width,h=rect.height;
      hctx.clearRect(0,0,w,h);
      const maxVal=Math.max(peak,SCALE_MAX);
      const barWidth=w/NUM_BARS;
      for(let i=0;i<NUM_BARS;i++){
        const barHeight=Math.max((netData[i]/maxVal)*h*0.85,1);
        const x=i*barWidth;
        const bw=Math.max(barWidth-BAR_GAP*2,1);
        const r=Math.min(BAR_RADIUS,bw/2,barHeight);
        const gradient=hctx.createLinearGradient(0,h-barHeight,0,h);
        gradient.addColorStop(0,'rgba(96,165,250,0.9)');
        gradient.addColorStop(1,'rgba(37,99,235,0.15)');
        hctx.fillStyle=gradient;
        hctx.beginPath();
        if(hctx.roundRect){hctx.roundRect(x+BAR_GAP,h-barHeight,bw,barHeight,[r,r,0,0]);}
        else{hctx.rect(x+BAR_GAP,h-barHeight,bw,barHeight);}
        hctx.fill();
      }
      hctx.beginPath();hctx.lineWidth=2;hctx.strokeStyle='#4ade80';
      hctx.shadowColor='rgba(74,222,128,0.5)';hctx.shadowBlur=8;
      for(let i=0;i<NUM_BARS;i++){
        const y=h-(diskData[i]/maxVal)*h*0.85;
        const x=i*barWidth+barWidth/2;
        if(i===0)hctx.moveTo(x,y);else hctx.lineTo(x,y);
      }
      hctx.stroke();hctx.shadowBlur=0;
    }
  };
})();

(function(){
  'use strict';

  var _svGameId   = null;
  var _svGameName = null;
  var _svFolders  = [];
  var _svAchs     = [];
  var _svScanDone = false;
  var _svScanTimeoutId = null;

  function _achSetLabel(text){
    var lbl = document.getElementById('ach-watcher-label');
    if(lbl) lbl.textContent = text;
  }

  // De onde vieram as conquistas que estao marcadas.
  //
  // Era escrito nos dois sitios que montam a etiqueta, e os dois olhavam so
  // para o prefixo `emu:` -- o das pastas dos cracks. As que vem do proprio
  // cliente Steam tem `source: 'steam'` e nao apareciam em lado nenhum: a
  // pagina dizia "inicia o jogo para detetar conquistas" com 26 ja marcadas
  // no ecra.
  function _achOrigens(lista){
    var vistas = {};
    (lista || []).forEach(function(a){
      if(!a.achieved) return;
      var fonte = a.source || '';
      if(fonte.indexOf('emu:') === 0) vistas[fonte.replace('emu:','')] = 1;
      else if(fonte === 'steam')      vistas['Steam'] = 1;
    });
    return Object.keys(vistas);
  }

  function svInit(gameId, gameName){
    if(_svGameId === gameId && _svScanDone) return;
    _svGameId   = gameId;
    _svGameName = gameName;
    svCheckSteamKey();
    svRefreshFolders();
    svListBackups();

    _achEnsureWatcherBar();
    _achConnectSSE();

    _svAutoScan();
  }
  window.svInit = svInit;

  function _svAutoScan(){
    if(!_svGameId) return;
    var prog = document.getElementById('sv-ach-progress');
    if(prog) prog.textContent = 'A carregar conquistas\u2026';
    _achSetLabel('A inicializar watcher\u2026');

    if(_svScanTimeoutId) clearTimeout(_svScanTimeoutId);
    _svScanTimeoutId = setTimeout(function(){
      _achSetLabel('Watcher pronto \u2014 sem resposta do scan, tenta novamente em Scan');
    }, 15000);

    fetch('/api/achievements/' + _svGameId)
      .then(function(r){ return r.json(); })
      .then(function(d){
        var localAchs = d.achievements || [];

        return fetch('/api/ach-watcher/scan', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({steamId: String(_svGameId)})
        }).then(function(r){ return r.json(); })
          .then(function(scanData){
            clearTimeout(_svScanTimeoutId);
            var scanAchs = scanData.achievements || [];
            if(scanAchs.length){

              var localMap = {};
              localAchs.forEach(function(a){ localMap[a.id || a.name] = a; });
              scanAchs.forEach(function(a){
                var key = a.id || a.name;
                var local = localMap[key];
                if(local && local.achieved && !a.achieved){
                  a.achieved    = true;
                  a.unlocked_at = local.unlocked_at;
                  a.source      = local.source || a.source;
                }
              });
              _svAchs = scanAchs;
            } else {

              _svAchs = localAchs;
            }
            _svScanDone = true;
            svRenderAchs();
            var unlocked = _svAchs.filter(function(a){ return a.achieved; }).length;
            if(prog) prog.textContent = _svAchs.length
              ? unlocked + ' / ' + _svAchs.length + ' desbloqueadas'
              : 'No achievements found for this game.';

            if(_svAchs.length){
              var emus = _achOrigens(_svAchs);
              _achSetLabel(emus.length
                ? unlocked + '/' + _svAchs.length + ' desbloqueadas (' + emus.join(', ') + ')'
                : 'Watcher pronto \u2014 inicia o jogo para detetar conquistas em tempo real');
            } else if(scanData && scanData.ok === false){

              _achSetLabel('Watcher pronto \u2014 nao foi possivel obter conquistas da Steam agora, tenta Scan novamente');
            } else {
              _achSetLabel('Watcher pronto \u2014 sem dados de conquistas para este jogo');
            }
          }).catch(function(){
            clearTimeout(_svScanTimeoutId);

            _svAchs = localAchs;
            _svScanDone = true;
            svRenderAchs();
            if(prog) prog.textContent = localAchs.length
              ? localAchs.filter(function(a){return a.achieved;}).length + ' / ' + localAchs.length + ' desbloqueadas (dados locais)'
              : 'No achievements found.';
            _achSetLabel(localAchs.length
              ? 'Watcher pronto \u2014 a mostrar dados locais (scan falhou)'
              : 'Watcher pronto \u2014 scan falhou, tenta novamente em Scan');
          });
      }).catch(function(){
        clearTimeout(_svScanTimeoutId);
        if(prog) prog.textContent = 'Could not load the achievements.';
        _achSetLabel('Watcher pronto \u2014 erro ao contactar o servidor');
      });
  }

  /* Põe o `src` nos ícones só quando eles se aproximam do ecrã.
   *
   * Setenta ícones de conquistas são setenta pedidos ao CDN da Steam, e num
   * jogo grande eram 71 — mais de metade de tudo o que a página pedia. A
   * grelha está abaixo da dobra e muita gente nunca chega lá.
   *
   * A margem de 600 px é o que faz isto passar despercebido: quem faz
   * scroll até às conquistas já as encontra carregadas, e quem não faz
   * nunca as pede. É o mesmo padrão que o `_ensureCardObserver` da loja usa
   * para as capas.
   */
  // ---- inicio do carregamento tardio dos icones ----
  var _obsIcones = null;
  var _obsIconesServiu = false;   // já promoveu pelo menos um ícone

  function _promoverIcones(alvos){
    Array.prototype.forEach.call(alvos, function(i){
      if (!i.dataset.src) return;
      i.src = i.dataset.src;
      delete i.dataset.src;
    });
  }

  function _observarIcones(raiz){
    var alvos = (raiz || document).querySelectorAll('img[data-src]');
    if (!alvos.length) return;
    if (!('IntersectionObserver' in window)) {
      // Sem observador, carrega tudo — que é o que acontecia antes.
      _promoverIcones(alvos);
      return;
    }
    if (!_obsIcones) {
      _obsIcones = new IntersectionObserver(function(entradas){
        for (var k = 0; k < entradas.length; k++) {
          var e = entradas[k];
          if (!e.isIntersecting) continue;
          _obsIcones.unobserve(e.target);
          if (e.target.dataset.src) {
            e.target.src = e.target.dataset.src;
            delete e.target.dataset.src;
            _obsIconesServiu = true;
          }
        }
      }, { rootMargin: '600px 0px', threshold: 0 });
    }
    Array.prototype.forEach.call(alvos, function(i){ _obsIcones.observe(i); });

    // Rede de segurança.
    //
    // Um `IntersectionObserver` só reporta quando a página está mesmo a ser
    // desenhada: numa janela minimizada, ou com a viewport a zero, nunca
    // dispara e os ícones ficavam eternamente em branco. Apanhei isto a
    // medir — a janela estava escondida e eu dei a culpa ao código.
    //
    // Só entra em acção se o observador não tiver servido nem um ícone, que
    // é o sinal de que não está a funcionar. Se ele estiver a promover
    // normalmente, isto fica quieto e a poupança mantém-se.
    var caixa = (!raiz || raiz.nodeType === 9) ? document.body : raiz;
    setTimeout(function(){
      if (_obsIconesServiu) return;
      if (!caixa || caixa.offsetParent === null) return;  // continua escondida
      _promoverIcones(caixa.querySelectorAll('img[data-src]'));
    }, 2500);
  }
  // ---- fim do carregamento tardio dos icones ----

  function svRenderAchs(){
    var grid = document.getElementById('ach-ludus-grid');
    if(!grid) return;

    var unlocked = _svAchs.filter(function(a){ return a.achieved; }).length;
    var total    = _svAchs.length;
    var pct      = total ? Math.round(unlocked / total * 100) : 0;

    var pwrap = document.getElementById('ach-progress-wrap');
    var pfill = document.getElementById('ach-progress-fill');
    var pval  = document.getElementById('ach-progress-val');
    if(pwrap) pwrap.style.display = total ? '' : 'none';
    if(pfill){

      setTimeout(function(){ pfill.style.width = pct + '%'; }, 80);
    }
    if(pval) pval.textContent = unlocked + ' / ' + total + ' (' + pct + '%)';

    var achWidget = document.getElementById('ach-widget');
    if(achWidget && total > 0){
      achWidget.style.display = '';
      var pctEl = document.getElementById('ach-pct-inner');
      if(pctEl) pctEl.textContent = pct + '%';
      var circleEl = document.getElementById('ach-circle');
      if(circleEl) circleEl.style.background =
        'conic-gradient(var(--accent-blue) 0% ' + pct + '%, rgba(255,255,255,0.08) ' + pct + '% 100%)';
      var iconsEl = document.getElementById('ach-icons-preview');
      if(iconsEl){
        var recent = _svAchs
          .filter(function(a){ return a.achieved && (a.icon || a.icon_gray); })
          .sort(function(a,b){ return (b.unlocked_at||0) - (a.unlocked_at||0); })
          .slice(0, 4);
        iconsEl.innerHTML = recent.map(function(a){
          return '<img class="ach-preview-icon" src="' + (a.icon||a.icon_gray)
            + '" alt="' + esc(a.name||'') + '" onerror="this.style.display=\'none\'">';
        }).join('');
      }
    }

    if(!_svAchs.length){
      grid.innerHTML = '<div class="sv-no-backups">No achievements found.<br>'
        + '<small style="color:var(--text-muted)">Click Scan to look for emulator files, or Steam to sync.</small></div>';
      return;
    }

    var sorted = _svAchs.slice().sort(function(a, b){
      if(a.achieved && !b.achieved) return -1;
      if(!a.achieved && b.achieved) return 1;
      if(a.achieved && b.achieved) return (b.unlocked_at||0) - (a.unlocked_at||0);
      return (a.name||'').localeCompare(b.name||'');
    });

    grid.innerHTML = sorted.map(function(a){
      var isUnlocked = !!a.achieved;

      var iconSrc = isUnlocked
        ? (a.icon || a.icon_gray || '')
        : (a.icon_gray || a.icon || '');
      // `lazy` + `async`: são setenta ícones num jogo com muitas conquistas,
      // e a grelha está toda abaixo da dobra. Sem isto, abrir a página de um
      // jogo disparava setenta pedidos ao CDN da Steam de uma vez — medi 71
      // no Cyberpunk — e as imagens que se vêem mesmo ficavam atrás deles na
      // fila. É daí a impressão de que clicar num jogo é lento.
      // `data-src` e não `src`: quem o promove é o `_observarIcones`.
      //
      // Comecei por pôr `loading="lazy"`, que é o que parece óbvio, e medi
      // outra vez: os 71 pedidos continuaram todos. O limiar do Chrome é
      // generoso — carrega o que está a mais de mil pixels de distância — e
      // estes ícones têm altura zero enquanto o painel está fechado, o que
      // lhe tira a maneira de decidir. Com o observador a decisão é nossa.
      var iconHtml = iconSrc
        ? '<img data-src="' + iconSrc + '" alt="" decoding="async"'
          + ' onerror="this.parentElement.innerHTML=\'🏆\'">'
        : '🏆';

      var dateStr = '';
      if(isUnlocked && a.unlocked_at){
        var d = new Date(a.unlocked_at * 1000);
        dateStr = '<div class="ach-ludus-date">' + d.toLocaleDateString((window.LudusI18n?.locale||'en-GB')) + '</div>';
      }

      var badge = isUnlocked
        ? '<span class="ach-ludus-badge done">\u2713 Desbloqueada</span>'
        : '<span class="ach-ludus-badge locked">Bloqueada</span>';

      var actions = '';
      var isManual = (a.source || '') === 'manual';
      if(!isUnlocked && isManual){
        actions += '<button class="sv-btn" style="padding:5px 12px;font-size:11px" onclick="svUnlock(\''
          + esc(a.id || a.name) + '\')">Marcar</button>';
      }
      if(isManual){
        actions += '<button class="sv-btn danger" style="padding:5px 10px;font-size:11px;margin-left:4px" '
          + 'onclick="svDeleteAch(\'' + esc(a.id || a.name) + '\')">\u2715</button>';
      }

      return '<div class="ach-ludus-item ' + (isUnlocked ? '' : 'locked') + '">'
        + '<div class="ach-ludus-icon">' + iconHtml + '</div>'
        + '<div class="ach-ludus-info">'
          + '<div class="ach-ludus-name">' + esc(a.name || humanizeId(a.id) || 'Conquista') + '</div>'
          + (a.description ? '<div class="ach-ludus-desc">' + esc(a.description) + '</div>' : '')
          + dateStr
        + '</div>'
        + badge
        + (actions ? '<div style="display:flex;align-items:center;gap:4px;margin-left:8px;flex-shrink:0">' + actions + '</div>' : '')
        + '</div>';
    }).join('');

    // Os ícones ficam com `data-src`; é aqui que passam a ser vigiados.
    _observarIcones(grid);
  }
  window.svRenderAchs = svRenderAchs;
  window._observarIcones = _observarIcones;

  function svLoadAchievements(){
    _svScanDone = false;
    _svAutoScan();
  }
  window.svLoadAchievements = svLoadAchievements;

  window.svUnlock = function(achId){
    if(!_svGameId) return;
    fetch('/api/achievements/' + _svGameId + '/unlock', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({id: achId})
    }).then(function(){
      var a = _svAchs.find(function(x){ return x.id === achId || x.name === achId; });
      if(a){ a.achieved = true; a.unlocked_at = Date.now() / 1000; }
      svRenderAchs();
    }).catch(function(){});
  };

  window.svDeleteAch = function(achId){
    if(!_svGameId || !confirm('Remove this achievement?')) return;
    fetch('/api/achievements/' + _svGameId + '/delete', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({id: achId})
    }).then(function(){
      _svAchs = _svAchs.filter(function(a){ return a.id !== achId && a.name !== achId; });
      svRenderAchs();
    }).catch(function(){});
  };

  window.svAddAchievement = function(){
    var name = (document.getElementById('ach-new-name') || {}).value || '';
    var desc = (document.getElementById('ach-new-desc') || {}).value || '';
    if(!name.trim() || !_svGameId) return;
    fetch('/api/achievements/' + _svGameId + '/add', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({name: name.trim(), description: desc.trim()})
    }).then(function(r){ return r.json(); }).then(function(d){
      document.getElementById('ach-new-name').value = '';
      document.getElementById('ach-new-desc').value = '';
      if(d.achievement) _svAchs.push(d.achievement);
      svRenderAchs();
    }).catch(function(){});
  };

  function svCheckSteamKey(){
    fetch('/api/saves/steam-key')
      .then(function(r){ return r.json(); })
      .then(function(d){
        var row    = document.getElementById('sv-steam-row');
        var status = document.getElementById('sv-key-status');
        if(row) row.style.display = '';
        if(status){
          status.textContent = d.hasKey ? '\ud83d\udd11 Steam key configurada' : '\u26a0 Sem Steam key';
          status.style.color = d.hasKey ? 'var(--accent-play)' : 'var(--amber)';
        }
      }).catch(function(){});
  }

  window.svSyncSteam = function(){
    if(!_svGameId) return;
    var uid  = (document.getElementById('sv-steam-uid') || {}).value || '';
    var prog = document.getElementById('sv-ach-progress');
    if(prog) prog.textContent = 'A sincronizar com a Steam\u2026';
    fetch('/api/achievements/' + _svGameId + '/sync-steam', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({steamUserId: uid.trim()})
    }).then(function(r){ return r.json(); }).then(function(d){
      if(d.ok){
        if(prog) prog.textContent = 'Sincronizado! ' + d.unlocked + ' / ' + d.total + ' desbloqueadas.';
        _svScanDone = false;
        _svAutoScan();
      } else {
        if(prog) prog.textContent = 'Error: ' + (d.error || 'unknown');
      }
    }).catch(function(e){
      if(prog) prog.textContent = 'Network error: ' + e;
    });
  };

  window.achScan = function(){
    if(!_svGameId){ alert('Open a game first.'); return; }
    var lbl = document.getElementById('ach-watcher-label');
    var prog = document.getElementById('sv-ach-progress');
    if(lbl) lbl.textContent = 'A procurar ficheiros de emuladores\u2026';
    if(prog) prog.textContent = 'A procurar ficheiros de emuladores\u2026';
    fetch('/api/ach-watcher/scan', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({steamId: String(_svGameId)})
    }).then(function(r){ return r.json(); }).then(function(d){
      if(!d.ok){
        if(prog) prog.textContent = 'Error: ' + (d.error || 'unknown');
        if(lbl)  lbl.textContent  = 'Scan failed.';
        return;
      }
      var found    = d.achievements || [];
      var unlocked = found.filter(function(a){ return a.achieved; });
      var emus = _achOrigens(found);

      if(found.length){
        var merged = {};
        (_svAchs || []).forEach(function(a){ merged[a.id || a.name] = a; });
        found.forEach(function(a){
          var k = a.id || a.name;
          if(!merged[k] || (a.achieved && !merged[k].achieved)) merged[k] = a;
        });
        _svAchs = Object.values(merged);
        svRenderAchs();
      }

      var msg = found.length
        ? unlocked.length + ' / ' + found.length + ' desbloqueadas'
          + (emus.length ? ' (' + emus.join(', ') + ')' : '')
        : 'No achievements found for this game.';
      if(prog) prog.textContent = msg;
      if(lbl)  lbl.textContent  = emus.length
        ? '\u2b24 Emuladores detetados: ' + emus.join(', ')
        : 'Watcher pronto \u2014 inicia o jogo para detetar conquistas';

      var badges = document.getElementById('ach-emu-badges');
      if(badges) badges.innerHTML = emus.map(function(e){
        return '<span class="ach-emu-badge">' + e + '</span>';
      }).join('');
    }).catch(function(e){
      if(prog) prog.textContent = 'Network error: ' + e.message;
    });
  };

  window.achImport = function(){
    if(!_svGameId) return;
    var prog = document.getElementById('sv-ach-progress');
    if(prog) prog.textContent = 'A importar conquistas\u2026';
    fetch('/api/ach-watcher/merge-save', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({steamId: String(_svGameId), gameId: String(_svGameId)})
    }).then(function(r){ return r.json(); }).then(function(d){
      if(!d.ok){
        if(prog) prog.textContent = 'Error: ' + (d.error || 'unknown');
        return;
      }
      if(prog) prog.textContent = d.merged
        ? d.merged + ' achievements imported! (' + d.unlocked + '/' + d.total + ' unlocked)'
        : 'Nothing new to import (' + d.unlocked + '/' + d.total + ' already recorded)';
      _svScanDone = false;
      _svAutoScan();
    }).catch(function(e){ if(prog) prog.textContent = 'Error: ' + e.message; });
  };

  var _achWatcherActive   = false;
  var _achWatcherInterval = null;
  var _achSSE             = null;

  (function(){
    var style = document.createElement('style');
    style.textContent = [

      '#ach-watcher-bar{display:flex;align-items:center;gap:10px;background:rgba(90,60,255,0.08);border:1px solid rgba(90,60,255,0.2);border-radius:8px;padding:10px 14px;margin-bottom:12px;font-size:12px;flex-wrap:wrap}',
      '#ach-watcher-bar.active{background:rgba(55,214,122,0.08);border-color:rgba(55,214,122,0.25)}',
      '#ach-watcher-indicator{width:8px;height:8px;border-radius:50%;background:rgba(255,255,255,0.2);flex-shrink:0}',
      '#ach-watcher-indicator.pulse{background:#37d67a;animation:watcherPulse 1.8s ease-in-out infinite}',
      '@keyframes watcherPulse{0%,100%{opacity:1;box-shadow:0 0 0 0 rgba(55,214,122,0.5)}50%{opacity:0.7;box-shadow:0 0 0 6px rgba(55,214,122,0)}}',
      '#ach-watcher-label{flex:1;color:rgba(255,255,255,0.55);font-size:11px;letter-spacing:0.3px}',
      '#ach-watcher-bar.active #ach-watcher-label{color:rgba(55,214,122,0.85)}',
      '.ach-emu-badge{display:inline-block;padding:2px 8px;border-radius:3px;background:rgba(90,60,255,0.15);border:1px solid rgba(90,60,255,0.3);color:rgba(180,150,255,0.9);font-size:10px;margin-right:4px}',

      '.ach-ludus-item.locked .ach-ludus-icon img{filter:grayscale(1) brightness(.5)}',
      '.ach-ludus-item.locked{opacity:0.55}',
      '.ach-ludus-item:not(.locked){border-color:rgba(55,214,122,.35)!important}',
      '.ach-ludus-item:not(.locked) .ach-ludus-icon{border-color:rgba(55,214,122,.4);box-shadow:0 0 0 1px rgba(55,214,122,.2)}',
      '.ach-ludus-date{font-size:10px;color:var(--accent-play);margin-top:2px}',

      '.ach-toast{position:fixed;bottom:28px;right:28px;background:rgba(8,8,12,0.97);border:1px solid rgba(55,214,122,0.45);border-radius:12px;padding:16px 20px;display:flex;align-items:center;gap:16px;z-index:99999;min-width:300px;max-width:420px;box-shadow:0 8px 40px rgba(0,0,0,0.7),0 0 0 1px rgba(55,214,122,0.15);animation:achToastIn 0.4s cubic-bezier(.16,1,.3,1);pointer-events:none}',
      '@keyframes achToastIn{from{opacity:0;transform:translateX(40px) scale(0.92)}to{opacity:1;transform:translateX(0) scale(1)}}',
      '.ach-toast-icon{width:48px;height:48px;border-radius:10px;overflow:hidden;flex-shrink:0;background:rgba(55,214,122,0.12);display:flex;align-items:center;justify-content:center;font-size:26px;border:1px solid rgba(55,214,122,0.3)}',
      '.ach-toast-icon img{width:100%;height:100%;object-fit:cover}',
      '.ach-toast-body{flex:1;min-width:0}',
      '.ach-toast-label{font-size:9px;color:rgba(55,214,122,0.8);letter-spacing:1.8px;text-transform:uppercase;margin-bottom:4px;font-weight:700}',
      '.ach-toast-name{font-size:15px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ach-toast-desc{font-size:11px;color:rgba(255,255,255,0.45);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.ach-toast-game{font-size:10px;color:rgba(255,255,255,0.3);margin-top:2px}',
    ].join('');
    document.head.appendChild(style);
  })();

  function _achEnsureWatcherBar(){
    var panel = document.getElementById('panel-saves');
    if(!panel || document.getElementById('ach-watcher-bar')) return;
    var grid  = document.getElementById('ach-ludus-grid');
    var bar   = document.createElement('div');
    bar.id    = 'ach-watcher-bar';
    bar.innerHTML =
      '<div id="ach-watcher-indicator"></div>'
      + '<span id="ach-watcher-label">A inicializar watcher\u2026</span>'
      + '<span id="ach-emu-badges"></span>';
    if(grid && grid.parentNode) grid.parentNode.insertBefore(bar, grid);
    else panel.insertBefore(bar, panel.firstChild);
  }
  window._achEnsureWatcherBar = _achEnsureWatcherBar;

  function _achHandleUnlock(ach){
    _achShowToast(ach);

    var ex = _svAchs.find(function(a){ return a.id === ach.id || a.name === ach.name; });
    if(ex){
      ex.achieved    = true;
      ex.unlocked_at = ach.unlocked_at || (Date.now() / 1000);
      if(!ex.icon && ach.icon) ex.icon = ach.icon;
      if(!ex.icon_gray && ach.icon_gray) ex.icon_gray = ach.icon_gray;
    } else {
      _svAchs.push(ach);
    }
    svRenderAchs();

    if(_svGameId){
      fetch('/api/achievements/' + _svGameId + '/unlock', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({id: ach.id, name: ach.name, description: ach.description})
      }).catch(function(){});
    }

    var lbl = document.getElementById('ach-watcher-label');
    if(lbl) lbl.textContent = '\ud83c\udfc6 ' + (ach.name || ach.id) + ' desbloqueada!';
    setTimeout(function(){
      if(lbl){
        var unlocked = _svAchs.filter(function(a){ return a.achieved; }).length;
        lbl.textContent = '\u2b24 Watcher ativo \u2014 ' + unlocked + '/' + _svAchs.length + ' desbloqueadas';
      }
    }, 5000);
  }

  window.addEventListener('achievementUnlocked', function(e){
    if(e.detail) _achHandleUnlock(e.detail);
  });

  function _achConnectSSE(){
    if(_achSSE) return;
    try{
      _achSSE = new EventSource('/api/ach-watcher/events');
      _achSSE.addEventListener('achievement_unlocked', function(ev){
        try{ _achHandleUnlock(JSON.parse(ev.data)); }
        catch(e){ }
      });
      _achSSE.onerror = function(){
        _achSSE.close(); _achSSE = null;
        setTimeout(_achConnectSSE, 8000);
      };
    } catch(e){ }
  }
  window._achConnectSSE = _achConnectSSE;

  window.achStartWatcher = function(gameName, steamId){
    if(!steamId) return;
    fetch('/api/ach-watcher/start', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({gameName: gameName, steamId: String(steamId)})
    }).then(function(){
      _achWatcherActive = true;
      _achUpdateWatcherUI(true);
      if(_achWatcherInterval){ clearInterval(_achWatcherInterval); _achWatcherInterval = null; }
      _achConnectSSE();
    }).catch(function(e){ });
  };

  window.achStopWatcher = function(){
    _achWatcherActive = false;
    _achUpdateWatcherUI(false);
    if(_achWatcherInterval){ clearInterval(_achWatcherInterval); _achWatcherInterval = null; }
    if(_achSSE){ _achSSE.close(); _achSSE = null; }
    fetch('/api/ach-watcher/stop', {method: 'POST'}).catch(function(){});
  };

  function _achUpdateWatcherUI(active){
    var bar = document.getElementById('ach-watcher-bar');
    var ind = document.getElementById('ach-watcher-indicator');
    var lbl = document.getElementById('ach-watcher-label');
    if(!bar) return;
    bar.classList.toggle('active', active);
    if(ind) ind.classList.toggle('pulse', active);
    if(lbl){
      var unlocked = _svAchs.filter(function(a){ return a.achieved; }).length;
      lbl.textContent = active
        ? '\u2b24 Watcher ativo \u2014 ' + unlocked + '/' + _svAchs.length + ' desbloqueadas'
        : 'Watcher inativo \u2014 Scan para detetar conquistas dos emuladores';
    }
  }

  var _achToastTimeout = null;
  function _achShowToast(ach){
    var old = document.querySelector('.ach-toast');
    if(old) old.remove();
    if(_achToastTimeout) clearTimeout(_achToastTimeout);

    // Pedia o `/sons/notification.mp4`, que nunca existiu -- e o
    // `catch` engolia o erro, portanto as conquistas eram mudas.
    if(window.LudusSons) window.LudusSons.conquista();
    var icon = ach.icon || ach.icon_gray;
    var iconHtml = icon
      ? '<img src="' + icon + '" alt="" onerror="this.parentElement.textContent=\'\ud83c\udfc6\'">'
      : '\ud83c\udfc6';
    var toast = document.createElement('div');
    toast.className = 'ach-toast';
    toast.innerHTML =
      '<div class="ach-toast-icon">' + iconHtml + '</div>'
      + '<div class="ach-toast-body">'
        + '<div class="ach-toast-label">\ud83c\udfc6 Conquista Desbloqueada!</div>'
        + '<div class="ach-toast-name">' + esc(ach.name || ach.id || 'Conquista') + '</div>'
        + (ach.description ? '<div class="ach-toast-desc">' + esc(ach.description) + '</div>' : '')
        + (ach.gameName ? '<div class="ach-toast-game">' + esc(ach.gameName) + '</div>' : '')
      + '</div>';
    document.body.appendChild(toast);
    _achToastTimeout = setTimeout(function(){
      toast.style.transition = 'opacity 0.5s, transform 0.5s';
      toast.style.opacity    = '0';
      toast.style.transform  = 'translateX(28px)';
      setTimeout(function(){ if(toast.parentNode) toast.remove(); }, 500);
    }, 6000);
  }

  (function(){
    var _orig = window.apiLaunch;
    if(typeof _orig === 'function'){
      window.apiLaunch = function(){
        _orig.apply(this, arguments);
        if(_svGameId && window._gameData && window._gameData.name){
          setTimeout(function(){
            _achEnsureWatcherBar();
            window.achStartWatcher(window._gameData.name, _svGameId);
          }, 2000);
        }
      };
    }
  })();

  var _origSwitchTab0 = window.switchTab;
  window.switchTab = function(name, btn){
    _origSwitchTab0 && _origSwitchTab0(name, btn);
    if(name === 'saves' && window._gameData && window._gameId){
      svInit(String(window._gameId), window._gameData.name || '');
    }
  };

  function _achPollUnlocked(){
    fetch('/api/ach-watcher/unlocked')
      .then(function(r){ return r.json(); })
      .then(function(d){
        (d.achievements || []).forEach(function(ach){ _achHandleUnlock(ach); });
      }).catch(function(){});
  }

  window.addEventListener('beforeunload', function(){
    if(_achWatcherActive) window.achStopWatcher();
    else if(_achSSE){ _achSSE.close(); _achSSE = null; }
  });

  var _origSwitchTab1 = window.switchTab;
  window.switchTab = function(tabName, el){
    _origSwitchTab1 && _origSwitchTab1(tabName, el);
    if(tabName === 'saves' && window._gameData && window._gameId){
      svInit(String(window._gameId), window._gameData.name || '');
    }
  };

  window.svRefreshFolders = function(){
    if(!_svGameId || !_svGameName) return;
    var sel  = document.getElementById('sv-folder-select');
    var prog = document.getElementById('sv-save-progress');
    if(prog) prog.textContent = 'A detectar pastas de save\u2026';
    fetch('/api/saves/' + _svGameId + '/detect', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({gameName: _svGameName})
    }).then(function(r){ return r.json(); }).then(function(d){
      _svFolders = d.folders || [];
      if(prog) prog.textContent = _svFolders.length ? '' : 'No save folder detected.';
      if(sel){
        sel.innerHTML = _svFolders.length
          ? _svFolders.map(function(f){ return '<option value="' + esc(f) + '">' + esc(f) + '</option>'; }).join('')
          : '<option value="">No folders detected</option>';
      }
    }).catch(function(){
      if(prog) prog.textContent = 'Failed to detect folders.';
    });
  };

  window.svBackup = function(){
    var sel    = document.getElementById('sv-folder-select');
    var prog   = document.getElementById('sv-save-progress');
    var folder = sel ? sel.value : '';
    if(!folder){ if(prog) prog.textContent = 'Pick a save folder first.'; return; }
    if(prog) prog.textContent = 'A fazer backup\u2026';
    fetch('/api/saves/' + _svGameId + '/backup', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({folder: folder})
    }).then(function(r){ return r.json(); }).then(function(d){
      if(d.ok){
        var kb = Math.round(d.size / 1024);
        if(prog) prog.textContent = 'Backup criado: ' + d.name + ' (' + kb + ' KB)';
        svListBackups();
      } else {
        if(prog) prog.textContent = 'Error: ' + (d.error || 'unknown');
      }
    }).catch(function(e){ if(prog) prog.textContent = 'Error: ' + e; });
  };

  function svListBackups(){
    if(!_svGameId) return;
    fetch('/api/saves/' + _svGameId + '/list')
      .then(function(r){ return r.json(); })
      .then(function(d){
        var list = document.getElementById('sv-backup-list');
        if(!list) return;
        var backups = d.backups || [];
        if(!backups.length){
          list.innerHTML = '<div class="sv-no-backups">No saved backups.</div>';
          return;
        }
        list.innerHTML = backups.map(function(b){
          var kb   = Math.round(b.size / 1024);
          var date = new Date(b.created * 1000).toLocaleString((window.LudusI18n?.locale||'en-GB'));
          return '<div class="sv-backup-item">'
            + '<div class="sv-backup-meta">'
              + '<div class="sv-backup-name">' + esc(b.name) + '</div>'
              + '<div class="sv-backup-date">' + date + ' \u00b7 ' + kb + ' KB</div>'
            + '</div>'
            + '<button class="sv-btn danger" onclick="svDeleteBackup(\'' + esc(b.name) + '\')">Delete</button>'
            + '</div>';
        }).join('');
      }).catch(function(){});
  }

  window.svDeleteBackup = function(name){
    if(!_svGameId || !confirm('Apagar backup "' + name + '"?')) return;
    fetch('/api/saves/' + _svGameId + '/delete', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({name: name})
    }).then(function(){ svListBackups(); }).catch(function(){});
  };

})();

(function(){
  if(window._achwInitialized) return;
  window._achwInitialized = true;

  var _sse = null;
  var _pollTimer = null;
  var _opts = { ignoreSteamId: null, onUnlock: null };

  function _esc(s){
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function _connectSSE(){
    if(_sse) return;
    try{
      _sse = new EventSource('/api/ach-watcher/events');
      _sse.addEventListener('achievement_unlocked', function(ev){
        try{ _handleUnlock(JSON.parse(ev.data)); }
        catch(e){ }
      });
      _sse.onerror = function(){
        if(_sse){ _sse.close(); _sse = null; }
        setTimeout(_connectSSE, 8000);
      };
    }catch(e){
      _startPolling();
    }
  }

  function _startPolling(){
    if(_pollTimer) return;
    _pollTimer = setInterval(function(){
      fetch('/api/ach-watcher/unlocked')
        .then(function(r){ return r.json(); })
        .then(function(d){ (d.achievements||[]).forEach(_handleUnlock); })
        .catch(function(){});
    }, 8000);
  }

  function _handleUnlock(ach){
    if(!ach) return;
    var sid = ach.gameId || ach.game_id || ach.steamId;

    if(_opts.ignoreSteamId && sid && String(sid) === String(_opts.ignoreSteamId)) {
      if(typeof _opts.onUnlock === 'function') _opts.onUnlock(ach);
      return;
    }
    _showToast(ach);
    if(typeof _opts.onUnlock === 'function') _opts.onUnlock(ach);
  }

  function _showToast(ach){
    var container = document.getElementById('achw-notif-container');
    if(!container) return;

    // Pedia o `/sons/notification.mp4`, que nunca existiu -- e o
    // `catch` engolia o erro, portanto as conquistas eram mudas.
    if(window.LudusSons) window.LudusSons.conquista();

    var icon = ach.icon || ach.icon_gray || '';
    var el = document.createElement('div');
    el.className = 'achw-toast';
    el.innerHTML =
      '<div class="achw-icon">' +
        (icon
          ? '<img src="' + _esc(icon) + '" alt="" onerror="this.parentElement.textContent=\'🏆\'">'
          : '🏆') +
      '</div>' +
      '<div class="achw-body">' +
        '<div class="achw-eyebrow">Conquista Desbloqueada</div>' +
        '<div class="achw-name">' + _esc(ach.name || ach.id || 'Conquista') + '</div>' +
        '<div class="achw-game">' + _esc(ach.gameName || ach.game_name || '') + '</div>' +
      '</div>' +
      '<button class="achw-dismiss" onclick="window._achwDismiss(this.closest(\'.achw-toast\'))">✕</button>';
    container.appendChild(el);
    setTimeout(function(){ window._achwDismiss(el); }, 6000);
  }

  window._achwDismiss = function(el){
    if(!el || el._dismissing) return;
    el._dismissing = true;
    el.classList.add('out');
    setTimeout(function(){ if(el.parentNode) el.remove(); }, 320);
  };

  window.achWidgetInit = function(opts){
    _opts = Object.assign({ ignoreSteamId: null, onUnlock: null }, opts || {});
    _connectSSE();
  };

  window.achWidgetSetIgnore = function(steamId){
    _opts.ignoreSteamId = steamId;
  };

  window.addEventListener('beforeunload', function(){
    if(_sse){ _sse.close(); _sse = null; }
    if(_pollTimer){ clearInterval(_pollTimer); _pollTimer = null; }
  });
})();

// Download Configuration Modal
let _downloadConfigModalOpen = false;
let _downloadConfigSettings = {
  defaultEngineMagnet: 'batedor',
  defaultEngineHttp: 'turbo',
  defaultDir: '',
  speedLimit: 0,
  speedUnit: 'MB/s'
};

async function loadDownloadConfig(){
  try{
    const d = await api('/api/download-config');
    if(d && typeof d === 'object'){
      _downloadConfigSettings = {
        defaultEngineMagnet: d.defaultEngineMagnet || 'batedor',
        defaultEngineHttp: d.defaultEngineHttp || 'turbo',
        defaultDir: d.defaultDir || '',
        speedLimit: d.speedLimit || 0,
        speedUnit: d.speedUnit || 'MB/s'
      };
    }
  }catch(e){
  }
}

function populateDownloadConfigUI(){
  const dirEl = document.getElementById('dl-config-dir');
  const speedEl = document.getElementById('dl-config-speed');
  const unitEl = document.getElementById('dl-config-speed-unit');

  if(dirEl) dirEl.value = _downloadConfigSettings.defaultDir;
  if(speedEl) speedEl.value = _downloadConfigSettings.speedLimit;
  if(unitEl) unitEl.value = _downloadConfigSettings.speedUnit;
}

window.toggleDownloadConfig = async function(){
  const modal = document.getElementById('download-config-modal');
  if(!modal) return;
  
  if(!_downloadConfigModalOpen){
    await loadDownloadConfig();
    populateDownloadConfigUI();
    modal.style.display = 'flex';
    _downloadConfigModalOpen = true;
  }else{
    modal.style.display = 'none';
    _downloadConfigModalOpen = false;
  }
};

window.chooseDefaultDir = async function(){
  const dirEl = document.getElementById('dl-config-dir');
  const escolhida = await _escolherPasta((dirEl && dirEl.value) || _downloadConfigSettings.defaultDir || '');
  if(escolhida && dirEl) dirEl.value = escolhida;
};

window.saveDownloadConfig = async function(){
  const dirEl = document.getElementById('dl-config-dir');
  const speedEl = document.getElementById('dl-config-speed');
  const unitEl = document.getElementById('dl-config-speed-unit');

  if(!dirEl || !speedEl || !unitEl) return;

  const settings = {
    defaultDir: LudusTransferencias.pasta(dirEl.value),
    speedLimit: parseInt(speedEl.value) || 0,
    speedUnit: unitEl.value
  };
  
  try{
    const saved=await api('/api/download-config',{
      method:'POST',
      body:JSON.stringify(settings)
    });
    _downloadConfigSettings = {..._downloadConfigSettings,...settings,...saved};
    _dlDir = _downloadConfigSettings.defaultDir;
    document.getElementById('dl-dir-input').value = _dlDir;
    toggleDownloadConfig();
  }catch(e){
    alert('Não deu para guardar as definições de download. Tenta outra vez.');
  }
};

// Carregar a pasta em paralelo com o catálogo, inclusive ao abrir pelo atalho.
loadDownloadConfig().then(() => {
  const campo = document.getElementById('dl-dir-input');
  if(campo && !campo.value && !_dlDir) campo.value = _downloadConfigSettings.defaultDir;
});
init();

// ── Revisões ────────────────────────────────────────────────────────────────
//
// Tudo à vista, sem botões para abrir: carrega sozinha quando a secção se
// aproxima do ecrã. Juntam-se as fontes que respondem:
//   - o resumo dos jogadores da Steam (vem na ficha do jogo, do SteamSpy);
//   - o Metacritic da ficha, e o OpenCritic da Wikipédia;
//   - «o que a crítica disse»: a secção «Reception» da Wikipédia, com as notas
//     das revistas (CC BY-SA, com a origem e o link do artigo);
//   - as análises escritas dos jogadores, da Steam ou da GOG, quando há.
//
// A Steam recusa as análises escritas a algumas redes (responde com um desvio
// para a loja); não se contorna. Fica um link de texto para as ler lá. Todo o
// texto que vem de fora é escapado antes de entrar na página.

let _rvLang = 'all', _rvCursor = '', _rvBusy = false, _rvCarregou = false, _rvFonte = '';
let _rvPendentes = 0, _rvAlgumaCoisa = false, _rvVigia = null;

/* As frases vão em inglês no código e em português no catálogo, como no resto
 * da app. Escrevê-las já em português dava meias-traduções: o `js/idioma.js`
 * compara por prefixo, e «Não foi possível...» ficava «No foi possível...»,
 * porque «Não» é uma chave do catálogo. */
const _t = (s) => { try { return (window.LudusI18n && window.LudusI18n.t(s)) || s; } catch(e){ return s; } };

/* Carrega quando a secção fica a menos de um ecrã de distância. */
function _rvAutomatico(){
  if(_rvCarregou || _rvVigia) return;
  const painel = document.getElementById('panel-reviews');
  if(!painel) return;
  if(!('IntersectionObserver' in window)){ carregarAnalisesUmaVez(); return; }
  _rvVigia = new IntersectionObserver((entradas) => {
    if(entradas.some(e => e.isIntersecting)){
      _rvVigia.disconnect();
      carregarAnalisesUmaVez();
    }
  }, { rootMargin: '0px 0px 900px 0px' });
  _rvVigia.observe(painel);
}

function carregarAnalisesUmaVez(){
  if(_rvCarregou || !_gameId) return;
  _rvCarregou = true;
  if(_rvVigia){ _rvVigia.disconnect(); }
  _rvAlgumaCoisa = !!document.querySelector('#rv-resumos .rv-cartao:not([style*="none"])');
  _rvPendentes = 2;
  _rvLinks();
  _rvCritica().finally(_rvTerminou);
  carregarAnalises('all').finally(_rvTerminou);
}

function _rvTerminou(){
  if(--_rvPendentes > 0) return;
  const aviso = document.getElementById('rv-carregar');
  if(!aviso) return;
  const algo = _rvAlgumaCoisa || !!document.querySelector('#rv-resumos .rv-cartao:not([style*="none"])');
  aviso.textContent = algo ? '' : _t('No reviews found for this game yet.');
  aviso.hidden = algo;
}

/* Um cartão com a nota de um agregador (Metacritic, OpenCritic). */
function _rvCartaoCritico(id, nome, nota, valor, url){
  const el = document.getElementById(id);
  if(!el || !nota) return;
  const n = Number(valor);
  const cor = !isFinite(n) || n <= 0 ? 'neutra' : n >= 75 ? 'boa' : n >= 50 ? 'media' : 'ma';
  const ligacao = /^https:\/\//i.test(url || '')
    ? `<a class="rv-cartao-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(_t('See the reviews'))} ↗</a>` : '';
  el.innerHTML = `<div class="rv-cartao-tit">${esc(nome)}</div>
    <div class="rv-agregador"><span class="rv-agregador-nota ${cor}">${esc(nota)}</span>
    <span class="rv-agregador-txt">${esc(_t('Critics score'))}${ligacao ? '<br>' + ligacao : ''}</span></div>`;
  el.style.display = '';
}

/* «O que a crítica disse», da Wikipédia. */
async function _rvCritica(){
  const nome = (_gameData && _gameData.name) || '';
  if(!nome) return;
  const lingua = ['pt', 'br'].includes(window.LudusI18n && window.LudusI18n.language) ? 'pt' : 'en';
  let d = null;
  try{
    d = await api('/api/game/' + _gameId + '/critica?name=' + encodeURIComponent(nome) + '&lang=' + lingua);
  }catch(e){}
  if(!d || !d.ok || !d.encontrado) return;
  for(const a of d.agregadores || []){
    const numero = parseFloat(String(a.nota).replace(',', '.'));
    if(/metacritic/i.test(a.nome) && document.getElementById('rv-metacritic').style.display === 'none'){
      const sobre100 = /\/\s*100/.test(a.nota) ? numero : NaN;
      if(isFinite(sobre100)) _rvCartaoCritico('rv-metacritic', 'Metacritic', String(sobre100), sobre100, '');
    }else if(/opencritic/i.test(a.nome)){
      _rvCartaoCritico('rv-opencritic', 'OpenCritic', a.nota.replace(/\s*recommend(ed)?\b/i, ''), numero, '');
      const txt = document.querySelector('#rv-opencritic .rv-agregador-txt');
      if(txt && /%/.test(a.nota)) txt.textContent = _t('of critics recommend it');
    }
  }
  const chips = (d.notas || []).map(n =>
    `<span class="rv-chip"><span class="rv-chip-nome">${esc(n.nome)}</span><span class="rv-chip-nota">${esc(n.nota)}</span></span>`).join('');
  const paragrafos = (d.paragrafos || []).map(p => `<p>${esc(p)}</p>`).join('');
  if(!chips && !paragrafos) return;
  document.getElementById('rv-chips').innerHTML = chips;
  document.getElementById('rv-paragrafos').innerHTML = paragrafos;
  const url = /^https:\/\/[a-z]{2}\.wikipedia\.org\//.test(d.url || '') ? d.url : '';
  document.getElementById('rv-fonte').innerHTML = esc(_t('Source:')) + ' '
    + (url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Wikipedia — ${esc(d.titulo || '')}</a>` : 'Wikipedia')
    + ' · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>';
  document.getElementById('rv-critica').hidden = false;
  _rvAlgumaCoisa = true;
}

/* O caminho para as análises na loja, em texto pequeno, sem ser um beco. */
function _rvLinks(){
  const el = document.getElementById('rv-links');
  if(!el || !_gameId || !/^\d+$/.test(String(_gameId))) return;
  el.innerHTML = `<a href="https://steamcommunity.com/app/${esc(_gameId)}/reviews/" target="_blank" rel="noopener noreferrer">${esc(_t('All player reviews on Steam'))} ↗</a>`;
}

function _rvData(ts){
  if(!ts) return '';
  const d = new Date(ts * 1000);
  const local = (window.LudusI18n && window.LudusI18n.locale) || 'pt-PT';
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString(local,{day:'2-digit',month:'short',year:'numeric'});
}

function _rvEstrelas(n){
  const cheias = Math.max(0, Math.min(5, Math.round(n || 0)));
  return '★'.repeat(cheias) + '☆'.repeat(5 - cheias);
}

function _rvCartao(a){
  const texto  = esc(a.texto || '').replace(/\n/g, '<br>');
  const extras = [
    a.horas > 0 ? a.horas + ' ' + _t('h in game') : '',
    a.uteis > 0 ? a.uteis + ' ' + _t('found this helpful') : '',
    a.ofertado ? _t('Free copy') : '',
    a.verificado ? _t('Verified owner') : '',
  ].filter(Boolean).join(' · ');
  // As estrelas são da GOG; a Steam só diz se recomenda ou não.
  const voto = a.estrelas
    ? `<span class="rv-estrelas" title="${a.estrelas}/5">${_rvEstrelas(a.estrelas)}</span>`
    : `<span class="rv-voto">${esc(a.gostou ? _t('Recommends') : _t('Does not recommend'))}</span>`;
  return `<div class="rv-item ${a.gostou ? 'bom' : 'mau'}">
    <div class="rv-cab">
      ${voto}
      <span class="rv-meta">${esc([a.autor, _rvData(a.quando)].filter(Boolean).join(' · '))}</span>
    </div>
    ${a.titulo ? `<div class="rv-titulo">${esc(a.titulo)}</div>` : ''}
    <div class="rv-texto">${texto}</div>
    ${extras ? `<div class="rv-rodape">${esc(extras)}</div>` : ''}
  </div>`;
}

function _rvResumo(r, fonte){
  if(!r || !r.total) return '';
  const loja = fonte === 'gog' ? 'GOG' : 'Steam';
  const grande = r.media
    ? r.media.toFixed(1) + '<small>/5</small>'
    : Math.round((r.positivas / Math.max(r.total, 1)) * 100) + '%';
  const legenda = r.texto || (_t('Player reviews from') + ' ' + loja);
  return `<div class="rv-pct">${grande}</div>
    <div class="rv-resumo-txt"><strong>${esc(legenda)}</strong>
    <span>${r.total.toLocaleString('pt-PT')} ${esc(_t('reviews on') + ' ' + loja)}</span></div>`;
}

async function carregarAnalises(lang, btn){
  if(_rvBusy) return;
  if(btn){
    document.querySelectorAll('.rv-lingua').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  }
  _rvLang = lang || 'all';
  _rvCursor = '';
  _rvFonte = '';
  document.getElementById('rv-lista').innerHTML = '';
  await _rvBuscar(true);
}

async function maisAnalises(){
  // Primeiro as que já cá estão; só depois se pede outra página à loja.
  const escondidas = [...document.querySelectorAll('#rv-lista .rv-a-mais')];
  if(escondidas.length){
    escondidas.slice(0, _RV_DE_CADA_VEZ).forEach(el => el.classList.remove('rv-a-mais'));
    _rvMostrarBotao();
    return;
  }
  await _rvBuscar(false);
}

async function _rvBuscar(primeira){
  if(_rvBusy || !_gameId) return;
  _rvBusy = true;
  const nota = document.getElementById('rv-nota');
  const mais = document.getElementById('rv-mais');
  nota.className = 'rv-nota';
  nota.textContent = primeira ? '' : _t('Loading reviews…');
  mais.style.display = 'none';
  let d = null;
  try{
    // O nome vai junto porque a GOG não conhece o AppID da Steam.
    const nome = (_gameData && _gameData.name) || '';
    d = await api('/api/game/' + _gameId + '/reviews?lang=' + encodeURIComponent(_rvLang)
                  + '&cursor=' + encodeURIComponent(_rvCursor)
                  + '&src=' + encodeURIComponent(_rvFonte)
                  + '&name=' + encodeURIComponent(nome));
  }catch(e){}
  _rvBusy = false;
  if(!d || !d.ok || !(d.analises || []).length){
    nota.textContent = '';
    // Numa língua só pode não haver nenhuma; as outras continuam lá.
    if(primeira && _rvLang !== 'all') nota.textContent = _t('No reviews in this language.');
    // Sem texto de lado nenhum, a parte dos jogadores não aparece: ficam o
    // resumo da Steam, as notas da crítica e o link para a loja.
    return;
  }
  document.getElementById('rv-jogadores').hidden = false;
  _rvAlgumaCoisa = true;
  _rvFonte = d.fonte || '';
  if(primeira) document.getElementById('rv-resumo').innerHTML = _rvResumo(d.resumo, _rvFonte);
  // Ficam à vista as primeiras; as outras esperam pelo «Mostrar mais», para
  // a lista não empurrar o resto da página para longe.
  const lista = document.getElementById('rv-lista');
  lista.insertAdjacentHTML('beforeend', d.analises.map((a, k) =>
    _rvCartao(a).replace('class="rv-item ', 'class="rv-item ' + (primeira && k >= _RV_DE_CADA_VEZ ? 'rv-a-mais ' : ''))).join(''));
  nota.textContent = '';
  _rvCursor = d.proxima || '';
  _rvMostrarBotao();
}

const _RV_DE_CADA_VEZ = 6;
function _rvMostrarBotao(){
  const escondidas = document.querySelectorAll('#rv-lista .rv-a-mais').length;
  document.getElementById('rv-mais').style.display = (escondidas || _rvCursor) ? '' : 'none';
}
