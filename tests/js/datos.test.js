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
  assert.equal(eps.length, 4);
  assert.deepEqual(r.filter((d) => d.tipo === 'serie').map((d) => d.nombre), ['b', 'c', 'd', 'a']);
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
