// Efectos del panel en jellyfin-web (mismos que en el panel de Cloudbit):
// - chispas al pulsar un botón de acción (las de la bienvenida del panel);
// - destello dorado al pasar por una carátula de una biblioteca «4K» (el del chip 4K);
// - un brillo que recorre el contorno de la tarjeta de cada biblioteca, en el color de su imagen.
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

  // ---- 4K y color de cada biblioteca ----
  var MARCA = 'cb-orbita-4k';
  var MARCA_BRILLO = 'cb-orbita-brillo';
  var ids4k = null;      // ids de las bibliotecas «4K» del usuario (null = aún no se saben)
  var colores = {};      // id de biblioteca -> color predominante de su imagen ('rgb(r g b)')
  var pidiendo = false;
  var pendiente = false;

  function es4K(nombre) {
    return /(^|[^0-9a-z])4k([^0-9a-z]|$)/i.test(String(nombre || ''));
  }

  function parentDe(href) {
    var m = /[?&]topParentId=([0-9a-f]+)/i.exec(String(href || ''));
    return m ? m[1].toLowerCase() : null;
  }

  // Color predominante de una imagen (píxeles RGBA): el tono que más pesa entre los
  // píxeles vivos. La media a secas daría un marrón oscuro: las imágenes de las
  // bibliotecas son un fondo casi negro con un color de acento, y ese es el que se busca.
  function colorDominante(px) {
    var N = 24, peso = [], sr = [], sg = [], sb = [], k;
    for (k = 0; k < N; k++) { peso.push(0); sr.push(0); sg.push(0); sb.push(0); }
    for (var i = 0; px && i + 3 < px.length; i += 4) {
      var r = px[i], g = px[i + 1], b = px[i + 2];
      if (px[i + 3] < 128) continue;
      var max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      var s = max ? d / max : 0, v = max / 255;
      if (s < 0.35 || v < 0.3) continue;
      var h = max === r ? ((g - b) / d) % 6 : (max === g ? (b - r) / d + 2 : (r - g) / d + 4);
      if (h < 0) h += 6;
      var bin = Math.floor(h / 6 * N) % N, w = s * v;
      peso[bin] += w; sr[bin] += r * w; sg[bin] += g * w; sb[bin] += b * w;
    }
    var mejor = 0;
    for (k = 1; k < N; k++) if (peso[k] > peso[mejor]) mejor = k;
    if (!(peso[mejor] > 0)) return null;
    return [Math.round(sr[mejor] / peso[mejor]), Math.round(sg[mejor] / peso[mejor]), Math.round(sb[mejor] / peso[mejor])];
  }

  // Lo sube de luz sin cambiarle el tono: es un filo fino sobre fondo oscuro y tiene que verse.
  function avivar(c) {
    var max = Math.max(c[0], c[1], c[2], 1), f = 242 / max;
    return [Math.min(255, Math.round(c[0] * f)), Math.min(255, Math.round(c[1] * f)), Math.min(255, Math.round(c[2] * f))];
  }

  function guardado(clave) {
    try { return window.localStorage ? window.localStorage.getItem(clave) : null; } catch (e) { return null; }
  }

  function guardar(clave, valor) {
    try { if (window.localStorage) window.localStorage.setItem(clave, valor); } catch (e) { /* sin sitio: se recalcula */ }
  }

  // Lee la imagen principal de la biblioteca (pequeña) y saca su color. Se guarda por
  // etiqueta de imagen: si el dueño cambia la imagen, cambia la etiqueta y se recalcula.
  function colorDe(vista) {
    try {
      var ac = window.ApiClient;
      var tag = vista && vista.ImageTags && vista.ImageTags.Primary;
      if (!tag || !ac || !ac.getScaledImageUrl || typeof Image !== 'function') return;
      var id = String(vista.Id).toLowerCase();
      var clave = 'cb-orbita-color:' + id + ':' + tag;
      var ya = guardado(clave);
      if (ya && /^rgb\(\d+ \d+ \d+\)$/.test(ya)) { colores[id] = ya; return; }
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          var lienzo = document.createElement('canvas');
          lienzo.width = 48; lienzo.height = 27;
          var ctx = lienzo.getContext('2d');
          ctx.drawImage(img, 0, 0, 48, 27);
          var c = colorDominante(ctx.getImageData(0, 0, 48, 27).data);
          if (!c) return;
          c = avivar(c);
          colores[id] = 'rgb(' + c[0] + ' ' + c[1] + ' ' + c[2] + ')';
          guardar(clave, colores[id]);
          repasar();
        } catch (e) { /* sin color: esa tarjeta se queda como la deja el tema */ }
      };
      img.src = ac.getScaledImageUrl(vista.Id, { type: 'Primary', maxWidth: 96, tag: tag });
    } catch (e) { /* nada */ }
  }

  function cargarIds() {
    var ac = window.ApiClient;
    if (ids4k || pidiendo || !ac || !ac.getCurrentUserId || !ac.getCurrentUserId()) return;
    pidiendo = true;
    ac.getJSON(ac.getUrl('UserViews', { userId: ac.getCurrentUserId() })).then(function (r) {
      var vistas = (r && r.Items) || [];
      ids4k = vistas.filter(function (v) { return es4K(v.Name); })
        .map(function (v) { return String(v.Id).toLowerCase(); });
      for (var i = 0; i < vistas.length; i++) colorDe(vistas[i]);
      pidiendo = false;
      repasar();
    }, function () { pidiendo = false; });
  }

  function marcarTarjetas(raiz) {
    var cs = raiz.querySelectorAll ? raiz.querySelectorAll('.card') : [];
    for (var i = 0; i < cs.length; i++) cs[i].classList.add(MARCA);
  }

  // Tarjeta de cada biblioteca (Mis contenidos): el brillo del contorno, en su color.
  function marcarBibliotecas() {
    for (var id in colores) {
      if (!Object.prototype.hasOwnProperty.call(colores, id)) continue;
      var cs = document.querySelectorAll('.card[data-id="' + id + '"]');
      for (var j = 0; j < cs.length; j++) {
        if (cs[j].classList.contains(MARCA_BRILLO)) continue;
        cs[j].classList.add(MARCA_BRILLO);
        if (cs[j].style && cs[j].style.setProperty) cs[j].style.setProperty('--cb-brillo', colores[id]);
      }
    }
  }

  // 4K: la tarjeta de la propia biblioteca, las filas de Inicio que enlazan a ella
  // y todas las carátulas de su página.
  function marcar() {
    if (!ids4k) { cargarIds(); return; }
    marcarBibliotecas();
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

  lib.efectos = {
    chispas: chispas, es4K: es4K, parentDe: parentDe, alPulsar: alPulsar, BOTONES: BOTONES,
    colorDominante: colorDominante, avivar: avivar
  };
})();
