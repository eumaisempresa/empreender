const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'integrada', 'euplus-sync-ui.js'), 'utf8');

test('cadastro permite recusar progresso e só sincroniza com consentimento explícito', () => {
  assert.match(source, /name="saveProgress"/);
  assert.match(source, /<span>Quero salvar meu progresso, Books, respostas e textos na conta \(opcional\)\.<\/span>/);
  assert.doesNotMatch(source, /name="saveProgress" required/);
  assert.match(source, /registerAccount\(profile\.email, code, profile, registerForm\.elements\.saveProgress\.checked,/);
  assert.match(source, /activateAccount\(r, true, registerForm\.elements\.saveProgress\.checked, \{ issue: issueConsent, display: displayConsent \}\)/);
  assert.match(source, /if \(canSync\) coordinator\.setIdentity\(identity\); else coordinator\.optOut\(true\)/);
  assert.match(source, /if \(canSync\) coordinator\.syncAll\(\)/);
});

test('consentimentos de progresso e novidades permanecem parâmetros separados', () => {
  assert.match(source, /registerForm\.elements\.saveProgress\.checked, registerForm\.elements\.materialsOptIn\.checked/);
  assert.match(source, /setConsentPreferences\(saveProgress, consent\)/);
});

test('cadastro usa OTP próprio quando o cliente novo está disponível', () => {
  assert.match(source, /typeof client\.requestRegistrationCode !== 'function'/);
  assert.match(source, /client\.requestRegistrationCode\(profile\.email\)/);
  assert.match(source, /client\.registerAccount\(profile\.email, code, profile,/);
  assert.doesNotMatch(source, /client\.registerAccount\(accessToken, profile,/);
});

test('conta sem consentimento desliga sincronização sem limpar sessão do cliente', () => {
  assert.match(source, /function optOut\(preserveClientSession\)/);
  assert.match(source, /if \(!preserveClientSession && client && typeof client\.setOptIn/);
  assert.match(source, /else coordinator\.optOut\(true\)/);
  assert.match(source, /coordinator\.optOut\(true\);[\s\S]*?clearClientSession\(client\)/);
  assert.match(source, /function clearClientSession\(client\)[\s\S]*?client\.clearSession\(\)/);
});

test('sincronização não chama mfConsentLearning automaticamente', () => {
  assert.doesNotMatch(source, /client\.consentLearning\(\)/);
});
