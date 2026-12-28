// InspireIA — regras das trilhas de 21 dias, sem tela (testadas em scripts/testes/trilhas.mjs).
// Formato guardado no aparelho, o mesmo desde o começo do site:
//   inspireia_trilhas   = { habitos: {inicio: '2026-12-01', feitos: ['2026-12-01', ...], pausada?, escolhida?, mexida?, marcada?} }
//   inspireia_anotacoes = { habitos: {'1': 'texto do dia 1'} }   (nunca sai do aparelho)
(function (raiz) {
  var TOTAL = 21;

  function feitos(s) { return s && Array.isArray(s.feitos) ? s.feitos : []; }

  // Próximo dia a fazer (índice a partir de 0): quem fez o dia 1 vai para o dia 2, mesmo no próprio dia.
  function proximoDia(s) { return Math.min(feitos(s).length, TOTAL - 1); }
  function chaveDia(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  // Dia do último "Fiz hoje", no relógio de agora. 'marcada' guarda a hora exata: quem marcou às 20h com o aparelho em
  // outro fuso (em UTC já era o dia seguinte) não ganha o próximo passo no mesmo dia nem espera um dia a mais.
  function ultimoDia(s) {
    var f = feitos(s), m = f.length && s.marcada ? new Date(s.marcada) : null;
    return m && !isNaN(m) ? chaveDia(m) : f[f.length - 1] || null;
  }
  function fezHoje(s, hoje) { return s && s.marcada ? ultimoDia(s) === hoje : feitos(s).indexOf(hoje) !== -1; }
  function concluida(s) { return feitos(s).length >= TOTAL; }

  // O que mostrar num dia: 'feito', 'fazer' (libera o botão), 'amanha' (fechado: só diz quando abre) ou 'adiante'.
  function situacaoDia(s, i, hoje) {
    var n = feitos(s).length;
    if (i < n) return 'feito';
    if (i > n) return 'adiante';
    return fezHoje(s, hoje) ? 'amanha' : 'fazer';
  }

  // Texto do dia no mapa da trilha. O título do passo só aparece quando ele já pode ser feito:
  // antes, passar o dedo ou o mouse mostrava os títulos dos 21 dias.
  function nomeDoDia(s, i, hoje, titulo) {
    var sit = situacaoDia(s, i, hoje);
    return 'Dia ' + (i + 1) + (sit === 'feito' || sit === 'fazer' ? ': ' + titulo : sit === 'amanha' ? ': abre amanhã' : ': ainda não chegou');
  }

  // Setas da seção Hoje: volta quantos dias quiser, mas não passa de hoje.
  function outroDia(desloc, passo) { return Math.min(0, desloc + passo); }

  // O texto do passo só aparece no dia dele: quem já fez o de hoje vê quando o próximo abre, não uma prévia.
  function podeLer(s, i, hoje) { var sit = situacaoDia(s, i, hoje); return sit === 'feito' || sit === 'fazer'; }

  function rotulo(s, hoje) {
    if (!s) return 'Começar trilha';
    if (concluida(s)) return '✓ Concluída';
    if (fezHoje(s, hoje)) return 'Dia ' + (proximoDia(s) + 1) + ' abre amanhã';
    return (feitos(s).length ? 'Continuar' : 'Começar') + ' · dia ' + (proximoDia(s) + 1);
  }

  // Trilha em andamento em que a pessoa mexeu por último (pausada não conta): é a do topo da página.
  // Em 'mexida' fica a hora em que ela abriu ou marcou o dia. Sem isso, duas trilhas no mesmo dia
  // empatavam e o topo levava à mais antiga.
  function emAndamento(est) {
    return Object.keys(est || {}).filter(function (id) { return est[id] && !est[id].pausada && !concluida(est[id]); })
      .sort(function (a, b) {
        function ult(s) { return [feitos(s)[feitos(s).length - 1] || s.inicio || '', s.escolhida || '', s.mexida || ''].sort().pop(); }
        return ult(est[b]) < ult(est[a]) ? -1 : ult(est[b]) > ult(est[a]) ? 1 : (est[b].inicio || '') < (est[a].inicio || '') ? -1 : (est[b].inicio || '') > (est[a].inicio || '') ? 1 : 0;
      })[0] || null;
  }

  // O passo do dia pede para escrever?
  function pedeEscrita(acao) { return /escrev|por escrito|\banot|\blist(e|ar|a de)\b|regist(re|rar)|caderno|\bpapel\b/i.test(acao || ''); }

  var R = {TOTAL: TOTAL, feitos: feitos, proximoDia: proximoDia, fezHoje: fezHoje, ultimoDia: ultimoDia, concluida: concluida, situacaoDia: situacaoDia,
    nomeDoDia: nomeDoDia, podeLer: podeLer, outroDia: outroDia, rotulo: rotulo, emAndamento: emAndamento, pedeEscrita: pedeEscrita};
  if (typeof module !== 'undefined' && module.exports) module.exports = R; else raiz.INSPIRE_TRILHAS = R;
})(this);
