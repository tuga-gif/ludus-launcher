/* Traduções locais: nenhuma consulta externa, nem envio de textos pessoais. */
(function(){
'use strict';
const catalog=window.LUDUS_TRANSLATIONS||{};
document.documentElement.setAttribute('data-ludus-language-loading','');
const paintGuard=document.createElement('style');paintGuard.textContent='[data-ludus-language-loading] body{visibility:hidden}';(document.head||document.documentElement).appendChild(paintGuard);
const normalize=s=>String(s).replace(/\s+/g,' ').trim();
let language='en',chosen=false;
try{const saved=localStorage.getItem('ludus_language');const old=JSON.parse(localStorage.getItem('sl_settings')||'{}').language;
 chosen=saved==='pt'||saved==='en';language=chosen?saved:(old==='pt'?'pt':'en');
}catch(_){}
const records=new WeakMap(),attributes=new WeakMap();
// Estes valores vêm das contas, bibliotecas e publicações: nunca são traduzidos.
const excluded='script,style,code,pre,textarea,[contenteditable],[translate="no"],[data-no-translate],#player-name,#player-bio,#preview-name,#preview-bio,.sample-name,.sample-display-name,.post-content,.post-text,.profile-post p,.profile-post strong,.game-name,.game-title,.review-game-title,.gc-title,.gc-name,.profile-name,.username,.author-name,.post-author,.ranking-name,.playing-player,.playing-game,.game-details small,.library-detail strong,.source-name,.selected-game-title,.game-search-title,.recent-card-name,#dp-title,#dp-description,.cosmetic-photo-credit,.sb-row-name,.sb-list-name,.dp-lp-name,.ls-card-title,.ls-side-title,.ls-show-big-title,.ls-retro-title,.ls-discover-cap-title,.si-name,.similar-name,.achw-game,.notif-game,.ext-game-name,.acct-pname,.acct-aname,.cs-cand-nome,.dli-name,.detail-dl-item-name,#hero-title,#ls-main-title,#ls-main-hero-title,#ls-hero-title,#rs-hero-title,#rs-modal-title,#dp-game-name';
const prefixes=new Map(),suffixes=new Map();
const suffixLabels=new Set(['game','games','played','items','points','files','file(s)','selected. Save to apply.','is yours. Save to equip it.','min ago','h ago','GB de memória instalada','núcleos','threads']);
const fragments=Object.keys(catalog).filter(s=>s.length>=3&&s.length<=200&&!/^[0-9]|^[.,!?)]/.test(s)).sort((a,b)=>b.length-a.length);
for(const part of fragments){const first=part.split(' ')[0],last=part.split(' ').pop();if(!prefixes.has(first))prefixes.set(first,[]);prefixes.get(first).push(part);if(suffixLabels.has(part)){if(!suffixes.has(last))suffixes.set(last,[]);suffixes.get(last).push(part);}}
function t(value){
 const raw=String(value??''),key=normalize(raw),pair=catalog[key];
 if(!key||!/[A-Za-zÀ-ÿ]/.test(key)||/^(Ludus|LUDUS|Steam|Discord|GitHub|Google|Windows|BetterSteamTools|GameLibrary|GameBase|Ryuu|Raptor|Batedor|Swarm|FitGirl|DODI|AutoSync|APNG|GIF|WebP|Online|Offline)$/.test(key))return raw;
 if(pair)return raw.replace(raw.trim(),pair[language]);
 const cores=key.match(/^([\d.,]+) (cores|núcleos) \/ ([\d.,]+) threads$/);if(cores)return cores[1]+' '+(language==='pt'?'núcleos':'cores')+' / '+cores[3]+' threads';
 const memory=key.match(/^([\d.,]+) GB (of installed memory|de memória instalada)$/);if(memory)return memory[1]+' GB '+(language==='pt'?'de memória instalada':'of installed memory');
 const elapsed=key.match(/^(\d+) (min|h) ago$/);if(elapsed)return language==='pt'?'há '+elapsed[1]+' '+elapsed[2]:key;
 // Fragmentos com números ou nomes variáveis, sem traduzir o valor variável.
 // Só fronteiras de frase; nunca substituições no meio de nomes/textos livres.
 let output=raw;
 for(const part of prefixes.get(key.split(' ')[0])||[]){
  if(key.startsWith(part+' ')||key.startsWith(part+':')||key.startsWith(part+'…')){output=output.replace(part,catalog[part][language]);break;}
 }
 for(const part of suffixes.get(key.split(' ').pop())||[])if(key.endsWith(' '+part)){output=output.replace(part,catalog[part][language]);break;}
 return output;
}
function ignored(el){return !el||!!el.closest(excluded);}
function text(node){
 if(ignored(node.parentElement))return;
 if(node.parentElement.tagName==='TITLE'&&!catalog[normalize(node.data)])return;
 const previous=records.get(node);const source=previous&&node.data===previous.output?previous.source:node.data;
 const output=t(source);records.set(node,{source,output});if(node.data!==output)node.data=output;
}
function element(el){
 const htmlKey=el.getAttribute('data-i18n-html');
 if(htmlKey&&catalog[htmlKey]){
  const content=catalog[htmlKey][language];if(el.innerHTML!==content)el.innerHTML=content;
  return;
 }
 if(ignored(el)&&el.tagName!=='TEXTAREA')return;
 let previous=attributes.get(el);if(!previous){previous={};attributes.set(el,previous);}
 for(const name of ['title','placeholder','aria-label','alt'])if(el.hasAttribute(name)){
  const value=el.getAttribute(name),old=previous[name],source=old&&value===old.output?old.source:value,output=t(source);
  previous[name]={source,output};if(value!==output)el.setAttribute(name,output);
 }
}
function apply(root=document.documentElement){
 if(!root)return;
 if(root.nodeType===3){text(root);return;}
 if(root.nodeType!==1||(ignored(root)&&root.tagName!=='TEXTAREA'&&!root.hasAttribute('data-i18n-html')))return;
 element(root);
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
 let node;while((node=walk.nextNode())){if(node.nodeType===3)text(node);else element(node);}
}
function persist(lang){
 if(lang!=='pt'&&lang!=='en')throw new TypeError('Unsupported language');
 language=lang;chosen=true;
 try{localStorage.setItem('ludus_language',lang);const saved=JSON.parse(localStorage.getItem('sl_settings')||'{}');saved.language=lang;localStorage.setItem('sl_settings',JSON.stringify(saved));}catch(_){}
 document.documentElement.lang=lang==='pt'?'pt-PT':'en';apply();
 if(window.electronAPI?.setLanguage)window.electronAPI.setLanguage(lang);
 window.dispatchEvent(new CustomEvent('ludus-language-changed',{detail:{language:lang}}));
 // O ficheiro do backend também informa os diálogos nativos do Electron.
 return fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({language:lang})}).then(r=>{if(!r.ok)throw new Error('Language could not be saved');return r.json();});
}
window.LudusI18n={t,apply,setLanguage:persist,get language(){return language;},get chosen(){return chosen;},get locale(){return language==='pt'?'pt-PT':'en-GB';}};
document.documentElement.lang=language==='pt'?'pt-PT':'en';
for(const name of ['alert','confirm','prompt']){const original=window[name];if(typeof original==='function')window[name]=function(message,...args){return original.call(window,t(message),...args);};}
let queued=false;const pending=new Set();
const observer=new MutationObserver(changes=>{
 for(const change of changes){if(change.type==='childList')change.addedNodes.forEach(n=>pending.add(n));else pending.add(change.target);}
 if(!queued){queued=true;queueMicrotask(()=>{queued=false;const batch=[...pending];pending.clear();batch.forEach(apply);});}
});
observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['title','placeholder','aria-label','alt']});
document.addEventListener('DOMContentLoaded',()=>{apply();document.documentElement.removeAttribute('data-ludus-language-loading');paintGuard.remove();},{once:true});
window.addEventListener('storage',event=>{if(event.key==='ludus_language'&&['pt','en'].includes(event.newValue)){language=event.newValue;document.documentElement.lang=language==='pt'?'pt-PT':'en';apply();}});
})();
