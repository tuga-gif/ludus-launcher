(function () {
  'use strict';
  var get = function (id) { return document.getElementById('opt-' + id); };
  var analysis = null;
  var busy = false;
  async function request(url, options) {
    var response = await fetch(url, options);
    var data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || 'Não foi possível concluir o pedido.');
    return data;
  }
  function status(message) { get('status').textContent = message; }
  function list(id, items) {
    get(id).replaceChildren();
    (items || []).forEach(function (text) {
      var li = document.createElement('li');
      li.textContent = text;
      get(id).appendChild(li);
    });
  }
  function lock(value) {
    busy = value;
    get('analyze').disabled = value;
    get('apply').disabled = value;
    get('results').setAttribute('aria-busy', String(value));
  }
  get('analyze').addEventListener('click', async function () {
    if (busy) return;
    lock(true);
    analysis = null;
    get('results').hidden = true;
    status('A analisar o sistema…');
    try {
      var data = await request('/api/performance/analyze');
      var info = data.system_info || {}, cpu = info.cpu || {}, ram = info.ram || {};
      ['cpu', 'ram'].forEach(function (key) {
        var value = Number((info[key] || {}).usage_percent) || 0;
        get(key).textContent = value.toLocaleString((window.LudusI18n?.locale||'en-GB'), {maximumFractionDigits: 1}) + '%';
        get(key + '-meter').value = Math.max(0, Math.min(100, value));
      });
      const translate=window.LudusI18n?.t||((text)=>text);
      get('cores').textContent = (cpu.cores || 0) + ' '+translate('cores')+' / ' + (cpu.threads || 0) + ' threads';
      get('total').textContent = (ram.total_gb || 0) + ' '+translate('GB of installed memory');
      get('level').textContent = ({alta: 'Alta', media: 'Moderada', nenhuma: 'Padrão'})[data.optimization_level] || 'Indisponível';
      list('reasons', data.reasons);
      list('recommendations', data.recommendations);
      get('apply').hidden = !data.can_apply;
      get('results').hidden = false;
      analysis = data;
      status(data.can_apply ? 'Análise concluída. Consulta as recomendações antes de aplicar.' : 'Análise concluída. O sistema não necessita de otimização.');
      get('analyze').textContent = 'Analisar novamente';
    } catch (error) { status('Falha na análise. ' + error.message + ' Tenta novamente.'); }
    finally { lock(false); }
  });
  get('apply').addEventListener('click', async function () {
    if (busy || !analysis || !analysis.can_apply) return;
    lock(true);
    status('A aplicar configuração…');
    try {
      var data = await request('/api/performance/apply', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({level: analysis.optimization_level})
      });
      if (!data.success) throw new Error('O sistema não confirmou a aplicação.');
      status('Configuração aplicada. Podes voltar a analisar o sistema quando quiseres.');
      get('apply').hidden = true;
    } catch (error) { status('Falha ao aplicar. ' + error.message + ' Tenta novamente.'); }
    finally { lock(false); }
  });
  var startup = get('startup');
  startup.disabled = true;
  request('/api/settings', {cache: 'no-store'}).then(function (data) {
    startup.checked = !!data.system_check_enabled;
    startup.disabled = false;
  }).catch(function () { status('Não foi possível carregar a preferência de arranque. Reabre as Definições para tentar novamente.'); });
  startup.addEventListener('change', async function () {
    var wanted = startup.checked;
    startup.disabled = true;
    try {
      var data = await request('/api/settings', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({system_check_enabled: wanted})
      });
      startup.checked = !!data.system_check_enabled;
      STATE.system_check_enabled = startup.checked;
      status('Preferência de arranque guardada.');
    } catch (error) { startup.checked = !wanted; status('Não foi possível guardar. ' + error.message); }
    finally { startup.disabled = false; }
  });
})();
