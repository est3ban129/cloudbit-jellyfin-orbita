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

  function enriquecerSerie(api, it) {
    var uid = encodeURIComponent(api.userId);
    var sid = encodeURIComponent(it.Type === 'Series' ? it.Id : (it.SeriesId || it.Id));
    var pEps = seguro(api, 'Items?userId=' + uid + '&ParentId=' + sid +
      '&Recursive=true&IncludeItemTypes=Episode&SortBy=DateCreated&SortOrder=Descending' +
      '&Fields=DateCreated&Limit=200');
    var pSig = seguro(api, 'Shows/NextUp?userId=' + uid + '&SeriesId=' + sid + '&Limit=1&Fields=UserData');
    return Promise.all([pEps, pSig]).then(function (r) {
      var nov = r[0] ? novedadDe(items(r[0])) : null;
      var sig = items(r[1])[0];
      if (nov) it.CbNovedad = nov;
      it.CbSiguiente = sig && sig.Id
        ? { id: sig.Id, ticks: (sig.UserData && sig.UserData.PlaybackPositionTicks) || 0 }
        : null;
      it.__orden = ms(nov ? nov.fecha : it.DateCreated);
      return it;
    });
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
      var peliculas = [], candidatas = [], vistas = {};
      r[1].forEach(function (l) {
        if (l.tipo === 'movies') peliculas = peliculas.concat(l.items);
        else l.items.forEach(function (it) {
          var sid = it.Type === 'Series' ? it.Id : (it.SeriesId || it.Id);
          if (vistas[sid] || candidatas.length >= MAX_SERIES) return;
          vistas[sid] = true;
          candidatas.push(it);
        });
      });
      peliculas.sort(function (a, b) { return ms(b.DateCreated) - ms(a.DateCreated); });
      return Promise.all(candidatas.map(function (it) { return enriquecerSerie(api, it); }))
        .then(function (series) {
          series.sort(function (a, b) { return b.__orden - a.__orden; });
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
