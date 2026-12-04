// Carrusel de portada (estilo «Escenario»): construye y anima el bloque visible.
// Solo createElement/textContent/setAttribute: ningún dato de la API pasa por
// innerHTML. Documento y temporizadores se inyectan (opciones.documento y
// opciones.reloj) para probarlo en Node con un DOM hecho a mano.
// Se publica en window.CloudbitOrbitaLib.carrusel y en module.exports.
(function () {
  'use strict';

  var SVG = 'http://www.w3.org/2000/svg';
  var DESLIZAR_PX = 40;
  var actual = null;

  function urlPorDefecto(id, tipo) {
    var e = encodeURIComponent(id);
    return tipo === 'Logo'
      ? 'Items/' + e + '/Images/Logo?maxWidth=600'
      : 'Items/' + e + '/Images/Backdrop/0?maxWidth=1920&quality=85';
  }

  function movimientoReducido() {
    try {
      return typeof window !== 'undefined' && !!window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) { return false; }
  }

  function crear(doc, tag, clase, texto) {
    var n = doc.createElement(tag);
    if (clase) n.className = clase;
    if (texto != null) n.textContent = String(texto);
    return n;
  }

  function icono(doc, d) {
    var s = doc.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.setAttribute('class', 'cb-orbita__icono');
    var p = doc.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    s.appendChild(p);
    return s;
  }

  var PLAY = 'M8 5.5v13l10.5-6.5z';
  var INFO = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 2a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm-1 6v6h2v-6zm0-3.5V9.5h2V7.5z';

  function titulo(doc, d) {
    return crear(doc, 'h2', 'cb-orbita__titulo', d.nombre || '');
  }

  function diapositiva(doc, d, i, total, op) {
    var capa = crear(doc, 'div', 'cb-orbita__diapo');
    capa.setAttribute('role', 'group');
    capa.setAttribute('aria-roledescription', 'diapositiva');
    capa.setAttribute('aria-label', (i + 1) + ' de ' + total + ': ' + (d.nombre || ''));

    if (d.fondoDe) {
      var fondo = crear(doc, 'img', 'cb-orbita__fondo');
      fondo.setAttribute('alt', '');
      fondo.setAttribute('decoding', 'async');
      if (i > 0) fondo.setAttribute('loading', 'lazy');
      fondo.setAttribute('src', op.imagen(d.fondoDe, 'Backdrop'));
      capa.appendChild(fondo);
    }
    capa.appendChild(crear(doc, 'div', 'cb-orbita__velo'));

    var texto = crear(doc, 'div', 'cb-orbita__texto');
    if (d.logoDe) {
      var logo = crear(doc, 'img', 'cb-orbita__logo');
      logo.setAttribute('alt', d.nombre || '');
      logo.setAttribute('decoding', 'async');
      logo.addEventListener('error', function () {
        try { if (logo.parentNode) logo.parentNode.replaceChild(titulo(doc, d), logo); } catch (e) { /* nada */ }
      });
      logo.setAttribute('src', op.imagen(d.logoDe, 'Logo'));
      texto.appendChild(logo);
    } else {
      texto.appendChild(titulo(doc, d));
    }
    if (d.subtitulo) texto.appendChild(crear(doc, 'p', 'cb-orbita__subtitulo', d.subtitulo));

    var chips = crear(doc, 'div', 'cb-orbita__chips');
    if (d.etiqueta && d.etiqueta.texto) {
      var clase = d.etiqueta.clase === 'marca' ? 'cb-orbita__chip--marca' : 'cb-orbita__chip--nuevo';
      chips.appendChild(crear(doc, 'span', 'cb-orbita__chip ' + clase, d.etiqueta.texto));
    }
    (d.chips || []).forEach(function (c) { chips.appendChild(crear(doc, 'span', 'cb-orbita__chip', c)); });
    texto.appendChild(chips);

    if (d.progreso != null) {
      var pct = Math.max(0, Math.min(100, +d.progreso || 0));
      var barra = crear(doc, 'div', 'cb-orbita__progreso');
      barra.setAttribute('role', 'progressbar');
      barra.setAttribute('aria-valuemin', '0');
      barra.setAttribute('aria-valuemax', '100');
      barra.setAttribute('aria-valuenow', String(Math.round(pct)));
      barra.setAttribute('aria-label', 'Visto');
      var lleno = crear(doc, 'i', 'cb-orbita__progreso-lleno');
      lleno.style.setProperty('width', pct + '%');
      barra.appendChild(lleno);
      texto.appendChild(barra);
      if (d.resto) texto.appendChild(crear(doc, 'div', 'cb-orbita__resto', d.resto));
    }

    if (d.sinopsis) texto.appendChild(crear(doc, 'p', 'cb-orbita__sinopsis', d.sinopsis));

    var botones = crear(doc, 'div', 'cb-orbita__botones');
    var pri = crear(doc, 'button', 'cb-orbita__btn cb-orbita__btn--pri');
    pri.setAttribute('type', 'button');
    pri.appendChild(icono(doc, PLAY));
    pri.appendChild(crear(doc, 'span', null, (d.tipo === 'aMedias' || (d.reproducir && d.reproducir.modo === 'reanudar')) ? 'Continuar' : 'Reproducir'));
    pri.addEventListener('click', function (e) {
      if (e && e.preventDefault) e.preventDefault();
      try { op.reproducir(d); } catch (err) { /* nada */ }
    });
    var sec = crear(doc, 'button', 'cb-orbita__btn cb-orbita__btn--sec');
    sec.setAttribute('type', 'button');
    sec.appendChild(icono(doc, INFO));
    sec.appendChild(crear(doc, 'span', null, 'Ficha'));
    sec.addEventListener('click', function (e) {
      if (e && e.preventDefault) e.preventDefault();
      try { op.abrirFicha(d); } catch (err) { /* nada */ }
    });
    botones.appendChild(pri);
    botones.appendChild(sec);
    texto.appendChild(botones);

    capa.appendChild(texto);
    return capa;
  }

  function desmontar() {
    var a = actual;
    actual = null;
    if (!a) return;
    try { a.parar(); } catch (e) { /* nada */ }
    try { a.doc.removeEventListener('visibilitychange', a.alCambiarVisibilidad); } catch (e) { /* nada */ }
    try { if (a.raiz.parentNode) a.raiz.parentNode.removeChild(a.raiz); } catch (e) { /* nada */ }
  }

  function montado() { return actual ? actual.raiz : null; }

  function montar(contenedor, diapositivas, opciones) {
    desmontar();
    try {
      return construir(contenedor, diapositivas, opciones || {});
    } catch (e) {
      desmontar();
      return null;
    }
  }

  function construir(contenedor, lista, o) {
    if (!contenedor || !lista || !lista.length) return null;
    var doc = o.documento || contenedor.ownerDocument || document;
    var reloj = o.reloj || (typeof window !== 'undefined' ? window : globalThis);
    var ms = Math.max(1, +o.segundos || 7) * 1000;
    var quieto = o.reducido != null ? !!o.reducido : movimientoReducido();
    var op = {
      imagen: o.imagen || urlPorDefecto,
      reproducir: o.reproducir || function () {},
      abrirFicha: o.abrirFicha || function () {}
    };

    var raiz = crear(doc, 'section', 'cb-orbita');
    raiz.setAttribute('role', 'region');
    raiz.setAttribute('aria-roledescription', 'carrusel');
    raiz.setAttribute('aria-label', 'Destacados');
    raiz.style.setProperty('--cb-orbita-t', ms + 'ms');
    if (quieto) raiz.classList.add('cb-orbita--quieto');

    var escena = crear(doc, 'div', 'cb-orbita__escena');
    var capas = lista.map(function (d, i) {
      var c = diapositiva(doc, d, i, lista.length, op);
      escena.appendChild(c);
      return c;
    });
    raiz.appendChild(escena);

    var rayas = [];
    if (lista.length > 1) {
      var puntos = crear(doc, 'div', 'cb-orbita__rayas');
      rayas = lista.map(function (d, k) {
        var b = crear(doc, 'button', 'cb-orbita__raya');
        b.setAttribute('type', 'button');
        b.setAttribute('aria-label', 'Ir al título ' + (k + 1));
        b.addEventListener('click', function () { ir(k); });
        puntos.appendChild(b);
        return b;
      });
      raiz.appendChild(puntos);
    }

    var i = 0, timer = null, raton = false, foco = false, x0 = null, y0 = null;

    function parar() {
      if (timer != null) { reloj.clearTimeout(timer); timer = null; }
    }
    function programar() {
      parar();
      if (quieto || raton || foco || capas.length < 2) return;
      timer = reloj.setTimeout(tic, ms);
    }
    function tic() {
      timer = null;
      if (doc.hidden) { programar(); return; }
      ir(i + 1);
    }
    function ir(n) {
      i = ((n % capas.length) + capas.length) % capas.length;
      capas.forEach(function (c, k) {
        var on = k === i;
        c.classList.toggle('cb-orbita__diapo--on', on);
        if (on) { c.removeAttribute('aria-hidden'); c.removeAttribute('inert'); }
        else { c.setAttribute('aria-hidden', 'true'); c.setAttribute('inert', ''); }
      });
      rayas.forEach(function (b, k) {
        // Se quita y se vuelve a poner para que la raya empiece a llenarse de cero.
        b.classList.remove('cb-orbita__raya--on');
        void b.offsetWidth;
        if (k === i) { b.classList.add('cb-orbita__raya--on'); b.setAttribute('aria-current', 'true'); }
        else b.removeAttribute('aria-current');
      });
      programar();
    }
    function pausa() {
      var p = raton || foco;
      raiz.classList.toggle('cb-orbita--pausa', p);
      if (p) parar(); else ir(i);
    }

    raiz.addEventListener('mouseenter', function () { raton = true; pausa(); });
    raiz.addEventListener('mouseleave', function () { raton = false; pausa(); });
    raiz.addEventListener('focusin', function () { if (!foco) { foco = true; pausa(); } });
    raiz.addEventListener('focusout', function (e) {
      if (e && e.relatedTarget && raiz.contains(e.relatedTarget)) return;
      if (foco) { foco = false; pausa(); }
    });
    raiz.addEventListener('keydown', function (e) {
      if (capas.length < 2) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); ir(i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); ir(i - 1); }
    });
    raiz.addEventListener('touchstart', function (e) {
      var t = e.touches && e.touches[0];
      x0 = t ? t.clientX : null; y0 = t ? t.clientY : null;
    }, { passive: true });
    raiz.addEventListener('touchend', function (e) {
      var t = e.changedTouches && e.changedTouches[0];
      if (!t || x0 == null || capas.length < 2) return;
      var dx = t.clientX - x0, dy = t.clientY - y0;
      x0 = null;
      if (Math.abs(dx) >= DESLIZAR_PX && Math.abs(dx) > Math.abs(dy)) ir(dx < 0 ? i + 1 : i - 1);
    }, { passive: true });

    function alCambiarVisibilidad() { if (!doc.hidden && !raton && !foco) ir(i); }
    doc.addEventListener('visibilitychange', alCambiarVisibilidad);

    actual = { raiz: raiz, doc: doc, parar: parar, alCambiarVisibilidad: alCambiarVisibilidad };

    if (o.antesDe && o.antesDe.parentNode === contenedor) contenedor.insertBefore(raiz, o.antesDe);
    else contenedor.appendChild(raiz);

    ir(0);
    return raiz;
  }

  var lib = { montar: montar, desmontar: desmontar, montado: montado };

  if (typeof window !== 'undefined') {
    window.CloudbitOrbitaLib = window.CloudbitOrbitaLib || {};
    window.CloudbitOrbitaLib.carrusel = lib;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
})();
