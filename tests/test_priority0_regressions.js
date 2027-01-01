const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const syncUi = fs.readFileSync(path.join(root, 'integrada', 'euplus-sync-ui.js'), 'utf8');

test('prova oficial começa bloqueada e só libera após disponibilidade confirmada e sessão', () => {
  assert.match(app, /let availabilityState = 'pending'/);
  assert.match(app, /start\.disabled = true/);
  assert.match(app, /availabilityState !== 'available'/);
  assert.match(app, /hasSession\(\) === true/);
  assert.match(app, /start\.disabled = !canStart\(\)/);
});

test('submissão oficial exige tentativa, texto, justificativa e respostas válidas', () => {
  assert.match(app, /if \(!attemptToken/);
  assert.match(app, /!EUPlusProgress\.hasMinimumText\(delivery, 150\)/);
  assert.match(app, /!EUPlusProgress\.hasMinimumText\(justificationValue, 80\)/);
  assert.match(app, /Array\.from\(rubric\.querySelectorAll\('input\[type="checkbox"\]'\)\)\.length === marks\.length/);
});

test('emissão permanece desabilitada até cadastro, consentimento, nome completo e aprovação oficial', () => {
  assert.match(app, /issue\.disabled = true/);
  assert.match(app, /Emissão bloqueada: é necessário estar em uma sessão autenticada/);
  assert.match(app, /!issueConsent\.checked \|\| !issueConsentConfirmed/);
  assert.match(app, /!validPrintedName\(name\.value\)/);
  assert.match(app, /!eligibilityConfirmed/);
  assert.match(app, /statusAllowsIssuance\(result, course\.course_id\)/);
});

test('cadastro não solicita código sem e-mail válido e não cria conta antes da solicitação', () => {
  assert.match(syncUi, /request\.disabled = !validEmail\(email\)/);
  assert.match(syncUi, /if \(!registrationRequested\) return say\('Solicite o código antes de criar o cadastro\.'/);
  assert.match(syncUi, /create\.disabled = !registrationRequested \|\| !\/\^\\d\{6\}\$\//);
  assert.match(syncUi, /saveProgress.*opcional/);
  assert.match(syncUi, /certificateDisplayConsent.*opcional/);
});
