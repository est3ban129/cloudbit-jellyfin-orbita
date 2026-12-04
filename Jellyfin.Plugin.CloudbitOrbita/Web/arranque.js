// Arranque en jellyfin-web: plugin de ventana «CloudbitOrbita» y montaje en Inicio.
// Se ejecuta al cargar index.html (sin defer), antes que los bundles de la web.
// El escuchador de viewshow se pone YA, no en el constructor: el carrusel funciona
// aunque jellyfin-web nunca instancie el plugin de ventana (entonces «Reproducir»
// abre la ficha). Nunca escribe en la página fuera de su nodo y de su <link>.
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var ESPERA_MS = 10000;
  var ID_CSS = 'cb-orbita-css';
  var deps = { playbackManager: null, appRouter: null };
  var generacion = 0;
  var espera = null;

  // La hoja va junto al script, con su misma versión (?v=…) y su mismo BaseUrl.
  var urlCss = null;
  try {
    var src = document.currentScript && document.currentScript.src;
    if (src && /\/CloudbitOrbita\/orbita\.js/.test(src)) urlCss = src.replace(/orbita\.js/, 'orbita.css');
  } catch (e) { /* nada */ }

  function lib() { return window.CloudbitOrbitaLib || {}; }

  window.CloudbitOrbita = async () => class {
    constructor(d) {
      this.name = 'Cloudbit Órbita';
      this.id = 'cloudbitorbita';
      this.type = 'cloudbit';
      this.priority = 0;
      d = d || {};
      deps.playbackManager = d.playbackManager || null;
      deps.appRouter = d.appRouter || null;
    }
  };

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
    var l = document.createElement('link');
    l.id = ID_CSS;
    l.rel = 'stylesheet';
    l.href = urlCss || window.ApiClient.getUrl('CloudbitOrbita/orbita.css');
    document.head.appendChild(l);
  }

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
    var ar = deps.appRouter;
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
    var pm = deps.playbackManager;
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

  function alMostrar(e) {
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

  window.CloudbitOrbitaLib = window.CloudbitOrbitaLib || {};
  window.CloudbitOrbitaLib.arranque = { alMostrar: alMostrar, reproducir: reproducir, abrirFicha: abrirFicha, deps: deps };
})();
