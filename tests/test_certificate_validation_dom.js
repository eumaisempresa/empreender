const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const NEW_SERIAL = 'EU-' + 'A'.repeat(24);

function load(response, serial = NEW_SERIAL) {
  const calls = [];
  const dom = new JSDOM(fs.readFileSync(path.join(ROOT, 'validar-certificado.html'), 'utf8'), { url: 'https://trilhas.example/validar-certificado.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.EUPlusMF_BRIDGE_URL = 'https://bridge.example/exec';
  dom.window.EUPlusMF_BRIDGE_ORIGIN = 'https://bridge.example';
  dom.window.EUPlusCourseClient = { createTransport: () => ({ enabled: true, request: async (method, payload) => { calls.push({ method, payload }); return typeof response === 'function' ? response(method, payload) : response; } }) };
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'validacao/validar-certificado.js'), 'utf8'));
  dom.window.document.getElementById('serial').value = serial;
  dom.window.document.getElementById('validation-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  return { dom, calls };
}
function valid() { return { valid: true, firstName: 'Ana', date: '2026-12-22' }; }
function tick() { return new Promise((resolve) => setImmediate(resolve)); }
function resultText(dom) { return dom.window.document.getElementById('validation-result').textContent; }

for (const [name, serial] of [['formato canônico atual', NEW_SERIAL], ['formato legado', 'EU-TESTE-' + 'B'.repeat(32)], ['formato legado adicional', 'LEGACY-2026-ABC']]) {
  test(`aceita ${name} sem exigir eco ou máscara`, async () => {
    const { dom, calls } = load(valid, serial); await tick();
    try {
      assert.equal(dom.window.document.getElementById('validation-result').hidden, false);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].method, 'mfValidateCourseCertificate');
      assert.equal(calls[0].payload.serial, serial);
      assert.deepEqual(Object.keys(calls[0].payload), ['serial']);
      assert.match(resultText(dom), /Ana/);
      assert.match(resultText(dom), /2026-12-22/);
      assert.doesNotMatch(resultText(dom), /verificationCode|serial|Curso|Status|máscara|EU-/i);
    } finally { dom.window.close(); }
  });
}

test('aceita o mesmo resultado dentro de wrapper de uma camada', async () => {
  const { dom } = load(() => ({ ok: true, result: valid() })); await tick();
  try { assert.equal(dom.window.document.getElementById('validation-result').hidden, false); } finally { dom.window.close(); }
});

for (const [name, response] of [
  ['valid falso, sem consentimento aprovado', { valid: false, firstName: 'Ana', date: '2026-12-22' }],
  ['resposta ausente', null],
  ['nome ausente', { valid: true, date: '2026-12-22' }],
  ['data ausente', { valid: true, firstName: 'Ana' }],
  ['resposta legada com serial e máscara', { valid: true, verificationCode: NEW_SERIAL, printedName: 'S*** A***', course: 'C', date: '2026-12-22', status: 'active' }],
  ['campo extra não pertence ao contrato', { ...valid(), serial: NEW_SERIAL }],
  ['nome integral não aprovado como firstName', { ...valid(), firstName: 'Nome Integral Privado' }],
  ['XSS no primeiro nome', { ...valid(), firstName: '<img src=x onerror=alert(1)>' }],
  ['data em formato não canônico', { ...valid(), date: '22/12/2026' }],
  ['data inexistente', { ...valid(), date: '2026-02-30' }]
]) test(`falha fechada para ${name}`, async () => {
  const { dom } = load(response); await tick();
  try {
    assert.equal(dom.window.document.getElementById('validation-result').hidden, true);
    assert.equal(dom.window.document.getElementById('validation-result').querySelectorAll('script,img,b').length, 0);
    assert.match(dom.window.document.getElementById('validation-status').textContent, /Nenhum registro público aprovado/);
  } finally { dom.window.close(); }
});

test('não exige nome completo: primeiro nome simples é suficiente', async () => {
  const { dom } = load({ valid: true, firstName: 'Lúcia', date: '2026-01-01' }); await tick();
  try { assert.match(resultText(dom), /Lúcia/); } finally { dom.window.close(); }
});

test('formato inválido não consulta nem exibe resultado', async () => {
  const { dom, calls } = load(valid(), 'EU-INVALIDO'); await tick();
  try { assert.equal(calls.length, 0); assert.equal(dom.window.document.getElementById('validation-result').hidden, true); assert.match(dom.window.document.getElementById('validation-status').textContent, /formato/); } finally { dom.window.close(); }
});

for (const [name, serial] of [['11 caracteres', 'A'.repeat(11)], ['81 caracteres', 'A'.repeat(81)]]) {
  test(`rejeita serial com ${name} antes da consulta`, async () => {
    const { dom, calls } = load(valid(), serial); await tick();
    try { assert.equal(calls.length, 0); assert.equal(dom.window.document.getElementById('validation-result').hidden, true); } finally { dom.window.close(); }
  });
}

test('não exibe mensagem de erro do backend', async () => {
  const { dom } = load(() => { throw new Error('Nome Integral Privado: conteúdo não aprovado'); }); await tick();
  try { assert.doesNotMatch(dom.window.document.body.textContent, /Nome Integral Privado|conteúdo não aprovado/); assert.match(dom.window.document.body.textContent, /Não foi possível consultar agora/); } finally { dom.window.close(); }
});
