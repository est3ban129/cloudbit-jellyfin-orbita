const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../../Jellyfin.Plugin.CloudbitOrbita/Web/seleccion.js');
const { duracion, quedan, edad, llegada, etiquetaSerie, elegir } = S;

const F = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'beta.json'), 'utf8'));
const clon = (o) => JSON.parse(JSON.stringify(o));
const AJ = { Activado: true, Titulos: 6, Segundos: 7, IncluirAMedias: true, BibliotecasExcluidas: [] };
const AHORA = '2026-12-04T10:00:00Z';

let n = 0;
const peli = (extra = {}) => { n++; return Object.assign({
  Id: 'p' + n, Type: 'Movie', Name: 'Peli ' + n, ProviderIds: { Tmdb: 'T' + n },
  BackdropImageTags: ['x'], ImageTags: { Logo: 'x' }, RunTimeTicks: 100 * 6e8,
  DateCreated: '2026-12-03T09:00:00Z', UserData: { PlaybackPositionTicks: 0 } }, extra); };
const medias = (extra = {}) => { const p = peli(extra); p.UserData = { PlaybackPositionTicks: 20 * 6e8, PlayedPercentage: 20 }; return p; };
const serie = (extra = {}) => { n++; return Object.assign({
  Id: 's' + n, Type: 'Series', Name: 'Serie ' + n, ProviderIds: { Tmdb: 'S' + n },
  BackdropImageTags: ['x'], ImageTags: { Logo: 'x' },
  CbNovedad: { nuevos: 1, temporadaNueva: null, fecha: '2026-12-03T09:00:00Z' },
  CbSiguiente: { id: 'ep' + n, ticks: 0 } }, extra); };

test('duracion', () => { assert.equal(duracion(173 * 6e8), '2 h 53 min'); assert.equal(duracion(45 * 6e8), '45 min'); });
test('quedan', () => assert.equal(quedan(113 * 6e8, 19 * 6e8), 'Quedan 1 h 34 min'));
test('edad', () => {
  assert.equal(edad('ES-16'), '16+'); assert.equal(edad('12+'), '12+'); assert.equal(edad('TV-Y7'), '7+');
  for (const r of ['ES-TP', 'TP', 'APTA', 'G', 'TV-G', 'TV-Y']) assert.equal(edad(r), 'TP');
  assert.equal(edad(undefined), null); assert.equal(edad('NR'), null);
});
test('llegada', () => {
  assert.equal(llegada('2026-12-04T01:00:00Z', AHORA), 'hoy');
  assert.equal(llegada('2026-12-03T09:00:00Z', AHORA), 'ayer');
  assert.equal(llegada('2026-11-30T09:00:00Z', AHORA), 'hace 4 días');
  // medianoche de Madrid (UTC+1 en invierno): 23:30Z del 3 ya es 4 en Madrid
  assert.equal(llegada('2026-12-03T23:30:00Z', AHORA), 'hoy');
});
test('etiquetaSerie', () => {
  assert.equal(etiquetaSerie({ nuevos: 1, temporadaNueva: null, fecha: '2026-12-03T09:00:00Z' }, AHORA), 'Capítulo nuevo ayer');
  assert.equal(etiquetaSerie({ nuevos: 3, temporadaNueva: null, fecha: '2026-12-03T09:00:00Z' }, AHORA), '3 capítulos nuevos');
  assert.equal(etiquetaSerie({ nuevos: 8, temporadaNueva: 3, fecha: '2026-12-03T09:00:00Z' }, AHORA), 'Temporada 3 nueva');
});

test('elegir: máximo 2 a medias y total de ajustes', () => {
  const aMedias = [1, 2, 3, 4].map(() => medias());
  const peliculas = [1, 2, 3, 4, 5].map(() => peli());
  const series = [1, 2, 3, 4, 5].map(() => serie());
  const r = elegir({ aMedias, peliculas, series }, AJ, AHORA);
  assert.deepEqual(r.map((d) => d.tipo), ['aMedias', 'aMedias', 'pelicula', 'serie', 'pelicula', 'serie']);
  assert.equal(r[0].id, aMedias[0].Id); assert.equal(r[1].id, aMedias[1].Id);
  assert.equal(r[2].id, peliculas[0].Id); assert.equal(r[3].id, series[0].Id);
});
test('elegir: sin a medias si IncluirAMedias=false', () => {
  const r = elegir({ aMedias: [medias()], peliculas: [peli()], series: [serie()] }, { ...AJ, IncluirAMedias: false }, AHORA);
  assert.deepEqual(r.map((d) => d.tipo), ['pelicula', 'serie']);
});
test('elegir: quita duplicados por TMDB (misma peli en HD y 4K)', () => {
  const a = peli({ ProviderIds: { Tmdb: '77' } }), b = peli({ ProviderIds: { Tmdb: '77' } });
  const r = elegir({ aMedias: [], peliculas: [a, b, peli()], series: [] }, AJ, AHORA);
  assert.equal(r.length, 2); assert.equal(r[0].id, a.Id);
});
test('elegir: duplicado cae a Imdb y luego a Id', () => {
  const a = peli({ ProviderIds: { Imdb: 'tt1' } }), b = peli({ ProviderIds: { Imdb: 'tt1' } });
  const c = peli({ ProviderIds: {}, Id: 'x' }), d = peli({ ProviderIds: {}, Id: 'x' });
  assert.equal(elegir({ aMedias: [], peliculas: [a, b, c, d], series: [] }, AJ, AHORA).length, 2);
});
test('elegir: episodio a medias tapa a su serie nueva', () => {
  const ep = clon(F.resume[0]);
  const sNueva = serie({ Id: ep.SeriesId, ProviderIds: { Tmdb: 'otra' } });
  const sTemp = clon(F.latestEpisodes[0]); sTemp.SeriesId = ep.SeriesId;
  sTemp.CbNovedad = { nuevos: 2, temporadaNueva: null, fecha: AHORA };
  const r = elegir({ aMedias: [ep], peliculas: [], series: [sNueva, sTemp] }, AJ, AHORA);
  assert.equal(r.length, 1); assert.equal(r[0].tipo, 'aMedias');
});
test('elegir: no usa el Tmdb de una temporada/episodio como clave de serie', () => {
  const a = serie({ Id: 'A', ProviderIds: { Tmdb: '5' } });
  const t = clon(F.latestEpisodes[0]); t.ProviderIds = { Tmdb: '5' }; t.SeriesId = 'B';
  assert.equal(elegir({ aMedias: [], peliculas: [], series: [a, t] }, AJ, AHORA).length, 2);
});
test('elegir: descarta sin fondo', () => {
  const sin = peli({ BackdropImageTags: [] });
  const r = elegir({ aMedias: [], peliculas: [sin, peli()], series: [] }, AJ, AHORA);
  assert.equal(r.length, 1); assert.notEqual(r[0].id, sin.Id);
});
test('elegir: descarta sin fondo propio ni del padre, acepta el del padre', () => {
  const t = clon(F.latestEpisodes[0]); const t2 = clon(t); t2.ParentBackdropImageTags = []; t2.SeriesId = 'zz';
  const r = elegir({ aMedias: [], peliculas: [], series: [t2, t] }, AJ, AHORA);
  assert.equal(r.length, 1); assert.equal(r[0].id, t.Id);
});
test('elegir_sin_titulos_devuelve_vacio', () => assert.deepEqual(elegir({ aMedias: [], peliculas: [], series: [] }, AJ), []));
test('elegir: sigue alternando cuando una lista se acaba', () => {
  const r = elegir({ aMedias: [], peliculas: [peli()], series: [serie(), serie(), serie()] }, AJ, AHORA);
  assert.deepEqual(r.map((d) => d.tipo), ['pelicula', 'serie', 'serie', 'serie']);
});

test('diapositiva de episodio a medias: nombre de serie y subtítulo T·E', () => {
  const r = elegir({ aMedias: [F.resume[0]], peliculas: [], series: [] }, AJ, AHORA)[0];
  assert.equal(r.tipo, 'aMedias'); assert.equal(r.nombre, 'All American: Homecoming');
  assert.equal(r.subtitulo, 'T3 · E1 — Ready or Not');
  assert.equal(r.idFicha, F.resume[0].Id);
  assert.equal(r.fondoDe, F.resume[0].ParentBackdropItemId);
  assert.equal(r.logoDe, F.resume[0].ParentLogoItemId);
  assert.equal(r.etiqueta.texto, 'Sigue donde lo dejaste'); assert.equal(r.etiqueta.clase, 'marca');
  assert.equal(Math.round(r.progreso), 13); assert.equal(r.resto, 'Quedan 35 min');
  assert.deepEqual(r.reproducir, { modo: 'reanudar', id: F.resume[0].Id, ticks: 3123274800 });
  assert.deepEqual(r.chips, ['2024', '40 min']);
});
test('diapositiva de película nueva', () => {
  const r = elegir({ aMedias: [], peliculas: [F.latestMovies[0]], series: [] }, AJ, '2026-11-28T10:00:00Z')[0];
  assert.equal(r.tipo, 'pelicula'); assert.equal(r.nombre, 'La tortuga roja');
  assert.equal(r.etiqueta.texto, 'Llegó ayer'); assert.equal(r.etiqueta.clase, 'nuevo');
  assert.equal(r.subtitulo, null); assert.equal(r.progreso, null); assert.equal(r.resto, null);
  assert.equal(r.logoDe, F.latestMovies[0].Id); assert.equal(r.fondoDe, F.latestMovies[0].Id);
  assert.deepEqual(r.reproducir, { modo: 'empezar', id: F.latestMovies[0].Id, ticks: 0 });
  assert.deepEqual(r.chips, ['2016', 'Animación · Drama', '1 h 21 min', 'TP']);
  assert.ok(r.sinopsis.startsWith('Historia muda'));
});
test('diapositiva de temporada nueva y de serie', () => {
  const t = clon(F.latestEpisodes[0]);
  t.CbNovedad = { nuevos: 8, temporadaNueva: 2, fecha: '2026-12-03T09:00:00Z' };
  t.CbSiguiente = { id: 'sig1', ticks: 0 };
  const sr = clon(F.latestEpisodes[3]); // Series con fondo propio, sin CbNovedad
  const r = elegir({ aMedias: [], peliculas: [], series: [t, sr] }, AJ, AHORA);
  assert.equal(r[0].nombre, 'Ghost in the Shell: Stand Alone Complex');
  assert.equal(r[0].subtitulo, null);
  assert.equal(r[0].idFicha, t.SeriesId); assert.equal(r[0].fondoDe, t.ParentBackdropItemId);
  assert.equal(r[0].logoDe, t.ParentLogoItemId);
  assert.equal(r[0].etiqueta.texto, 'Temporada 2 nueva'); assert.equal(r[0].etiqueta.clase, 'nuevo');
  assert.deepEqual(r[0].reproducir, { modo: 'siguienteCapitulo', id: 'sig1', ticks: 0 });
  assert.equal(r[1].nombre, sr.Name); assert.equal(r[1].idFicha, sr.Id); assert.equal(r[1].fondoDe, sr.Id);
  assert.equal(r[1].etiqueta.texto, 'Novedad'); assert.equal(r[1].reproducir, null);
  assert.ok(!r[1].chips.some((c) => /min|h$/.test(c)));
});

test('quedan: posición al final o pasada da null', () => {
  assert.equal(quedan(100 * 6e8, 100 * 6e8), null); assert.equal(quedan(100 * 6e8, 120 * 6e8), null);
});
test('edad: 0 no es una edad', () => { assert.equal(edad('0'), null); assert.equal(edad('ES-0'), null); });
test('fechas ausentes o inválidas no lanzan', () => {
  assert.equal(llegada(undefined, AHORA), null); assert.equal(llegada('basura', AHORA), null);
  const sinFecha = peli({ DateCreated: undefined }), mala = peli({ DateCreated: 'xx' });
  const r = elegir({ aMedias: [], peliculas: [sinFecha, mala], series: [] }, AJ, AHORA);
  assert.equal(r[0].etiqueta.texto, 'Novedad'); assert.equal(r[1].etiqueta.texto, 'Novedad');
  assert.equal(etiquetaSerie({ nuevos: 1, temporadaNueva: null }, AHORA), 'Capítulo nuevo');
  assert.equal(etiquetaSerie({ nuevos: 3, temporadaNueva: null, fecha: 'xx' }, AHORA), '3 capítulos nuevos');
  const s = serie({ CbNovedad: { nuevos: 1, temporadaNueva: null } });
  assert.equal(elegir({ aMedias: [], peliculas: [], series: [s] }, AJ, AHORA)[0].etiqueta.texto, 'Capítulo nuevo');
});
test('episodio a medias sin T/E: subtítulo es solo el nombre', () => {
  const ep = clon(F.resume[0]); delete ep.ParentIndexNumber; delete ep.IndexNumber;
  assert.equal(elegir({ aMedias: [ep], peliculas: [], series: [] }, AJ, AHORA)[0].subtitulo, 'Ready or Not');
});
test('ítem mínimo (sin Genres, RunTimeTicks ni UserData) no lanza', () => {
  const m = { Id: 'm', Type: 'Movie', Name: 'M', BackdropImageTags: ['x'], ProductionYear: 2020 };
  const r = elegir({ aMedias: [m], peliculas: [{ ...m, Id: 'm2', ProviderIds: { Tmdb: '9' } }], series: [] }, AJ, AHORA);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0].chips, ['2020']); assert.equal(r[0].resto, null); assert.equal(r[0].progreso, 0);
  assert.equal(r[0].sinopsis, ''); assert.equal(r[0].logoDe, null);
});
test('a medias duplicado no gasta el tope de 2', () => {
  const a = medias(), dup = medias({ ProviderIds: a.ProviderIds }), b = medias(), c = medias();
  const r = elegir({ aMedias: [a, dup, b, c], peliculas: [], series: [] }, AJ, AHORA);
  assert.deepEqual(r.map((d) => d.id), [a.Id, b.Id]);
});

test('película nueva ya empezada: continúa desde su posición, sigue con «Llegó …»', () => {
  const p = peli({ UserData: { PlaybackPositionTicks: 7 * 6e8 } });
  const r = elegir({ aMedias: [], peliculas: [p], series: [] }, { ...AJ, IncluirAMedias: false }, AHORA)[0];
  assert.deepEqual(r.reproducir, { modo: 'reanudar', id: p.Id, ticks: 7 * 6e8 });
  assert.equal(r.etiqueta.texto, 'Llegó ayer');
  assert.equal(r.tipo, 'pelicula');
});

test('película nueva sin UserData empieza en 0', () => {
  const p = peli();
  delete p.UserData;
  const r = elegir({ aMedias: [], peliculas: [p], series: [] }, AJ, AHORA)[0];
  assert.deepEqual(r.reproducir, { modo: 'empezar', id: p.Id, ticks: 0 });
});

test('sin zona horaria en Intl: carga sin lanzar y usa el día local', () => {
  const codigo = fs.readFileSync(path.join(__dirname, '../../Jellyfin.Plugin.CloudbitOrbita/Web/seleccion.js'), 'utf8');
  const IntlRoto = { DateTimeFormat: function () { throw new RangeError('sin zona'); } };
  const window = {};
  const vmod = require('node:vm');
  assert.doesNotThrow(() => vmod.runInContext(codigo, vmod.createContext({ window, Intl: IntlRoto, Date, Math, String, Array, isNaN })));
  const L = window.CloudbitOrbitaLib.seleccion;
  assert.equal(L.llegada('2026-12-03T12:00:00Z', '2026-12-04T12:00:00Z'), 'ayer');
  assert.equal(L.llegada('nada', '2026-12-04T12:00:00Z'), null);
});
