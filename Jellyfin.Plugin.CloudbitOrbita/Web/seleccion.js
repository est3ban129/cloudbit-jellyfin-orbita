// Lógica pura del carrusel: qué diapositivas se enseñan y con qué textos.
// Sin DOM ni red. Se publica en window.CloudbitOrbitaLib.seleccion (navegador)
// y en module.exports (pruebas con Node).
(function () {
  'use strict';

  var TICKS_MIN = 6e8;
  var MAX_A_MEDIAS = 2;

  function aFecha(v) { return v instanceof Date ? v : new Date(v); }

  function duracion(ticks) {
    var min = Math.max(1, Math.round(ticks / TICKS_MIN));
    var h = Math.floor(min / 60), m = min % 60;
    if (h === 0) return m + ' min';
    return m === 0 ? h + ' h' : h + ' h ' + m + ' min';
  }

  function quedan(ticks, posicionTicks) {
    var resto = ticks - (posicionTicks || 0);
    if (!(ticks > 0) || !(resto > 0)) return null;
    return 'Quedan ' + duracion(resto);
  }

  function edad(rating) {
    if (rating == null) return null;
    var r = String(rating).trim().toUpperCase();
    if (!r) return null;
    if (['ES-TP', 'TP', 'APTA', 'ES-APTA', 'G', 'TV-G', 'TV-Y'].indexOf(r) >= 0) return 'TP';
    if (/(^|-)Y7/.test(r)) return '7+';
    var m = /(\d{1,2})\s*\+?$/.exec(r);
    return m && +m[1] > 0 ? m[1] + '+' : null;
  }

  // Día natural en Madrid como número de días (para restar fechas). El formateador
  // se crea al primer uso: si el navegador no conoce la zona, se usa el día local
  // (nada lanza al cargar el script).
  var fmtMadrid; // undefined = sin probar; null = no disponible
  function formateador() {
    if (fmtMadrid !== undefined) return fmtMadrid;
    try {
      fmtMadrid = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit'
      });
      if (typeof fmtMadrid.formatToParts !== 'function') fmtMadrid = null;
    } catch (e) { fmtMadrid = null; }
    return fmtMadrid;
  }
  function diaMadrid(fecha) {
    if (fecha == null || fecha === '') return NaN;
    var f = aFecha(fecha);
    if (isNaN(f.getTime())) return NaN;
    var fmt = formateador();
    if (fmt) {
      try {
        var p = {};
        fmt.formatToParts(f).forEach(function (x) { p[x.type] = x.value; });
        var n = Date.UTC(+p.year, +p.month - 1, +p.day) / 864e5;
        if (!isNaN(n)) return n;
      } catch (e) { /* al día local */ }
    }
    return Date.UTC(f.getFullYear(), f.getMonth(), f.getDate()) / 864e5;
  }

  // Devuelve null si alguna fecha no es válida (nunca lanza).
  function llegada(fechaIso, ahora) {
    var n = Math.round(diaMadrid(ahora == null ? new Date() : ahora) - diaMadrid(fechaIso));
    if (isNaN(n)) return null;
    if (!(n > 0)) return 'hoy';
    return n === 1 ? 'ayer' : 'hace ' + n + ' días';
  }

  function etiquetaSerie(nov, ahora) {
    nov = nov || {};
    if (nov.temporadaNueva != null && nov.temporadaNueva > 0) return 'Temporada ' + nov.temporadaNueva + ' nueva';
    if (nov.nuevos > 1) return nov.nuevos + ' capítulos nuevos';
    var cuando = llegada(nov.fecha, ahora);
    return cuando ? 'Capítulo nuevo ' + cuando : 'Capítulo nuevo';
  }

  // ---- ayudas de ítem -----------------------------------------------------

  function esSerieLike(it) { return it.Type === 'Season' || it.Type === 'Series' || it.Type === 'Episode'; }
  function primero(arr) { return arr && arr.length ? arr[0] : null; }

  function tieneFondo(it) {
    return !!(primero(it.BackdropImageTags) || primero(it.ParentBackdropImageTags));
  }

  function clave(it) {
    if (it.Type === 'Episode' || it.Type === 'Season') return 'serie:' + (it.SeriesId || it.Id);
    if (it.Type === 'Series') return 'serie:' + it.Id;
    var p = it.ProviderIds || {};
    return 'peli:' + (p.Tmdb || p.Imdb || it.Id);
  }

  function fondoDe(it) {
    if (primero(it.BackdropImageTags)) return it.Id;
    return it.ParentBackdropItemId || it.Id;
  }

  function logoDe(it) {
    if (it.ParentLogoImageTag && it.ParentLogoItemId) return it.ParentLogoItemId;
    if (it.ImageTags && it.ImageTags.Logo) return it.Id;
    return null;
  }

  function chips(it, conDuracion) {
    var c = [];
    if (it.ProductionYear) c.push(String(it.ProductionYear));
    if (it.Genres && it.Genres.length) c.push(it.Genres.slice(0, 2).join(' · '));
    if (conDuracion && it.RunTimeTicks) c.push(duracion(it.RunTimeTicks));
    var e = edad(it.OfficialRating);
    if (e) c.push(e);
    return c;
  }

  function nombreDe(it) {
    return it.Type === 'Series' ? it.Name : (it.SeriesName || it.Name);
  }

  function idFichaDe(it) {
    return (it.Type === 'Season') ? (it.SeriesId || it.Id) : it.Id;
  }

  function base(it, tipo) {
    var serie = esSerieLike(it);
    return {
      id: it.Id,
      idFicha: idFichaDe(it),
      tipo: tipo,
      nombre: serie ? nombreDe(it) : it.Name,
      logoDe: logoDe(it),
      fondoDe: fondoDe(it),
      chips: [],
      etiqueta: null,
      progreso: null,
      resto: null,
      sinopsis: it.Overview || '',
      subtitulo: null,
      reproducir: null
    };
  }

  function dAMedias(it) {
    var d = base(it, 'aMedias');
    var ud = it.UserData || {};
    var pos = ud.PlaybackPositionTicks || 0;
    d.chips = chips(it, true);
    d.etiqueta = { texto: 'Sigue donde lo dejaste', clase: 'marca' };
    d.progreso = ud.PlayedPercentage != null ? ud.PlayedPercentage
      : (it.RunTimeTicks ? (pos / it.RunTimeTicks) * 100 : 0);
    d.resto = it.RunTimeTicks ? quedan(it.RunTimeTicks, pos) : null;
    if (it.Type === 'Episode') {
      d.subtitulo = (it.ParentIndexNumber != null && it.IndexNumber != null)
        ? 'T' + it.ParentIndexNumber + ' \u00b7 E' + it.IndexNumber + ' \u2014 ' + it.Name
        : (it.Name || null);
    }
    d.reproducir = { modo: 'reanudar', id: it.Id, ticks: pos };
    return d;
  }

  function dPelicula(it, ahora) {
    var d = base(it, 'pelicula');
    d.chips = chips(it, true);
    var cuando = llegada(it.DateCreated, ahora);
    d.etiqueta = { texto: cuando ? 'Llegó ' + cuando : 'Novedad', clase: 'nuevo' };
    // Si ya la empezó (3.ª a medias o IncluirAMedias apagado), sigue donde iba.
    var pos = (it.UserData && it.UserData.PlaybackPositionTicks) || 0;
    d.reproducir = { modo: pos > 0 ? 'reanudar' : 'empezar', id: it.Id, ticks: pos };
    return d;
  }

  function dSerie(it, ahora) {
    var d = base(it, 'serie');
    d.chips = chips(it, false);
    d.etiqueta = {
      texto: it.CbNovedad ? etiquetaSerie(it.CbNovedad, ahora) : 'Novedad',
      clase: 'nuevo'
    };
    var sig = it.CbSiguiente;
    d.reproducir = sig ? { modo: 'siguienteCapitulo', id: sig.id, ticks: sig.ticks } : null;
    return d;
  }

  // ---- selección ----------------------------------------------------------

  function elegir(listas, ajustes, ahora) {
    listas = listas || {};
    ajustes = ajustes || {};
    ahora = ahora == null ? new Date() : ahora;
    var tope = ajustes.Titulos > 0 ? ajustes.Titulos : 6;
    var vistas = {};
    var res = [];

    // valida() solo mira; admite() además reserva la clave al elegir el ítem.
    function valida(it) { return !!it && tieneFondo(it) && !vistas[clave(it)]; }
    function admite(it) {
      if (!valida(it)) return false;
      vistas[clave(it)] = true;
      return true;
    }

    if (ajustes.IncluirAMedias) {
      var a = listas.aMedias || [];
      var cuantas = 0;
      for (var i = 0; i < a.length && cuantas < MAX_A_MEDIAS && res.length < tope; i++) {
        if (admite(a[i])) { res.push(dAMedias(a[i])); cuantas++; }
      }
    }

    var pel = listas.peliculas || [], ser = listas.series || [];
    var ip = 0, is = 0, toca = 'pelicula';
    function siguiente(lista, idx) {
      while (idx < lista.length && !valida(lista[idx])) idx++;
      return idx;
    }
    while (res.length < tope) {
      ip = siguiente(pel, ip);
      is = siguiente(ser, is);
      var hayP = ip < pel.length, hayS = is < ser.length;
      if (!hayP && !hayS) break;
      if (toca === 'pelicula' && !hayP) toca = 'serie';
      if (toca === 'serie' && !hayS) toca = 'pelicula';
      if (toca === 'pelicula') { admite(pel[ip]); res.push(dPelicula(pel[ip], ahora)); ip++; toca = 'serie'; }
      else { admite(ser[is]); res.push(dSerie(ser[is], ahora)); is++; toca = 'pelicula'; }
    }
    return res;
  }

  var api = {
    elegir: elegir, duracion: duracion, quedan: quedan, edad: edad,
    llegada: llegada, etiquetaSerie: etiquetaSerie
  };

  if (typeof window !== 'undefined') {
    window.CloudbitOrbitaLib = window.CloudbitOrbitaLib || {};
    window.CloudbitOrbitaLib.seleccion = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
