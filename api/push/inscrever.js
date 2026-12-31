// POST: cria/atualiza a inscrição (horários do devocional e da leitura, o que ler, trilha). DELETE: cancela.
const { banco, agoraLocal, lerCorpo } = require('../_lib/push');

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

module.exports = async function handler(req, res) {
  if (req.method === 'GET') return res.status(200).json({ chave: process.env.VAPID_PUBLIC_KEY || '' });
  const b = lerCorpo(req);
  const s = b.inscricao || {};
  const endpoint = typeof s.endpoint === 'string' ? s.endpoint : '';
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000) return res.status(400).json({ erro: 'Inscrição inválida.' });
  const db = await banco();

  if (req.method === 'DELETE') {
    await db.execute({ sql: 'DELETE FROM inscricoes WHERE endpoint = ?', args: [endpoint] });
    console.log('[push] a pessoa desligou os lembretes');
    return res.status(200).json({ ok: true });
  }
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });

  const keys = s.keys || {};
  const hora = HORA.test(b.hora) ? b.hora : '12:00';
  const devHora = HORA.test(b.dev_hora) ? b.dev_hora : '06:00';
  const devOn = b.dev_on === false ? 0 : 1, leitOn = b.leit_on === false ? 0 : 1;
  const triHora = HORA.test(b.trilha_hora) ? b.trilha_hora : '08:00', triOn = b.trilha_on === false ? 0 : 1;
  const fuso = typeof b.fuso === 'string' && b.fuso.length < 60 ? b.fuso : 'America/Manaus';
  const curto = (v, max) => (typeof v === 'string' && v.length <= max ? v : null);
  if (!curto(keys.p256dh, 200) || !curto(keys.auth, 100)) return res.status(400).json({ erro: 'Inscrição inválida.' });

  // Endereço que já morreu: gravar de novo não adianta, o aparelho precisa criar outro.
  const morta = await db.execute({ sql: 'SELECT 1 FROM mortas WHERE endpoint = ?', args: [endpoint] });
  if (morta.rows[0]) return res.status(410).json({ erro: 'A ligação deste aparelho venceu.', refazer: true });

  // Se o horário de hoje já passou, a primeira notificação vem amanhã.
  const agora = agoraLocal(fuso);
  const atual = await db.execute({ sql: 'SELECT hora, ultimo_envio, dev_hora, ultimo_dev, trilha_hora, ultimo_trilha FROM inscricoes WHERE endpoint = ?', args: [endpoint] });
  const ant = atual.rows[0];
  let ultimo = ant ? ant.ultimo_envio : null, ultimoDev = ant ? ant.ultimo_dev : null, ultimoTri = ant ? ant.ultimo_trilha : null;
  if ((!ant || ant.trilha_hora !== triHora) && agora.hora >= triHora) ultimoTri = agora.data;
  if ((!ant || ant.hora !== hora) && agora.hora >= hora) ultimo = agora.data;
  if ((!ant || ant.dev_hora !== devHora) && agora.hora >= devHora) ultimoDev = agora.data;

  const feitos = Number.isInteger(b.trilha_feitos) && b.trilha_feitos >= 0 && b.trilha_feitos <= 21 ? b.trilha_feitos : null;
  await db.execute({
    sql: `INSERT INTO inscricoes (endpoint, p256dh, auth, hora, fuso, area, trilha, trilha_feitos, trilha_ultimo, ultimo_envio,
            dev_hora, dev_on, leit_on, ultimo_dev, trilha_hora, trilha_on, ultimo_trilha, trilha_extra, criado, atualizado)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
          ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, hora = excluded.hora,
            fuso = excluded.fuso, area = excluded.area, trilha = excluded.trilha, trilha_feitos = excluded.trilha_feitos,
            trilha_ultimo = excluded.trilha_ultimo, ultimo_envio = excluded.ultimo_envio, dev_hora = excluded.dev_hora,
            dev_on = excluded.dev_on, leit_on = excluded.leit_on, ultimo_dev = excluded.ultimo_dev,
            trilha_hora = excluded.trilha_hora, trilha_on = excluded.trilha_on, ultimo_trilha = excluded.ultimo_trilha,
            trilha_extra = excluded.trilha_extra, atualizado = datetime('now')`,
    args: [endpoint, keys.p256dh, keys.auth, hora, fuso, (typeof b.area === 'string' && /^[a-z,-]{1,300}$/.test(b.area) ? b.area : null), curto(b.trilha, 60), feitos,
      curto(b.trilha_ultimo, 10), ultimo, devHora, devOn, leitOn, ultimoDev, triHora, triOn, ultimoTri,
      Number.isInteger(b.trilha_extra) && b.trilha_extra >= 0 && b.trilha_extra <= 10 ? b.trilha_extra : 0],
  });
  return res.status(200).json({ ok: true, hora });
};
