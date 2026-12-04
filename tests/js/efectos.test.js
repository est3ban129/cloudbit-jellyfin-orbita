'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CODIGO = fs.readFileSync(path.join(__dirname, '../../Jellyfin.Plugin.CloudbitOrbita/Web/efectos.js'), 'utf8');

function entorno({ reducido = false, tv = false } = {}) {
  const hijos = [];
  const oyentes = {};
  const timers = [];
  const body = {
    appendChild(n) { n.parentNode = body; hijos.push(n); },
    removeChild(n) { const i = hijos.indexOf(n); if (i >= 0) hijos.splice(i, 1); n.parentNode = null; },
  };
  const document = {
    body,
    documentElement: { classList: { contains: (c) => tv && c === 'layout-tv' } },
    createElement: (t) => ({ tagName: t, style: {}, setAttribute() {}, addEventListener() {} }),
    addEventListener: (t, f) => { oyentes[t] = f; },
    querySelectorAll: () => [],
    querySelector: () => null,
  };
  const window = {
    document,
    location: { hash: '' },
    matchMedia: (q) => ({ matches: reducido && /reduced-motion/.test(q) }),
    requestAnimationFrame: () => 0,
  };
  const ctx = vm.createContext({ window, document, setTimeout: (f) => { timers.push(f); return timers.length; }, Math });
  vm.runInContext(CODIGO, ctx);
  return { window, document, hijos, oyentes, timers, efectos: window.CloudbitOrbitaLib.efectos };
}

// Un botón falso: closest() responde según los selectores que «es».
function boton(es, { dentroOsd = false, rect = { left: 100, top: 50, width: 40, height: 20 } } = {}) {
  return {
    disabled: false,
    getBoundingClientRect: () => rect,
    closest(sel) {
      if (sel.includes('#videoOsdPage')) return dentroOsd ? {} : null;
      return es ? this : null;
    },
  };
}

test('es4K_solo_con_4K_como_palabra', () => {
  const { efectos } = entorno();
  assert.equal(efectos.es4K('Películas 4K'), true);
  assert.equal(efectos.es4K('4K'), true);
  assert.equal(efectos.es4K('Series 4k HDR'), true);
  assert.equal(efectos.es4K('Películas HD'), false);
  assert.equal(efectos.es4K('Colección 14K'), false);
  assert.equal(efectos.es4K(null), false);
});

test('parentDe_saca_el_id_de_la_biblioteca', () => {
  const { efectos } = entorno();
  assert.equal(efectos.parentDe('#/movies?topParentId=A5588b55&collectionType=movies'), 'a5588b55');
  assert.equal(efectos.parentDe('#/list?type=nextup'), null);
});

test('chispas_nueve_y_se_van_solas', () => {
  const { efectos, hijos, timers } = entorno();
  assert.equal(efectos.chispas(10, 20), 9);
  assert.equal(hijos.length, 9);
  assert.ok(hijos.every((h) => h.className === 'cb-orbita-chispa'));
  assert.match(hijos[0].style.cssText, /left:7px;top:17px;--dx:/);
  timers.forEach((f) => f());
  assert.equal(hijos.length, 0);
});

test('sin_chispas_con_menos_movimiento_o_en_tv', () => {
  assert.equal(entorno({ reducido: true }).efectos.chispas(1, 1), 0);
  assert.equal(entorno({ tv: true }).efectos.chispas(1, 1), 0);
});

test('al_pulsar_un_boton_de_accion_salen_del_puntero', () => {
  const { efectos, hijos } = entorno();
  efectos.alPulsar({ target: boton(true), clientX: 30, clientY: 40 });
  assert.equal(hijos.length, 9);
  assert.match(hijos[0].style.cssText, /left:27px;top:37px;/);
});

test('con_teclado_salen_del_centro_del_boton', () => {
  const { efectos, hijos } = entorno();
  efectos.alPulsar({ target: boton(true), clientX: 0, clientY: 0 });
  assert.match(hijos[0].style.cssText, /left:117px;top:57px;/);
});

test('ni_fuera_de_los_botones_ni_en_el_reproductor', () => {
  const env = entorno();
  env.efectos.alPulsar({ target: boton(false), clientX: 5, clientY: 5 });
  env.efectos.alPulsar({ target: boton(true, { dentroOsd: true }), clientX: 5, clientY: 5 });
  env.efectos.alPulsar({ target: null, clientX: 5, clientY: 5 });
  assert.equal(env.hijos.length, 0);
});

test('escucha_clics_en_captura', () => {
  const { oyentes } = entorno();
  assert.equal(typeof oyentes.click, 'function');
  assert.equal(typeof oyentes.viewshow, 'function');
});
