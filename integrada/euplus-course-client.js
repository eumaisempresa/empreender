(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPlusCourseClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CHANNEL = 'euplus-course-v1';
  const FRONTS = new Set(['empreender', 'negocio', 'gestor', 'vida', 'missao', 'executivo']);
  // Exact HTTPS origins accepted by the Apps Script bridge.
  const DEFAULT_BRIDGE_ORIGIN = 'https://script.google.com';
  const AUTH_ACTIONS = new Set(['mfGetFinalAssessment', 'mfRequestRegistrationCode', 'mfRegisterAccount', 'mfRequestEmailCode', 'mfConfirmEmailCode', 'mfLoad', 'mfSaveStudentProfile', 'mfGetStudentProfile', 'mfGetContactMaterialsConsent', 'mfSetContactMaterialsConsent', 'mfSetCertificateConsent', 'mfSetCertificateDisplayConsent', 'mfIssueCourseCertificate', 'mfRevokeCertificateDisplayByToken', 'mfStartModuleQuiz', 'mfSubmitModuleQuiz', 'mfSaveCertificateEvidence', 'mfGetCourseCertificationStatus', 'mfStartFinalAssessment', 'mfSubmitFinalAssessment']);
  const PROFILE_KEYS = ['firstName', 'currentRole', 'desiredRole', 'email', 'whatsapp'];
  const PROGRESS_KEYS = ['modules', 'books', 'miniProva'];
  const DELETE_CONFIRMATION = 'APAGAR MULTIFRENTE';
  const ACTIONS = new Set([
    'mfGetFinalAssessment', 'mfRequestRegistrationCode', 'mfRegisterAccount', 'mfRequestEmailCode', 'mfConfirmEmailCode', 'mfLoad',
    'mfSaveStudentProfile', 'mfGetStudentProfile', 'mfGetContactMaterialsConsent', 'mfSetContactMaterialsConsent', 'mfSaveCourseProgress',
    'mfGetCourseProgress', 'mfSetConsentPreferences', 'mfConsentLearning', 'mfGetLearningState', 'mfSaveLearningState',
    'mfSetCertificateConsent', 'mfSetCertificateDisplayConsent', 'mfRevokeCertificateDisplayConsent', 'mfRevokeCertificateDisplayByToken',
    'mfGetFinalAvailabilityReadOnly', 'mfStartModuleQuiz', 'mfStartFinalAssessment', 'mfSubmitModuleQuiz', 'mfSubmitFinalAssessment',
    'mfSaveLeadershipProfile', 'mfGetCourseCertificationStatus', 'mfSaveCertificateEvidence', 'mfIssueCourseCertificate', 'mfValidateCourseCertificate', 'mfDeleteMultiFrontData'
  ]);
  const API_ROUTE_BY_METHOD = Object.freeze({
    requestRegistrationCode: 'mfRequestRegistrationCode', registerAccount: 'mfRegisterAccount',
    requestEmailCode: 'mfRequestEmailCode', confirmEmailCode: 'mfConfirmEmailCode', issueCourseCertificate: 'mfIssueCourseCertificate'
  });
  const SYNC_ACTIONS = new Set(['mfSetConsentPreferences', 'mfConsentLearning', 'mfGetLearningState', 'mfSaveLearningState', 'mfSaveCourseProgress', 'mfGetCourseProgress', 'mfSaveLeadershipProfile']);

  function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  function cleanString(value, max) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
  function validFront(frontId) { return FRONTS.has(String(frontId || '').trim().toLowerCase()); }
  function boolMap(value, allowFinal) {
    const source = object(value);
    const result = {};
    Object.keys(source).forEach((key) => {
      const numeric = /^\d+$/.test(key);
      if ((numeric || (allowFinal && key === 'final')) && source[key] === true) {
        result[numeric ? String(Number(key)) : key] = true;
      }
    });
    return result;
  }
  function whitelistProfile(profile) {
    const source = object(profile);
    const result = {};
    PROFILE_KEYS.forEach((key) => { result[key] = cleanString(source[key], key === 'email' ? 254 : 160); });
    return result;
  }
  function whitelistProgress(progress) {
    const source = object(progress);
    function flags(value, key) {
      const result = {};
      Object.keys(object(value)).forEach((id) => {
        if (!/^\d+$/.test(id)) return;
        const raw = value[id], entry = object(raw);
        if (raw === true) { result[String(Number(id))] = { [key]: true }; return; }
        if (entry[key] !== true) return;
        const item = { [key]: true };
        ['text', 'response'].forEach((field) => { if (typeof entry[field] === 'string') item[field] = cleanString(entry[field], 5000); });
        if (entry.score !== undefined) {
          const score = Number(entry.score);
          if (!Number.isFinite(score) || score < 0 || score > 100) throw new Error('Nota inválida.');
          item.score = score;
        }
        result[String(Number(id))] = item;
      });
      return result;
    }
    const assessments = {}, rawAssessments = object(source.avaliacoes || source.miniProva);
    Object.keys(rawAssessments).forEach((id) => {
      const raw = rawAssessments[id], entry = object(raw);
      if (id !== 'mini-prova' || !(raw === true || entry.concluida === true)) return;
      const item = { concluida: true };
      ['answer', 'justification'].forEach((field) => {
        if (typeof entry[field] !== 'string') return;
        item[field] = cleanString(entry[field], 5000);
        if (field === 'answer' && item[field].length < 150) throw new Error('Resposta da mini-prova deve ter pelo menos 150 caracteres.');
        if (field === 'justification' && item[field].length < 80) throw new Error('Justificativa deve ter pelo menos 80 caracteres.');
      });
      if (entry.score !== undefined) {
        const score = Number(entry.score);
        if (!Number.isFinite(score) || score < 0 || score > 100) throw new Error('Nota inválida.');
        item.score = score;
      }
      assessments[id] = item;
    });
    const result = { modulos: flags(source.modulos || source.modules, 'concluido'), books: flags(source.books, 'concluido'), avaliacoes: assessments };
    Object.keys(result.books).forEach((id) => {
      const item = result.books[id];
      if (!item.text && item.response) item.text = item.response;
      if (item.text !== undefined && item.text.length < 80) throw new Error('Cada Book concluído precisa de resposta com pelo menos 80 caracteres.');
    });
    if (source.booksText !== undefined) {
      if (typeof source.booksText !== 'string' || cleanString(source.booksText, 5000).length < 80) throw new Error('Texto de Books insuficiente.');
      result.booksText = cleanString(source.booksText, 5000);
    }
    if (source.evidences !== undefined) {
      if (typeof source.evidences !== 'string' || cleanString(source.evidences, 5000).length < 80) throw new Error('Evidências insuficientes.');
      result.evidences = cleanString(source.evidences, 5000);
    }
    if (source.gestorProfileComplete === true) result.gestorProfileComplete = true;
    return result;
  }
  function certificateEvidenceComplete(progress) {
    const modules = Object.keys(progress.modulos || {}), books = Object.keys(progress.books || {}), exam = progress.avaliacoes && progress.avaliacoes['mini-prova'];
    return modules.length > 0 && books.length === modules.length
      && books.every((id) => progress.books[id] && typeof progress.books[id].text === 'string' && progress.books[id].text.length >= 80)
      && typeof progress.booksText === 'string' && progress.booksText.length >= 80
      && typeof progress.evidences === 'string' && progress.evidences.length >= 80
      && exam && exam.concluida === true && typeof exam.answer === 'string' && exam.answer.length >= 150
      && typeof exam.justification === 'string' && exam.justification.length >= 80
      && Number.isFinite(exam.score) && exam.score >= 70;
  }
  function validCourse(courseId) { return cleanString(courseId, 120).length > 0; }
  function authenticatedToken(token) {
    const clean = cleanString(token, 240);
    if (!clean) throw new Error('Sessão autenticada necessária.');
    return clean;
  }
  function validModuleNumber(moduleNumber) { return Number.isSafeInteger(moduleNumber) && moduleNumber > 0 && moduleNumber <= 100; }
  function validAttemptToken(attemptToken) {
    const clean = cleanString(attemptToken, 240);
    if (!/^[a-f0-9]{64}$/i.test(clean) || clean !== String(attemptToken).trim()) throw new Error('attemptToken inválido.');
    return clean;
  }
  const FINAL_FIELD_KEYS = new Set(['answerOptionIndexes', 'answers', 'text', 'evidenceText', 'justification', 'rubricScores', 'criteria', 'rubricSelections']);
  function cloneFinalField(value, key) {
    if (key === 'text' || key === 'evidenceText' || key === 'justification') {
      if (typeof value !== 'string' || !cleanString(value, 10000)) throw new Error(key + ' inválido.');
      return cleanString(value, 10000);
    }
    if (key === 'answerOptionIndexes') {
      if (!Array.isArray(value) || value.some((item) => !Number.isSafeInteger(item) || item < 0)) throw new Error('answerOptionIndexes inválido.');
      return value.slice();
    }
    if (key === 'answers' || key === 'criteria' || key === 'rubricSelections') {
      if (!Array.isArray(value)) throw new Error(key + ' inválido.');
      return value.slice();
    }
    if (key === 'rubricScores') {
      if (!Array.isArray(value) || value.some((score) => typeof score !== 'boolean' && (!Number.isSafeInteger(score) || score < 0 || score > 10))) throw new Error('rubricScores inválido.');
      return value.slice();
    }
    return undefined;
  }
  function whitelistFinalFields(fields) {
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error('fields obrigatório.');
    const result = {};
    Object.keys(fields).forEach((key) => {
      if (!FINAL_FIELD_KEYS.has(key)) throw new Error('Campo de avaliação final não permitido.');
      result[key] = cloneFinalField(fields[key], key);
    });
    if (Object.keys(result).length === 0) throw new Error('Informe os campos da avaliação final.');
    return result;
  }
  function whitelistBooks(books) {
    if (!books || typeof books !== 'object' || Array.isArray(books)) throw new Error('books deve ser um objeto canônico.');
    const keys = Object.keys(books);
    if (keys.length !== 7 || keys.some((key) => !/^[1-7]$/.test(key))) throw new Error('books deve conter exatamente as chaves canônicas de 1 a 7.');
    const result = {};
    for (let number = 1; number <= 7; number += 1) {
      const key = String(number), value = books[key];
      if (typeof value !== 'string') throw new Error('Texto de Book inválido.');
      const text = cleanString(value, 5000);
      if (text.length < 80) throw new Error('Cada Book deve ter pelo menos 80 caracteres.');
      result[key] = text;
    }
    return result;
  }
  function payloadBase(sessionToken, frontId, courseId) {
    return { sessionToken: cleanString(sessionToken, 240), frontId: cleanString(frontId, 40), courseId: cleanString(courseId, 120) };
  }
  function allowedHttpsOrigin(url, base) {
    let parsed;
    try { parsed = new URL(url, base || 'https://localhost/'); } catch (_) { return ''; }
    return parsed.protocol === 'https:' ? parsed.origin : '';
  }
  function exactOrigin(value, base) {
    const origin = allowedHttpsOrigin(value, base);
    return origin || '';
  }
  function descendantWindow(root, candidate) {
    if (!root || !candidate || candidate === root) return false;
    const seen = [];
    function walk(parent) {
      if (!parent || seen.indexOf(parent) >= 0) return false;
      seen.push(parent);
      let length;
      try { length = Number(parent.length); } catch (_) { return false; }
      if (!Number.isFinite(length) || length < 0 || length > 100) return false;
      for (let i = 0; i < length; i += 1) {
        let child;
        try { child = parent.frames[i]; } catch (_) { continue; }
        if (child === candidate) return true;
        if (walk(child)) return true;
      }
      return false;
    }
    return walk(root);
  }
  function leafWindow(candidate) {
    try { return Number(candidate.length) === 0; } catch (_) { return false; }
  }

  function createTransport(options) {
    const settings = Object.assign({ enabled: false, bridgeUrl: '', bridgeOrigin: '', timeoutMs: 12000, authTimeoutMs: 60000, window: null, document: null }, options || {});
    const hostWindow = settings.window || (typeof window !== 'undefined' ? window : null);
    const doc = settings.document || (typeof document !== 'undefined' ? document : null);
    const configuredOrigin = exactOrigin(settings.bridgeOrigin || settings.bridgeUrl, hostWindow && hostWindow.location && hostWindow.location.href);
    const enabled = settings.enabled === true && configuredOrigin !== '';
    let frame = null;
    let sequence = 0;
    let listener;
    let readyState = 'idle';
    let observedOrigin = '';
    let responseFrame = null;
    let readyResolve;
    let readyReject;
    let readyPromise;
    const pending = new Map();

    function rejectAll(error) {
      pending.forEach((item) => { clearTimeout(item.timer); item.reject(error); });
      pending.clear();
    }
    function failReady(error) {
      if (readyState !== 'pending') return;
      readyState = 'failed';
      if (readyReject) readyReject(error);
      readyResolve = readyReject = null;
      rejectAll(error);
    }
    function startFrame() {
      if (frame || !enabled) return;
      frame = doc.createElement('iframe');
      frame.title = 'EU+ sincronização opcional';
      frame.setAttribute('aria-hidden', 'true');
      frame.style.display = 'none';
      var bridgeUrl = settings.bridgeUrl;
      try {
        var pageAddress = new URL(hostWindow.location.href);
        var bridgeAddress = new URL(bridgeUrl, pageAddress.href);
        if (bridgeUrl && pageAddress.protocol === 'https:' && bridgeAddress.protocol === 'https:') {
          bridgeAddress.searchParams.set('parentOrigin', pageAddress.origin);
          bridgeUrl = bridgeAddress.toString();
        }
      } catch (_) {}
      frame.src = bridgeUrl;
      readyState = 'pending';
      readyPromise = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
      (doc.body || doc.documentElement).appendChild(frame);
    }
    function ensureReady() {
      startFrame();
      if (readyState === 'ready') return Promise.resolve(observedOrigin);
      if (readyState === 'failed') return Promise.reject(new Error('A ponte EU+ não ficou pronta.'));
      return readyPromise;
    }
    function cancelPending(reason) { rejectAll(reason || new Error('Operação invalidada.')); }
    function dispose() {
      if (hostWindow && listener) hostWindow.removeEventListener('message', listener);
      const error = new Error('Ponte encerrada.');
      if (readyState === 'pending') failReady(error);
      else rejectAll(error);
      readyState = 'closed';
      if (frame && frame.parentNode) frame.parentNode.removeChild(frame);
      frame = null; responseFrame = null;
    }
    function request(action, payload) {
      if (!enabled) return Promise.reject(new Error('Sincronização desabilitada: nenhuma rede ou iframe foi usado.'));
      if (!ACTIONS.has(action)) return Promise.reject(new Error('Ação não permitida.'));
      if (!hostWindow || !doc || typeof hostWindow.addEventListener !== 'function') return Promise.reject(new Error('Ambiente de ponte indisponível.'));
      const requestId = 'mf-' + (++sequence) + '-' + Date.now();
      const requestTimeoutMs = Math.max(1, Number(AUTH_ACTIONS.has(action) ? settings.authTimeoutMs : settings.timeoutMs) || (AUTH_ACTIONS.has(action) ? 60000 : 12000));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const error = new Error('Tempo esgotado na ponte EU+.');
          if (readyState === 'pending') failReady(error);
          else { pending.delete(requestId); reject(error); }
        }, requestTimeoutMs);
        pending.set(requestId, { resolve, reject, timer });
        ensureReady().then((targetOrigin) => {
          const item = pending.get(requestId);
          if (!item) return;
          if (!frame || readyState !== 'ready' || targetOrigin !== observedOrigin) {
            clearTimeout(item.timer); pending.delete(requestId); item.reject(new Error('Ponte EU+ inválida.')); return;
          }
          try {
            if (!responseFrame || !descendantWindow(frame.contentWindow, responseFrame)) throw new Error('Fonte da ponte não é descendente do iframe criado.');
            responseFrame.postMessage({ channel: CHANNEL, type: 'request', requestId, action, payload }, targetOrigin);
          } catch (error) {
            clearTimeout(item.timer); pending.delete(requestId); item.reject(error);
          }
        }).catch(() => {});
      });
    }
    if (enabled && hostWindow) {
      listener = function (event) {
        const data = event && event.data;
        if (!frame || !event || !event.source || !descendantWindow(frame.contentWindow, event.source) || !leafWindow(event.source)) return;
        if (!data || data.channel !== CHANNEL) return;
        if (data.type === 'ready') {
          if (readyState !== 'pending' || event.origin !== configuredOrigin) return;
          responseFrame = event.source;
          observedOrigin = configuredOrigin;
          readyState = 'ready';
          if (readyResolve) readyResolve(observedOrigin);
          readyResolve = readyReject = null;
          return;
        }
        if (data.type !== 'response' || typeof data.requestId !== 'string') return;
        if (readyState !== 'ready' || event.origin !== observedOrigin) return;
        const item = pending.get(data.requestId);
        if (!item) return;
        clearTimeout(item.timer); pending.delete(data.requestId);
        if (data.ok === true) item.resolve(data.result);
        else item.reject(new Error(cleanString(data.error && data.error.message || data.error, 500) || 'Falha na ponte EU+.'));
      };
      hostWindow.addEventListener('message', listener);
    }
    function getResponseFrame() { return responseFrame; }
    return { enabled, request, cancelPending, dispose, hasFrame: () => Boolean(frame), getTargetOrigin: () => observedOrigin, getResponseFrame };
  }

  function createClient(options) {
    const settings = Object.assign({ enabled: false, bridgeUrl: '', frontId: '', sessionToken: '', consent: false }, options || {});
    if (!validFront(settings.frontId)) throw new Error('frontId deve ser uma das cinco frentes EU+: empreender, negocio, gestor, vida ou missao.');
    const transport = createTransport(settings);
    let optIn = settings.consent === true;
    let sessionToken = cleanString(settings.sessionToken, 240);
    let accountState = null;
    let sessionGeneration = 0;
    // Tokens de tentativa são efêmeros e só podem ser usados com a sessão que os recebeu.
    const finalAttemptBindings = new Map();
    const finalAvailabilityRequests = new Map();
    function requireOptIn() { if (!optIn) throw new Error('Opt-in explícito necessário antes de sincronizar.'); }
    function call(action, payload) { if (SYNC_ACTIONS.has(action)) requireOptIn(); return transport.request(action, payload); }
    function coursePayload(courseId) {
      if (!validCourse(courseId)) throw new Error('courseId obrigatório.');
      return payloadBase(sessionToken, settings.frontId, courseId);
    }
    function setOptIn(value) {
      optIn = value === true && accountState && accountState.saveProgressConsent === true;
      if (!optIn) {
        if (accountState) accountState = Object.assign({}, accountState, { saveProgressConsent: false });
        sessionGeneration += 1;
        finalAttemptBindings.clear();
        transport.cancelPending(new Error('Sincronização desativada.'));
        // Recusar progresso não encerra a sessão autenticada.
      }
      return optIn;
    }
    function setSessionToken(token, state) {
      sessionGeneration += 1;
      finalAttemptBindings.clear();
      transport.cancelPending(new Error('Identidade alterada.'));
      sessionToken = cleanString(token, 240);
      if (state && typeof state === 'object') accountState = state;
      return sessionToken;
    }
    function clearSession() {
      sessionGeneration += 1;
      transport.cancelPending(new Error('Sessão encerrada.'));
      sessionToken = '';
      accountState = null;
      finalAttemptBindings.clear();
    }
    function rememberAccount(result, generation) {
      if (generation !== sessionGeneration) return result;
      sessionToken = cleanString(result && result.sessionToken, 240) || sessionToken;
      if (result && result.state && typeof result.state === 'object') { accountState = result.state; if (accountState.saveProgressConsent === true) optIn = true; }
      return result;
    }
    function requestRegistrationCode(email) {
      const clean = cleanString(email, 254).toLowerCase();
      if (!clean) return Promise.reject(new Error('Informe seu e-mail.'));
      return transport.request(API_ROUTE_BY_METHOD.requestRegistrationCode, { email: clean });
    }
    function registerAccount(email, code, profile, saveProgressConsent, newsConsent) {
      const generation = sessionGeneration, clean = whitelistProfile(profile), normalizedEmail = cleanString(email, 254).toLowerCase();
      if (saveProgressConsent !== true && saveProgressConsent !== false) return Promise.reject(new Error('Escolha separadamente se deseja salvar o andamento.'));
      if (!normalizedEmail || normalizedEmail !== clean.email || !clean.firstName || !clean.currentRole || !clean.desiredRole) return Promise.reject(new Error('Informe nome, cargos e o e-mail validado.'));
      return transport.request(API_ROUTE_BY_METHOD.registerAccount, { email: normalizedEmail, code: cleanString(code, 12).replace(/\s/g, ''), profile: clean, saveProgressConsent, newsConsent: newsConsent === true }).then((result) => rememberAccount(result, generation));
    }
    function requestEmailCode(email) { const clean = cleanString(email, 254).toLowerCase(); if (!clean) return Promise.reject(new Error('Informe seu e-mail.')); return transport.request(API_ROUTE_BY_METHOD.requestEmailCode, { email: clean }); }
    function confirmEmailCode(email, code) { const clean = cleanString(email, 254).toLowerCase(), c = cleanString(code, 12).replace(/\s/g, ''); if (!clean || !/^\d{6}$/.test(c)) return Promise.reject(new Error('Informe o e-mail e o código de 6 dígitos.')); const generation = sessionGeneration; return transport.request(API_ROUTE_BY_METHOD.confirmEmailCode, { email: clean, code: c }).then((result) => rememberAccount(result, generation)); }
    function load() { const generation = sessionGeneration; return call('mfLoad', { sessionToken }).then((result) => rememberAccount(result, generation)); }
    function saveProfile(profile) {
      const clean = whitelistProfile(profile);
      if (!clean.firstName || !clean.currentRole || !clean.desiredRole) throw new Error('firstName, currentRole e desiredRole são obrigatórios; email e whatsapp são opcionais.');
      return call('mfSaveStudentProfile', { sessionToken, profile: clean });
    }
    function setContactMaterialsConsent(consent) {
      if (consent !== true && consent !== false) return Promise.reject(new Error('Informe uma escolha explícita para novos materiais.'));
      return call('mfSetContactMaterialsConsent', { sessionToken, consent });
    }
    function setConsentPreferences(saveProgressConsent, newsConsent) {
      if (saveProgressConsent !== true && saveProgressConsent !== false) return Promise.reject(new Error('Escolha explicitamente se deseja salvar o andamento.'));
      if (newsConsent !== true && newsConsent !== false) return Promise.reject(new Error('Escolha explicitamente se deseja receber novidades.'));
      const generation = sessionGeneration;
      return transport.request('mfSetConsentPreferences', { sessionToken, saveProgressConsent, newsConsent }).then((result) => {
        if (generation !== sessionGeneration) return result;
        accountState = Object.assign({}, accountState || {}, { saveProgressConsent: result.saveProgressConsent, newsConsent: result.newsConsent });
        optIn = result.saved === true && result.saveProgressConsent === true;
        return result;
      });
    }
    function setCertificateConsent(consent) {
      if (consent !== true && consent !== false) return Promise.reject(new Error('Informe uma escolha explícita para emitir certificado.'));
      return call('mfSetCertificateConsent', { sessionToken, consent });
    }
    function setCertificateDisplayConsent(consent) {
      if (consent !== true && consent !== false) return Promise.reject(new Error('Informe uma escolha explícita para exibição pública.'));
      return call('mfSetCertificateDisplayConsent', { sessionToken, consent });
    }
    function revokeCertificateDisplayByToken(token) {
      const clean = cleanString(token, 128);
      if (!/^[a-f0-9]{64}$/i.test(clean)) return Promise.reject(new Error('Informe a credencial reservada de revogação.'));
      return transport.request('mfRevokeCertificateDisplayByToken', { revocationToken: clean });
    }
    function getProfile() { return call('mfGetStudentProfile', { sessionToken }); }
    function getContactMaterialsConsent() { return call('mfGetContactMaterialsConsent', { sessionToken }); }
    function saveCourseProgress(courseId, progress) {
      const base = coursePayload(courseId);
      return call('mfSaveCourseProgress', Object.assign(base, { progress: whitelistProgress(progress) }));
    }
    function getCourseProgress(courseId) { return call('mfGetCourseProgress', coursePayload(courseId)); }
    function authenticatedCoursePayload(courseId) {
      if (!validCourse(courseId)) throw new Error('courseId obrigatório.');
      const token = authenticatedToken(sessionToken);
      return payloadBase(token, settings.frontId, courseId);
    }
    function startModuleQuiz(courseId, moduleNumber) {
      if (!validModuleNumber(moduleNumber)) return Promise.reject(new Error('moduleNumber inválido.'));
      return transport.request('mfStartModuleQuiz', Object.assign(authenticatedCoursePayload(courseId), { moduleNumber }));
    }
    function submitModuleQuiz(courseId, attemptToken, answerOptionIndex) {
      let token;
      try { token = validAttemptToken(attemptToken); } catch (error) { return Promise.reject(error); }
      if (!Number.isSafeInteger(answerOptionIndex) || answerOptionIndex < 0) return Promise.reject(new Error('answerOptionIndex inválido.'));
      return transport.request('mfSubmitModuleQuiz', Object.assign(authenticatedCoursePayload(courseId), { attemptToken: token, answerOptionIndex }));
    }
    function saveCertificateEvidence(courseId, books) {
      let cleanBooks;
      try { cleanBooks = whitelistBooks(books); } catch (error) { return Promise.reject(error); }
      return transport.request('mfSaveCertificateEvidence', Object.assign(authenticatedCoursePayload(courseId), { books: cleanBooks }));
    }
    function getCourseCertificationStatus(courseId) { return transport.request('mfGetCourseCertificationStatus', authenticatedCoursePayload(courseId)); }
    function getFinalAvailabilityReadOnly(courseId) {
      const cleanCourseId = cleanString(courseId, 120);
      if (!validCourse(cleanCourseId)) return Promise.reject(new Error('courseId obrigatório.'));
      if (finalAvailabilityRequests.has(cleanCourseId)) return finalAvailabilityRequests.get(cleanCourseId);
      const request = transport.request('mfGetFinalAvailabilityReadOnly', { frontId: cleanString(settings.frontId, 40).toLowerCase(), courseId: cleanCourseId })
        .finally(() => { finalAvailabilityRequests.delete(cleanCourseId); });
      finalAvailabilityRequests.set(cleanCourseId, request);
      return request;
    }
    function getFinalAssessment(courseId) {
      const payload = authenticatedCoursePayload(courseId);
      return transport.request('mfGetFinalAssessment', payload);
    }
    function startFinalAssessment(courseId) {
      const sessionAtStart = authenticatedToken(sessionToken);
      const generationAtStart = sessionGeneration;
      return transport.request('mfStartFinalAssessment', Object.assign(payloadBase(sessionAtStart, settings.frontId, courseId), {})).then((result) => {
        if (generationAtStart !== sessionGeneration || sessionAtStart !== authenticatedToken(sessionToken)) throw new Error('A sessão mudou durante o início da avaliação; tente iniciar novamente.');
        const token = result && (result.attemptToken || result.attempt_token);
        if (!validAttemptToken(token)) throw new Error('O servidor não retornou uma tentativa válida.');
        finalAttemptBindings.set(token, { sessionToken: sessionAtStart, courseId: cleanString(courseId, 120) });
        return result;
      });
    }
    function submitFinalAssessment(courseId, attemptToken, fields) {
      let token, cleanFields;
      try { token = validAttemptToken(attemptToken); cleanFields = whitelistFinalFields(fields); } catch (error) { return Promise.reject(error); }
      const binding = finalAttemptBindings.get(token);
      if (!binding || binding.sessionToken !== authenticatedToken(sessionToken) || binding.courseId !== cleanString(courseId, 120)) return Promise.reject(new Error('Tentativa inválida para a sessão atual.'));
      finalAttemptBindings.delete(token);
      return transport.request('mfSubmitFinalAssessment', Object.assign(authenticatedCoursePayload(courseId), cleanFields, { attemptToken: token }));
    }
    function consentLearning() { return call('mfConsentLearning', { sessionToken, consent: true }); }
    function getLearningState() { return call('mfGetLearningState', { sessionToken, frontId: settings.frontId }); }
    function saveLearningState(state, expectedRevision) {
      return call('mfSaveLearningState', { sessionToken, frontId: settings.frontId, expectedRevision: expectedRevision == null ? 0 : expectedRevision, state });
    }
    function issueCourseCertificate(courseId, printedName, certificateConsent, progress) {
      const fullName = cleanString(printedName, 120);
      if (certificateConsent !== true) return Promise.reject(new Error('Consentimento explícito do certificado necessário.'));
      if (fullName.split(/\s+/).filter(Boolean).length < 2) return Promise.reject(new Error('Informe o nome completo para o certificado.'));
      if (!validCourse(courseId)) return Promise.reject(new Error('courseId obrigatório.'));
      if (!sessionToken) return Promise.reject(new Error('Sessão autenticada necessária.'));
      // A escolha precisa ter sido registrada explicitamente antes; o backend verifica o consentimento atual.
      return transport.request(API_ROUTE_BY_METHOD.issueCourseCertificate, Object.assign(authenticatedCoursePayload(courseId), { printedName: fullName }));
    }
    function validateCourseCertificate(serial) { return transport.request('mfValidateCourseCertificate', { serial: cleanString(serial, 120) }); }
    function deleteMultiFrontData(confirmation) {
      if (!sessionToken) return Promise.reject(new Error('Sessão autenticada necessária para apagar os dados multifrente.'));
      if (confirmation !== DELETE_CONFIRMATION) return Promise.reject(new Error('Digite a confirmação exata: APAGAR MULTIFRENTE.'));
      return call('mfDeleteMultiFrontData', { sessionToken, confirmation: DELETE_CONFIRMATION }).then((result) => {
        setOptIn(false);
        return result;
      });
    }
    return { channel: CHANNEL, frontId: settings.frontId, isEnabled: transport.enabled, isOptedIn: () => optIn, setOptIn, setSessionToken, clearSession, getSessionToken: () => sessionToken, getAccountState: () => accountState, requestRegistrationCode, registerAccount, requestEmailCode, confirmEmailCode, load, saveProfile, setContactMaterialsConsent, setConsentPreferences, getContactMaterialsConsent, setCertificateConsent, setCertificateDisplayConsent, revokeCertificateDisplayByToken, getProfile, saveCourseProgress, getCourseProgress, startModuleQuiz, submitModuleQuiz, saveCertificateEvidence, getCourseCertificationStatus, getFinalAvailabilityReadOnly, getFinalAssessment, startFinalAssessment, submitFinalAssessment, consentLearning, getLearningState, saveLearningState, issueCourseCertificate, validateCourseCertificate, deleteMultiFrontData, dispose: transport.dispose, hasIframe: transport.hasFrame, getTargetOrigin: transport.getTargetOrigin };
  }
  return { CHANNEL, FRONTS: Array.from(FRONTS), DEFAULT_BRIDGE_ORIGIN, PROFILE_KEYS, PROGRESS_KEYS, DELETE_CONFIRMATION, API_ROUTE_BY_METHOD, SUPPORTED_ACTIONS: Array.from(ACTIONS), whitelistProfile, whitelistProgress, createTransport, createClient };
});
