/* Traduções locais: nenhuma consulta externa, nem envio de textos pessoais. */
(function(){
'use strict';
const catalog=window.LUDUS_TRANSLATIONS||{};
catalog['No page background']={en:'No page background',pt:'Sem fundo de página'};
document.documentElement.setAttribute('data-ludus-language-loading','');
const paintGuard=document.createElement('style');paintGuard.textContent='[data-ludus-language-loading] body{visibility:hidden}';(document.head||document.documentElement).appendChild(paintGuard);
const normalize=s=>String(s).replace(/\s+/g,' ').trim();
// en e pt vêm no catálogo base; as outras línguas têm um ficheiro próprio
// (js/idioma_<código>.js) que só é carregado por quem as escolhe.
const LANGS={en:'en-GB',pt:'pt-PT',br:'pt-BR',es:'es-ES',fr:'fr-FR',ru:'ru-RU'};
const extra=window.LUDUS_TRANSLATIONS_EXTRA=window.LUDUS_TRANSLATIONS_EXTRA||{};
let language='en',chosen=false;
try{const saved=localStorage.getItem('ludus_language');const old=JSON.parse(localStorage.getItem('sl_settings')||'{}').language;
 chosen=!!LANGS[saved];language=chosen?saved:(LANGS[old]?old:'en');
}catch(_){}
// Ainda a ler o <head>: o catálogo da língua entra já, antes de se mostrar a página.
if(!LANGS[language]||language==='en'||language==='pt'||extra[language]){}
else if(document.readyState==='loading'){document.write('<script src="/js/idioma_'+language+'.js"><\/script>');}
function load(lang){
 if(lang==='en'||lang==='pt'||extra[lang])return Promise.resolve();
 return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/js/idioma_'+lang+'.js';s.onload=()=>extra[lang]?resolve():reject(new Error('Language not found'));s.onerror=()=>reject(new Error('Language not found'));document.head.appendChild(s);});
}
// O texto de um par do catálogo na língua escolhida; sem tradução, fica o inglês
// (o pt-BR, se faltar, usa o português de Portugal).
function word(pair){
 if(!pair)return '';
 if(language==='en'||language==='pt')return pair[language];
 const own=extra[language]&&extra[language][pair.en];
 return own||(language==='br'?pair.pt:pair.en)||pair.en;
}
const SMALL={
 cores:{en:'cores',pt:'núcleos',br:'núcleos',es:'núcleos',fr:'cœurs',ru:'ядер'},
 memory:{en:'of installed memory',pt:'de memória instalada',br:'de memória instalada',es:'de memoria instalada',fr:'de mémoire installée',ru:'установленной памяти'},
 ago:{en:(n,u)=>n+' '+u+' ago',pt:(n,u)=>'há '+n+' '+u,br:(n,u)=>'há '+n+' '+u,es:(n,u)=>'hace '+n+' '+u,fr:(n,u)=>'il y a '+n+' '+u,ru:(n,u)=>n+' '+(u==='h'?'ч':'мин')+' назад'}
};
const records=new WeakMap(),attributes=new WeakMap();
// Estes valores vêm das contas, bibliotecas e publicações: nunca são traduzidos.
const excluded='script,style,code,pre,textarea,[contenteditable],[translate="no"],[data-no-translate],#player-name,#player-bio,#preview-name,#preview-bio,.sample-name,.sample-display-name,.post-content,.post-text,.profile-post p,.profile-post strong,.game-name,.game-title,.review-game-title,.gc-title,.gc-name,.profile-name,.username,.author-name,.post-author,.ranking-name,.playing-player,.playing-game,.game-details small,.library-detail strong,.source-name,.selected-game-title,.game-search-title,.recent-card-name,#dp-title,#dp-description,.cosmetic-photo-credit,.sb-row-name,.sb-list-name,.dp-lp-name,.ls-card-title,.ls-side-title,.ls-show-big-title,.ls-retro-title,.ls-discover-cap-title,.si-name,.similar-name,.achw-game,.notif-game,.ext-game-name,.acct-pname,.acct-aname,.cs-cand-nome,.dli-name,.detail-dl-item-name,#hero-title,#ls-main-title,#ls-main-hero-title,#ls-hero-title,#rs-hero-title,#rs-modal-title,#dp-game-name,.srv-cartao-nome,#p-nome,.trofeu-nome,.trofeu-jogo,.ach-name,.achw-name,.notif-name';
const prefixes=new Map(),suffixes=new Map();
const suffixLabels=new Set(['game','games','games loaded','played','items','points','files','file(s)','selected. Save to apply.','is yours. Save to equip it.','min ago','h ago','GB de memória instalada','núcleos','threads']);
const fragments=Object.keys(catalog).filter(s=>s.length>=3&&s.length<=200&&!/^[0-9]|^[.,!?)]/.test(s)).sort((a,b)=>b.length-a.length);
for(const part of fragments){const first=part.split(' ')[0],last=part.split(' ').pop();if(!prefixes.has(first))prefixes.set(first,[]);prefixes.get(first).push(part);if(suffixLabels.has(part)){if(!suffixes.has(last))suffixes.set(last,[]);suffixes.get(last).push(part);}}
// Frases portuguesas com um nome ou um número pelo meio. O pt e o pt-BR ficam
// com a frase original; as outras línguas recebem a inglesa, com os mesmos valores.
const MOLDES=[
 [/^([\d.,]+) jogos · Página (\d+) de (\d+)$/,'$1 games · Page $2 of $3'],
 [/^([\d.,]+) jogos$/,'$1 games'],[/^1 jogo$/,'1 game'],
 [/^(.+) · descarrega e joga no emulador do Ludus\.$/,'$1 · download and play in the Ludus emulator.'],[/^(.+) · descarrega e joga no (Dolphin|PCSX2|PPSSPP)\.$/,'$1 · download and play in $2.'],
 [/^Abre no (.+)$/,'Opens in $1'],[/^No (Dolphin|PCSX2|PPSSPP)$/,'In $1'],[/^A descarregar… (\d+%.*)$/,'Downloading… $1'],[/^(.+) está na biblioteca$/,'$1 is in your library'],[/^(.+) saiu da biblioteca$/,'$1 was taken out of the library'],
 [/^Jogado há (\d+) dias$/,'Played $1 days ago'],[/^Jogado há (\d+) (min|h)$/,'Played $1 $2 ago'],[/^Jogado ontem$/,'Played yesterday'],
 [/^Falta instalar o emulador do Ludus$/,'The Ludus emulator is not installed'],
 [/^Falta instalar (?=o )(.+)$/,m=>'Not installed yet: '+m[1].replace(/o emulador do Ludus/,'the Ludus emulator').replace(/ e o /,' and ').replace(/(^|, )o /g,'$1').replace(/ e /,' and ')],
 [/^Instalar tudo \((.+)\)$/,'Install everything ($1)'],
 [/^Instalar o (.+)$/,'Install $1'],[/^Instalar · (.+)$/,'Install · $1'],[/^Configurar o (.+)$/,'Set up $1'],
 [/^Não foi possível instalar: (.+)\. Tenta outra vez\.$/,'Could not install: $1. Try again.'],
 [/^Falta o (Dolphin|PCSX2|PPSSPP|emulador)$/,'$1 is missing'],
 [/^(?:Os jogos de (.+) abrem|Este jogo abre) no (.+), um emulador gratuito que se instala à parte\. .+$/,m=>(m[1]?m[1].replace(/ e /,' and ')+' games open':'This game opens')+' in '+m[2]+', a free emulator that is installed separately. Once it is installed, Ludus opens the game in it, already loaded.'],
 [/^O Ludus pode descarregar a versão oficial \(cerca de (.+) MB\).+$/,'Ludus can download the official version (about $1 MB), check that it is genuine and get it ready.'],
 [/^Instala o (.+) a partir do site oficial\.$/,'Install $1 from the official site.'],
 [/^Escolhe o ficheiro \.exe do (.+)\. O Ludus guarda o caminho\.$/,'Choose the $1 .exe file. Ludus remembers where it is.'],
 [/^Abrir o site do (.+)$/,'Open the $1 site'],
 [/^O (.+) precisa dele para abrir e este PC ainda não o tem\. .+$/,'$1 needs it to open and this PC does not have it yet. It is free and you install it once.'],
 [/^Este jogo abre no (.+), que ainda não está instalado\.$/,'This game opens in $1, which is not installed yet.'],
 [/^A extrair (.+)\. Pode demorar uns minutos…$/,'Extracting $1. This may take a few minutes…'],
 [/^A abrir (.+) no (Dolphin|PCSX2|PPSSPP|emulador)$/,'Opening $1 in $2'],
 [/^(Dolphin|PCSX2|PPSSPP|Emulador) (desinstalado|instalado)$/,m=>m[1]+(m[2]==='instalado'?' installed':' uninstalled')],
 [/^O Ludus deixou de usar o (.+)$/,'Ludus no longer uses $1'],
 [/^Desinstalar o (.+)$/,'Uninstall $1'],[/^Deixar de usar o (.+)$/,'Stop using $1'],
 [/^Apaga o (.+) que o Ludus instalou\. .+$/,'Deletes the $1 that Ludus installed. Your games stay. The settings and saves $1 kept in its own folder are also removed.'],
 [/^Escolheste este (.+) à mão, .+$/,'You picked this $1 yourself, so Ludus does not delete it: it only stops using it. To remove it from the PC, use Windows Settings › Apps.'],
 [/^Remover (.+)$/,'Remove $1'],
 [/^(.+) foi para a Reciclagem$/,'$1 was moved to the Recycle Bin'],[/^(.+) saiu da lista$/,'$1 was taken off the list'],
 [/^([\d.,]+) jogos? acrescentados?$/,m=>m[1]+(m[1]==='1'?' game added':' games added')]
];
function molde(key){
 if(language==='pt'||language==='br')return '';
 for(const [forma,saida] of MOLDES){const m=key.match(forma);if(m)return typeof saida==='function'?saida(m):key.replace(forma,saida);}
 return '';
}
// Palavras soltas que abrem muitos nomes próprios («The Witcher», «Ready or Not»).
// Seguidas de maiúscula são um nome, e um nome não se traduz.
const nameStarts=new Set('The A An Ready Space Dark Black White Red Blue Green Gold Golden Night Day Days Light Forest Desert Ocean Frost Free Fast Flat Classic Common Custom Hidden Home House Game Games Color Crimson Cyan Cobalt Amber Emerald Carbon Adventure Strategy Racing Sports Action Football Story World War Rare Legend Legendary Mystery Horror New Old Last First Final Little Super Total Winter Summer Sunset Midnight Neon Grand Back Player Players Friends Community'.split(' '));
function t(value){
 const raw=String(value??''),key=normalize(raw),pair=catalog[key];
 if(!key||!/[A-Za-zÀ-ÿ]/.test(key)||/^(Ludus|LUDUS|Steam|Discord|GitHub|Google|Windows|BetterSteamTools|GameLibrary|GameBase|Ryuu|Raptor|Batedor|Swarm|FitGirl|DODI|AutoSync|APNG|GIF|WebP|Online|Offline)$/.test(key))return raw;
 if(pair)return raw.replace(raw.trim(),()=>word(pair));
 const feito=molde(key);if(feito)return raw.replace(raw.trim(),()=>feito);
 // «F1: Skips the current step»: a tecla fica, a frase traduz-se.
 const tecla=key.match(/^([A-Z]|F\d{1,2}|Tab|Esc|Enter|Space|Ctrl[^:]*|[←→↑↓]): (.+)$/);if(tecla&&catalog[tecla[2]])return tecla[1]+': '+word(catalog[tecla[2]]);
 const cores=key.match(/^([\d.,]+) (cores|núcleos) \/ ([\d.,]+) threads$/);if(cores)return cores[1]+' '+SMALL.cores[language]+' / '+cores[3]+' threads';
 const memory=key.match(/^([\d.,]+) GB (of installed memory|de memória instalada)$/);if(memory)return memory[1]+' GB '+SMALL.memory[language];
 const elapsed=key.match(/^(\d+) (min|h) ago$/);if(elapsed)return language==='en'?key:SMALL.ago[language](elapsed[1],elapsed[2]);
 // Fragmentos com números ou nomes variáveis, sem traduzir o valor variável.
 // Só fronteiras de frase; nunca substituições no meio de nomes/textos livres.
 let output=raw;
 for(const part of prefixes.get(key.split(' ')[0])||[]){
  if(nameStarts.has(part)&&/^ (?:or |of |the |in )?[A-Z0-9]/.test(key.slice(part.length)))continue;
  if(key.startsWith(part+' ')||key.startsWith(part+':')||key.startsWith(part+'…')){output=output.replace(part,word(catalog[part]));break;}
 }
 for(const part of suffixes.get(key.split(' ').pop())||[])if(key.endsWith(' '+part)){output=output.replace(part,word(catalog[part]));break;}
 return output;
}
function ignored(el){return !el||!!el.closest(excluded);}
function text(node,inside=false){
 if(!node.parentElement||(!inside&&ignored(node.parentElement)))return;
 if(!/[A-Za-zÀ-ÿ]/.test(node.data))return;
 if(node.parentElement.tagName==='TITLE'&&!catalog[normalize(node.data)])return;
 const previous=records.get(node);const source=previous&&node.data===previous.output?previous.source:node.data;
 if(previous&&previous.lang===language&&previous.output===node.data)return;
 const output=t(source);records.set(node,{source,output,lang:language});if(node.data!==output)node.data=output;
}
function element(el,inside=false){
 const htmlKey=el.getAttribute('data-i18n-html');
 if(htmlKey&&catalog[htmlKey]){
  const content=word(catalog[htmlKey]);if(el.innerHTML!==content)el.innerHTML=content;
  return;
 }
 if(!inside&&el.tagName!=='TEXTAREA'&&ignored(el))return;
 let previous=attributes.get(el);
 for(const name of ['title','placeholder','aria-label','alt'])if(el.hasAttribute(name)){
  if(!previous){previous={};attributes.set(el,previous);}
  const value=el.getAttribute(name),old=previous[name],source=old&&value===old.output?old.source:value,output=t(source);
  previous[name]={source,output};if(value!==output)el.setAttribute(name,output);
 }
}
function apply(root=document.documentElement){
 if(!root)return;
 if(root.nodeType===3){text(root);return;}
 if(root.nodeType!==1||(ignored(root)&&root.tagName!=='TEXTAREA'&&!root.hasAttribute('data-i18n-html')))return;
 // O antepassado já foi verificado. Não repetir closest() em cada texto
 // e atributo, nem percorrer os descendentes de uma zona não traduzível.
 element(root,true);
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
  acceptNode(n){
   if(n.nodeType===1&&n.matches(excluded)&&!n.hasAttribute('data-i18n-html')){
    if(n.tagName==='TEXTAREA')element(n,true);
    return NodeFilter.FILTER_REJECT;
   }
   return NodeFilter.FILTER_ACCEPT;
  }
 });
 let node;while((node=walk.nextNode())){if(node.nodeType===3)text(node,true);else element(node,true);}
}
function persist(lang){
 if(!LANGS[lang])return Promise.reject(new TypeError('Unsupported language'));
 return load(lang).then(()=>save(lang));
}
function save(lang){
 language=lang;chosen=true;
 try{localStorage.setItem('ludus_language',lang);const saved=JSON.parse(localStorage.getItem('sl_settings')||'{}');saved.language=lang;localStorage.setItem('sl_settings',JSON.stringify(saved));}catch(_){}
 document.documentElement.lang=LANGS[lang];apply();
 if(window.electronAPI?.setLanguage)window.electronAPI.setLanguage(lang);
 window.dispatchEvent(new CustomEvent('ludus-language-changed',{detail:{language:lang}}));
 // O ficheiro do backend também informa os diálogos nativos do Electron.
 return fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({language:lang})}).then(r=>{if(!r.ok)throw new Error('Language could not be saved');return r.json();});
}
window.LudusI18n={t,apply,setLanguage:persist,languages:Object.keys(LANGS),get language(){return language;},get chosen(){return chosen;},get locale(){return LANGS[language];}};
document.documentElement.lang=LANGS[language];
for(const name of ['alert','confirm','prompt']){const original=window[name];if(typeof original==='function')window[name]=function(message,...args){return original.call(window,t(message),...args);};}
let queued=false;const pending=new Set();
const observer=new MutationObserver(changes=>{
 for(const change of changes){
  if(change.type==='childList')change.addedNodes.forEach(n=>pending.add(n));
  else if(change.type==='attributes'){if(change.target.isConnected)element(change.target);}
  else if(records.get(change.target)?.output!==change.target.data)pending.add(change.target);
 }
 if(!queued&&pending.size){queued=true;queueMicrotask(()=>{
  queued=false;
  for(const n of pending)if(n.isConnected&&!pending.has(n.parentNode))apply(n);
  pending.clear();
 });}
});
function startTranslations(){
 apply();
 observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['title','placeholder','aria-label','alt']});
 document.documentElement.removeAttribute('data-ludus-language-loading');paintGuard.remove();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startTranslations,{once:true});
else startTranslations();
window.addEventListener('storage',event=>{if(event.key==='ludus_language'&&LANGS[event.newValue]){const lang=event.newValue;load(lang).then(()=>{language=lang;document.documentElement.lang=LANGS[lang];apply();}).catch(()=>{});}});
})();
