// Rodar: node scripts/testes/trilhas.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const T = req('../../js/trilhas.js');

// progresso exatamente como já está guardado no aparelho de quem usa o site hoje
const antigo = JSON.parse('{"habitos":{"inicio":"2026-12-25","feitos":["2026-12-25"]},"cnv":{"inicio":"2026-12-01","feitos":[],"pausada":true},"filhos":{"inicio":"2026-12-10","feitos":["2026-12-10","2026-12-11"],"escolhida":"2026-12-11"}}');
const copia = JSON.stringify(antigo);

// fez o dia 1 ontem: hoje abre o dia 2, liberado
assert.equal(T.proximoDia(antigo.habitos), 1);
assert.equal(T.situacaoDia(antigo.habitos, 1, '2026-12-26'), 'fazer');
// fez o dia 1 hoje: o dia 2 fica fechado até amanhã
assert.equal(T.rotulo(antigo.habitos, '2026-12-25'), 'Dia 2 abre amanhã');
assert.equal(T.rotulo(antigo.habitos, '2026-12-26'), 'Continuar · dia 2');
assert.equal(T.podeLer(antigo.habitos, 1, '2026-12-25'), false);
assert.equal(T.podeLer(antigo.habitos, 0, '2026-12-25'), true);
assert.equal(T.podeLer(antigo.habitos, 1, '2026-12-26'), true);
assert.equal(T.proximoDia(antigo.habitos), 1);
assert.equal(T.situacaoDia(antigo.habitos, 1, '2026-12-25'), 'amanha');
assert.equal(T.situacaoDia(antigo.habitos, 0, '2026-12-25'), 'feito');
// pulou dias: continua de onde parou
assert.equal(T.proximoDia(antigo.filhos), 2);
assert.equal(T.situacaoDia(antigo.filhos, 2, '2026-12-26'), 'fazer');
// a mais recente vai para o topo; pausada não
assert.equal(T.emAndamento(antigo), 'habitos');
assert.equal(T.emAndamento({ cnv: antigo.cnv }), null);
// duas trilhas no mesmo dia: vale a última em que a pessoa mexeu, e não a mais antiga
const duas = { velha: { inicio: '2026-12-20', feitos: ['2026-12-26'] }, nova: { inicio: '2026-12-26', feitos: ['2026-12-26'] } };
assert.equal(T.emAndamento(duas), 'nova');
assert.equal(T.emAndamento({ ...duas, velha: { ...duas.velha, mexida: '2026-12-26T20:00:00.000Z' } }), 'velha');
// mapa da trilha: título só do que já foi feito ou pode ser feito hoje, nunca dos próximos dias
const nome = (s, i, hoje) => T.nomeDoDia(s, i, hoje, 'SEGREDO');
assert.equal(nome(antigo.habitos, 0, '2026-12-25'), 'Dia 1: SEGREDO');
assert.equal(nome(antigo.habitos, 1, '2026-12-26'), 'Dia 2: SEGREDO');
assert.equal(nome(antigo.habitos, 1, '2026-12-25'), 'Dia 2: abre amanhã');
for (let i = 2; i < 21; i++) assert.ok(!nome(antigo.habitos, i, '2026-12-26').includes('SEGREDO'), 'dia ' + (i + 1));
// seção Hoje: volta aos dias anteriores, mas não passa de hoje
assert.equal(T.outroDia(0, 1), 0); assert.equal(T.outroDia(-1, 1), 0); assert.equal(T.outroDia(0, -1), -1);
// ler não altera o que está guardado
assert.equal(JSON.stringify(antigo), copia);
// começo, fim e registro estragado
assert.equal(T.rotulo(undefined), 'Começar trilha');
const fim = { inicio: 'x', feitos: Array(21).fill('d') };
assert.equal(T.proximoDia(fim), 20); assert.equal(T.rotulo(fim), '✓ Concluída'); assert.equal(T.emAndamento({ fim }), null);
assert.equal(T.proximoDia({ inicio: 'x' }), 0);

// todo dia 1 das trilhas que pede para escrever ganha campo
globalThis.window = {}; req('../../conteudo/diario.js');
for (const t of window.INSPIRE_CONTEUDO.trilhas) assert.ok(T.pedeEscrita(t.dias[0].acao), t.id);

// tela de verdade (js/hoje.js com página de mentira): depois do "Fiz hoje", nada do dia 2 aparece até a data
function tela(guardado, dia) {
  const els = {}, ouvintes = [], dados = { inspireia_trilhas: JSON.stringify(guardado) };
  const el = id => els[id] = els[id] || { id, style: {}, dataset: {}, innerHTML: '', textContent: '', scrollIntoView() {}, querySelector: () => null, classList: { add() {}, remove() {}, contains: () => true } };
  const relogio = { agora: new Date(dia + 'T21:00:00') };
  class Data extends Date { constructor(...a) { a.length ? super(...a) : super(relogio.agora.getTime()); } }
  const w = { INSPIRE_CONTEUDO: window.INSPIRE_CONTEUDO, INSPIRE_TRILHAS: T, addEventListener() {} };
  const janela = vm.createContext(Object.assign(w, { window: w, Date: Data, setTimeout() {}, CustomEvent: class {}, localStorage: { getItem: k => dados[k] ?? null, setItem: (k, v) => { dados[k] = String(v); } },
    document: { readyState: 'complete', visibilityState: 'visible', getElementById: el, querySelector: () => null, querySelectorAll: () => [], dispatchEvent() {}, addEventListener: (n, f) => ouvintes.push([n, f]) } }));
  vm.runInContext(fs.readFileSync(new URL('../../js/hoje.js', import.meta.url), 'utf8'), janela);
  const disparar = (n, ev) => ouvintes.filter(o => o[0] === n).forEach(o => o[1](ev));
  const tocar = dataset => { const b = { dataset }; disparar('click', { preventDefault() {}, target: { dataset: {}, closest: s => s === 'button' ? b : null } }); };
  return { el, tocar, relogio, voltar: () => disparar('visibilitychange', {}) };
}
for (const t of window.INSPIRE_CONTEUDO.trilhas) {
  const p = tela({}, '2026-12-27'), html = () => p.el('tr-detalhe').innerHTML, d2 = t.dias[1];
  const esc = x => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const vazou = () => [d2.titulo, d2.acao, d2.por_que].filter(x => html().includes(esc(x)));
  p.tocar({ trilha: t.id }); assert.ok(html().includes(esc(t.dias[0].acao)));
  p.tocar({ feito: t.id });
  assert.ok(html().includes('O dia 2 abre amanhã, segunda-feira, 28 de dezembro')); assert.ok(!html().includes('Ver o dia 2')); assert.deepEqual(vazou(), []);
  for (const toque of [{ trilha: t.id }, { verDia: '1' }]) {
    p.tocar(toque); assert.ok(html().includes('🔒 Abre amanhã, segunda-feira, 28 de dezembro')); assert.deepEqual(vazou(), []);
    assert.ok(!html().includes('data-conversa-trilha') && !html().includes('tr-nota'));
  }
  assert.ok(p.el('tr-lista').innerHTML.includes('Dia 2 abre amanhã') && p.el('hero-trilha').textContent.endsWith('dia 2 abre amanhã'));
  // o app ficou aberto e virou o dia
  p.relogio.agora = new Date('2026-12-28T06:00:00'); p.voltar();
  assert.equal(vazou().length, 3); assert.ok(html().includes('✓ Fiz hoje')); assert.ok(p.el('hero-trilha').textContent.startsWith('🧭 Continuar'));
}

// nada de promessa absoluta na página, e o aviso de IA aparece nos dois lugares do devocional
const ler = f => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const pagina = ler('index.html');
for (const frase of ['não inventa', 'já provou', 'Cuddy provou', '37 vezes melhor', 'impacto real', 'Transformadora', 'marca para sempre', 'prosperidade começa', 'nunca é tarde demais', 'isso muda as relações']) assert.ok(!pagina.includes(frase), frase);
for (const f of ['js/hoje.js', 'js/notificacoes.js']) assert.ok(ler(f).includes("inspireAviso('dev')"), f);
for (const m of pagina.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1]);
for (const f of ['js/hoje.js', 'js/notificacoes.js']) for (const frase of ['muda uma vida', 'mudar um hábito', 'faz parte de quem você é', 'Ver o próximo dia']) assert.ok(!ler(f).includes(frase), f + ': ' + frase);
for (const frase of ['entrega mais', 'nova versão de você', 'Reacenda', 'sem ser governado']) assert.ok(!window.INSPIRE_CONTEUDO.trilhas.some(t => t.subtitulo.includes(frase)), frase);

// eixos: o mesmo número e os mesmos nomes no topo, nos cartões, na base, na lateral do chat e no texto da IA
{
  const eixos = JSON.parse(ler('api/_lib/eixos.json')), nomes = re => [...pagina.matchAll(re)].map(m => m[1]);
  const EXTENSO = { 8: 'Oito', 9: 'Nove', 10: 'Dez' };
  assert.ok(pagina.includes(`<strong>${eixos.length} eixos</strong>`)); assert.ok(pagina.includes(`${EXTENSO[eixos.length]} eixos de orientação`));
  assert.deepEqual(nomes(/<div class="eixo-badge">\d+<\/div>\s*<h3>(.*?)<\/h3>/g), eixos);
  assert.deepEqual(nomes(/<div class="eixo-mini-title">(.*?)<\/div>/g), eixos);
  assert.deepEqual(nomes(/margin-bottom:\.5rem">0\d<\/div>\s*<h3[^>]*>(.*?)<\/h3>/g), eixos);
  const { createRequire } = await import('node:module'), m = { exports: {} };
  const prompt = new Function('require', 'module', 'exports', 'process', ler('api/chat.js').replace(/^export default /m, 'module.exports = ') + '\n;return SYSTEM_PROMPT;')(createRequire(new URL('../../api/chat.js', import.meta.url)), m, m.exports, { env: {} });
  assert.deepEqual([...prompt.matchAll(/^(\d+)\. ([^:]+):$/gm)].map(x => x[2]), eixos.map(e => e.toUpperCase()));
  assert.ok(prompt.includes(`(${eixos.length} eixos;`));
  // cada eixo diz o seu recorte, na página e no texto da IA, e o assunto do 8 e do 9 não se repete no 3 e no 2
  const req = createRequire(new URL('../../api/chat.js', import.meta.url)), recortes = JSON.parse(ler('api/_lib/recortes.json'));
  assert.equal(recortes.length, eixos.length);
  assert.deepEqual(nomes(/<p class="eixo-recorte">(.*?)\.<\/p>/g).map(x => x.toLowerCase()), recortes.map(x => x.toLowerCase()));
  for (const x of recortes) assert.ok(prompt.includes('• Recorte: ' + x));
  const cartao = n => pagina.split('<div class="eixo-badge">')[n].split('</ul>')[0].split('<ul')[1];
  assert.ok(!/oratória|falar em público/i.test(cartao(3))); assert.ok(!/McKeown/.test(cartao(2)));

  // a resposta sai com o nome do eixo, e sentimento que a pessoa não contou vira pergunta
  const { acertar } = req('./_lib/resposta.js'), fala = (...t) => t.map(text => ({ role: 'user', parts: [{ text }] }));
  const caso = fala('Sou gestor e um servidor da equipe atrasa. Que eixo você usou? Não invente dados sobre mim.');
  const raiox = x => `### 🔬 Raio-X da InspireIA\n${x}\n\n### ⚡ Ação Imediata (5 Passos)\n**Passo 1:** Respire.`;
  const L = '🧭 **Eixo 2: Liderança, Hábitos e Alta Performance**\n\n';
  for (const topo of ['EIXO: 2\n', '**EIXO: 2**\n\n', '🧭 **Eixo 2: Nome errado**\n\n', 'EIXO: 2\n🧭 **Eixo 2: X**\n', '', 'EIXO: 42\n']) assert.equal(acertar(topo + raiox('A regra não está clara.'), caso), L + raiox('A regra não está clara.'), topo);
  const medo = acertar('EIXO: 2\n' + raiox('O seu medo de ser visto como chefe duro trava a conversa.'), caso);
  assert.match(medo, /você não me contou se sente medo\. Isso é só uma hipótese minha\. Faz sentido para você.*\n\n### ⚡/);
  const semNota = (x, c = caso) => assert.doesNotMatch(acertar('EIXO: 2\n' + raiox(x), c), /hipótese minha/, x);
  semNota('Será que existe medo de como a equipe vai te ver?'); semNota('Talvez você sinta medo.'); semNota('Fale com a sua equipe sem medo.');
  semNota('O seu medo trava a conversa.', fala('Tenho medo de parecer duro com a equipe.'));
  semNota('O seu medo trava a conversa.', [{ role: 'user', parts: [{ inline_data: {} }, { text: 'Transcreva' }] }]);
  assert.equal(acertar('EIXO: 0\nVocê não está só no seu medo. Ligue para o CVV 188.', fala('x')), 'Você não está só no seu medo. Ligue para o CVV 188.');
  assert.equal(acertar('EIXO: 0\nMeu foco é outro.', fala('Capital da França?')), 'Meu foco é outro.');
}
console.log('trilhas: ok');
