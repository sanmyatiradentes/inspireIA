// POST: cria/atualiza a inscrição (horário, área preferida, trilha). DELETE: cancela.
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
    return res.status(200).json({ ok: true });
  }
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });

  const keys = s.keys || {};
  const hora = HORA.test(b.hora) ? b.hora : '07:00';
  const fuso = typeof b.fuso === 'string' && b.fuso.length < 60 ? b.fuso : 'America/Manaus';
  const curto = (v, max) => (typeof v === 'string' && v.length <= max ? v : null);
  if (!curto(keys.p256dh, 200) || !curto(keys.auth, 100)) return res.status(400).json({ erro: 'Inscrição inválida.' });

  // Se o horário de hoje já passou, a primeira notificação vem amanhã.
  const agora = agoraLocal(fuso);
  const atual = await db.execute({ sql: 'SELECT hora, ultimo_envio FROM inscricoes WHERE endpoint = ?', args: [endpoint] });
  let ultimo = atual.rows[0] ? atual.rows[0].ultimo_envio : null;
  if ((!atual.rows[0] || atual.rows[0].hora !== hora) && agora.hora >= hora) ultimo = agora.data;

  const feitos = Number.isInteger(b.trilha_feitos) && b.trilha_feitos >= 0 && b.trilha_feitos <= 21 ? b.trilha_feitos : null;
  await db.execute({
    sql: `INSERT INTO inscricoes (endpoint, p256dh, auth, hora, fuso, area, trilha, trilha_feitos, trilha_ultimo, ultimo_envio, criado, atualizado)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
          ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, hora = excluded.hora,
            fuso = excluded.fuso, area = excluded.area, trilha = excluded.trilha, trilha_feitos = excluded.trilha_feitos,
            trilha_ultimo = excluded.trilha_ultimo, ultimo_envio = excluded.ultimo_envio, atualizado = datetime('now')`,
    args: [endpoint, keys.p256dh, keys.auth, hora, fuso, (typeof b.area === 'string' && /^[a-z,-]{1,300}$/.test(b.area) ? b.area : null), curto(b.trilha, 60), feitos,
      curto(b.trilha_ultimo, 10), ultimo],
  });
  return res.status(200).json({ ok: true, hora });
};
