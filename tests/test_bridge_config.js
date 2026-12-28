const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
test('a URL da ponte ativa a rota MultiFront do Apps Script', () => {
  const window = { location: { search: '' } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'euplus-mf-config.js'), 'utf8'), { window, URLSearchParams });
  const bridge = new URL(window.EUPlusMF_BRIDGE_URL);
  assert.equal(bridge.origin, 'https://script.google.com');
  assert.match(bridge.pathname, /\/exec$/);
  assert.equal(bridge.searchParams.get('bridge'), 'mf');
  assert.equal(window.EUPlusMF_SITE_ORIGIN, 'https://trilhas.eumaisempresa.com.br');
  assert.equal(window.EUPlusMF_STAGING_ENABLED, false);
});

test('a ponte só é habilitada pelo parâmetro sintético V18 exato', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'euplus-mf-config.js'), 'utf8');
  for (const [search, expected] of [['?mfSyntheticV18=0', false], ['?mfSyntheticV18=1', true], ['?mfSyntheticV18=1&other=x', true]]) {
    const window = { location: { search } };
    vm.runInNewContext(source, { window, URLSearchParams });
    assert.equal(window.EUPlusMF_STAGING_ENABLED, expected, search);
  }
});
