const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const uiSource = fs.readFileSync(path.join(root, 'integrada', 'euplus-sync-ui.js'), 'utf8');
const adapterSource = fs.readFileSync(path.join(root, 'euplus-sync-adapter.js'), 'utf8');

test('estado inicial não carrega nem grava chave legada compartilhada', () => {
  assert.match(appSource, /let state = emptyState\(\);/);
  assert.doesNotMatch(appSource, /readPersistedState/);
  assert.doesNotMatch(appSource, /localStorage\.setItem\(STORAGE_KEY/);
  assert.doesNotMatch(appSource, /localStorage\.removeItem\(STORAGE_KEY/);
  assert.doesNotMatch(appSource, /STATE_BACKUP_KEY/);
});

test('estado de conta só é sincronizado com opt-in e identidade explícitos', () => {
  assert.match(uiSource, /function requireOptIn\(\)/);
  assert.match(uiSource, /function setIdentity\(identity\)/);
  assert.match(uiSource, /if \(activeIdentity && activeIdentity !== next\)/);
  assert.match(uiSource, /o\.clearState\(\)/);
  assert.match(uiSource, /saveProgressConsent === true/);
});

test('logout invalida gerações e limpa estado sem depender de reload', () => {
  assert.match(uiSource, /epoch \+= 1/);
  assert.match(uiSource, /coordinator\.optOut\(true\)/);
  assert.match(uiSource, /clearLocalState\(\)/);
  assert.match(uiSource, /clearClientSession\(client\)/);
  assert.match(uiSource, /emitAccessMode\('temporary'/);
  assert.match(uiSource, /function current\(e\)/);
});

test('interface e adapter expõem os contratos atuais de perfil e limpeza', () => {
  assert.match(uiSource, /Primeiro nome<input name="firstName"/);
  assert.doesNotMatch(uiSource, /requestCourseAccessCode|verifyCourseAccessCode|validateCourseAccess/);
  assert.match(adapterSource, /clearState: function/);
  assert.match(adapterSource, /clearLearningState/);
});
