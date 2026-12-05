// Chamado a cada 15 minutos pelo GitHub Actions: envia "Seu dia" a quem chegou no horário escolhido
// e ainda não recebeu hoje (atrasos do disparador não fazem ninguém perder o dia).
const { banco, agoraLocal, mensagemDoDia, enviar } = require('../_lib/push');

module.exports = async function handler(req, res) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.authorization !== `Bearer ${segredo}`) return res.status(401).json({ erro: 'Não autorizado.' });
  const db = await banco();
  const todas = (await db.execute('SELECT * FROM inscricoes')).rows;
  const resumo = { total: todas.length, enviadas: 0, removidas: 0, erros: 0 };
  const devidas = todas.filter(i => {
    const a = agoraLocal(i.fuso);
    return i.ultimo_envio !== a.data && a.hora >= i.hora;
  });
  for (let k = 0; k < devidas.length; k += 50) {
    await Promise.all(devidas.slice(k, k + 50).map(async insc => {
      const data = agoraLocal(insc.fuso).data;
      const st = await enviar(insc, mensagemDoDia(insc, data));
      if (st === 'ok') {
        resumo.enviadas++;
        await db.execute({ sql: 'UPDATE inscricoes SET ultimo_envio = ? WHERE endpoint = ?', args: [data, insc.endpoint] });
      } else if (st === 'removida') resumo.removidas++;
      else resumo.erros++;
    }));
  }
  return res.status(200).json(resumo);
};
