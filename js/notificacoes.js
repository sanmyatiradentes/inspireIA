// InspireIA — lembrete diário (notificação no horário escolhido) e tela "Seu dia" em cartões.
// O servidor (api/push) guarda só o endereço de entrega do aparelho, o horário, o fuso,
// a área preferida e o passo da trilha; nada que identifique a pessoa.

(function () {
  var C = window.INSPIRE_CONTEUDO;
  if (!C) return;

  var MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function ler(chave, padrao) {
    try { var v = localStorage.getItem(chave); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; }
  }
  function gravar(chave, v) { try { localStorage.setItem(chave, JSON.stringify(v)); } catch (e) {} }
  function hojeLocal() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function chaveData(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  // Mesmo índice de js/hoje.js e do servidor: dias desde 1/1/2026.
  function numeroDia() { return Math.round((hojeLocal() - new Date(2026, 0, 1)) / 86400000); }
  function item(lista, n) { return lista[((n % lista.length) + lista.length) % lista.length]; }

  // Áreas escolhidas para o "Seu dia" (várias); no começo, todas.
  function areasEscolhidas() {
    var ids = ler('inspireia_areas', null);
    var lista = Array.isArray(ids) ? C.areas.filter(function (a) { return ids.indexOf(a.area_id) !== -1; }) : [];
    return lista.length ? lista : C.areas.slice();
  }

  // Trilha em andamento com o passo mais recente (é ela que aparece no lembrete).
  function trilhaAtiva() {
    var est = ler('inspireia_trilhas', {}), melhor = null;
    C.trilhas.forEach(function (t) {
      var s = est[t.id];
      if (!s || s.feitos.length >= 21) return;
      var ultimo = s.feitos[s.feitos.length - 1] || s.inicio || '';
      if (!melhor || ultimo > melhor.ultimo) melhor = {t: t, s: s, ultimo: ultimo};
    });
    return melhor;
  }

  // ---------- Notificações ----------

  var suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  var instalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function base64ParaBytes(b64) {
    var pad = '='.repeat((4 - b64.length % 4) % 4);
    var bin = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function inscricaoAtual() {
    if (!suporta) return null;
    var reg = await navigator.serviceWorker.ready;
    return reg.pushManager.getSubscription();
  }

  function dadosParaServidor(insc) {
    var cfg = ler('inspireia_lembrete', {hora: '07:00'}), ta = trilhaAtiva();
    return {
      inscricao: insc.toJSON(),
      hora: cfg.hora,
      fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Manaus',
      area: areasEscolhidas().map(function (a) { return a.area_id; }).join(','),
      trilha: ta ? ta.t.id : null,
      trilha_feitos: ta ? ta.s.feitos.length : null,
      trilha_ultimo: ta ? (ta.s.feitos[ta.s.feitos.length - 1] || null) : null,
    };
  }

  async function chamar(metodo, url, corpo) {
    var r = await fetch(url, {method: metodo, headers: {'Content-Type': 'application/json'}, body: corpo ? JSON.stringify(corpo) : undefined});
    var j = {};
    try { j = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(j.erro || ('erro ' + r.status));
    return j;
  }

  // perm: a promessa de Notification.requestPermission(), pedida no mesmo instante do toque
  // (o iPhone recusa em silêncio se houver qualquer espera antes do pedido).
  async function ativar(perm) {
    perm = await perm;
    if (perm !== 'granted') throw new Error('As notificações foram bloqueadas. No iPhone: Ajustes › Notificações › InspireIA › Permitir Notificações. No Android: toque no cadeado ao lado do endereço › Notificações › Permitir. Depois tente de novo.');
    var reg = await navigator.serviceWorker.ready;
    var insc = await reg.pushManager.getSubscription();
    if (!insc) {
      var chave = (await chamar('GET', '/api/push/inscrever')).chave;
      insc = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: base64ParaBytes(chave)});
    }
    await chamar('POST', '/api/push/inscrever', dadosParaServidor(insc));
  }

  async function desativar() {
    var insc = await inscricaoAtual();
    if (insc) {
      try { await chamar('DELETE', '/api/push/inscrever', {inscricao: insc.toJSON()}); } catch (e) {}
      await insc.unsubscribe();
    }
  }

  // Passo da trilha e área preferida mudaram: atualiza o servidor (se o lembrete estiver ligado).
  async function sincronizar() {
    try {
      var insc = await inscricaoAtual();
      if (insc && Notification.permission === 'granted') await chamar('POST', '/api/push/inscrever', dadosParaServidor(insc));
    } catch (e) {}
  }
  document.addEventListener('inspireia:trilhas', sincronizar);

  // ---------- Painel "Lembrete diário" ----------

  async function abrirPainel() {
    var cfg = ler('inspireia_lembrete', {hora: '07:00'});
    var insc = await inscricaoAtual().catch(function () { return null; });
    var ligado = !!insc && Notification.permission === 'granted';
    var aviso = '';
    if (!suporta && ios && !instalado) {
      aviso = '<p class="lb-aviso">No iPhone, as notificações só funcionam com a InspireIA <b>instalada na tela de início</b>: toque em <b>Compartilhar</b> ⬆️ e depois em <b>Adicionar à Tela de Início</b>. Abra pelo ícone e volte aqui.</p>';
    } else if (!suporta) {
      aviso = '<p class="lb-aviso">Este navegador não recebe notificações. No celular, use o Chrome (Android) ou instale a InspireIA na tela de início (iPhone).</p>';
    } else if (Notification.permission === 'denied') {
      aviso = '<p class="lb-aviso">As notificações estão bloqueadas para a InspireIA. Libere nas configurações do navegador (ou do celular) e tente de novo.</p>';
    }
    $('lembrete-caixa').innerHTML =
      '<button class="tr-fechar" data-lb-fechar="1" aria-label="Fechar">×</button>' +
      '<img src="/img/icone-192.png" alt="" width="52" height="52">' +
      '<h3>Receber meu dia</h3>' +
      '<p class="lb-sub">Todo dia, no horário que você escolher, uma notificação abre o devocional com a oração, a sabedoria estoica, os aprendizados das áreas que você marcar e o passo da sua trilha.</p>' +
      aviso +
      '<label class="lb-campo">Horário<input type="time" id="lb-hora" value="' + esc(cfg.hora) + '" step="900"></label>' +
      '<div class="lb-campo">Áreas que quero receber <small>(marque quantas quiser)</small><div class="lb-areas">' + C.areas.map(function (a) {
        var on = areasEscolhidas().some(function (x) { return x.area_id === a.area_id; });
        return '<label class="lb-area"><input type="checkbox" name="lb-area" value="' + esc(a.area_id) + '"' + (on ? ' checked' : '') + '> ' + esc(a.area_nome) + '</label>';
      }).join('') + '</div></div>' +
      '<p class="lb-estado" id="lb-estado">' + (ligado ? '🔔 Lembrete ligado às ' + esc(cfg.hora) + '.' : 'Lembrete desligado.') + '</p>' +
      '<div class="lb-botoes">' +
        (suporta ? '<button class="btn-primary" data-lb-salvar="1">' + (ligado ? 'Salvar' : '🔔 Ligar lembrete') + '</button>' : '') +
        (ligado ? '<button class="hj-btn" data-lb-teste="1">Enviar um teste agora</button><button class="hj-btn discreto" data-lb-desligar="1">Desligar</button>' : '') +
      '</div>' +
      '<p class="lb-priv">Guardamos só o horário, o fuso, as áreas escolhidas, o passo da trilha e o endereço de entrega do seu aparelho, sem nome nem e-mail. Desligar apaga tudo.</p>';
    $('lembrete').hidden = false;
  }

  function estado(msg, erro) {
    var el = $('lb-estado');
    if (el) { el.textContent = msg; el.classList.toggle('erro', !!erro); }
  }

  // ---------- Tela "Seu dia" (cartões para passar com o dedo) ----------

  function cartoesDoDia() {
    var n = numeroDia(), d = hojeLocal();
    var dev = item(C.devocional, n), est = item(C.estoico, n);
    var areas = areasEscolhidas(), ta = trilhaAtiva();
    var url = 'https://www.bibliaonline.com.br/ntlh/' + dev.livro_slug + '/' + dev.capitulo;
    var cards = [
      '<div class="md-capa"><img src="/img/icone-192.png" alt="" width="64" height="64"><p class="md-data">' + d.getDate() + ' de ' + MESES[d.getMonth()] + '</p>' +
        '<h2>Seu dia na InspireIA</h2><p>Devocional, oração, sabedoria estoica e ' + (areas.length === 1 ? 'o aprendizado de ' + esc(areas[0].area_nome) : areas.length + ' aprendizados') +
        (ta ? ', além do passo da sua trilha' : '') + '.</p><p class="md-dica">Deslize →</p></div>',
      '<div class="hj-tag">📖 Devocional</div><h3 class="hj-tit">' + esc(dev.tema) + '</h3>' +
        '<a class="hj-ref" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(dev.referencia) + ' <span>· ler na NTLH ↗</span></a>' +
        '<p class="hj-ideia">' + esc(dev.ideia_central) + '</p><p>' + esc(dev.reflexao) + '</p>',
      '<div class="hj-tag">🙏 Oração e ação de hoje</div><h3 class="hj-tit">' + esc(dev.tema) + '</h3>' +
        '<div class="hj-oracao md-oracao"><strong>Oração</strong><p>' + esc(dev.oracao) + '</p></div>' +
        '<div class="hj-acao"><strong>Ação de hoje</strong><p>' + esc(dev.acao) + '</p></div>',
      '<div class="hj-tag">🏛️ Sabedoria estoica</div><blockquote class="hj-frase">' + esc(est.frase) + '</blockquote>' +
        '<div class="hj-autor">' + esc(est.autor) + ' — <em>' + esc(est.obra) + '</em></div><p>' + esc(est.aplicacao) + '</p>' +
        '<div class="hj-acao"><strong>Exercício</strong><p>' + esc(est.pratica) + '</p></div>',
    ];
    areas.forEach(function (area) {
      var l = item(area.licoes, n);
      cards.push('<div class="hj-tag">🌱 ' + esc(area.area_nome) + '</div><h3 class="hj-tit">' + esc(l.titulo) + '</h3>' +
        '<div class="hj-autor">' + esc(l.fonte) + '</div><p>' + esc(l.ideia) + '</p>' +
        '<div class="hj-acao"><strong>Pratique hoje</strong><p>' + esc(l.pratica) + '</p></div><p class="hj-pergunta">' + esc(l.pergunta) + '</p>');
    });
    if (ta) {
      var i = Math.min(ta.s.feitos.length, 20), dia = ta.t.dias[i];
      var feitoHoje = ta.s.feitos.indexOf(chaveData(d)) !== -1;
      cards.push('<div class="hj-tag">🧭 Trilha · ' + esc(ta.t.nome) + '</div><div class="tr-dia-num">Dia ' + (i + 1) + ' de 21</div>' +
        '<h3 class="hj-tit">' + esc(dia.titulo) + '</h3><p>' + esc(dia.acao) + '</p><p class="tr-pq"><strong>Por quê:</strong> ' + esc(dia.por_que) + '</p>' +
        (feitoHoje ? '<p class="tr-msg">✓ Você já fez o passo de hoje.</p>' : '<button class="btn-primary" data-md-trilha="' + esc(ta.t.id) + '">Abrir a trilha</button>'));
    }
    cards.push('<div class="md-capa"><h2>Bom dia de propósito 💕</h2><p>Quer conversar sobre algo que leu hoje ou sobre o que está vivendo?</p>' +
      '<button class="btn-primary" data-md-chat="1">Conversar com a InspireIA</button>' +
      '<button class="hj-btn" data-lb-abrir="1">🔔 Horário do lembrete</button></div>');
    return cards;
  }

  function abrirMeuDia() {
    var cards = cartoesDoDia();
    $('md-trilho').innerHTML = cards.map(function (c) { return '<section class="md-card">' + c + '</section>'; }).join('');
    $('md-pontos').innerHTML = cards.map(function (_, i) { return '<span' + (i === 0 ? ' class="ativo"' : '') + '></span>'; }).join('');
    $('meu-dia').hidden = false;
    document.body.classList.add('md-aberto');
    $('md-trilho').scrollLeft = 0;
    posicao(0);
    gravar('inspireia_meudia_visto', chaveData(hojeLocal()));
  }

  // Bolinhas e botões acompanham o cartão da vez (como os parabéns do Integra).
  function posicao(i) {
    var total = $('md-pontos').children.length;
    [].forEach.call($('md-pontos').children, function (p, k) { p.classList.toggle('ativo', k === i); });
    $('md-voltar').hidden = i === 0;
    $('md-proximo').textContent = i >= total - 1 ? 'Continuar 💕' : 'Próximo';
  }
  function cartaoAtual() { var t = $('md-trilho'); return Math.round(t.scrollLeft / t.clientWidth); }

  function fecharMeuDia() {
    $('meu-dia').hidden = true;
    document.body.classList.remove('md-aberto');
    if (location.hash === '#meu-dia') history.replaceState(null, '', location.pathname + location.search.replace(/[?&]app=1/, '') + '#hoje');
  }

  function irPara(delta) {
    var t = $('md-trilho');
    t.scrollBy({left: delta * t.clientWidth, behavior: 'smooth'});
  }

  // ---------- Eventos ----------

  document.addEventListener('click', async function (e) {
    var b = e.target.closest('button, [data-lb-abrir]');
    if (!b) return;
    if (b.dataset.lbAbrir) { e.preventDefault(); fecharMeuDia(); abrirPainel(); }
    else if (b.dataset.lbFechar) $('lembrete').hidden = true;
    else if (b.dataset.lbSalvar) {
      var hora = $('lb-hora').value || '07:00';
      var marcadas = [].map.call(document.querySelectorAll('input[name="lb-area"]:checked'), function (x) { return x.value; });
      if (!marcadas.length) { estado('Marque pelo menos uma área.', true); return; }
      var pedido = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
      gravar('inspireia_lembrete', {hora: hora});
      gravar('inspireia_areas', marcadas);
      b.disabled = true; estado('Ligando…');
      try {
        var jaLigado = !!(await inscricaoAtual()) && Notification.permission === 'granted';
        await ativar(pedido);
        var teste = '';
        if (!jaLigado) {  // como no Integra: ao ligar, chega uma notificação de exemplo na hora
          try { await chamar('POST', '/api/push/teste', {inscricao: (await inscricaoAtual()).toJSON()}); teste = ' Chegou uma notificação de exemplo.'; } catch (er2) {}
        }
        estado('🔔 Pronto! Você vai receber seu dia todos os dias às ' + hora + '.' + teste);
        // fecha o painel e já mostra o dia de hoje com as áreas escolhidas
        setTimeout(function () { $('lembrete').hidden = true; abrirMeuDia(); }, 1800);
      }
      catch (er) { estado(er.message, true); }
      b.disabled = false;
    }
    else if (b.dataset.lbTeste) {
      b.disabled = true; estado('Enviando…');
      try {
        var insc = await inscricaoAtual();
        await chamar('POST', '/api/push/teste', {inscricao: insc.toJSON()});
        estado('Enviado. A notificação deve aparecer em alguns segundos.');
      } catch (er) { estado('Não consegui enviar: ' + er.message, true); }
      b.disabled = false;
    }
    else if (b.dataset.lbDesligar) { await desativar(); estado('Lembrete desligado. Seus dados de notificação foram apagados.'); setTimeout(abrirPainel, 1400); }
    else if (b.id === 'hj-meu-dia') abrirMeuDia();
    else if (b.dataset.mdFechar) fecharMeuDia();
    else if (b.dataset.mdAnt) irPara(-1);
    else if (b.dataset.mdProx) { if (cartaoAtual() >= $('md-pontos').children.length - 1) fecharMeuDia(); else irPara(1); }
    else if (b.dataset.mdChat) { fecharMeuDia(); if (window.inspireConversar) inspireConversar(''); }
    else if (b.dataset.mdTrilha) {
      fecharMeuDia();
      var bt = document.querySelector('[data-trilha="' + b.dataset.mdTrilha + '"]');
      if (bt) bt.click();
    }
  });

  document.addEventListener('keydown', function (e) {
    if ($('meu-dia').hidden) return;
    if (e.key === 'Escape') fecharMeuDia();
    if (e.key === 'ArrowRight') irPara(1);
    if (e.key === 'ArrowLeft') irPara(-1);
  });

  function iniciar() {
    var t = $('md-trilho');
    t.addEventListener('scroll', function () { posicao(cartaoAtual()); }, {passive: true});
    $('meu-dia').addEventListener('click', function (e) { if (e.target === this) fecharMeuDia(); });
    // Notificação tocada: abre direto nos cartões. Sem notificação: abre sozinho uma vez por dia
    // só no app instalado (tela de início); no site pelo navegador, apenas pelo botão.
    if (location.hash === '#meu-dia') abrirMeuDia();
    else if (instalado && ler('inspireia_meudia_visto', '') !== chaveData(hojeLocal())) setTimeout(abrirMeuDia, 700);
    window.addEventListener('hashchange', function () { if (location.hash === '#meu-dia') abrirMeuDia(); });
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.abrir === 'meu-dia') abrirMeuDia();
    });
    // Mantém o servidor em dia com o fuso e a trilha a cada visita.
    sincronizar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
