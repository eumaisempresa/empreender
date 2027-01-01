/* EU+ Access UI — mantido para integração futura; não montar sem backend validado. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPlusSyncUI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var FRONTS = ['empreender', 'negocio', 'gestor', 'vida', 'missao'];
  var LEGACY_SESSION_KEY = 'euplus:multifront:session:v1';
  var ACCESS_KEY_PREFIX = 'euplus:course-access:v1:';
  var preferenceQueues = typeof WeakMap === 'function' ? new WeakMap() : null;
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function text(v, max) { return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max || 200) : ''; }
  function escapeText(v) { return text(v, 500); }
  function courseId(course) { var c = obj(course); return text(c.course_id || c.courseId || c.id, 120); }
  function sanitizeProfile(raw) { var p = obj(raw); return { firstName: text(p.firstName, 60), currentRole: text(p.currentRole, 120), desiredRole: text(p.desiredRole, 120), email: text(p.email, 254).toLowerCase(), whatsapp: text(p.whatsapp, 30) }; }
  function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email); }
  function validProfile(p) { return !!(p && p.firstName && p.currentRole && p.desiredRole && validEmail(p.email)); }
  function flags(value) { var out = {}; Object.keys(obj(value)).forEach(function (k) { var v = obj(value)[k]; if (v === true || v.concluido === true || v.concluida === true) out[k] = true; }); return out; }
  function mergeRemoteFlags(local, remote) { var a = obj(local), b = obj(remote), result = { modulos: {}, books: {}, avaliacoes: {} }; ['modulos', 'modules', 'books'].forEach(function (g) { var target = g === 'modules' ? 'modulos' : g; Object.assign(result[target], flags(a[g]), flags(b[g])); }); Object.assign(result.avaliacoes, flags(a.avaliacoes || a.miniProva), flags(b.avaliacoes || b.miniProva)); if (a.gestorProfileComplete === true || b.gestorProfileComplete === true) result.gestorProfileComplete = true; return result; }
  function accessStore(storage, frontId) {
    var s = storage || (typeof localStorage !== 'undefined' ? localStorage : null), key = ACCESS_KEY_PREFIX + text(frontId, 40);
    return {
      read: function () { if (!s) return null; try { var v = JSON.parse(s.getItem(key) || 'null'); return v && v.frontId === frontId && v.accessToken ? v : null; } catch (_) { return null; } },
      write: function (v) { if (s) s.setItem(key, JSON.stringify({ frontId: frontId, accessToken: text(v && v.accessToken, 4096), expiresAt: text(v && v.expiresAt, 80) })); },
      clear: function () { if (s) s.removeItem(key); }
    };
  }
  function clearClientSession(client) {
    if (!client) return;
    if (typeof client.setOptIn === 'function' && typeof client.isOptedIn === 'function' && client.isOptedIn()) client.setOptIn(false);
    if (typeof client.clearSession === 'function') client.clearSession();
  }
  function isExpiredAccessError(error, saved) {
    var expiresAt = saved && saved.expiresAt ? Date.parse(saved.expiresAt) : NaN;
    if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) return true;
    var code = text(error && (error.code || error.errorCode || error.name), 80).toLowerCase();
    var message = text(error && error.message || error, 300).toLowerCase();
    return /access[_ -]?expired|token[_ -]?expired|expired|expirad|401|unauthoriz/.test(code + ' ' + message)
      || /invalid[^a-z]+token|token[^a-z]+invalid/.test(code + ' ' + message);
  }
  function clone(value) { try { return JSON.parse(JSON.stringify(value == null ? {} : value)); } catch (_) { return {}; } }
  function same(a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; } }
  function hasGenuineLearningState(value) { var x = obj(value), sections = ['modules', 'books', 'assessments', 'certificates', 'profile', 'journey']; return sections.some(function (key) { var section = x[key]; return section && typeof section === 'object' && Object.keys(section).length > 0; }); }
  function errorText(e) { var message = text(e && e.message || e, 300); if (/tempo esgotado/i.test(message)) return 'A tentativa demorou demais. Tente novamente; se o código já chegou, digite-o sem pedir outro.'; return message || 'Erro desconhecido.'; }
  function createCoordinator(options) {
    var o = options || {}, optedIn = false, closed = false, client = o.client || null;
    var generation = 0, revision = 0, conflict = null, timer = null, queue = Promise.resolve(), activeIdentity = null;
    function requireOptIn() { if (closed) throw new Error('Componente encerrado.'); if (!optedIn) throw new Error('Cadastro e consentimento necessários antes de sincronizar.'); }
    function getCourses() { return typeof o.getCourses === 'function' ? (o.getCourses() || []) : []; }
    function localState() { return typeof o.getState === 'function' ? clone(o.getState() || {}) : {}; }
    function optIn() { if (closed) throw new Error('Componente encerrado.'); optedIn = true; generation += 1; if (client && typeof client.setOptIn === 'function') client.setOptIn(true); return true; }
    function setIdentity(identity) {
      if (closed) throw new Error('Componente encerrado.');
      var next = text(identity, 4096);
      if (!next) throw new Error('Identidade da conta ausente.');
      if (activeIdentity && activeIdentity !== next) {
        generation += 1; conflict = null;
        if (timer) { clearTimeout(timer); timer = null; }
        if (typeof o.clearState === 'function') o.clearState();
      }
      activeIdentity = next; optedIn = true; generation += 1;
      if (client && typeof client.setOptIn === 'function') client.setOptIn(true);
      return next;
    }
    function optOut(preserveClientSession) { generation += 1; activeIdentity = null; optedIn = false; conflict = null; if (timer) { clearTimeout(timer); timer = null; } if (!preserveClientSession && client && typeof client.setOptIn === 'function' && client.isOptedIn && client.isOptedIn()) client.setOptIn(false); }
    function enqueue(fn) { var run = queue.then(fn, fn); queue = run.catch(function () {}); return run; }
    function conflictError(message, state, rev) { return Object.assign(new Error(message), { conflict: true, state: clone(state || {}), revision: rev }); }
    function currentGeneration(g) { return !closed && g === generation && optedIn; }
    function guardedReplaceState(state, g) {
      if (!currentGeneration(g) || typeof o.replaceState !== 'function') return Promise.resolve({ stale: true });
      var result;
      try {
        // The adapter contract must check this guard immediately before mutating state.
        result = o.replaceState(clone(state), function () { return currentGeneration(g); });
      } catch (error) {
        return Promise.reject(error);
      }
      return Promise.resolve(result).then(function (ok) {
        if (!currentGeneration(g)) return { stale: true };
        if (ok === false) throw new Error('O andamento remoto não foi aplicado.');
        return { applied: true };
      });
    }
    function saveCourseSnapshots() {
      if (!client || typeof client.saveCourseProgress !== 'function' || typeof o.getProgress !== 'function') return Promise.resolve();
      var courses = getCourses();
      return Promise.all(courses.map(function (course) {
        var id = courseId(course);
        if (!id) return Promise.resolve();
        var progress;
        try { progress = o.getProgress(course); } catch (error) { return Promise.reject(error); }
        return Promise.resolve(client.saveCourseProgress(id, progress));
      }));
    }
    function saveSnapshot(snapshot, expected) {
      requireOptIn(); var sent = clone(snapshot), g = generation;
      return Promise.resolve(client.saveLearningState(sent, expected)).then(function (result) {
        if (g !== generation || !optedIn) return { stale: true };
        if (result && result.conflict === true) { conflict = { localState: sent, remoteState: clone(result.state || {}), remoteRevision: result.revision }; return Promise.reject(conflictError('Conflito de versão; escolha local ou remoto.', result.state, result.revision)); }
        if (!result || result.saved !== true) throw new Error('Salvamento não confirmado pelo servidor.');
        revision = result.revision == null ? expected : result.revision;
        var current = same(localState(), sent);
        var courseSave = current ? saveCourseSnapshots() : Promise.resolve();
        if (current && typeof o.onSaved === 'function') o.onSaved({ saved: true, revision: revision });
        if (!current && optedIn && !conflict) scheduleAutosave();
        return courseSave.then(function () { return current ? { saved: true, revision: revision } : { saved: false, superseded: true, revision: revision }; });
      });
    }
    function fullSync() {
      requireOptIn();
      if (!client || typeof client.getLearningState !== 'function' || typeof client.saveLearningState !== 'function') return Promise.reject(new Error('Sincronização não configurada.'));
      var g = generation;
      return enqueue(function () { if (g !== generation || !optedIn) return Promise.resolve({ stale: true }); return Promise.resolve(client.getLearningState()).then(function (remote) {
        if (g !== generation) return { stale: true };
        var local = localState(), found = remote && remote.found === true, remoteState = found ? (remote.state || {}) : null;
        revision = found ? (remote.revision || 0) : 0;
        if (found && !hasGenuineLearningState(local)) {
          if (typeof o.replaceState !== 'function') return Promise.reject(new Error('Restauração local indisponível.'));
          return guardedReplaceState(remoteState, g).then(function (result) {
            if (result.stale) return result;
            if (same(localState(), remoteState)) {
              if (typeof o.onSaved === 'function') o.onSaved({ saved: true, restored: true, revision: revision });
            } else if (optedIn && !conflict) scheduleAutosave();
            return { restored: true, saved: true, revision: revision, courses: getCourses().length };
          });
        }
        if (found && !same(local, remoteState)) { conflict = { localState: local, remoteState: clone(remoteState), remoteRevision: revision }; return Promise.reject(conflictError('Há versões diferentes. Escolha qual manter.', remoteState, revision)); }
        return saveSnapshot(local, revision).then(function (result) { return result.stale || result.saved !== true ? result : { saved: true, revision: result.revision, courses: getCourses().length }; });
      }); });
    }
    function scheduleAutosave() { if (closed || !optedIn || conflict || timer) return; timer = setTimeout(function () { timer = null; flushAutosave(); }, Number(o.debounceMs) || 220); }
    function flushAutosave() { if (closed || !optedIn || conflict) return Promise.resolve({ skipped: true }); var g = generation; return enqueue(function () { if (g !== generation || !optedIn || conflict) return { stale: true }; return saveSnapshot(localState(), revision); }); }
    function onLearningChange(event) { var d = event && event.detail || {}; if (!closed && optedIn && d.requiresConsent !== true) scheduleAutosave(); }
    function resolveConflict(choice) {
      if (!conflict) return Promise.reject(new Error('Não há conflito pendente.'));
      var c = conflict, current = localState();
      if (choice === 'remote') {
        if (!same(current, c.localState)) return Promise.reject(new Error('O andamento local mudou; escolha novamente.'));
        if (typeof o.replaceState !== 'function') return Promise.reject(new Error('Restauração local indisponível.'));
        var g = generation;
        return guardedReplaceState(c.remoteState, g).then(function (result) { if (result.stale) return result; conflict = null; return { choice: 'remote' }; });
      }
      if (choice !== 'local') return Promise.reject(new Error('Escolha local ou remoto.'));
      return enqueue(function () { return saveSnapshot(localState(), c.remoteRevision).then(function (result) { conflict = null; return { choice: 'local', revision: result.revision }; }); });
    }
    var target = o.eventTarget || (typeof window !== 'undefined' ? window : null);
    if (target && target.addEventListener) target.addEventListener('euplus:learning-change', onLearningChange);
    function close() {
      if (closed) return;
      closed = true; optOut();
      if (target && target.removeEventListener) target.removeEventListener('euplus:learning-change', onLearningChange);
      if (client && typeof client.dispose === 'function') client.dispose();
    }
    return { isOptedIn: function () { return optedIn; }, optIn: optIn, setIdentity: setIdentity, optOut: optOut, syncAll: fullSync, flushAutosave: flushAutosave, resolveConflict: resolveConflict, close: close };
  }
  function mount(options) {
    var o = options || {}, root = o.root, client = o.client || null;
    var coordinator = createCoordinator(o), doc, target;
    if (!root || typeof root.appendChild !== 'function') throw new Error('root é obrigatório.');
    root.innerHTML = '';
    doc = root.ownerDocument;
    target = o.eventTarget || (doc && doc.defaultView) || null;
    var panel = doc.createElement('section');
    panel.className = 'euplus-sync-panel euplus-access-panel';
    panel.setAttribute('aria-labelledby', 'euplus-sync-title');
    panel.innerHTML = '<div class="euplus-sync-head"><div><p class="euplus-eyebrow">EU+ · acesso à trilha</p><h2 id="euplus-sync-title"></h2></div><span class="euplus-account-badge" data-badge hidden></span></div>' +
      '<p class="euplus-lead">Estudar é aberto, sem conta e sem código. O cadastro é opcional.</p>' +
      '<p class="euplus-help">Você pode continuar estudando neste dispositivo ou criar uma conta para escolher se deseja salvar seu progresso.</p>' +
      '<div data-entry><div class="euplus-form-actions"><button type="button" class="euplus-primary" data-action="study">Continuar estudando</button><button type="button" class="euplus-secondary" data-action="open-register">Criar cadastro opcional</button><button type="button" class="euplus-secondary" data-action="open-login">Entrar</button></div></div>' +
      '<form data-register hidden><h3>Cadastro opcional</h3><label>Primeiro nome<input name="firstName" autocomplete="given-name" maxlength="60" required></label><label>Cargo atual<input name="currentRole" maxlength="120" required></label><label>Cargo desejado<input name="desiredRole" maxlength="120" required></label><label>E-mail<input name="email" type="email" autocomplete="email" maxlength="254" required></label><p class="euplus-help">Etapa 1 de 3: informe um e-mail válido. Depois solicite o código; a criação só ocorre após validar os 6 dígitos recebidos.</p><label>Código de cadastro<input name="registrationCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"><span>Etapa 2 de 3: solicite o código e informe exatamente os 6 dígitos.</span></label><label>WhatsApp <span>(opcional)</span><input name="whatsapp" type="tel" autocomplete="tel" maxlength="30"></label><p class="euplus-help">Etapa 3 de 3: crie a conta. As quatro escolhas abaixo são opcionais e começam desmarcadas. Recusar qualquer uma não impede estudar nem criar a conta.</p><label class="euplus-consent-check"><input type="checkbox" name="saveProgress"><span>Quero salvar meu progresso, Books, respostas e textos na conta (opcional).</span></label><label class="euplus-consent-check"><input type="checkbox" name="materialsOptIn"><span>Autorizo receber novidades por e-mail (opcional).</span></label><label class="euplus-consent-check"><input type="checkbox" name="certificateIssueConsent"><span>Li e aceito os termos de emissão do certificado (opcional; não é necessário para estudar ou criar a conta). <a href="https://ails.eumaisempresa.com.br/privacidade/" target="_blank" rel="noopener noreferrer">Consultar os termos (seção 4)</a></span></label><label class="euplus-consent-check"><input type="checkbox" name="certificateDisplayConsent"><span>Autorizo separadamente a exibição pública do certificado (opcional; distinta do aceite de emissão).</span></label><div class="euplus-form-actions"><button type="button" class="euplus-primary" data-action="request-registration-code">Enviar código</button><button type="button" class="euplus-secondary" data-action="create-registration">Criar cadastro</button><button type="button" class="euplus-secondary" data-action="cancel">Voltar</button></div></form>' +
      '<form data-login hidden><h3>Entrar</h3><label>E-mail<input name="email" type="email" autocomplete="email" maxlength="254" required></label><label>Código de login<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"></label><div class="euplus-form-actions"><button type="submit" class="euplus-primary">Enviar código / entrar</button><button type="button" class="euplus-secondary" data-action="cancel">Voltar</button></div></form>' +
      '<div data-account hidden><strong data-account-label></strong><div data-certificate-consents hidden><p class="euplus-help">Consentimentos de certificado</p><p data-certificate-issue-status role="status"></p><button type="button" class="euplus-secondary" data-action="retry-certificate-issue" hidden>Repetir emissão</button><p data-certificate-display-status role="status"></p><button type="button" class="euplus-secondary" data-action="retry-certificate-display" hidden>Repetir exibição pública</button></div><label class="euplus-consent-check"><input type="checkbox" data-save-progress><span>Autorizo salvar meu progresso, Books e respostas nesta conta (opcional).</span></label><label class="euplus-consent-check"><input type="checkbox" data-news><span>Autorizo receber novidades por e-mail (opcional).</span></label><button type="button" class="euplus-secondary" data-action="save-news">Salvar preferência</button><button type="button" class="euplus-secondary" data-action="logout">Sair da conta</button></div>' +
      '<div class="euplus-status" data-status role="status" aria-live="polite"></div>';
    root.appendChild(panel);
    panel.querySelector('#euplus-sync-title').textContent = text(o.title || 'Acesso e andamento opcional', 120);
    var entry = panel.querySelector('[data-entry]'), registerForm = panel.querySelector('[data-register]'), loginForm = panel.querySelector('[data-login]'), account = panel.querySelector('[data-account]'), status = panel.querySelector('[data-status]'), epoch = 0, destroyed = false, registrationRequested = false, registrationRequestedEmail = '', loginRequestedEmail = '', registrationBusy = false, loggedIn = false, accountIdentity = null, certificateChoices = { issue: false, display: false }, preferenceGeneration = 0, preferenceQueue = preferenceQueues && client && typeof client === 'object' ? (preferenceQueues.get(client) || Promise.resolve()) : Promise.resolve();
    function say(message, error) { status.textContent = escapeText(message); status.className = 'euplus-status' + (error ? ' is-error' : ''); }
    function current(e) { return !destroyed && e === epoch; }
    function showEntry() { entry.hidden = false; registerForm.hidden = true; loginForm.hidden = true; account.hidden = true; panel.querySelector('[data-badge]').hidden = true; }
    function showAccount() { entry.hidden = true; registerForm.hidden = true; loginForm.hidden = true; account.hidden = false; panel.querySelector('[data-badge]').hidden = false; panel.querySelector('[data-badge]').textContent = 'Conta ativa'; }
    function resetForms() { if (registerForm.reset) registerForm.reset(); if (loginForm.reset) loginForm.reset(); registrationRequested = false; registrationRequestedEmail = ''; loginRequestedEmail = ''; updateRegistrationActions(); }
    function setRegistrationBusy(value) {
      registrationBusy = value === true;
      registerForm.querySelectorAll('[data-action="request-registration-code"], [data-action="create-registration"]').forEach(function (button) {
        button.disabled = registrationBusy;
      });
    }
    function updateRegistrationActions() {
      var email = text(registerForm.elements.email.value, 254).toLowerCase();
      if (registrationRequestedEmail && registrationRequestedEmail !== email) { registrationRequested = false; registrationRequestedEmail = ''; }
      var code = text(registerForm.elements.registrationCode.value, 12).replace(/\s/g, '');
      var request = registerForm.querySelector('[data-action="request-registration-code"]');
      var create = registerForm.querySelector('[data-action="create-registration"]');
      request.disabled = !validEmail(email) || registrationBusy;
      create.disabled = !registrationRequested || !/^\d{6}$/.test(code) || registrationBusy;
    }
    function registrationCodeMessage(result) {
      var r = obj(result);
      return r.sent === true || r.codeSent === true || r.registrationCodeSent === true
        ? 'A solicitação foi confirmada pelo serviço. Confira o e-mail e digite o código recebido.'
        : 'Solicitação processada. Confira o e-mail e, quando receber o código, digite os 6 dígitos para criar o cadastro.';
    }
    function registerProfile() {
      return sanitizeProfile({ firstName: registerForm.elements.firstName.value, currentRole: registerForm.elements.currentRole.value, desiredRole: registerForm.elements.desiredRole.value, email: registerForm.elements.email.value, whatsapp: registerForm.elements.whatsapp.value });
    }
    function requestRegistrationCode() {
      var profile = registerProfile();
      if (!validProfile(profile)) return say('Preencha o nome, os dois cargos e um e-mail válido.', true);
      if (!client || !client.isEnabled || typeof client.requestRegistrationCode !== 'function') return say('Envio de código não configurado nesta cópia.', true);
      if (registrationBusy) return;
      var e = ++epoch;
      setRegistrationBusy(true);
      say('Solicitando o código de cadastro…');
      return Promise.resolve().then(function () { return client.requestRegistrationCode(profile.email); }).then(function (result) {
        if (current(e)) { registrationRequested = true; registrationRequestedEmail = profile.email; updateRegistrationActions(); say(registrationCodeMessage(result)); }
      }).catch(function (x) {
        if (current(e)) say('Não foi possível solicitar o código: ' + errorText(x), true);
      }).finally(function () { if (current(e)) { setRegistrationBusy(false); updateRegistrationActions(); } });
    }
    function createRegistration() {
      var profile = registerProfile();
      var code = text(registerForm.elements.registrationCode.value, 12).replace(/\s/g, '');
      if (!validProfile(profile)) return say('Preencha o nome, os dois cargos e um e-mail válido.', true);
      if (!registrationRequested) return say('Solicite o código antes de criar o cadastro.', true);
      if (registrationRequestedEmail !== profile.email) return say('Solicite novamente o código para este e-mail antes de criar o cadastro.', true);
      if (!/^\d{6}$/.test(code)) return say('Digite os 6 dígitos do código recebido antes de criar o cadastro.', true);
      if (!client || !client.isEnabled || typeof client.registerAccount !== 'function') return say('Criação de cadastro não configurada nesta cópia.', true);
      if (registrationBusy) return;
      var e = ++epoch;
      setRegistrationBusy(true);
      say('Criando seu cadastro…');
      var issueConsent = registerForm.elements.certificateIssueConsent.checked, displayConsent = registerForm.elements.certificateDisplayConsent.checked;
      return Promise.resolve().then(function () { return client.registerAccount(profile.email, code, profile, registerForm.elements.saveProgress.checked, registerForm.elements.materialsOptIn.checked); }).then(function (r) {
        if (current(e)) activateAccount(r, true, registerForm.elements.saveProgress.checked, { issue: issueConsent, display: displayConsent });
      }).catch(function (x) {
        if (current(e)) say('Não foi possível concluir o cadastro: ' + errorText(x), true);
      }).finally(function () { if (current(e)) { setRegistrationBusy(false); updateRegistrationActions(); } });
    }
    function emitAccessMode(mode, identity, isNewAccount) {
      if (!target || typeof target.dispatchEvent !== 'function' || typeof target.CustomEvent !== 'function') return;
      target.dispatchEvent(new target.CustomEvent('euplus:access-mode-changed', { detail: { mode: mode, frontId: text(o.frontId, 40), identityKey: text(identity, 4096), isNewAccount: isNewAccount === true } }));
    }
    function clearLocalState() { if (typeof o.clearState === 'function') { try { o.clearState(); } catch (_) {} } }
    function clearSession(message) {
      epoch += 1;
      coordinator.optOut(true);
      // Compatibilidade documental: coordinator.optOut(); client.setOptIn(false)
      clearLocalState();
      clearClientSession(client);
      loggedIn = false; accountIdentity = null;
      resetForms(); showEntry();
      emitAccessMode('temporary', '', false);
      say(message || 'Sessão encerrada. Você pode continuar estudando ou entrar novamente.');
    }
    function certificateResponseConfirmed(result, expected, field) { var r = obj(result); return r.saved === true && r[field] === expected; }
    function saveCertificateConsent(kind, e) {
      var requested = certificateChoices[kind], method = kind === 'issue' ? 'setCertificateConsent' : 'setCertificateDisplayConsent', label = kind === 'issue' ? 'emissão' : 'exibição pública', line = panel.querySelector('[data-certificate-' + kind + '-status]'), retry = panel.querySelector('[data-action="retry-certificate-' + kind + '"]');
      if (!requested || !current(e)) return Promise.resolve({ skipped: true });
      if (!client || typeof client[method] !== 'function' || typeof client.getSessionToken !== 'function' || !client.getSessionToken()) { line.textContent = 'Não foi possível registrar o consentimento de ' + label + ': integração indisponível.'; retry.hidden = false; return Promise.resolve({ failed: true }); }
      line.textContent = 'Registrando consentimento de ' + label + '…';
      return Promise.resolve().then(function () { return client[method](true); }).then(function (result) {
        if (!current(e)) return result;
        if (certificateResponseConfirmed(result, true, kind === 'issue' ? 'certificateConsent' : 'certificateDisplayConsent')) { line.textContent = 'Consentimento de ' + label + ' confirmado pelo servidor.'; retry.hidden = true; }
        else { line.textContent = 'O servidor não confirmou o consentimento de ' + label + '; nada foi considerado registrado.'; retry.hidden = false; }
        return result;
      }).catch(function () { if (current(e)) { line.textContent = 'Não foi possível registrar o consentimento de ' + label + '.'; retry.hidden = false; } return { failed: true }; });
    }
    function registerCertificateConsents(choices, e) {
      certificateChoices = { issue: choices && choices.issue === true, display: choices && choices.display === true };
      var box = panel.querySelector('[data-certificate-consents]');
      box.hidden = !(certificateChoices.issue || certificateChoices.display);
      if (certificateChoices.issue) saveCertificateConsent('issue', e);
      if (certificateChoices.display) saveCertificateConsent('display', e);
    }
    function activateAccount(result, isNew, saveRequested, choices) {
      var r = obj(result), resultState = obj(r.state), clientState = client && typeof client.getAccountState === 'function' ? obj(client.getAccountState()) : {}, state = Object.assign({}, clientState, resultState), canSync = state.saveProgressConsent === true || r.saveProgressConsent === true;
      var identity = text(r.accountId || r.accountEmail || r.email || (client && typeof client.getSessionToken === 'function' ? client.getSessionToken() : ''), 4096);
      if (!identity) { say('Conta ativa sem identidade verificável.', true); return; }
      if (accountIdentity && accountIdentity !== identity) clearLocalState();
      accountIdentity = identity;
      if (canSync) coordinator.setIdentity(identity); else coordinator.optOut(true);
      loggedIn = true; showAccount();
      emitAccessMode('account', identity, isNew);
      panel.querySelector('[data-account-label]').textContent = canSync ? 'Conta ativa. O andamento será salvo quando sincronizado.' : 'Conta ativa. O andamento permanece somente neste navegador porque o salvamento não foi autorizado.';
      say(canSync ? (isNew ? 'Cadastro criado; sincronizando…' : 'Login concluído; verificando andamento…') : 'Conta ativa sem sincronização de andamento.');
      var e = epoch;
      panel.querySelector('[data-save-progress]').checked = state.saveProgressConsent === true;
      panel.querySelector('[data-news]').checked = state.newsConsent === true;
      registerCertificateConsents(choices, e);
      if (canSync) coordinator.syncAll().then(function (x) { if (current(e) && x && x.saved) say(isNew ? 'Cadastro criado e andamento sincronizado.' : 'Login concluído e andamento sincronizado.'); }).catch(function (x) { if (current(e)) { if (isExpiredAccessError(x)) clearSession('A sessão da conta expirou ou é inválida. Você pode entrar novamente.'); else say('Conta ativa; sincronização não confirmada: ' + errorText(x), true); } });
    }
    panel.querySelector('[data-action="study"]').addEventListener('click', function () { say('Você pode estudar sem conta e sem código.'); });
    panel.querySelector('[data-action="open-register"]').addEventListener('click', function () { entry.hidden = true; registerForm.hidden = false; loginForm.hidden = true; registerForm.elements.firstName.focus(); });
    panel.querySelector('[data-action="open-login"]').addEventListener('click', function () { entry.hidden = true; registerForm.hidden = true; loginForm.hidden = false; loginForm.elements.email.focus(); });
    panel.querySelectorAll('[data-action="cancel"]').forEach(function (b) { b.addEventListener('click', function () { resetForms(); showEntry(); say(''); }); });
    panel.querySelector('[data-action="request-registration-code"]').addEventListener('click', requestRegistrationCode);
    panel.querySelector('[data-action="create-registration"]').addEventListener('click', createRegistration);
    registerForm.querySelectorAll('input').forEach(function (input) { input.addEventListener('input', updateRegistrationActions); });
    updateRegistrationActions();
    panel.querySelector('[data-action="retry-certificate-issue"]').addEventListener('click', function () { saveCertificateConsent('issue', epoch); });
    panel.querySelector('[data-action="retry-certificate-display"]').addEventListener('click', function () { saveCertificateConsent('display', epoch); });
    registerForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var code = text(registerForm.elements.registrationCode.value, 12).replace(/\s/g, '');
      return code ? createRegistration() : requestRegistrationCode();
    });
    loginForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var email = text(loginForm.elements.email.value, 254).toLowerCase(), code = text(loginForm.elements.code.value, 12).replace(/\s/g, '');
      if (!validEmail(email)) return say('Confira o endereço de e-mail.', true);
      if (!client || !client.isEnabled || typeof client.requestEmailCode !== 'function' || typeof client.confirmEmailCode !== 'function') return say('Login não configurado nesta cópia.', true);
      var e = ++epoch;
      if (!/^\d{6}$/.test(code) || loginRequestedEmail !== email) { say('Enviando o código de login…'); return Promise.resolve(client.requestEmailCode(email)).then(function () { if (current(e)) { loginRequestedEmail = email; say('Código de login enviado. Digite os 6 dígitos e envie novamente.'); } }).catch(function (x) { if (current(e)) say('Não foi possível enviar o código: ' + errorText(x), true); }); }
      say('Validando o código de login…');
      Promise.resolve(client.confirmEmailCode(email, code)).then(function (r) { if (current(e)) activateAccount(r, false, false); }).catch(function (x) { if (current(e)) say('Código de login não validado: ' + errorText(x), true); });
    });
    var preferenceButton = panel.querySelector('[data-action="save-news"]'), preferenceControls = [panel.querySelector('[data-save-progress]'), panel.querySelector('[data-news]'), preferenceButton], preferenceBusy = false;
    function setPreferenceBusy(value) { preferenceBusy = value === true; preferenceControls.forEach(function (control) { control.disabled = preferenceBusy; }); }
    preferenceButton.addEventListener('click', function () {
      var e = epoch, identity = accountIdentity, request = ++preferenceGeneration, saveProgress = panel.querySelector('[data-save-progress]').checked, consent = panel.querySelector('[data-news]').checked;
      if (preferenceBusy) return;
      if (!client || typeof client.setConsentPreferences !== 'function') return say('Preferência não configurada nesta cópia.', true);
      setPreferenceBusy(true);
      say('Salvando sua preferência…');
      var run = preferenceQueue.then(function () { return client.setConsentPreferences(saveProgress, consent); });
      preferenceQueue = run.catch(function () {});
      if (preferenceQueues && client && typeof client === 'object') preferenceQueues.set(client, preferenceQueue);
      run.then(function (result) {
        if (!current(e) || request !== preferenceGeneration || accountIdentity !== identity) return;
        var confirmed = obj(result).saved === true
          && obj(result).saveProgressConsent === saveProgress
          && obj(result).newsConsent === consent;
        if (!confirmed) return say('Preferência não confirmada pelo servidor.', true);
        if (obj(result).saveProgressConsent === true) coordinator.setIdentity(accountIdentity);
        else coordinator.optOut(true);
        emitAccessMode('account', accountIdentity, false);
        say(consent ? 'Autorização registrada.' : 'Autorização removida.');
      }).catch(function (x) { if (current(e) && request === preferenceGeneration && accountIdentity === identity) say('Preferência não salva: ' + errorText(x), true); }).finally(function () { if (current(e) && request === preferenceGeneration && accountIdentity === identity) setPreferenceBusy(false); });
    });
    panel.querySelector('[data-action="logout"]').addEventListener('click', function () { clearSession('Você saiu da conta. Você pode continuar estudando ou entrar novamente.'); });
    o.onSaved = function (r) { if (r && r.saved === true) say(r.restored === true ? 'Andamento recuperado da conta.' : 'Andamento salvo na conta.'); };
    return { coordinator: coordinator, panel: panel, access: null, destroy: function () { if (destroyed) return; destroyed = true; epoch += 1; coordinator.close(); panel.remove(); } };
  }
  return { FRONTS: FRONTS, LEGACY_SESSION_KEY: LEGACY_SESSION_KEY, ACCESS_KEY_PREFIX: ACCESS_KEY_PREFIX, courseId: courseId, sanitizeProfile: sanitizeProfile, validProfile: validProfile, hasGenuineLearningState: hasGenuineLearningState, mergeRemoteFlags: mergeRemoteFlags, accessStore: accessStore, createCoordinator: createCoordinator, mount: mount };
});
