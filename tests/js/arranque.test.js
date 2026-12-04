const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const WEB = path.join(__dirname, '../../Jellyfin.Plugin.CloudbitOrbita/Web');
const CODIGO = fs.readFileSync(path.join(WEB, 'arranque.js'), 'utf8');
const VENTANA = fs.readFileSync(path.join(WEB, 'ventana.js'), 'utf8');
const esperar = () => new Promise((r) => setImmediate(r));

function clases(lista = []) {
  const s = new Set(lista);
  return { contains: (c) => s.has(c), add: (c) => s.add(c), remove: (c) => s.delete(c) };
}

// Entorno de navegador mínimo, con carrusel y datos falsos.
function entorno({ apiClient = true, tv = false, ajustes = { Activado: true, Segundos: 9 }, cargar = null,
  conVentana = true, script = 'https://jf.test/base/CloudbitOrbita/orbita.js?v=0.1.0.0', globales = {} } = {}) {
  const oyentes = [];
  const montajes = [];
  let desmontes = 0;
  const head = { hijos: [], appendChild(n) { this.hijos.push(n); } };
  const document = {
    currentScript: script ? { src: script } : null,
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
  const ctx = vm.createContext({ window, document, setTimeout, clearTimeout, Promise, URLSearchParams, ...globales });
  if (conVentana) vm.runInContext(VENTANA, ctx);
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
  assert.equal(window.CloudbitOrbitaLib.deps.playbackManager, pm);
  assert.equal(window.CloudbitOrbitaLib.deps.appRouter, ar);
});

test('ventana_es_es5_y_va_sola', async () => {
  // Nada de sintaxis posterior a ES5: si el resto del paquete no se entiende, esta sí.
  const sinComentarios = VENTANA.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const re of [/=>/, /\bclass\b/, /\basync\b/, /\bawait\b/, /\blet\b/, /\bconst\b/, /`/, /\.\.\./]) {
    assert.ok(!re.test(sinComentarios), 'ventana.js usa ' + re);
  }
  const window = {};
  const ctx = vm.createContext({ window, Promise });
  vm.runInContext(VENTANA, ctx);
  assert.equal(typeof window.CloudbitOrbita, 'function');
  const Clase = await window.CloudbitOrbita();
  const p = new Clase();
  assert.equal(p.id, 'cloudbitorbita');
  assert.deepEqual({ ...window.CloudbitOrbitaLib.deps }, { playbackManager: null, appRouter: null });
});

test('ventana_conserva_la_lib_existente_y_no_lanza_sin_window', () => {
  const window = { CloudbitOrbitaLib: { seleccion: 1 } };
  vm.runInContext(VENTANA, vm.createContext({ window, Promise }));
  assert.equal(window.CloudbitOrbitaLib.seleccion, 1);
  assert.doesNotThrow(() => vm.runInContext(VENTANA, vm.createContext({})));
});

test('arranque_sin_ventana_no_lanza_y_abre_la_ficha', () => {
  const env = entorno({ conVentana: false });
  assert.equal(env.window.CloudbitOrbita, undefined);
  env.window.CloudbitOrbitaLib.arranque.reproducir({ idFicha: 'f1', reproducir: { id: 'e1', ticks: 0 } });
  assert.equal(env.window.location.hash, '#/details?id=f1&serverId=s1');
});

test('css_al_cargar_el_script_una_sola_vez', async () => {
  const env = entorno();
  assert.equal(env.document.head.hijos.length, 1);
  assert.equal(env.document.head.hijos[0].rel, 'stylesheet');
  assert.equal(env.document.head.hijos[0].href, 'https://jf.test/base/CloudbitOrbita/orbita.css?v=0.1.0.0');
  env.oyentes[0].f({ target: vistaInicio().vista });
  await esperar(); await esperar(); await esperar();
  assert.equal(env.montajes.length, 1);
  assert.equal(env.document.head.hijos.length, 1);
});

test('css_sin_url_del_script_se_pone_al_montar_con_apiclient', async () => {
  // Al cargar no hay ni URL del script ni ApiClient (index.html lo carga antes que la web).
  const env = entorno({ script: null, apiClient: false });
  assert.equal(env.document.head.hijos.length, 0);
  env.window.ApiClient = entorno().window.ApiClient;
  env.oyentes[0].f({ target: vistaInicio().vista });
  await esperar(); await esperar(); await esperar();
  assert.equal(env.document.head.hijos.length, 1);
  assert.equal(env.document.head.hijos[0].href, 'https://jf.test/base/CloudbitOrbita/orbita.css');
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
  assert.equal(env.document.head.hijos.length, 1);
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
  assert.equal(env.document.head.hijos.length, 1);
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

// El paquete tal cual lo monta PaqueteWeb (mismo orden y separador).
const ORDEN = ['ventana.js', 'seleccion.js', 'datos.js', 'carrusel.js', 'arranque.js'];
const paquete = (trozos) => trozos.map((t) => '/* x */\n' + t).join('\n;\n') + '\n';

test('paquete_completo_define_todo', () => {
  const env = entorno({ conVentana: false });
  const window = { document: env.document, location: { hash: '' } };
  const ctx = vm.createContext({ window, document: env.document, setTimeout, clearTimeout, Promise, URLSearchParams, Intl, Date, Math });
  vm.runInContext(paquete(ORDEN.map((f) => fs.readFileSync(path.join(WEB, f), 'utf8'))), ctx);
  assert.equal(typeof window.CloudbitOrbita, 'function');
  for (const k of ['seleccion', 'datos', 'carrusel', 'arranque', 'deps']) assert.ok(window.CloudbitOrbitaLib[k], k);
});

test('paquete_con_un_fallo_al_cargar_sigue_teniendo_plugin_de_ventana', async () => {
  const window = {};
  const ctx = vm.createContext({ window, Promise });
  assert.throws(() => vm.runInContext(paquete([VENTANA, 'throw new Error("seleccion rota");', CODIGO]), ctx));
  assert.equal(typeof window.CloudbitOrbita, 'function');
  const Clase = await window.CloudbitOrbita();
  assert.equal(new Clase({}).name, 'Cloudbit Órbita');
});

// La cabecera fija de jellyfin-web y el hueco que deja debajo con el alto medido.
function conCabecera(altoCabecera, altoHueco) {
  const eventos = [];
  const observados = [];
  class RO { constructor(f) { this.f = f; } observe(n) { observados.push({ n, f: this.f }); } disconnect() {} }
  const hueco = { getAttribute: (a) => (a === 'aria-hidden' ? 'true' : null), style: { height: altoHueco + 'px' } };
  const cabecera = { offsetHeight: altoCabecera, nextElementSibling: hueco };
  const env = entorno({ globales: { ResizeObserver: RO, Event: class { constructor(t) { this.type = t; } } } });
  env.document.querySelector = (s) => (s === 'header.MuiAppBar-root' ? cabecera : null);
  env.window.dispatchEvent = (e) => eventos.push(e.type);
  return { env, eventos, observados, cabecera, hueco };
}

test('cabecera_mas_alta_que_su_hueco_pide_volver_a_medir', () => {
  const c = conCabecera(65, 48);
  c.env.oyentes[0].f({ target: { id: 'otra', classList: clases([]) } });
  assert.equal(c.observados.length, 1);
  c.observados[0].f();
  assert.deepEqual(c.eventos, ['resize']);
});

test('cabecera_igual_que_su_hueco_no_hace_nada', () => {
  const c = conCabecera(65, 65);
  c.env.oyentes[0].f({ target: { id: 'otra', classList: clases([]) } });
  c.observados[0].f();
  c.env.oyentes[0].f({ target: { id: 'otra', classList: clases([]) } });
  assert.deepEqual(c.eventos, []);
  assert.equal(c.observados.length, 1);
});
