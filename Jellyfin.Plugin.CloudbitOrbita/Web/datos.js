// Carga de títulos desde la API de Jellyfin con la sesión del usuario.
// Recibe un "api" ({ get(rutaRelativa) → Promise, userId }); no toca DOM ni
// ApiClient. Se publica en window.CloudbitOrbitaLib.datos y en module.exports.
(function () {
  'use strict';

  var seleccion = (typeof require === 'function' && typeof module !== 'undefined' && module.exports)
    ? require('./seleccion.js')
    : (typeof window !== 'undefined' && window.CloudbitOrbitaLib ? window.CloudbitOrbitaLib.seleccion : null);

  var CAMPOS = 'Overview,Genres,OfficialRating,ProviderIds,RunTimeTicks,ImageTags,BackdropImageTags,' +
    'ParentBackdropImageTags,ParentBackdropItemId,ParentLogoItemId,ParentLogoImageTag,DateCreated,UserData,' +
    'SeriesId,SeriesName,ParentIndexNumber,IndexNumber,ProductionYear';
  var MAX_SERIES = 4;
  // Series que se enriquecen antes de quedarse con las MAX_SERIES más nuevas.
  var MAX_CANDIDATAS = 8;
  var CAMPOS_SERIE = 'Genres,OfficialRating,Overview,ProductionYear';
  var VENTANA_LOTE = 3 * 864e5;

  // Cualquier fallo (rechazo o excepción síncrona) pasa a null.
  function seguro(api, ruta) {
    try {
      return Promise.resolve(api.get(ruta)).then(function (r) { return r == null ? null : r; },
        function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  function items(resp) {
    if (Array.isArray(resp)) return resp;
    return resp && Array.isArray(resp.Items) ? resp.Items : [];
  }

  function ms(fecha) {
    var t = new Date(fecha).getTime();
    return isNaN(t) ? 0 : t;
  }

  // { nuevos, temporadaNueva, fecha } a partir de los episodios más recientes.
  function novedadDe(episodios) {
    var eps = episodios.filter(function (e) { return e && ms(e.DateCreated) > 0; });
    if (!eps.length) return null;
    eps.sort(function (a, b) { return ms(b.DateCreated) - ms(a.DateCreated); });
    var nuevo = eps[0];
    var corte = ms(nuevo.DateCreated) - VENTANA_LOTE;
    var lote = eps.filter(function (e) { return ms(e.DateCreated) >= corte; });
    var temp = nuevo.ParentIndexNumber;
    var temporadaNueva = null;
    if (temp != null) {
      var deTemp = eps.filter(function (e) { return e.ParentIndexNumber === temp; });
      var enLote = deTemp.filter(function (e) { return ms(e.DateCreated) >= corte; });
      if (deTemp.length > 1 && enLote.length === deTemp.length) temporadaNueva = temp;
    }
    return { nuevos: lote.length, temporadaNueva: temporadaNueva, fecha: nuevo.DateCreated };
  }

  function idSerie(it) { return it.Type === 'Series' ? it.Id : (it.SeriesId || it.Id); }

  function vacio(v) { return v == null || v === '' || (Array.isArray(v) && !v.length); }

  // Completa con la ficha de la serie lo que le falte al ítem (Season/Episode de Latest).
  function completarSerie(it, serie) {
    if (!serie || typeof serie !== 'object') return;
    ['Genres', 'OfficialRating', 'Overview', 'ProductionYear'].forEach(function (k) {
      if (vacio(it[k]) && !vacio(serie[k])) it[k] = serie[k];
    });
  }

  // Paso 1 (todas las candidatas): solo los episodios, para saber la novedad y ordenar.
  function ordenarSerie(api, it) {
    var uid = encodeURIComponent(api.userId);
    var sid = encodeURIComponent(idSerie(it));
    return seguro(api, 'Items?userId=' + uid + '&ParentId=' + sid +
      '&Recursive=true&IncludeItemTypes=Episode&SortBy=DateCreated&SortOrder=Descending' +
      '&Fields=DateCreated&Limit=200').then(function (r) {
      var nov = r ? novedadDe(items(r)) : null;
      if (nov) it.CbNovedad = nov;
      it.__orden = ms(nov ? nov.fecha : it.DateCreated);
      return it;
    });
  }

  // Paso 2 (solo las MAX_SERIES que se quedan): siguiente capítulo y ficha de la serie.
  function completar(api, it) {
    var uid = encodeURIComponent(api.userId);
    var sid = encodeURIComponent(idSerie(it));
    var pSig = seguro(api, 'Shows/NextUp?userId=' + uid + '&SeriesId=' + sid + '&Limit=1&Fields=UserData');
    var pSerie = seguro(api, 'Items/' + sid + '?userId=' + uid + '&Fields=' + CAMPOS_SERIE);
    return Promise.all([pSig, pSerie]).then(function (r) {
      var sig = items(r[0])[0];
      it.CbSiguiente = sig && sig.Id
        ? { id: sig.Id, ticks: (sig.UserData && sig.UserData.PlaybackPositionTicks) || 0 }
        : null;
      completarSerie(it, r[1]);
      return it;
    });
  }

  // Series únicas de TODAS las bibliotecas tvshows, intercaladas por posición en su
  // Latest (A#1, B#1, A#2, B#2…; Latest ya va del más nuevo al más viejo), hasta
  // MAX_CANDIDATAS. La fecha real del capítulo más nuevo decide después.
  function candidatasSeries(listas) {
    var res = [], vistas = {};
    var largo = listas.reduce(function (m, l) { return Math.max(m, l.length); }, 0);
    for (var i = 0; i < largo && res.length < MAX_CANDIDATAS; i++) {
      for (var j = 0; j < listas.length && res.length < MAX_CANDIDATAS; j++) {
        var it = listas[j][i];
        if (!it) continue;
        var sid = idSerie(it);
        if (vistas[sid]) continue;
        vistas[sid] = true;
        res.push(it);
      }
    }
    return res;
  }

  function cargar(api, ajustes) {
    // El tercer argumento (ahora) solo se reenvía a elegir; sirve para pruebas.
    var ahora = arguments.length > 2 ? arguments[2] : undefined;
    return cargarInterno(api, ajustes, ahora).catch(function () { return []; });
  }

  function cargarInterno(api, ajustes, ahora) {
    ajustes = ajustes || {};
    if (ajustes.Activado === false || !seleccion) return Promise.resolve([]);
    var uid = encodeURIComponent(api.userId);
    var excluidas = ajustes.BibliotecasExcluidas || [];

    var pMedias = ajustes.IncluirAMedias
      ? seguro(api, 'Users/' + uid + '/Items/Resume?Limit=6&MediaTypes=Video&IncludeItemTypes=Movie,Episode&Fields=' + CAMPOS)
      : Promise.resolve(null);

    var pLatest = seguro(api, 'UserViews?userId=' + uid).then(function (vistas) {
      var libs = items(vistas).filter(function (v) {
        return (v.CollectionType === 'movies' || v.CollectionType === 'tvshows') && excluidas.indexOf(v.Id) < 0;
      });
      return Promise.all(libs.map(function (v) {
        var tipo = v.CollectionType === 'movies' ? 'Movie' : 'Episode';
        return seguro(api, 'Items/Latest?userId=' + uid + '&ParentId=' + encodeURIComponent(v.Id) +
          '&Limit=8&GroupItems=true&IncludeItemTypes=' + tipo + '&Fields=' + CAMPOS)
          .then(function (r) { return { tipo: v.CollectionType, items: items(r) }; });
      }));
    });

    return Promise.all([pMedias, pLatest]).then(function (r) {
      var aMedias = items(r[0]);
      var peliculas = [], listasSeries = [];
      r[1].forEach(function (l) {
        if (l.tipo === 'movies') peliculas = peliculas.concat(l.items);
        else listasSeries.push(l.items);
      });
      peliculas.sort(function (a, b) { return ms(b.DateCreated) - ms(a.DateCreated); });
      var candidatas = candidatasSeries(listasSeries);
      // Hasta 8 peticiones de episodios + 4×2 (NextUp y ficha) = 16 como mucho.
      return Promise.all(candidatas.map(function (it) { return ordenarSerie(api, it); }))
        .then(function (series) {
          series.sort(function (a, b) { return b.__orden - a.__orden; });
          return Promise.all(series.slice(0, MAX_SERIES).map(function (it) { return completar(api, it); }));
        })
        .then(function (series) {
          return seleccion.elegir({ aMedias: aMedias, peliculas: peliculas, series: series }, ajustes, ahora);
        });
    });
  }

  var lib = { cargar: cargar, novedadDe: novedadDe };

  if (typeof window !== 'undefined') {
    window.CloudbitOrbitaLib = window.CloudbitOrbitaLib || {};
    window.CloudbitOrbitaLib.datos = lib;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
})();
