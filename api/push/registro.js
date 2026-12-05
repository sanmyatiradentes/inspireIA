// Registro técnico temporário para entender o toque na notificação no iPhone: só o tipo de evento,
// o modo (devocional/leitura/trilha) e o navegador; nada pessoal nem conteúdo. Vai para os logs da Vercel.
const { lerCorpo } = require('../_lib/push');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const b = lerCorpo(req);
  const limpa = (v, n) => String(v == null ? '' : v).replace(/[^\w\-:. /#]/g, '').slice(0, n);
  console.log('[registro]', JSON.stringify({ evento: limpa(b.evento, 40), modo: limpa(b.modo, 20), info: limpa(b.info, 120),
    ua: limpa((req.headers['user-agent'] || '').replace(/.*(iPhone OS [\d_]+|Android [\d.]+).*/, '$1'), 40) }));
  return res.status(204).end();
};
