/* Integração real no Chromium do Electron, com perfil e API isolados. */
const {app,BrowserWindow,session}=require('electron');
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),temp=path.join(process.env.TEMP,'ludus-language-verification');
fs.mkdirSync(temp,{recursive:true});app.setPath('userData',path.join(temp,'electron'));
app.commandLine.appendSwitch('disable-accelerated-video-decode');
let settings={language:'en'},saved=[];
const fixtures=JSON.parse(fs.readFileSync(path.join(temp,'pages.json'),'utf8'));
const intro=fixtures['/'];
function send(res,value,type='text/html'){res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(value);}
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/api/terms-version')return send(res,JSON.stringify({version:'language-test-v1'}),'application/json');
 if(url.pathname==='/api/settings'){
  if(req.method==='POST'){let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{const data=JSON.parse(body);saved.push(data.language);settings={...settings,...data};send(res,JSON.stringify(settings),'application/json');});return;}
  return send(res,JSON.stringify(settings),'application/json');
 }
 if(url.pathname.startsWith('/api/'))return send(res,JSON.stringify({ok:false}),'application/json');
 if(url.pathname==='/')return send(res,intro);
 if(url.pathname==='/audit'){
  const html=fixtures[url.searchParams.get('page')];
  return send(res,html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace('<head>','<head><script src="/js/idioma_catalogo.js"></script><script src="/js/idioma.js"></script>'));
 }
 if(url.pathname==='/sandbox')return send(res,'<html><head><script src="/js/idioma_catalogo.js"></script><script src="/js/idioma.js"></script></head><body></body></html>');
 if(!/^\/(css|js|vid|img|logo|sons)\//.test(url.pathname)){res.writeHead(404);return res.end();}
 const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 const mime={'.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.mp4':'video/mp4','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.mp3':'audio/mpeg'}[path.extname(file)]||'application/octet-stream';
 const size=fs.statSync(file).size,range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
 if(range){const start=Number(range[1]),end=range[2]?Math.min(Number(range[2]),size-1):size-1;res.writeHead(206,{'Content-Type':mime,'Content-Length':end-start+1,'Content-Range':`bytes ${start}-${end}/${size}`,'Accept-Ranges':'bytes'});fs.createReadStream(file,{start,end}).pipe(res);}
 else{res.writeHead(200,{'Content-Type':mime,'Content-Length':size,'Accept-Ranges':'bytes'});fs.createReadStream(file).pipe(res);}
});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 session.defaultSession.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!details.url.startsWith(origin)&&!details.url.startsWith('data:')}));
 const win=new BrowserWindow({width:1280,height:800,show:false,webPreferences:{offscreen:true,autoplayPolicy:'no-user-gesture-required'}});
 const run=code=>win.webContents.executeJavaScript(code).catch(error=>{console.error('Failed at',win.webContents.getURL(),code.slice(0,100));throw error;});let errors=[];
 win.webContents.on('console-message',details=>{if(details.level==='error')errors.push(details.message);});
 try{
  await win.loadURL(origin+'/sandbox');await run('localStorage.clear()');
  await win.loadURL(origin+'/');await delay(250);
  assert.equal(await run("document.querySelector('.screen.active').id"),'s-language');
  fs.writeFileSync(path.join(temp,'language-choice.png'),(await win.webContents.capturePage()).toPNG());
  await run("selectLanguage('pt')");await delay(450);
  assert.equal(await run("document.documentElement.lang"),'pt-PT');
  assert.equal(await run("document.getElementById('welcome-login').textContent"),'Discord / Convidado');
  await run("chooseAccount('/login')");await delay(450);
  assert.equal(await run("document.querySelector('.screen.active').id"),'s-phones');
  assert.equal(await run("document.getElementById('snd-headphones').paused"),false,'Batimentos tocam apenas no teste de auscultadores');
  // O clique real propaga-se ao ecrã: era ele que reiniciava os batimentos.
  await run("document.querySelector('#s-phones .btn-primary').click()");
  assert.equal(await run("document.getElementById('snd-headphones').paused"),true,'Batimentos parados logo no clique');
  await delay(2600);
  assert.equal(await run("document.getElementById('snd-headphones').paused"),true,'Batimentos não retomam durante o vídeo');
  await run("document.getElementById('snd-headphones').play().catch(()=>{})");await delay(30);
  assert.equal(await run("document.getElementById('snd-headphones').paused"),true,'Reprodução tardia é interrompida');
  const video=await run("({screen:document.querySelector('.screen.active').id,time:document.getElementById('intro-video').currentTime,width:document.getElementById('intro-video').videoWidth,error:document.getElementById('intro-video').error?.code})");
  assert.equal(video.screen,'s-video');assert.ok(video.time>0,'O vídeo deve começar');assert.ok(video.width>0,'O vídeo deve descodificar imagem');
  assert.equal(await run("localStorage.getItem('ludus_intro_seen')"),null);
  // Final real do vídeo, sem chamar onVideoEnd artificialmente.
  await run("document.getElementById('intro-video').currentTime=document.getElementById('intro-video').duration-.3");await delay(900);
  assert.equal(await run("document.querySelector('.screen.active').id"),'s-terms');
  assert.equal(await run("localStorage.getItem('ludus_intro_seen')"),'1');
  assert.equal(await run("document.getElementById('snd-headphones').paused"),true,'Batimentos parados nos termos');
  assert.match(await run("document.querySelector('.terms-text').textContent"),/Ao aceder ou utilizar/);
  assert.equal(await run("document.getElementById('btn-accept').disabled"),true);
  fs.writeFileSync(path.join(temp,'terms-portuguese.png'),(await win.webContents.capturePage()).toPNG());
  await run("const sc=document.getElementById('terms-scroll');sc.scrollTop=sc.scrollHeight;onTermsScroll(sc)");
  assert.equal(await run("document.getElementById('btn-accept').disabled"),false);
  await run("LudusI18n.setLanguage('en')");
  assert.match(await run("document.querySelector('.terms-text').textContent"),/By accessing or using/);
  assert.equal(await run("document.getElementById('btn-accept').textContent"),'Accept & Enter');
  await run("localStorage.setItem('sl_terms_version','language-test-v1')");
  await win.loadURL(origin+'/').catch(error=>{if(!error.message.includes('ERR_ABORTED'))throw error;});await delay(250);
  assert.equal(new URL(win.webContents.getURL()).pathname,'/login');
  await win.loadURL(origin+'/sandbox');
  const dynamic=await run(`(async()=>{
   document.body.innerHTML='<button title="Save">Save</button><textarea placeholder="What have you been playing?"></textarea><p class="post-content">Save</p><strong class="game-name">Control</strong><span id="player-name">Guest</span>';
   await LudusI18n.setLanguage('pt');await new Promise(r=>setTimeout(r,20));
   const pt={button:document.querySelector('button').textContent,tooltip:document.querySelector('button').title,placeholder:document.querySelector('textarea').placeholder,post:document.querySelector('p').textContent,game:document.querySelector('strong').textContent,name:document.querySelector('span').textContent};
   document.querySelector('button').textContent='Saving…';document.querySelector('textarea').placeholder='Write about your experience…';await new Promise(r=>setTimeout(r,20));pt.dynamic=document.querySelector('button').textContent;pt.dynamicPlaceholder=document.querySelector('textarea').placeholder;
   await LudusI18n.setLanguage('en');await new Promise(r=>setTimeout(r,20));return{pt,en:document.querySelector('button').textContent};
  })()`);
  assert.deepEqual(dynamic,{pt:{button:'Guardar',tooltip:'Guardar',placeholder:'O que tens jogado?',post:'Save',game:'Control',name:'Guest',dynamic:'A guardar…',dynamicPlaceholder:'Escreve sobre a tua experiência…'},en:'Saving…'});
  const audits=[];
  for(const page of Object.keys(fixtures)){
   await win.loadURL(origin+'/audit?page='+encodeURIComponent(page));
   assert.equal(await run('typeof LudusI18n'),'object','Idioma ausente: '+page);
   await run("LudusI18n.setLanguage('pt')");await delay(25);
   const result=await run(`(()=>{const nodes=[...document.querySelectorAll('button,a,label,h1,h2,h3,option,[placeholder]')];const text=nodes.map(e=>({text:e.textContent.trim().replace(/\\s+/g,' '),placeholder:e.getAttribute('placeholder')}));return {lang:document.documentElement.lang,text};})()`);
   assert.equal(result.lang,'pt-PT');audits.push({page,...result});
   if(page==='/settings')fs.writeFileSync(path.join(temp,'settings-portuguese.png'),(await win.webContents.capturePage()).toPNG());
   await run("LudusI18n.setLanguage('en')");assert.equal(await run('document.documentElement.lang'),'en');
  }
  fs.writeFileSync(path.join(temp,'audit.json'),JSON.stringify(audits,null,2));
  assert.ok(saved.includes('pt')&&saved.includes('en'));
  console.log(JSON.stringify({ok:true,pages:audits.length,video,errors},null,2));
 }catch(error){console.error(error.stack);process.exitCode=1;}
 finally{win.destroy();server.close();app.exit(process.exitCode||0);}
}).catch(error=>{console.error(error);app.quit();});
