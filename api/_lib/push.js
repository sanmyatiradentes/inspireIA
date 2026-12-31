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
  // Segundo lembrete (devocional), com horário próprio; "hora"/"ultimo_envio" ficam para a leitura.
  for (const col of ['dev_hora TEXT', 'dev_on INTEGER DEFAULT 1', 'leit_on INTEGER DEFAULT 1', 'ultimo_dev TEXT',
    'trilha_hora TEXT', 'trilha_on INTEGER DEFAULT 1', 'ultimo_trilha TEXT', 'trilha_parabens TEXT', 'trilha_extra INTEGER DEFAULT 0']) {
    try { await db.execute(`ALTER TABLE inscricoes ADD COLUMN ${col}`); } catch (e) { /* coluna já existe */ }
  }
  // Endereços que a Apple/Google invalidou: se o aparelho reenviar um deles, o app cria outro.
  await db.execute('CREATE TABLE IF NOT EXISTS mortas (endpoint TEXT PRIMARY KEY, motivo TEXT, em TEXT)');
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

// 📖 Lembrete do devocional: passagem do dia, oração e ação.
function mensagemDevocional(insc, data) {
  const dev = item(C.devocional, numeroDia(data));
  return { title: '📖 Seu devocional de hoje', body: `${dev.tema} (${dev.referencia})\n🙏 Oração e ação de hoje`,
    url: '/?app=1#meu-dia-devocional', tag: 'inspireia-dev-' + data };
}

// 📚 Lembrete da leitura: sabedoria estoica e áreas escolhidas.
function mensagemLeitura(insc, data) {
  const n = numeroDia(data);
  const ids = String(insc.area || '').split(',');
  const marcadas = C.areas.filter(a => ids.includes(a.id));
  const comEstoico = !insc.area || ids.includes('estoico');
  const linhas = [];
  if (comEstoico) linhas.push(`🏛️ Sabedoria estoica: ${item(C.estoico, n).autor}`);
  if (marcadas.length) linhas.push(`🌱 ${marcadas[0].nome}: ${item(marcadas[0].licoes, n)}` +
    (marcadas.length > 1 ? ` (+${marcadas.length - 1} ${marcadas.length === 2 ? 'área' : 'áreas'})` : ''));
  if (!linhas.length && !insc.area) linhas.push('🌱 Seus aprendizados do dia');
  return { title: '📚 Sua leitura do dia', body: linhas.join('\n') || 'Seus textos de hoje já estão prontos.',
    url: '/?app=1#meu-dia-leitura', tag: 'inspireia-leit-' + data };
}

async function enviar(insc, msg) {
  try {
    await webpush.sendNotification({ endpoint: insc.endpoint, keys: { p256dh: insc.p256dh, auth: insc.auth } },
      JSON.stringify(msg), { TTL: 6 * 3600, urgency: 'normal' });
    return 'ok';
  } catch (e) {
    // 404/410: o aparelho cancelou ou desinstalou — a inscrição sai sozinha.
    if (e.statusCode === 404 || e.statusCode === 410) {
      const b = await banco();
      await b.execute({ sql: "INSERT OR REPLACE INTO mortas (endpoint, motivo, em) VALUES (?, ?, datetime('now'))", args: [insc.endpoint, String(e.statusCode)] });
      await b.execute({ sql: 'DELETE FROM inscricoes WHERE endpoint = ?', args: [insc.endpoint] });
      console.log('[push] inscrição removida: o serviço respondeu', e.statusCode);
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

// 🧭 Lembrete da trilha: só se há trilha em andamento e o passo de hoje ainda não foi feito.
// Trilha concluída: uma única notificação de parabéns convidando para a próxima (parabens: true).
function mensagemTrilha(insc, data) {
  const t = insc.trilha && C.trilhas.find(x => x.id === insc.trilha);
  const feitos = Number(insc.trilha_feitos || 0);
  if (!t || insc.trilha_ultimo === data) return null;
  if (feitos >= 21) {
    if (insc.trilha_parabens === t.id) return null;
    return { title: `🎉 Você concluiu ${t.nome}!`, body: '21 dias de prática. Toque para escolher sua próxima trilha.',
      url: '/?app=1#meu-dia-trilha', tag: 'inspireia-tri-' + data, parabens: true };
  }
  const extra = Number(insc.trilha_extra || 0);
  return { title: `🧭 Dia ${feitos + 1} de 21 · ${t.nome}`,
    body: `${t.dias[feitos]}\n` + (extra ? `E mais ${extra} ${extra === 1 ? 'trilha' : 'trilhas'} em andamento.` : 'Um passo pequeno, hoje.'),
    url: '/?app=1#meu-dia-trilha', tag: 'inspireia-tri-' + data };
}

module.exports = { banco, agoraLocal, mensagemDevocional, mensagemLeitura, mensagemTrilha, enviar, lerCorpo };
