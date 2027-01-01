const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');

const app = fs.readFileSync('app.js', 'utf8');
const ui = fs.readFileSync('integrada/euplus-sync-ui.js', 'utf8');

test('Empreender aceita resposta booleana false e deixa aprovação abaixo de 70% para o servidor', () => {
  assert.ok(app.includes("Array.from(rubric.querySelectorAll('input[type=\"checkbox\"]')).length === marks.length;"));
  assert.doesNotMatch(app, /input\[type="checkbox"\"\]\)\)\.every\(\(input\) => input\.checked\)/);
  assert.match(app, /response\.score >= 70/);
});

test('Empreender mantém termos e privacidade em fonte única e vincula OTP ao e-mail solicitado', () => {
  assert.match(app, /https:\/\/ails\.eumaisempresa\.com\.br\/privacidade\//);
  assert.match(ui, /name="certificateIssueConsent"><span>Li e aceito[\s\S]*?Consultar os termos \(seção 4\)/);
  assert.match(ui, /registrationRequestedEmail/);
  assert.match(ui, /loginRequestedEmail/);
  assert.match(ui, /Solicite novamente o código para este e-mail/);
});
