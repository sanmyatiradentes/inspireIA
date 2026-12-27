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
// fez o dia 1 hoje: "Continuar · dia 2" abre o dia 2 (para ler), e não o dia 1 de novo
assert.equal(T.rotulo(antigo.habitos), 'Continuar · dia 2');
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
assert.equal(nome(antigo.habitos, 1, '2026-12-25'), 'Dia 2: para amanhã');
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

// nada de promessa absoluta na página, e o aviso de IA aparece nos dois lugares do devocional
const ler = f => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const pagina = ler('index.html');
for (const frase of ['não inventa', 'já provou', 'Cuddy provou', '37 vezes melhor']) assert.ok(!pagina.includes(frase), frase);
for (const f of ['js/hoje.js', 'js/notificacoes.js']) assert.ok(ler(f).includes("inspireAviso('dev')"), f);
for (const m of pagina.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1]);
console.log('trilhas: ok');
