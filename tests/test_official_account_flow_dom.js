const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const profile = { firstName: 'Ana', currentRole: 'Analista', desiredRole: 'Gestora', email: 'ana@example.com', whatsapp: '' };

function clientStub(result, calls, delayed = false) {
  return {
    isEnabled: true,
    setOptIn(value) { calls.optIns.push(value); },
    isOptedIn() { return calls.optIns.at(-1) === true; },
    clearSession() { calls.clear += 1; },
    requestRegistrationCode(email) { calls.registrationRequests.push(email); return Promise.resolve({ sent: true }); },
    registerAccount(email, code, p, save, news) { calls.registrations.push({ email, code, p, save, news }); return Promise.resolve(result); },
    requestEmailCode(email) { calls.loginRequests.push(email); return Promise.resolve({ sent: true }); },
    confirmEmailCode(email, code) { calls.logins.push({ email, code }); return Promise.resolve(result); },
    getContactMaterialsConsent() { return Promise.resolve({ consented: false }); },
    setContactMaterialsConsent() { return Promise.resolve({ saved: true }); },
    consentLearning() { calls.consent += 1; return Promise.resolve(); },
    getLearningState() { calls.load += 1; return delayed ? new Promise((resolve) => { calls.release = resolve; }) : Promise.resolve({ found: false }); },
    saveLearningState() { calls.save += 1; return Promise.resolve({ saved: true, revision: 1 }); },
  };
}

function setup(result, delayed = false) {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const calls = { registrationRequests: [], registrations: [], loginRequests: [], logins: [], optIns: [], clear: 0, consent: 0, load: 0, save: 0, release: null };
  const client = clientStub(result, calls, delayed);
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), client, getState: () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }) });
  return { dom, mounted, client, calls };
}
function fillRegister(panel, save, news) {
  Object.entries(profile).forEach(([name, value]) => { panel.querySelector(`[data-register] [name=${name}]`).value = value; });
  panel.querySelector('[data-register] [name=saveProgress]').checked = save;
  panel.querySelector('[data-register] [name=materialsOptIn]').checked = news;
}

for (const [save, news] of [[false, false], [false, true], [true, false], [true, true]]) {
  test(`cadastro envia os dois consentimentos separadamente (${save}/${news})`, async () => {
    const x = setup({ accountId: 'a', state: { saveProgressConsent: save } });
    const p = x.mounted.panel;
    p.querySelector('[data-action=open-register]').click();
    fillRegister(p, save, news);
    p.querySelector('[data-register]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await tick();
    p.querySelector('[data-register] [name=registrationCode]').value = '123456';
    p.querySelector('[data-register]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await tick(); await tick();
    assert.deepEqual(x.calls.registrations[0], { email: profile.email, code: '123456', p: profile, save, news });
    assert.equal(x.calls.registrationRequests.length, 1);
    assert.equal(x.calls.save > 0, save);
    x.mounted.destroy(); x.dom.window.close();
  });
}

test('estudo é aberto e nenhum endpoint de passe é chamado; login usa OTP separado', async () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'integrada', 'euplus-sync-ui.js'), 'utf8');
  assert.doesNotMatch(source, /requestCourseAccessCode|verifyCourseAccessCode|validateCourseAccess/);
  const x = setup({ accountId: 'a', state: {} });
  const p = x.mounted.panel;
  p.querySelector('[data-action=study]').click();
  p.querySelector('[data-action=open-login]').click();
  p.querySelector('[data-login] [name=email]').value = profile.email;
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  p.querySelector('[data-login] [name=code]').value = '654321';
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  assert.deepEqual(x.calls.loginRequests, [profile.email]);
  assert.deepEqual(x.calls.logins, [{ email: profile.email, code: '654321' }]);
  x.mounted.destroy(); x.dom.window.close();
});

test('false, ausência e estado antigo true não sincronizam, mas sessão permanece até logout', async () => {
  for (const state of [{ saveProgressConsent: false }, {}, { saveProgressConsent: false }]) {
    const x = setup({ accountId: 'a', state });
    const p = x.mounted.panel;
    p.querySelector('[data-action=open-login]').click();
    p.querySelector('[data-login] [name=email]').value = profile.email;
    p.querySelector('[data-login] [name=code]').value = '123456';
    p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
    await tick();
    assert.equal(x.calls.consent, 0);
    p.querySelector('[data-action=logout]').click();
    assert.equal(x.calls.clear, 1);
    x.mounted.destroy(); x.dom.window.close();
  }
});

test('resposta tardia não reativa sessão após logout', async () => {
  const x = setup({ accountId: 'a', state: { saveProgressConsent: true } }, true);
  const p = x.mounted.panel;
  p.querySelector('[data-action=open-login]').click();
  p.querySelector('[data-login] [name=email]').value = profile.email;
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  p.querySelector('[data-login] [name=code]').value = '123456';
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  assert.equal(x.calls.load, 1);
  p.querySelector('[data-action=logout]').click();
  x.calls.release({ found: false });
  await tick();
  assert.equal(p.querySelector('[data-account]').hidden, true);
  assert.equal(p.querySelector('[data-entry]').hidden, false);
  x.mounted.destroy(); x.dom.window.close();
});
