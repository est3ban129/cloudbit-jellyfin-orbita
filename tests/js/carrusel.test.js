const test = require('node:test');
const assert = require('node:assert/strict');
const carrusel = require('../../Jellyfin.Plugin.CloudbitOrbita/Web/carrusel.js');

// ---- DOM mínimo hecho a mano (sin jsdom) ----------------------------------
// Solo lo que carrusel.js usa. innerHTML lanza: el carrusel no debe usarlo nunca.

class Clases {
  constructor() { this.s = new Set(); }
  add(...c) { c.forEach((x) => this.s.add(x)); }
  remove(...c) { c.forEach((x) => this.s.delete(x)); }
  contains(c) { return this.s.has(c); }
  toggle(c, f) { const on = f === undefined ? !this.s.has(c) : !!f; if (on) this.s.add(c); else this.s.delete(c); return on; }
}

class Nodo {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
    this.children = [];
    this.parentNode = null;
    this.attrs = {};
    this.oyentes = {};
    this.opciones = {};
    this.classList = new Clases();
    this.propsEstilo = {};
    const props = this.propsEstilo;
    this.style = { setProperty(k, v) { props[k] = v; } };
    this._texto = '';
    doc.creados.push(this);
  }
  get className() { return [...this.classList.s].join(' '); }
  set className(v) { this.classList = new Clases(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); }
  get textContent() { return this._texto + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this._texto = String(v); }
  set innerHTML(_v) { throw new Error('innerHTML prohibido'); }
  get innerHTML() { throw new Error('innerHTML prohibido'); }
  get offsetWidth() { return 0; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.children.push(n); return n; }
  insertBefore(n, ref) {
    if (!ref) return this.appendChild(n);
    if (n.parentNode) n.parentNode.removeChild(n);
    const i = this.children.indexOf(ref);
    if (i < 0) throw new Error('ref no es hijo');
    n.parentNode = this; this.children.splice(i, 0, n); return n;
  }
  removeChild(n) { const i = this.children.indexOf(n); if (i >= 0) this.children.splice(i, 1); n.parentNode = null; return n; }
  replaceChild(nuevo, viejo) { this.insertBefore(nuevo, viejo); this.removeChild(viejo); return viejo; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, f, op) { (this.oyentes[t] = this.oyentes[t] || []).push(f); (this.opciones[t] = this.opciones[t] || []).push(op); }
  removeEventListener(t, f) { this.oyentes[t] = (this.oyentes[t] || []).filter((x) => x !== f); }
  emitir(t, ev = {}) {
    const e = { type: t, target: this, preventDefault() { this.prevenido = true; }, stopPropagation() {}, ...ev };
    let n = this;
    while (n) { (n.oyentes[t] || []).slice().forEach((f) => f(e)); n = n.parentNode; }
    return e;
  }
  todos() { return this.children.flatMap((c) => [c, ...c.todos()]); }
  porClase(c) { return this.todos().filter((n) => n.classList.contains(c)); }
}

function documento() {
  const doc = { creados: [], hidden: false, oyentes: {} };
  doc.createElement = (t) => new Nodo(t, doc);
  doc.createElementNS = (_ns, t) => new Nodo(t, doc);
  doc.addEventListener = (t, f) => { (doc.oyentes[t] = doc.oyentes[t] || []).push(f); };
  doc.removeEventListener = (t, f) => { doc.oyentes[t] = (doc.oyentes[t] || []).filter((x) => x !== f); };
  doc.body = new Nodo('body', doc);
  return doc;
}

function reloj() {
  let sig = 1;
  const activos = new Map();
  return {
    activos,
    setTimeout(fn, ms) { const id = sig++; activos.set(id, { fn, ms }); return id; },
    clearTimeout(id) { activos.delete(id); },
    // Ejecuta el único temporizador pendiente.
    disparar() {
      assert.equal(activos.size, 1, 'debería haber un temporizador');
      const [id, t] = [...activos][0];
      activos.delete(id);
      t.fn();
    },
  };
}

const D = (o) => ({
  id: 'i', idFicha: 'f', tipo: 'pelicula', nombre: 'Nombre', logoDe: 'l', fondoDe: 'b',
  chips: ['2026', 'Acción'], etiqueta: { texto: 'Llegó ayer', clase: 'nuevo' },
  progreso: null, resto: null, sinopsis: 'Sinopsis', subtitulo: null,
  reproducir: { modo: 'empezar', id: 'i', ticks: 0 }, ...o,
});

const TRES = [
  D({ id: 'a', idFicha: 'a', nombre: 'A', tipo: 'aMedias', etiqueta: { texto: 'Sigue donde lo dejaste', clase: 'marca' },
    progreso: 40, resto: 'Quedan 1 h 34 min', reproducir: { modo: 'reanudar', id: 'a', ticks: 5 } }),
  D({ id: 'b', idFicha: 'b', nombre: 'B' }),
  D({ id: 'c', idFicha: 'c', nombre: 'C', reproducir: null }),
];

function preparar(diapos = TRES, extra = {}) {
  const doc = documento();
  const r = reloj();
  const cont = doc.createElement('div');
  doc.body.appendChild(cont);
  const llamadas = { reproducir: [], ficha: [] };
  const raiz = carrusel.montar(cont, diapos, {
    segundos: 7, documento: doc, reloj: r, reducido: false,
    reproducir: (d) => llamadas.reproducir.push(d),
    abrirFicha: (d) => llamadas.ficha.push(d),
    imagen: (id, tipo) => 'Items/' + id + '/' + tipo,
    ...extra,
  });
  return { doc, r, cont, raiz, llamadas };
}

const activa = (raiz) => raiz.porClase('cb-orbita__diapo').findIndex((n) => n.classList.contains('cb-orbita__diapo--on'));

test.afterEach(() => carrusel.desmontar());

test('montar_dos_veces_deja_uno', () => {
  const { doc, r, cont } = preparar();
  carrusel.montar(cont, TRES, { segundos: 7, documento: doc, reloj: r, reducido: false });
  assert.equal(cont.porClase('cb-orbita').length, 1);
  assert.equal(r.activos.size, 1);
});

test('desmontar_para_el_temporizador', () => {
  const { doc, r, cont } = preparar();
  carrusel.desmontar();
  assert.equal(r.activos.size, 0);
  assert.equal(cont.porClase('cb-orbita').length, 0);
  assert.equal((doc.oyentes.visibilitychange || []).length, 0);
  assert.equal(carrusel.montado(), null);
});

test('sin_logo_usa_nombre', () => {
  const { raiz } = preparar([D({ logoDe: null, nombre: 'La Odisea' })]);
  assert.equal(raiz.porClase('cb-orbita__logo').length, 0);
  const t = raiz.porClase('cb-orbita__titulo');
  assert.equal(t.length, 1);
  assert.equal(t[0].textContent, 'La Odisea');
});

test('logo_que_falla_pasa_a_nombre', () => {
  const { raiz } = preparar([D({ nombre: 'Clayface' })]);
  const logo = raiz.porClase('cb-orbita__logo')[0];
  assert.equal(logo.getAttribute('alt'), 'Clayface');
  assert.equal(logo.getAttribute('src'), 'Items/l/Logo');
  logo.emitir('error');
  assert.equal(raiz.porClase('cb-orbita__logo').length, 0);
  assert.equal(raiz.porClase('cb-orbita__titulo')[0].textContent, 'Clayface');
});

test('texto_de_la_api_no_se_interpreta_como_html', () => {
  const malo = '<img src=x onerror="alert(1)">';
  const { doc, raiz } = preparar([D({ sinopsis: malo, nombre: malo, logoDe: null, chips: [malo], subtitulo: malo })]);
  assert.equal(raiz.porClase('cb-orbita__sinopsis')[0].textContent, malo);
  assert.equal(raiz.porClase('cb-orbita__titulo')[0].textContent, malo);
  assert.equal(raiz.porClase('cb-orbita__subtitulo')[0].textContent, malo);
  assert.ok(raiz.porClase('cb-orbita__chip').some((c) => c.textContent === malo));
  // La única imagen es el fondo: nada del texto se convirtió en etiqueta.
  assert.deepEqual(doc.creados.filter((n) => n.tagName === 'IMG').map((n) => n.className), ['cb-orbita__fondo']);
});

test('estructura_accesible', () => {
  const { raiz } = preparar();
  assert.equal(raiz.getAttribute('role'), 'region');
  assert.equal(raiz.getAttribute('aria-roledescription'), 'carrusel');
  assert.ok(raiz.getAttribute('aria-label'));
  const rayas = raiz.porClase('cb-orbita__raya');
  assert.equal(rayas.length, 3);
  assert.ok(rayas.every((b) => b.tagName === 'BUTTON'));
  assert.equal(rayas[1].getAttribute('aria-label'), 'Ir al título 2');
  assert.equal(rayas[0].getAttribute('aria-current'), 'true');
  const diapos = raiz.porClase('cb-orbita__diapo');
  assert.equal(diapos[0].hasAttribute('aria-hidden'), false);
  assert.equal(diapos[0].hasAttribute('inert'), false);
  assert.equal(diapos[1].getAttribute('aria-hidden'), 'true');
  assert.ok(diapos[1].hasAttribute('inert'));
});

test('avanza_solo_y_vuelve_al_principio', () => {
  const { r, raiz } = preparar();
  assert.equal(r.activos.size, 1);
  assert.equal([...r.activos.values()][0].ms, 7000);
  r.disparar(); assert.equal(activa(raiz), 1);
  r.disparar(); assert.equal(activa(raiz), 2);
  r.disparar(); assert.equal(activa(raiz), 0);
  assert.equal(raiz.porClase('cb-orbita__raya')[0].getAttribute('aria-current'), 'true');
  assert.equal(raiz.porClase('cb-orbita__raya')[2].hasAttribute('aria-current'), false);
  assert.equal(raiz.propsEstilo['--cb-orbita-t'], '7000ms');
});

test('pausa_con_el_raton_y_con_el_foco', () => {
  const { r, raiz } = preparar();
  raiz.emitir('mouseenter');
  assert.equal(r.activos.size, 0);
  assert.ok(raiz.classList.contains('cb-orbita--pausa'));
  raiz.emitir('mouseleave');
  assert.equal(r.activos.size, 1);
  const boton = raiz.porClase('cb-orbita__raya')[1];
  boton.emitir('focusin');
  assert.equal(r.activos.size, 0);
  boton.emitir('focusout', { relatedTarget: null });
  assert.equal(r.activos.size, 1);
});

test('flechas_y_rayas', () => {
  const { raiz } = preparar();
  const e = raiz.emitir('keydown', { key: 'ArrowRight' });
  assert.equal(activa(raiz), 1);
  assert.ok(e.prevenido);
  raiz.emitir('keydown', { key: 'ArrowLeft' });
  raiz.emitir('keydown', { key: 'ArrowLeft' });
  assert.equal(activa(raiz), 2);
  raiz.porClase('cb-orbita__raya')[1].emitir('click');
  assert.equal(activa(raiz), 1);
});

test('deslizar_40px', () => {
  const { raiz } = preparar();
  raiz.emitir('touchstart', { touches: [{ clientX: 200, clientY: 10 }] });
  raiz.emitir('touchend', { changedTouches: [{ clientX: 170, clientY: 10 }] });
  assert.equal(activa(raiz), 0, '30 px no basta');
  raiz.emitir('touchstart', { touches: [{ clientX: 200, clientY: 10 }] });
  raiz.emitir('touchend', { changedTouches: [{ clientX: 150, clientY: 10 }] });
  assert.equal(activa(raiz), 1);
  raiz.emitir('touchstart', { touches: [{ clientX: 100, clientY: 10 }] });
  raiz.emitir('touchend', { changedTouches: [{ clientX: 160, clientY: 10 }] });
  assert.equal(activa(raiz), 0);
});

test('escuchas_tactiles_pasivas', () => {
  const { raiz } = preparar();
  assert.deepEqual(raiz.opciones.touchstart, [{ passive: true }]);
  assert.deepEqual(raiz.opciones.touchend, [{ passive: true }]);
});

test('pagina_oculta_no_avanza', () => {
  const { doc, r, raiz } = preparar();
  doc.hidden = true;
  r.disparar();
  assert.equal(activa(raiz), 0);
  assert.equal(r.activos.size, 1);
});

test('movimiento_reducido_sin_paso_automatico', () => {
  const { r, raiz } = preparar(TRES, { reducido: true });
  assert.equal(r.activos.size, 0);
  assert.ok(raiz.classList.contains('cb-orbita--quieto'));
});

test('una_sola_diapositiva_sin_rayas_ni_temporizador', () => {
  const { r, raiz } = preparar([D({})]);
  assert.equal(r.activos.size, 0);
  assert.equal(raiz.porClase('cb-orbita__raya').length, 0);
});

test('botones_y_textos', () => {
  const { raiz, llamadas } = preparar();
  const pri = raiz.porClase('cb-orbita__btn--pri');
  assert.deepEqual(pri.map((b) => b.textContent), ['Continuar', 'Reproducir', 'Reproducir']);
  assert.ok(raiz.porClase('cb-orbita__btn--sec').every((b) => b.textContent === 'Ficha'));
  pri[0].emitir('click');
  assert.equal(llamadas.reproducir[0].id, 'a');
  raiz.porClase('cb-orbita__btn--sec')[1].emitir('click');
  assert.equal(llamadas.ficha[0].idFicha, 'b');
  // Progreso y «Quedan …» solo en la que va a medias.
  assert.equal(raiz.porClase('cb-orbita__progreso').length, 1);
  assert.equal(raiz.porClase('cb-orbita__resto')[0].textContent, 'Quedan 1 h 34 min');
  assert.equal(raiz.porClase('cb-orbita__chip--marca')[0].textContent, 'Sigue donde lo dejaste');
  assert.equal(raiz.porClase('cb-orbita__chip--nuevo').length, 2);
});

test('pelicula_nueva_ya_empezada_dice_continuar_y_mantiene_llego', () => {
  const { raiz } = preparar([
    D({ id: 'p', idFicha: 'p', tipo: 'pelicula', etiqueta: { texto: 'Llegó ayer', clase: 'nuevo' },
      reproducir: { modo: 'reanudar', id: 'p', ticks: 9 } }),
    D({ id: 'q', idFicha: 'q', tipo: 'pelicula', reproducir: { modo: 'empezar', id: 'q', ticks: 0 } }),
  ]);
  const pri = raiz.porClase('cb-orbita__btn--pri');
  assert.deepEqual(pri.map((b) => b.textContent), ['Continuar', 'Reproducir']);
  assert.equal(raiz.porClase('cb-orbita__chip--nuevo')[0].textContent, 'Llegó ayer');
});

test('fondo_con_la_url_de_imagen', () => {
  const { raiz } = preparar([D({ fondoDe: 'zz' })]);
  assert.equal(raiz.porClase('cb-orbita__fondo')[0].getAttribute('src'), 'Items/zz/Backdrop');
  assert.equal(raiz.porClase('cb-orbita__fondo')[0].getAttribute('alt'), '');
});

test('vacio_no_inserta_nada', () => {
  const doc = documento();
  const cont = doc.createElement('div');
  const r = reloj();
  assert.equal(carrusel.montar(cont, [], { documento: doc, reloj: r }), null);
  assert.equal(carrusel.montar(cont, null, { documento: doc, reloj: r }), null);
  assert.equal(cont.children.length, 0);
  assert.equal(r.activos.size, 0);
});

test('se_inserta_antes_de_la_referencia', () => {
  const doc = documento();
  const cont = doc.createElement('div');
  const secciones = doc.createElement('div');
  cont.appendChild(secciones);
  const raiz = carrusel.montar(cont, TRES, { documento: doc, reloj: reloj(), antesDe: secciones, reducido: true });
  assert.equal(cont.children[0], raiz);
  assert.equal(cont.children[1], secciones);
  assert.equal(carrusel.montado(), raiz);
});

test('un_fallo_al_construir_no_deja_nada', () => {
  const doc = documento();
  const cont = doc.createElement('div');
  const r = reloj();
  const raro = D({});
  Object.defineProperty(raro, 'chips', { get() { throw new Error('boom'); } });
  assert.equal(carrusel.montar(cont, [raro], { documento: doc, reloj: r }), null);
  assert.equal(cont.children.length, 0);
  assert.equal(r.activos.size, 0);
});
