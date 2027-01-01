const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const profile = { firstName: 'Ana', currentRole: 'Analista', desiredRole: 'Gestora', email: 'ana@example.com', whatsapp: '' };

function setup({ requestResult = {}, requestError = null, delayed = false } = {}) {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const calls = { request: [], register: [], release: null };
  const client = {
    isEnabled: true,
    setOptIn() {},
    isOptedIn() { return false; },
    clearSession() {},
    requestRegistrationCode(email) {
      calls.request.push(email);
      if (requestError) return Promise.reject(requestError);
      if (delayed) return new Promise((resolve) => { calls.release = () => resolve(requestResult); });
      return Promise.resolve(requestResult);
    },
    registerAccount(email, code, p, save, news) {
      calls.register.push({ email, code, p, save, news });
      return Promise.resolve({ accountId: email, state: { saveProgressConsent: save, newsConsent: news } });
    },
    getLearningState() { return Promise.resolve({ found: false }); },
    saveLearningState() { return Promise.resolve({ saved: true, revision: 1 }); },
  };
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), client, getState: () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }) });
  const panel = mounted.panel;
  panel.querySelector('[data-action="open-register"]').click();
  Object.entries(profile).forEach(([name, value]) => {
    const input = panel.querySelector(`[data-register] [name="${name}"]`);
    input.value = value;
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  return { dom, mounted, panel, calls };
}

test('cadastro apresenta botões separados e cada ação chama somente sua API', async () => {
  const x = setup();
  const request = x.panel.querySelector('[data-action="request-registration-code"]');
  const create = x.panel.querySelector('[data-action="create-registration"]');
  assert.equal(request.textContent, 'Enviar código');
  assert.equal(create.textContent, 'Criar cadastro');
  request.click();
  await tick();
  assert.deepEqual(x.calls.request, [profile.email]);
  assert.deepEqual(x.calls.register, []);
  const code = x.panel.querySelector('[data-register] [name="registrationCode"]');
  code.value = '123456';
  code.dispatchEvent(new x.dom.window.Event('input', { bubbles: true }));
  create.click();
  await tick();
  assert.equal(x.calls.register.length, 1);
  assert.equal(x.calls.register[0].code, '123456');
  x.mounted.destroy(); x.dom.window.close();
});

test('resposta uniforme não afirma que o código foi enviado', async () => {
  const x = setup({ requestResult: { ok: true, status: 'server_side' } });
  x.panel.querySelector('[data-action="request-registration-code"]').click();
  await tick();
  const message = x.panel.querySelector('[data-status]').textContent;
  assert.match(message, /Solicitação processada/);
  assert.doesNotMatch(message, /Código enviado|envio confirmado/i);
  x.mounted.destroy(); x.dom.window.close();
});

test('duplo clique não duplica a solicitação enquanto a API está pendente', async () => {
  const x = setup({ delayed: true });
  const request = x.panel.querySelector('[data-action="request-registration-code"]');
  request.click();
  await tick();
  request.click();
  assert.equal(x.calls.request.length, 1);
  assert.equal(request.disabled, true);
  x.calls.release();
  await tick();
  assert.equal(request.disabled, false);
  x.mounted.destroy(); x.dom.window.close();
});

test('erro de solicitação é exibido e não chama criação', async () => {
  const x = setup({ requestError: new Error('falha de teste') });
  x.panel.querySelector('[data-action="request-registration-code"]').click();
  await tick();
  const status = x.panel.querySelector('[data-status]');
  assert.equal(status.classList.contains('is-error'), true);
  assert.match(status.textContent, /Não foi possível solicitar o código/);
  assert.deepEqual(x.calls.register, []);
  x.mounted.destroy(); x.dom.window.close();
});
