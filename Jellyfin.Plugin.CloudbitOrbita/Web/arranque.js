// Arranque en jellyfin-web: hoja de estilos y montaje en Inicio.
// Se ejecuta al cargar index.html (sin defer), antes que los bundles de la web.
// El plugin de ventana «CloudbitOrbita» lo define ventana.js (primero del paquete)
// y deja playbackManager/appRouter en window.CloudbitOrbitaLib.deps. El escuchador
// de viewshow se pone YA: el carrusel funciona aunque jellyfin-web nunca instancie
// el plugin de ventana (entonces «Reproducir» abre la ficha). Nunca escribe en la
// página fuera de su nodo y de su <link>.
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var ESPERA_MS = 10000;
  var ID_CSS = 'cb-orbita-css';
  var generacion = 0;
  var espera = null;

  // La hoja va junto al script, con su misma versión (?v=…) y su mismo BaseUrl.
  var urlCss = null;
  try {
    var src = document.currentScript && document.currentScript.src;
    if (src && /\/CloudbitOrbita\/orbita\.js/.test(src)) urlCss = src.replace(/orbita\.js/, 'orbita.css');
  } catch (e) { /* nada */ }

  function lib() { return window.CloudbitOrbitaLib || {}; }

  // Las deja ventana.js; si no llegó a ejecutarse, se crean vacías.
  window.CloudbitOrbitaLib = window.CloudbitOrbitaLib || {};
  if (!window.CloudbitOrbitaLib.deps) window.CloudbitOrbitaLib.deps = { playbackManager: null, appRouter: null };
  function deps() { return lib().deps || {}; }

  function esInicio(v) {
    return !!(v && v.classList && (v.id === 'indexPage' || v.classList.contains('homePage')));
  }

  function buscarSecciones(vista) {
    return vista.querySelector('#homeTab .homeSectionsContainer') ||
      vista.querySelector('.tabContent[data-index="0"] .homeSectionsContainer');
  }

  function cancelarEspera() {
    if (!espera) return;
    var e = espera;
    espera = null;
    try { e.obs.disconnect(); } catch (err) { /* nada */ }
    clearTimeout(e.timer);
    e.resolver(null);
  }

  // Resuelve con el contenedor de secciones de Inicio, o null a los 10 s.
  function esperarSecciones(vista) {
    var ya = buscarSecciones(vista);
    if (ya) return Promise.resolve(ya);
    if (typeof MutationObserver !== 'function') return Promise.resolve(null);
    return new Promise(function (resolver) {
      cancelarEspera();
      var e = { resolver: resolver };
      e.obs = new MutationObserver(function () {
        var s = buscarSecciones(vista);
        if (!s || espera !== e) return;
        espera = null;
        e.obs.disconnect();
        clearTimeout(e.timer);
        resolver(s);
      });
      e.obs.observe(vista, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      e.timer = setTimeout(function () { if (espera === e) cancelarEspera(); }, ESPERA_MS);
      espera = e;
    });
  }

  function cargarCss() {
    if (document.getElementById(ID_CSS)) return;
    var href = urlCss || (window.ApiClient ? window.ApiClient.getUrl('CloudbitOrbita/orbita.css') : null);
    if (!href || !document.head) return;
    var l = document.createElement('link');
    l.id = ID_CSS;
    l.rel = 'stylesheet';
    l.href = href;
    document.head.appendChild(l);
  }

  // Ya al cargar, para que el primer pintado nunca salga sin estilo. Sin URL del
  // script (y aún sin ApiClient) se pone al montar.
  try { cargarCss(); } catch (e) { /* al montar */ }

  function imagen(id, tipo) {
    var ruta = 'Items/' + encodeURIComponent(id) + '/Images/';
    return tipo === 'Logo'
      ? window.ApiClient.getUrl(ruta + 'Logo', { maxWidth: 600 })
      : window.ApiClient.getUrl(ruta + 'Backdrop/0', { maxWidth: 1920, quality: 85 });
  }

  function abrirFicha(d) {
    var ac = window.ApiClient;
    var sid = ac && ac.serverId ? ac.serverId() : '';
    var hash = '#/details?id=' + encodeURIComponent(d.idFicha) + '&serverId=' + encodeURIComponent(sid);
    var ar = deps().appRouter;
    if (ar && typeof ar.showItem === 'function') {
      try {
        var p = ar.showItem(d.idFicha, sid);
        if (p && typeof p.catch === 'function') p.catch(function () { window.location.hash = hash; });
        return;
      } catch (e) { /* al hash */ }
    }
    window.location.hash = hash;
  }

  function reproducir(d) {
    var r = d && d.reproducir;
    var pm = deps().playbackManager;
    if (r && pm && typeof pm.play === 'function') {
      try {
        var p = pm.play({ ids: [r.id], startPositionTicks: r.ticks || 0, serverId: window.ApiClient.serverId() });
        // Un rechazo puede llegar con la reproducción ya empezada: no se abre además la ficha.
        if (p && typeof p.catch === 'function') p.catch(function () { /* nada */ });
        return;
      } catch (e) { /* a la ficha */ }
    }
    abrirFicha(d);
  }

  function preparar(vista, g) {
    var ac = window.ApiClient;
    var userId = ac.getCurrentUserId();
    if (!userId) return;
    var api = { get: function (r) { return ac.getJSON(ac.getUrl(r)); }, userId: userId };
    var ajustes;
    Promise.resolve()
      .then(function () { return ac.getJSON(ac.getUrl('CloudbitOrbita/ajustes')); })
      .then(function (aj) {
        if (g !== generacion || !aj || aj.Activado === false) return null;
        ajustes = aj;
        return Promise.all([lib().datos.cargar(api, aj), esperarSecciones(vista)]);
      })
      .then(function (r) {
        if (!r || g !== generacion) return;
        var diapos = r[0], secciones = r[1];
        if (!diapos || !diapos.length || !secciones || !secciones.parentNode) return;
        if (document.documentElement.classList.contains('layout-tv')) return;
        cargarCss();
        lib().carrusel.montar(secciones.parentNode, diapos, {
          antesDe: secciones,
          segundos: ajustes.Segundos,
          imagen: imagen,
          reproducir: reproducir,
          abrirFicha: abrirFicha
        });
      })
      .catch(function () { /* sin carrusel */ });
  }

  function quitar() {
    generacion++;
    cancelarEspera();
    try { var c = lib().carrusel; if (c) c.desmontar(); } catch (e) { /* nada */ }
  }

  // jellyfin-web deja bajo la cabecera fija un hueco con el alto que midió al
  // montarla y solo lo vuelve a medir con un «resize». El tema Órbita llega por
  // @import desde un CDN, a menudo después de esa medida: con la cabecera más alta
  // el contenido quedaba debajo de ella hasta cambiar de página.
  var cabecera = null;
  var vigia = null;

  function cuadrarCabecera() {
    try {
      var h = cabecera;
      var hueco = h && h.nextElementSibling;
      if (!hueco || !hueco.getAttribute || hueco.getAttribute('aria-hidden') !== 'true') return;
      var medido = parseFloat(hueco.style && hueco.style.height);
      if (!isNaN(medido) && Math.abs(h.offsetHeight - medido) > 2) window.dispatchEvent(new Event('resize'));
    } catch (err) { /* nada */ }
  }

  function vigilarCabecera() {
    try {
      if (typeof ResizeObserver !== 'function' || typeof document.querySelector !== 'function') return;
      var h = document.querySelector('header.MuiAppBar-root');
      if (!h || h === cabecera) { cuadrarCabecera(); return; }
      if (vigia) vigia.disconnect();
      cabecera = h;
      vigia = new ResizeObserver(cuadrarCabecera);
      vigia.observe(h);
    } catch (err) { /* nada */ }
  }

  function alMostrar(e) {
    vigilarCabecera();
    try {
      var vista = e && e.target;
      if (!esInicio(vista) || document.documentElement.classList.contains('layout-tv')) { quitar(); return; }
      if (!window.ApiClient || !lib().carrusel || !lib().datos) return;
      // La misma vista otra vez con el carrusel aún puesto: no se duplica.
      var m = lib().carrusel.montado();
      if (m && m.isConnected && vista.contains(m)) return;
      quitar();
      preparar(vista, generacion);
    } catch (err) { /* sin carrusel */ }
  }

  document.addEventListener('viewshow', alMostrar, true);

  window.CloudbitOrbitaLib.arranque = { alMostrar: alMostrar, cuadrarCabecera: vigilarCabecera, reproducir: reproducir, abrirFicha: abrirFicha };
})();
