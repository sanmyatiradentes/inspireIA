/**
 * Acertos feitos pelo código na resposta da IA, antes de a pessoa ler:
 *  - o eixo usado sai sempre com o número e o nome certos (a IA só informa o número);
 *  - sentimento que a pessoa não contou não fica como fato: a resposta avisa que é hipótese e pergunta.
 */
const EIXOS = require('./eixos.json');
const simples = t => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const rotulo = n => `🧭 **Eixo ${n}: ${EIXOS[n - 1]}**`;

// linha técnica pedida à IA ("EIXO: 7") ou cópia do rótulo de uma resposta anterior
const LINHA = /^[\s>*_#🧭]*eixo(?:\s+usado)?\s*:?\s*[*_]*\s*(\d{1,2})\b[^\n]*(?:\n+|$)/iu;
// resposta de cuidado (risco à vida) não leva rótulo nem pergunta
const CUIDADO = /\bCVV\b|\bSAMU\b|\bLigue 180\b|\bDisque 100\b/i;
// se a IA esquecer o número, vale o assunto do que a pessoa escreveu
const ASSUNTO = [
  /\b(?:proposito|sentido da vida|gratidao|mentalidade|prosperidade|fe|crencas?)\b/g,
  /\b(?:equipes?|times?|lider\w*|chef\w*|gestor\w*|subordinad\w*|funcionari\w*|servidor\w*|colaborador\w*|feedback)\b/g,
  /\b(?:conversa\w*|comunica\w*|escut\w*|ouvir|dizer|falar com|amizades?|amig[oa]s?)\b/g,
  /\b(?:marido|esposa|casamento|namorad\w*|conjuge|companheir\w*|relacionamento|amor|casal)\b/g,
  /\b(?:filh\w*|crianca\w*|adolescente\w*|birra\w*|bebe|enteado\w*)\b/g,
  /\b(?:cerebro|ansiedade|ansios\w*|impuls\w*|emoc\w*|dopamina|gatilhos?|estresse)\b/g,
  /\b(?:conflit\w*|brig\w*|negoci\w*|discuss\w*|acordo|persua\w*|convencer|desentend\w*)\b/g,
  /\b(?:oratoria|palestra\w*|plateia|apresentac\w*|falar em publico|discurso\w*|palco)\b/g,
  /\b(?:produtiv\w*|procrastin\w*|rotina|tarefas?|habitos?|foco|organiza\w*|prioridade\w*|prazos?)\b/g,
];
function pelaFala(dito) {
  const s = simples(dito), pontos = ASSUNTO.map(r => (s.match(r) || []).length), maior = Math.max(...pontos);
  return maior ? pontos.indexOf(maior) + 1 : 0;
}

const SENTIMENTOS = { medo: 'medo|receio|temor|teme', insegurança: 'insegur|baixa autoestima', culpa: 'culpa', vergonha: 'vergonh', raiva: 'raiva|odio', ansiedade: 'ansied|ansios|angusti',
  frustração: 'frustra', mágoa: 'magoa|ressenti', ciúme: 'ciume', inveja: 'inveja', tristeza: 'triste', rejeição: 'rejeic|rejeitad|abandon', solidão: 'solidao|sozinh', trauma: 'traum', carência: 'carenci|carente', humilhação: 'humilha', orgulho: 'orgulho' };
// já é pergunta, hipótese, condição ou conselho: não afirma nada sobre a pessoa
const HIPOTESE = /\?|\b(?:talvez|pode ser|podem ser|pode estar|podem estar|pode haver|possivel\w*|provavel\w*|sera que|hipotese|se voce|caso voce|quando (?:voce|a gente|alguem)|sempre que|sem (?:medo|culpa|receio|vergonha|raiva)|nao tenha|evite|deixe)\b/;
const SOBRE_ELA = /\b(?:voce|seu|sua|seus|suas|te|contigo|o medo de|a culpa por|o receio de|no fundo)\b/;
/** Sentimentos que a resposta afirma e a pessoa não contou. */
function supostos(texto, dito) {
  const contou = simples(dito), achados = new Set();
  let secao = '';
  for (const linha of String(texto).split('\n')) {
    if (/^#{1,4}\s|^\*\*.*(?:CIÊNCIA|aprofundar)/.test(linha)) secao = simples(linha);
    // passos, falas prontas e ciência são orientação, não retrato da pessoa
    if (/o que falar|acao imediata|ciencia|aprofundar/.test(secao) || /^\s*>?\s*["“]/.test(linha)) continue;
    for (const f of simples(linha).match(/[^.!?]+[.!?]*/g) || []) {
      if (HIPOTESE.test(f) || !SOBRE_ELA.test(f)) continue;
      for (const nome in SENTIMENTOS) {
        const r = new RegExp(`\\b(?:${SENTIMENTOS[nome]})`);
        if (r.test(f) && !r.test(contou)) achados.add(nome);
      }
    }
  }
  return [...achados];
}

/** contents: a conversa enviada pela página (só as falas da pessoa contam como "dito"). */
function acertar(texto, contents) {
  const falas = (contents || []).filter(c => c.role !== 'model').map(c => (c.parts || []).map(p => p.text || '').join(' '));
  const audio = (contents || []).some(c => c.role !== 'model' && (c.parts || []).some(p => p.inline_data || p.text === '[Audio]'));
  let t = String(texto || '').replace(/^\s+/, ''), n = 0, m;
  while ((m = LINHA.exec(t))) { n = n || Number(m[1]); t = t.slice(m[0].length).replace(/^\s+/, ''); }
  if (!t || CUIDADO.test(t)) return t;
  if (!EIXOS[n - 1]) {
    const orienta = /Raio-X da InspireIA/i.test(t), perguntou = /\beixos?\b/.test(simples(falas[falas.length - 1]));
    n = orienta || perguntou && !/\b(?:quais|quantos|lista\w*|todos)\b/.test(simples(falas[falas.length - 1])) ? pelaFala(falas[falas.length - 1]) || pelaFala(falas.join(' ')) : 0;
  }
  // em áudio o código não sabe o que foi dito: não dá para afirmar que a pessoa não contou
  const s = audio ? [] : supostos(t, falas.join('\n'));
  if (s.length) {
    const lista = s.length > 1 ? s.slice(0, -1).join(', ') + ' e ' + s[s.length - 1] : s[0];
    const nota = `*Uma pergunta: você não me contou se sente ${lista}. Isso é só uma hipótese minha. Faz sentido para você ou é outra coisa?*`;
    const i = t.search(/\n#{1,4}\s[^\n]*Ação Imediata/i);
    t = i > 0 ? t.slice(0, i).trimEnd() + '\n\n' + nota + '\n' + t.slice(i) : t.trimEnd() + '\n\n' + nota;
  }
  return (EIXOS[n - 1] ? rotulo(n) + '\n\n' : '') + t;
}

module.exports = { acertar, supostos, rotulo };
