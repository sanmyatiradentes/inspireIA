// Chamado a cada 5 minutos pelo Cron da Vercel (vercel.json, com o CRON_SECRET): envia a quem chegou no horário escolhido e ainda
// não recebeu hoje — 📖 devocional, 📚 leitura e 🧭 trilha são independentes, cada um no seu horário
// (atrasos do disparador não fazem ninguém perder o dia).
const { banco, agoraLocal, mensagemDevocional, mensagemLeitura, mensagemTrilha, enviar } = require('../_lib/push');

module.exports = async function handler(req, res) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.authorization !== `Bearer ${segredo}`) return res.status(401).json({ erro: 'Não autorizado.' });
  const db = await banco();
  const todas = (await db.execute('SELECT * FROM inscricoes')).rows;
  const resumo = { total: todas.length, devocional: 0, leitura: 0, trilha: 0, removidas: 0, erros: 0 };
  const tarefas = [];
  for (const i of todas) {
    const a = agoraLocal(i.fuso);
    if (Number(i.dev_on ?? 1) && i.dev_hora && i.ultimo_dev !== a.data && a.hora >= i.dev_hora)
      tarefas.push({ i, data: a.data, tipo: 'devocional', msg: mensagemDevocional(i, a.data), col: 'ultimo_dev' });
    if (Number(i.leit_on ?? 1) && i.ultimo_envio !== a.data && a.hora >= i.hora)
      tarefas.push({ i, data: a.data, tipo: 'leitura', msg: mensagemLeitura(i, a.data), col: 'ultimo_envio' });
    if (Number(i.trilha_on ?? 1) && i.trilha_hora && i.ultimo_trilha !== a.data && a.hora >= i.trilha_hora) {
      const msg = mensagemTrilha(i, a.data);
      if (msg) tarefas.push({ i, data: a.data, tipo: 'trilha', msg, col: 'ultimo_trilha' });
    }
  }
  const removidas = new Set();
  for (let k = 0; k < tarefas.length; k += 50) {
    await Promise.all(tarefas.slice(k, k + 50).map(async t => {
      if (removidas.has(t.i.endpoint)) return;
      const st = await enviar(t.i, t.msg);
      if (st === 'ok') {
        resumo[t.tipo]++;
        await db.execute({ sql: `UPDATE inscricoes SET ${t.col} = ? WHERE endpoint = ?`, args: [t.data, t.i.endpoint] });
        if (t.msg.parabens) await db.execute({ sql: 'UPDATE inscricoes SET trilha_parabens = trilha WHERE endpoint = ?', args: [t.i.endpoint] });
      } else if (st === 'removida') { removidas.add(t.i.endpoint); resumo.removidas++; }
      else resumo.erros++;
    }));
  }
  return res.status(200).json(resumo);
};
