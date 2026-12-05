// Envia agora, para o próprio aparelho, os lembretes que estão ligados (botão "Enviar um teste agora").
const { banco, agoraLocal, mensagemDevocional, mensagemLeitura, mensagemTrilha, enviar, lerCorpo } = require('../_lib/push');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });
  const endpoint = (lerCorpo(req).inscricao || {}).endpoint;
  const db = await banco();
  const r = await db.execute({ sql: 'SELECT * FROM inscricoes WHERE endpoint = ?', args: [endpoint || ''] });
  if (!r.rows[0]) return res.status(404).json({ erro: 'Ligue os lembretes antes de testar.' });
  const insc = r.rows[0], data = agoraLocal(insc.fuso).data;
  const msgs = [];
  if (Number(insc.dev_on ?? 1) && insc.dev_hora) msgs.push(mensagemDevocional(insc, data));
  if (Number(insc.leit_on ?? 1)) msgs.push(mensagemLeitura(insc, data));
  const tri = Number(insc.trilha_on ?? 1) && insc.trilha_hora ? mensagemTrilha(insc, data) : null;
  if (tri) msgs.push(tri);
  const status = [];
  for (const m of msgs) status.push(await enviar(insc, m));
  return res.status(status.every(s => s === 'ok') ? 200 : 502).json({ status });
};
