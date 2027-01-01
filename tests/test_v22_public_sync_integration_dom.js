const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');
const { createClient } = require('../integrada/euplus-course-client.js');

const tick = () => new Promise((resolve) => setImmediate(resolve));
const profile = { firstName: 'Ana', currentRole: 'Analista', desiredRole: 'Gestora', email: 'ana@example.com', whatsapp: '' };
const empty = () => ({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} });

function accountClient(state, calls, remote = { found: false }) {
  let account = { email: profile.email, emailVerified: true, saveProgressConsent: state.saveProgressConsent === true, newsConsent: state.newsConsent === true };
  return {
    isEnabled: true,
    setOptIn(value) { calls.optIns.push(value); },
    isOptedIn() { return calls.optIns.at(-1) === true; },
    clearSession() { calls.clear += 1; },
    getAccountState() { return account; },
    requestRegistrationCode(email) { calls.registration.push(email); return Promise.resolve({ sent: true }); },
    registerAccount(email, code, p, save, news) { calls.register.push({ email, code, p, save, news }); account = { ...account, saveProgressConsent: save, newsConsent: news }; return Promise.resolve({ accountId: email, sessionToken: 'session-register', state: account }); },
    requestEmailCode(email) { calls.loginRequest.push(email); return Promise.resolve({ sent: true }); },
    confirmEmailCode(email, code) { calls.login.push({ email, code }); return Promise.resolve({ accountId: email, sessionToken: 'session-login', state: account }); },
    setConsentPreferences(save, news) { calls.preferences.push({ save, news }); account = { ...account, saveProgressConsent: save, newsConsent: news }; return Promise.resolve({ saved: true, saveProgressConsent: save, newsConsent: news }); },
    getLearningState() { calls.load += 1; return Promise.resolve(remote); },
    saveLearningState(snapshot, revision) { calls.save.push({ snapshot, revision }); return Promise.resolve({ saved: true, revision: revision + 1 }); },
    saveCourseProgress(courseId, progress) { calls.course.push({ courseId, progress }); return Promise.resolve({ saved: true }); }
  };
}

function mount(state, remote) {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  const calls = { registration: [], register: [], loginRequest: [], login: [], preferences: [], load: 0, save: [], course: [], optIns: [], clear: 0 };
  let local = state;
  const client = accountClient({ saveProgressConsent: true }, calls, remote);
  const mounted = ui.mount({
    root: dom.window.document.querySelector('#root'), eventTarget: dom.window, frontId: 'empreender', client,
    getState: () => local, replaceState: (next, current) => { if (!current()) return false; local = next; return true; },
    getCourses: () => [{ course_id: 'curso-01' }], getProgress: () => ({ modulos: { '1': { concluido: true } }, books: {} })
  });
  return { dom, calls, client, mounted, getLocal: () => local };
}

async function submitRegister(x, save) {
  const p = x.mounted.panel;
  p.querySelector('[data-action="open-register"]').click();
  for (const [name, value] of Object.entries(profile)) {
    const input = p.querySelector(`[data-register] [name="${name}"]`);
    input.value = value;
    input.dispatchEvent(new x.dom.window.Event('input', { bubbles: true }));
  }
  p.querySelector('[data-register] [name="saveProgress"]').checked = save;
  p.querySelector('[data-register] [name="materialsOptIn"]').checked = true;
  p.querySelector('[data-action="request-registration-code"]').click();
  await tick();
  const registrationCode = p.querySelector('[data-register] [name="registrationCode"]');
  registrationCode.value = '123456';
  registrationCode.dispatchEvent(new x.dom.window.Event('input', { bubbles: true }));
  p.querySelector('[data-register]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick(); await tick();
}

test('cadastro envia saveProgressConsent true/false sem exigir consentimento de progresso', async () => {
  for (const save of [true, false]) {
    const x = mount(empty(), { found: false });
    await submitRegister(x, save);
    assert.deepEqual(x.calls.register[0], { email: profile.email, code: '123456', p: profile, save, news: true });
    assert.deepEqual(x.calls.registration, [profile.email]);
    assert.equal(x.calls.load, save ? 1 : 0);
    x.mounted.destroy(); x.dom.window.close();
  }
});

test('login restaura remoto, autosave envia curso, logout limpa e troca conta não contamina estado', async () => {
  const remote = { found: true, revision: 4, state: { modules: { remoto: { concluido: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} } };
  const x = mount(empty(), remote);
  const p = x.mounted.panel;
  p.querySelector('[data-action="open-login"]').click();
  const loginEmail = p.querySelector('[data-login] [name="email"]');
  loginEmail.value = profile.email;
  loginEmail.dispatchEvent(new x.dom.window.Event('input', { bubbles: true }));
  const loginCode = p.querySelector('[data-login] [name="code"]');
  loginCode.value = '654321';
  loginCode.dispatchEvent(new x.dom.window.Event('input', { bubbles: true }));
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick(); await tick();
  assert.deepEqual(x.calls.login, [{ email: profile.email, code: '654321' }]);
  assert.deepEqual(x.getLocal(), remote.state);
  assert.equal(x.calls.course.length, 0, 'restauração não deve salvar curso antes de edição local');
  x.dom.window.dispatchEvent(new x.dom.window.CustomEvent('euplus:learning-change', { detail: { source: 'test' } }));
  await new Promise((resolve) => setTimeout(resolve, 260)); await tick();
  assert.equal(x.calls.course[0].courseId, 'curso-01');
  p.querySelector('[data-action="logout"]').click();
  assert.equal(p.querySelector('[data-account]').hidden, true);
  assert.equal(x.calls.clear, 1);
  x.mounted.destroy(); x.dom.window.close();
});

test('preferências separadas e conflito não fazem RPC real fora do mock', async () => {
  const x = mount({ modules: { local: { concluido: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }, { found: true, revision: 2, state: { modules: { remote: { concluido: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} } });
  const p = x.mounted.panel;
  p.querySelector('[data-action="open-login"]').click();
  const loginEmail = p.querySelector('[data-login] [name="email"]');
  loginEmail.value = profile.email;
  loginEmail.dispatchEvent(new x.dom.window.Event('input', { bubbles: true }));
  const loginCode = p.querySelector('[data-login] [name="code"]');
  loginCode.value = '123456';
  loginCode.dispatchEvent(new x.dom.window.Event('input', { bubbles: true }));
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick(); await tick();
  assert.match(p.querySelector('[data-status]').textContent, /sincronização não confirmada|versões diferentes/i);
  p.querySelector('[data-news]').checked = true;
  p.querySelector('[data-action="save-news"]').click();
  await tick();
  assert.deepEqual(x.calls.preferences, [{ save: true, news: true }]);
  x.mounted.destroy(); x.dom.window.close();
});

function strictBridge() {
  const messages = []; let listener; const response = { length: 0, postMessage() {} };
  const hostWindow = { location: { href: 'https://trilhas.eumaisempresa.com.br/empreender' }, addEventListener(type, fn) { if (type === 'message') listener = fn; }, removeEventListener() {} };
  const document = { createElement() { const frame = { contentWindow: { length: 1, frames: [response] }, style: {}, setAttribute() {}, parentNode: null }; response.postMessage = (message, origin) => { messages.push({ message, origin }); queueMicrotask(() => listener({ origin, source: response, data: { channel: 'euplus-course-v1', type: 'response', requestId: message.requestId, ok: true, result: { saved: true, revision: 1, sessionToken: 's', saveProgressConsent: true, newsConsent: true, state: { email: profile.email, emailVerified: true, saveProgressConsent: true, newsConsent: true } } } })); }; return frame; }, body: { appendChild(frame) { frame.parentNode = this; this.removeChild = () => {}; queueMicrotask(() => listener({ origin: 'https://bridge.test', source: response, data: { channel: 'euplus-course-v1', type: 'ready' } })); } }, documentElement: { appendChild() {} } };
  return { messages, hostWindow, document };
}

test('bridge mock estrita envia payload V22 de registro, login, consentimento, estado e curso', async () => {
  const bridge = strictBridge();
  const client = createClient({ enabled: true, bridgeUrl: 'https://script.google.com/macros/s/test/exec', bridgeOrigin: 'https://bridge.test', frontId: 'empreender', window: bridge.hostWindow, document: bridge.document });
  await client.requestRegistrationCode(profile.email);
  await client.registerAccount(profile.email, '123456', profile, false, true);
  await client.requestEmailCode(profile.email);
  await client.confirmEmailCode(profile.email, '654321');
  client.setSessionToken('s', { email: profile.email, emailVerified: true, saveProgressConsent: true, newsConsent: false });
  client.setOptIn(true);
  await client.setConsentPreferences(true, true);
  await client.getLearningState();
  await client.saveLearningState(empty(), 3);
  await client.saveCourseProgress('curso-01', { modulos: { '1': { concluido: true } }, books: {} });
  const actions = bridge.messages.map(({ message }) => message.action);
  assert.deepEqual(actions, ['mfRequestRegistrationCode', 'mfRegisterAccount', 'mfRequestEmailCode', 'mfConfirmEmailCode', 'mfSetConsentPreferences', 'mfGetLearningState', 'mfSaveLearningState', 'mfSaveCourseProgress']);
  assert.equal(actions.includes('mfConsentLearning'), false);
  assert.equal(bridge.messages.at(-1).message.payload.sessionToken, 's');
  client.dispose();
});
