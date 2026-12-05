// InspireIA — notificações diárias: banco (Turso), conteúdo do dia e envio (Web Push).
const { createClient } = require('@libsql/client');
const webpush = require('web-push');
const C = require('./conteudo.json');

let db;
async function banco() {
  if (db) return db;
  db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  await db.execute(`CREATE TABLE IF NOT EXISTS inscricoes (
    endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
    hora TEXT NOT NULL, fuso TEXT NOT NULL, area TEXT,
    trilha TEXT, trilha_feitos INTEGER, trilha_ultimo TEXT,
    ultimo_envio TEXT, criado TEXT, atualizado TEXT)`);
  return db;
}

webpush.setVapidDetails('mailto:sanmyatiradentes@gmail.com', process.env.VAPID_PUBLIC_KEY || '', process.env.VAPID_PRIVATE_KEY || '');

// Data e hora locais da pessoa, no fuso que o aparelho informou.
function agoraLocal(fuso) {
  let tz = fuso;
  try { new Intl.DateTimeFormat('pt-BR', { timeZone: tz }); } catch (e) { tz = 'America/Manaus'; }
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

// Mesmo índice do site (js/hoje.js): dias desde 1/1/2026, na data local.
function numeroDia(data) {
  const [a, m, d] = data.split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(2026, 0, 1)) / 86400000);
}
const item = (lista, n) => lista[((n % lista.length) + lista.length) % lista.length];

function mensagemDoDia(insc, data) {
  const n = numeroDia(data);
  const dev = item(C.devocional, n), est = item(C.estoico, n);
  const ids = String(insc.area || '').split(',');
  const areas = C.areas.filter(a => ids.includes(a.id));
  const lista = areas.length ? areas : C.areas;
  const linhas = [`📖 ${dev.tema} (${dev.referencia}) · 🙏 oração do dia`, `🏛️ ${est.autor}`,
    `🌱 ${lista[0].nome}: ${item(lista[0].licoes, n)}` + (lista.length > 1 ? ` (+${lista.length - 1} ${lista.length === 2 ? 'área' : 'áreas'})` : '')];
  const t = insc.trilha && C.trilhas.find(x => x.id === insc.trilha);
  const feitos = Number(insc.trilha_feitos || 0);
  if (t && feitos < 21 && insc.trilha_ultimo !== data) linhas.push(`🧭 Dia ${feitos + 1} de ${t.nome}: ${t.dias[feitos]}`);
  return { title: 'Seu dia na InspireIA ☀️', body: linhas.join('\n'), url: '/?app=1#meu-dia', tag: 'inspireia-dia-' + data };
}

async function enviar(insc, msg) {
  try {
    await webpush.sendNotification({ endpoint: insc.endpoint, keys: { p256dh: insc.p256dh, auth: insc.auth } },
      JSON.stringify(msg), { TTL: 6 * 3600, urgency: 'normal' });
    return 'ok';
  } catch (e) {
    // 404/410: o aparelho cancelou ou desinstalou — a inscrição sai sozinha.
    if (e.statusCode === 404 || e.statusCode === 410) {
      await (await banco()).execute({ sql: 'DELETE FROM inscricoes WHERE endpoint = ?', args: [insc.endpoint] });
      return 'removida';
    }
    return 'erro ' + (e.statusCode || e.message);
  }
}

function lerCorpo(req) {
  let b = req.body || {};
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b;
}

module.exports = { banco, agoraLocal, mensagemDoDia, enviar, lerCorpo };
