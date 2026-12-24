const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('../integrada/euplus-course-client.js');
const source = fs.readFileSync(path.join(__dirname, '..', 'integrada', 'euplus-course-client.js'), 'utf8');

test('cliente usa somente rotas reais e assinaturas de cadastro do Apps Script', () => {
  assert.match(source, /requestRegistrationCode.*mfRequestRegistrationCode/);
  assert.match(source, /registerAccount\(email, code, profile, saveProgressConsent, newsConsent\)/);
  assert.match(source, /email: normalizedEmail, code: .*profile: clean, saveProgressConsent, newsConsent/);
  assert.doesNotMatch(source, /mfRequestCourseAccessCode|mfConfirmCourseAccessCode|mfValidateCourseAccess|mfIssueGuestCourseCertificate/);
});

test('payloads de perfil e progresso não carregam extras rejeitados', () => {
  assert.match(source, /mfSaveStudentProfile', \{ sessionToken, profile: clean \}/);
  assert.match(source, /Object\.assign\(base, \{ progress: whitelistProgress\(progress\) \}\)/);
  assert.match(source, /mfSaveLearningState', \{ sessionToken, frontId: settings\.frontId, expectedRevision: .*state \}/);
  assert.doesNotMatch(source, /mfSaveStudentProfile', \{ sessionToken, frontId/);
  assert.doesNotMatch(source, /mfSaveCourseProgress'.*consent/);
  assert.doesNotMatch(source, /mfSaveLearningState'.*consent/);
});

test('negar sincronização preserva sessão; logout claro continua limpando tudo', () => {
  const client = createClient({ frontId: 'empreender', enabled: false, sessionToken: 'session-token' });
  client.setSessionToken('session-token', { email: 'a@b.com', saveProgressConsent: false });
  assert.equal(client.setOptIn(false), false);
  assert.equal(client.getSessionToken(), 'session-token');
  assert.throws(() => client.getLearningState(), /Opt-in explícito/);
  client.clearSession();
  assert.equal(client.getSessionToken(), '');
  assert.equal(client.getAccountState(), null);
});

test('consentimento true só habilita sincronização quando veio do estado confirmado', () => {
  const client = createClient({ frontId: 'empreender', enabled: false, sessionToken: 'session-token' });
  client.setSessionToken('session-token', { saveProgressConsent: false });
  assert.equal(client.setOptIn(true), false);
  client.setSessionToken('session-token', { saveProgressConsent: true });
  assert.equal(client.setOptIn(true), true);
});
