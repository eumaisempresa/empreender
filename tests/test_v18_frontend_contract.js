const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const certificate = app.slice(app.indexOf('function renderCertificate'), app.indexOf('function renderVolume'));
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const config = fs.readFileSync(path.join(ROOT, 'euplus-mf-config.js'), 'utf8');

test('V18 mostra os requisitos de certificado aprovados e mantém Books fora do fluxo de emissão', () => {
  assert.match(certificate, /cadastro, consentimento explícito de emissão e aprovação na prova final deste curso com pelo menos 70%/);
  assert.match(certificate, /Books, testes de módulo, atividades adicionais e consentimento para salvar progresso não são condições de emissão/);
  assert.match(certificate, /if \(accessMode !== 'account' \|\| !accountIdentity\)/);
  assert.match(certificate, /if \(!issueConsent\.checked \|\| !issueConsentConfirmed\)/);
  assert.match(certificate, /client\.getCourseCertificationStatus\(course\.course_id\)/);
  assert.match(certificate, /client\.issueCourseCertificate\(course\.course_id, printedName, true\)/);
  assert.doesNotMatch(certificate, /saveCertificateEvidence|bookValue\(|BOOK_MIN_CHARS|progress\.books|progress\.modules/);
});

test('aviso de teste pendente permite avançar e não exige quiz para o certificado', () => {
  assert.match(app, /Teste do módulo pendente\. Você pode avançar sem concluí-lo; os testes dos módulos não são exigidos para o certificado\./);
  assert.doesNotMatch(app, /testes dos módulos são exigidos apenas para elegibilidade ao certificado/);
});

test('prova Empreender usa notas inteiras de 0 a 10 e exibe o mínimo recebido do servidor', () => {
  const assessment = app.slice(app.indexOf('function renderAssessment'), app.indexOf('function renderCertificate'));
  assert.match(assessment, /rubricScoring\.mode === 'criteria_scaled'/);
  assert.match(assessment, /score <= scoring\.maxScorePerCriterion/);
  assert.match(assessment, /rubricScores: rubricMarks/);
  assert.match(assessment, /Mínimo: \$\{scoring\?\.passScorePercent \|\| 70\}%/);
});

test('a carga real é 57h50 e a página não ativa o backend por padrão', () => {
  assert.match(app, /Dedicação estimada: 57h50/);
  assert.match(html, /57h50/);
  assert.match(html, /app\.js\?v=20261228v18preflight2/);
  assert.match(config, /EUPlusMF_STAGING_ENABLED = false/);
});

test('o preflight só abre no parâmetro dedicado, exibe apenas o status e não chama RPC', () => {
  const start = app.indexOf('function startBridgeOriginPreflight');
  const end = app.indexOf('window.EUPlusFrontStagingBridge', start);
  const preflight = app.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(app, /get\('mfBridgePreflight'\) === '1'/);
  assert.match(preflight, /isDescendant\(iframe\.contentWindow, event\.source\)/);
  assert.match(preflight, /child\.style\.setProperty\('display', 'none', 'important'\)/);
  assert.match(preflight, /event\.data\.type !== 'ready'/);
  assert.match(preflight, /iframe\.src = bridge\.href/);
  assert.match(preflight, /Nenhuma RPC foi enviada/);
  assert.doesNotMatch(preflight, /\.postMessage\s*\(|google\.script\.run|client\./);
});
