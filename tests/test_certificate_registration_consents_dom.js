const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');
const tick = () => new Promise((resolve) => setImmediate(resolve));

function setup({ issue = false, display = false, issueResults = [{ saved: true, certificateConsent: true }], displayResults = [{ saved: true, certificateDisplayConsent: true }] } = {}) {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const calls = { register: [], issue: 0, display: 0 };
  const client = {
    isEnabled: true,
    setOptIn() {},
    isOptedIn() { return false; },
    clearSession() {},
    getSessionToken() { return 'session-token'; },
    requestRegistrationCode() { return Promise.resolve({ sent: true }); },
    registerAccount(email, code, profile, save, news) {
      calls.register.push({ email, code, save, news });
      return Promise.resolve({ accountId: email, sessionToken: 'session-token', state: { saveProgressConsent: save, newsConsent: news } });
    },
    setCertificateConsent() { calls.issue += 1; return Promise.resolve(issueResults[Math.min(calls.issue - 1, issueResults.length - 1)]); },
    setCertificateDisplayConsent() { calls.display += 1; return Promise.resolve(displayResults[Math.min(calls.display - 1, displayResults.length - 1)]); },
    getLearningState() { return Promise.resolve({ found: false }); },
    saveLearningState() { return Promise.resolve({ saved: true, revision: 1 }); },
  };
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), client, getState: () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }) });
  const panel = mounted.panel;
  panel.querySelector('[data-action="open-register"]').click();
  const values = { firstName: 'Ana', currentRole: 'Analista', desiredRole: 'Gestora', email: 'ana@example.com', whatsapp: '', registrationCode: '123456' };
  Object.entries(values).forEach(([name, value]) => { const input = panel.querySelector(`[data-register] [name="${name}"]`); input.value = value; input.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
  panel.querySelector('[data-action="request-registration-code"]').click();
  panel.querySelector('[name="certificateIssueConsent"]').checked = issue;
  panel.querySelector('[name="certificateDisplayConsent"]').checked = display;
  return { dom, panel, mounted, calls };
}

async function register(x) {
  await tick();
  x.panel.querySelector('[data-action="create-registration"]').click();
  await tick(); await tick();
}

test('cadastro mostra quatro escolhas opcionais desmarcadas e recusa não chama certificados', async () => {
  const x = setup();
  x.panel.querySelector('[data-action="open-register"]').click();
  const boxes = [...x.panel.querySelectorAll('[data-register] input[type="checkbox"]')];
  assert.equal(boxes.length, 4);
  assert.deepEqual(boxes.map((box) => box.checked), [false, false, false, false]);
  await register(x);
  assert.equal(x.calls.register.length, 1);
  assert.equal(x.calls.issue, 0);
  assert.equal(x.calls.display, 0);
  x.mounted.destroy(); x.dom.window.close();
});

test('consentimentos marcados chamam emissão e exibição separadamente após cadastro e validam resposta', async () => {
  const x = setup({ issue: true, display: true });
  await register(x);
  assert.equal(x.calls.register.length, 1);
  assert.equal(x.calls.issue, 1);
  assert.equal(x.calls.display, 1);
  assert.match(x.panel.textContent, /Consentimento de emissão confirmado pelo servidor/);
  assert.match(x.panel.textContent, /Consentimento de exibição pública confirmado pelo servidor/);
  x.mounted.destroy(); x.dom.window.close();
});

test('falha de certificado preserva estado parcial e repete somente a chamada falhada', async () => {
  const x = setup({ issue: true, display: true, issueResults: [{ saved: false, certificateConsent: true }, { saved: true, certificateConsent: true }] });
  await register(x);
  assert.equal(x.calls.register.length, 1);
  assert.equal(x.calls.issue, 1);
  assert.equal(x.calls.display, 1);
  assert.equal(x.panel.querySelector('[data-action="retry-certificate-issue"]').hidden, false);
  assert.equal(x.panel.querySelector('[data-action="retry-certificate-display"]').hidden, true);
  x.panel.querySelector('[data-action="retry-certificate-issue"]').click();
  await tick();
  assert.equal(x.calls.register.length, 1);
  assert.equal(x.calls.issue, 2);
  assert.equal(x.calls.display, 1);
  assert.equal(x.panel.querySelector('[data-action="retry-certificate-issue"]').hidden, true);
  x.mounted.destroy(); x.dom.window.close();
});
