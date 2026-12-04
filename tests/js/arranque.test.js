const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CODIGO = fs.readFileSync(path.join(__dirname, '../../Jellyfin.Plugin.CloudbitOrbita/Web/arranque.js'), 'utf8');
const esperar = () => new Promise((r) => setImmediate(r));

function clases(lista = []) {
  const s = new Set(lista);
  return { contains: (c) => s.has(c), add: (c) => s.add(c), remove: (c) => s.delete(c) };
}

// Entorno de navegador mínimo, con carrusel y datos falsos.
function entorno({ apiClient = true, tv = false, ajustes = { Activado: true, Segundos: 9 }, cargar = null } = {}) {
  const oyentes = [];
  const montajes = [];
  let desmontes = 0;
  const head = { hijos: [], appendChild(n) { this.hijos.push(n); } };
  const document = {
    currentScript: { src: 'https://jf.test/base/CloudbitOrbita/orbita.js?v=0.1.0.0' },
    documentElement: { classList: clases(tv ? ['layout-tv'] : []) },
    head,
    addEventListener: (t, f, cap) => oyentes.push({ t, f, cap }),
    getElementById: (id) => head.hijos.find((n) => n.id === id) || null,
    createElement: (t) => ({ tagName: t }),
  };
  const window = {
    document,
    location: { hash: '' },
    CloudbitOrbitaLib: {
      datos: { cargar: cargar || (async (api, aj) => { window.ultimoApi = api; window.ultimosAjustes = aj; return [{ id: 'x', idFicha: 'x' }]; }) },
      carrusel: {
        montar: (cont, d, op) => { montajes.push({ cont, d, op }); },
        desmontar: () => { desmontes++; },
        montado: () => null,
      },
    },
  };
  if (apiClient) {
    window.ApiClient = {
      getUrl: (n, p) => 'https://jf.test/base/' + n + (p ? '?' + new URLSearchParams(p) : ''),
      getJSON: async (url) => (url.endsWith('CloudbitOrbita/ajustes') ? ajustes : null),
      getCurrentUserId: () => 'u1',
      serverId: () => 's1',
    };
  }
  const ctx = vm.createContext({ window, document, setTimeout, clearTimeout, Promise, URLSearchParams });
  vm.runInContext(CODIGO, ctx);
  return { window, document, oyentes, montajes, desmontes: () => desmontes };
}

function vistaInicio() {
  const secciones = {};
  const pestana = { id: 'homeTab' };
  secciones.parentNode = pestana;
  return {
    secciones, pestana,
    vista: {
      id: 'indexPage', classList: clases(['page', 'homePage']),
      querySelector: (s) => (s === '#homeTab .homeSectionsContainer' ? secciones : null),
      contains: () => false,
    },
  };
}

test('define_el_plugin_de_ventana_al_cargar', async () => {
  const { window } = entorno();
  assert.equal(typeof window.CloudbitOrbita, 'function');
  const Clase = await window.CloudbitOrbita();
  const pm = { play() {} }, ar = { showItem() {} };
  const p = new Clase({ playbackManager: pm, appRouter: ar });
  assert.equal(p.name, 'Cloudbit Órbita');
  assert.equal(p.id, 'cloudbitorbita');
  assert.equal(p.type, 'cloudbit');
  assert.equal(p.priority, 0);
  assert.equal(window.CloudbitOrbitaLib.arranque.deps.playbackManager, pm);
  assert.equal(window.CloudbitOrbitaLib.arranque.deps.appRouter, ar);
});

test('escucha_viewshow_al_cargar_en_captura', () => {
  const { oyentes } = entorno();
  assert.equal(oyentes.length, 1);
  assert.equal(oyentes[0].t, 'viewshow');
  assert.equal(oyentes[0].cap, true);
});

test('inicio_monta_antes_de_las_secciones', async () => {
  const env = entorno();
  const { vista, secciones, pestana } = vistaInicio();
  env.oyentes[0].f({ target: vista });
  await esperar(); await esperar(); await esperar();
  assert.equal(env.montajes.length, 1);
  const m = env.montajes[0];
  assert.equal(m.cont, pestana);
  assert.equal(m.op.antesDe, secciones);
  assert.equal(m.op.segundos, 9);
  assert.equal(env.window.ultimoApi.userId, 'u1');
  assert.equal(env.window.ultimosAjustes.Activado, true);
  assert.equal(m.op.imagen('a b', 'Backdrop'), 'https://jf.test/base/Items/a%20b/Images/Backdrop/0?maxWidth=1920&quality=85');
  assert.equal(m.op.imagen('a', 'Logo'), 'https://jf.test/base/Items/a/Images/Logo?maxWidth=600');
  // La hoja de estilos, una vez, junto al script y con su versión.
  assert.equal(env.document.head.hijos.length, 1);
  assert.equal(env.document.head.hijos[0].href, 'https://jf.test/base/CloudbitOrbita/orbita.css?v=0.1.0.0');
});

test('desactivado_no_monta', async () => {
  const env = entorno({ ajustes: { Activado: false } });
  env.oyentes[0].f({ target: vistaInicio().vista });
  await esperar(); await esperar(); await esperar();
  assert.equal(env.montajes.length, 0);
  assert.equal(env.document.head.hijos.length, 0);
});

test('otra_vista_desmonta', () => {
  const env = entorno();
  env.oyentes[0].f({ target: { id: 'itemDetailPage', classList: clases(['page']) } });
  assert.equal(env.desmontes(), 1);
  assert.equal(env.montajes.length, 0);
});

test('modo_tv_no_monta', async () => {
  const env = entorno({ tv: true });
  env.oyentes[0].f({ target: vistaInicio().vista });
  await esperar(); await esperar(); await esperar();
  assert.equal(env.montajes.length, 0);
});

test('sin_apiclient_no_hace_nada', async () => {
  const env = entorno({ apiClient: false });
  assert.doesNotThrow(() => env.oyentes[0].f({ target: vistaInicio().vista }));
  await esperar(); await esperar();
  assert.equal(env.montajes.length, 0);
});

test('reproducir_usa_playbackManager_o_abre_la_ficha', async () => {
  const env = entorno();
  const a = env.window.CloudbitOrbitaLib.arranque;
  const d = { idFicha: 'f1', reproducir: { modo: 'reanudar', id: 'e1', ticks: 42 } };

  // Sin plugin de ventana: abre la ficha por el hash.
  a.reproducir(d);
  assert.equal(env.window.location.hash, '#/details?id=f1&serverId=s1');

  const jugadas = [], fichas = [];
  const Clase = await env.window.CloudbitOrbita();
  new Clase({ playbackManager: { play: (o) => { jugadas.push(o); return Promise.resolve(); } },
    appRouter: { showItem: (id, sid) => fichas.push([id, sid]) } });
  a.reproducir(d);
  assert.equal(jugadas.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(jugadas[0])), { ids: ['e1'], startPositionTicks: 42, serverId: 's1' });
  a.reproducir({ idFicha: 'f2', reproducir: null });
  assert.deepEqual(fichas, [['f2', 's1']]);
});

test('carrera_de_navegacion_no_monta', async () => {
  let resolver;
  const env = entorno({ cargar: () => new Promise((r) => { resolver = r; }) });
  env.oyentes[0].f({ target: vistaInicio().vista });
  await esperar(); await esperar(); await esperar();
  assert.equal(typeof resolver, 'function', 'cargar ya se llamó');
  env.oyentes[0].f({ target: { id: 'itemDetailPage', classList: clases(['page']) } });
  resolver([{ id: 'x', idFicha: 'x' }]);
  await esperar(); await esperar(); await esperar();
  assert.equal(env.montajes.length, 0);
  assert.equal(env.document.head.hijos.length, 0);
});

test('play_rechazado_no_abre_la_ficha_y_showItem_rechazado_cae_al_hash', async () => {
  const env = entorno();
  const a = env.window.CloudbitOrbitaLib.arranque;
  const fichas = [];
  const Clase = await env.window.CloudbitOrbita();
  new Clase({ playbackManager: { play: () => Promise.reject(new Error('x')) },
    appRouter: { showItem: (id) => { fichas.push(id); return Promise.reject(new Error('y')); } } });
  a.reproducir({ idFicha: 'f1', reproducir: { id: 'e1', ticks: 0 } });
  await esperar();
  assert.deepEqual(fichas, []);
  assert.equal(env.window.location.hash, '');
  a.abrirFicha({ idFicha: 'f2' });
  await esperar();
  assert.deepEqual(fichas, ['f2']);
  assert.equal(env.window.location.hash, '#/details?id=f2&serverId=s1');
});
