const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'euplus-sync-adapter.js'), 'utf8');
const EXPECTED_KEYS = [
  'hasSession', 'setCertificateConsent', 'setCertificateDisplayConsent', 'startModuleQuiz',
  'submitModuleQuiz', 'saveCertificateEvidence', 'startFinalAssessment',
  'submitFinalAssessment', 'getCourseCertificationStatus', 'issueCourseCertificate'
];

function load(enabled, client, certificateEnabled = false) {
  const syncRoot = { dataset: {}, innerHTML: '' };
  const listeners = {};
  const document = {
    currentScript: { dataset: { frontId: 'empreender' } },
    getElementById: (id) => id === 'euplus-sync-root' ? syncRoot : null,
    body: { appendChild() {} }, documentElement: { appendChild() {} }
  };
  const window = {
    EUPlusMF_STAGING_ENABLED: enabled,
    EUPlusMF_CERTIFICATE_ENABLED: certificateEnabled,
    EUPlusFrontStagingBridge: {
      getMode: () => 'local', getLearningState: () => ({}), replaceLearningState: () => true,
      normalizeLegacy: (value) => value, getCourses: () => [], getProgress: () => ({})
    },
    EUPlusCourseClient: { createClient: () => client },
    EUPlusSyncUI: { mount: () => ({ destroy() {} }) },
    addEventListener: (name, fn) => { listeners[name] = fn; },
    removeEventListener: () => {},
    localStorage: {},
    location: { origin: 'https://trilhas.example' }
  };
  const context = { window, document, console, Promise, setTimeout, clearTimeout };
  vm.runInNewContext(source, context, { filename: 'euplus-sync-adapter.js' });
  return { window, syncRoot, listeners };
}

test('adapter disabled preserves message, does not create client and does not expose facade', () => {
  let created = false;
  const result = load(false, {});
  result.window.EUPlusCourseClient.createClient = () => { created = true; };
  assert.equal(created, false);
  assert.equal('EUPlusCertificateClient' in result.window, false);
  assert.match(result.syncRoot.innerHTML, /cadastro e o salvamento em conta ainda não estão disponíveis/);
  assert.match(result.syncRoot.innerHTML, /solicitação e a emissão de certificados também não estão disponíveis/);
});

test('sync V22 habilitado não expõe certificado enquanto o flag separado está desligado', () => {
  const result = load(true, {});
  assert.equal('EUPlusCertificateClient' in result.window, false);
  assert.equal('EUPlusCertificateRevocationClient' in result.window, false);
});

test('adapter enabled exposes only allowlisted wrappers and never exposes session token', async () => {
  const calls = [];
  let sessionToken = 'private-session-token';
  const client = {
    getSessionToken: () => sessionToken,
    setCertificateConsent: (value) => { calls.push(['setCertificateConsent', value]); return 'consent'; },
    setCertificateDisplayConsent: (value) => { calls.push(['setCertificateDisplayConsent', value]); return 'display'; },
    startModuleQuiz: (...args) => { calls.push(['startModuleQuiz', ...args]); return 'module'; },
    submitModuleQuiz: (...args) => { calls.push(['submitModuleQuiz', ...args]); return 'submit-module'; },
    saveCertificateEvidence: (...args) => { calls.push(['saveCertificateEvidence', ...args]); return 'evidence'; },
    getFinalAssessment: (...args) => { calls.push(['getFinalAssessment', ...args]); return 'official-assessment'; },
    startFinalAssessment: (...args) => { calls.push(['startFinalAssessment', ...args]); return 'start-final'; },
    submitFinalAssessment: (...args) => { calls.push(['submitFinalAssessment', ...args]); return 'submit-final'; },
    getCourseCertificationStatus: (...args) => { calls.push(['getCourseCertificationStatus', ...args]); return 'status'; },
    issueCourseCertificate: (...args) => { calls.push(['issueCourseCertificate', ...args]); return Promise.resolve({ issued: true }); },
    dispose() {}
  };
  const result = load(true, client, true);
  const facade = result.window.EUPlusCertificateClient;
  assert.deepEqual(Object.keys(facade), EXPECTED_KEYS);
  assert.equal(facade.hasSession(), true);
  const assessmentFacade = result.window.EUPlusAssessmentClient;
  assert.deepEqual(Object.keys(assessmentFacade), ['hasSession', 'getFinalAssessment', 'startFinalAssessment', 'submitFinalAssessment']);
  assert.equal(assessmentFacade.hasSession(), true);
  assert.equal(assessmentFacade.getFinalAssessment('c1'), 'official-assessment');
  assert.deepEqual(calls.at(-1), ['getFinalAssessment', 'c1']);
  assert.equal('sessionToken' in facade, false);
  assert.equal('getSessionToken' in facade, false);
  assert.equal('payload' in facade, false);
  assert.equal('call' in facade, false);
  assert.equal(facade.startModuleQuiz('c1', 2), 'module');
  assert.equal(facade.submitModuleQuiz('c1', 'attempt', 1), 'submit-module');
  assert.equal(facade.saveCertificateEvidence('c1', [{ book: 'x' }]), 'evidence');
  assert.equal(facade.startFinalAssessment('c1'), 'start-final');
  assert.equal(facade.submitFinalAssessment('c1', 'attempt', { answer: 'x' }), 'submit-final');
  sessionToken = '';
  assert.equal(facade.hasSession(), false, 'a fachada acompanha a sessão do mesmo client em memória');
  assert.equal(assessmentFacade.hasSession(), false, 'a fachada de prova acompanha o mesmo client em memória');
  assert.equal(facade.getCourseCertificationStatus('c1'), 'status');
  await facade.issueCourseCertificate('c1', 'Nome Completo');
  assert.deepEqual(calls.at(-1), ['issueCourseCertificate', 'c1', 'Nome Completo', true]);
  client.dispose();
  assert.equal('EUPlusCertificateClient' in result.window, false);
});
