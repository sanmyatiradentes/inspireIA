// InspireIA — instalação como app no celular/computador.
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
  }

  var pedido = null;  // evento do Chrome/Android que abre a instalação
  var instalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function botoes() { return document.querySelectorAll('.btn-instalar'); }
  function mostrar(sim) { botoes().forEach(function (b) { b.hidden = !sim; }); }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); pedido = e; mostrar(true);
  });
  window.addEventListener('appinstalled', function () { pedido = null; mostrar(false); });

  function ajudaIos() {
    var caixa = document.getElementById('ajuda-instalar');
    if (caixa) caixa.hidden = false;
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest('.btn-instalar')) {
      if (pedido) { pedido.prompt(); pedido.userChoice.then(function () { pedido = null; mostrar(false); }); }
      else ajudaIos();
    }
    if (e.target.closest('[data-fechar-ajuda]')) document.getElementById('ajuda-instalar').hidden = true;
  });

  document.addEventListener('DOMContentLoaded', function () {
    // No iPhone não existe o aviso automático: o botão mostra o passo a passo.
    mostrar(!instalado && ios);
  });
})();

// Botão flutuante do WhatsApp: some quando o chat está na tela. Em tela estreita some também no topo
// e nas trilhas, onde cobriria o botão principal e o texto do passo.
(function () {
  function iniciar() {
    var fab = document.getElementById('waFab');
    if (!fab) return;
    var chat = document.getElementById('ferramenta'), naTela = new Map();
    function atualizar() {
      var estreita = window.innerWidth < 900, some = false;
      naTela.forEach(function (visivel, el) { if (visivel && (estreita || el === chat)) some = true; });
      fab.classList.toggle('oculto', some);
    }
    if ('IntersectionObserver' in window) {
      var olho = new IntersectionObserver(function (lista) {
        lista.forEach(function (e) { naTela.set(e.target, e.isIntersecting); });
        atualizar();
      }, {rootMargin: '-25% 0px -10% 0px'});
      [chat, document.querySelector('.hero'), document.getElementById('trilhas')].forEach(function (el) { if (el) olho.observe(el); });
      window.addEventListener('resize', atualizar);
    }
    atualizar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
