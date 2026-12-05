// Envia agora a notificação do dia para o próprio aparelho (botão "Enviar teste").
const { banco, agoraLocal, mensagemDoDia, enviar, lerCorpo } = require('../_lib/push');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });
  const endpoint = (lerCorpo(req).inscricao || {}).endpoint;
  const db = await banco();
  const r = await db.execute({ sql: 'SELECT * FROM inscricoes WHERE endpoint = ?', args: [endpoint || ''] });
  if (!r.rows[0]) return res.status(404).json({ erro: 'Ative o lembrete antes de testar.' });
  const insc = r.rows[0];
  const status = await enviar(insc, mensagemDoDia(insc, agoraLocal(insc.fuso).data));
  return res.status(status === 'ok' ? 200 : 502).json({ status });
};
