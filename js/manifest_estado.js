// O mesmo resultado nas três entradas para a instalação direta.
window.estadoManifest = function(r){
  const n = (r.luaInstalled || 0) + (r.manifestInstalled || 0) + (r.otherInstalled || 0);
  const aviso = r.aviso ? ' ' + r.aviso : '';
  if (!r.ok || !n || !r.bstSync?.ok || r.steamStatus === 'failed') {
    return {tipo:'error', titulo:n ? 'Ficheiros copiados sem confirmação da Steam.' : 'Instalação incompleta.',
      mensagem:r.error || r.steamError || r.bstSync?.error || 'Verifica a pasta da Steam e tenta novamente.'};
  }
  if (r.steamStatus === 'restart' || r.bstPrecisaReiniciar) {
    return {tipo:'warn', titulo:'É preciso reiniciar a Steam.',
      mensagem:'Guarda os jogos em curso, fecha a Steam por completo e volta a abri-la.' + aviso};
  }
  return {tipo:aviso ? 'warn' : 'ok', titulo:n + ' ficheiro(s) sincronizado(s).',
    mensagem:'Abre a Steam e verifica a biblioteca.' + aviso};
};
