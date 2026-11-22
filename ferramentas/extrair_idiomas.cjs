/* Inventário dos textos próprios da interface. Não inclui dados de utilizadores. */
const fs=require('fs'),path=require('path'),acorn=require('acorn');
const root=path.resolve(__dirname,'..');
const values=new Set();
const entityMap=JSON.parse(require('child_process').execFileSync('python',['-c','import html.entities,json;print(json.dumps(html.entities.name2codepoint))'],{encoding:'utf8'}));
const decode=s=>s.replace(/&(#x[\da-f]+|#\d+|[a-z]\w*);/gi,(whole,key)=>{const point=key[0]==='#'?(key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):parseInt(key.slice(1),10)):entityMap[key];return point&&point<=0x10ffff?String.fromCodePoint(point):whole;});
function add(s){
 s=s.replace(/\s+/g,' ').trim();
 if(!s||!/[a-zA-ZÀ-ÿ]/.test(s)||s.length>2200)return;
 if(/^[#./@]|https?:|data:|[{};=]|^--|\\[wds]|^[\w-]+\.(js|css|png|jpg|webp|exe|json)$/.test(s))return;
 if(!s.includes(' ')&&!/^[A-Za-zÀ-ÿ]+[.!?:…]?$/.test(s))return;
 values.add(s);
}
function html(s){
 s=s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
 for(const m of s.matchAll(/(?:title|placeholder|aria-label|alt)\s*=\s*["']([^"']+)["']/gi))add(decode(m[1]));
 for(const m of s.matchAll(/>([^<>]+)</g))add(decode(m[1]));
}
function string(s){if(s.includes('<'))html(s);else {add(s);if(s.includes('${'))s.split(/\$\{[^}]*\}/).forEach(add);}}
function js(s){try{
 const ast=acorn.parse(s,{ecmaVersion:'latest',sourceType:'script',allowReturnOutsideFunction:true});
 function visit(n){if(!n||typeof n!=='object')return;
  if(n.type==='Literal'&&typeof n.value==='string')string(n.value);
  if(n.type==='TemplateElement')string(n.value.cooked||n.value.raw);
  for(const [k,v]of Object.entries(n))if(k!=='value'&&k!=='start'&&k!=='end')if(Array.isArray(v))v.forEach(visit);else visit(v);
 }visit(ast);
 }catch(_){} }
const py=JSON.parse(require('child_process').execFileSync('python',['-c',`import ast,json,pathlib
out=[]
for p in pathlib.Path('.').glob('*.py'):
 if 'C#' in p.name: continue
 try: tree=ast.parse(p.read_text(encoding='utf-8-sig'))
 except: continue
 ui=p.name.endswith('_page.py') or p.name in ['entrada.py','settings.py','menu.py','nav_dock.py','select_store.py','details_game.py','manifest_details.py','roms_details.py','temas_criar_pagina.py','assets_publicos_pagina.py','ludus_backend.py','cloud_save.py','extensions_page.py','atalhos.py','gamebase_store.py','performance_api.py','performance_monitor.py']
 out += [n.value for n in ast.walk(tree) if isinstance(n,ast.Constant) and isinstance(n.value,str) and ('<head>' in n.value or (ui and ('<' in n.value or len(n.value)<2200)))]
 for n in ast.walk(tree):
  if isinstance(n,ast.Dict):
   for key,val in zip(n.keys,n.values):
    if isinstance(key,ast.Constant) and key.value in ('error','message','mensagem','description','label') and isinstance(val,ast.Constant) and isinstance(val.value,str):out.append(val.value)
print(json.dumps(out))`],{cwd:root,maxBuffer:30*1024*1024,encoding:'utf8'}));
for(const s of py){string(s);for(const m of s.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))js(m[1]);}
for(const name of fs.readdirSync(path.join(root,'js')))if(name.endsWith('.js')&&!name.endsWith('.min.js')&&!name.startsWith('idioma'))js(fs.readFileSync(path.join(root,'js',name),'utf8'));
for(const name of fs.readdirSync(root))if(name.endsWith('.html'))html(fs.readFileSync(path.join(root,name),'utf8'));
for(const name of ['main.js','preload.js'])js(fs.readFileSync(path.join(root,name),'utf8'));
const list=[...values].sort();
fs.writeFileSync(process.argv[2]||path.join(root,'config','idiomas-inventario.json'),JSON.stringify(list,null,2));
console.log(list.length+' textos inventariados');
