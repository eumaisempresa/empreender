/* EU+ access adapter: conteúdo público; integração opcional e desabilitada sem backend validado. */
(function (root) {
  'use strict';
  var script = document.currentScript, frontId = script && script.dataset.frontId, rootNode = document.getElementById('euplus-sync-root');
  var enabled = root.EUPlusMF_STAGING_ENABLED === true;
  var certificateEnabled = root.EUPlusMF_CERTIFICATE_ENABLED === true;

  function runBridgeReadyPreflight() {
    try { if (new URLSearchParams(root.location.search || '').get('euplusBridgePreflight') !== 'ready-only') return; } catch (_) { return; }
    if (document.getElementById('euplus-bridge-preflight')) return;
    var status = document.createElement('p');
    status.id = 'euplus-bridge-preflight';
    status.setAttribute('role', 'status');
    status.textContent = 'Preflight somente de handshake: nenhuma chamada de conta ou certificado será feita.';
    (document.body || document.documentElement).appendChild(status);
    if (!root.EUPlusCourseClient || typeof root.EUPlusCourseClient.createTransport !== 'function') { status.textContent = 'Cliente de ponte indisponível; nenhuma RPC foi enviada.'; return; }
    var probe = root.EUPlusCourseClient.createTransport({ enabled: enabled, bridgeUrl: root.EUPlusMF_BRIDGE_URL || '', bridgeOrigin: root.EUPlusMF_BRIDGE_ORIGIN || '', window: root, document: document });
    if (!probe.enabled) { status.textContent = 'Ponte desabilitada ou URL/origem inválida; nenhum iframe ou RPC foi usado.'; probe.dispose(); return; }
    probe.checkReady(15000).then(function (origin) { status.textContent = 'Handshake ready confirmado. Pai: ' + root.location.origin + '; origem da ponte: ' + origin + '. Nenhuma RPC foi enviada.'; probe.dispose(); }, function (error) { status.textContent = 'Handshake ready não confirmado: ' + (error && error.message || 'sem detalhe') + '. Nenhuma RPC foi enviada.'; probe.dispose(); });
  }

  function removeCertificateFacade() {
    if (root.EUPlusCertificateClient) {
      try { delete root.EUPlusCertificateClient; } catch (_) { root.EUPlusCertificateClient = undefined; }
    }
  }

  function createCertificateFacade(client) {
    function forward(method, args) {
      if (!client || typeof client[method] !== 'function') return Promise.reject(new Error('Operação de certificado não disponível.'));
      return client[method].apply(client, args);
    }
    return {
      hasSession: function () { return Boolean(client && typeof client.getSessionToken === 'function' && client.getSessionToken()); },
      setCertificateConsent: function (consent) { return forward('setCertificateConsent', [consent]); },
      setCertificateDisplayConsent: function (consent) { return forward('setCertificateDisplayConsent', [consent]); },
      startModuleQuiz: function (courseId, moduleNumber) { return forward('startModuleQuiz', [courseId, moduleNumber]); },
      submitModuleQuiz: function (courseId, attemptToken, answerOptionIndex) { return forward('submitModuleQuiz', [courseId, attemptToken, answerOptionIndex]); },
      saveCertificateEvidence: function (courseId, books) { return forward('saveCertificateEvidence', [courseId, books]); },
      getFinalAssessment: function (courseId) { return forward('getFinalAssessment', [courseId]); },
      startFinalAssessment: function (courseId) { return forward('startFinalAssessment', [courseId]); },
      submitFinalAssessment: function (courseId, attemptToken, fields) { return forward('submitFinalAssessment', [courseId, attemptToken, fields]); },
      getCourseCertificationStatus: function (courseId) { return forward('getCourseCertificationStatus', [courseId]); },
      issueCourseCertificate: function (courseId, printedName) { return forward('issueCourseCertificate', [courseId, printedName, true]); }
    };
  }

  function mount() {
    runBridgeReadyPreflight();
    removeCertificateFacade();
    if (!rootNode || !root.EUPlusFrontStagingBridge || rootNode.dataset.mounted === 'true') return;
    rootNode.dataset.mounted = 'true';
    if (!enabled) {
      rootNode.innerHTML = '<section class="euplus-sync-panel euplus-access-panel" aria-labelledby="euplus-sync-title"><p class="euplus-eyebrow">EU+ · acesso aberto</p><h2 id="euplus-sync-title">Acesso e andamento</h2><p>Você pode estudar sem cadastro, código ou pagamento. O cadastro e o salvamento em conta ainda não estão disponíveis.</p><p>O progresso e as respostas ficam apenas nesta sessão e serão perdidos ao recarregar ou fechar a página. Você pode imprimir ou salvar o Book em PDF e baixar uma cópia dos dados; esta cópia não pode ser importada automaticamente.</p><p>A solicitação e a emissão de certificados também não estão disponíveis.</p><p><a href="https://ails.eumaisempresa.com.br/privacidade/">Política de privacidade AILs</a></p></section>';
      return;
    }
    var bridge = root.EUPlusFrontStagingBridge;
    var legacyRoot = document.getElementById('euplus-legacy-recovery');
    if (legacyRoot && root.EUPlusLegacyRecovery) root.EUPlusLegacyRecovery.mountLegacyRecovery({
      root: legacyRoot,
      frontId: frontId,
      storage: root.localStorage,
      eventTarget: root,
      getMode: function () { return { mode: bridge.getMode() }; },
      getState: function () { return bridge.getLearningState(); },
      replaceState: function (value, isCurrent) { return bridge.replaceLearningState(value, isCurrent); },
      normalizeLegacy: function (value) { return bridge.normalizeLegacy(value); }
    });
    var client = root.EUPlusCourseClient.createClient({ enabled: enabled, bridgeUrl: root.EUPlusMF_BRIDGE_URL, bridgeOrigin: root.EUPlusMF_BRIDGE_ORIGIN, frontId: frontId, consent: false });
    if (certificateEnabled && typeof client.revokeCertificateDisplayByToken === 'function') {
      root.EUPlusCertificateRevocationClient = {
        revokeCertificateDisplayByToken: function (token) { return client.revokeCertificateDisplayByToken(token); }
      };
    }
    ['issueCourseCertificate', 'issueGuestCourseCertificate'].forEach(function (method) {
      if (!certificateEnabled) return;
      if (typeof client[method] !== 'function') return;
      var issue = client[method];
      client[method] = function () {
        var issuanceIdentity = bridge.getAccountIdentity ? bridge.getAccountIdentity() : '';
        var courseId = arguments[0];
        return issue.apply(client, arguments).then(function (result) {
          if (root.EUPlusCertificateDelivery && typeof root.EUPlusCertificateDelivery.receiveIssueResult === 'function') {
            root.EUPlusCertificateDelivery.receiveIssueResult(result, courseId, issuanceIdentity);
          }
          return result;
        });
      };
    });
    if (certificateEnabled) root.EUPlusCertificateClient = createCertificateFacade(client);
    var dispose = client.dispose;
    client.dispose = function () {
      removeCertificateFacade();
      return typeof dispose === 'function' ? dispose.apply(client, arguments) : undefined;
    };
    var mounted = root.EUPlusSyncUI.mount({
      root: rootNode,
      client: client,
      frontId: frontId,
      title: 'Acesso e andamento · EU+ ' + frontId,
      getCourses: function () { return bridge.getCourses(); },
      getState: function () { return bridge.getLearningState(); },
      clearState: function () { return bridge.clearLearningState ? bridge.clearLearningState() : false; },
      replaceState: function (value, isCurrent) { return bridge.replaceLearningState(value, isCurrent); },
      getProgress: function (course) { return bridge.getProgress(course); },
      eventTarget: root
    });
    if (mounted && typeof mounted.destroy === 'function') {
      var destroy = mounted.destroy;
      mounted.destroy = function () {
        removeCertificateFacade();
        return destroy.apply(mounted, arguments);
      };
    }
  }
  root.addEventListener('euplus:front-ready', mount, { once: true });
  mount();
})(window);
