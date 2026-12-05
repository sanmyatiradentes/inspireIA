// InspireIA — service worker: deixa o site instalável e o conteúdo do dia disponível sem internet.
// Sempre busca a versão nova na rede; o cache só entra quando não há conexão. O chat (/api) nunca é guardado.
const CACHE = 'inspireia-v10';
// registro técnico temporário (api/push/registro): ajuda a entender o toque na notificação no iPhone
const registrar = (evento, modo, info) => fetch('/api/push/registro', {method: 'POST', headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({evento, modo, info})}).catch(() => {});
const BILHETES = 'inspireia-bilhetes';  // pedido de abrir os cartões, deixado ao tocar na notificação
const BASE = ['/', '/css/hoje.css', '/js/hoje.js', '/js/app.js', '/js/notificacoes.js', '/conteudo/diario.js', '/img/inspireia-simbolo.svg', '/img/icone-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== BILHETES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then(r => {
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('/')))
  );
});

// Notificação diária "Seu dia" (enviada por api/push/disparar no horário que a pessoa escolheu).
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (err) { m = {body: e.data && e.data.text()}; }
  // Guarda o que esta notificação traz: se a pessoa abrir o app logo depois (pelo toque ou pelo ícone),
  // os cartões certos aparecem mesmo que o iPhone não entregue o evento do toque.
  const url = m.url || '/?app=1#meu-dia';
  const modo = (/#meu-dia-(devocional|leitura|trilha)/.exec(url) || [])[1] || (/#meu-dia/.test(url) ? 'tudo' : null);
  const guardar = modo ? caches.open(BILHETES).then(c => c.put('/__chegou', new Response(JSON.stringify({modo, em: Date.now()}))))
    : Promise.resolve();
  e.waitUntil(guardar.then(() => registrar('sw-push-chegou', modo)).then(() => self.registration.showNotification(m.title || 'Seu dia na InspireIA ☀️', {
    body: m.body || 'Seu devocional, a sabedoria do dia e o próximo passo já estão prontos.',
    icon: '/img/icone-192.png',
    badge: '/img/favicon-32.png',
    tag: m.tag || 'inspireia-dia',
    data: {url},
  })));
});

// O iPhone às vezes abre o app pela tela inicial, sem o endereço, ou só o traz para a frente:
// por isso o toque deixa um "bilhete" (BILHETES) que a página lê ao abrir ou ao voltar para a frente.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = new URL(e.notification.data && e.notification.data.url || '/#meu-dia', self.location.origin).href;
  const modo = (/#meu-dia-(devocional|leitura|trilha)/.exec(alvo) || [])[1] || (/#meu-dia/.test(alvo) ? 'tudo' : null);
  const bilhete = modo ? caches.open(BILHETES).then(c => c.put('/__abrir', new Response(JSON.stringify({modo, em: Date.now()}))))
    : Promise.resolve();
  e.waitUntil(bilhete.then(() => registrar('sw-tocou', modo)).then(() => self.clients.matchAll({type: 'window', includeUncontrolled: true})).then(abertas => {
    registrar('sw-janelas', modo, String(abertas.length));
    for (const c of abertas) {
      if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
        const m = /#meu-dia-(devocional|leitura|trilha)/.exec(alvo);
        c.postMessage({abrir: m ? m[1] : 'tudo'});
        return c.focus();
      }
    }
    return self.clients.openWindow(alvo);
  }));
});
