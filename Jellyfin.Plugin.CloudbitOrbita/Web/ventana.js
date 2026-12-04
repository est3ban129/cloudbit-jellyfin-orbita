// Plugin de ventana «CloudbitOrbita» para jellyfin-web. Va PRIMERO en orbita.js,
// en ES5 y con su propio try/catch: config.json lo anuncia siempre, y si faltara
// window.CloudbitOrbita, el pluginManager de jellyfin-web intentaría importarlo
// como módulo. Así existe aunque el resto del paquete no se entienda o lance.
// Guarda playbackManager y appRouter en window.CloudbitOrbitaLib.deps, donde los
// lee arranque.js.
(function () {
  'use strict';
  try {
    if (typeof window === 'undefined') return;
    var lib = window.CloudbitOrbitaLib = window.CloudbitOrbitaLib || {};
    var deps = lib.deps = lib.deps || { playbackManager: null, appRouter: null };

    function CloudbitOrbita(d) {
      this.name = 'Cloudbit Órbita';
      this.id = 'cloudbitorbita';
      this.type = 'cloudbit';
      this.priority = 0;
      d = d || {};
      deps.playbackManager = d.playbackManager || null;
      deps.appRouter = d.appRouter || null;
    }

    window.CloudbitOrbita = function () { return Promise.resolve(CloudbitOrbita); };
  } catch (e) { /* sin plugin de ventana: «Reproducir» abre la ficha */ }
})();
