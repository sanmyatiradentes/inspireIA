// Envia agora, para o próprio aparelho: com {confirmar: true}, uma única notificação dizendo os horários
// (ao ligar os lembretes); sem ela, os lembretes que estão ligados (botão "Enviar um teste agora").
const { banco, agoraLocal, mensagemDevocional, mensagemLeitura, mensagemTrilha, enviar, lerCorpo } = require('../_lib/push');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });
  const corpo = lerCorpo(req);
  const endpoint = (corpo.inscricao || {}).endpoint;
  const db = await banco();
  const r = await db.execute({ sql: 'SELECT * FROM inscricoes WHERE endpoint = ?', args: [endpoint || ''] });
  if (!r.rows[0]) return res.status(404).json({ erro: 'Ligue os lembretes antes de testar.' });
  const insc = r.rows[0], data = agoraLocal(insc.fuso).data;
  if (corpo.confirmar) {
    const h = [];
    if (Number(insc.dev_on ?? 1) && insc.dev_hora) h.push(`📖 devocional ${insc.dev_hora}`);
    if (Number(insc.leit_on ?? 1)) h.push(`📚 leitura ${insc.hora}`);
    if (Number(insc.trilha_on ?? 1) && insc.trilha_hora && insc.trilha) h.push(`🧭 trilha ${insc.trilha_hora}`);
    const st = await enviar(insc, { title: '🔔 Lembretes da InspireIA ligados', tag: 'inspireia-confirmacao',
      body: (h.length ? h.join(' · ') : 'Nenhum lembrete ligado.') + '\nOs textos chegam todo dia nesses horários.', url: '/?app=1' });
    return res.status(st === 'ok' ? 200 : 502).json({ status: [st] });
  }
  const msgs = [];
  if (Number(insc.dev_on ?? 1) && insc.dev_hora) msgs.push(mensagemDevocional(insc, data));
  if (Number(insc.leit_on ?? 1)) msgs.push(mensagemLeitura(insc, data));
  const tri = Number(insc.trilha_on ?? 1) && insc.trilha_hora ? mensagemTrilha(insc, data) : null;
  if (tri) msgs.push(tri);
  const status = [];
  for (const m of msgs) status.push(await enviar(insc, m));
  return res.status(status.every(s => s === 'ok') ? 200 : 502).json({ status });
};
