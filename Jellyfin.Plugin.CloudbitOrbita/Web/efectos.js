// Efectos del panel en jellyfin-web (mismos que en el panel de Cloudbit):
// - chispas al pulsar un botón de acción (las de la bienvenida del panel);
// - destello dorado al pasar por una carátula de una biblioteca «4K» (el del chip 4K).
// Nada de esto es necesario para usar Jellyfin: cualquier fallo se calla y la web sigue igual.
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var lib = window.CloudbitOrbitaLib = window.CloudbitOrbitaLib || {};

  // ---- chispas ----
  var COLORES = ['#ffb45e', '#fff', '#9d8dff'];
  var CHISPAS = 9;

  // Botones de acción: reproducir, seguir, ficha, favorito, visto, guardar… No las
  // carátulas ni el menú: con cada clic de navegación sería ruido.
  var BOTONES = [
    '.cb-orbita__btn',
    '.mainDetailButtons button',
    '.detailButton',
    '.btnPlay', '.btnResume', '.btnShuffle', '.btnInstantMix',
    '.btnPlaystate', '.btnUserRating',
    '.cardOverlayButton',
    'button.button-submit',
    'button.raised'
  ].join(', ');

  function quieto() {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    } catch (e) { /* sigue */ }
    var html = document.documentElement;
    return !!(html && html.classList && html.classList.contains('layout-tv'));
  }

  function chispas(x, y, colores) {
    if (quieto() || !document.body) return 0;
    var c = colores || COLORES;
    for (var i = 0; i < CHISPAS; i++) {
      var a = (i / CHISPAS) * Math.PI * 2 + Math.random() * 0.5;
      var d = 26 + Math.random() * 30;
      var s = document.createElement('i');
      s.className = 'cb-orbita-chispa';
      s.setAttribute('aria-hidden', 'true');
      s.style.cssText = 'left:' + (x - 3) + 'px;top:' + (y - 3) + 'px;--dx:' + (Math.cos(a) * d) + 'px;--dy:' +
        (Math.sin(a) * d) + 'px;--c:' + c[i % c.length];
      document.body.appendChild(s);
      quitarLuego(s);
    }
    return CHISPAS;
  }

  function quitarLuego(s) {
    var fuera = function () { if (s.parentNode) s.parentNode.removeChild(s); };
    if (s.addEventListener) s.addEventListener('animationend', fuera);
    setTimeout(fuera, 900); // por si la animación no llega a correr: nunca se queda pegada
  }

  function alPulsar(ev) {
    try {
      var t = ev.target;
      var b = t && t.closest ? t.closest(BOTONES) : null;
      if (!b || b.disabled || (b.closest && b.closest('#videoOsdPage, .videoOsdBottom'))) return;
      var x = ev.clientX, y = ev.clientY;
      if (!x && !y && b.getBoundingClientRect) {
        // Con teclado o mando no hay puntero: del centro del botón.
        var r = b.getBoundingClientRect();
        x = r.left + r.width / 2;
        y = r.top + r.height / 2;
      }
      chispas(x, y);
    } catch (e) { /* sin chispas */ }
  }

  // ---- 4K ----
  var MARCA = 'cb-orbita-4k';
  var ids4k = null;      // ids de las bibliotecas «4K» del usuario (null = aún no se saben)
  var pidiendo = false;
  var pendiente = false;

  function es4K(nombre) {
    return /(^|[^0-9a-z])4k([^0-9a-z]|$)/i.test(String(nombre || ''));
  }

  function parentDe(href) {
    var m = /[?&]topParentId=([0-9a-f]+)/i.exec(String(href || ''));
    return m ? m[1].toLowerCase() : null;
  }

  function cargarIds() {
    var ac = window.ApiClient;
    if (ids4k || pidiendo || !ac || !ac.getCurrentUserId || !ac.getCurrentUserId()) return;
    pidiendo = true;
    ac.getJSON(ac.getUrl('UserViews', { userId: ac.getCurrentUserId() })).then(function (r) {
      ids4k = ((r && r.Items) || []).filter(function (v) { return es4K(v.Name); })
        .map(function (v) { return String(v.Id).toLowerCase(); });
      pidiendo = false;
      repasar();
    }, function () { pidiendo = false; });
  }

  function marcarTarjetas(raiz) {
    var cs = raiz.querySelectorAll ? raiz.querySelectorAll('.card') : [];
    for (var i = 0; i < cs.length; i++) cs[i].classList.add(MARCA);
  }

  // Marca: la tarjeta de la propia biblioteca (Mis contenidos), las filas de Inicio
  // que enlazan a ella y todas las carátulas de su página.
  function marcar() {
    if (!ids4k) { cargarIds(); return; }
    if (!ids4k.length) return;
    var i, j;
    for (i = 0; i < ids4k.length; i++) {
      var propias = document.querySelectorAll('.card[data-id="' + ids4k[i] + '"]');
      for (j = 0; j < propias.length; j++) propias[j].classList.add(MARCA);
    }
    var secciones = document.querySelectorAll('.verticalSection');
    for (i = 0; i < secciones.length; i++) {
      var enlace = secciones[i].querySelector('.sectionTitleContainer a[href*="topParentId="]');
      if (enlace && ids4k.indexOf(parentDe(enlace.getAttribute('href'))) >= 0) marcarTarjetas(secciones[i]);
    }
    var actual = parentDe(window.location && window.location.hash);
    if (actual && ids4k.indexOf(actual) >= 0) {
      var pagina = document.querySelector('.page:not(.hide)');
      if (pagina) marcarTarjetas(pagina);
    }
  }

  // Las tarjetas llegan a ratos (scroll, filas, páginas): se repasa una vez por fotograma como mucho.
  function repasar() {
    if (pendiente) return;
    pendiente = true;
    var f = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
    f(function () {
      pendiente = false;
      try { marcar(); } catch (e) { /* nada */ }
    });
  }

  function empezar() {
    document.addEventListener('click', alPulsar, true);
    document.addEventListener('viewshow', repasar, true);
    if (typeof MutationObserver === 'function' && document.body) {
      new MutationObserver(repasar).observe(document.body, { childList: true, subtree: true });
    }
    repasar();
  }

  if (document.body) empezar();
  else document.addEventListener('DOMContentLoaded', empezar);

  lib.efectos = { chispas: chispas, es4K: es4K, parentDe: parentDe, alPulsar: alPulsar, BOTONES: BOTONES };
})();
