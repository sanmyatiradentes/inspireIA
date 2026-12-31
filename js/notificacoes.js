// InspireIA — dois lembretes diários, cada um no seu horário (📖 devocional e oração; 📚 leitura:
// sabedoria estoica, áreas escolhidas e passo da trilha) e a tela "Seu dia" em cartões.
// O servidor (api/push) guarda só o endereço de entrega do aparelho, os horários, o fuso,
// o que a pessoa escolheu ler e o passo da trilha; nada que identifique a pessoa.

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
  function maiuscula(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function indice(lista, n) { return ((n % lista.length) + lista.length) % lista.length; }
  function item(lista, n) { return lista[((n % lista.length) + lista.length) % lista.length]; }

  // O que entra na leitura: 'estoico' e as áreas marcadas; no começo, tudo.
  function itensEscolhidos() {
    var ids = ler('inspireia_areas', null);
    return Array.isArray(ids) && ids.length ? ids : ['estoico'].concat(C.areas.map(function (a) { return a.area_id; }));
  }
  function areasEscolhidas() {
    var ids = itensEscolhidos();
    return C.areas.filter(function (a) { return ids.indexOf(a.area_id) !== -1; });
  }
  function querEstoico() { return itensEscolhidos().indexOf('estoico') !== -1; }

  // Os dois lembretes, cada um com seu horário (a versão antiga tinha um só: vira o da leitura).
  function config() {
    var c = ler('inspireia_lembrete', {}) || {};
    if (c.hora && !c.leit) c = {leit: {on: true, hora: c.hora}};
    return {
      dev: {on: !c.dev || c.dev.on !== false, hora: (c.dev && c.dev.hora) || '06:00'},
      leit: {on: !c.leit || c.leit.on !== false, hora: (c.leit && c.leit.hora) || '12:00'},
      tri: {on: !c.tri || c.tri.on !== false, hora: (c.tri && c.tri.hora) || '08:00'},
    };
  }

  // Trilha em andamento com o passo mais recente (é ela que aparece no lembrete).
  // Trilhas em andamento (pode haver mais de uma; as pausadas ficam de fora), a mais recente primeiro.
  function trilhasAtivas() {
    var est = ler('inspireia_trilhas', {}), lista = [];
    C.trilhas.forEach(function (t) {
      var s = est[t.id];
      if (!s || s.pausada || s.feitos.length >= 21) return;
      lista.push({t: t, s: s, ultimo: [s.feitos[s.feitos.length - 1] || s.inicio || '', s.escolhida || ''].sort().pop()});
    });
    return lista.sort(function (a, b) { return a.ultimo < b.ultimo ? 1 : -1; });
  }
  // A do lembrete: a mais recente que ainda tem passo para hoje (senão, a mais recente).
  function trilhaAtiva() {
    var lista = trilhasAtivas(), hoje = chaveData(hojeLocal());
    return lista.filter(function (x) { return !INSPIRE_TRILHAS.fezHoje(x.s, hoje); })[0] || lista[0] || null;
  }

  // Trilha concluída mais recente (para os parabéns e a sugestão da próxima).
  function trilhaConcluida() {
    var est = ler('inspireia_trilhas', {}), melhor = null;
    C.trilhas.forEach(function (t) {
      var s = est[t.id];
      if (!s || s.feitos.length < 21) return;
      var ultimo = s.feitos[s.feitos.length - 1] || '';
      if (!melhor || ultimo > melhor.ultimo) melhor = {t: t, s: s, ultimo: ultimo};
    });
    return melhor;
  }
  // Até 3 trilhas para começar: primeiro as nunca feitas, depois as concluídas.
  function sugestoesTrilha() {
    var est = ler('inspireia_trilhas', {});
    var novas = C.trilhas.filter(function (t) { return !est[t.id]; });
    var feitas = C.trilhas.filter(function (t) { return est[t.id] && est[t.id].feitos.length >= 21; });
    return novas.concat(feitas).slice(0, 3);
  }
  function cartaoEscolherTrilha(titulo, texto) {
    return '<div class="md-capa"><h2>' + titulo + '</h2><p>' + texto + '</p>' + sugestoesTrilha().map(function (t) {
      return '<div class="md-sugestao"><b>' + esc(t.nome) + '</b><span>' + esc(t.subtitulo) + '</span>' +
        '<button class="hj-btn" data-md-comecar="' + esc(t.id) + '">Começar</button></div>';
    }).join('') + '</div>';
  }

  // A trilha escolhida no painel: começa hoje se ainda não começou e passa a ser a do lembrete.
  function escolherTrilha(id) {
    var est = ler('inspireia_trilhas', {});
    if (!est[id] || est[id].feitos.length >= 21) est[id] = {inicio: chaveData(hojeLocal()), feitos: []};
    delete est[id].pausada;  // retomar uma pausada continua do dia em que parou
    est[id].escolhida = new Date().toISOString();
    gravar('inspireia_trilhas', est);
    document.dispatchEvent(new CustomEvent('inspireia:trilha-escolhida'));
  }

  function pausarTrilha(id) {
    var est = ler('inspireia_trilhas', {});
    if (est[id]) { est[id].pausada = true; gravar('inspireia_trilhas', est); }
  }

  // Lista das 10 trilhas para incluir, pausar, retomar ou refazer (várias ao mesmo tempo).
  function cartaoTrilhas() {
    var est = ler('inspireia_trilhas', {});
    return '<div class="hj-tag">🧭 Suas trilhas</div><h3 class="hj-tit">Incluir ou trocar trilha</h3>' +
      '<p>Você pode fazer mais de uma ao mesmo tempo. Pausar guarda o progresso para retomar depois.</p>' +
      C.trilhas.map(function (t) {
        var s = est[t.id], n = s ? s.feitos.length : 0, situacao, botao;
        if (!s) { situacao = 'Nova'; botao = '<button class="hj-btn" data-md-comecar="' + esc(t.id) + '">Incluir</button>'; }
        else if (n >= 21) { situacao = '✓ Concluída'; botao = '<button class="hj-btn discreto" data-md-comecar="' + esc(t.id) + '">Refazer</button>'; }
        else if (s.pausada) { situacao = 'Pausada no dia ' + (n + 1); botao = '<button class="hj-btn" data-md-comecar="' + esc(t.id) + '">Retomar</button>'; }
        else { situacao = 'Em andamento · dia ' + Math.min(n + 1, 21); botao = '<button class="hj-btn discreto" data-md-pausar="' + esc(t.id) + '">Pausar</button>'; }
        return '<div class="md-sugestao' + (s && !s.pausada && n < 21 ? ' ativa' : '') + '"><b>' + esc(t.nome) + '</b><span>' + esc(situacao) + ' · ' + esc(t.subtitulo) + '</span>' + botao + '</div>';
      }).join('');
  }

  // ---------- Ouvir (voz do aparelho), como o "Ouvir o dia" ----------

  var falando = null;
  function vozPt() {
    var vozes = speechSynthesis.getVoices().filter(function (v) { return /^pt(-|_)BR/i.test(v.lang); });
    // versões "Aprimorada"/"Premium" (baixadas nos Ajustes do iPhone) soam bem menos robóticas
    var boa = vozes.filter(function (x) { return /aprimorad|enhanced|premium|natural|neural/i.test(x.name); })[0];
    if (boa) return boa;
    var pref = ['Luciana', 'Google português do Brasil', 'Francisca', 'Thalita', 'Microsoft Maria'];
    for (var i = 0; i < pref.length; i++) {
      var v = vozes.filter(function (x) { return x.name.indexOf(pref[i]) === 0; })[0];
      if (v) return v;
    }
    return vozes[0] || null;
  }
  var tocador = null;  // áudio gravado (voz Aoede, Vercel Blob)
  var elAudio = null;  // um só tocador, reaproveitado: o iPhone bloqueia tocadores novos fora do toque
  function obterAudio() { if (!elAudio) elAudio = new Audio(); return elAudio; }
  function urlAudio(chave) {
    var A = window.INSPIRE_AUDIOS;
    return A && A.a && A.a[chave] ? A.base + A.a[chave] + '.mp3' : null;
  }
  function pararFala() {
    if (tocador) { tocador.pause(); tocador.onended = tocador.onerror = null; tocador = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (falando) { falando.textContent = '🎧 Ouvir'; falando.classList.remove('falando'); }
    falando = null;
  }
  // aoTerminar: usado pelo "Ouvir tudo" para seguir ao próximo cartão
  function ouvirCartao(botao, aoTerminar) {
    var era = falando === botao;
    if (!aoTerminar) pararTudo();  // tocar no Ouvir de um cartão interrompe o "Ouvir tudo"
    pararFala();
    if (era) return;
    var terminou = function () { if (falando === botao) { pararFala(); if (aoTerminar) aoTerminar(); } };
    var url = urlAudio(botao.dataset.mdOuvir);
    if (url) {
      tocador = obterAudio();
      tocador.src = url;
      falando = botao; botao.textContent = '⏹ Parar'; botao.classList.add('falando');
      tocador.onended = terminou;
      tocador.onerror = function () { pararFala(); vozDoAparelho(botao, aoTerminar); };  // sem internet: voz do celular
      tocador.play().catch(function () { pararFala(); vozDoAparelho(botao, aoTerminar); });
      return;
    }
    vozDoAparelho(botao, aoTerminar);
  }
  function vozDoAparelho(botao, aoTerminar) {
    if (!('speechSynthesis' in window)) { alert('Seu aparelho não tem leitura em voz alta.'); return; }
    var copia = botao.closest('.md-card').cloneNode(true);
    [].forEach.call(copia.querySelectorAll('button, .tr-msg'), function (x) { x.remove(); });
    var texto = copia.innerText.replace(/[📖🙏🏛️🌱🧭↗]/g, ' ').replace(/·/g, ',');
    var frases = (texto.match(/[^.!?…\n]+[.!?…]*/g) || []).map(function (f) { return f.trim(); }).filter(Boolean);
    var voz = vozPt();
    falando = botao; botao.textContent = '⏹ Parar'; botao.classList.add('falando');
    frases.forEach(function (f, i) {
      var u = new SpeechSynthesisUtterance(f);
      u.lang = 'pt-BR'; u.rate = 0.98;
      if (voz) u.voice = voz;
      if (i === frases.length - 1) u.onend = function () { if (falando === botao) { pararFala(); if (aoTerminar) aoTerminar(); } };
      speechSynthesis.speak(u);
    });
  }
  if ('speechSynthesis' in window) speechSynthesis.getVoices();

  // "Ouvir tudo": lê os cartões em sequência, a partir do que está na tela, passando sozinho.
  var tudoAtivo = false;
  function botaoTudo(ativo) {
    var b = $('md-tudo');
    if (b) { b.textContent = ativo ? '⏹ Parar' : '🎧 Ouvir tudo'; b.classList.toggle('falando', ativo); }
  }
  function pararTudo() { if (tudoAtivo) { tudoAtivo = false; botaoTudo(false); } }
  function ouvirTudo() {
    if (tudoAtivo) { pararTudo(); pararFala(); return; }
    var botoes = [].slice.call(document.querySelectorAll('#md-trilho [data-md-ouvir]'));
    if (!botoes.length) return;
    var cards = [].slice.call(document.querySelectorAll('#md-trilho .md-card'));
    var inicio = cartaoAtual(), i = 0;
    while (i < botoes.length && cards.indexOf(botoes[i].closest('.md-card')) < inicio) i++;
    if (i >= botoes.length) i = 0;
    tudoAtivo = true; botaoTudo(true);
    (function seguir() {
      if (!tudoAtivo || $('meu-dia').hidden) return;
      if (i >= botoes.length) { pararTudo(); return; }
      var b = botoes[i++], t = $('md-trilho');
      t.scrollTo({left: cards.indexOf(b.closest('.md-card')) * t.clientWidth, behavior: 'smooth'});
      ouvirCartao(b, seguir);
    })();
  }

  // ---------- Compartilhar no story (Instagram) ou status (WhatsApp) ----------
  // Monta uma imagem 1080×1920 com a mensagem do cartão e abre o compartilhamento do celular.

  function dadosDaChave(chave) {
    var p = chave.split(':'), i = Number(p[p.length - 1]);
    if (p[0] === 'dev') { var d = C.devocional[i]; return {tag: 'DEVOCIONAL', titulo: d.tema, texto: d.ideia_central, rodape: d.referencia}; }
    if (p[0] === 'ora') { var o = C.devocional[i]; return {tag: 'ORAÇÃO DO DIA', titulo: o.tema, texto: o.oracao, rodape: ''}; }
    if (p[0] === 'est') { var e = C.estoico[i]; return {tag: 'SABEDORIA ESTOICA', titulo: '', texto: '“' + e.frase + '”', rodape: e.autor + ' — ' + e.obra, italico: true}; }
    if (p[0] === 'area') {
      var a = C.areas.filter(function (x) { return x.area_id === p[1]; })[0], l = a.licoes[i];
      return {tag: a.area_nome.toUpperCase(), titulo: l.titulo, texto: 'Pratique hoje: ' + l.pratica, rodape: l.fonte};
    }
    if (p[0] === 'tri') {
      var t = C.trilhas.filter(function (x) { return x.id === p[1]; })[0], dia = t.dias[i];
      return {tag: 'TRILHA · ' + t.nome.toUpperCase(), titulo: 'Dia ' + (i + 1) + ': ' + dia.titulo, texto: dia.acao, rodape: 'Trilhas de 21 dias, um passo por dia'};
    }
    return null;
  }

  // Escreve uma linha justificada: distribui a sobra entre as palavras (última linha do parágrafo fica à esquerda).
  function linhaJustificada(ctx, linha, x, y, largura, justificar) {
    var palavras = linha.split(' ');
    if (!justificar || palavras.length < 2) { ctx.fillText(linha, x, y); return; }
    var soma = palavras.reduce(function (t, w) { return t + ctx.measureText(w).width; }, 0);
    var espaco = (largura - soma) / (palavras.length - 1);
    if (espaco > ctx.measureText(' ').width * 8) { ctx.fillText(linha, x, y); return; }  // só não estica linha curtíssima
    palavras.forEach(function (w) { ctx.fillText(w, x, y); x += ctx.measureText(w).width + espaco; });
  }

  function quebrar(ctx, texto, largura) {
    var palavras = String(texto).split(/\s+/), linhas = [], linha = '';
    palavras.forEach(function (w) {
      var teste = linha ? linha + ' ' + w : w;
      if (ctx.measureText(teste).width > largura && linha) { linhas.push(linha); linha = w; } else linha = teste;
    });
    if (linha) linhas.push(linha);
    return linhas;
  }

  function carregarImagem(src) {
    return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = src; });
  }

  async function imagemStory(dados) {
    var W = 1080, H = 1920, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    try { await Promise.all([document.fonts.load('700 80px "Cormorant Garamond"'), document.fonts.load('italic 600 70px "Cormorant Garamond"'),
      document.fonts.load('600 40px "Outfit"'), document.fonts.load('400 40px "Outfit"')]); } catch (e) {}
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#2b0a1b'); g.addColorStop(0.55, '#632240'); g.addColorStop(1, '#8b2555');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // círculos suaves, como na logo
    ctx.strokeStyle = 'rgba(230,148,176,.18)'; ctx.lineWidth = 6;
    [[540, 1650, 420, 120], [540, 1650, 260, 70]].forEach(function (c) { ctx.beginPath(); ctx.ellipse(c[0], c[1], c[2], c[3], 0, 0, 2 * Math.PI); ctx.stroke(); });
    var logo = await carregarImagem('/img/icone-192.png');
    if (logo) ctx.drawImage(logo, 90, 150, 120, 120);
    ctx.fillStyle = '#fff'; ctx.font = '700 64px "Cormorant Garamond", Georgia, serif'; ctx.textBaseline = 'middle';
    ctx.fillText('Inspire', 235, 212); var w = ctx.measureText('Inspire').width;
    ctx.fillStyle = '#E694B0'; ctx.fillText('IA', 235 + w, 212);
    var M = 90, L = W - 2 * M;
    ctx.textBaseline = 'alphabetic';
    // escolhe o tamanho do texto principal para o bloco caber entre o topo e os círculos
    var tam = dados.italico ? 76 : 56;
    function bloco(y, desenhar) {
      ctx.fillStyle = '#E694B0'; ctx.font = '600 34px "Outfit", Arial, sans-serif';
      quebrar(ctx, dados.tag, L).forEach(function (ln) { if (desenhar) ctx.fillText(ln, M, y); y += 48; });
      y += 30;
      if (dados.titulo) {
        ctx.fillStyle = '#fff'; ctx.font = '700 84px "Cormorant Garamond", Georgia, serif';
        quebrar(ctx, dados.titulo, L).forEach(function (ln) { if (desenhar) ctx.fillText(ln, M, y + 60); y += 96; });
        y += 60;
      }
      ctx.font = (dados.italico ? 'italic 600 ' + tam + 'px "Cormorant Garamond", Georgia, serif' : '400 ' + tam + 'px "Outfit", Arial, sans-serif');
      ctx.fillStyle = 'rgba(255,255,255,.93)';
      var lt = quebrar(ctx, dados.texto, L);
      lt.forEach(function (ln, k) { if (desenhar) linhaJustificada(ctx, ln, M, y + tam, L, k < lt.length - 1); y += tam * 1.45; });
      if (dados.rodape) {
        y += 40; ctx.fillStyle = '#E694B0'; ctx.font = '600 36px "Outfit", Arial, sans-serif';
        quebrar(ctx, dados.rodape, L).forEach(function (ln) { if (desenhar) ctx.fillText(ln, M, y + 36); y += 50; });
      }
      return y;
    }
    var TOPO = 360, BASE = 1480;
    while (tam > 30 && bloco(0, false) > BASE - TOPO) tam -= 2;
    var altura = bloco(0, false);
    bloco(TOPO + Math.max(0, (BASE - TOPO - altura) / 2), true);  // centralizado na altura
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '600 38px "Outfit", Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('inspireia.com.br', W / 2, 1830);
    return new Promise(function (ok) { cv.toBlob(ok, 'image/png'); });
  }

  // ---------- Texto completo: várias imagens de story numeradas (1/3, 2/3…) + o texto escrito ----------

  function textoCompleto(chave) {
    var p = chave.split(':'), i = Number(p[p.length - 1]), d;
    if (p[0] === 'dev') { d = C.devocional[i]; return {tag: 'DEVOCIONAL', partes: [['titulo', d.tema], ['fonte', d.referencia],
      ['frase', d.ideia_central], ['texto', d.reflexao], ['rotulo', 'ORAÇÃO'], ['frase', d.oracao], ['rotulo', 'AÇÃO DE HOJE'], ['texto', d.acao]]}; }
    if (p[0] === 'ora') { d = C.devocional[i]; return {tag: 'ORAÇÃO E AÇÃO DE HOJE', partes: [['titulo', d.tema], ['rotulo', 'ORAÇÃO'],
      ['frase', d.oracao], ['rotulo', 'AÇÃO DE HOJE'], ['texto', d.acao]]}; }
    if (p[0] === 'est') { d = C.estoico[i]; return {tag: 'SABEDORIA ESTOICA', partes: [['frase', '“' + d.frase + '”'],
      ['fonte', d.autor + ' — ' + d.obra], ['texto', d.aplicacao], ['rotulo', 'EXERCÍCIO'], ['texto', d.pratica]]}; }
    if (p[0] === 'area') {
      var a = C.areas.filter(function (x) { return x.area_id === p[1]; })[0]; d = a.licoes[i];
      return {tag: a.area_nome.toUpperCase(), partes: [['titulo', d.titulo], ['fonte', d.fonte], ['texto', d.ideia],
        ['rotulo', 'PRATIQUE HOJE'], ['texto', d.pratica], ['frase', d.pergunta]]};
    }
    if (p[0] === 'tri') {
      var t = C.trilhas.filter(function (x) { return x.id === p[1]; })[0]; d = t.dias[i];
      return {tag: 'TRILHA · ' + t.nome.toUpperCase(), partes: [['titulo', 'Dia ' + (i + 1) + ' de 21: ' + d.titulo],
        ['texto', d.acao], ['rotulo', 'POR QUÊ'], ['texto', d.por_que]]};
    }
    return null;
  }

  var ESTILO = {
    titulo: {fonte: '700 76px "Cormorant Garamond", Georgia, serif', cor: '#fff', alt: 88, antes: 0, depois: 26},
    frase: {fonte: 'italic 600 50px "Cormorant Garamond", Georgia, serif', cor: '#fff', alt: 66, antes: 10, depois: 24},
    texto: {fonte: '400 40px "Outfit", Arial, sans-serif', cor: 'rgba(255,255,255,.92)', alt: 58, antes: 6, depois: 22},
    rotulo: {fonte: '600 32px "Outfit", Arial, sans-serif', cor: '#E694B0', alt: 44, antes: 24, depois: 6},
    fonte: {fonte: '600 34px "Outfit", Arial, sans-serif', cor: '#E694B0', alt: 46, antes: 0, depois: 24},
  };

  async function imagensTextoCompleto(dados) {
    var W = 1080, H = 1920, M = 90, L = W - 2 * M, TOPO = 400, BASE = 1700;
    try { await Promise.all([document.fonts.load('700 80px "Cormorant Garamond"'), document.fonts.load('italic 600 60px "Cormorant Garamond"'),
      document.fonts.load('600 40px "Outfit"'), document.fonts.load('400 40px "Outfit"')]); } catch (e) {}
    var med = document.createElement('canvas').getContext('2d');
    // monta as linhas e divide em páginas
    var paginas = [[]], y = TOPO;
    dados.partes.forEach(function (parte) {
      var st = ESTILO[parte[0]];
      med.font = st.fonte;
      var linhas = quebrar(med, parte[1], L);
      y += st.antes;
      linhas.forEach(function (ln, k) {
        var extra = (parte[0] === 'rotulo' && k === 0) ? 1 : 0;  // rótulo não fica sozinho no fim da página
        if (y + st.alt * (1 + extra) > BASE) { paginas.push([]); y = TOPO; }
        paginas[paginas.length - 1].push({t: ln, st: st, y: y + st.alt * 0.8,
          justo: (parte[0] === 'texto' || parte[0] === 'frase') && k < linhas.length - 1});
        y += st.alt;
      });
      y += st.depois;
    });
    var logo = await carregarImagem('/img/icone-192.png'), blobs = [];
    for (var n = 0; n < paginas.length; n++) {
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      var ctx = cv.getContext('2d');
      var g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#2b0a1b'); g.addColorStop(0.55, '#632240'); g.addColorStop(1, '#8b2555');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      if (logo) ctx.drawImage(logo, 90, 150, 120, 120);
      ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = '700 64px "Cormorant Garamond", Georgia, serif';
      ctx.fillText('Inspire', 235, 212); var w = ctx.measureText('Inspire').width;
      ctx.fillStyle = '#E694B0'; ctx.fillText('IA', 235 + w, 212);
      if (paginas.length > 1) { ctx.textAlign = 'right'; ctx.font = '600 36px "Outfit", Arial, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.fillText((n + 1) + '/' + paginas.length, W - 90, 212); ctx.textAlign = 'left'; }
      ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#E694B0'; ctx.font = '600 32px "Outfit", Arial, sans-serif';
      ctx.fillText(dados.tag + (n > 0 ? ' (continuação)' : ''), M, 340);
      paginas[n].forEach(function (l) { ctx.font = l.st.fonte; ctx.fillStyle = l.st.cor; linhaJustificada(ctx, l.t, M, l.y, L, l.justo); });
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '600 38px "Outfit", Arial, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(n < paginas.length - 1 ? 'continua →' : 'inspireia.com.br', W / 2, 1830);
      blobs.push(await new Promise(function (ok) { cv.toBlob(ok, 'image/png'); }));
    }
    return blobs;
  }

  window.inspireCompartilharCompleto = async function (chave, botao) {
    var dados = textoCompleto(chave);
    if (!dados) return;
    var rotulo = botao ? botao.textContent : '';
    if (botao) { botao.disabled = true; botao.textContent = '⏳ Preparando…'; }
    try {
      var blobs = await imagensTextoCompleto(dados), base = 'inspireia-' + chave.replace(/:/g, '-') + '-completo';
      var arquivos = blobs.map(function (b, n) { return new File([b], base + '-' + (n + 1) + '.png', {type: 'image/png'}); });
      var texto = dados.partes.map(function (p) { return p[1]; }).join('\n\n') + '\n\ninspireia.com.br';
      if (navigator.canShare && navigator.canShare({files: arquivos})) {
        await navigator.share({files: arquivos, title: 'InspireIA', text: texto});
      } else {  // computador: baixa as imagens
        arquivos.forEach(function (f) {
          var a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name;
          document.body.appendChild(a); a.click(); a.remove();
        });
      }
    } catch (e) { /* a pessoa fechou o compartilhamento */ }
    if (botao) { botao.disabled = false; botao.textContent = rotulo; }
  };

  window.inspireCompartilhar = async function (chave, botao) {
    var dados = dadosDaChave(chave);
    if (!dados) return;
    var rotulo = botao ? botao.textContent : '';
    if (botao) { botao.disabled = true; botao.textContent = '⏳ Preparando…'; }
    try {
      var blob = await imagemStory(dados);
      var arquivo = new File([blob], 'inspireia-' + chave.replace(/:/g, '-') + '.png', {type: 'image/png'});
      if (navigator.canShare && navigator.canShare({files: [arquivo]})) {
        await navigator.share({files: [arquivo], title: 'InspireIA', text: 'inspireia.com.br'});
      } else {  // computador: baixa a imagem
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = arquivo.name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      }
    } catch (e) { /* a pessoa fechou o compartilhamento */ }
    if (botao) { botao.disabled = false; botao.textContent = rotulo; }
  };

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
    var cfg = config(), ta = trilhaAtiva() || trilhaConcluida();
    return {
      inscricao: insc.toJSON(),
      hora: cfg.leit.hora, leit_on: cfg.leit.on,
      dev_hora: cfg.dev.hora, dev_on: cfg.dev.on,
      trilha_hora: cfg.tri.hora, trilha_on: cfg.tri.on,
      fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Manaus',
      area: itensEscolhidos().join(','),
      trilha: ta ? ta.t.id : null,
      trilha_feitos: ta ? ta.s.feitos.length : null,
      trilha_ultimo: ta ? INSPIRE_TRILHAS.ultimoDia(ta.s) : null,
      trilha_extra: Math.max(0, trilhasAtivas().length - 1),
    };
  }

  async function chamar(metodo, url, corpo) {
    var r = await fetch(url, {method: metodo, headers: {'Content-Type': 'application/json'}, body: corpo ? JSON.stringify(corpo) : undefined});
    var j = {};
    try { j = await r.json(); } catch (e) {}
    if (!r.ok) { var er = new Error(j.erro || ('erro ' + r.status)); er.refazer = !!j.refazer; er.status = j.status; throw er; }
    return j;
  }

  // perm: a promessa de Notification.requestPermission(), pedida no mesmo instante do toque
  // (o iPhone recusa em silêncio se houver qualquer espera antes do pedido).
  async function ativar(perm) {
    perm = await perm;
    if (perm !== 'granted') throw new Error('As notificações foram bloqueadas. No iPhone: Ajustes › Notificações › InspireIA › Permitir Notificações. No Android: toque no cadeado ao lado do endereço › Notificações › Permitir. Depois tente de novo.');
    await conectar();
  }

  // Liga este aparelho ao servidor. Se o endereço guardado já morreu (a Apple/Google invalidou),
  // joga fora e cria outro: reenviar o velho diria "pronto" sem nunca chegar nada.
  async function conectar(novo) {
    var reg = await navigator.serviceWorker.ready;
    var insc = await reg.pushManager.getSubscription();
    if (insc && novo) { await insc.unsubscribe(); insc = null; }
    if (!insc) {
      var chave = (await chamar('GET', '/api/push/inscrever')).chave;
      insc = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: base64ParaBytes(chave)});
    }
    try { await chamar('POST', '/api/push/inscrever', dadosParaServidor(insc)); }
    catch (e) { if (e.refazer && !novo) return conectar(true); throw e; }
    gravar('inspireia_lembrete_ligado', true);
    avisoReligar(false);
    return insc;
  }

  // Notificação que confirma os horários; se o endereço estiver morto, refaz a ligação e tenta de novo.
  async function confirmarHorarios() {
    var enviar = async function () { return chamar('POST', '/api/push/teste', {inscricao: (await inscricaoAtual()).toJSON(), confirmar: true}); };
    try { await enviar(); }
    catch (e) { if (!e.status || e.status[0] !== 'removida') throw e; await conectar(true); await enviar(); }
  }

  // Aviso de que os lembretes pararam, com um botão que religa em um toque.
  function avisoReligar(mostrar) {
    [].forEach.call(document.querySelectorAll('.lb-religar'), function (x) { x.remove(); });
    if (!mostrar) return;
    var html = '<span>🔔 Seus lembretes pararam de chegar.</span><button class="btn-primary" data-lb-religar="1">Religar</button>' +
      '<button class="lb-religar-x" data-lb-religar-x="1" aria-label="Dispensar">×</button>';
    [[document.querySelector('#meu-dia .md-trilho'), ''], [null, ' fixo']].forEach(function (onde) {
      var d = document.createElement('div'); d.className = 'lb-religar' + onde[1]; d.innerHTML = html;
      if (onde[0]) onde[0].parentNode.insertBefore(d, onde[0]); else document.body.appendChild(d);
    });
  }

  async function desativar() {
    gravar('inspireia_lembrete_ligado', false);
    avisoReligar(false);
    var insc = await inscricaoAtual();
    if (insc) {
      try { await chamar('DELETE', '/api/push/inscrever', {inscricao: insc.toJSON()}); } catch (e) {}
      await insc.unsubscribe();
    }
  }

  // Passo da trilha e área preferida mudaram: atualiza o servidor (se o lembrete estiver ligado).
  async function sincronizar() {
    if (!suporta) return;
    var ligado = ler('inspireia_lembrete_ligado', null);
    if (ligado === false) return;
    try {
      var insc = await inscricaoAtual();
      if (Notification.permission === 'granted' && (insc || ligado)) await conectar();
      // sem ligação, mas a pessoa já tinha ligado antes (ou a permissão foi retirada): avisa
      else if (ligado || (Notification.permission === 'granted' && ler('inspireia_lembrete', null))) avisoReligar(true);
    } catch (e) { if (navigator.onLine !== false && !(e instanceof TypeError)) avisoReligar(true); }
  }
  document.addEventListener('inspireia:trilhas', function () {
    sincronizar();
    // marcou o passo pelo cartão (ou concluiu a trilha): atualiza os cartões abertos no mesmo lugar
    if (!$('meu-dia').hidden) abrirMeuDia(modoAberto, true);
  });

  // Virou o dia com os cartões abertos: troca pelos de hoje (se estiver ouvindo, ao voltar para o app).
  var cartoesVelhos = false;
  function trocarCartoes() {
    if (!cartoesVelhos || falando || document.visibilityState !== 'visible') return;
    cartoesVelhos = false;
    if (!$('meu-dia').hidden) abrirMeuDia(modoAberto, true);
  }
  document.addEventListener('inspireia:novo-dia', function () { cartoesVelhos = true; trocarCartoes(); });
  document.addEventListener('visibilitychange', trocarCartoes);

  // ---------- Painel "Lembrete diário" ----------

  async function abrirPainel() {
    var cfg = config(), itens = itensEscolhidos();
    var insc = await inscricaoAtual().catch(function () { return null; });
    var ligado = !!insc && Notification.permission === 'granted';
    var aviso = '';
    if (!suporta && ios && !instalado) {
      aviso = '<p class="lb-aviso">No iPhone, as notificações só funcionam com a InspireIA <b>instalada na tela de início</b>: toque em <b>Compartilhar</b> ⬆️ e depois em <b>Adicionar à Tela de Início</b>. Abra pelo ícone e volte aqui.</p>';
    } else if (!suporta) {
      aviso = '<p class="lb-aviso">Este navegador não recebe notificações. No celular, use o Chrome (Android) ou instale a InspireIA na tela de início (iPhone).</p>';
    } else if (Notification.permission === 'denied') {
      aviso = '<p class="lb-aviso">As notificações estão bloqueadas para a InspireIA. No iPhone: Ajustes › Notificações › InspireIA › Permitir Notificações.</p>';
    }
    function marca(id, nome) {
      return '<label class="lb-area"><input type="checkbox" name="lb-area" value="' + esc(id) + '"' + (itens.indexOf(id) !== -1 ? ' checked' : '') + '> ' + esc(nome) + '</label>';
    }
    var resumo = [];
    if (cfg.dev.on) resumo.push('📖 devocional às ' + cfg.dev.hora);
    if (cfg.leit.on) resumo.push('📚 leitura às ' + cfg.leit.hora);
    var ta = trilhaAtiva();
    if (cfg.tri.on && ta) resumo.push('🧭 trilha às ' + cfg.tri.hora);
    $('lembrete-caixa').innerHTML =
      '<button class="tr-fechar" data-lb-fechar="1" aria-label="Fechar">×</button>' +
      '<img src="/img/icone-192.png" alt="" width="52" height="52">' +
      '<h3>Receber meu dia</h3>' +
      '<p class="lb-sub">Até três lembretes por dia, cada um no horário que você escolher. Ligue só os que quiser.</p>' +
      aviso +
      '<div class="lb-bloco">' +
        '<label class="lb-liga"><input type="checkbox" id="lb-dev-on"' + (cfg.dev.on ? ' checked' : '') + '> <b>📖 Devocional e oração</b></label>' +
        '<p class="lb-expl">A passagem bíblica do dia, a reflexão, a oração e a ação de hoje.</p>' +
        '<label class="lb-campo">Horário<input type="time" id="lb-dev-hora" value="' + esc(cfg.dev.hora) + '"></label>' +
      '</div>' +
      '<div class="lb-bloco">' +
        '<label class="lb-liga"><input type="checkbox" id="lb-leit-on"' + (cfg.leit.on ? ' checked' : '') + '> <b>📚 Leitura do dia</b></label>' +
        '<p class="lb-expl">Os textos que você marcar abaixo.</p>' +
        '<label class="lb-campo">Horário<input type="time" id="lb-leit-hora" value="' + esc(cfg.leit.hora) + '"></label>' +
        '<div class="lb-campo">O que quero ler <small>(marque quantos quiser)</small><div class="lb-areas">' +
          marca('estoico', 'Sabedoria estoica') + C.areas.map(function (a) { return marca(a.area_id, a.area_nome); }).join('') +
        '</div></div>' +
      '</div>' +
      '<div class="lb-bloco">' +
        '<label class="lb-liga"><input type="checkbox" id="lb-tri-on"' + (cfg.tri.on ? ' checked' : '') + '> <b>🧭 Trilha de 21 dias</b></label>' +
        '<p class="lb-expl">O passo do dia da sua trilha. Não avisa se você já fez o passo de hoje.</p>' +
        '<label class="lb-campo">Horário<input type="time" id="lb-tri-hora" value="' + esc(cfg.tri.hora) + '"></label>' +
        '<label class="lb-campo">Trilha<select id="lb-tri">' +
          (ta ? '' : '<option value="">Escolha uma trilha para começar</option>') +
          C.trilhas.map(function (t) {
            var s = ler('inspireia_trilhas', {})[t.id], feitos = s ? s.feitos.length : 0;
            var rot = t.nome + (feitos >= 21 ? ' (concluída)' : s ? ' (dia ' + Math.min(feitos + 1, 21) + ')' : '');
            return '<option value="' + esc(t.id) + '"' + (ta && ta.t.id === t.id ? ' selected' : '') + '>' + esc(rot) + '</option>';
          }).join('') +
        '</select></label>' +
      '</div>' +
      '<p class="lb-estado" id="lb-estado">' + (ligado && resumo.length ? '🔔 Ligado: ' + esc(resumo.join(' · ')) + '.' : 'Lembretes desligados.') + '</p>' +
      '<div class="lb-botoes">' +
        (suporta ? '<button class="btn-primary" data-lb-salvar="1">' + (ligado ? 'Salvar' : '🔔 Ligar lembretes') + '</button>' : '') +
        (ligado ? '<button class="hj-btn" data-lb-teste="1">Enviar um teste agora</button><button class="hj-btn discreto" data-lb-desligar="1">Desligar tudo</button>' : '') +
      '</div>' +
      '<p class="lb-priv">Guardamos só os horários, o fuso, o que você escolheu ler, a trilha e o passo dela e o endereço de entrega do seu aparelho, sem nome nem e-mail. Desligar apaga tudo.</p>';
    $('lembrete').hidden = false;
  }

  function estado(msg, erro) {
    var el = $('lb-estado');
    if (el) { el.textContent = msg; el.classList.toggle('erro', !!erro); }
  }

  // ---------- Tela "Seu dia" (cartões para passar com o dedo) ----------

  // modo: 'devocional' (devocional + oração), 'leitura' (estoico e áreas), 'trilha' (passo do dia) ou 'tudo'.
  function cartoesDoDia(modo) {
    var n = numeroDia(), d = hojeLocal();
    var dev = item(C.devocional, n), est = item(C.estoico, n);
    var areas = areasEscolhidas(), ta = trilhaAtiva();
    // 'tudo' = o que a pessoa marcou no painel (devocional, leitura e trilha que estiverem ligados).
    var cfg = config();
    var comDev = modo === 'devocional' || (modo === 'tudo' && cfg.dev.on);
    var comLeit = modo === 'leitura' || (modo === 'tudo' && cfg.leit.on);
    var conc = ta ? null : trilhaConcluida();
    var comTri = (modo === 'trilha' || (modo === 'tudo' && cfg.tri.on)) && (ta || conc || modo === 'trilha');
    var comEst = comLeit && querEstoico();
    if (modo === 'tudo' && !comDev && !comLeit && !comTri) comDev = true;  // tudo desligado: mostra ao menos o devocional
    var url = 'https://www.bibliaonline.com.br/ntlh/' + dev.livro_slug + '/' + dev.capitulo;
    var partes = [];
    if (comDev) partes.push('devocional e oração');
    if (comEst) partes.push('sabedoria estoica');
    if (comLeit && areas.length) partes.push(areas.length === 1 ? 'o aprendizado de ' + esc(areas[0].area_nome) : areas.length + ' aprendizados');
    if (comTri) partes.push(ta ? 'o passo da sua trilha' : 'a escolha da sua próxima trilha');
    if (!partes.length) partes.push('comece uma trilha de 21 dias para receber um passo por dia');
    var titulo = {devocional: 'Seu devocional', leitura: 'Sua leitura do dia', trilha: 'Sua trilha de hoje'}[modo] || 'Seu dia na InspireIA';
    var capa = '<div class="md-capa"><img src="/img/icone-192.png" alt="" width="64" height="64"><p class="md-data">' + d.getDate() + ' de ' + MESES[d.getMonth()] + '</p>' +
      '<h2>' + titulo + '</h2><p>' + maiuscula(partes.join(', ').replace(/, ([^,]*)$/, ' e $1')) + '.</p><p class="md-dica">Deslize →</p></div>';
    var cards = [capa];
    // cada cartão de conteúdo começa com <!--k:chave--> (chave do áudio gravado em conteudo/audios.js)
    var iDev = indice(C.devocional, n), iEst = indice(C.estoico, n);
    if (comDev) cards.push(
      '<!--k:dev:' + iDev + '--><div class="hj-tag">📖 Devocional</div><h3 class="hj-tit">' + esc(dev.tema) + '</h3>' +
        '<a class="hj-ref" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(dev.referencia) + ' <span>· ler na NTLH ↗</span></a>' +
        '<p class="hj-ideia">' + esc(dev.ideia_central) + '</p><p>' + esc(dev.reflexao) + '</p>' + inspireAviso('dev'),
      '<!--k:ora:' + iDev + '--><div class="hj-tag">🙏 Oração e ação de hoje</div><h3 class="hj-tit">' + esc(dev.tema) + '</h3>' +
        '<div class="hj-oracao md-oracao"><strong>Oração</strong><p>' + esc(dev.oracao) + '</p></div>' +
        '<div class="hj-acao"><strong>Ação de hoje</strong><p>' + esc(dev.acao) + '</p></div>');
    if (comEst) cards.push(
      '<!--k:est:' + iEst + '--><div class="hj-tag">🏛️ Sabedoria estoica</div><blockquote class="hj-frase">' + esc(est.frase) + '</blockquote>' +
        '<div class="hj-autor">' + esc(est.autor) + ' — <em>' + esc(est.obra) + '</em></div><p>' + esc(est.aplicacao) + '</p>' +
        '<div class="hj-acao"><strong>Exercício</strong><p>' + esc(est.pratica) + '</p></div>' + inspireAviso('est'));
    if (comLeit) areas.forEach(function (area) {
      var l = item(area.licoes, n);
      cards.push('<!--k:area:' + area.area_id + ':' + indice(area.licoes, n) + '--><div class="hj-tag">🌱 ' + esc(area.area_nome) + '</div><h3 class="hj-tit">' + esc(l.titulo) + '</h3>' +
        '<div class="hj-autor">' + esc(l.fonte) + '</div><p>' + esc(l.ideia) + '</p>' +
        '<div class="hj-acao"><strong>Pratique hoje</strong><p>' + esc(l.pratica) + '</p></div><p class="hj-pergunta">' + esc(l.pergunta) + '</p>');
    });
    if (comTri && ta) trilhasAtivas().forEach(function (x) {
      var feitoHoje = INSPIRE_TRILHAS.fezHoje(x.s, chaveData(d));
      var i = feitoHoje ? x.s.feitos.length - 1 : Math.min(x.s.feitos.length, 20), dia = x.t.dias[i];
      cards.push('<!--k:tri:' + x.t.id + ':' + i + '--><div class="hj-tag">🧭 Trilha · ' + esc(x.t.nome) + '</div><div class="tr-dia-num">Dia ' + (i + 1) + ' de 21</div>' +
        '<h3 class="hj-tit">' + esc(dia.titulo) + '</h3><p>' + esc(dia.acao) + '</p><p class="tr-pq"><strong>Por quê:</strong> ' + esc(dia.por_que) + '</p>' +
        (feitoHoje ? '<p class="tr-msg">✓ Você já fez o passo de hoje. O dia ' + (i + 2) + ' abre amanhã.</p>'
          : '<button class="btn-primary" data-feito="' + esc(x.t.id) + '">✓ Fiz hoje</button>') +
        '<button class="hj-btn" data-md-trilha="' + esc(x.t.id) + '">' + (feitoHoje ? 'Abrir minha trilha' : '✍️ Abrir na trilha para escrever') + '</button>' +
        '<button class="hj-btn" data-md-lista-trilhas="1">🔁 Incluir ou trocar trilha</button>');
    });
    else if (comTri && conc) {
      cards.push(cartaoEscolherTrilha('🎉 Você concluiu ' + esc(conc.t.nome) + '!',
        'Foram 21 dias de prática. Que tal a próxima?'));
    } else if (comTri) {
      cards.push(cartaoEscolherTrilha('🧭 Escolha sua trilha', 'Uma microação por dia, durante 21 dias.'));
    }
    // botão 🎧 Ouvir no topo de cada cartão de conteúdo (não na capa nem no encerramento)
    cards = cards.map(function (c) {
      var k = /^<!--k:([^>]+)-->/.exec(c);
      if (/^<div class="md-capa/.test(c)) return c;
      return '<div class="md-acoes"><button class="hj-btn md-ouvir" data-md-ouvir="' + (k ? esc(k[1]) : '1') + '">🎧 Ouvir</button>' +
        (k ? '<button class="hj-btn md-compartilhar" data-compartilhar-chave="' + esc(k[1]) + '">📤 Resumo</button>' +
          '<button class="hj-btn md-compartilhar" data-completo-chave="' + esc(k[1]) + '">📄 Texto completo</button>' : '') + '</div>' + c;
    });
    cards.push('<div class="md-capa"><h2>Bom dia de propósito 💕</h2><p>Quer conversar sobre algo que leu hoje ou sobre o que está vivendo?</p>' +
      '<button class="btn-primary" data-md-chat="1">Conversar com a InspireIA</button>' +
      '<button class="hj-btn" data-lb-abrir="1">🔔 Horários dos lembretes</button></div>');
    return cards;
  }

  var modoAberto = 'tudo';
  function abrirMeuDia(modo, manterPosicao) {
    if (!manterPosicao) pararTudo();
    pararFala();
    cartoesVelhos = false;
    modoAberto = ['devocional', 'leitura', 'trilha', 'trilhas'].indexOf(modo) !== -1 ? modo : 'tudo';
    var pos = manterPosicao ? cartaoAtual() : 0;
    var cards;
    if (modoAberto === 'trilhas') cards = [cartaoTrilhas()];
    else {
      cards = cartoesDoDia(modoAberto);
      // a capa ("Seu devocional · Deslize →") só aparece na primeira vez; depois abre direto no conteúdo
      if (manterPosicao || ler('inspireia_capa_vista', false) || ler('inspireia_meudia_visto', '')) cards.shift();
      gravar('inspireia_capa_vista', true);
    }
    $('md-trilho').innerHTML = cards.map(function (c) { return '<section class="md-card">' + c + '</section>'; }).join('');
    $('md-pontos').innerHTML = cards.map(function (_, i) { return '<span' + (i === 0 ? ' class="ativo"' : '') + '></span>'; }).join('');
    $('meu-dia').hidden = false;
    document.body.classList.add('md-aberto');
    $('md-trilho').style.scrollBehavior = 'auto';
    $('md-trilho').scrollLeft = pos * $('md-trilho').clientWidth;
    $('md-trilho').style.scrollBehavior = '';
    posicao(pos);
    gravar('inspireia_meudia_visto', chaveData(hojeLocal()));
  }

  // Bolinhas e botões acompanham o cartão da vez (como os parabéns do Integra).
  function posicao(i) {
    var total = $('md-pontos').children.length;
    [].forEach.call($('md-pontos').children, function (p, k) { p.classList.toggle('ativo', k === i); });
    $('md-voltar').hidden = i === 0;
    $('md-proximo').textContent = i >= total - 1 ? 'Continuar 💕' : 'Próximo';
  }
  function cartaoAtual() {  // no primeiro instante a janela ainda não tem largura
    var t = $('md-trilho'), w = t.clientWidth;
    return w ? Math.round(t.scrollLeft / w) : 0;
  }

  function fecharMeuDia() {
    pararTudo();
    pararFala();
    $('meu-dia').hidden = true;
    document.body.classList.remove('md-aberto');
    if (/^#meu-dia/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search.replace(/[?&]app=1/, '') + '#hoje');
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
      var cfg = {
        dev: {on: $('lb-dev-on').checked, hora: $('lb-dev-hora').value || '06:00'},
        leit: {on: $('lb-leit-on').checked, hora: $('lb-leit-hora').value || '12:00'},
        tri: {on: $('lb-tri-on').checked, hora: $('lb-tri-hora').value || '08:00'},
      };
      var triEscolhida = $('lb-tri').value;
      var marcadas = [].map.call(document.querySelectorAll('input[name="lb-area"]:checked'), function (x) { return x.value; });
      if (!cfg.dev.on && !cfg.leit.on && !cfg.tri.on) { estado('Ligue pelo menos um lembrete (ou toque em "Desligar tudo").', true); return; }
      if (cfg.tri.on && !triEscolhida) { estado('Escolha a trilha que você quer fazer.', true); return; }
      if (cfg.leit.on && !marcadas.length) { estado('Marque pelo menos um texto para a leitura do dia.', true); return; }
      var pedido = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
      gravar('inspireia_lembrete', cfg);
      if (marcadas.length) gravar('inspireia_areas', marcadas);
      if (cfg.tri.on && triEscolhida) escolherTrilha(triEscolhida);
      b.disabled = true; estado('Ligando…');
      try {
        await ativar(pedido);
        await confirmarHorarios();  // prova que chega: se falhar, a pessoa vê o erro em vez de "Pronto!"
        var teste = ' Enviamos uma notificação confirmando os horários.';
        var resumo = [];
        if (cfg.dev.on) resumo.push('📖 devocional às ' + cfg.dev.hora);
        if (cfg.leit.on) resumo.push('📚 leitura às ' + cfg.leit.hora);
        if (cfg.tri.on) resumo.push('🧭 trilha às ' + cfg.tri.hora);
        estado('🔔 Pronto! Todos os dias: ' + resumo.join(', ').replace(/, ([^,]*)$/, ' e $1') + '.' + teste);
        // fecha o painel e já mostra o dia de hoje com o que foi escolhido
        setTimeout(function () { $('lembrete').hidden = true; abrirMeuDia('tudo'); }, 1800);
      }
      catch (er) { estado(er.message, true); }
      b.disabled = false;
    }
    else if (b.dataset.lbReligar) {
      var perm = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
      b.disabled = true; b.textContent = 'Religando…';
      try { await ativar(perm); await confirmarHorarios(); avisoReligar(false); }
      catch (er) { fecharMeuDia(); await abrirPainel(); estado(er.message, true); avisoReligar(true); }
    }
    else if (b.dataset.lbReligarX) { gravar('inspireia_lembrete_ligado', false); avisoReligar(false); }
    else if (b.dataset.lbTeste) {
      b.disabled = true; estado('Enviando…');
      try {
        var insc = await inscricaoAtual();
        await chamar('POST', '/api/push/teste', {inscricao: insc.toJSON()});
        estado('Enviado. A notificação deve aparecer em alguns segundos.');
      } catch (er) { estado('Não consegui enviar: ' + er.message, true); }
      b.disabled = false;
    }
    else if (b.dataset.lbDesligar) { await desativar(); estado('Lembretes desligados. Seus dados de notificação foram apagados.'); setTimeout(abrirPainel, 1400); }
    else if (b.id === 'hj-meu-dia') abrirMeuDia('tudo');
    else if (b.dataset.mdFechar) fecharMeuDia();
    else if (b.dataset.mdAnt) irPara(-1);
    else if (b.dataset.mdProx) { if (cartaoAtual() >= $('md-pontos').children.length - 1) fecharMeuDia(); else irPara(1); }
    else if (b.dataset.mdChat) { fecharMeuDia(); if (window.inspireConversar) inspireConversar(''); }
    else if (b.dataset.mdOuvir) ouvirCartao(b);
    else if (b.dataset.compartilharChave) inspireCompartilhar(b.dataset.compartilharChave, b);
    else if (b.dataset.completoChave) inspireCompartilharCompleto(b.dataset.completoChave, b);
    else if (b.id === 'md-tudo') ouvirTudo();
    else if (b.id === 'hj-ouvir-tudo') { abrirMeuDia('tudo'); ouvirTudo(); }
    else if (b.dataset.mdListaTrilhas) abrirMeuDia('trilhas');
    else if (b.dataset.mdPausar) { pausarTrilha(b.dataset.mdPausar); sincronizar(); abrirMeuDia(modoAberto, true); }
    else if (b.dataset.mdComecar) {
      escolherTrilha(b.dataset.mdComecar);
      var cfgT = config(); cfgT.tri.on = true; gravar('inspireia_lembrete', cfgT);
      sincronizar();
      abrirMeuDia(modoAberto, true);
    }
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

  // Bilhete do service worker: '/__abrir' (tocou na notificação; vale 3 min, uma vez só).
  function lerBilhete() {
    if (!('caches' in window)) return Promise.resolve(null);
    return caches.open('inspireia-bilhetes').then(function (c) {
      function pegar(chave, validade) {
        return c.match(chave).then(function (r) {
          if (!r) return null;
          return r.json().then(function (j) {
            return c.delete(chave).then(function () { return j && Date.now() - j.em < validade ? j.modo : null; });
          });
        });
      }
      c.delete('/__chegou');  // bilhete de versões anteriores
      return pegar('/__abrir', 180000);
    }).catch(function () { return null; });
  }

  function iniciar() {
    var t = $('md-trilho');
    t.addEventListener('scroll', function () { posicao(cartaoAtual()); }, {passive: true});
    $('meu-dia').addEventListener('click', function (e) { if (e.target === this) fecharMeuDia(); });
    // Notificação tocada: abre direto nos cartões. Sem notificação: abre sozinho uma vez por dia
    // só no app instalado (tela de início); no site pelo navegador, apenas pelo botão.
    // #meu-dia-devocional, -leitura e -trilha vêm de cada notificação; #meu-dia abre tudo.
    function modoDoEndereco(h) { var m = /^#meu-dia(?:-(devocional|leitura|trilha))?$/.exec(h || ''); return m ? (m[1] || 'tudo') : null; }
    var modo = modoDoEndereco(location.hash);
    // o endereço da notificação vale uma vez: sem isso, o iPhone reabre o app nele da próxima vez
    if (modo) history.replaceState(null, '', location.pathname);
    lerBilhete().then(function (doBilhete) {
      if (doBilhete || modo) abrirMeuDia(doBilhete || modo, doBilhete ? 'bilhete' : 'endereco');
      else if (instalado) abrirMeuDia('tudo', 'inicio');  // no app, abre sempre nos marcados
    });
    // app trazido de volta para a frente pela notificação
    // de volta ao app: bilhete da notificação, ou os marcados se ficou mais de 30 min fora
    var saiuEm = 0;
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') { saiuEm = Date.now(); return; }
      lerBilhete().then(function (m) {
        if (m) abrirMeuDia(m, 'bilhete-volta');
        else if (instalado && saiuEm && Date.now() - saiuEm > 30 * 60000 && $('meu-dia').hidden) abrirMeuDia('tudo');
      });
    });
    window.addEventListener('hashchange', function () { var m = modoDoEndereco(location.hash); if (m) abrirMeuDia(m); });
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.abrir) abrirMeuDia(e.data.abrir, 'mensagem-sw');
    });
    // Mantém o servidor em dia com o fuso e a trilha a cada visita.
    sincronizar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
