// Grava o áudio de cada cartão com a voz Chirp 3 HD "Aoede" (Google Cloud Text-to-Speech) e sobe
// para o Vercel Blob (inspireia-audios). Gera conteudo/audios.js, lido pelo app no "🎧 Ouvir".
//
//   node conteudo/gerar_audios.js            (precisa de: gcloud logado e BLOB_READ_WRITE_TOKEN no .env.local)
//
// Cada áudio leva o nome do resumo (hash) do texto: rodar de novo só grava o que mudou ou faltou.
// Cópia local em ~/Downloads/InspireIA_audios para retomar sem gastar de novo.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execSync } = require('child_process');
const { put, list } = require('@vercel/blob');

for (const l of fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8').split('\n')) {
  const m = /^([A-Z_]+)="?([^"]*)"?$/.exec(l.trim()); if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const PROJETO = 'executeia-motor-sanmya', VOZ = 'pt-BR-Chirp3-HD-Aoede';
const LOCAL = path.join(os.homedir(), 'Downloads', 'InspireIA_audios');
fs.mkdirSync(LOCAL, { recursive: true });
const src = fs.readFileSync(path.join(__dirname, 'diario.js'), 'utf8');
const C = JSON.parse(src.slice(src.indexOf('=') + 1).trim().replace(/;$/, ''));

// ---------- texto como a voz deve ler ----------
const ORDINAL_M = { 1: 'Primeiro', 2: 'Segundo' }, ORDINAL_F = { 1: 'Primeira', 2: 'Segunda', 3: 'Terceira' };
function romano(r) {
  const v = { I: 1, V: 5, X: 10, L: 50 }; let t = 0;
  for (let i = 0; i < r.length; i++) { const a = v[r[i]], b = v[r[i + 1]] || 0; t += a < b ? -a : a; }
  return t;
}
function referencia(ref) {
  return ref
    .replace(/^([123]) (Samuel|Reis|Crônicas)/, (_, n, l) => `${ORDINAL_M[n]} ${l}`)
    .replace(/^([123]) ([A-ZÁÉÍÓÚ]\w+)/, (_, n, l) => `${ORDINAL_F[n]} ${l}`)
    .replace(/(\d+):(\d+)-(\d+)/, (_, c, a, b) => `${c}, versículos ${a} ${Number(b) === Number(a) + 1 ? 'e' : 'a'} ${b}`)
    .replace(/(\d+):(\d+)/, '$1, versículo $2');
}
function obra(o) {
  return o
    .replace(/\b([IVXL]+)\.(\d+)\b/, (_, r, n) => `livro ${romano(r)}, seção ${n}`)
    .replace(/livro ([IVXL]+)\b/, (_, r) => `livro ${romano(r)}`)
    .replace(/Cartas a Lucílio, (\d+)/, 'Cartas a Lucílio, carta $1');
}
function limpo(t) {
  return String(t).replace(/[📖🙏🏛️🌱🧭↗→]/gu, ' ').replace(/\s—\s/g, ', ').replace(/\s+/g, ' ').trim();
}

// ---------- um texto por cartão (mesmas chaves que o app usa) ----------
const cartoes = [];
C.devocional.forEach((d, i) => {
  cartoes.push(['dev:' + i, `${d.tema}. ${referencia(d.referencia)}. ${d.ideia_central} ${d.reflexao}`]);
  cartoes.push(['ora:' + i, `Oração. ${d.oracao} Ação de hoje. ${d.acao}`]);
});
C.estoico.forEach((e, i) => cartoes.push(['est:' + i, `${e.frase} ${e.autor}, ${obra(e.obra)}. ${e.aplicacao} Exercício. ${e.pratica}`]));
C.areas.forEach(a => a.licoes.forEach((l, i) => cartoes.push([`area:${a.area_id}:${i}`,
  `${a.area_nome}. ${l.titulo}. ${referencia(l.fonte)}. ${l.ideia} Pratique hoje. ${l.pratica} Para refletir. ${l.pergunta}`])));
C.trilhas.forEach(t => t.dias.forEach((d, k) => cartoes.push([`tri:${t.id}:${k}`,
  `${t.nome}. Dia ${k + 1} de 21. ${d.titulo}. ${d.acao} Por quê: ${d.por_que}`])));

const hash = t => crypto.createHash('sha1').update(VOZ + '|' + t).digest('hex').slice(0, 16);
let token = '', tokenEm = 0;
function gtoken() {
  if (Date.now() - tokenEm > 20 * 60000) { token = execSync('gcloud auth print-access-token').toString().trim(); tokenEm = Date.now(); }
  return token;
}
async function sintetizar(texto) {
  for (let tentativa = 1; ; tentativa++) {
    const r = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
      method: 'POST', headers: { Authorization: 'Bearer ' + gtoken(), 'x-goog-user-project': PROJETO, 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: { text: texto }, voice: { languageCode: 'pt-BR', name: VOZ },
        audioConfig: { audioEncoding: 'MP3', sampleRateHertz: 24000 } }),
    });
    if (r.ok) return Buffer.from((await r.json()).audioContent, 'base64');
    const erro = await r.text();
    if (r.status === 401 && tentativa < 5) { tokenEm = 0; continue; }  // autorização do Google venceu: renova e tenta de novo
    if (tentativa >= 5 || ![429, 500, 502, 503, 504].includes(r.status)) throw new Error(`TTS ${r.status}: ${erro.slice(0, 200)}`);
    await new Promise(ok => setTimeout(ok, 3000 * tentativa));
  }
}

(async () => {
  // o que já está no Blob
  const noBlob = new Map(); let cursor;
  do { const r = await list({ prefix: 'audios/', cursor, limit: 1000 }); r.blobs.forEach(b => noBlob.set(path.basename(b.pathname, '.mp3'), b.url)); cursor = r.cursor; } while (cursor);
  const manifesto = {}; let base = '';
  // primeiro o conteúdo de hoje e dos próximos dias (mesmo índice do app: dias desde 1/1/2026)
  const hoje = Math.round((Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) - Date.UTC(2026, 0, 1)) / 86400000);
  const tamanho = { dev: C.devocional.length, ora: C.devocional.length, est: C.estoico.length };
  function distancia(chave) {
    const p = chave.split(':'), i = Number(p[p.length - 1]);
    if (p[0] === 'tri') return i * 3;  // primeiros dias das trilhas antes
    const n = p[0] === 'area' ? C.areas.find(a => a.area_id === p[1]).licoes.length : tamanho[p[0]];
    return ((i - hoje) % n + n) % n;
  }
  const faltam = cartoes.filter(([, t]) => !noBlob.has(hash(limpo(t))))
    .sort((a, b) => distancia(a[0]) - distancia(b[0]))
    .slice(0, Number(process.env.LIMITE) || Infinity);  // LIMITE=3 para testar
  const caracteres = faltam.reduce((s, [, t]) => s + limpo(t).length, 0);
  console.log(`${cartoes.length} cartões · ${noBlob.size} áudios já no Blob · faltam ${faltam.length} (${caracteres.toLocaleString('pt-BR')} caracteres)`);
  let feitos = 0, erros = 0;
  function salvarManifesto() {
    for (const [chave, bruto] of cartoes) {
      const url = noBlob.get(hash(limpo(bruto)));
      if (!url) continue;
      if (!base) base = url.slice(0, url.lastIndexOf('/') + 1);
      manifesto[chave] = path.basename(url, '.mp3');
    }
    fs.writeFileSync(path.join(__dirname, 'audios.js'),
      '// Gerado por conteudo/gerar_audios.js — áudio (voz Aoede) de cada cartão no Vercel Blob\n' +
      'window.INSPIRE_AUDIOS = ' + JSON.stringify({ base, voz: 'Aoede', a: manifesto }) + ';\n');
  }
  const fila = faltam.slice();
  async function trabalhador() {
    while (fila.length) {
      const [chave, bruto] = fila.shift(), texto = limpo(bruto), h = hash(texto), arq = path.join(LOCAL, h + '.mp3');
      try {
        const audio = fs.existsSync(arq) ? fs.readFileSync(arq) : await sintetizar(texto);
        fs.writeFileSync(arq, audio);
        const b = await put(`audios/${h}.mp3`, audio, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 31536000 });
        noBlob.set(h, b.url);
        if (++feitos % 50 === 0) console.log(`  ${feitos}/${faltam.length}`);
        if (feitos % 100 === 0) salvarManifesto();
      } catch (e) { erros++; console.log('  erro', chave, e.message); }
    }
  }
  await Promise.all(Array.from({ length: Number(process.env.PARALELO) || 24 }, trabalhador));  // gravações simultâneas
  salvarManifesto();
  console.log(`pronto: ${feitos} gravados agora, ${erros} erros, ${Object.keys(manifesto).length} cartões com áudio`);
})();
