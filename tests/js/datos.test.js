const test = require('node:test');
const assert = require('node:assert/strict');
const { cargar } = require('../../Jellyfin.Plugin.CloudbitOrbita/Web/datos.js');

const UID = 'u1';
const AJ = { Activado: true, Titulos: 6, Segundos: 7, IncluirAMedias: true, BibliotecasExcluidas: [] };
const AHORA = '2026-12-04T10:00:00Z';
const VISTAS = { Items: [
  { Id: 'vp', Name: 'Pelis', CollectionType: 'movies' },
  { Id: 'vs', Name: 'Series', CollectionType: 'tvshows' },
  { Id: 'vm', Name: 'Música', CollectionType: 'music' }] };

const fondo = { BackdropImageTags: ['x'] };
const peli = (id, fecha) => ({ Id: id, Type: 'Movie', Name: id, DateCreated: fecha, ProviderIds: { Tmdb: id }, ...fondo });
const season = (id, serieId, fecha) => ({ Id: id, Type: 'Season', SeriesId: serieId, SeriesName: serieId, DateCreated: fecha, ...fondo });
const ep = (id, temp, fecha) => ({ Id: id, ParentIndexNumber: temp, DateCreated: fecha });

// api falso: responde por fragmento de ruta; registra las rutas pedidas.
function falso(tabla) {
  const pedidas = [];
  return {
    userId: UID, pedidas,
    get(ruta) {
      pedidas.push(ruta);
      for (const [frag, resp] of tabla) {
        if (ruta.includes(frag)) {
          if (resp instanceof Error) return Promise.reject(resp);
          return Promise.resolve(typeof resp === 'function' ? resp(ruta) : resp);
        }
      }
      return Promise.reject(new Error('sin respuesta: ' + ruta));
    }
  };
}
const base = (extra = []) => [
  ['UserViews', VISTAS],
  ['Items/Resume', { Items: [{ Id: 'm1', Type: 'Movie', Name: 'M1', RunTimeTicks: 6e10, UserData: { PlaybackPositionTicks: 1e10 }, ...fondo }] }],
  ['ParentId=vp', [peli('p1', '2026-12-03T09:00:00Z')]],
  ...extra
];

test('cargar pide Resume solo si IncluirAMedias', async () => {
  const a = falso(base());
  const r1 = await cargar(a, AJ, AHORA);
  assert.ok(a.pedidas.some((x) => x.includes('Items/Resume')));
  assert.ok(r1.some((d) => d.tipo === 'aMedias'));
  const b = falso(base());
  await cargar(b, { ...AJ, IncluirAMedias: false }, AHORA);
  assert.ok(!b.pedidas.some((x) => x.includes('Resume')));
});

test('cargar no pide Latest de una biblioteca excluida', async () => {
  const a = falso(base());
  await cargar(a, { ...AJ, BibliotecasExcluidas: ['vp'] }, AHORA);
  assert.ok(!a.pedidas.some((x) => x.includes('ParentId=vp')));
  assert.ok(a.pedidas.some((x) => x.includes('ParentId=vs')));
  assert.ok(!a.pedidas.some((x) => x.includes('ParentId=vm')));
});

test('cargar con Activado=false devuelve [] sin pedir nada', async () => {
  const a = falso(base());
  assert.deepEqual(await cargar(a, { ...AJ, Activado: false }, AHORA), []);
  assert.equal(a.pedidas.length, 0);
});

test('cargar con una petición rota sigue con las demás', async () => {
  const a = falso([['Items/Resume', new Error('x')], ...base().slice(2), ['UserViews', VISTAS]]);
  const r = await cargar(a, AJ, AHORA);
  assert.deepEqual(r.map((d) => d.id), ['p1']);
});

test('cargar con una get que lanza síncrono no rechaza', async () => {
  const a = { userId: UID, get() { throw new Error('boom'); } };
  assert.deepEqual(await cargar(a, AJ, AHORA), []);
});

test('cargar con todo roto devuelve []', async () => {
  const a = falso([]);
  assert.deepEqual(await cargar(a, AJ, AHORA), []);
});

test('serie usa NextUp para reproducir; lote, temporada nueva y orden', async () => {
  const eps = [ep('e3', 2, '2026-12-03T09:00:00Z'), ep('e2', 2, '2026-12-03T08:00:00Z'), ep('e1', 2, '2026-12-02T09:00:00Z')];
  const a = falso(base([
    ['ParentId=vs&', [season('t2', 'sA', '2026-05-01T00:00:00Z')]],
    ['ParentId=sA', { Items: eps }],
    ['Shows/NextUp', { Items: [{ Id: 'sig', UserData: { PlaybackPositionTicks: 5 } }] }]
  ]));
  const r = await cargar(a, AJ, AHORA);
  const s = r.find((d) => d.tipo === 'serie');
  assert.deepEqual(s.reproducir, { modo: 'siguienteCapitulo', id: 'sig', ticks: 5 });
  assert.equal(s.etiqueta.texto, 'Temporada 2 nueva');
  assert.ok(a.pedidas.some((x) => x.includes('Shows/NextUp') && x.includes('SeriesId=sA') && x.includes('Limit=1')));
});

test('serie: solo parte de la temporada en el lote -> capítulos nuevos', async () => {
  const eps = [ep('e3', 2, '2026-12-03T09:00:00Z'), ep('e2', 2, '2026-12-03T08:00:00Z'), ep('e1', 2, '2026-10-01T09:00:00Z')];
  const a = falso(base([
    ['ParentId=vs&', [season('t2', 'sA', '2026-05-01T00:00:00Z')]],
    ['ParentId=sA', { Items: eps }],
    ['Shows/NextUp', { Items: [] }]
  ]));
  const s = (await cargar(a, AJ, AHORA)).find((d) => d.tipo === 'serie');
  assert.equal(s.etiqueta.texto, '2 capítulos nuevos');
  assert.equal(s.reproducir, null);
});

test('serie: un solo capítulo nuevo y temporada de uno -> Capítulo nuevo ayer', async () => {
  const a = falso(base([
    ['ParentId=vs&', [season('t1', 'sA', '2026-05-01T00:00:00Z')]],
    ['ParentId=sA', { Items: [ep('e1', 1, '2026-12-03T09:00:00Z')] }],
    ['Shows/NextUp', { Items: [] }]
  ]));
  const s = (await cargar(a, AJ, AHORA)).find((d) => d.tipo === 'serie');
  assert.equal(s.etiqueta.texto, 'Capítulo nuevo ayer');
});

test('si fallan los episodios: sin CbNovedad (Novedad) y NextUp sigue; si falla NextUp, reproducir null', async () => {
  const a = falso(base([
    ['ParentId=vs&', [season('t1', 'sA', '2026-12-01T00:00:00Z')]],
    ['ParentId=sA', new Error('x')],
    ['Shows/NextUp', { Items: [{ Id: 'sig' }] }]
  ]));
  let s = (await cargar(a, AJ, AHORA)).find((d) => d.tipo === 'serie');
  assert.equal(s.etiqueta.texto, 'Novedad');
  assert.deepEqual(s.reproducir, { modo: 'siguienteCapitulo', id: 'sig', ticks: 0 });
  const b = falso(base([
    ['ParentId=vs&', [season('t1', 'sA', '2026-12-01T00:00:00Z')]],
    ['ParentId=sA', { Items: [ep('e1', 1, '2026-12-03T09:00:00Z')] }],
    ['Shows/NextUp', new Error('x')]
  ]));
  s = (await cargar(b, AJ, AHORA)).find((d) => d.tipo === 'serie');
  assert.equal(s.reproducir, null);
  assert.equal(s.etiqueta.texto, 'Capítulo nuevo ayer');
});

test('solo 4 series candidatas, únicas por SeriesId, ordenadas por fecha del capítulo', async () => {
  const lat = ['a', 'b', 'a', 'c', 'd', 'e', 'f'].map((s, i) => season('t' + i, s, '2026-01-01T00:00:00Z'));
  const fechas = { a: '2026-11-01', b: '2026-12-03', c: '2026-11-20', d: '2026-11-10' };
  const a = falso(base([
    ['ParentId=vs&', lat],
    ['Shows/NextUp', { Items: [] }],
    ['Items?userId', (ruta) => {
      const id = /ParentId=(\w+)&Recursive/.exec(ruta)[1];
      return { Items: [ep('e' + id, 1, fechas[id] + 'T09:00:00Z')] };
    }]
  ]));
  const r = await cargar(a, { ...AJ, Titulos: 10, IncluirAMedias: false }, AHORA);
  const eps = a.pedidas.filter((x) => x.includes('IncludeItemTypes=Episode') && x.includes('Recursive=true'));
  // Se enriquecen las 6 únicas (tope 8) y se quedan las 4 con el capítulo más nuevo.
  assert.equal(eps.length, 6);
  assert.deepEqual(r.filter((d) => d.tipo === 'serie').map((d) => d.nombre), ['b', 'c', 'd', 'a']);
});

test('series de todas las bibliotecas: la más nueva de la segunda entra aunque la primera tenga 9', async () => {
  const vistas = { Items: [
    { Id: 'vp', CollectionType: 'movies' },
    { Id: 'vk', Name: 'Infantil - Series', CollectionType: 'tvshows' },
    { Id: 'vs', Name: 'Series de TV', CollectionType: 'tvshows' }] };
  const infantil = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => season('tk' + i, 'k' + i, '2026-01-01T00:00:00Z'));
  // k1 el más nuevo de Infantil (día 20), k9 el más viejo (día 12); n1 (Series de TV) el 3 de diciembre.
  const fechas = { n1: '2026-12-03' };
  for (let i = 1; i <= 9; i++) fechas['k' + i] = '2026-11-' + String(21 - i).padStart(2, '0');
  const a = falso([
    ['UserViews', vistas],
    ['Items/Resume', { Items: [] }],
    ['ParentId=vp', []],
    ['ParentId=vk&', infantil],
    ['ParentId=vs&', [season('tn1', 'n1', '2026-01-01T00:00:00Z')]],
    ['Shows/NextUp', { Items: [] }],
    ['Recursive=true', (ruta) => {
      const id = /ParentId=(\w+)&Recursive/.exec(ruta)[1];
      return { Items: [ep('e' + id, 1, fechas[id] + 'T09:00:00Z')] };
    }]
  ]);
  const r = await cargar(a, { ...AJ, Titulos: 10, IncluirAMedias: false }, AHORA);
  const eps = a.pedidas.filter((x) => x.includes('IncludeItemTypes=Episode') && x.includes('Recursive=true'));
  assert.equal(eps.length, 8);
  assert.deepEqual(r.filter((d) => d.tipo === 'serie').map((d) => d.nombre), ['n1', 'k1', 'k2', 'k3']);
  // NextUp y la ficha de la serie, solo para las 4 que se quedan: 8 + 4×2 = 16 peticiones.
  const nextUp = a.pedidas.filter((x) => x.includes('Shows/NextUp')).map((x) => /SeriesId=(\w+)/.exec(x)[1]);
  const fichas = a.pedidas.filter((x) => /^Items\/\w+\?/.test(x) && !x.startsWith('Items/Latest'))
    .map((x) => /^Items\/(\w+)\?/.exec(x)[1]);
  assert.deepEqual(nextUp.sort(), ['k1', 'k2', 'k3', 'n1']);
  assert.deepEqual(fichas.sort(), ['k1', 'k2', 'k3', 'n1']);
});

test('series: candidatas intercaladas por posición en cada biblioteca antes de cortar a 8', async () => {
  const vistas = { Items: [
    { Id: 'va', CollectionType: 'tvshows' },
    { Id: 'vb', CollectionType: 'tvshows' }] };
  const lat = (pref) => [1, 2, 3, 4, 5, 6].map((i) => season('t' + pref + i, pref + i, '2026-01-01T00:00:00Z'));
  const a = falso([
    ['UserViews', vistas],
    ['Items/Resume', { Items: [] }],
    ['ParentId=va&', lat('a')],
    ['ParentId=vb&', lat('b')],
    ['Shows/NextUp', { Items: [] }],
    ['Recursive=true', { Items: [] }]
  ]);
  await cargar(a, { ...AJ, IncluirAMedias: false }, AHORA);
  const pedidas = a.pedidas.filter((x) => x.includes('Recursive=true'))
    .map((x) => /ParentId=(\w+)&Recursive/.exec(x)[1]);
  assert.deepEqual(pedidas, ['a1', 'b1', 'a2', 'b2', 'a3', 'b3', 'a4', 'b4']);
});

test('serie: completa géneros, edad, sinopsis y año con la ficha de la serie', async () => {
  const a = falso(base([
    ['ParentId=vs&', [season('t2', 'sA', '2026-05-01T00:00:00Z')]],
    ['ParentId=sA', { Items: [ep('e1', 2, '2026-12-03T09:00:00Z')] }],
    ['Shows/NextUp', { Items: [] }],
    ['Items/sA?', { Id: 'sA', Type: 'Series', Genres: ['Drama', 'Crimen'], OfficialRating: 'ES-16',
      Overview: 'Sinopsis de la serie', ProductionYear: 2020 }]
  ]));
  const s = (await cargar(a, AJ, AHORA)).find((d) => d.tipo === 'serie');
  assert.ok(a.pedidas.some((x) => x.startsWith('Items/sA?') && x.includes('userId=u1')));
  assert.deepEqual(s.chips, ['2020', 'Drama · Crimen', '16+']);
  assert.equal(s.sinopsis, 'Sinopsis de la serie');
});

test('serie: la ficha de la serie no pisa lo que ya trae el ítem', async () => {
  const t = { ...season('t2', 'sA', '2026-05-01T00:00:00Z'), Overview: 'Propia', ProductionYear: 2024, Genres: ['Comedia'] };
  const a = falso(base([
    ['ParentId=vs&', [t]],
    ['ParentId=sA', { Items: [ep('e1', 2, '2026-12-03T09:00:00Z')] }],
    ['Shows/NextUp', { Items: [] }],
    ['Items/sA?', { Id: 'sA', Genres: ['Drama'], OfficialRating: 'ES-12', Overview: 'De la serie', ProductionYear: 2020 }]
  ]));
  const s = (await cargar(a, AJ, AHORA)).find((d) => d.tipo === 'serie');
  assert.deepEqual(s.chips, ['2024', 'Comedia', '12+']);
  assert.equal(s.sinopsis, 'Propia');
});

test('serie: si falla la ficha de la serie se queda con lo que hay', async () => {
  const t = { ...season('t2', 'sA', '2026-05-01T00:00:00Z'), ProductionYear: 2024 };
  const a = falso(base([
    ['ParentId=vs&', [t]],
    ['ParentId=sA', { Items: [ep('e1', 2, '2026-12-03T09:00:00Z')] }],
    ['Shows/NextUp', { Items: [{ Id: 'sig' }] }],
    ['Items/sA?', new Error('x')]
  ]));
  const s = (await cargar(a, AJ, AHORA)).find((d) => d.tipo === 'serie');
  assert.deepEqual(s.chips, ['2024']);
  assert.equal(s.sinopsis, '');
  assert.equal(s.etiqueta.texto, 'Capítulo nuevo ayer');
  assert.deepEqual(s.reproducir, { modo: 'siguienteCapitulo', id: 'sig', ticks: 0 });
});

test('películas de varias bibliotecas ordenadas por DateCreated descendente', async () => {
  const vistas = { Items: [{ Id: 'v1', CollectionType: 'movies' }, { Id: 'v2', CollectionType: 'movies' }] };
  const a = falso([
    ['UserViews', vistas],
    ['Items/Resume', { Items: [] }],
    ['ParentId=v1', [peli('x', '2026-11-01T00:00:00Z')]],
    ['ParentId=v2', [peli('y', '2026-12-01T00:00:00Z')]]
  ]);
  const r = await cargar(a, AJ, AHORA);
  assert.deepEqual(r.map((d) => d.id), ['y', 'x']);
});
