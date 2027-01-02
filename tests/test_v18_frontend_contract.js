const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const certificate = app.slice(app.indexOf('function renderCertificate'), app.indexOf('function renderVolume'));
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const config = fs.readFileSync(path.join(ROOT, 'euplus-mf-config.js'), 'utf8');

test('V22 mantém requisitos de certificado separados e Books fora do fluxo de emissão', () => {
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
  assert.match(assessment, /Mínimo: 70%/);
});

test('a carga real é 57h50 e cadastro/sync V22 permanecem habilitados', () => {
  assert.match(app, /Dedicação estimada: 57h50/);
  assert.match(html, /57h50/);
  for (const asset of [
    'styles.css',
    'integrada/euplus-sync-ui.css',
    'progress.js',
    'app.js',
    'euplus-mf-config.js',
    'integrada/euplus-course-client.js',
    'integrada/euplus-course-progress.js',
    'integrada/euplus-sync-ui.js',
    'integrada/euplus-legacy-recovery.js',
    'euplus-sync-adapter.js',
  ]) {
    const version = asset === 'app.js' || asset === 'styles.css'
      ? '20270101-mobile-focus-1'
      : asset === 'integrada/euplus-sync-ui.js'
        ? '20270101-p0-2'
        : '20261231-certificate-session-1';
    assert.ok(html.includes(`${asset}?v=${version}`), `missing versioned asset: ${asset}`);
  }
  assert.doesNotMatch(html, /20261231-readonly-availability/);
  assert.match(config, /EUPlusMF_STAGING_ENABLED = true/);
  assert.match(config, /EUPlusMF_CERTIFICATE_ENABLED = true/);
});

test('nenhum parâmetro temporário controla o acesso V22', () => {
  assert.doesNotMatch(config, /mfSyntheticV18/);
  assert.match(config, /EUPlusMF_STAGING_ENABLED = true/);
});

test('o preflight temporário foi removido', () => {
  assert.doesNotMatch(app, /mfBridgePreflight|startBridgeOriginPreflight|euplus-mf-bridge-preflight/);
});
