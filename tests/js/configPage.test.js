'use strict';
// La página de ajustes corre dentro de jellyfin-web, cuyo polyfill de
// componentes rompe con createElement(tag, { is: ... }) («t.toLowerCase is
// not a function»). Pasó en el beta: la lista de bibliotecas salía vacía.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../../Jellyfin.Plugin.CloudbitOrbita/Configuracion/configPage.html'), 'utf8');

test('la página de ajustes no usa createElement con opciones { is }', () => {
  assert.doesNotMatch(html, /createElement\([^)]*,\s*\{/);
});

test('las casillas de biblioteca llevan is="emby-checkbox" en el marcado', () => {
  assert.match(html, /<input is="emby-checkbox" type="checkbox" class="coBiblioteca">/);
});
